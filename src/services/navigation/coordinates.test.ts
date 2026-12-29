import { describe, expect, it } from "vitest";
import { formatCoordinate, parseAngle, parseCoordinate } from "./coordinates";

describe("coordinate parsing", () => {
  it("parses signed and hemisphere decimal degrees", () => {
    expect(parseCoordinate("38.7223", "latitude")).toBeCloseTo(38.7223, 10);
    expect(parseCoordinate("-9.1393", "longitude")).toBeCloseTo(-9.1393, 10);
    expect(parseCoordinate("38.7223 N", "latitude")).toBeCloseTo(38.7223, 10);
    expect(parseCoordinate("W 9.1393", "longitude")).toBeCloseTo(-9.1393, 10);
  });

  it("parses degrees and decimal minutes", () => {
    expect(parseCoordinate("38° 43.338′ N", "latitude")).toBeCloseTo(38.7223, 8);
    expect(parseCoordinate("9 8.358 W", "longitude")).toBeCloseTo(-9.1393, 8);
  });

  it("parses degrees, minutes and seconds", () => {
    expect(parseCoordinate("38° 43′ 20.28″ N", "latitude")).toBeCloseTo(38.7223, 8);
    expect(parseCoordinate("9° 8′ 21.48″ W", "longitude")).toBeCloseTo(-9.1393, 8);
  });

  it("supports decimal comma and rejects conflicting or wrong hemispheres", () => {
    expect(parseCoordinate("38,7223 N", "latitude")).toBeCloseTo(38.7223, 8);
    expect(() => parseCoordinate("-38 N", "latitude")).toThrow(/conflicts/);
    expect(() => parseCoordinate("38 W", "latitude")).toThrow(/latitude/);
    expect(() => parseCoordinate("9 N", "longitude")).toThrow(/longitude/);
  });

  it("rejects invalid minutes, seconds and out-of-range values", () => {
    expect(() => parseCoordinate("38 60 N", "latitude")).toThrow(/minutes/);
    expect(() => parseCoordinate("38 20 60 N", "latitude")).toThrow(/seconds/);
    expect(() => parseCoordinate("90 0.1 N", "latitude")).toThrow(/90/);
    expect(() => parseCoordinate("181 E", "longitude")).toThrow(/180/);
  });

  it("allows exact poles and antimeridian only with zero subcomponents", () => {
    expect(parseCoordinate("90° 0′ 0″ N", "latitude")).toBe(90);
    expect(parseCoordinate("180° 0′ E", "longitude")).toBe(180);
    expect(() => parseCoordinate("90 0.001 N", "latitude")).toThrow();
  });
});

describe("coordinate formatting", () => {
  const point = 38.7223;
  it("formats decimal degrees, decimal minutes and DMS with hemispheres", () => {
    expect(formatCoordinate(point, "latitude", "dd")).toBe("38.72230° N");
    expect(formatCoordinate(point, "latitude", "dmm")).toBe("38° 43.338′ N");
    expect(formatCoordinate(point, "latitude", "dms")).toBe("38° 43′ 20.3″ N");
    expect(formatCoordinate(-9.1393, "longitude", "dmm")).toBe("9° 08.358′ W");
  });

  it("handles rounding carry into the next degree", () => {
    expect(formatCoordinate(12 + 59.9999 / 60, "latitude", "dmm")).toBe("13° 00.000′ N");
    expect(formatCoordinate(12 + 59.9999 / 3600, "latitude", "dms")).toBe("12° 01′ 00.0″ N");
  });

  it("rejects invalid values", () => {
    expect(() => formatCoordinate(91, "latitude", "dd")).toThrow();
  });
});


describe("sextant altitude parsing", () => {
  it("parses decimal degrees, degrees and decimal minutes, and DMS", () => {
    expect(parseAngle("42.3817")).toBeCloseTo(42.3817, 10);
    expect(parseAngle("42° 22.902′")).toBeCloseTo(42.3817, 8);
    expect(parseAngle("42° 22′ 54.12″")).toBeCloseTo(42.3817, 8);
    expect(parseAngle("42 22,902")).toBeCloseTo(42.3817, 8);
  });

  it("accepts horizon and zenith boundaries", () => {
    expect(parseAngle("0")).toBe(0);
    expect(parseAngle("90° 0′ 0″")).toBe(90);
    expect(() => parseAngle("90° 0.001′")).toThrow(/0° and 90°/);
  });

  it("rejects negative values, hemispheres, invalid subcomponents and malformed input", () => {
    expect(() => parseAngle("-1")).toThrow(/0° and 90°/);
    expect(() => parseAngle("42 N")).toThrow(/hemisphere/);
    expect(() => parseAngle("42 60")).toThrow(/minutes/);
    expect(() => parseAngle("42 20 60")).toThrow(/seconds/);
    expect(() => parseAngle("91")).toThrow(/0° and 90°/);
    expect(() => parseAngle("forty two")).toThrow();
  });
});
