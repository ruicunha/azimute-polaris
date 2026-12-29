import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { usnoCelnavProvider } from "../../services/astronomy/usno-celnav-provider";
import type { AlmanacBodyData } from "../../services/astronomy/nautical-almanac";
import { parseCoordinate } from "../../services/navigation/coordinates";
import { filterStarFinderCandidates, rankCandidateGroups } from "../../services/astronomy/star-finder";
import type { StarFinderCandidate } from "../../services/astronomy/star-finder";
import { translate } from "../../services/i18n";
import type { Language } from "../../services/i18n";

interface Props {
  language: Language;
  onSelect: (context: { date: string; timeUt1: string; latitude: string; longitude: string; body: string }) => void;
}
const currentDate = () => new Date().toISOString().slice(0, 10);
const angle = (value: number) => value.toFixed(1) + "°";
const declination = (value: number) => Math.abs(value).toFixed(2) + "° " + (value < 0 ? "S" : "N");
const kindLabel = (kind: AlmanacBodyData["kind"]) => kind === "star" ? "Navigational star" : kind === "planet" ? "Planet" : kind === "sun" ? "Sun" : "Moon";

export function StarFinder({ language, onSelect }: Props) {
  const [date, setDate] = useState(currentDate);
  const [timeUt1, setTimeUt1] = useState("12:00:00");
  const [latitude, setLatitude] = useState("38.7223");
  const [longitude, setLongitude] = useState("-9.1393");
  const [minimum, setMinimum] = useState("15");
  const [maximum, setMaximum] = useState("75");
  const [bodies, setBodies] = useState<AlmanacBodyData[]>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = (value: string) => translate(value, language);
  const key = [date, timeUt1, latitude, longitude].join("|");

  const candidates = useMemo(() => {
    try {
      return filterStarFinderCandidates(bodies, { minimum: Number(minimum), maximum: Number(maximum) });
    } catch { return []; }
  }, [bodies, minimum, maximum]);
  const bestPair = useMemo(() => rankCandidateGroups(candidates, 2)[0] ?? null, [candidates]);
  const bestTriple = useMemo(() => rankCandidateGroups(candidates, 3)[0] ?? null, [candidates]);
  const isCurrent = loadedKey === key;

  async function retrieve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    let lat: number, lon: number;
    try {
      lat = parseCoordinate(latitude, "latitude");
      lon = parseCoordinate(longitude, "longitude");
      if (!date || !/^([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$/.test(timeUt1)) throw new Error("Enter a valid observation date and UT1 time.");
      const low = Number(minimum), high = Number(maximum);
      if (!Number.isFinite(low) || !Number.isFinite(high) || low < -90 || high > 90 || low > high) throw new Error("Enter a valid altitude range between −90° and 90°.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enter valid planning inputs.");
      return;
    }
    setLoading(true);
    try {
      const result = await usnoCelnavProvider.getAlmanacData({ date, timeUt1, latitude: lat, longitude: lon });
      setBodies(result);
      setLoadedKey(key);
      if (!result.some((body) => Number.isFinite(body.computedAltitude) && Number.isFinite(body.azimuth))) {
        setError("The provider returned no bodies with both altitude and azimuth for this context.");
      }
    } catch (cause) {
      setBodies([]);
      setLoadedKey(null);
      setError(cause instanceof Error ? cause.message : "Unable to retrieve candidate bodies.");
    } finally { setLoading(false); }
  }

  function choose(candidate: StarFinderCandidate) {
    onSelect({ date, timeUt1, latitude, longitude, body: candidate.object });
  }

  return (
    <section className="star-finder-view">
      <div className="page-heading star-finder-heading">
        <div>
          <p className="eyebrow">{t("CELESTIAL NAVIGATION · PLANNING")}</p>
          <h1>{t("Find your stars.")}</h1>
          <p className="lede">{t("Plan a useful set of celestial observations from the bodies returned by the astronomical provider.")}</p>
        </div>
        <div className="session-chip"><span>{t("DATA SOURCE")}</span><strong>USNO · Celestial Navigation API</strong></div>
      </div>

      <section className="panel star-finder-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">{t("01 / OBSERVATION CONTEXT")}</p><h2>{t("Time, position & altitude limits")}</h2></div>
          <span className="step-number">UT1</span>
        </div>
        <form onSubmit={retrieve}>
          <div className="star-finder-controls">
            <label>{t("Date")}<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
            <label>{t("Time")} · UT1<input type="time" step="1" value={timeUt1} onChange={(event) => setTimeUt1(event.target.value)} required /></label>
            <label>{t("Latitude")}<input type="text" value={latitude} onChange={(event) => setLatitude(event.target.value)} required /></label>
            <label>{t("Longitude")}<input type="text" value={longitude} onChange={(event) => setLongitude(event.target.value)} required /></label>
            <label>{t("Minimum altitude")}<span className="field-unit">°</span><input type="number" min="-90" max="90" step="1" value={minimum} onChange={(event) => setMinimum(event.target.value)} required /></label>
            <label>{t("Maximum altitude")}<span className="field-unit">°</span><input type="number" min="-90" max="90" step="1" value={maximum} onChange={(event) => setMaximum(event.target.value)} required /></label>
          </div>
          <div className="star-finder-actions">
            <button type="submit" className="primary-button" disabled={loading}>{loading ? t("Retrieving candidate bodies…") : t("Find candidate bodies")} <span aria-hidden="true">↗</span></button>
          </div>
        </form>
        <p className="source-note">{t("Time is interpreted as UT1; no automatic UTC conversion is applied. Altitude limits are applied locally to provider-returned computed altitude (Hc).")}</p>
        {error && <div className="error-state form-error" role="alert"><strong>{t("Planning data unavailable")}</strong><span>{t(error)}</span><small>{t("Only bodies and values returned by USNO are used. Availability depends on the provider's data and visibility thresholds.")}</small></div>}
      </section>

      <section className="panel star-finder-results">
        <div className="panel-heading">
          <div><p className="eyebrow">{t("02 / CANDIDATE BODIES")}</p><h2>{t("Suitable observations")}</h2></div>
          <span className="plot-status">{isCurrent ? candidates.length + " " + t("CANDIDATES") : t("NO CURRENT DATA")}</span>
        </div>
        {!isCurrent && !loading && <p className="empty-state">{t("Enter the observation context and find candidate bodies to begin planning.")}</p>}
        {loading && <p className="empty-state">{t("Requesting candidate ephemerides…")}</p>}
        {isCurrent && candidates.length === 0 && !loading && <p className="empty-state">{t("No provider-returned bodies match the selected altitude range and have both altitude and azimuth available. Adjust the range or context.")}</p>}
        {isCurrent && candidates.length > 0 && (
          <>
            <div className="star-finder-table-wrap">
              <table className="star-finder-table">
                <thead><tr><th>{t("Celestial body")}</th><th>{t("Altitude (Hc)")}</th><th>{t("Azimuth (Zn)")}</th><th>{t("Declination")}</th><th></th></tr></thead>
                <tbody>{candidates.map((candidate) => <tr key={candidate.object}>
                  <td><strong>{candidate.object}</strong><small>{t(kindLabel(candidate.kind))}</small></td>
                  <td>{angle(candidate.computedAltitude)}</td>
                  <td>{angle(candidate.azimuth)}</td>
                  <td>{declination(candidate.declination)}</td>
                  <td><button type="button" className="secondary-button compact-button" onClick={() => choose(candidate)}>{t("Use for sight")} ↗</button></td>
                </tr>)}</tbody>
              </table>
            </div>
            <div className="star-finder-recommendations">
              <div className="star-finder-recommendation">
                <p className="eyebrow">{t("BEST TWO-BODY GEOMETRY")}</p>
                {bestPair ? <><strong>{bestPair.candidates.map((candidate) => candidate.object).join(" + ")}</strong><span>{t("Weakest LOP crossing angle")}: {angle(bestPair.minimumSeparation)}</span><div>{bestPair.candidates.map((candidate) => <button key={candidate.object} type="button" className="secondary-button compact-button" onClick={() => choose(candidate)}>{t("Use")} {candidate.object}</button>)}</div></> : <span>{t("At least two candidates are required.")}</span>}
              </div>
              <div className="star-finder-recommendation">
                <p className="eyebrow">{t("BEST THREE-BODY GEOMETRY")}</p>
                {bestTriple ? <><strong>{bestTriple.candidates.map((candidate) => candidate.object).join(" + ")}</strong><span>{t("Weakest pairwise LOP crossing angle")}: {angle(bestTriple.minimumSeparation)}</span><div>{bestTriple.candidates.map((candidate) => <button key={candidate.object} type="button" className="secondary-button compact-button" onClick={() => choose(candidate)}>{t("Use")} {candidate.object}</button>)}</div></> : <span>{t("At least three candidates are required.")}</span>}
              </div>
            </div>
          </>
        )}
        <p className="source-note">{t("Geometric suitability is not a visibility prediction. Actual visibility depends on daylight, weather, the visible horizon and local obstructions. Azimuth separation is a planning aid, not a guarantee of fix accuracy.")}</p>
      </section>
    </section>
  );
}
