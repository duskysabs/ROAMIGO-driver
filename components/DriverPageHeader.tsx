import type { ReactNode } from "react";
import { classNames } from "@/lib/ui/class-names";

export default function DriverPageHeader({
  title,
  description,
  date,
  appearance = "workspace",
}: {
  title: string;
  description?: ReactNode;
  date?: string;
  appearance?: "workspace" | "sign-in";
}) {
  const branded = appearance === "sign-in";
  return (
    <header className={branded ? "driver-hero px-5 py-6 text-primary-foreground sm:px-6" : "px-0.5 pb-0.5"}>
      {date ? <p className="mb-0.5 text-sm font-semibold text-primary">{date}</p> : null}
      <h1 className="max-w-[21ch] text-[clamp(1.85rem,7.5vw,2.2rem)] leading-tight font-extrabold tracking-tight text-balance">{title}</h1>
      {description ? (
        <div className={classNames("mt-1 max-w-[36ch] wrap-anywhere text-sm leading-normal", branded ? undefined : "text-muted-foreground")}>{description}</div>
      ) : null}
    </header>
  );
}
