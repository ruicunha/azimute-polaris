import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { usnoCelnavProvider } from "./services/astronomy/usno-celnav-provider";
import type { CelestialBodyData } from "./services/astronomy/astronomical-data-provider";
import { reduceCelestialSight } from "./services/navigation/sight-reduction";
import type { SightReductionResult, SunLimb } from "./services/navigation/sight-reduction";
import type { CelestialBodyKind } from "./services/astronomy/astronomical-data-provider";
import { buildSightPlotGeometry } from "./services/navigation/geodesy";
import type { SightPlotGeometry } from "./services/navigation/geodesy";
import { intersectLinesOfPosition } from "./services/navigation/position-fix";
import { DRTrackError, transferSightGeometry } from "./services/navigation/dr-track";
import type { DRTrackLeg } from "./services/navigation/dr-track";
import type { PositionFixResult } from "./services/navigation/position-fix";
import { SightMap } from "./components/navigation/SightMap";
import { NauticalAlmanac } from "./components/almanac/NauticalAlmanac";
import { StarFinder } from "./components/star-finder/StarFinder";
import type { SightMapEntry } from "./components/navigation/SightMap";
import { formatCoordinate, parseAngle, parseCoordinate } from "./services/navigation/coordinates";
import type { CoordinateFormat } from "./services/navigation/coordinates";
import { languageOptions, readLanguagePreference, translate, writeLanguagePreference } from "./services/i18n";
import type { Language } from "./services/i18n";

const t = translate;

interface SightDraft {
  date: string; timeUt1: string; latitude: string; longitude: string;
  sextantAltitude: string; indexCorrection: string; eyeHeight: string; limb: SunLimb; body: string;
}
interface DRLegDraft { start: string; end: string; heading: string; stw: string; currentSet: string; currentDrift: string; }
interface StoredSight {
  id: string;
  observedAt: string;
  timestamp: number;
  hs: number;
  ho: number;
  hc: number;
  azimuth: number;
  interceptNauticalMiles: number;
  direction: "toward" | "away" | "zero";
  body?: string;
  bodyKind?: CelestialBodyKind;
  geometry: SightPlotGeometry;
}
const today = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
};
const initialDraft: SightDraft = {
  date: today(), timeUt1: "12:00:00", latitude: "38.7223", longitude: "-9.1393",
  sextantAltitude: "", indexCorrection: "0", eyeHeight: "2", limb: "lower", body: "Sun",
};
const formatAngle = (value: number) => value.toFixed(4) + "°";
const defaultCoordinateSettings = { displayFormat: "dd", copyFormat: "dd" } as const;
const requestKey = (draft: SightDraft) => [draft.date, draft.timeUt1, draft.latitude, draft.longitude].join("|");

