"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Textarea from "@/components/ui/textarea";
import { ISSUE_PHOTO_TYPES, MAX_ISSUE_PHOTOS, MAX_ISSUE_PHOTO_BYTES } from "@/lib/issue-photos";
import { useOffline } from "@/lib/ui/use-offline";

const quickNotes: Record<string, readonly string[]> = {
  acknowledge: ["Available for this trip"],
  decline: ["Scheduling conflict", "Unable to reach pickup on time", "Vehicle issue"],
  "en-route": ["On the way to pickup", "On the way, running late"],
  arrive: ["Arrived at pickup", "Arrived and waiting for passengers"],
  start: ["Passengers on board"],
  complete: ["Passengers dropped off"],
  CLEANING: ["Vehicle cleaned"],
  INSPECTION: ["Vehicle inspected"],
  REFUELING: ["Vehicle refueled"],
};
const CUSTOM_NOTE = "custom";

type ActionState = "ready" | "uncertain" | "blocked";
type Photo = { file: File; preview: string };

async function preparePhoto(file: File) {
  if (!ISSUE_PHOTO_TYPES.includes(file.type) || file.size === 0) throw new Error("Unsupported photo");
  if (file.size <= MAX_ISSUE_PHOTO_BYTES) return file;

  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Photo could not be resized");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!compressed || compressed.size > MAX_ISSUE_PHOTO_BYTES) throw new Error("Photo is too large");
    return new File([compressed], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } finally {
    image.close();
  }
}

