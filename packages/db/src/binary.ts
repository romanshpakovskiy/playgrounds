import { customType } from "drizzle-orm/pg-core";

/**
 * Столбец `bytea`: содержимое фото (ADR 0006). postgres-js отдаёт и принимает Buffer;
 * для пустого значения используется пустой Buffer, а не NULL — столбец NOT NULL.
 */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
  toDriver(value) {
    return value;
  },
  fromDriver(value) {
    return value;
  },
});
