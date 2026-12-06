import { L } from "@/lib/labels";
import { SessionDates } from "./session-dates";
import { FREQUENCIES, LOCATION_MAX, timeInput, type LeagueSessionPlace, type SeasonSettings } from "@/lib/season-plan";

const S = L.season;

function Num({ name, label, value, min, max }: { name: string; label: string; value: number; min: number; max: number }) {
  return <label>{label}<input type="number" name={name} defaultValue={value} min={min} max={max} required style={{ maxWidth: 120 }} /></label>;
}

const Radio = ({ name, value, checked, label }: { name: string; value: string; checked: boolean; label: string }) => (
  <label style={{ flexDirection: "row", alignItems: "center" }}>
    <input type="radio" name={name} value={value} defaultChecked={checked} /> {label}
  </label>
);

/** Every setting a season owns. Used on "New season" and on the season's own page. */
export function SeasonFields({ s, place }: { s: SeasonSettings; place?: Partial<LeagueSessionPlace> }) {
  return (
    <div className="stack">
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend><h3 style={{ margin: "0 0 6px" }}>{S.when}</h3></legend>
        <div className="row">
          <label>{S.startDate}<input type="date" name="start_date" defaultValue={s.start_date} required /></label>
          <label>{S.frequency}
            <select name="frequency" defaultValue={s.frequency}>
              {FREQUENCIES.map((f) => <option key={f} value={f}>{S.frequencies[f]}</option>)}
            </select>
          </label>
          <Num name="nights_count" label={S.leagueSessionsCount} value={s.nights_count} min={1} max={52} />
        </div>
        <SessionDates initial={{ start: s.start_date, frequency: s.frequency, count: String(s.nights_count) }} />
        <div className="row">
          <label style={{ flex: "0 1 180px" }}>{S.startTime}<input type="time" name="start_time" defaultValue={timeInput(place?.start_time)} /></label>
          <label style={{ flex: "1 1 260px" }}>{S.location}<input name="location" defaultValue={place?.location ?? ""} maxLength={LOCATION_MAX} placeholder={S.locationPlaceholder} /></label>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.placeHelp}</p>
      </fieldset>

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend><h3 style={{ margin: "0 0 6px" }}>{S.leagueSessions}</h3></legend>
        <div className="row">
          <Num name="rounds_per_session" label={S.roundsPerLeagueSession} value={s.rounds_per_session} min={1} max={6} />
          <Num name="round_minutes" label={S.roundMinutes} value={s.round_minutes} min={5} max={240} />
          <Num name="scoring.max_games" label={S.maxGames} value={s.scoring.max_games} min={1} max={10} />
          <Num name="games_counted" label={S.gamesCounted} value={s.games_counted} min={1} max={10} />
        </div>
      </fieldset>

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend><h3 style={{ margin: "0 0 6px" }}>{S.scoring}</h3></legend>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.scoringHelp}</p>
        <div className="row">
          {Object.entries(S.scoringFields).map(([k, label]) => (
            <Num key={k} name={`scoring.${k}`} label={label} value={s.scoring[k] ?? 0} min={0} max={100} />
          ))}
          <Num name="auto_confirm_minutes" label={S.autoConfirm} value={s.auto_confirm_minutes} min={1} max={60} />
        </div>
      </fieldset>

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend><h3 style={{ margin: "0 0 6px" }}>{S.seating}</h3></legend>
        <div className="grid2">
          <div className="stack" style={{ gap: 4 }}>
            <b style={{ fontSize: 14 }}>{S.round1}</b>
            <Radio name="round1_method" value="random" checked={s.round1_method === "random"} label={S.round1Random} />
            <Radio name="round1_method" value="seeded" checked={s.round1_method === "seeded"} label={S.round1Seeded} />
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <b style={{ fontSize: 14 }}>{L.league.seatingMethod}</b>
            <Radio name="seating_method" value="rotation" checked={s.seating_method === "rotation"} label={L.league.rotation} />
            <Radio name="seating_method" value="ranked" checked={s.seating_method === "ranked"} label={L.league.ranked} />
            <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}>
              <input type="checkbox" name="avoid_repeats" defaultChecked={s.avoid_repeats} /> {L.league.avoidRepeats}
            </label>
          </div>
        </div>
      </fieldset>
    </div>
  );
}
