// WoundChart.tsx — wound area (length × width) over time, as a plain line.
// CLINICAL NEUTRALITY: no bands, no colour coding, no "better/worse" wording — just the numbers.

import { formatDate } from "../lib/format";

export interface AreaPoint {
  recorded_at: string;
  area_cm2: number | null;
}

/** Entries that have an area, oldest first. */
export function areaSeries(entries: AreaPoint[]): { recorded_at: string; area_cm2: number }[] {
  return entries
    .filter((e): e is { recorded_at: string; area_cm2: number } => e.area_cm2 != null)
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
}

export function WoundChart({ entries }: { entries: AreaPoint[] }) {
  const data = areaSeries(entries);
  if (data.length < 2) {
    return <p className="text-base">The size chart appears once two entries have a length and width.</p>;
  }
  const W = 700, H = 260, P = 40;
  const hi = Math.max(...data.map(d => d.area_cm2)) || 1;
  const x = (i: number) => P + (i * (W - 2 * P)) / (data.length - 1);
  const y = (v: number) => H - P - (v * (H - 2 * P)) / hi;
  const path = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(d.area_cm2)}`).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full glass rounded-card" role="img"
           aria-label="Wound area over time">
        <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="currentColor" strokeOpacity="0.3" />
        <path d={path} fill="none" stroke="currentColor" strokeWidth="3" />
        {data.map((d, i) => (
          <circle key={d.recorded_at + i} cx={x(i)} cy={y(d.area_cm2)} r="5" fill="currentColor" />
        ))}
        <text x={P} y={P - 12} fontSize="14" opacity="0.7">{hi} cm²</text>
        <text x={P} y={H - 12} fontSize="14" opacity="0.7">{formatDate(data[0].recorded_at)}</text>
        <text x={W - P} y={H - 12} fontSize="14" opacity="0.7" textAnchor="end">
          {formatDate(data[data.length - 1].recorded_at)}
        </text>
      </svg>
      <p className="text-base">━━ Area in cm² (length × width), oldest on the left</p>
    </div>
  );
}
