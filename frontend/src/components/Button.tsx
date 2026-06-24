// Compatibility shim → the themed shadcn Button. Preserves the old `icon` API
// so existing screens keep working; new screens should import "@/components/ui/button".
import type { ReactNode } from "react";
import { Button as UiButton, type ButtonProps } from "@/components/ui/button";

export function Button({ icon, children, ...rest }: ButtonProps & { icon?: ReactNode }) {
  return (
    <UiButton {...rest}>
      {icon}
      {children != null && <span>{children}</span>}
    </UiButton>
  );
}
