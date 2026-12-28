import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { usnoCelnavProvider } from "./services/astronomy/usno-celnav-provider";
import type { CelestialBodyData } from "./services/astronomy/astronomical-data-provider";
import { reduceSunSight } from "./services/navigation/sight-reduction";
import type { SightReductionResult, SunLimb } from "./services/navigation/sight-reduction";
import { buildSightPlotGeometry } from "./services/navigation/geodesy";
import type { SightPlotGeometry } from "./services/navigation/geodesy";

interface SightDraft {
  date: string; timeUt1: string; latitude: string; longitude: string;
  sextantAltitude: string; indexCorrection: string; eyeHeight: string; limb: SunLimb;
}
const today = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
};
const initialDraft: SightDraft = {
  date: today(), timeUt1: "12:00:00", latitude: "38.7223", longitude: "-9.1393",
  sextantAltitude: "", indexCorrection: "0", eyeHeight: "2", limb: "lower",
};
const formatAngle = (value: number) => value.toFixed(4) + "°";
const formatCoordinate = (value: number, positive: string, negative: string) =>
  Math.abs(value).toFixed(5) + "° " + (value < 0 ? negative : positive);
const requestKey = (draft: SightDraft) => [draft.date, draft.timeUt1, draft.latitude, draft.longitude].join("|");

