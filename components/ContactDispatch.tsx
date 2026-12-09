"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Textarea from "@/components/ui/textarea";
import { dispatchReasons } from "@/lib/driver";
import { useOffline } from "@/lib/ui/use-offline";

export default function ContactDispatch({ assignmentId }: { assignmentId: string }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef<string | null>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const offline = useOffline();

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || offline || !category) return;
    sending.current = true;
    requestId.current ??= crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/driver/${assignmentId}/contact-dispatch`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: requestId.current, category, note }),
      });
      if (!response.ok) {
        setError(response.status === 409 ? "This trip can’t accept a dispatch report. Refresh the trip and try again." : "Dispatch hasn’t confirmed receipt. Try sending again.");
        return;
      }
      dialog.current?.close();
      requestId.current = null;
      setCategory("");
      setNote("");
      setSent(true);
    } catch {
      setError("Dispatch hasn’t confirmed receipt. Try sending again.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="soft" className="w-full" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        Contact dispatch
      </Button>
      {sent ? <Alert variant="success">Sent to dispatch with your booking reference.</Alert> : null}
      <dialog ref={dialog} aria-labelledby={id}
        className="driver-gutter fixed inset-x-0 top-auto bottom-0 m-auto max-h-[calc(100dvh-1rem)] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-background pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground backdrop:bg-foreground/60 sm:inset-0 sm:max-w-sm sm:rounded-2xl"
        onCancel={(event) => { if (busy) event.preventDefault(); }}>
        <form onSubmit={send} className="space-y-3">
          <h2 id={id} className="text-xl font-extrabold tracking-tight">Contact dispatch</h2>
          <fieldset disabled={busy} className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">What’s happening?</legend>
            {Object.entries(dispatchReasons).map(([value, label]) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 has-checked:border-primary has-checked:bg-surface-warm">
                <input type="radio" name="dispatch-reason" value={value} checked={category === value} className="size-5 accent-primary"
                  onChange={() => { requestId.current = null; setCategory(value); }} />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="block space-y-1 text-sm font-semibold">
            <span>Details (optional)</span>
            <Textarea rows={3} maxLength={500} value={note} disabled={busy} onChange={(event) => { requestId.current = null; setNote(event.target.value); }} />
          </label>
          {offline ? <Alert variant="warning">Reconnect to send the report.</Alert> : null}
          {error ? <Alert variant="warning">{error}</Alert> : null}
          <div className="flex gap-2 border-t border-border pt-3">
            <Button type="button" variant="quiet" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</Button>
            <Button type="submit" className="flex-1" disabled={!category || busy || offline}>{busy ? "Sending…" : "Send to dispatch"}</Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
