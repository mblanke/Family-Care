// The on-screen face of the care brain: a calm, prioritized "what needs attention" list.
// It is the always-available counterpart to push notifications — works even when the
// parents never granted notification permission. Tapping a nudge jumps to its tab.
import { motion } from "framer-motion";
import { Pill, Car, HeartPulse, Receipt, NotebookPen, type LucideIcon } from "lucide-react";
import { useCareFeed } from "@/api/hooks";
import type { Nudge, NudgeKind } from "../api/types";
import { Card } from "@/components/ui/card";
import { staggerContainer, fadeUpItem } from "@/lib/motion";

const ICONS: Record<NudgeKind, LucideIcon> = {
  meds_due: Pill,
  ride_tomorrow: Car,
  bp_out_of_range: HeartPulse,
  bp_stale: HeartPulse,
  bill_due: Receipt,
  pickup_due: Pill,
  note_unack: NotebookPen,
};

// Tab ids the parent/admin layouts understand. deep_link looks like "/?tab=meds".
function tabFromLink(link: string | null): string | null {
  if (!link) return null;
  const m = link.match(/tab=([a-z]+)/);
  return m ? m[1] : null;
}

export function CareFeed({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const { data, isLoading } = useCareFeed();
  const nudges = data?.nudges ?? [];

  // Silent when there's nothing to surface and while first loading — the feed should
  // feel like calm by default, never an empty "you have 0 alerts" box.
  if (isLoading || nudges.length === 0) return null;

  return (
    <motion.section
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      className="flex flex-col gap-3"
      aria-label="Needs attention"
    >
      <h3 className="font-display text-big font-bold">Needs attention</h3>
      {nudges.map((n) => (
        <NudgeCard key={n.key} nudge={n} onNavigate={onNavigate} />
      ))}
    </motion.section>
  );
}

function NudgeCard({ nudge, onNavigate }: { nudge: Nudge; onNavigate?: (tab: string) => void }) {
  const Icon = ICONS[nudge.kind] ?? Pill;
  const tab = tabFromLink(nudge.deep_link);
  const urgent = nudge.priority <= 1;

  const inner = (
    <Card
      className={`flex items-center gap-4 p-4 ${urgent ? "border-l-4 border-l-primary" : ""}`}
    >
      <span className="grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-highlight/15 text-highlight">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 text-left">
        <p className="text-big font-semibold">{nudge.title}</p>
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
