import Image from "next/image";
import { redirect } from "next/navigation";
import DriverAction from "@/components/DriverAction";
import ContactDispatch from "@/components/ContactDispatch";
import DriverPageHeader from "@/components/DriverPageHeader";
import DriverShell from "@/components/DriverShell";
import RefreshButton from "@/components/RefreshButton";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import StatusBadge from "@/components/ui/status-badge";
import { loadCurrentTurnaround } from "@/lib/api/turnaround";
import { driverSession } from "@/lib/auth/session";
import { displayDate, uuid } from "@/lib/driver";
import { turnaroundChecks, turnaroundStatus } from "@/lib/driver-display";
import { issuePhotoHref } from "@/lib/issue-photos";

export default async function TurnaroundPage() {
  const session = await driverSession();
  if (session.status !== "ready") redirect("/login");

  const { record, loadFailed } = await loadCurrentTurnaround(session.token);
  const progress = record ? turnaroundStatus(record) : null;
  const readyForRelease = record?.status === "READY" && !progress?.issuePending;

  return (
    <DriverShell section="checks" driverId={session.identity.id}>
      <DriverPageHeader title="Post-trip checks" description={readyForRelease ? undefined : "Complete each check after you’ve done the work."} />
      {loadFailed ? (
        <Alert variant="warning">Checks could not be loaded. Refresh to try again.</Alert>
      ) : !record || !progress ? (
        <Card padding="sm" className="space-y-3">
          <h2 className="text-lg font-extrabold tracking-tight">No active post-trip checks</h2>
          <p className="text-sm text-muted-foreground">Checks appear after a trip and close once the vehicle is released.</p>
          <Button href="/" variant="outline">View assigned trips</Button>
        </Card>
      ) : (
        <>
          {progress.issuePending ? (
            <Alert variant="warning" title={progress.title}>
              <p>Resolve the issue before releasing the vehicle. Staff can review the report.</p>
              {record.issueDescription ? <p className="mt-2 wrap-anywhere rounded-lg bg-background/65 px-3 py-2 text-foreground">{record.issueDescription}</p> : null}
              {record.issuePhotoIds.length ? (
                <ul aria-label="Attached issue photos" className="mt-3 flex flex-wrap gap-2">
                  {record.issuePhotoIds.map((id, index) => {
                    const href = issuePhotoHref(record.id, id);
                    return (
                      <li key={id}>
                        <a href={href} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-warning-border bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                          <Image src={href} alt={`Open attached photo ${index + 1} (new tab)`} width={64} height={64} unoptimized className="size-16 object-cover" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <div className="mt-3">
                <DriverAction id={record.id} action="resolve-issue" label="Record issue resolution" expected="" />
              </div>
            </Alert>
          ) : null}
          <Card padding="none" className="overflow-hidden">
            {readyForRelease ? (
              <div className="flex items-start gap-2.5 border-b border-success-border bg-success-surface px-3.5 py-3.5 sm:px-4">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full border border-success-border bg-background text-base font-bold text-success">✓</span>
                <div>
                  <h2 className="text-lg font-extrabold tracking-tight">{progress.title}</h2>
                  <p className="text-sm text-muted-foreground">Confirm when you and the vehicle are ready for bookings.</p>
                </div>
              </div>
            ) : null}
            <div className="px-3.5 pt-3.5 pb-1.5 sm:px-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">Vehicle turnaround</h2>
                <StatusBadge tone={readyForRelease ? "success" : "active"}>{progress.completed} of {turnaroundChecks.length} complete</StatusBadge>
              </div>
              <progress
                value={progress.completed}
                max={turnaroundChecks.length}
                aria-label="Post-trip checks complete"
                className="sr-only"
              />
              <div aria-hidden="true" className="my-2.5 grid grid-cols-3 gap-1.5">
                {turnaroundChecks.map(({ action, field }) => (
                  <span key={action} className={`h-2 rounded-full ${record[field] ? "bg-success" : "bg-surface-warm"}`} />
                ))}
              </div>
              <ul className="divide-y divide-border border-t border-border">
                {turnaroundChecks.map(({ action, label, field }) => {
                  const completedAt = record[field];
                  return (
                    <li key={action} className="flex min-h-14 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full border ${completedAt ? "border-success-border bg-success-surface text-success" : "border-border bg-surface-warm"}`}>
                          {completedAt ? "✓" : <span className="size-2 rounded-full border border-muted-foreground" />}
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-bold">{label}</h3>
                          {completedAt ? (
                            <p className="text-xs text-muted-foreground">{displayDate(completedAt)}</p>
                          ) : null}
                        </div>
                      </div>
                      {completedAt ? (
                        <span className="text-xs font-bold text-success">Done</span>
                      ) : (
                        <DriverAction
                          id={record.id}
                          action={action}
                          label={`Complete ${label.toLowerCase()}`}
                          expected=""
                          compactLabel="Mark done"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            {readyForRelease ? (
              <div className="grid gap-2 border-t border-border px-3.5 py-2.5 sm:px-4">
                <DriverAction id={record.id} action="release" label="Ready for bookings" expected="" />
                <Button href="/" variant="soft" className="w-full">Back to My trips <span aria-hidden="true">→</span></Button>
              </div>
            ) : null}
          </Card>
          {progress.issuePending ? null : (
            <Card padding="sm" className="space-y-2">
              <h2 className="font-bold">Vehicle issues</h2>
              <p className="text-sm text-muted-foreground">Tell Staff about any damage or problems you found during the checks.</p>
              <DriverAction id={record.id} action="report-issue" label="Report a vehicle issue" expected="" />
            </Card>
          )}
          {uuid(record.assignmentId) ? <ContactDispatch assignmentId={record.assignmentId} /> : null}
        </>
      )}
      <RefreshButton />
    </DriverShell>
  );
}
