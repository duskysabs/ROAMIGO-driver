import type { ReactNode } from "react";
import { classNames } from "@/lib/ui/class-names";

const tones = {
  active: "bg-surface-warm text-primary",
  muted: "bg-surface-warm text-muted-foreground",
  success: "bg-success-surface text-success",
  warning: "bg-warning-surface text-warning",
};

export type StatusTone = keyof typeof tones;

export default function StatusBadge({ children, tone = "active" }: { children: ReactNode; tone?: StatusTone }) {
  return (
    <span className={classNames("inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", tones[tone])}>
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}