export default function DriverAction({
  id,
  action,
  label,
  expected,
  compactLabel,
  stop,
}: {
  id: string;
  action: string;
  label: string;
  expected: string;
  compactLabel?: string;
  stop?: { id: string; locationName: string };
}) {
  const titleId = useId();
  const noteHintId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const submittedNote = useRef("");
  const offline = useOffline();
  const [note, setNote] = useState("");
  const [selectedNote, setSelectedNote] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ActionState>("ready");
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const photoUrls = useRef(new Set<string>());

  useEffect(() => {
    const urls = photoUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const locked = busy || state !== "ready";
  const options = quickNotes[action] ?? [];
  const showCustom = !stop && (options.length === 0 || selectedNote === CUSTOM_NOTE);
  const reason = showCustom ? note.trim() : selectedNote ?? "";
  const canSubmit = !preparingPhotos && (state === "uncertain" || Boolean(stop) || (reason.length >= 3 && (options.length > 0 || confirmed)));
  const variant = action === "decline" || action === "report-issue" ? "outline" : compactLabel ? "soft" : "primary";

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length || preparingPhotos) return;
    if (photos.length + files.length > MAX_ISSUE_PHOTOS) {
      setPhotoError(`You can attach up to ${MAX_ISSUE_PHOTOS} photos.`);
      return;
    }
    setPreparingPhotos(true);
    setPhotoError("");
    try {
      const added: Photo[] = [];
      for (const input of files) {
        try {
          const file = await preparePhoto(input);
          const preview = URL.createObjectURL(file);
          photoUrls.current.add(preview);
          added.push({ file, preview });
        } catch {
          setPhotoError("Some photos couldn’t be added. Choose JPEG, PNG or WebP images up to 1 MB each.");
        }
      }
      setPhotos((current) => [...current, ...added]);
    } finally {
      setPreparingPhotos(false);
    }
  }

  function removePhoto(photo: Photo) {
    URL.revokeObjectURL(photo.preview);
    photoUrls.current.delete(photo.preview);
    setPhotos((current) => current.filter((item) => item !== photo));
    setPhotoError("");
    setMessage("");
  }

  function close() {
    if (!inFlight.current && state !== "uncertain") dialog.current?.close();
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || state === "blocked" || !navigator.onLine || !canSubmit) return;

    if (state === "ready") submittedNote.current = reason;

    inFlight.current = true;
    setBusy(true);
    setMessage("");
    let reloading = false;
    try {
      const upload = photos.length ? new FormData() : null;
      upload?.set("reason", submittedNote.current);
      for (const photo of photos) upload?.append("photos", photo.file);
      const response = await fetch(`/api/driver/${id}/${action}`, {
        method: "POST",
        headers: upload ? undefined : { "Content-Type": "application/json" },
        body: upload ?? JSON.stringify(stop ? { stopId: stop.id } : { reason: submittedNote.current }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (upload && (response.status === 400 || response.status === 413)) {
          setState("ready");
          setMessage(typeof result?.message === "string" ? result.message : "Check the selected photos and try again.");
        } else if ([400, 403, 404, 409].includes(response.status)) {
          setState("blocked");
          setMessage(typeof result?.message === "string" ? result.message : "Action denied. Refresh before proceeding.");
        } else {
          setState("uncertain");
          setMessage("The result couldn’t be confirmed. Check the latest status, then retry this action if needed.");
        }
        return;
      }

      const isTripResult = result?.assignmentId === id && typeof result.tripState === "string";
      const isTurnaroundResult = result?.id === id && typeof result.status === "string";
      if (expected ? !isTripResult : !isTurnaroundResult) throw new Error("Unrecognized action result");
      if (expected && result.tripState !== expected) {
        setState("blocked");
        setMessage("The server returned a newer trip state. Refresh before taking another action.");
        return;
      }

      if (action === "complete") window.location.replace("/");
      else window.location.reload();
      reloading = true;
    } catch {
      setState("uncertain");
      setMessage("The result couldn’t be confirmed. Check the latest status, then retry this action if needed.");
    } finally {
      if (!reloading) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <div ref={trigger} className={compactLabel ? "shrink-0" : undefined}>
      <Button
        type="button"
        size={compactLabel ? "md" : "lg"}
        className={compactLabel ? "px-3" : "w-full"}
        variant={variant}
        aria-label={compactLabel ? label : undefined}
        aria-haspopup="dialog"
        disabled={offline}
        onClick={() => dialog.current?.showModal()}
      >
        {compactLabel ?? label}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="driver-gutter fixed inset-x-0 top-auto bottom-0 m-auto max-h-[calc(100dvh-1rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-border bg-background pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground shadow-xl backdrop:bg-foreground/60 sm:inset-0 sm:max-w-sm sm:rounded-2xl"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={() => trigger.current?.querySelector("button")?.focus()}
      >
        <form className="space-y-3" onSubmit={send}>
          <h2 id={titleId} className="text-xl font-extrabold tracking-tight text-balance">{label}</h2>
          {options.length ? (
            <fieldset className="space-y-2" disabled={locked}>
              <legend className="mb-2 text-sm font-semibold">Choose an action note</legend>
              {options.concat(CUSTOM_NOTE).map((option) => (
                <label
                  key={option}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-surface-warm has-checked:font-semibold"
                >
                  <input
                    type="radio"
                    name="action-note"
                    value={option}
                    checked={selectedNote === option}
                    onChange={() => setSelectedNote(option)}
                    className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  />
                  {option === CUSTOM_NOTE ? "Write a custom note" : option}
                </label>
              ))}
            </fieldset>
          ) : null}
          {showCustom ? (
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>{action === "report-issue" ? "Describe the issue" : "Action note"}</span>
              <Textarea
                name="custom-note"
                rows={3}
                maxLength={500}
                aria-describedby={noteHintId}
                value={note}
                disabled={locked}
                onChange={(event) => setNote(event.target.value)}
              />
              <span id={noteHintId} className="block text-xs font-normal text-muted-foreground">
                Enter at least 3 characters.
              </span>
            </label>
          ) : null}
          {action === "report-issue" ? (
            <fieldset className="rounded-xl border border-border bg-surface-warm p-3" disabled={locked || preparingPhotos}>
              <legend className="px-1 text-sm font-semibold">Photo proof <span className="font-normal text-muted-foreground">(optional)</span></legend>
              <p className="mb-2 text-xs leading-relaxed text-muted-foreground">Show the affected area clearly. Attach up to {MAX_ISSUE_PHOTOS} JPEG, PNG or WebP photos.</p>
              {photos.length ? (
                <ul className="mb-2 space-y-2">
                  {photos.map((photo) => (
                    <li key={photo.preview} className="flex items-center gap-2 rounded-lg border border-border bg-background p-1.5">
                      <Image src={photo.preview} alt="" width={40} height={40} unoptimized className="size-10 shrink-0 rounded-md object-cover" />
                      <span className="min-w-0 flex-1 wrap-anywhere text-xs font-medium">{photo.file.name}</span>
                      <Button type="button" variant="quiet" className="shrink-0 px-2" aria-label={`Remove ${photo.file.name}`} onClick={() => removePhoto(photo)}>Remove</Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {photos.length < MAX_ISSUE_PHOTOS ? (
                <label className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-primary/50 bg-background px-3 text-sm font-bold text-primary hover:border-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary">
                  <span aria-hidden="true" className="text-lg leading-none">+</span>
                  {preparingPhotos ? "Preparing photos…" : "Add photos"}
                  <input type="file" accept={ISSUE_PHOTO_TYPES.join(",")} multiple aria-label="Add photos" className="sr-only" onChange={addPhotos} />
                </label>
              ) : null}
              {photoError ? <p role="alert" className="mt-2 text-sm text-danger">{photoError}</p> : null}
            </fieldset>
          ) : null}
          {stop ? <p className="text-sm text-muted-foreground">Mark <strong>{stop.locationName}</strong> complete to show the next destination.</p> : null}
          {options.length === 0 && !stop ? (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-primary"
                checked={confirmed}
                disabled={locked}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {action === "report-issue" ? "I confirm the vehicle issue described above." : "I confirm the details above."}
            </label>
          ) : null}
          {offline ? <Alert variant="warning">You’re offline. Reconnect to save this action.</Alert> : null}
          {message ? <Alert variant="warning">{message}</Alert> : null}
          {state === "uncertain" ? (
            <Button
              href={expected ? `/trips/${id}` : "/turnaround"}
              target="_blank"
              rel="noopener noreferrer"
              prefetch={false}
              variant="outline"
              className="w-full"
            >
              Check latest status in another tab
            </Button>
          ) : null}
          {state === "blocked" ? (
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="quiet" onClick={close}>Close</Button>
              <Button type="button" onClick={() => window.location.reload()}>Refresh status</Button>
            </div>
          ) : (
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
              {state === "ready" ? (
                <Button type="button" variant="quiet" disabled={busy} onClick={close}>Cancel</Button>
              ) : (
                <Button type="button" variant="quiet" disabled={busy || offline} onClick={() => window.location.reload()}>
                  Refresh status
                </Button>
              )}
              <Button type="submit" className="min-h-12 flex-1" disabled={offline || busy || !canSubmit}>
                {busy ? "Saving…" : state === "uncertain" ? "Retry same action" : "Confirm"}
              </Button>
            </div>
          )}
        </form>
      </dialog>
    </div>
  );
}
