// The on-screen face of the care brain: a calm, prioritized "what needs attention" list.
// It is the always-available counterpart to push notifications — works even when the
// parents never granted notification permission. Tapping a nudge jumps to its tab.
import { motion } from "framer-motion";
import { Pill, Car, HeartPulse, Receipt, NotebookPen, PhoneCall, type LucideIcon } from "lucide-react";
import { useCareFeed, usePeopleMap } from "@/api/hooks";
import type { Nudge, NudgeKind } from "../api/types";
import type { Person } from "../lib/people";
import { Card } from "@/components/ui/card";
import { PersonBadge } from "./PersonBadge";
import { staggerContainer, fadeUpItem } from "@/lib/motion";

const ICONS: Record<NudgeKind, LucideIcon> = {
  meds_due: Pill,
  ride_tomorrow: Car,
  bp_out_of_range: HeartPulse,
  bp_stale: HeartPulse,
  bill_due: Receipt,
  pickup_due: Pill,
  note_unack: NotebookPen,
  checkin_missing: PhoneCall,
};

// Daylight Board domain tints. BP stays untinted on purpose — clinical
// neutrality means no colour suggesting good or bad about a reading.
const CARD_TINT: Record<NudgeKind, string> = {
  meds_due: "border-tint-med-border bg-tint-med",
  pickup_due: "border-tint-med-border bg-tint-med",
  ride_tomorrow: "border-tint-appt-border bg-tint-appt",
  bill_due: "border-tint-bill-border bg-tint-bill",
  bp_out_of_range: "",
  bp_stale: "",
  note_unack: "border-tint-note-border bg-tint-note",
  checkin_missing: "border-tint-fete-border bg-tint-fete",
};
const ICON_TINT: Record<NudgeKind, string> = {
  meds_due: "bg-card/70 text-tint-med-ink",
  pickup_due: "bg-card/70 text-tint-med-ink",
  ride_tomorrow: "bg-card/70 text-tint-appt-ink",
  bill_due: "bg-card/70 text-tint-bill-ink",
  bp_out_of_range: "bg-muted text-muted-foreground",
  bp_stale: "bg-muted text-muted-foreground",
  note_unack: "bg-card/70 text-tint-note-ink",
  checkin_missing: "bg-card/70 text-tint-fete-ink",
};

// Tab ids the parent/admin layouts understand. deep_link looks like "/?tab=meds".
function tabFromLink(link: string | null): string | null {
  if (!link) return null;
  const m = link.match(/tab=([a-z]+)/);
  return m ? m[1] : null;
}

export function CareFeed({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const { data, isLoading } = useCareFeed();
  const { map } = usePeopleMap();
  const nudges = data?.nudges ?? [];

  // Silent when there's nothing to surface and while first loading — the feed should
  // feel like calm by default, never an empty "you have 0 alerts" box.
  if (isLoading || nudges.length === 0) return null;

  // Urgent tier (the care brain's top priorities) surfaces first; everything
  // else follows under a quieter heading. Calm accents, never alarm styling.
  const urgent = nudges.filter((n) => n.priority <= 1);
  const rest = nudges.filter((n) => n.priority > 1);

  return (
    <motion.section
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      className="flex flex-col gap-3"
      aria-label="Needs attention"
    >
      <div>
        <p className="text-sm font-bold uppercase tracking-widest text-primary">Right now</p>
        <h3 className="font-display text-big font-bold">Needs attention</h3>
      </div>
      {urgent.map((n) => (
        <NudgeCard key={n.key} nudge={n} person={n.person_id != null ? map.get(n.person_id) : undefined} onNavigate={onNavigate} />
      ))}
      {urgent.length > 0 && rest.length > 0 && (
        <p className="mt-1 text-base font-semibold text-muted-foreground">When you get a chance</p>
      )}
      {rest.map((n) => (
        <NudgeCard key={n.key} nudge={n} person={n.person_id != null ? map.get(n.person_id) : undefined} onNavigate={onNavigate} />
      ))}
    </motion.section>
  );
}

function NudgeCard({
  nudge,
  person,
  onNavigate,
}: {
  nudge: Nudge;
  person?: Person;
  onNavigate?: (tab: string) => void;
}) {
  const Icon = ICONS[nudge.kind] ?? Pill;
  const tab = tabFromLink(nudge.deep_link);
  const urgent = nudge.priority <= 1;

  const inner = (
    <Card
      className={`flex items-center gap-4 p-4 ${CARD_TINT[nudge.kind] ?? ""} ${urgent ? "border-l-4 border-l-primary" : ""}`}
    >
      <span className={`grid h-12 w-12 shrink-0 place-content-center rounded-2xl ${ICON_TINT[nudge.kind] ?? "bg-muted text-muted-foreground"}`}>
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-big font-semibold">{nudge.title}</p>
          {person && <PersonBadge person={person} />}
        </div>
        <p className="text-base text-muted-foreground">{nudge.body}</p>
      </div>
    </Card>
  );

  if (tab && onNavigate) {
    return (
      <motion.div variants={fadeUpItem}>
        <button onClick={() => onNavigate(tab)} className="block w-full">
          {inner}
        </button>
      </motion.div>
    );
  }
  return <motion.div variants={fadeUpItem}>{inner}</motion.div>;
}
