import { useState } from "react";
import type { FormEvent } from "react";
import { usnoCelnavProvider } from "./services/astronomy/usno-celnav-provider";
import type { CelestialBodyData } from "./services/astronomy/astronomical-data-provider";

const today = new Date().toISOString().slice(0, 10);
const formatDegrees = (value: number) => value.toFixed(5) + "°";

export default function App() {
  const [date, setDate] = useState(today);
  const [timeUt1, setTimeUt1] = useState("12:00:00");
  const [latitude, setLatitude] = useState("38.7223");
  const [longitude, setLongitude] = useState("-9.1393");
  const [sun, setSun] = useState<CelestialBodyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSun(null);
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!date || !timeUt1 || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setError("Enter a valid date, UT1 time, latitude and longitude.");
      return;
    }
    setLoading(true);
    try {
      const result = await usnoCelnavProvider.getSunData({
        date, timeUt1, latitude: lat, longitude: lon,
      });
      setSun(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to retrieve astronomical data.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="./" aria-label="Azimute Polaris home">
          <span className="brand-mark">✳</span>
          <span><strong>AZIMUTE</strong><em>POLARIS</em></span>
        </a>
        <span className="product-label">CELESTIAL NAVIGATION</span>
      </header>

      <section className="intro">
        <p className="eyebrow">FIRST LIGHT · ASTRONOMICAL DATA</p>
        <h1>Navigate by the stars.</h1>
        <p className="lede">The first technical slice of Azimute Polaris: retrieving Sun almanac data for an assumed position and time.</p>
      </section>

      <section className="workspace">
        <form className="panel input-panel" onSubmit={handleSubmit}>
          <div className="panel-heading">
            <div><p className="eyebrow">OBSERVATION CONTEXT</p><h2>Assumed position &amp; time</h2></div>
            <span className="step-number">01</span>
          </div>
          <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          <label>Time (UT1)
            <input type="time" step="1" value={timeUt1} onChange={(event) => setTimeUt1(event.target.value)} required />
            <small>USNO Celestial Navigation API expects UT1, not UTC.</small>
          </label>
          <div className="coordinate-grid">
            <label>Latitude · North +
              <input inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} required />
            </label>
            <label>Longitude · East +
              <input inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} required />
            </label>
          </div>
          <button type="submit" disabled={loading}>{loading ? "Retrieving data…" : "Retrieve Sun data"}<span aria-hidden="true">↗</span></button>
          <p className="form-note">Data provider: U.S. Naval Observatory · Public API</p>
        </form>

        <section className="panel results-panel" aria-live="polite">
          <div className="panel-heading">
            <div><p className="eyebrow">CELESTIAL DATA</p><h2>Sun sight parameters</h2></div>
            <span className="sun-symbol">☼</span>
          </div>
          {loading && <p className="empty-state">Calculating astronomical data…</p>}
          {error && <div className="error-state" role="alert">{error}</div>}
          {!loading && !error && !sun && <p className="empty-state">Submit an observation context to retrieve the Sun’s GHA, declination, computed altitude, azimuth and altitude corrections.</p>}
          {sun && <>
            <div className="data-grid">
              <DataValue label="GHA" value={formatDegrees(sun.gha)} />
              <DataValue label="Declination" value={formatDegrees(sun.declination)} />
              <DataValue label="Computed altitude · Hc" value={formatDegrees(sun.computedAltitude)} />
              <DataValue label="True azimuth · Zn" value={formatDegrees(sun.azimuth)} />
            </div>
            <div className="corrections">
              <h3>USNO altitude corrections</h3>
              <DataRow label="Refraction" value={formatDegrees(sun.altitudeCorrections.refraction)} />
              <DataRow label="Semidiameter" value={formatDegrees(sun.altitudeCorrections.semidiameter)} />
              <DataRow label="Parallax in altitude" value={formatDegrees(sun.altitudeCorrections.parallax)} />
              <DataRow label="Total correction" value={formatDegrees(sun.altitudeCorrections.sum)} />
            </div>
          </>}
        </section>
      </section>

      <footer><span>AZIMUTE POLARIS</span><span>EARLY DEVELOPMENT · NOT FOR NAVIGATIONAL USE</span></footer>
    </main>
  );
}

function DataValue({ label, value }: { label: string; value: string }) {
  return <div className="data-value"><span>{label}</span><strong>{value}</strong></div>;
}
function DataRow({ label, value }: { label: string; value: string }) {
  return <div className="data-row"><span>{label}</span><strong>{value}</strong></div>;
}