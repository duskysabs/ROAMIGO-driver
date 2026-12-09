import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import LogoutButton from "@/components/LogoutButton";
import DriverUpdates from "@/components/DriverUpdates";
import { classNames } from "@/lib/ui/class-names";

const navIcons = {
  today: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 9h8m-8 4h8m-8 4h4" /></>,
  checks: <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4v3h6V4m-6 9 2 2 4-4" /></>,
};

const links = [
  { key: "today", label: "My trips", href: "/" },
  { key: "checks", label: "Checks", href: "/turnaround" },
] as const;

export default function DriverShell({
  children,
  section,
  actions,
  driverId,
}: {
  children: ReactNode;
  section?: keyof typeof navIcons | "trip";
  actions?: ReactNode;
  driverId?: string;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col bg-surface-warm sm:border-x sm:border-border">
      <header className="driver-gutter flex min-h-14 items-center justify-between gap-2 border-b border-border bg-background py-1.5">
        <div className="flex items-center gap-2.5">
          <Image src="/icons/planet-j.png" alt="Planet J Rent a Car" width={36} height={36} />
          <div>
            <p translate="no" className="text-sm leading-tight font-extrabold tracking-widest text-primary">ROAMIGO</p>
            <p className="text-xs text-muted-foreground">Driver</p>
          </div>
        </div>
        {section ? <LogoutButton /> : null}
      </header>
      <main id="content" className={classNames("driver-gutter flex-1 space-y-3 py-4 sm:space-y-4 sm:py-5", actions ? "driver-action-content" : undefined)}>
        {driverId ? <DriverUpdates key={driverId} driverId={driverId} refreshHandoff={section !== "trip"} /> : null}
        {children}
      </main>
      {section || actions ? (
        <footer className="driver-dock sticky bottom-0 z-10 border-t border-border bg-background pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          {actions ? (
            <div aria-label="Trip actions" role="group" className="driver-gutter border-b border-border py-2">
              {actions}
            </div>
          ) : null}
          {section ? (
            <nav aria-label="Driver workspace" className="driver-gutter grid grid-cols-2 gap-1 pt-1.5">
              {links.map(({ key, label, href }) => {
                const current = section === key ? "page" : section === "trip" && key === "today" ? "location" : undefined;
                return (
                  <Link
                    key={key}
                    href={href}
                    aria-current={current}
                    className={classNames(
                      "flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl border border-transparent px-2 py-2 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                      current
                        ? "border-primary/25 bg-surface-warm font-bold text-primary"
                        : "text-muted-foreground hover:bg-surface-warm hover:text-primary",
                    )}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0">
                      {navIcons[key]}
                    </svg>
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}
