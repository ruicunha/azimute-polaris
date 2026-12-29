export type CoordinateAxis = "latitude" | "longitude";
export type CoordinateFormat = "dd" | "dmm" | "dms";
const axisLimits: Record<CoordinateAxis, number> = { latitude: 90, longitude: 180 };
const hemisphereForAxis: Record<CoordinateAxis, string> = { latitude: "NS", longitude: "EW" };
function numericToken(value: string, name: string): number {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) throw new Error(`Invalid ${name} value in coordinate.`);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid ${name} value in coordinate.`);
  return parsed;
}
export function parseCoordinate(input: string, axis: CoordinateAxis): number {
  let text = input.trim().toUpperCase().replace(/[−–]/g, "-");
  if (!text) throw new Error(`Enter a ${axis} coordinate.`);
  const hemisphereMatches = [...text.matchAll(/[NSEW]/g)];
  if (hemisphereMatches.length > 1) throw new Error("Use only one coordinate hemisphere.");
  const hemisphere = hemisphereMatches[0]?.[0];
  if (hemisphere && !hemisphereForAxis[axis].includes(hemisphere)) throw new Error(axis === "latitude" ? "Use N or S for latitude." : "Use E or W for longitude.");
  text = text.replace(/[NSEW]/g, " ").replace(/[°º]/g, " ").replace(/[′']/g, " ").replace(/[″"]/g, " ").replace(/:/g, " ").replace(/,/g, ".");
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 1 || tokens.length > 3) throw new Error("Use DD, DMM or DMS coordinate notation.");
  const degreesToken = tokens[0], degrees = numericToken(degreesToken, "degrees");
  const explicitSign = /^[+-]/.test(degreesToken), negative = degreesToken.startsWith("-");
  let absolute = Math.abs(degrees);
  if (tokens.length >= 2) {
    const minutes = numericToken(tokens[1], "minutes");
    if (minutes < 0 || minutes >= 60) throw new Error("Coordinate minutes must be at least 0 and less than 60.");
    absolute += minutes / 60;
  }
  if (tokens.length === 3) {
    const seconds = numericToken(tokens[2], "seconds");
    if (seconds < 0 || seconds >= 60) throw new Error("Coordinate seconds must be at least 0 and less than 60.");
    absolute += seconds / 3600;
  }
  if (hemisphere && explicitSign && negative !== (hemisphere === "S" || hemisphere === "W")) throw new Error("Coordinate sign conflicts with its hemisphere.");
  const sign = hemisphere ? (hemisphere === "S" || hemisphere === "W" ? -1 : 1) : (negative ? -1 : 1);
  const limit = axisLimits[axis];
  if (absolute > limit || (absolute === limit && tokens.length > 1 && tokens.slice(1).some((part) => Number(part) !== 0))) throw new Error(`${axis === "latitude" ? "Latitude" : "Longitude"} must be within ${limit} degrees.`);
  return sign * absolute;
}
export function formatCoordinate(value: number, axis: CoordinateAxis, format: CoordinateFormat): string {
  const limit = axisLimits[axis];
  if (!Number.isFinite(value) || Math.abs(value) > limit) throw new Error(`Invalid ${axis} value.`);
  const hemisphere = axis === "latitude" ? (value < 0 ? "S" : "N") : (value < 0 ? "W" : "E");
  const absolute = Math.abs(value);
  if (format === "dd") return `${absolute.toFixed(5)}° ${hemisphere}`;
  if (format === "dmm") {
    const totalMinutes = Number((absolute * 60).toFixed(3));
    let degrees = Math.floor(totalMinutes / 60), minutes = totalMinutes - Math.floor(totalMinutes / 60) * 60;
    if (minutes >= 60) { degrees += 1; minutes = 0; }
    return `${degrees}° ${minutes.toFixed(3).padStart(6, "0")}′ ${hemisphere}`;
  }
  const totalSeconds = Number((absolute * 3600).toFixed(1));
  let degrees = Math.floor(totalSeconds / 3600), remaining = totalSeconds - Math.floor(totalSeconds / 3600) * 3600;
  let minutes = Math.floor(remaining / 60), seconds = remaining - Math.floor(remaining / 60) * 60;
  if (seconds >= 60) { seconds = 0; minutes += 1; }
  if (minutes >= 60) { minutes = 0; degrees += 1; }
  return `${degrees}° ${String(minutes).padStart(2, "0")}′ ${seconds.toFixed(1).padStart(4, "0")}″ ${hemisphere}`;
}

/** Parse an unsigned angular altitude (Hs) in decimal degrees, DMM or DMS. */
export function parseAngle(input: string): number {
  let text = input.trim().replace(/[−–]/g, "-");
  if (!text) throw new Error("Enter a sextant altitude.");
  if (/[NSEW]/i.test(text)) throw new Error("Sextant altitude must not include a hemisphere.");
  text = text.replace(/[°º]/g, " ").replace(/[′']/g, " ").replace(/[″"]/g, " ").replace(/:/g, " ").replace(/,/g, ".");
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 1 || tokens.length > 3) throw new Error("Use DD, DMM or DMS notation for sextant altitude.");
  const degreesToken = tokens[0];
  const degrees = numericToken(degreesToken, "degrees");
  if (degrees < 0) throw new Error("Sextant altitude must be between 0° and 90°.");
  let absolute = degrees;
  if (tokens.length >= 2) {
    const minutes = numericToken(tokens[1], "minutes");
    if (minutes < 0 || minutes >= 60) throw new Error("Altitude minutes must be at least 0 and less than 60.");
    absolute += minutes / 60;
  }
  if (tokens.length === 3) {
    const seconds = numericToken(tokens[2], "seconds");
    if (seconds < 0 || seconds >= 60) throw new Error("Altitude seconds must be at least 0 and less than 60.");
    absolute += seconds / 3600;
  }
  if (absolute > 90 || (absolute === 90 && tokens.length > 1 && tokens.slice(1).some(part => Number(part) !== 0))) {
    throw new Error("Sextant altitude must be between 0° and 90°.");
  }
  return absolute;
}
