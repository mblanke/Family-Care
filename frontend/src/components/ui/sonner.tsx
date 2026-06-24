import { Toaster as Sonner, type ToasterProps } from "sonner";

// Bright, high-contrast toasts sized for this audience: large text, generous
// padding, and a long default duration so a slow reader isn't rushed.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="top-center"
      richColors
      closeButton
      duration={7000}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:text-big group-[.toaster]:p-5 group-[.toaster]:rounded-2xl group-[.toaster]:shadow-lift group-[.toaster]:border-2 group-[.toaster]:font-semibold",
          description: "group-[.toast]:text-base",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