export default function App() {
  const [draft, setDraft] = useState<SightDraft>(() => {
    try {
      const saved = localStorage.getItem("azimute-polaris:sight-draft");
      return saved ? { ...initialDraft, ...JSON.parse(saved) as Partial<SightDraft> } : initialDraft;
    } catch { return initialDraft; }
  });
  const [sun, setSun] = useState<CelestialBodyData | null>(null);
  const [sunContextKey, setSunContextKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => { localStorage.setItem("azimute-polaris:sight-draft", JSON.stringify(draft)); }, [draft]);

  const position = useMemo(() => ({ latitude: Number(draft.latitude), longitude: Number(draft.longitude) }), [draft.latitude, draft.longitude]);
  const positionLabel = useMemo(() =>
    Number.isFinite(position.latitude) && Number.isFinite(position.longitude)
      ? formatCoordinate(position.latitude, "N", "S") + " · " + formatCoordinate(position.longitude, "E", "W")
      : "Position not set", [position]);

  function update<K extends keyof SightDraft>(key: K, value: SightDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const currentSun = sunContextKey === requestKey(draft) ? sun : null;
  const reductionState = useMemo((): { result: SightReductionResult | null; error: string | null } => {
    if (!currentSun || draft.sextantAltitude.trim() === "") return { result: null, error: null };
    try {
      const hs = Number(draft.sextantAltitude);
      const ic = Number(draft.indexCorrection);
      const eye = Number(draft.eyeHeight);
      if (![hs, ic, eye].every(Number.isFinite)) throw new Error("Hs, index correction and height of eye must be valid numbers.");
      return { result: reduceSunSight({
        sextantAltitude: hs, indexCorrection: ic, heightOfEyeMetres: eye, limb: draft.limb,
        computedAltitude: currentSun.computedAltitude, azimuth: currentSun.azimuth,
        altitudeCorrections: currentSun.altitudeCorrections,
      }), error: null };
    } catch (cause) {
      return { result: null, error: cause instanceof Error ? cause.message : "Unable to reduce this sight." };
    }
  }, [currentSun, draft.sextantAltitude, draft.indexCorrection, draft.eyeHeight, draft.limb]);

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null);
    const latitude = Number(draft.latitude), longitude = Number(draft.longitude);
    const hs = Number(draft.sextantAltitude), ic = Number(draft.indexCorrection), eye = Number(draft.eyeHeight);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setError("Enter a valid latitude (−90 to 90) and longitude (−180 to 180)."); return;
    }
    if (draft.sextantAltitude.trim() === "" || !Number.isFinite(hs) || hs < 0 || hs > 90 ||
        !Number.isFinite(ic) || !Number.isFinite(eye) || eye < 0) {
      setError("Enter a valid Hs (0°–90°), signed index correction and non-negative height of eye."); return;
    }
    setLoading(true);
    try {
      const key = requestKey(draft);
      const result = await usnoCelnavProvider.getSunData({ date: draft.date, timeUt1: draft.timeUt1, latitude, longitude });
      setSun(result); setSunContextKey(key);
    } catch (cause) {
      setSun(null); setSunContextKey(null);
      setError(cause instanceof Error ? cause.message : "Unable to retrieve astronomical data.");
    } finally { setLoading(false); }
  }

  const reduction = reductionState.result;
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="./" aria-label="Azimute Polaris home"><span className="brand-mark">✳</span><span><strong>AZIMUTE</strong><em>POLARIS</em></span></a>
        <div className="topbar-right"><span className="connection-indicator"><i /> LOCAL WORKSPACE</span><span className="product-label">CELESTIAL NAVIGATION</span></div>
      </header>

      <section className="page-heading">
        <div><p className="eyebrow">CELESTIAL NAVIGATION · SIGHT WORKSPACE</p><h1>Plot your sights.</h1><p className="lede">Reduce a sextant observation, determine the intercept and construct a geographic line of position.</p></div>
        <div className="session-chip"><span>SESSION</span><strong>UNTITLED · LOCAL</strong></div>
      </section>

      <section className="workspace">
        <form className="panel observation-panel" onSubmit={handleSubmit}>
          <div className="panel-heading"><div><p className="eyebrow">01 / OBSERVATION</p><h2>Sun sight</h2></div><span className="step-number">Hs</span></div>
          <div className="field-section">
            <h3>Time &amp; assumed position</h3>
            <label>Date<input type="date" value={draft.date} onChange={(e) => update("date", e.target.value)} required /></label>
            <label>Observation time <span className="field-unit">UT1</span><input type="time" step="1" value={draft.timeUt1} onChange={(e) => update("timeUt1", e.target.value)} required /><small>USNO expects UT1. UTC conversion is not yet applied.</small></label>
            <div className="coordinate-grid">
              <label>Latitude <span className="field-unit">N +</span><input type="number" step="any" min="-90" max="90" value={draft.latitude} onChange={(e) => update("latitude", e.target.value)} required /></label>
              <label>Longitude <span className="field-unit">E +</span><input type="number" step="any" min="-180" max="180" value={draft.longitude} onChange={(e) => update("longitude", e.target.value)} required /></label>
            </div>
          </div>
          <div className="field-section">
            <h3>Sextant observation</h3>
            <label>Sextant altitude <span className="field-unit">Hs · degrees</span><input type="number" step="0.0001" min="0" max="90" placeholder="e.g. 42.3817" value={draft.sextantAltitude} onChange={(e) => update("sextantAltitude", e.target.value)} required /></label>
            <div className="coordinate-grid">
              <label>Index correction <span className="field-unit">signed · °</span><input type="number" step="0.0001" value={draft.indexCorrection} onChange={(e) => update("indexCorrection", e.target.value)} required /><small>Positive values are added to Hs.</small></label>
              <label>Height of eye <span className="field-unit">metres</span><input type="number" step="0.1" min="0" value={draft.eyeHeight} onChange={(e) => update("eyeHeight", e.target.value)} required /></label>
            </div>
            <label>Observed limb<select value={draft.limb} onChange={(e) => update("limb", e.target.value as SunLimb)}><option value="lower">Lower limb</option><option value="upper">Upper limb</option><option value="centre">Centre</option></select></label>
          </div>
          <button className="primary-button" type="submit" disabled={loading}>{loading ? "Retrieving ephemeris…" : "Reduce Sun sight"} <span aria-hidden="true">↗</span></button>
          <p className="form-note">Provider: U.S. Naval Observatory · Public API</p>
          {error && <div className="error-state form-error" role="alert"><strong>Calculation request failed</strong><span>{error}</span><small>If this is a browser CORS error, the provider can be moved behind a backend without changing the sight workspace.</small></div>}
        </form>

        <div className="main-column">
          <section className="panel plot-panel">
            <div className="panel-heading"><div><p className="eyebrow">02 / PLOTTING BOARD</p><h2>Azimuth &amp; LOP construction</h2></div><span className="plot-status">{reduction ? "LOP CALCULATED" : currentSun ? "AZIMUTH AVAILABLE" : "AWAITING SIGHT DATA"}</span></div>
            <div className="plot-meta"><span>ASSUMED POSITION</span><strong>{positionLabel}</strong><span className="plot-meta-spacer" /><span>BEARING REFERENCE</span><strong>TRUE NORTH</strong></div>
            <AzimuthPlot azimuth={currentSun?.azimuth ?? null} reduction={reduction} />
            <div className="plot-legend"><span><i className="legend-ap" /> Assumed position</span><span><i className="legend-az" /> Zn / intercept</span><span><i className="legend-lop" /> Line of position</span></div>
            <div className="construction-note"><span className="note-icon">i</span><p>{reduction ? "The determinative point and perpendicular LOP are calculated geodesically. The drawing is a schematic bearing view; use the coordinates below for geographic plotting." : "Enter Hs and retrieve the Sun's ephemeris to calculate Ho, the intercept and the LOP."}</p></div>
            {plotGeometry && <div className="geographic-results">
              <div><span>DETERMINATIVE POINT</span><strong>{formatCoordinate(plotGeometry.determinativePoint.latitude, "N", "S")} · {formatCoordinate(plotGeometry.determinativePoint.longitude, "E", "W")}</strong></div>
              <div><span>LOP START</span><strong>{formatCoordinate(plotGeometry.lineOfPosition.start.latitude, "N", "S")} · {formatCoordinate(plotGeometry.lineOfPosition.start.longitude, "E", "W")}</strong></div>
              <div><span>LOP END</span><strong>{formatCoordinate(plotGeometry.lineOfPosition.end.latitude, "N", "S")} · {formatCoordinate(plotGeometry.lineOfPosition.end.longitude, "E", "W")}</strong></div>
            </div>}
          </section>

          <section className="panel data-panel" aria-live="polite">
            <div className="panel-heading"><div><p className="eyebrow">03 / ASTRONOMICAL DATA</p><h2>Sun parameters</h2></div><span className="sun-symbol">☼</span></div>
            {loading && <p className="empty-state">Requesting USNO celestial-navigation data…</p>}
            {!loading && !currentSun && <p className="empty-state">No ephemeris loaded for the current date, time and assumed position.</p>}
            {currentSun && <>
              <div className="data-grid">
                <DataValue label="Greenwich hour angle · GHA" value={formatAngle(currentSun.gha)} />
                <DataValue label="Declination · Dec" value={formatAngle(currentSun.declination)} />
                <DataValue label="Computed altitude · Hc" value={formatAngle(currentSun!.computedAltitude)} />
                <DataValue label="True azimuth · Zn" value={formatAngle(currentSun.azimuth)} />
              </div>
              <div className="corrections"><div className="correction-heading"><h3>USNO altitude corrections · degrees</h3><span>LOWER LIMB BASIS</span></div>
                <DataRow label="Refraction" value={formatAngle(currentSun.altitudeCorrections.refraction)} />
                <DataRow label="Semidiameter" value={formatAngle(currentSun.altitudeCorrections.semidiameter)} />
                <DataRow label="Parallax in altitude" value={formatAngle(currentSun.altitudeCorrections.parallax)} />
                <DataRow label="USNO sum (lower limb)" value={formatAngle(currentSun.altitudeCorrections.sum)} />
              </div>
              <p className="source-note">Source: USNO Celestial Navigation API · Time interpreted as UT1 · sea-level standard-refraction assumptions.</p>
            </>}
          </section>

          <section className="panel reduction-panel">
            <div className="panel-heading"><div><p className="eyebrow">04 / SIGHT REDUCTION</p><h2>Observed altitude &amp; intercept</h2></div><span className="step-number">Ho</span></div>
            {!currentSun && <p className="empty-state">Retrieve astronomical data to calculate the sight reduction.</p>}
            {currentSun && !reduction && <p className="empty-state">{reductionState.error ?? "Enter a sextant altitude to calculate Ho and the intercept."}</p>}
            {reduction && <>
              <div className="reduction-equation">
                <div><span>Hs</span><strong>{formatAngle(Number(draft.sextantAltitude))}</strong></div><b>+</b>
                <div><span>Index correction</span><strong>{formatAngle(Number(draft.indexCorrection))}</strong></div><b>+</b>
                <div><span>Dip</span><strong>{formatAngle(reduction.dipCorrection)}</strong></div><b>+</b>
                <div><span>USNO altitude corrections</span><strong>{formatAngle(reduction.totalAltitudeCorrection)}</strong></div>
                <b>=</b><div className="equation-total"><span>Observed altitude · Ho</span><strong>{formatAngle(reduction.observedAltitude)}</strong></div>
              </div>
              <div className="intercept-summary">
                <div><span>INTERCEPT</span><strong>{reduction.interceptNauticalMiles.toFixed(2)} NM</strong></div>
                <div><span>DIRECTION</span><strong className={reduction.direction}>{reduction.direction.toUpperCase()}</strong></div>
                <div><span>Ho − Hc</span><strong>{reduction.interceptMinutes >= 0 ? "+" : ""}{reduction.interceptMinutes.toFixed(2)}′</strong></div>
              </div>
              <div className="corrections">
                <DataRow label="Apparent altitude · Ha" value={formatAngle(reduction.apparentAltitude)} />
                <DataRow label="Dip (height of eye)" value={formatAngle(reduction.dipCorrection)} />
                <DataRow label="Refraction" value={formatAngle(reduction.refractionCorrection)} />
                <DataRow label={"Semidiameter · " + draft.limb + " limb"} value={formatAngle(reduction.semidiameterCorrection)} />
                <DataRow label="Parallax in altitude" value={formatAngle(reduction.parallaxCorrection)} />
                <DataRow label="Observed altitude · Ho" value={formatAngle(reduction.observedAltitude)} />
                <DataRow label="Computed altitude · Hc" value={formatAngle(currentSun!.computedAltitude)} />
              </div>
              <p className="source-note">Convention: positive Ho − Hc = Toward; negative = Away. One arcminute of altitude equals one nautical mile of intercept.</p>
            </>}
          </section>
        </div>
      </section>
      <footer><span>AZIMUTE POLARIS</span><span>EARLY DEVELOPMENT · NOT FOR NAVIGATIONAL USE</span></footer>
    </main>
  );
}

