export { closeDb, getDb } from "./connection";
export type { Database, QueryExecutor } from "./connection";
export { geographyPoint, parseGeographyPoint } from "./geography";
export { checkDatabaseHealth } from "./queries/health";
export {
  deleteSitesMissingFromSnapshot,
  findNearbySites,
  findSitesInBoundingBox,
  upsertOsmSites,
} from "./queries/sites";
export { sites } from "./schema";
export type { NewSiteRecord, SiteRecord } from "./schema";
