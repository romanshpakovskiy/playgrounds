import { describe, expect, it } from "vitest";

import { messages, type MessageKey } from "./i18n";
import { PROPOSAL_RULES, proposalFieldReasonSchema, proposalIdSchema } from "./proposals";

describe("PROPOSAL_RULES", () => {
  it("keeps the numbers of the specification in one place", () => {
    expect(PROPOSAL_RULES).toEqual({
      maxPerWindow: 5,
      windowMs: 60 * 60 * 1000,
      minFillMs: 3000,
      duplicateRadiusMeters: 50,
      honeypotField: "website",
      elapsedField: "elapsedMs",
    });
  });
});

describe("proposalIdSchema", () => {
  it("accepts a uuid and refuses everything else", () => {
    expect(proposalIdSchema.parse("123e4567-e89b-42d3-a456-426614174000")).toBe(
      "123e4567-e89b-42d3-a456-426614174000",
    );
    for (const id of ["node/1", "", "123e4567-e89b-42d3-a456-42661417400"]) {
      expect(proposalIdSchema.safeParse(id).success, id).toBe(false);
    }
  });
});

describe("proposalFieldReasonSchema", () => {
  it("knows the reason for a point outside the pilot city", () => {
    expect(proposalFieldReasonSchema.parse("outside_city")).toBe("outside_city");
    expect(proposalFieldReasonSchema.safeParse("outside-city").success).toBe(false);
  });

  it("gives every reason its own message in i18n", () => {
    for (const reason of proposalFieldReasonSchema.options) {
      // Опечатка в коде причины осталась бы плейсхолдером в интерфейсе.
      expect(messages[`form.error.${reason}` as MessageKey], reason).toEqual(expect.any(String));
    }
  });
});
