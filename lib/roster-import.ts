// Pure CSV + matching logic for the roster import (any CSV file). No imports, so
// it is easy to unit test (see roster-import.test.ts).

export type ImportRow = {
  line: number; // 1-based line in the file (header is line 1)
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  /** Level name from the file. Matched to the club's Player levels by name when importing (lib/levels.ts). */
  level?: string;
  /** "" = the file doesn't say; existing roles are left alone. */
  role?: "player" | "sub" | "";
};

export type ExistingMember = { id: string; email: string | null; phone: string | null };

export type PlanItem =
  | { action: "add"; row: ImportRow }
  | { action: "update"; row: ImportRow; memberId: string }
  | { action: "skip"; row: ImportRow; reason: string };

/** RFC 4180-ish CSV parser: quotes, escaped quotes, commas/newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const s = text.replace(/^﻿/, ""); // strip BOM (Excel)
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); out.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); out.push(row); }
  return out.filter((r) => r.some((f) => f.trim() !== ""));
}

// Header names we recognize for each field, used for the pre-selected guess.
const ALIASES = {
  first: ["first name", "firstname", "first", "given name", "client first name"],
  last: ["last name", "lastname", "last", "surname", "family name", "client last name"],
  email: ["email", "e-mail", "email address", "client email"],
  phone: ["phone", "phone number", "mobile", "cell", "mobile phone", "cell phone", "client phone"],
  level: ["level", "skill", "skill level", "player level"],
  role: ["role", "type", "player or sub", "member type"],
} as const;
const FULL_NAME = ["name", "full name", "client name", "client", "player", "player name"];

/** The fields the Admin matches to the file's columns, in screen order. */
export const IMPORT_FIELDS = ["first", "last", "email", "phone", "level", "role"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/** Field -> column index in the file. A missing field means "not in this file". */
export type ColumnMap = Partial<Record<ImportField, number>>;

const normHeader = (h: string) => h.trim().toLowerCase().replace(/[_\s]+/g, " ");

/** Best guess for each field from the header row. The Admin can change any of them. */
export function guessColumns(header: string[]): ColumnMap {
  const norm = header.map(normHeader);
  const map: ColumnMap = {};
  const used = new Set<number>();
  for (const key of IMPORT_FIELDS) {
    const idx = norm.findIndex((h, i) => !used.has(i) && (ALIASES[key] as readonly string[]).includes(h));
    if (idx >= 0) { map[key] = idx; used.add(idx); }
  }
  // A single "Name" column: use it as First name (split into first + last on import).
  if (map.first === undefined) {
    const idx = norm.findIndex((h, i) => !used.has(i) && FULL_NAME.includes(h));
    if (idx >= 0) map.first = idx;
  }
  return map;
}

export function normalizeEmail(e: string): string {
  return e.trim().toLowerCase();
}

/** Keep digits; drop a leading US "1" so 1-801-555-0100 matches 801-555-0100. */
export function normalizePhone(p: string): string {
  const d = p.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}

export function formatPhone(p: string): string {
  const d = normalizePhone(p);
  return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : p.trim();
}

/** "Sub", "sub pool", "Substitute" -> sub. Anything else filled in -> player. Blank stays blank. */
export function parseRole(s: string): ImportRow["role"] {
  const v = s.trim().toLowerCase();
  if (!v) return "";
  return v.startsWith("sub") ? "sub" : "player";
}

/** The file as a header plus data rows. */
export function splitCsv(text: string): { header: string[]; rows: string[][]; error?: string } {
  const table = parseCsv(text);
  if (table.length === 0) return { header: [], rows: [], error: "The file is empty." };
  if (table.length === 1) return { header: table[0], rows: [], error: "The file has a header row but no players." };
  return { header: table[0].map((h) => h.trim()), rows: table.slice(1) };
}

/** Read every data row using the columns the Admin picked. */
export function rowsFromTable(rows: string[][], map: ColumnMap): { rows: ImportRow[]; error?: string } {
  if (map.first === undefined) return { rows: [], error: "Pick the column that holds first names." };
  const get = (r: string[], i?: number) => (i === undefined ? "" : (r[i] ?? "").trim());
  return {
    rows: rows.map((r, i): ImportRow => {
      let firstName = get(r, map.first);
      let lastName = get(r, map.last);
      // No last-name column: treat the first-name column as a full name.
      if (map.last === undefined && firstName.includes(" ")) {
        const parts = firstName.split(/\s+/);
        firstName = parts.shift() ?? "";
        lastName = parts.join(" ");
      }
      return {
        line: i + 2, firstName, lastName,
        email: normalizeEmail(get(r, map.email)), phone: formatPhone(get(r, map.phone)),
        level: get(r, map.level), role: parseRole(get(r, map.role)),
      };
    }),
  };
}

/** Parse + best-guess columns in one go (used by tests and scripts). */
export function rowsFromCsv(text: string): { rows: ImportRow[]; map: ColumnMap; error?: string } {
  const file = splitCsv(text);
  if (file.error) return { rows: [], map: {}, error: file.error };
  const map = guessColumns(file.header);
  return { ...rowsFromTable(file.rows, map), map };
}

/** Decide add / update / skip for each row. Duplicates match on email OR phone. */
export function planImport(rows: ImportRow[], existing: ExistingMember[]): PlanItem[] {
  const byEmail = new Map<string, string>();
  const byPhone = new Map<string, string>();
  for (const m of existing) {
    if (m.email) byEmail.set(normalizeEmail(m.email), m.id);
    if (m.phone && normalizePhone(m.phone)) byPhone.set(normalizePhone(m.phone), m.id);
  }
  const seenEmail = new Set<string>();
  const seenPhone = new Set<string>();
  return rows.map((row): PlanItem => {
    if (!row.firstName) return { action: "skip", row, reason: "No first name" };
    const email = row.email;
    const phone = normalizePhone(row.phone);
    if ((email && seenEmail.has(email)) || (phone && seenPhone.has(phone))) {
      return { action: "skip", row, reason: "Same person appears earlier in the file" };
    }
    if (email) seenEmail.add(email);
    if (phone) seenPhone.add(phone);
    const matchId = (email && byEmail.get(email)) || (phone && byPhone.get(phone));
    return matchId ? { action: "update", row, memberId: matchId } : { action: "add", row };
  });
}

/**
 * What an import record keeps (roster_imports.plan, jsonb) while the Admin works:
 * the raw file, then the column choices and the add / update / skip list.
 * Older records stored only the list (an array); readStored handles both.
 */
export type StoredImport = { header: string[]; rows: string[][]; map?: ColumnMap; items?: PlanItem[] };

export function readStored(plan: unknown): StoredImport {
  if (Array.isArray(plan)) return { header: [], rows: [], items: plan as PlanItem[] };
  const p = (plan ?? {}) as Partial<StoredImport>;
  return { header: p.header ?? [], rows: p.rows ?? [], map: p.map, items: p.items };
}