function AzimuthPlot({ azimuth, reduction }: { azimuth: number | null; reduction: SightReductionResult | null }) {
  const centre = 250, radius = 190;
  const radians = (azimuth ?? 0) * Math.PI / 180;
  const endpoint = azimuth === null ? null : { x: centre + Math.sin(radians) * radius, y: centre - Math.cos(radians) * radius };
  const signedBearing = reduction?.direction === "away" ? (azimuth ?? 0) + 180 : (azimuth ?? 0);
  const interceptPixels = reduction ? Math.min(145, Math.max(0, reduction.interceptNauticalMiles * 2)) : 0;
  const pointRadians = signedBearing * Math.PI / 180;
  const point = { x: centre + Math.sin(pointRadians) * interceptPixels, y: centre - Math.cos(pointRadians) * interceptPixels };
  const lopRadians = ((azimuth ?? 0) + 90) * Math.PI / 180;
  const lopStart = { x: point.x - Math.sin(lopRadians) * 145, y: point.y + Math.cos(lopRadians) * 145 };
  const lopEnd = { x: point.x + Math.sin(lopRadians) * 145, y: point.y - Math.cos(lopRadians) * 145 };
  return (
    <div className="plot-canvas">
      <svg viewBox="0 0 500 500" role="img" aria-label={reduction ? "Schematic azimuth and line of position plot" : "Schematic azimuth plotting board"}>
        <defs><pattern id="plot-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke="rgba(150,180,194,.10)" strokeWidth=".7" /></pattern></defs>
        <rect width="500" height="500" fill="url(#plot-grid)" />
        {[65,125,185].map((r) => <circle key={r} cx={centre} cy={centre} r={r} className="range-ring" />)}
        <path d="M250 28 V472 M28 250 H472" className="plot-axis" />
        <path d="M250 48 l-6 12 h12 z" className="north-arrow" />
        <text x="250" y="23" textAnchor="middle" className="compass-label">N</text><text x="477" y="254" textAnchor="end" className="compass-label">E</text><text x="250" y="490" textAnchor="middle" className="compass-label">S</text><text x="23" y="254" className="compass-label">W</text>
        {endpoint && <g><line x1={centre} y1={centre} x2={endpoint.x} y2={endpoint.y} className="azimuth-line" /><text x={endpoint.x + (endpoint.x < centre ? -12 : 12)} y={endpoint.y - 12} textAnchor={endpoint.x < centre ? "end" : "start"} className="azimuth-label">Zn {azimuth?.toFixed(1)}°</text></g>}
        {reduction && <g><line x1={lopStart.x} y1={lopStart.y} x2={lopEnd.x} y2={lopEnd.y} className="lop-line" /><circle cx={point.x} cy={point.y} r="5" className="dp-point" /><text x={point.x + 10} y={point.y - 10} className="dp-label">DP</text></g>}
        <circle cx={centre} cy={centre} r="7" className="ap-point" /><circle cx={centre} cy={centre} r="14" className="ap-halo" /><text x="265" y="274" className="ap-label">AP</text>
      </svg>
      <div className="plot-scale">SCHEMATIC BEARING VIEW · NOT A GEOGRAPHIC CHART · INTERCEPT SCALE COMPRESSED</div>
    </div>
  );
}
function DataValue({ label, value }: { label: string; value: string }) { return <div className="data-value"><span>{label}</span><strong>{value}</strong></div>; }
function DataRow({ label, value }: { label: string; value: string }) { return <div className="data-row"><span>{label}</span><strong>{value}</strong></div>;
}
