import { type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { fadeUpItem, useCountUp, usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Daylight Board domain tints: card fill + border + number/icon ink. */
export type StatTint = "appt" | "med" | "bill" | "fete" | "note";
const TINTS: Record<StatTint, { card: string; icon: string; num: string }> = {
  appt: { card: "border-tint-appt-border bg-tint-appt", icon: "bg-card/70 text-tint-appt-ink", num: "text-tint-appt-ink" },
  med: { card: "border-tint-med-border bg-tint-med", icon: "bg-card/70 text-tint-med-ink", num: "text-tint-med-ink" },
  bill: { card: "border-tint-bill-border bg-tint-bill", icon: "bg-card/70 text-tint-bill-ink", num: "text-tint-bill-ink" },
  fete: { card: "border-tint-fete-border bg-tint-fete", icon: "bg-card/70 text-tint-fete-ink", num: "text-tint-fete-ink" },
  note: { card: "border-tint-note-border bg-tint-note", icon: "bg-card/70 text-tint-note-ink", num: "text-tint-note-ink" },
};

/** A glanceable stat: count-up number + label, with a gentle entrance + hover lift. */
export function StatCard({
  icon: Icon,
  value,
  label,
  tint,
  iconClassName,
}: {
  icon: LucideIcon;
  value: number;
  label: string;
  tint?: StatTint;
  iconClassName?: string;
}) {
  const n = useCountUp(value);
  const reduced = usePrefersReducedMotion();
  const t = tint ? TINTS[tint] : null;
  return (
    <motion.div variants={fadeUpItem} whileHover={reduced ? undefined : { y: -4 }} className="h-full">
      <Card className={cn("flex h-full flex-col gap-2 p-5", t?.card)}>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "grid h-12 w-12 shrink-0 place-content-center rounded-2xl",
              t ? t.icon : "bg-primary/10 text-primary",
              iconClassName,
            )}
          >
            <Icon className="h-6 w-6" />
          </span>
          <div className={cn("font-display text-huge font-bold leading-none tabular-nums", t?.num)}>{n}</div>
        </div>
        <div className="text-base leading-tight text-muted-foreground">{label}</div>
      </Card>
    </motion.div>
  );
}
