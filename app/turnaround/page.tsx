import { redirect } from 'next/navigation';
import { driverSession } from '@/lib/auth/session';
import { backendRequest, BackendRequestError } from '@/lib/api/backend';
import { parseTurnaround, type Turnaround, displayDate } from '@/lib/driver';
import Button from '@/components/ui/button';
import Card from '@/components/ui/card';
import Alert from '@/components/ui/alert';
import DriverAction from '@/components/DriverAction';
import RefreshButton from '@/components/RefreshButton';
export default async function TurnaroundPage(){
  const session=await driverSession();if(session.status!=='ready')redirect('/login');
  let record:Turnaround|null=null,error=false;
  try{record=parseTurnaround(await backendRequest('driver/turnarounds/current',{headers:{Authorization:'Bearer '+session.token}}));}
  catch(failure){error=!(failure instanceof BackendRequestError&&failure.status===404);}
  const unresolved=record?.issueReportedAt&&!record.issueResolvedAt;
  return <main id="content" className="mx-auto w-full max-w-lg space-y-5 px-5 py-8">
    <Button href="/" variant="outline">Back to trips</Button><h1 className="text-3xl font-bold">My turnaround</h1>
    <p>Complete the cleaning, inspection and refueling checks after doing the work. When all checks pass, confirm that you and your vehicle are ready for another booking.</p>
    {error?<Alert variant="warning">Checks could not be loaded. Refresh to try again.</Alert>:!record?<Card className="space-y-3"><p>No active turnaround.</p><p>Current status: <strong>{session.availability.driverStatus.replaceAll('_',' ')}</strong></p><p className="text-sm">Availability comes from the current booking and readiness checks.</p></Card>:<>
      <Card className="space-y-3"><h2 className="text-xl font-bold">{record.status.replaceAll('_',' ')}</h2>
        {record.status==='READY'?<><Alert variant="success">Checklist complete. Confirm readiness to become available again.</Alert><DriverAction id={record.id} action="release" label="Ready for bookings" expected=""/></>:null}
        {unresolved?<><Alert variant="warning">Unresolved issue: {record.issueDescription}</Alert><p>Resolve the actual issue before confirming. Active maintenance will still block release.</p><DriverAction id={record.id} action="resolve-issue" label="Record issue resolution" expected=""/></>:null}
      </Card>
      {([['CLEANING','Cleaning','cleaningCompletedAt'],['INSPECTION','Inspection','inspectionCompletedAt'],['REFUELING','Refueling','refuelingCompletedAt']] as const).map(([action,label,field])=><Card key={action}><h2 className="mb-4 text-xl font-bold">{label}</h2>{record[field]?<p>Completed {displayDate(record[field])}</p>:<DriverAction id={record.id} action={action} label={'Complete '+label.toLowerCase()} expected=""/>}</Card>)}
      {!unresolved?<Card><DriverAction id={record.id} action="report-issue" label="Report a vehicle issue" expected=""/></Card>:null}
    </>}
    <RefreshButton/>
  </main>;
}
