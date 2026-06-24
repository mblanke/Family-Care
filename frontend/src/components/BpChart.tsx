// BpChart.tsx — neutral blood-pressure trend (bespoke SVG, not a charting lib, so
// we keep total control over CLINICAL NEUTRALITY: series are distinguished by both a
// neutral hue AND a line style + a plain-language legend. No red/green, no good/bad
// bands, no "normal" ranges. A doctor target (if set) shows only as faint reference lines.
import { Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/EmptyState";

interface Reading {
  taken_at: string;
  systolic: number;
  diastolic: number;
  pulse: number | null;
}

interface Target {
  sys_low: number;
  sys_high: number;
  dia_low: number;
  dia_high: number;
  doctor_label: string;
}

const SYS = "hsl(var(--primary))";
const DIA = "hsl(var(--muted-foreground))";
const PULSE = "hsl(var(--highlight))";

export function BpChart({
  readings,
  target,
  showPulse,
}: {
  readings: Reading[];
  target: Target | null;
  showPulse: boolean;
}) {
  const W = 720,
    H = 320,
    P = 44;
  const data = [...readings].reverse(); // oldest → newest, left → right

  if (data.length === 0) {
    return <EmptyState icon={Activity} title="No readings yet" hint="Save the first reading above to start the trend." />;
  }

  const valuesInView = data.flatMap((d) => [
    d.systolic,
    d.diastolic,
    ...(showPulse && d.pulse != null ? [d.pulse] : []),
  ]);
  const lo = Math.min(...valuesInView, target ? target.dia_low : Infinity) - 10;
  const hi = Math.max(...valuesInView, target ? target.sys_high : -Infinity) + 10;

  const xPos = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, data.length - 1);
  const yPos = (v: number) => H - P - ((v - lo) * (H - 2 * P)) / (hi - lo);

  const buildPath = (key: "systolic" | "diastolic" | "pulse") =>
    data
      .map((d, i) => {
        const val = d[key] as number | null;
        if (val == null) return null;
        return `${i === 0 ? "M" : "L"}${xPos(i)},${yPos(val)}`;
      })
      .filter(Boolean)
      .join(" ");

  const dots = (key: "systolic" | "diastolic" | "pulse", color: string) =>
    data.map((d, i) => {
      const val = d[key] as number | null;
      if (val == null) return null;
      return <circle key={`${key}-${i}`} cx={xPos(i)} cy={yPos(val)} r={4} fill={color} />;
    });

  // Horizontal gridlines at quartiles
  const gridYs = [0, 0.25, 0.5, 0.75, 1].map((f) => P + f * (H - 2 * P));

  return (
    <Card className="flex flex-col gap-3 p-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Blood pressure over time">
        {gridYs.map((y, i) => (
          <line key={i} x1={P} x2={W - P} y1={y} y2={y} stroke="hsl(var(--border))" strokeWidth="1" />
        ))}

        {target && (
          <>
            <line x1={P} x2={W - P} y1={yPos(target.sys_high)} y2={yPos(target.sys_high)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 6" />
            <line x1={P} x2={W - P} y1={yPos(target.dia_low)} y2={yPos(target.dia_low)} stroke="currentColor" strokeOpacity="0.3" strokeDasharray="2 6" />
            <text x={W - P} y={yPos(target.sys_high) - 6} textAnchor="end" fontSize="13" fill="currentColor" opacity="0.65">
              {target.doctor_label}&apos;s target (systolic)
            </text>
            <text x={W - P} y={yPos(target.dia_low) - 6} textAnchor="end" fontSize="13" fill="currentColor" opacity="0.65">
              {target.doctor_label}&apos;s target (diastolic)
            </text>
          </>
        )}

        {/* Systolic — solid */}
        <path d={buildPath("systolic")} fill="none" stroke={SYS} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        {/* Diastolic — dashed (distinguished by style AND hue) */}
        <path d={buildPath("diastolic")} fill="none" stroke={DIA} strokeWidth="3.5" strokeDasharray="8 6" strokeLinecap="round" strokeLinejoin="round" />
        {showPulse && <path d={buildPath("pulse")} fill="none" stroke={PULSE} strokeWidth="2.5" strokeDasharray="1 6" strokeLinecap="round" />}

        {dots("systolic", SYS)}
        {dots("diastolic", DIA)}
        {showPulse && dots("pulse", PULSE)}

        {/* End-date labels */}
        <text x={P} y={H - 14} fontSize="13" fill="hsl(var(--muted-foreground))">{data[0].taken_at.slice(5, 10)}</text>
        <text x={W - P} y={H - 14} textAnchor="end" fontSize="13" fill="hsl(var(--muted-foreground))">
          {data[data.length - 1].taken_at.slice(5, 10)}
        </text>
      </svg>

      {/* Plain-language legend — never color-only */}
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-base">
        <li className="flex items-center gap-2">
          <Swatch color={SYS} /> Systolic — top number
        </li>
        <li className="flex items-center gap-2">
          <Swatch color={DIA} dashed /> Diastolic — bottom number
        </li>
        {showPulse && (
          <li className="flex items-center gap-2">
            <Swatch color={PULSE} dotted /> Pulse
          </li>
        )}
      </ul>
    </Card>
  );
}

function Swatch({ color, dashed, dotted }: { color: string; dashed?: boolean; dotted?: boolean }) {
  return (
    <svg width="34" height="10" aria-hidden className="shrink-0">
      <line
        x1="1"
        y1="5"
        x2="33"
        y2="5"
        stroke={color}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={dashed ? "7 5" : dotted ? "1 5" : undefined}
      />
    </svg>
  );
}
