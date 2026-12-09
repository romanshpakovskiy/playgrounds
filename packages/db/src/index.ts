export { closeDb, getDb } from "./connection";
export type { Database, QueryExecutor, Transaction } from "./connection";
export { geographyPoint, parseGeographyPoint } from "./geography";
export {
  readProposalForCheck,
  removeApprovedProposalForCheck,
  removePendingProposalForCheck,
  removeRejectedProposalForCheck,
  removeSiteRowForCheck,
} from "./queries/testDatabase";
import { checkDatabaseHealth } from "./queries/health";
import {
  deletePhoto,
  getPhoto,
  getPublishedPhoto,
  insertPhoto,
} from "./queries/photos";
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
  syncOsmSnapshot,
  upsertOsmSites,
} from "./queries/sites";
import {
  createOwnSite,
  deleteSite,
  insertSite,
  updateSite,
} from "./queries/siteEdits";
import { consumeProposalRateLimit } from "./queries/rateLimits";
import { photos, proposalRateLimits, siteProposals, sites } from "./schema";

export {
  checkDatabaseHealth,
  consumeProposalRateLimit,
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
  getPublishedPhoto,
  insertPhoto,
  insertSite,
  listProposals,
  photos,
  ProposalAlreadyDecidedError,
  ProposalNotFoundError,
  proposalRateLimits,
  siteProposals,
  sites,
  syncOsmSnapshot,
  updateSite,
  upsertOsmSites,
};
export type { OsmSyncResult } from "./queries/sites";
export type { PhotoContent, StoredPhoto } from "./queries/photos";
export type { ProposalDecision } from "./queries/proposals";
export type { SiteFields, SitePatch, SitePhotoChange } from "./queries/siteEdits";
export type {
  ConsumeProposalRateLimitInput,
  ProposalRateLimitDecision,
} from "./queries/rateLimits";
export type {
  NewPhotoRecord,
  NewSiteProposalRecord,
  NewSiteRecord,
  PhotoRecord,
  SiteProposalRecord,
  SiteRecord,
} from "./schema";
