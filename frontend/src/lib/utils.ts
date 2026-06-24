import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge that our custom `text-big`/`text-huge` are FONT SIZES, not
// text colors. Without this, twMerge treats e.g. `text-big` + `text-primary-foreground`
// as conflicting `text-*` classes and drops the color — silently breaking contrast.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["base", "big", "huge"] }],
    },
  },
});

/** Merge Tailwind class lists, resolving conflicts (shadcn convention). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
