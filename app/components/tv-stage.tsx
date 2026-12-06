"use client";

// The TV is laid out once at 1920×1080 (like the prototype's Display screen) and scaled
// to fit whatever screen it's on, so a 1280×720 TV shows exactly the same picture, smaller.
// Nothing ever scrolls.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const STAGE_W = 1920;
export const STAGE_H = 1080;

export function TvStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <div className="tv-wrap">
      <div ref={ref} className="tv-stage" style={{ transform: `scale(${scale ?? 1})`, visibility: scale === null ? "hidden" : "visible" }}>
        {children}
      </div>
    </div>
  );
}
