import { coordinateSchema, type Coordinate } from "@playgrounds/shared";
import { customType } from "drizzle-orm/pg-core";

const parseWktPoint = (value: string): Coordinate | null => {
  const match = /^(?:SRID=(\d+);)?POINT\((\S+) (\S+)\)$/i.exec(value);
  if (!match || (match[1] && match[1] !== "4326")) {
    return null;
  }

  return coordinateSchema.parse({ lon: Number(match[2]), lat: Number(match[3]) });
};

export const parseGeographyPoint = (value: string): Coordinate => {
  if (!/^[0-9a-f]+$/i.test(value)) {
    const point = parseWktPoint(value);
    if (!point) {
      throw new Error("Unsupported PostGIS point format");
    }
    return point;
  }

  const buffer = Buffer.from(value, "hex");
  if (buffer.length < 5) {
    throw new Error("Invalid EWKB point");
  }

  const byteOrder = buffer.readUInt8(0);
  if (byteOrder !== 0 && byteOrder !== 1) {
    throw new Error("Invalid EWKB byte order");
  }
  const littleEndian = byteOrder === 1;
  const readUInt32 = (offset: number) =>
    littleEndian ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
  const readDouble = (offset: number) =>
    littleEndian ? buffer.readDoubleLE(offset) : buffer.readDoubleBE(offset);
  const geometryType = readUInt32(1);

  if ((geometryType & 0xff) !== 1 || geometryType & 0xc0000000) {
    throw new Error("Only two-dimensional PostGIS points are supported");
  }

  const hasSrid = (geometryType & 0x20000000) !== 0;
  if (hasSrid && readUInt32(5) !== 4326) {
    throw new Error("Expected SRID 4326");
  }

  const expectedLength = hasSrid ? 25 : 21;
  if (buffer.length !== expectedLength) {
    throw new Error("Invalid EWKB point length");
  }

  const coordinatesOffset = hasSrid ? 9 : 5;
  return coordinateSchema.parse({
    lon: readDouble(coordinatesOffset),
    lat: readDouble(coordinatesOffset + 8),
  });
};

export const geographyPoint = customType<{
  data: Coordinate;
  driverData: string;
}>({
  dataType() {
    return "geography(Point, 4326)";
  },
  toDriver(value) {
    const point = coordinateSchema.parse(value);
    return `SRID=4326;POINT(${point.lon} ${point.lat})`;
  },
  fromDriver: parseGeographyPoint,
});
