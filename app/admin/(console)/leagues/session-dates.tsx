"use client";

import { useEffect, useRef, useState } from "react";
import { L } from "@/lib/labels";
import { FREQUENCIES, leagueSessionDates, type Frequency } from "@/lib/season-plan";

type Inputs = { start: string; frequency: string; count: string };

const fmt = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/**
 * Live list of session dates under the season fields. Reads the first date, how often and
 * number of sessions from the surrounding form as they change. Skipped dates are left out.
 * Change or skip one date on the season page (each session's "Date, time & place").
 */
export function SessionDates({ initial, skipped = [] }: { initial: Inputs; skipped?: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [v, setV] = useState<Inputs>(initial);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () => {
      const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "";
      setV({ start: val("start_date"), frequency: val("frequency"), count: val("nights_count") });
    };
    read();
    form.addEventListener("input", read);
    form.addEventListener("change", read);
    return () => { form.removeEventListener("input", read); form.removeEventListener("change", read); };
  }, []);

  const count = Number(v.count);
  const ready = /^\d{4}-\d{2}-\d{2}$/.test(v.start) && FREQUENCIES.includes(v.frequency as Frequency)
    && Number.isInteger(count) && count >= 1 && count <= 52;
  const dates = ready ? leagueSessionDates(v.start, v.frequency as Frequency, count, skipped) : [];

  return (
    <div ref={ref} className="stack" style={{ gap: 4 }} aria-live="polite">
      <b style={{ fontSize: 14 }}>{L.season.datesTitle}</b>
      {!ready ? <span className="sub">{L.season.datesEmpty}</span> : (
        <ol className="date-list">
          {dates.map((d, i) => <li key={d}>{L.season.dateLine(i + 1, fmt(d))}</li>)}
        </ol>
      )}
      {ready && skipped.length > 0 && (
        <span className="sub">{L.season.skippedList(skipped.map(fmt).join(", "))}</span>
      )}
    </div>
  );
}
