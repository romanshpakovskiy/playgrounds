export { closeDb, getDb } from "./connection";
export type { Database, QueryExecutor, Transaction } from "./connection";
export { geographyPoint, parseGeographyPoint } from "./geography";
import { checkDatabaseHealth } from "./queries/health";
import { deletePhoto, getPhoto, insertPhoto } from "./queries/photos";
import {
  ProposalAlreadyDecidedError,
  ProposalNotFoundError,
  createProposal,
  decideProposal,
  deleteRejectedProposals,
  findProposalById,
  listProposals,
} from "./queries/proposals";
import {
  deleteSitesMissingFromSnapshot,
  findNearbySites,
  findSiteById,
  findSitesInBoundingBox,
  upsertOsmSites,
} from "./queries/sites";
import {
  createOwnSite,
  deleteSite,
  insertSite,
  updateSite,
} from "./queries/siteEdits";
import { photos, siteProposals, sites } from "./schema";

export {
  checkDatabaseHealth,
  createOwnSite,
  createProposal,
  decideProposal,
  deletePhoto,
  deleteRejectedProposals,
  deleteSite,
  deleteSitesMissingFromSnapshot,
  findNearbySites,
  findProposalById,
  findSiteById,
  findSitesInBoundingBox,
  getPhoto,
  insertPhoto,
  insertSite,
  listProposals,
  photos,
  ProposalAlreadyDecidedError,
  ProposalNotFoundError,
  siteProposals,
  sites,
  updateSite,
  upsertOsmSites,
};
export type { PhotoContent } from "./queries/photos";
export type { ProposalDecision } from "./queries/proposals";
export type { SiteFields, SitePatch, SitePhotoChange } from "./queries/siteEdits";
export type {
  NewPhotoRecord,
  NewSiteProposalRecord,
  NewSiteRecord,
  PhotoRecord,
  SiteProposalRecord,
  SiteRecord,
} from "./schema";
