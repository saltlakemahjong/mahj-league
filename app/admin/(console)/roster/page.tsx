import Link from "next/link";
import QRCode from "qrcode";
import { isLocked, listMembers, type MemberWithRoles } from "@/lib/db";
import { listRounds, openSessions } from "@/lib/db-league";
import { L } from "@/lib/labels";
import { leagueUrl } from "@/lib/league-url";
import { WINDS, seatedIds, type Wind } from "@/lib/seating";
import { requirePage } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { loadCurrentLeagueSession } from "@/lib/current-session";
import { addPlayer, previewImport, resetPin } from "../../actions";
import { listLevels } from "@/lib/db-levels";
import { LevelSelect } from "./level-select";

type SP = { q?: string; table?: string; status?: string; role?: string; level?: string; error?: string; msg?: string; added?: string; saved?: string; deleted?: string; pinReset?: string; imported?: string; updated?: string };

export default async function RosterPage({ searchParams }: { searchParams: Promise<SP> }) {
  const admin = await requirePage("viewRoster");
  const sp = await searchParams;
  const q = (sp.q ?? "").toLowerCase();
  const [all, levels] = await Promise.all([listMembers(admin.org.id), listLevels(admin.org.id)]);
  const levelName = new Map(levels.map((l) => [l.id, l.name]));
  // A level that was removed counts as No level.
  const levelOf = (m: MemberWithRoles) => (m.level_id && levelName.has(m.level_id) ? m.level_id : "none");
  const levelChips = [...levels.map((l) => ({ key: l.id, label: l.name })), { key: "none", label: L.roster.noLevel }];
  const pickedLevel = levelChips.find((c) => c.key === sp.level);
  const currentLeagueSession = await currentLeagueSessionTables(admin.org.id);
  const pickedTable = currentLeagueSession?.tables.find((t) => String(t.table) === sp.table);
  const tiles = currentLeagueSession?.tiles ?? null;
  const pickedTile = tiles?.find((t) => t.key === sp.status);
  const pickedRole = ROLE_CHIPS.find((c) => c.key === sp.role) ?? ROLE_CHIPS[0];
  const shown = (q
    ? all.filter((m) => `${m.first_name} ${m.last_name} ${m.email ?? ""} ${m.phone ?? ""}`.toLowerCase().includes(q))
    : all)
    .filter((m) => !pickedTable || pickedTable.ids.includes(m.id))
    .filter((m) => !pickedTile || pickedTile.ids.has(m.id))
    .filter(pickedRole.has)
    .filter((m) => !pickedLevel || levelOf(m) === pickedLevel.key);
  // Links that change one filter and keep the rest (and keep the scroll position).
  const href = (patch: Partial<SP>) => {
    const next = { q: sp.q, table: sp.table, status: sp.status, role: sp.role, level: sp.level, ...patch };
    const qs = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1])).toString();
    return qs ? `/admin/roster?${qs}` : "/admin/roster";
  };
  const url = await leagueUrl(admin.org.slug);
  const qr = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });

  return (
    <>
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <h1>{L.roster.title}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{all.length} people · players sign in with the QR code and a 4-digit PIN.</p>
        </div>
        <Link href="/admin/qr" className="card" style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, textDecoration: "none", color: "inherit" }}>
          <span style={{ width: 84, height: 84, display: "block" }} dangerouslySetInnerHTML={{ __html: qr.replace("<svg", '<svg style="width:84px;height:84px"') }} role="img" aria-label={`QR code for ${url}`} />
          <span style={{ fontWeight: 800, fontSize: 14 }}>{L.roster.qr}</span>
        </Link>
      </div>

      <Flash sp={sp} />

      <div className="grid2">
        <form action={addPlayer} className="card stack">
          <h2>{L.roster.addTitle}</h2>
          <div className="row">
            <label>{L.roster.firstName}<input name="first_name" required /></label>
            <label>{L.roster.lastName}<input name="last_name" /></label>
          </div>
          <div className="row">
            <label>{L.roster.phone}<input type="tel" name="phone" /></label>
            <label>{L.roster.email}<input type="email" name="email" /></label>
          </div>
          <LevelSelect levels={levels} />
          <div className="row" style={{ alignItems: "center" }}>
            <label style={{ flexDirection: "row", alignItems: "center", flex: "0 0 auto" }}>
              <input type="radio" name="role" value="player" defaultChecked /> {L.roles.player}
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", flex: "0 0 auto" }}>
              <input type="radio" name="role" value="sub" /> {L.roles.sub}
            </label>
            <button className="btn" style={{ marginLeft: "auto" }}>{L.roster.add}</button>
          </div>
        </form>

        {can(admin.role, "importCsv") && <form action={previewImport} className="card stack">
          <h2>{L.roster.importTitle}</h2>
          <p className="muted" style={{ margin: 0, fontSize: 15 }}>{L.roster.importHelp}</p>
          <input type="file" name="file" accept=".csv,text/csv" required aria-label={L.roster.importFile} />
          <div><button className="btn">{L.roster.importButton}</button></div>
        </form>}
      </div>

      {tiles && (
        <section className="stack" style={{ gap: 8 }} aria-label={L.roster.statusNav}>
          <div className="name">{L.roster.statusTitle(currentLeagueSession!.sessionLabel)}</div>
          <nav className="stat-tiles">
            {tiles.map((t) => (
              <Link key={t.key} scroll={false} href={href({ status: pickedTile?.key === t.key ? undefined : t.key })}
                className={`stat-tile${pickedTile?.key === t.key ? " on" : ""}`} aria-pressed={pickedTile?.key === t.key}>
                <b>{t.ids.size}</b>{L.roster.statusTiles[t.key]}
              </Link>
            ))}
          </nav>
        </section>
      )}

      {currentLeagueSession && currentLeagueSession.tables.length > 0 && (
        <div className="card stack" style={{ gap: 10 }}>
          <div className="name">{L.roster.thisSession(currentLeagueSession.label)}</div>
          <nav className="row" style={{ gap: 8 }} aria-label={L.roster.tablesNav}>
            <Link scroll={false} href={href({ table: undefined })} className={`btn small ${pickedTable ? "secondary" : ""}`}>{L.roster.everyone}</Link>
            {currentLeagueSession.tables.map((t) => (
              <Link key={t.table} scroll={false} href={href({ table: String(t.table) })} className={`btn small ${pickedTable?.table === t.table ? "" : "secondary"}`}>
                {L.seating.table(t.table)}
              </Link>
            ))}
          </nav>
        </div>
      )}

      <div className="row" style={{ alignItems: "end" }}>
        <form className="row" role="search" style={{ flex: "0 1 360px" }}>
          {(["table", "status", "role", "level"] as const).map((k) => sp[k] ? <input key={k} type="hidden" name={k} value={sp[k]} /> : null)}
          <label style={{ flex: 1 }}>{L.roster.search}<input type="search" name="q" defaultValue={sp.q} placeholder="Name, email or phone" /></label>
        </form>
        <nav className="row" style={{ gap: 8 }} aria-label={L.roster.roleNav}>
          {ROLE_CHIPS.map((c) => (
            <Link key={c.key} scroll={false} href={href({ role: c.key === "all" ? undefined : c.key })}
              className={`chip${pickedRole.key === c.key ? " on" : ""}`} aria-pressed={pickedRole.key === c.key}>
              {L.roster.roleChips[c.key]} <span className="chip-n">{all.filter(c.has).length}</span>
            </Link>
          ))}
        </nav>
        {levels.length > 0 && (
          <nav className="row" style={{ gap: 8 }} aria-label={L.roster.levelNav}>
            <Link scroll={false} href={href({ level: undefined })} className={`chip${!pickedLevel ? " on" : ""}`} aria-pressed={!pickedLevel}>
              {L.roster.allLevels}
            </Link>
            {levelChips.map((c) => (
              <Link key={c.key} scroll={false} href={href({ level: pickedLevel?.key === c.key ? undefined : c.key })}
                className={`chip${pickedLevel?.key === c.key ? " on" : ""}`} aria-pressed={pickedLevel?.key === c.key}>
                {c.label} <span className="chip-n">{all.filter((m) => levelOf(m) === c.key).length}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
      {shown.length === 0 && all.length > 0 && <div className="notice">{L.roster.noMatch}</div>}

      {all.length === 0 ? (
        <div className="notice">{L.roster.empty}</div>
      ) : (
        <table className="list rows-on-phone">
          <thead>
            <tr><th>Name</th><th>{L.roster.role}</th><th>{L.roster.level}</th>{currentLeagueSession && <th>{L.roster.seat}</th>}<th>{L.roster.pin}</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id}>
                <td>
                  <div className="name">{m.first_name} {m.last_name}</div>
                  <div className="sub">{[m.phone, m.email].filter(Boolean).join(" · ") || "No contact info"}</div>
                </td>
                <td>{m.roles.map((r) => <span key={r} className="pill" style={{ marginRight: 6 }}>{L.roles[r]}</span>)}</td>
                <td className="sub">{levelOf(m) === "none" ? "—" : levelName.get(levelOf(m))}</td>
                {currentLeagueSession && <td className="sub">{currentLeagueSession.seatOf.get(m.id) ?? "—"}</td>}
                <td><PinStatus m={m} /></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {m.pin_hash || isLocked(m) ? (
                    <form action={resetPin} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="btn link">{L.roster.resetPin}</button>
                    </form>
                  ) : null}
                  <Link className="btn secondary small" href={`/admin/roster/${m.id}`}>{L.roster.edit}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function PinStatus({ m }: { m: MemberWithRoles }) {
  if (m.auth_user_id && !m.roles.includes("player")) return <span className="pill grey">Email login</span>;
  if (isLocked(m)) return <span className="pill warn">{L.roster.pinLocked}</span>;
  return m.pin_hash ? <span className="pill">{L.roster.pinSet}</span> : <span className="pill grey">{L.roster.pinNotSet}</span>;
}

function Flash({ sp }: { sp: SP }) {
  if (sp.error === "csv") return <div className="error" role="alert">{sp.msg}</div>;
  if (sp.error === "nofile") return <div className="error" role="alert">Choose a CSV file first.</div>;
  if (sp.error === "big") return <div className="error" role="alert">That file is too big (2 MB max).</div>;
  if (sp.error === "name") return <div className="error" role="alert">First name is required.</div>;
  const msg =
    sp.added ? `Added ${sp.added} to the roster.` :
    sp.saved ? "Changes saved." :
    sp.deleted ? "Player deleted." :
    sp.pinReset ? "PIN reset. They'll choose a new one next time they scan the QR code." :
    sp.imported !== undefined ? `${L.importPreview.done}: ${sp.imported} added, ${sp.updated ?? 0} updated.` : null;
  return msg ? <div className="notice" role="status">{msg}</div> : null;
}

/** Role filter chips. */
const ROLE_CHIPS: { key: "all" | "players" | "subs" | "team" | "admins"; has: (m: MemberWithRoles) => boolean }[] = [
  { key: "all", has: () => true },
  { key: "players", has: (m) => m.roles.includes("player") },
  { key: "subs", has: (m) => m.roles.includes("sub") },
  { key: "team", has: (m) => m.roles.includes("team") },
  { key: "admins", has: (m) => m.roles.includes("admin") || m.roles.includes("owner") },
];

type TileKey = "here" | "late" | "sub" | "notYet" | "out";

/** Check-in counts for the open session (same five tiles as the prototype). */
async function sessionTiles(orgId: string, leagueSessionId: string) {
  const t = await loadCurrentLeagueSession(orgId, leagueSessionId);
  if (!t) return null;
  const status = (id: string) => t.att.get(id)?.status;
  const players = t.players.map((m) => m.id);
  const seatedThisLeagueSession = new Set(t.rounds.flatMap((r) => seatedIds(r.layout)));
  const tile = (key: TileKey, ids: string[]) => ({ key, ids: new Set(ids) });
  return [
    tile("here", players.filter((id) => status(id) === "here")),
    tile("late", players.filter((id) => status(id) === "late")),
    // Sub-pool members who checked in or have sat at a table this session.
    tile("sub", t.subs.map((m) => m.id).filter((id) => status(id) === "here" || seatedThisLeagueSession.has(id))),
    tile("notYet", players.filter((id) => !status(id))),
    tile("out", players.filter((id) => status(id) === "no_show" || status(id) === "out")),
  ];
}

/**
 * The open session the session band shows (the first open one, same as usePickedLeagueSession in nav.tsx):
 * status tiles, plus its latest round for "tap a table to see who's there".
 */
async function currentLeagueSessionTables(orgId: string) {
  const leagueSession = (await openSessions(orgId))[0];
  if (!leagueSession) return null;
  const tiles = await sessionTiles(orgId, leagueSession.id);
  const sessionLabel = leagueSession.league.name;
  const round = (await listRounds(orgId, leagueSession.id)).at(-1);
  if (!round) return { label: "", tables: [], seatOf: new Map<string, string>(), tiles, sessionLabel };
  const seatOf = new Map<string, string>();
  const tables = round.layout.map((t) => {
    const ids = WINDS.map((w) => t.seats[w]).filter((x): x is string => !!x);
    for (const w of WINDS) if (t.seats[w]) seatOf.set(t.seats[w]!, `${L.seating.table(t.table)} · ${L.seating.winds[w as Wind]}`);
    return { table: t.table, ids };
  });
  return { label: `${leagueSession.league.name} · ${L.seating.round(round.number)}`, tables, seatOf, tiles, sessionLabel };
}
