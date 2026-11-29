// Phone standings screen, with made-up names and no database.
// Development only: hidden in production. Try ?view=season.
import Link from "next/link";
import { notFound } from "next/navigation";
import { StandingsView } from "@/app/l/[org]/standings/standings-view";
import type { Standing } from "@/lib/standings";
import { ThemeStyle } from "@/lib/theme";

const people: [string, number, number, number][] = [
  ["Joan Whitaker", 148, 4, 0], ["Priya Shah", 136, 3, 1], ["Lauren Ostler", 129, 3, 1], ["Alicia Moreno", 112, 3, 1],
  ["Dana Kim", 108, 3, 2], ["Shelley Barnes", 104, 2, 1], ["Mei Chen", 101, 2, 2], ["Rachel Ford", 97, 2, 2],
  ["Kristen Hale", 95, 2, 1], ["Tami Nguyen", 95, 2, 1], ["Gwen Larsen", 92, 2, 3], ["Beth Rowe", 88, 2, 2],
];
const rows = (scale: number): Standing[] => people.map(([name, pts, mj, ti], i) => ({
  member: `p${i}`, name, points: Math.round(pts * scale), mahjongs: mj, throwIns: ti, games: 6,
  rank: i === 9 ? 9 : i + 1, tied: i === 8 || i === 9,
}));

export default async function StandingsDemo({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const season = (await searchParams).view === "season";
  const moves = new Map(people.map((_, i) => [`p${i}`, [0, 1, -1, 3, 0, -2, 1, 0, 2, -1, 0, -3][i]] as [string, number]));
  return (
    <div className="phone">
      <ThemeStyle theme={null} />
      <StandingsView
        back={<Link href="#" className="sub">← Back</Link>} season={season} heading="Monday Mahj Night · Night 2"
        me={{ id: "p3", name: "Alicia Moreno" }} isSub={false}
        rows={season ? rows(2.6) : rows(1)} moves={moves}
        names={new Map(people.map(([n], i) => [`p${i}`, n]))}
        tables={new Map(people.map((_, i) => [`p${i}`, (i % 6) + 1]))}
        live waitingGames={season ? 0 : 1}
        href={(view) => `?view=${view}`} choices={[]} current="demo"
      />
    </div>
  );
}
