import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "h-10 w-full rounded-sm border border-border bg-surface-2 px-3 text-body text-ink",
      "placeholder:text-ink-faint transition-colors duration-1",
      "hover:border-ink-faint focus:border-accent focus-visible:outline-none",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";
