import { type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { fadeUpItem, useCountUp, usePrefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** A glanceable stat: count-up number + label, with a gentle entrance + hover lift. */
export function StatCard({
  icon: Icon,
  value,
  label,
  iconClassName,
}: {
  icon: LucideIcon;
  value: number;
  label: string;
  iconClassName?: string;
}) {
  const n = useCountUp(value);
  const reduced = usePrefersReducedMotion();
  return (
    <motion.div variants={fadeUpItem} whileHover={reduced ? undefined : { y: -4 }} className="h-full">
      <Card className="flex h-full flex-col gap-2 p-5">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "grid h-12 w-12 shrink-0 place-content-center rounded-2xl bg-primary/10 text-primary",
              iconClassName,
            )}
          >
            <Icon className="h-6 w-6" />
          </span>
          <div className="font-display text-huge font-bold leading-none tabular-nums">{n}</div>
        </div>
        <div className="text-base leading-tight text-muted-foreground">{label}</div>
      </Card>
    </motion.div>
  );
}
