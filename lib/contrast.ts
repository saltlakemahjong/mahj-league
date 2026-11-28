// Text contrast checks for the Branding page (WCAG 2 contrast ratio).
// No database here, so it runs in the browser for the live preview too.

export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 1 (no contrast) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Normal text needs 4.5 to be easy to read (WCAG AA). */
export const READABLE = 4.5;

type Colors = { primary: string; secondary: string; accent: string; background: string; text: string; alert: string };

/** The pairs the app actually draws, with a plain-language name for each. */
export const PAIRS: { fg: keyof Colors | "white"; bg: keyof Colors | "white"; where: string }[] = [
  { fg: "text", bg: "background", where: "Main text on the page background" },
  { fg: "text", bg: "white", where: "Text on white cards" },
  { fg: "white", bg: "primary", where: "White button text on the Primary color" },
  { fg: "white", bg: "secondary", where: "White text on the Secondary color (TV and phone bands)" },
  { fg: "white", bg: "alert", where: "White text on the Alert color (warnings, Call time)" },
  { fg: "primary", bg: "background", where: "Primary-colored labels on the page background" },
  { fg: "secondary", bg: "white", where: "Links (Secondary color) on white cards" },
];

export type ContrastWarning = { where: string; ratio: number };

/** Every pair that's hard to read, worst first. Bad hex values are skipped. */
export function contrastWarnings(c: Colors): ContrastWarning[] {
  const color = (k: keyof Colors | "white") => (k === "white" ? "#ffffff" : c[k]);
  return PAIRS.filter((p) => isHex(color(p.fg)) && isHex(color(p.bg)))
    .map((p) => ({ where: p.where, ratio: Math.round(contrastRatio(color(p.fg), color(p.bg)) * 10) / 10 }))
    .filter((w) => w.ratio < READABLE)
    .sort((a, b) => a.ratio - b.ratio);
}
