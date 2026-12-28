import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { usnoCelnavProvider } from "./services/astronomy/usno-celnav-provider";
import type { CelestialBodyData } from "./services/astronomy/astronomical-data-provider";

type Limb = "lower" | "upper" | "centre";
interface SightDraft {
  date: string; timeUt1: string; latitude: string; longitude: string;
  sextantAltitude: string; indexCorrection: string; eyeHeight: string; limb: Limb;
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

export default function App() {
  const [draft, setDraft] = useState<SightDraft>(() => {
    try {
      const saved = localStorage.getItem("azimute-polaris:sight-draft");
      return saved ? { ...initialDraft, ...JSON.parse(saved) as Partial<SightDraft> } : initialDraft;
    } catch { return initialDraft; }
  });
  const [sun, setSun] = useState<CelestialBodyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => { localStorage.setItem("azimute-polaris:sight-draft", JSON.stringify(draft)); }, [draft]);

  const positionLabel = useMemo(() => {
    const lat = Number(draft.latitude), lon = Number(draft.longitude);
    return Number.isFinite(lat) && Number.isFinite(lon) ? lat.toFixed(4) + "°, " + lon.toFixed(4) + "°" : "Position not set";
  }, [draft.latitude, draft.longitude]);

  function update<K extends keyof SightDraft>(key: K, value: SightDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(null); setSun(null);
    const latitude = Number(draft.latitude), longitude = Number(draft.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setError("Enter a valid latitude (−90 to 90) and longitude (−180 to 180)."); return;
    }
    setLoading(true);
    try {
      setSun(await usnoCelnavProvider.getSunData({ date: draft.date, timeUt1: draft.timeUt1, latitude, longitude }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to retrieve astronomical data.");
    } finally { setLoading(false); }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="./" aria-label="Azimute Polaris home">
          <span className="brand-mark">✳</span><span><strong>AZIMUTE</strong><em>POLARIS</em></span>
        </a>
        <div className="topbar-right"><span className="connection-indicator"><i /> LOCAL WORKSPACE</span><span className="product-label">CELESTIAL NAVIGATION</span></div>
      </header>

      <section className="page-heading">
        <div>
          <p className="eyebrow">CELESTIAL NAVIGATION · SIGHT WORKSPACE</p>
          <h1>Plot your sights.</h1>
          <p className="lede">From sextant observation to a plotted line of position. Record the sight, inspect the astronomical data and build the construction.</p>
        </div>
        <div className="session-chip"><span>SESSION</span><strong>UNTITLED · LOCAL</strong></div>
      </section>

      <section className="workspace">
        <form className="panel observation-panel" onSubmit={handleSubmit}>
          <div className="panel-heading"><div><p className="eyebrow">01 / OBSERVATION</p><h2>Sun sight</h2></div><span className="step-number">Hs</span></div>
          <div className="field-section">
            <h3>Time &amp; assumed position</h3>
            <label>Date<input type="date" value={draft.date} onChange={(e) => update("date", e.target.value)} required /></label>
            <label>Observation time <span className="field-unit">UT1</span>
              <input type="time" step="1" value={draft.timeUt1} onChange={(e) => update("timeUt1", e.target.value)} required />
              <small>USNO expects UT1. UTC conversion is not yet applied.</small>
            </label>
            <div className="coordinate-grid">
              <label>Latitude <span className="field-unit">N +</span><input type="number" step="any" min="-90" max="90" value={draft.latitude} onChange={(e) => update("latitude", e.target.value)} required /></label>
              <label>Longitude <span className="field-unit">E +</span><input type="number" step="any" min="-180" max="180" value={draft.longitude} onChange={(e) => update("longitude", e.target.value)} required /></label>
            </div>
          </div>
          <div className="field-section">
            <h3>Sextant observation</h3>
            <label>Sextant altitude <span className="field-unit">Hs · degrees</span><input type="number" step="0.0001" min="0" max="90" placeholder="e.g. 42.3817" value={draft.sextantAltitude} onChange={(e) => update("sextantAltitude", e.target.value)} /></label>
            <div className="coordinate-grid">
              <label>Index correction <span className="field-unit">°</span><input type="number" step="0.0001" value={draft.indexCorrection} onChange={(e) => update("indexCorrection", e.target.value)} /></label>
              <label>Height of eye <span className="field-unit">metres</span><input type="number" step="0.1" min="0" value={draft.eyeHeight} onChange={(e) => update("eyeHeight", e.target.value)} /></label>
            </div>
            <label>Observed limb<select value={draft.limb} onChange={(e) => update("limb", e.target.value as Limb)}><option value="lower">Lower limb</option><option value="upper">Upper limb</option><option value="centre">Centre</option></select></label>
          </div>
          <button className="primary-button" type="submit" disabled={loading}>{loading ? "Retrieving ephemeris…" : "Calculate astronomical data"} <span aria-hidden="true">↗</span></button>
          <p className="form-note">Provider: U.S. Naval Observatory · Public API</p>
        </form>

        <div className="main-column">
          <section className="panel plot-panel">
            <div className="panel-heading"><div><p className="eyebrow">02 / PLOTTING BOARD</p><h2>Azimuth construction</h2></div><span className="plot-status">{sun ? "AZIMUTH AVAILABLE" : "AWAITING SIGHT DATA"}</span></div>
            <div className="plot-meta"><span>ASSUMED POSITION</span><strong>{positionLabel}</strong><span className="plot-meta-spacer" /><span>BEARING REFERENCE</span><strong>TRUE NORTH</strong></div>
            <AzimuthPlot azimuth={sun?.azimuth ?? null} />
            <div className="plot-legend"><span><i className="legend-ap" /> Assumed position</span><span><i className="legend-az" /> Sun azimuth</span><span><i className="legend-lop" /> Line of position · pending reduction</span></div>
            <div className="construction-note"><span className="note-icon">i</span><p>{sun ? "The Sun's true azimuth is plotted from the assumed position. The intercept and LOP will appear once the observed-altitude reduction is implemented and validated." : "Enter an observation and retrieve the Sun's ephemeris to place its azimuth on the plotting board."}</p></div>
          </section>

          <section className="panel data-panel" aria-live="polite">
            <div className="panel-heading"><div><p className="eyebrow">03 / ASTRONOMICAL DATA</p><h2>Sun parameters</h2></div><span className="sun-symbol">☼</span></div>
            {loading && <p className="empty-state">Requesting USNO celestial-navigation data…</p>}
            {error && <div className="error-state" role="alert"><strong>Data request failed</strong><span>{error}</span><small>If this is a browser CORS error, the provider can be moved behind a backend without changing the sight workspace.</small></div>}
            {!loading && !error && !sun && <p className="empty-state">No ephemeris loaded. The values returned by the provider will be shown here, with their units and source.</p>}
            {sun && <>
              <div className="data-grid">
                <DataValue label="Greenwich hour angle · GHA" value={formatAngle(sun.gha)} />
                <DataValue label="Declination · Dec" value={formatAngle(sun.declination)} />
                <DataValue label="Computed altitude · Hc" value={formatAngle(sun.computedAltitude)} />
                <DataValue label="True azimuth · Zn" value={formatAngle(sun.azimuth)} />
              </div>
              <div className="corrections"><div className="correction-heading"><h3>USNO altitude corrections</h3><span>DEGREES</span></div>
                <DataRow label="Refraction" value={formatAngle(sun.altitudeCorrections.refraction)} />
                <DataRow label="Semidiameter" value={formatAngle(sun.altitudeCorrections.semidiameter)} />
                <DataRow label="Parallax in altitude" value={formatAngle(sun.altitudeCorrections.parallax)} />
                <DataRow label="Total correction" value={formatAngle(sun.altitudeCorrections.sum)} />
              </div>
              <p className="source-note">Source: USNO Celestial Navigation API · Time input interpreted as UT1.</p>
            </>}
          </section>
        </div>
      </section>
      <footer><span>AZIMUTE POLARIS</span><span>EARLY DEVELOPMENT · NOT FOR NAVIGATIONAL USE</span></footer>
    </main>
  );
}

function AzimuthPlot({ azimuth }: { azimuth: number | null }) {
  const centre = 250, radius = 190;
  const endpoint = azimuth === null ? null : { x: centre + Math.sin(azimuth * Math.PI / 180) * radius, y: centre - Math.cos(azimuth * Math.PI / 180) * radius };
  return (
    <div className="plot-canvas">
      <svg viewBox="0 0 500 500" role="img" aria-label={azimuth === null ? "Empty plotting board" : "Sun azimuth " + azimuth.toFixed(2) + " degrees from true north"}>
        <defs><pattern id="plot-grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke="rgba(150,180,194,.10)" strokeWidth=".7" /></pattern></defs>
        <rect width="500" height="500" fill="url(#plot-grid)" />
        {[65,125,185].map((r) => <circle key={r} cx={centre} cy={centre} r={r} className="range-ring" />)}
        <path d="M250 28 V472 M28 250 H472" className="plot-axis" />
        <path d="M250 48 l-6 12 h12 z" className="north-arrow" />
        <text x="250" y="23" textAnchor="middle" className="compass-label">N</text><text x="477" y="254" textAnchor="end" className="compass-label">E</text><text x="250" y="490" textAnchor="middle" className="compass-label">S</text><text x="23" y="254" className="compass-label">W</text>
        {endpoint && <g><line x1={centre} y1={centre} x2={endpoint.x} y2={endpoint.y} className="azimuth-line" /><circle cx={endpoint.x} cy={endpoint.y} r="5" className="azimuth-endpoint" /><text x={endpoint.x + (endpoint.x < centre ? -12 : 12)} y={endpoint.y - 12} textAnchor={endpoint.x < centre ? "end" : "start"} className="azimuth-label">SUN · {azimuth?.toFixed(1)}°</text></g>}
        <circle cx={centre} cy={centre} r="7" className="ap-point" /><circle cx={centre} cy={centre} r="14" className="ap-halo" /><text x="265" y="274" className="ap-label">AP</text>
      </svg>
      <div className="plot-scale">SCHEMATIC BEARING VIEW · NOT A GEOGRAPHIC CHART</div>
    </div>
  );
}
function DataValue({ label, value }: { label: string; value: string }) { return <div className="data-value"><span>{label}</span><strong>{value}</strong></div>; }
function DataRow({ label, value }: { label: string; value: string }) { return <div className="data-row"><span>{label}</span><strong>{value}</strong></div>;