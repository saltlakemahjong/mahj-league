"use client";

import Link from "next/link";
import { useState } from "react";
import { L } from "@/lib/labels";

type Person = { id: string; name: string; initials: string };

export function NamePicker({ org, people }: { org: string; people: Person[] }) {
  const [q, setQ] = useState("");
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      {people.length > 8 && (
        <input type="search" aria-label={L.player.search} placeholder={L.player.search} value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <div className="names">
        {shown.map((p) => (
          <Link key={p.id} href={`/l/${org}/pin/${p.id}`}>
            <span className="avatar">{p.initials}</span>{p.name}
          </Link>
        ))}
        {shown.length === 0 && <p className="muted">No names match. Ask the League Admin to add you.</p>}
      </div>
    </>
  );
}
