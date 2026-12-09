"use client";

import { useEffect, useState } from "react";
import { useOffline } from "@/lib/ui/use-offline";

export default function PwaStatus() {
  const offline = useOffline();
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;

    let active = true;
    let cleanup: (() => void) | undefined;
    navigator.serviceWorker.register("/sw.js").then((registration) => {
      if (!active) return;
      if (registration.waiting) setWaiting(registration.waiting);

      let removeWorkerListener: (() => void) | undefined;

      function watchInstall() {
        removeWorkerListener?.();
        const worker = registration.installing;
        if (!worker) return;

        function onStateChange() {
          if (worker?.state === "installed" && navigator.serviceWorker.controller) setWaiting(worker);
        }

        worker.addEventListener("statechange", onStateChange);
        removeWorkerListener = () => worker.removeEventListener("statechange", onStateChange);
      }

      registration.addEventListener("updatefound", watchInstall);
      watchInstall();
      cleanup = () => {
        registration.removeEventListener("updatefound", watchInstall);
        removeWorkerListener?.();
      };
    }).catch(() => {});

    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-lg">
      {offline ? (
        <p role="status" className="bg-warning-surface px-5 py-3 text-sm text-warning">
          You’re offline. Some actions require a connection.
        </p>
      ) : null}
      {waiting ? (
        <div role="status" className="bg-background px-5 py-3 text-sm">
          An update is ready. Finish any current action first.{" "}
          <button
            type="button"
            className="min-h-11 font-bold text-primary underline"
            onClick={() => {
              navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
              waiting.postMessage({ type: "ACTIVATE_UPDATE" });
            }}
          >
            Update app
          </button>
        </div>
      ) : null}
    </div>
  );
}
