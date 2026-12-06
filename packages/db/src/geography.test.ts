import { describe, expect, it } from "vitest";

import { parseGeographyPoint } from "./geography";

const expectedPoint = { lon: 27.5615, lat: 53.9045 };

const makeEwkbPoint = (
  littleEndian: boolean,
  includeSrid: boolean,
): string => {
  const buffer = Buffer.alloc(includeSrid ? 25 : 21);
  const writeUInt32 = (value: number, offset: number) =>
    littleEndian
      ? buffer.writeUInt32LE(value, offset)
      : buffer.writeUInt32BE(value, offset);
  const writeDouble = (value: number, offset: number) =>
    littleEndian
      ? buffer.writeDoubleLE(value, offset)
      : buffer.writeDoubleBE(value, offset);

  buffer.writeUInt8(littleEndian ? 1 : 0, 0);
  writeUInt32(includeSrid ? 0x20000001 : 1, 1);
  const coordinatesOffset = includeSrid ? 9 : 5;
  if (includeSrid) {
    writeUInt32(4326, 5);
  }
  writeDouble(expectedPoint.lon, coordinatesOffset);
  writeDouble(expectedPoint.lat, coordinatesOffset + 8);
  return buffer.toString("hex");
};

describe("parseGeographyPoint", () => {
  it("parses EWKT with SRID 4326", () => {
    expect(parseGeographyPoint("SRID=4326;POINT(27.5615 53.9045)")).toEqual(
      expectedPoint,
    );
  });

  it.each([true, false])(
    "parses EWKB with SRID (littleEndian=%s)",
    (littleEndian) => {
      expect(parseGeographyPoint(makeEwkbPoint(littleEndian, true))).toEqual(
        expectedPoint,
      );
    },
  );

  it("parses EWKB without an embedded SRID", () => {
    expect(parseGeographyPoint(makeEwkbPoint(true, false))).toEqual(expectedPoint);
  });

  it("rejects unsupported SRID and malformed values", () => {
    expect(() => parseGeographyPoint("SRID=3857;POINT(27.5 53.9)")).toThrow();
    expect(() => parseGeographyPoint("0101")).toThrow();
    expect(() => parseGeographyPoint("not-a-point")).toThrow();
  });
});