export default function App() {
  const [draft, setDraft] = useState<SightDraft>(() => {
    try {
      const saved = localStorage.getItem("azimute-polaris:sight-draft");
      return saved ? { ...initialDraft, ...JSON.parse(saved) as Partial<SightDraft> } : initialDraft;
    } catch { return initialDraft; }
  });
  const [celestialBodies, setCelestialBodies] = useState<CelestialBodyData[]>([]);
  const [celestialContextKey, setCelestialContextKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hiddenLopIds, setHiddenLopIds] = useState<string[]>([]);
  const [sights, setSights] = useState<StoredSight[]>(() => {
    try { return JSON.parse(localStorage.getItem("azimute-polaris:sights") ?? "[]") as StoredSight[]; }
    catch { return []; }
  });
  const [drLegs, setDrLegs] = useState<DRTrackLeg[]>(() => {
    try { return JSON.parse(localStorage.getItem("azimute-polaris:dr-legs") ?? "[]") as DRTrackLeg[]; }
    catch { return []; }
  });
  const [drLegDraft, setDrLegDraft] = useState<DRLegDraft>({ start: "", end: "", heading: "", stw: "", currentSet: "", currentDrift: "" });
  const [coordinateSettings, setCoordinateSettings] = useState<{ displayFormat: CoordinateFormat; copyFormat: CoordinateFormat }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("azimute-polaris:coordinate-settings") ?? "null") as Partial<{ displayFormat: CoordinateFormat; copyFormat: CoordinateFormat }> | null;
      const valid = (value: unknown): value is CoordinateFormat => value === "dd" || value === "dmm" || value === "dms";
      return {
        displayFormat: valid(saved?.displayFormat) ? saved.displayFormat : defaultCoordinateSettings.displayFormat,
        copyFormat: valid(saved?.copyFormat) ? saved.copyFormat : defaultCoordinateSettings.copyFormat,
      };
    } catch { return { ...defaultCoordinateSettings }; }
  });
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [language, setLanguage] = useState<Language>(() => readLanguagePreference(localStorage));
  const [activeView, setActiveView] = useState<"sights" | "almanac" | "finder">("sights");

  useEffect(() => { localStorage.setItem("azimute-polaris:sight-draft", JSON.stringify(draft)); }, [draft]);
  useEffect(() => { localStorage.setItem("azimute-polaris:sights", JSON.stringify(sights)); }, [sights]);
  useEffect(() => { localStorage.setItem("azimute-polaris:dr-legs", JSON.stringify(drLegs)); }, [drLegs]);
  useEffect(() => { localStorage.setItem("azimute-polaris:coordinate-settings", JSON.stringify(coordinateSettings)); }, [coordinateSettings]);
  useEffect(() => { writeLanguagePreference(language, localStorage); document.documentElement.lang = language === "pt" ? "pt-PT" : language; }, [language]);

  const parsedPosition = useMemo(() => {
    try { return { latitude: parseCoordinate(draft.latitude, "latitude"), longitude: parseCoordinate(draft.longitude, "longitude") }; }
    catch { return null; }
  }, [draft.latitude, draft.longitude]);
  const position = parsedPosition ?? { latitude: 38.7223, longitude: -9.1393 };
  const positionLabel = useMemo(() => parsedPosition
    ? formatCoordinate(position.latitude, "latitude", coordinateSettings.displayFormat) + " · " + formatCoordinate(position.longitude, "longitude", coordinateSettings.displayFormat)
    : t("Position not set", language), [position, parsedPosition, coordinateSettings.displayFormat, language]);

  function update<K extends keyof SightDraft>(key: K, value: SightDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  async function copyPosition(point: { latitude: number; longitude: number }, label: string) {
    const text = formatCoordinate(point.latitude, "latitude", coordinateSettings.copyFormat) + ", " + formatCoordinate(point.longitude, "longitude", coordinateSettings.copyFormat);
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(label);
      window.setTimeout(() => setCopyFeedback((current) => current === label ? null : current), 1600);
    } catch { setError("Unable to copy coordinates. Check clipboard permissions in the browser."); }
  }

  const currentBodies = celestialContextKey === requestKey(draft) ? celestialBodies : [];
  const currentBody = currentBodies.find((body) => body.object === draft.body) ?? null;
  const reductionState = useMemo((): { result: SightReductionResult | null; error: string | null } => {
    if (!currentBody || draft.sextantAltitude.trim() === "") return { result: null, error: null };
    try {
      const hs = parseAngle(draft.sextantAltitude);
      const ic = Number(draft.indexCorrection);
      const eye = Number(draft.eyeHeight);
      if (![hs, ic, eye].every(Number.isFinite)) throw new Error(t("Hs, index correction and height of eye must be valid numbers.", language));
      return { result: reduceCelestialSight({
        bodyKind: currentBody.kind, sextantAltitude: hs, indexCorrection: ic, heightOfEyeMetres: eye,
        limb: draft.limb, computedAltitude: currentBody!.computedAltitude, azimuth: currentBody.azimuth,
        altitudeCorrections: currentBody.altitudeCorrections,
      }), error: null };
    } catch (cause) {
      return { result: null, error: cause instanceof Error ? t(cause.message, language) : t("Unable to reduce this sight.", language) };
    }
  }, [currentBody, draft.sextantAltitude, draft.indexCorrection, draft.eyeHeight, draft.limb, language]);

  const reduction = reductionState.result;

  const plotGeometry = useMemo((): SightPlotGeometry | null => {
    if (!reductionState.result) return null;
    try {
      return buildSightPlotGeometry(
        position,
        reductionState.result.azimuth,
        reductionState.result.interceptNauticalMiles,
        reductionState.result.direction,
      );
    } catch { return null; }
  }, [position, reductionState.result]);

  const plottedState = useMemo(() => {
    if (sights.length < 2) return {
      entries: sights,
      fixResult: { status: "insufficient-lines", message: t("Add at least two sights to calculate a fix.", language) } as PositionFixResult,
      timeTransferMessage: null as string | null,
    };
    const ordered = [...sights].sort((a, b) => a.timestamp - b.timestamp);
    const fixEpoch = ordered[ordered.length - 1].timestamp;
    const needsTransfer = ordered.some((sight) => sight.timestamp < fixEpoch);
    try {
      const transferred = ordered.map((sight) => ({
        ...sight,
        geometry: sight.timestamp < fixEpoch
          ? transferSightGeometry(sight.geometry, drLegs, sight.timestamp, fixEpoch)
          : sight.geometry,
      }));
      const origin = transferred[0].geometry.assumedPosition;
      const fixResult = intersectLinesOfPosition(
        transferred.map((sight) => sight.geometry.lineOfPosition),
        origin,
      );
      return {
        entries: transferred,
        fixResult,
        timeTransferMessage: needsTransfer
          ? t("Earlier LOPs transferred using the entered heading, STW and optional current.", language)
          : t("All observations share the same UT1 epoch; no time transfer was required.", language),
      };
    } catch (cause) {
      const message = cause instanceof DRTrackError ? cause.message : "Unable to transfer the DR track.";
      return {
        entries: ordered,
        fixResult: { status: "insufficient-lines", message: t(message, language) } as PositionFixResult,
        timeTransferMessage: t(message, language),
      };
    }
  }, [sights, drLegs, language]);

  const mapSights = useMemo<SightMapEntry[]>(() => {
    if (plottedState.entries.length) return plottedState.entries.map((sight) => ({
      id: sight.id, azimuth: sight.azimuth, bodyName: t(sight.body ?? "Sun", language), bodyKind: sight.bodyKind ?? "sun", showLop: !hiddenLopIds.includes(sight.id), geometry: sight.geometry,
    }));
    if (plotGeometry && reduction) return [{
      id: "preview", azimuth: reduction.azimuth, bodyName: currentBody ? (currentBody.kind === "star" ? currentBody.object : t(currentBody.object, language)) : t("Sun", language), bodyKind: currentBody?.kind ?? "sun", showLop: true, geometry: plotGeometry,
    }];
    return [];
  }, [plottedState.entries, plotGeometry, reduction, currentBody, language, hiddenLopIds]);

  const fixPosition = plottedState.fixResult.status === "solved"
    ? plottedState.fixResult.fix.position : null;

  function addCurrentSight() {
    if (!currentBody || !reduction || !plotGeometry) return;
    const timestamp = Date.parse(draft.date + "T" + draft.timeUt1 + "Z");
    if (!Number.isFinite(timestamp)) { setError("Enter a valid observation date and UT1 time."); return; }
    const observedAt = draft.date + " " + draft.timeUt1 + " UT1";
    if (sights.some((sight) => sight.timestamp === timestamp && sight.hs === parseAngle(draft.sextantAltitude) && (sight.body ?? "Sun") === currentBody.object)) {
      setError("This observation is already in the plotting session."); return;
    }
    setSights((current) => [...current, {
      id: crypto.randomUUID(), observedAt, timestamp,
      hs: parseAngle(draft.sextantAltitude), ho: reduction.observedAltitude,
      hc: currentBody!.computedAltitude, azimuth: reduction.azimuth,
      interceptNauticalMiles: reduction.interceptNauticalMiles,
      direction: reduction.direction, body: currentBody.object, bodyKind: currentBody.kind, geometry: plotGeometry,
    }]);
    setError(null);
  }

  function addDrLeg() {
    const startTimestamp = Date.parse(drLegDraft.start + "Z");
    const endTimestamp = Date.parse(drLegDraft.end + "Z");
    const headingTrueDegrees = Number(drLegDraft.heading);
    const speedThroughWaterKnots = Number(drLegDraft.stw);
    const currentSetTrueDegrees = drLegDraft.currentSet.trim() === "" ? null : Number(drLegDraft.currentSet);
    const currentDriftKnots = drLegDraft.currentDrift.trim() === "" ? null : Number(drLegDraft.currentDrift);
    if (!drLegDraft.start || !drLegDraft.end || !Number.isFinite(startTimestamp) || !Number.isFinite(endTimestamp) ||
        endTimestamp <= startTimestamp || drLegDraft.heading.trim() === "" || drLegDraft.stw.trim() === "" ||
        !Number.isFinite(headingTrueDegrees) || headingTrueDegrees < 0 || headingTrueDegrees >= 360 ||
        !Number.isFinite(speedThroughWaterKnots) || speedThroughWaterKnots < 0 ||
        ((currentSetTrueDegrees === null) !== (currentDriftKnots === null)) ||
        (currentSetTrueDegrees !== null && (!Number.isFinite(currentSetTrueDegrees) || currentSetTrueDegrees < 0 || currentSetTrueDegrees >= 360 ||
          !Number.isFinite(currentDriftKnots) || currentDriftKnots! < 0))) {
      setError("Enter a valid time interval, true heading and non-negative STW. Current set and drift must be entered together.");
      return;
    }
    setDrLegs((current) => [...current, {
      startTimestamp, endTimestamp, headingTrueDegrees, speedThroughWaterKnots,
      currentSetTrueDegrees, currentDriftKnots,
    }].sort((a, b) => a.startTimestamp - b.startTimestamp));
    setDrLegDraft({ start: "", end: "", heading: "", stw: "", currentSet: "", currentDrift: "" });
    setError(null);
  }

  function removeSight(id: string) {
    setSights((current) => current.filter((sight) => sight.id !== id));
    setHiddenLopIds((current) => current.filter((hiddenId) => hiddenId !== id));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null);
    let latitude: number, longitude: number;
    try { latitude = parseCoordinate(draft.latitude, "latitude"); longitude = parseCoordinate(draft.longitude, "longitude"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Enter valid latitude and longitude coordinates."); return; }
    const ic = Number(draft.indexCorrection), eye = Number(draft.eyeHeight);
    if (!Number.isFinite(ic) || !Number.isFinite(eye) || eye < 0) {
      setError("Enter a valid signed index correction and non-negative height of eye."); return;
    }
    if (draft.sextantAltitude.trim() !== "") {
      try { parseAngle(draft.sextantAltitude); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Enter a valid sextant altitude."); return; }
    }
    setLoading(true);
    try {
      const key = requestKey(draft);
      const result = await usnoCelnavProvider.getCelestialBodies({ date: draft.date, timeUt1: draft.timeUt1, latitude, longitude });
      const preferred = result.find((body) => body.object === draft.body) ?? result.find((body) => body.kind === "sun") ?? result[0];
      setCelestialBodies(result); setCelestialContextKey(key);
      if (preferred && preferred.object !== draft.body) update("body", preferred.object);
    } catch (cause) {
      setCelestialBodies([]); setCelestialContextKey(null);
      setError(cause instanceof Error ? cause.message : "Unable to retrieve astronomical data.");
    } finally { setLoading(false); }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="./" aria-label={t("Azimute Polaris home", language)}><span className="brand-mark">✳</span><span><strong>AZIMUTE</strong><em>POLARIS</em></span></a>
        <div className="topbar-right"><nav className="view-switch" aria-label={t("Workspace", language)}><button type="button" className={activeView === "sights" ? "active" : ""} onClick={() => setActiveView("sights")}>{t("SIGHTS", language)}</button><button type="button" className={activeView === "almanac" ? "active" : ""} onClick={() => setActiveView("almanac")}>{t("ALMANAC", language)}</button><button type="button" className={activeView === "finder" ? "active" : ""} onClick={() => setActiveView("finder")}>{t("STAR FINDER", language)}</button></nav><span className="connection-indicator"><i />{t("LOCAL WORKSPACE", language)}</span><span className="product-label">{t("CELESTIAL NAVIGATION", language)}</span>
          <details className="settings-menu"><summary>{t("SETTINGS", language)}</summary><div className="settings-popover">
            <label>{t("Language", language)}<select value={language} onChange={(event) => setLanguage(event.target.value as Language)}>{languageOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label>{t("Coordinate display", language)}<select value={coordinateSettings.displayFormat} onChange={(event) => setCoordinateSettings((current) => ({ ...current, displayFormat: event.target.value as CoordinateFormat }))}><option value="dd">{t("Decimal degrees (DD)", language)}</option><option value="dmm">{t("Degrees &amp; decimal minutes (DMM)", language)}</option><option value="dms">{t("Degrees, minutes &amp; seconds (DMS)", language)}</option></select></label>
            <label>{t("Coordinate copy", language)}<select value={coordinateSettings.copyFormat} onChange={(event) => setCoordinateSettings((current) => ({ ...current, copyFormat: event.target.value as CoordinateFormat }))}><option value="dd">{t("Decimal degrees (DD)", language)}</option><option value="dmm">{t("Degrees &amp; decimal minutes (DMM)", language)}</option><option value="dms">{t("Degrees, minutes &amp; seconds (DMS)", language)}</option></select></label>
          </div></details>
        </div>
      </header>

      {activeView === "almanac" ? <NauticalAlmanac language={language} /> : activeView === "finder" ? <StarFinder language={language} onSelect={(context) => { setDraft((current) => ({ ...current, date: context.date, timeUt1: context.timeUt1, latitude: context.latitude, longitude: context.longitude, body: context.body })); setActiveView("sights"); }} /> : <>
      <section className="page-heading">
        <div><p className="eyebrow">{t("CELESTIAL NAVIGATION · SIGHT WORKSPACE", language)}</p><h1>{t("Plot your sights.", language)}</h1><p className="lede">{t("Reduce a sextant observation, determine the intercept and construct a geographic line of position.", language)}</p></div>
        <div className="session-chip"><span>{t("SESSION", language)}</span><strong>{t("UNTITLED · LOCAL", language)}</strong></div>
      </section>

      <section className="workspace">
        <form className="panel observation-panel" onSubmit={handleSubmit}>
          <div className="panel-heading"><div><p className="eyebrow">{t("01 / OBSERVATION", language)}</p><h2>{t("Celestial observation", language)}</h2></div><span className="step-number">Hs</span></div>
          <div className="field-section">
            <h3>{t("Time &amp; assumed position", language)}</h3>
            <label>{t("Date", language)}<input type="date" value={draft.date} onChange={(e) => update("date", e.target.value)} required /></label>
            <label>{t("Observation time", language)}<span className="field-unit">UT1</span><input type="time" step="1" value={draft.timeUt1} onChange={(e) => update("timeUt1", e.target.value)} required /><small>{t("USNO expects UT1. UTC conversion is not yet applied.", language)}</small></label>
            <div className="coordinate-grid">
              <label>{t("Latitude", language)}<span className="field-unit">N +</span><input type="text" inputMode="text" placeholder="38° 43.338′ N" value={draft.latitude} onChange={(e) => update("latitude", e.target.value)} required /></label>
              <label>{t("Longitude", language)}<span className="field-unit">E +</span><input type="text" inputMode="text" placeholder="9° 08.358′ W" value={draft.longitude} onChange={(e) => update("longitude", e.target.value)} required /></label>
              <small className="coordinate-hint">{t("Accepts decimal degrees, degrees/minutes or degrees/minutes/seconds.", language)}</small>
            </div>
          </div>
          <div className="field-section">
            <h3>{t("Sextant observation", language)}</h3>
            {currentBodies.length > 0 && <label>{t("Celestial body", language)}<select value={currentBody?.object ?? ""} onChange={(e) => update("body", e.target.value)}>{(["sun", "moon", "planet", "star"] as CelestialBodyKind[]).map((kind) => { const options = currentBodies.filter((body) => body.kind === kind); return options.length ? <optgroup key={kind} label={t(kind === "sun" ? "Sun" : kind === "moon" ? "Moon" : kind === "planet" ? "Planets" : "Stars", language)}>{options.map((body) => <option key={body.object} value={body.object}>{body.kind === "star" ? body.object : t(body.object, language)}{body.navigationStarNumber ? " · #" + body.navigationStarNumber : ""}</option>)}</optgroup> : null; })}</select></label> }
            <label>{t("Sextant altitude", language)}<span className="field-unit">Hs · °</span><input type="text" inputMode="text" placeholder="42° 22.902′ or 42° 22′ 54.1″" value={draft.sextantAltitude} onChange={(e) => update("sextantAltitude", e.target.value)} /></label>
            <div className="coordinate-grid">
              <label>{t("Index correction", language)}<span className="field-unit">signed · °</span><input type="number" step="0.0001" value={draft.indexCorrection} onChange={(e) => update("indexCorrection", e.target.value)} required /><small>{t("Positive values are added to Hs.", language)}</small></label>
              <label>{t("Height of eye", language)}<span className="field-unit">{t("metres", language)}</span><input type="number" step="0.1" min="0" value={draft.eyeHeight} onChange={(e) => update("eyeHeight", e.target.value)} required /></label>
            </div>
            {(currentBody?.kind === "sun" || currentBody?.kind === "moon" || draft.body === "Sun") && <label>{t("Observed limb", language)}<select value={draft.limb} onChange={(e) => update("limb", e.target.value as SunLimb)}><option value="lower">{t("Lower limb", language)}</option><option value="upper">{t("Upper limb", language)}</option><option value="centre">{t("Centre", language)}</option></select></label>}
          </div>
          <button className="primary-button" type="submit" disabled={loading}>{loading ? t("Retrieving ephemeris…", language) : t("Retrieve celestial data", language)} <span aria-hidden="true">↗</span></button>
          <button className="secondary-button" type="button" onClick={addCurrentSight} disabled={!reduction || !plotGeometry}>{t("Add sight to fix", language)}<span aria-hidden="true">＋</span></button>
          <p className="form-note">{t("Provider: U.S. Naval Observatory · Public API", language)}</p>
          {error && <div className="error-state form-error" role="alert"><strong>{t("Calculation request failed", language)}</strong><span>{t(error, language)}</span><small>{t("If this is a browser CORS error, the provider can be moved behind a backend without changing the sight workspace.", language)}</small></div>}
        </form>

        <div className="main-column">
          <section className="panel plot-panel">
            <div className="panel-heading"><div><p className="eyebrow">{t("02 / PLOTTING BOARD", language)}</p><h2>{t("Azimuth &amp; LOP construction", language)}</h2></div><span className="plot-status">{fixPosition ? t("FIX CALCULATED", language) : sights.length + t(" SIGHTS · ", language) + (reduction ? t("READY TO ADD", language) : t("SESSION", language))}</span></div>
            <div className="plot-meta"><span>{t("ASSUMED POSITION", language)}</span><strong>{positionLabel}</strong><button type="button" className="coordinate-copy" onClick={() => void copyPosition(position, "assumed")} disabled={!parsedPosition || copyFeedback === "assumed"}>{copyFeedback === "assumed" ? t("COPIED", language) : t("COPY", language)}</button><span className="plot-meta-spacer" /><span>{t("BEARING REFERENCE", language)}</span><strong>{t("TRUE NORTH", language)}</strong></div>
            <section className="dr-track-panel">
              <div className="session-sights-heading"><strong>{t("Dead-reckoning track", language)}</strong><span>{t("True heading + speed through water", language)}</span></div>
              <p className="form-note">{t("Times are UT1. Each leg must cover the interval without gaps or overlaps. Current is optional; omitted current is treated as zero.", language)}</p>
              <div className="dr-leg-form">
                <label>{t("From (UT1)", language)}<input type="datetime-local" value={drLegDraft.start} onChange={(event) => setDrLegDraft((current) => ({ ...current, start: event.target.value }))} /></label>
                <label>{t("To (UT1)", language)}<input type="datetime-local" value={drLegDraft.end} onChange={(event) => setDrLegDraft((current) => ({ ...current, end: event.target.value }))} /></label>
                <label>{t("Heading", language)}<span className="field-unit">°T</span><input type="number" min="0" max="359.9999" step="0.1" value={drLegDraft.heading} onChange={(event) => setDrLegDraft((current) => ({ ...current, heading: event.target.value }))} /></label>
                <label>{t("Speed through water", language)}<span className="field-unit">kn</span><input type="number" min="0" step="0.1" value={drLegDraft.stw} onChange={(event) => setDrLegDraft((current) => ({ ...current, stw: event.target.value }))} /></label>
                <label>{t("Current set", language)}<span className="field-unit">°T</span><input type="number" min="0" max="359.9999" step="0.1" value={drLegDraft.currentSet} onChange={(event) => setDrLegDraft((current) => ({ ...current, currentSet: event.target.value }))} /><small>{t("Direction towards which the current flows.", language)}</small></label>
                <label>{t("Current drift", language)}<span className="field-unit">kn</span><input type="number" min="0" step="0.1" value={drLegDraft.currentDrift} onChange={(event) => setDrLegDraft((current) => ({ ...current, currentDrift: event.target.value }))} /></label>
              </div>
              <button type="button" className="secondary-button" onClick={addDrLeg}>{t("Add DR leg", language)} <span aria-hidden="true">＋</span></button>
              {drLegs.length > 0 && <div className="dr-leg-list">{drLegs.map((leg, index) => <div className="dr-leg-row" key={leg.startTimestamp + "-" + leg.endTimestamp}>
                <span><strong>{t("Leg", language)} {index + 1}</strong><small>{new Date(leg.startTimestamp).toISOString().slice(0, 16).replace("T", " ")} – {new Date(leg.endTimestamp).toISOString().slice(0, 16).replace("T", " ")}</small></span>
                <span><strong>{leg.headingTrueDegrees.toFixed(1)}°T · {leg.speedThroughWaterKnots.toFixed(1)} kn</strong><small>{leg.currentSetTrueDegrees === null ? t("Zero current assumed", language) : t("Current", language) + " " + leg.currentSetTrueDegrees.toFixed(1) + "°T · " + leg.currentDriftKnots!.toFixed(1) + " kn"}</small></span>
                <button type="button" className="remove-sight" onClick={() => setDrLegs((current) => current.filter((item) => item !== leg))} aria-label={t("Remove DR leg", language)}>×</button>
              </div>)}</div>}
            </section>
            <SightMap language={language} assumedPosition={position} sights={mapSights} fixPosition={fixPosition} fixRegion={plottedState.fixResult.status === "solved" ? plottedState.fixResult.fix.cockedHat : null} />
            <div className="session-sights">
              <div className="session-sights-heading"><strong>{t("Plotting session", language)} · {sights.length} {t("sights", language)}</strong><span>{t("latest sight defines fix epoch", language)}</span></div>
              {sights.length === 0 && <p className="empty-state">{t("Reduce a sight and select “Add sight to fix” to build a multi-observation plot.", language)}</p>}
              {sights.map((sight, index) => <div className="session-sight" key={sight.id}>
                <span className="session-sight-index"><input type="checkbox" checked={!hiddenLopIds.includes(sight.id)} onChange={(event) => setHiddenLopIds((current) => event.target.checked ? current.filter((id) => id !== sight.id) : [...current, sight.id])} aria-label={t("Show LOP on chart", language) + " " + (index + 1)} /> LOP {index + 1}</span>
                <span className="session-sight-detail"><strong>{t(sight.body ?? "Sun", language)} · {sight.observedAt}</strong><small>Hs {sight.hs.toFixed(4)}° · Zn {sight.azimuth.toFixed(2)}° · {sight.interceptNauticalMiles.toFixed(2)} NM {sight.direction.toUpperCase()}</small><details className="original-sight"><summary>{t("Original observation geometry", language)}</summary><small>AP: {formatCoordinate(sight.geometry.assumedPosition.latitude, "latitude", coordinateSettings.displayFormat)} · {formatCoordinate(sight.geometry.assumedPosition.longitude, "longitude", coordinateSettings.displayFormat)}</small><small>DP: {formatCoordinate(sight.geometry.determinativePoint.latitude, "latitude", coordinateSettings.displayFormat)} · {formatCoordinate(sight.geometry.determinativePoint.longitude, "longitude", coordinateSettings.displayFormat)}</small><small>LOP: {formatCoordinate(sight.geometry.lineOfPosition.start.latitude, "latitude", coordinateSettings.displayFormat)} / {formatCoordinate(sight.geometry.lineOfPosition.start.longitude, "longitude", coordinateSettings.displayFormat)} → {formatCoordinate(sight.geometry.lineOfPosition.end.latitude, "latitude", coordinateSettings.displayFormat)} / {formatCoordinate(sight.geometry.lineOfPosition.end.longitude, "longitude", coordinateSettings.displayFormat)}</small></details></span>
                <button type="button" className="remove-sight" onClick={() => removeSight(sight.id)} aria-label={t("Remove sight ", language) + (index + 1)}>×</button>
              </div>)}
            </div>
            <div className="plot-legend"><span><i className="legend-ap" />{t("Assumed position", language)}</span><span><i className="legend-az" />{t("Azimuths", language)}</span><span><i className="legend-lop" />{t("LOPs", language)}</span><span><i className="legend-fix" />{t("Estimated fix", language)}</span></div>
            <div className="construction-note"><span className="note-icon">i</span><p>{plottedState.timeTransferMessage ?? (reduction ? t("Add this reduced observation to the session. LOPs at different times require DR transfer before a fix can be calculated.", language) : t("Retrieve celestial data and enter Hs to plot an observation. Add at least two sights to calculate a fix.", language))} The basemap is for reference only and is not an official nautical chart.</p></div>
            {fixPosition && plottedState.fixResult.status === "solved" && <>
            <div className="geographic-results fix-results">
              <div><span>ESTIMATED POSITION · {plottedState.fixResult.fix.observationCount} LOPS</span><strong>{formatCoordinate(fixPosition.latitude, "latitude", coordinateSettings.displayFormat)} · {formatCoordinate(fixPosition.longitude, "longitude", coordinateSettings.displayFormat)}</strong><button type="button" className="coordinate-copy" onClick={() => void copyPosition(fixPosition, "fix")} disabled={copyFeedback === "fix"}>{copyFeedback === "fix" ? t("COPIED", language) : t("COPY FIX", language)}</button></div>
              <div><span>{t("RMS RESIDUAL", language)}</span><strong>{plottedState.fixResult.fix.rmsResidualNauticalMiles.toFixed(3)} NM</strong></div>
              <div><span>{t("MAX RESIDUAL", language)}</span><strong>{plottedState.fixResult.fix.maxResidualNauticalMiles.toFixed(3)} NM</strong></div>
              <div><span>{t("LOP CROSSING ANGLES", language)}</span><strong>{plottedState.fixResult.fix.crossingAnglesDegrees.map((angle) => angle.toFixed(1) + "°").join(" · ")}</strong></div>
              <div><span>{t("GEOMETRY CONDITION", language)}</span><strong>{plottedState.fixResult.fix.conditionNumber.toFixed(1)} · {t(plottedState.fixResult.fix.quality === "weak" ? "WEAK GEOMETRY" : "GOOD GEOMETRY", language)}</strong></div>
              {plottedState.fixResult.fix.uncertainty ? <>
                <div><span>{t("1σ UNCERTAINTY · MAJOR AXIS", language)}</span><strong>{plottedState.fixResult.fix.uncertainty.semiMajorAxisNauticalMiles.toFixed(3)} NM</strong></div>
                <div><span>{t("1σ UNCERTAINTY · MINOR AXIS", language)}</span><strong>{plottedState.fixResult.fix.uncertainty.semiMinorAxisNauticalMiles.toFixed(3)} NM</strong></div>
                <div><span>{t("UNCERTAINTY AXIS BEARING", language)}</span><strong>{plottedState.fixResult.fix.uncertainty.majorAxisBearingDegrees.toFixed(1)}°T</strong></div>
              </> : <div><span>{t("UNCERTAINTY", language)}</span><strong>{t("Unavailable: two LOPs provide no residual degrees of freedom.", language)}</strong></div>}
            </div>
              <p className={plottedState.fixResult.fix.quality === "weak" ? "fix-warning" : "quality-note"}>{plottedState.fixResult.fix.quality === "weak" ? t("Weak LOP geometry: treat this position as indicative, not a reliable fix.", language) : t("The uncertainty ellipse is a residual-based 1σ estimate, not a guaranteed confidence region.", language)}</p>
            </>}
            {sights.length >= 2 && plottedState.fixResult.status !== "solved" && <div className="fix-warning" role="status">{t(plottedState.fixResult.message, language)}</div>}
          </section>

          <section className="panel data-panel" aria-live="polite">
            <div className="panel-heading"><div><p className="eyebrow">{t("03 / ASTRONOMICAL DATA", language)}</p><h2>{t("Celestial body data", language)}{currentBody ? " · " + (currentBody.kind === "star" ? currentBody.object : t(currentBody.object, language)) : ""}</h2></div><span className="sun-symbol">☼</span></div>
            {loading && <p className="empty-state">{t("Requesting USNO celestial-navigation data…", language)}</p>}
            {!loading && !currentBody && <p className="empty-state">{t("No ephemeris loaded for the current date, time and assumed position.", language)}</p>}
            {currentBody && <>
              <div className="data-grid">
                <DataValue label={t("Greenwich hour angle · GHA", language)} value={formatAngle(currentBody.gha)} />
                <DataValue label={t("Declination · Dec", language)} value={formatAngle(currentBody.declination)} />
                <DataValue label={t("Computed altitude · Hc", language)} value={formatAngle(currentBody!.computedAltitude)} />
                <DataValue label={t("True azimuth · Zn", language)} value={formatAngle(currentBody.azimuth)} />
              </div>
              <div className="corrections"><div className="correction-heading"><h3>{t("USNO altitude corrections · degrees", language)}</h3><span>{t(currentBody.kind === "sun" || currentBody.kind === "moon" ? "LOWER LIMB BASIS" : "CENTRE OF LIGHT", language)}</span></div>
                <DataRow label={t("Refraction", language)} value={formatAngle(currentBody.altitudeCorrections.refraction)} />
                <DataRow label={t("Semidiameter", language)} value={formatAngle(currentBody.altitudeCorrections.semidiameter)} />
                <DataRow label={t("Parallax in altitude", language)} value={formatAngle(currentBody.altitudeCorrections.parallax)} />
                <DataRow label={t("USNO correction sum", language)} value={formatAngle(currentBody.altitudeCorrections.sum)} />
              </div>
              <p className="source-note">{t("Source: USNO Celestial Navigation API · Time interpreted as UT1 · sea-level standard-refraction assumptions.", language)}</p>
            </>}
          </section>

          <section className="panel reduction-panel">
            <div className="panel-heading"><div><p className="eyebrow">{t("04 / SIGHT REDUCTION", language)}</p><h2>{t("Observed altitude &amp; intercept", language)}</h2></div><span className="step-number">Ho</span></div>
            {!currentBody && <p className="empty-state">{t("Retrieve astronomical data to calculate the sight reduction.", language)}</p>}
            {currentBody && !reduction && <p className="empty-state">{t(reductionState.error ?? "Enter a sextant altitude to calculate Ho and the intercept.", language)}</p>}
            {reduction && <>
              <div className="reduction-equation">
                <div><span>Hs</span><strong>{formatAngle(parseAngle(draft.sextantAltitude))}</strong></div><b>+</b>
                <div><span>{t("Index correction", language)}</span><strong>{formatAngle(Number(draft.indexCorrection))}</strong></div><b>+</b>
                <div><span>Dip</span><strong>{formatAngle(reduction.dipCorrection)}</strong></div><b>+</b>
                <div><span>{t("USNO altitude corrections", language)}</span><strong>{formatAngle(reduction.totalAltitudeCorrection)}</strong></div>
                <b>=</b><div className="equation-total"><span>{t("Observed altitude · Ho", language)}</span><strong>{formatAngle(reduction.observedAltitude)}</strong></div>
              </div>
              <div className="intercept-summary">
                <div><span>{t("INTERCEPT", language)}</span><strong>{reduction.interceptNauticalMiles.toFixed(2)} NM</strong></div>
                <div><span>{t("DIRECTION", language)}</span><strong className={reduction.direction}>{reduction.direction.toUpperCase()}</strong></div>
                <div><span>Ho − Hc</span><strong>{reduction.interceptMinutes >= 0 ? "+" : ""}{reduction.interceptMinutes.toFixed(2)}′</strong></div>
              </div>
              <div className="corrections">
                <DataRow label={t("Apparent altitude · Ha", language)} value={formatAngle(reduction.apparentAltitude)} />
                <DataRow label={t("Dip (height of eye)", language)} value={formatAngle(reduction.dipCorrection)} />
                <DataRow label={t("Refraction", language)} value={formatAngle(reduction.refractionCorrection)} />
                <DataRow label={t("Semidiameter · ", language) + ((currentBody?.kind === "sun" || currentBody?.kind === "moon") ? draft.limb + t(" limb", language) : t("not applicable", language))} value={formatAngle(reduction.semidiameterCorrection)} />
                <DataRow label={t("Parallax in altitude", language)} value={formatAngle(reduction.parallaxCorrection)} />
                <DataRow label={t("Observed altitude · Ho", language)} value={formatAngle(reduction.observedAltitude)} />
                <DataRow label={t("Computed altitude · Hc", language)} value={formatAngle(currentBody!.computedAltitude)} />
              </div>
              <p className="source-note">{t("Convention: positive Ho − Hc = Toward; negative = Away. One arcminute of altitude equals one nautical mile of intercept.", language)}</p>
            </>}
          </section>
        </div>
      </section>
      </>}
      <footer><span>AZIMUTE POLARIS</span><span>{t("EARLY DEVELOPMENT · NOT FOR NAVIGATIONAL USE", language)}</span></footer>
    </main>
  );
}

function DataValue({ label, value }: { label: string; value: string }) { return <div className="data-value"><span>{label}</span><strong>{value}</strong></div>; }
function DataRow({ label, value }: { label: string; value: string }) { return <div className="data-row"><span>{label}</span><strong>{value}</strong></div>;
}
