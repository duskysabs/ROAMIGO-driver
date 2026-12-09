export const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);const date=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export type TripStop = {
  id?: string;
  sequenceNumber: number;
  locationName: string;
  formattedAddress: string;
  stopType?: string;
  latitude?: unknown;
  longitude?: unknown;
};
export type Trip={id:string;bookingId:string;tripState:string;declineReason:string|null;completedStopIds:string[]|null;startDatetime:string;endDatetime:string;responseDeadline:string|null;passengerCount:number;vehicle:{plateNumber:string;vehicleModel:string};stops:TripStop[];customerContact:{firstName:string;lastName:string;phoneNumber:string|null}|null};
export function parseTrip(v:unknown):Trip{if(!obj(v)||!uuid(v.id)||!uuid(v.bookingId)||typeof v.tripState!=='string'||!date(v.startDatetime)||!date(v.endDatetime)||!(v.responseDeadline===null||date(v.responseDeadline))||typeof v.passengerCount!=='number'||!obj(v.vehicle)||typeof v.vehicle.plateNumber!=='string'||typeof v.vehicle.vehicleModel!=='string')throw Error('Invalid trip');const stops=v.stops??[];if(!Array.isArray(stops)||stops.some(s=>!obj(s)||!Number.isSafeInteger(s.sequenceNumber)||typeof s.locationName!=='string'||typeof s.formattedAddress!=='string'))throw Error('Invalid route');const contact=v.customerContact??null;if(contact!==null&&(!obj(contact)||typeof contact.firstName!=='string'||typeof contact.lastName!=='string'||!(contact.phoneNumber===null||typeof contact.phoneNumber==='string')))throw Error('Invalid contact');const declineReason=v.tripState==='DECLINED'&&typeof v.declineReason==='string'?v.declineReason.trim().slice(0,500)||null:null;const completedStopIds=Array.isArray(v.completedStopIds)?v.completedStopIds.filter(uuid):null;return {...v,stops,customerContact:contact,declineReason,completedStopIds} as Trip;}
export type Turnaround={id:string;assignmentId?:string;status:string;cleaningCompletedAt:string|null;inspectionCompletedAt:string|null;refuelingCompletedAt:string|null;issueDescription:string|null;issueReportedAt:string|null;issueResolvedAt:string|null;issuePhotoIds:string[]};
export function parseTurnaround(v:unknown):Turnaround{if(!obj(v)||!uuid(v.id)||!['OPEN','READY','BLOCKED','RELEASED'].includes(String(v.status))||!['cleaningCompletedAt','inspectionCompletedAt','refuelingCompletedAt','issueReportedAt','issueResolvedAt'].every(k=>v[k]===null||date(v[k]))||!(v.issueDescription===null||typeof v.issueDescription==='string'))throw Error('Invalid turnaround');const issuePhotoIds=Array.isArray(v.issuePhotoIds)?v.issuePhotoIds.filter(uuid):[];return {...v,issuePhotoIds} as Turnaround;}
export const stages:Record<string,{action:string;label:string;next:string}>={DISPATCHED:{action:'acknowledge',label:'Accept assignment',next:'ACKNOWLEDGED'},ACKNOWLEDGED:{action:'en-route',label:'Mark en route',next:'EN_ROUTE'},EN_ROUTE:{action:'arrive',label:'Mark arrived',next:'ARRIVED'},ARRIVED:{action:'start',label:'Start trip',next:'STARTED'},STARTED:{action:'complete',label:'Complete trip',next:'ENDED'}};
export const dispatchReasons = {
  RUNNING_LATE: "Running late",
  PASSENGER_NO_SHOW: "Passenger no-show",
  VEHICLE_PROBLEM: "Vehicle problem",
} as const;

export function command(id: string, action: string, body: unknown) {
  if (!uuid(id) || !obj(body)) return null;
  if (action === "complete-stop") {
    if (Object.keys(body).length !== 1 || !uuid(body.stopId)) return null;
    return { path: `driver/trips/${id}/stops/complete`, body: { stopId: body.stopId } };
  }
  if (action === "contact-dispatch") {
    if (Object.keys(body).some((key) => !["category", "note", "requestId"].includes(key)) ||
        !uuid(body.requestId) || typeof body.category !== "string" || !Object.hasOwn(dispatchReasons, body.category) ||
        (body.note !== undefined && (typeof body.note !== "string" || body.note.trim().length > 500))) return null;
    return { path: `driver/trips/${id}/dispatch-reports`, body: {
      requestId: body.requestId, category: body.category, note: typeof body.note === "string" ? body.note.trim() : undefined,
    } };
  }
  if (Object.keys(body).some((key) => key !== "reason") || typeof body.reason !== "string") return null;
  const reason = body.reason.trim();
  if (reason.length < 3 || reason.length > 500) return null;
  if ([...Object.values(stages).map((stage) => stage.action), "decline"].includes(action)) {
    const resource = ["acknowledge", "decline"].includes(action) ? "assignments" : "trips";
    return { path: `driver/${resource}/${id}/${action}`, body: { reason } };
  }
  if (["CLEANING", "INSPECTION", "REFUELING"].includes(action)) {
    return { path: `driver/turnarounds/${id}/items/${action}/complete`, body: { reason } };
  }
  if (action === "release" || action === "resolve-issue") {
    return { path: `driver/turnarounds/${id}/${action}`, body: { reason } };
  }
  if (action === "report-issue") return { path: `driver/turnarounds/${id}/report-issue`, body: { description: reason } };
  return null;
}
export const displayDate=(v:string)=>new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}).format(new Date(v));

export type DriverAvailability = {driverId:string;driverStatus:string;vehicle:{id:string;plateNumber:string;vehicleModel:string}|null};
export function parseDriverAvailability(value:unknown):DriverAvailability {
  if(!obj(value)||!uuid(value.driverId)||typeof value.driverStatus!=='string'||!['AVAILABLE','RESERVED','ASSIGNED','IN_TRIP','UNAVAILABLE','TURNAROUND'].includes(value.driverStatus)||!(value.vehicle===null||(obj(value.vehicle)&&uuid(value.vehicle.id)&&typeof value.vehicle.plateNumber==='string'&&typeof value.vehicle.vehicleModel==='string')))throw Error('Invalid Driver availability');
  return value as DriverAvailability;
}
