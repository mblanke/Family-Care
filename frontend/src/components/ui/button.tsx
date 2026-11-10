import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Tuned for the family-care audience: every variant is a ≥64px touch target with
// large, high-contrast text. Liquid metal: teal/green/red metal pills for actions,
// chrome for secondary controls (classes in index.css).
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-pill font-bold transition-all active:scale-[0.98] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-6 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "btn-primary hover:brightness-110",
        destructive: "btn-danger hover:brightness-110",
        confirm: "btn-confirm hover:brightness-110",
        outline: "chrome hover:brightness-105",
        secondary: "chrome hover:brightness-105",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline min-h-0",
      },
      size: {
        default: "min-h-touch px-6 py-3 text-big",
        sm: "min-h-touch px-4 py-2 text-base",
        lg: "min-h-touch px-8 py-4 text-big",
        icon: "min-h-touch min-w-touch",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
