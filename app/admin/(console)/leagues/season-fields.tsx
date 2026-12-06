import { L } from "@/lib/labels";
import { SessionDates } from "./session-dates";
import {
  FREQUENCIES, LOCATION_MAX, ROUND_END_MODES, timeInput, type LeagueSessionPlace, type SeasonSettings,
} from "@/lib/season-plan";

const S = L.season;
const H = S.hints;

/** A short plain-language hint under a setting. */
const Hint = ({ children }: { children: React.ReactNode }) => <span className="hint">{children}</span>;

function Num({ name, label, value, min, max, hint }: { name: string; label: string; value: number; min: number; max: number; hint?: string }) {
  return (
    <label>{label}
      <input type="number" name={name} defaultValue={value} min={min} max={max} required style={{ maxWidth: 120 }} />
      {hint && <Hint>{hint}</Hint>}
    </label>
  );
}

const Radio = ({ name, value, checked, label }: { name: string; value: string; checked: boolean; label: string }) => (
  <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}>
    <input type="radio" name={name} value={value} defaultChecked={checked} /> {label}
  </label>
);

const Group = ({ title, children, hint }: { title: string; children: React.ReactNode; hint?: string }) => (
  <div className="stack" style={{ gap: 4 }} role="radiogroup" aria-label={title}>
    <b style={{ fontSize: 14 }}>{title}</b>
    {children}
    {hint && <Hint>{hint}</Hint>}
  </div>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
    <legend><h3 style={{ margin: "0 0 6px" }}>{title}</h3></legend>
    {children}
  </fieldset>
);

/** Every setting a season owns, each with a one-line hint. Used on "New season" and on the season's own page. */
export function SeasonFields({ s, place, skipped = [] }: { s: SeasonSettings; place?: Partial<LeagueSessionPlace>; skipped?: string[] }) {
  return (
    <div className="stack">
      <Section title={S.when}>
        <div className="settings-grid">
          <label>{S.startDate}<input type="date" name="start_date" defaultValue={s.start_date} required /><Hint>{H.startDate}</Hint></label>
          <label>{S.frequency}
            <select name="frequency" defaultValue={s.frequency}>
              {FREQUENCIES.map((f) => <option key={f} value={f}>{S.frequencies[f]}</option>)}
            </select>
            <Hint>{H.frequency}</Hint>
          </label>
          <Num name="nights_count" label={S.leagueSessionsCount} value={s.nights_count} min={1} max={52} hint={H.count} />
        </div>
        <SessionDates initial={{ start: s.start_date, frequency: s.frequency, count: String(s.nights_count) }} skipped={skipped} />
        <div className="settings-grid">
          <label>{S.startTime}<input type="time" name="start_time" defaultValue={timeInput(place?.start_time)} /><Hint>{H.startTime}</Hint></label>
          <label>{S.location}
            <input name="location" defaultValue={place?.location ?? ""} maxLength={LOCATION_MAX} placeholder={S.locationPlaceholder} />
            <Hint>{H.location}</Hint>
          </label>
        </div>
      </Section>

      <Section title={S.leagueSessions}>
        <div className="settings-grid">
          <Num name="rounds_per_session" label={S.roundsPerLeagueSession} value={s.rounds_per_session} min={1} max={6} hint={H.rounds} />
          <Group title={S.roundEnds} hint={H.roundEnds}>
            {ROUND_END_MODES.map((m) => <Radio key={m} name="round_end_mode" value={m} checked={s.round_end_mode === m} label={S.roundEndModes[m]} />)}
          </Group>
          <Num name="scoring.max_games" label={S.maxGames} value={s.scoring.max_games} min={1} max={10} hint={H.maxGames} />
          <Num name="round_minutes" label={S.roundMinutes} value={s.round_minutes} min={5} max={240} hint={H.minutes} />
          <Num name="games_counted" label={S.gamesCounted} value={s.games_counted} min={1} max={10} hint={H.gamesCounted} />
          <label style={{ fontWeight: 700 }}>{S.threePlayer}
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
              <input type="checkbox" name="allow_three_player" defaultChecked={s.allow_three_player} /> {S.threePlayerOn}
            </span>
            <Hint>{H.threePlayer}</Hint>
          </label>
        </div>
      </Section>

      <Section title={S.standingsSection}>
        <Group title={S.standingsMode} hint={H.standingsMode}>
          <Radio name="standings_mode" value="total" checked={s.standings_mode !== "drop_lowest"} label={S.standingsModes.total} />
          <Radio name="standings_mode" value="drop_lowest" checked={s.standings_mode === "drop_lowest"} label={S.standingsModes.drop_lowest} />
        </Group>
      </Section>

      <Section title={S.scoring}>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.scoringHelp}</p>
        <div className="settings-grid">
          {Object.entries(S.scoringFields).map(([k, label]) => (
            <Num key={k} name={`scoring.${k}`} label={label} value={s.scoring[k] ?? 0} min={0} max={100} />
          ))}
          <Num name="auto_confirm_minutes" label={S.autoConfirm} value={s.auto_confirm_minutes} min={1} max={60} hint={H.autoConfirm} />
        </div>
      </Section>

      <Section title={S.seating}>
        <div className="grid2">
          <Group title={S.round1} hint={H.round1}>
            <Radio name="round1_method" value="random" checked={s.round1_method === "random"} label={S.round1Random} />
            <Radio name="round1_method" value="seeded" checked={s.round1_method === "seeded"} label={S.round1Seeded} />
            <Radio name="round1_method" value="skill" checked={s.round1_method === "skill"} label={S.round1Skill} />
          </Group>
          <Group title={L.league.seatingMethod} hint={H.later}>
            <Radio name="seating_method" value="rotation" checked={s.seating_method === "rotation"} label={L.league.rotation} />
            <Radio name="seating_method" value="ranked" checked={s.seating_method === "ranked"} label={L.league.ranked} />
            <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}>
              <input type="checkbox" name="avoid_repeats" defaultChecked={s.avoid_repeats} /> {L.league.avoidRepeats}
            </label>
          </Group>
        </div>
      </Section>
    </div>
  );
}
