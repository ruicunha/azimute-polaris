import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { usnoCelnavProvider } from "../../services/astronomy/usno-celnav-provider";
import type { AlmanacBodyData, AlmanacTimeStep } from "../../services/astronomy/nautical-almanac";
import { shiftUt1 } from "../../services/astronomy/nautical-almanac";
import { parseCoordinate } from "../../services/navigation/coordinates";
import { translate } from "../../services/i18n";
import type { Language } from "../../services/i18n";

interface Props { language: Language; }

const nowUt1 = () => {
  const now = new Date();
  return { date: now.toISOString().slice(0, 10), time: now.toISOString().slice(11, 19) };
};
const angle = (value: number) => value.toFixed(4) + "°";
const declination = (value: number) => Math.abs(value).toFixed(4) + "° " + (value < 0 ? "S" : "N");
const kindOrder = { sun: 0, moon: 1, planet: 2, star: 3 } as const;

export function NauticalAlmanac({ language }: Props) {
  const initial = nowUt1();
  const [date, setDate] = useState(initial.date);
  const [timeUt1, setTimeUt1] = useState(initial.time);
  const [latitude, setLatitude] = useState("38.7223");
  const [longitude, setLongitude] = useState("-9.1393");
  const [step, setStep] = useState<AlmanacTimeStep>("hour");
  const [bodies, setBodies] = useState<AlmanacBodyData[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = (value: string) => translate(value, language);
  const key = [date, timeUt1, latitude, longitude].join("|");
  const availableBodies = useMemo(() => [...bodies].sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.object.localeCompare(b.object)), [bodies]);

  async function retrieve(next = { date, timeUt1 }) {
    setError(null);
    let lat: number, lon: number;
    try {
      lat = parseCoordinate(latitude, "latitude");
      lon = parseCoordinate(longitude, "longitude");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enter valid latitude and longitude coordinates.");
      return;
    }
    setLoading(true);
    try {
      const result = await usnoCelnavProvider.getAlmanacData({ date: next.date, timeUt1: next.timeUt1, latitude: lat, longitude: lon });
      setBodies(result);
      setDate(next.date);
      setTimeUt1(next.timeUt1);
      setLoadedKey([next.date, next.timeUt1, latitude, longitude].join("|"));
    } catch (cause) {
      setBodies([]);
      setLoadedKey(null);
      setError(cause instanceof Error ? cause.message : "Unable to retrieve nautical almanac data.");
    } finally { setLoading(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void retrieve();
  }

  function move(direction: -1 | 1) {
    try {
      const next = shiftUt1(date, timeUt1, step, direction);
      void retrieve(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enter a valid UT1 date and time.");
    }
  }

  const isCurrent = loadedKey === key;
  return (
    <section className="almanac-view">
      <div className="page-heading almanac-heading">
        <div>
          <p className="eyebrow">{t("CELESTIAL NAVIGATION · REFERENCE")}</p>
          <h1>{t("Nautical almanac.")}</h1>
          <p className="lede">{t("Inspect the available celestial ephemerides for a selected UT1 date and time.")}</p>
        </div>
        <div className="session-chip"><span>{t("DATA SOURCE")}</span><strong>USNO · Celestial Navigation API</strong></div>
      </div>

      <section className="panel almanac-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">{t("01 / TIME & POSITION")}</p><h2>{t("Almanac context")}</h2></div>
          <span className="step-number">UT1</span>
        </div>
        <form onSubmit={submit}>
          <div className="almanac-controls">
            <label>{t("Date")}<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
            <label>{t("Time")} · UT1<input type="time" step="1" value={timeUt1} onChange={(event) => setTimeUt1(event.target.value)} required /></label>
            <label>{t("Latitude")}<input type="text" value={latitude} onChange={(event) => setLatitude(event.target.value)} required /></label>
            <label>{t("Longitude")}<input type="text" value={longitude} onChange={(event) => setLongitude(event.target.value)} required /></label>
          </div>
          <div className="almanac-actions">
            <label className="step-select">{t("Time step")}<select value={step} onChange={(event) => setStep(event.target.value as AlmanacTimeStep)}>
              <option value="minute">{t("1 minute")}</option>
              <option value="ten-minutes">{t("10 minutes")}</option>
              <option value="hour">{t("1 hour")}</option>
              <option value="six-hours">{t("6 hours")}</option>
              <option value="day">{t("1 day")}</option>
            </select></label>
            <div className="time-navigation">
              <button type="button" className="secondary-button" disabled={loading} onClick={() => move(-1)}>← {t("Previous")}</button>
              <button type="button" className="secondary-button" disabled={loading} onClick={() => move(1)}>{t("Next")} →</button>
            </div>
            <button type="submit" className="primary-button almanac-submit" disabled={loading}>{loading ? t("Retrieving ephemeris…") : t("Retrieve almanac data")} <span aria-hidden="true">↗</span></button>
          </div>
        </form>
        <p className="source-note">{t("Time is interpreted as UT1; no automatic UTC conversion is applied. Latitude is north-positive and longitude east-positive. The selected position is used for altitude and azimuth when supplied by USNO.")}</p>
        {error && <div className="error-state form-error" role="alert"><strong>{t("Almanac request failed")}</strong><span>{t(error)}</span><small>{t("USNO supports dates from 1800 through 2050. Results depend on the provider's returned data and visibility thresholds.")}</small></div>}
      </section>

      <section className="panel almanac-results">
        <div className="panel-heading">
          <div><p className="eyebrow">{t("02 / EPHEMERIDES")}</p><h2>{t("Available celestial bodies")}</h2></div>
          <span className="plot-status">{isCurrent ? availableBodies.length + " " + t("BODIES") : t("NO CURRENT DATA")}</span>
        </div>
        {!isCurrent && !loading && <p className="empty-state">{t("Select a date and time, then retrieve the almanac data. Values are only shown when returned by the provider.")}</p>}
        {loading && <p className="empty-state">{t("Requesting USNO almanac data…")}</p>}
        {isCurrent && availableBodies.length > 0 && (
          <div className="almanac-table-wrap">
            <table className="almanac-table">
              <thead><tr><th>{t("Celestial body")}</th><th>GHA</th><th>{t("Declination")}</th><th>Hc</th><th>Zn</th></tr></thead>
              <tbody>{availableBodies.map((body) => <tr key={body.object}>
                <td><strong>{body.object}</strong><small>{t(body.kind === "sun" ? "Sun" : body.kind === "moon" ? "Moon" : body.kind === "planet" ? "Planet" : "Navigational star")}</small></td>
                <td>{angle(body.gha)}</td>
                <td>{declination(body.declination)}</td>
                <td>{body.computedAltitude === undefined ? "—" : angle(body.computedAltitude)}</td>
                <td>{body.azimuth === undefined ? "—" : angle(body.azimuth)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
        <p className="source-note">{t("GHA is measured westward from Greenwich; declination is north-positive. Hc and Zn are position-dependent and may be absent. A dash means the provider did not return that value; no value is inferred.")}</p>
        <p className="source-note">{t("Source: U.S. Naval Observatory Celestial Navigation API. This is a reference display, not an official published nautical almanac.")}</p>
      </section>
    </section>
  );
}
