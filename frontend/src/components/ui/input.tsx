import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex min-h-touch w-full field rounded-square px-4 py-3 text-base transition-colors file:border-0 file:bg-transparent file:text-base file:font-medium file:text-foreground  disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        maxLength={200}  // matches the API's cap on short text; a caller's own maxLength wins
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
