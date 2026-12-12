// Daylight Board: the Next-up hero tracks the real part of day. For someone
// whose days blur together, "the board shows dusk" is orientation — the same
// cue a window gives — not decoration.

export type Daypart = "morning" | "afternoon" | "evening" | "night";

export function daypartFor(hour: number): Daypart {
  if (hour < 5) return "night";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 21) return "evening";
  return "night";
}

/** Per-part hero styling: gradient class + a text colour that stays AA on it. */
export const DAYPART: Record<Daypart, { label: string; hero: string; topText: string; sun: boolean }> = {
  morning: { label: "Morning", hero: "hero-morning", topText: "text-[#4a2a00]", sun: true },
  afternoon: { label: "Afternoon", hero: "hero-afternoon", topText: "text-[#083440]", sun: true },
  evening: { label: "Evening", hero: "hero-evening", topText: "text-[#3d1f04]", sun: false },
  night: { label: "Night", hero: "hero-night", topText: "text-[#d7e2f8]", sun: false },
};
