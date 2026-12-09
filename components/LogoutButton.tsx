"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";

export default function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign out failed");
      router.replace("/login");
      router.refresh();
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <div className="relative min-w-0 text-right">
      <Button variant="quiet" disabled={busy} className="px-3" onClick={signOut}>{busy ? "Signing out…" : "Sign out"}</Button>
      {error ? <Alert variant="warning" className="absolute top-full right-0 z-20 w-48 text-left shadow-sm">Sign out failed. Try again.</Alert> : null}
    </div>
  );
}
