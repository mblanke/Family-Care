import * as React from "react"

import { cn } from "@/lib/utils"

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[7rem] w-full field rounded-square px-4 py-3 text-base disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      maxLength={4000}  // matches the API's cap on long text; a caller's own maxLength wins
      {...props}
    />
  )
})
Textarea.displayName = "Textarea"

export { Textarea }
