import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";

export const seatAsString = (table: number, wind: Wind, name: string) =>
  `${L.seating.table(table)} ${L.seating.winds[wind]} · ${name}`;
