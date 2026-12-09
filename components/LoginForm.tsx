"use client";

import { useRef, useState, type FormEvent } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Input from "@/components/ui/input";
import { useOffline } from "@/lib/ui/use-offline";

export default function LoginForm() {
  const offline = useOffline();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !navigator.onLine) return;

    const fields = new FormData(event.currentTarget);
    inFlight.current = true;
    setBusy(true);
    setError("");
    let navigating = false;

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: fields.get("email"), password: fields.get("password") }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(typeof result?.message === "string" ? result.message : "Sign-in is unavailable. Try again.");
        return;
      }

      window.location.replace("/");
      navigating = true;
    } catch {
      setError("Check your connection, then try signing in again.");
    } finally {
      if (!navigating) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <form className="space-y-4" onSubmit={signIn} aria-busy={busy}>
      <div className="space-y-1.5">
        <label htmlFor="driver-email" className="text-sm font-semibold">Email address</label>
        <Input
          id="driver-email"
          name="email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="username"
          spellCheck={false}
          required
          readOnly={busy}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="driver-password" className="text-sm font-semibold">Password</label>
        <div className="relative">
          <Input
            id="driver-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={1024}
            readOnly={busy}
            className="pr-20"
          />
          <button
            type="button"
            aria-controls="driver-password"
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0.5 right-0.5 min-h-11 rounded-lg px-3 text-sm font-semibold text-primary hover:bg-surface-warm focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setShowPassword((value) => !value)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      {error ? <Alert variant="danger">{error}</Alert> : null}
      {offline ? <p role="status" className="text-sm text-warning">Reconnect to sign in.</p> : null}
      <Button type="submit" size="lg" className="w-full" disabled={busy || offline}>
        {busy ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
