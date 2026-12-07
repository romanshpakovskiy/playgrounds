import {
  coordinateSchema,
  equipmentSchema,
  proposalStatusSchema,
  siteInputSchema,
  type Proposal,
  type ProposalStatus,
  type SiteInput,
} from "@playgrounds/shared";
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { Database, QueryExecutor } from "../connection";
import { insertPhoto, type PhotoContent } from "./photos";
import { insertSite } from "./siteEdits";

/** Заявки с таким идентификатором нет (или она уже удалена). */
export class ProposalNotFoundError extends Error {
  constructor(id: string) {
    super(`Proposal ${id} is not found`);
    this.name = "ProposalNotFoundError";
  }
}

/** По заявке уже принято решение: повторное решение не меняет данные. */
export class ProposalAlreadyDecidedError extends Error {
  constructor(id: string) {
    super(`Proposal ${id} is already decided`);
    this.name = "ProposalAlreadyDecidedError";
  }
}

const proposalRowSchema = z
  .object({
    id: z.uuid(),
    name: z.string().min(1),
    description: z.string().nullable(),
    address: z.string().nullable(),
    lon: z.coerce.number(),
    lat: z.coerce.number(),
    equipment: z.array(equipmentSchema),
    photoId: z.uuid().nullable(),
    status: proposalStatusSchema,
    createdAt: z.coerce.date(),
    decidedAt: z.coerce.date().nullable(),
    siteId: z.uuid().nullable(),
  })
  .strict()
  .transform(
    ({ lon, lat, ...row }): Proposal => ({
      ...row,
      location: coordinateSchema.parse({ lon, lat }),
    }),
  );

const proposalColumns = sql`
  site_proposals.id AS id,
  site_proposals.name AS name,
  site_proposals.description AS description,
  site_proposals.address AS address,
  ST_X(site_proposals.location::geometry) AS lon,
  ST_Y(site_proposals.location::geometry) AS lat,
  site_proposals.equipment AS equipment,
  site_proposals.photo_id AS "photoId",
  site_proposals.status AS status,
  site_proposals.created_at AS "createdAt",
  site_proposals.decided_at AS "decidedAt",
  site_proposals.site_id AS "siteId"
`;

const parseProposalRows = (rows: unknown): Proposal[] =>
  z.array(proposalRowSchema).parse(rows);

const firstProposal = (rows: unknown): Proposal =>
  parseProposalRows(rows)[0] ??
  (() => {
    throw new Error("The proposal was not returned after the write");
  })();

/**
 * Заявка посетителя вместе с фото — одной транзакцией: файл без заявки
 * в базе не остаётся (ADR 0006).
 */
export const createProposal = async (
  database: Database,
  input: SiteInput,
  photo: PhotoContent | null,
): Promise<Proposal> => {
  const data = siteInputSchema.parse(input);

  return database.transaction(async (tx) => {
    const photoId = photo ? (await insertPhoto(tx, photo)).id : null;
    const rows = await tx.execute(sql`
      INSERT INTO site_proposals (name, description, address, location, equipment, photo_id)
      VALUES (
        ${data.name},
        ${data.description || null},
        ${data.address},
        ST_SetSRID(ST_MakePoint(${data.location.lon}, ${data.location.lat}), 4326)::geography,
        ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(data.equipment)}::jsonb)),
        ${photoId}
      )
      RETURNING ${proposalColumns}
    `);
    return firstProposal(rows);
  });
};

/** Заявки в заданном статусе — старые раньше: так их читает очередь админки. */
export const listProposals = async (
  executor: QueryExecutor,
  status: ProposalStatus,
): Promise<Proposal[]> => {
  const rows = await executor.execute(sql`
    SELECT ${proposalColumns}
    FROM site_proposals
    WHERE site_proposals.status = ${proposalStatusSchema.parse(status)}
    ORDER BY site_proposals.created_at ASC
  `);
  return parseProposalRows(rows);
};

export const findProposalById = async (
  executor: QueryExecutor,
  id: string,
): Promise<Proposal | null> => {
  const rows = await executor.execute(sql`
    SELECT ${proposalColumns}
    FROM site_proposals
    WHERE site_proposals.id = ${z.uuid().parse(id)}
  `);
  return parseProposalRows(rows)[0] ?? null;
};

export type ProposalDecision = "approve" | "reject";

/**
 * Решение по заявке. «Одобрить» создаёт площадку с источником `user` и переносит
 * фото; «Отклонить» оставляет запись и удаляет фото. Строка заявки блокируется
 * на время транзакции, поэтому два одновременных решения не создадут две площадки.
 * `city` — город пилота, к которому относится заявка (точка проверяется на границе).
 */
export const decideProposal = async (
  database: Database,
  id: string,
  decision: ProposalDecision,
  city: string,
): Promise<Proposal> => {
  const proposalId = z.uuid().parse(id);
  const status: ProposalStatus = decision === "approve" ? "approved" : "rejected";

  return database.transaction(async (tx) => {
    const currentRows = await tx.execute(sql`
      SELECT ${proposalColumns}
      FROM site_proposals
      WHERE site_proposals.id = ${proposalId}
      FOR UPDATE
    `);
    const current = parseProposalRows(currentRows)[0];
    if (!current) {
      throw new ProposalNotFoundError(id);
    }
    if (current.status !== "pending") {
      throw new ProposalAlreadyDecidedError(id);
    }

    let siteId: string | null = null;
    let photoId: string | null = current.photoId;
    const previousPhotoId = current.photoId;

    if (decision === "approve") {
      const site = await insertSite(tx, current, {
        source: "user",
        photoId: current.photoId,
        city,
      });
      siteId = site.id;
    } else {
      photoId = null;
    }

    const rows = await tx.execute(sql`
      UPDATE site_proposals
      SET status = ${status},
        decided_at = now(),
        site_id = ${siteId},
        photo_id = ${photoId}
      WHERE site_proposals.id = ${proposalId}
      RETURNING ${proposalColumns}
    `);

    // Фото отклонённой заявки удаляется, когда заявка уже не ссылается на него.
    if (decision === "reject" && previousPhotoId) {
      await tx.execute(sql`DELETE FROM photos WHERE photos.id = ${previousPhotoId}`);
    }

    return firstProposal(rows);
  });
};

/**
 * Удаляет отклонённые заявки, решённые раньше `olderThan` (плюс их фото, если
 * остались). Фото удаляются сразу при отклонении; срок хранения записи — 90 дней.
 * Возвращает число удалённых заявок.
 */
export const deleteRejectedProposals = async (
  database: Database,
  olderThan: Date,
): Promise<number> => {
  return database.transaction(async (tx) => {
    // Дата уходит строкой ISO: так драйвер не гадает о типе параметра, Postgres приводит сам.
    const cutoff = olderThan.toISOString();
    const outdated = sql`
      site_proposals.status = 'rejected'
      AND site_proposals.decided_at < ${cutoff}::timestamptz
    `;
    await tx.execute(sql`
      DELETE FROM photos
      WHERE photos.id IN (
        SELECT site_proposals.photo_id FROM site_proposals WHERE ${outdated}
      )
    `);
    const rows = await tx.execute(sql`
      DELETE FROM site_proposals
      WHERE ${outdated}
      RETURNING site_proposals.id AS id
    `);
    return z.array(z.object({ id: z.uuid() })).parse(rows).length;
  });
};
