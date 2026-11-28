// Pure CSV + matching logic for the Acuity client import. No imports, so it is
// easy to unit test (see roster-import.test.ts).

export type ImportRow = {
  line: number; // 1-based line in the file (header is line 1)
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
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

const ALIASES = {
  first: ["first name", "firstname", "first", "client first name"],
  last: ["last name", "lastname", "last", "surname", "client last name"],
  full: ["name", "full name", "client name", "client"],
  email: ["email", "e-mail", "email address", "client email"],
  phone: ["phone", "phone number", "mobile", "cell", "mobile phone", "client phone"],
} as const;

export type ColumnMap = Partial<Record<keyof typeof ALIASES, number>>;

export function mapHeaders(header: string[]): ColumnMap {
  const norm = header.map((h) => h.trim().toLowerCase().replace(/\s+/g, " "));
  const map: ColumnMap = {};
  for (const key of Object.keys(ALIASES) as (keyof typeof ALIASES)[]) {
    const idx = norm.findIndex((h) => (ALIASES[key] as readonly string[]).includes(h));
    if (idx >= 0) map[key] = idx;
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

export function rowsFromCsv(text: string): { rows: ImportRow[]; map: ColumnMap; error?: string } {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], map: {}, error: "The file is empty." };
  const map = mapHeaders(table[0]);
  const hasName = map.first !== undefined || map.full !== undefined;
  if (!hasName) {
    return { rows: [], map, error: "Couldn't find a First Name (or Name) column. Is this the Acuity client export?" };
  }
  const get = (r: string[], i?: number) => (i === undefined ? "" : (r[i] ?? "").trim());
  const rows = table.slice(1).map((r, i): ImportRow => {
    let firstName = get(r, map.first);
    let lastName = get(r, map.last);
    if (!firstName && map.full !== undefined) {
      const parts = get(r, map.full).split(/\s+/);
      firstName = parts.shift() ?? "";
      lastName = lastName || parts.join(" ");
    }
    return { line: i + 2, firstName, lastName, email: normalizeEmail(get(r, map.email)), phone: formatPhone(get(r, map.phone)) };
  });
  return { rows, map };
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
