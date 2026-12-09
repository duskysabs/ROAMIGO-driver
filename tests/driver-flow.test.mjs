import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import ts from 'typescript';
const source=await readFile(new URL('../lib/driver.ts',import.meta.url),'utf8');const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}});const {command,parseTrip,parseTurnaround,parseDriverAvailability,stages}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const id='00000000-0000-4000-8000-000000000001';
test('known trip and checklist commands cannot override actor, amount or backend path',()=>{for(const action of ['acknowledge','decline','en-route','arrive','start','complete','CLEANING','INSPECTION','REFUELING','report-issue'])assert.ok(command(id,action,{reason:'Synthetic action'}));for(const body of [{reason:'ok'},{reason:'valid',role:'ADMIN'},{reason:'valid',amount:1},null])assert.equal(command(id,'start',body),null);assert.equal(command(id,'override-status',{reason:'Synthetic action'}),null);assert.equal(command('../admin','start',{reason:'Synthetic action'}),null);assert.deepEqual(command(id,'CLEANING',{reason:' Vehicle cleaned '}).body,{reason:'Vehicle cleaned'});assert.deepEqual(command(id,'report-issue',{reason:'  Synthetic issue  '}).body,{description:'Synthetic issue'});});
test('happy-flow transitions stay in backend order',()=>{let state='DISPATCHED';const actions=[];while(stages[state]){actions.push(stages[state].action);state=stages[state].next;}assert.deepEqual(actions,['acknowledge','en-route','arrive','start','complete']);assert.equal(state,'ENDED');});
test('malformed trip and turnaround responses fail closed',()=>{for(const v of [null,{},[],{id}]){assert.throws(()=>parseTrip(v));assert.throws(()=>parseTurnaround(v));}const t={id,bookingId:id,tripState:'DISPATCHED',startDatetime:'2026-12-02T00:00:00Z',endDatetime:'2026-12-02T01:00:00Z',responseDeadline:null,passengerCount:1,vehicle:{plateNumber:'TEST',vehicleModel:'Test van'}};assert.deepEqual(parseTrip(t).stops,[]);assert.throws(()=>parseTrip({...t,stops:[{sequenceNumber:1,locationName:'Missing address'}]}));});

test('stop and dispatch commands forward only approved fields', () => {
  assert.deepEqual(command(id, 'complete-stop', { stopId: id }), {
    path: `driver/trips/${id}/stops/complete`, body: { stopId: id },
  });
  assert.equal(command(id, 'complete-stop', { stopId: id, sequence: 2 }), null);
  assert.deepEqual(command(id, 'contact-dispatch', { requestId: id, category: 'RUNNING_LATE', note: '  Ten minutes late  ' }), {
    path: `driver/trips/${id}/dispatch-reports`, body: { requestId: id, category: 'RUNNING_LATE', note: 'Ten minutes late' },
  });
  assert.equal(command(id, 'contact-dispatch', { requestId: id, category: 'OTHER' }), null);
  assert.equal(command(id, 'contact-dispatch', { requestId: id, category: 'RUNNING_LATE', bookingId: id }), null);
});

test('trip revisions distinguish changed schedule, vehicle and ordered stops', async () => {
  const driverModule = 'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64');
  const source = await readFile(new URL('../lib/driver-updates.ts', import.meta.url), 'utf8');
  const updates = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
    .replace(/(["'])@\/lib\/driver\1/, JSON.stringify(driverModule));
  const { changedTripFields, parseDriverUpdates } = await import('data:text/javascript;base64,' + Buffer.from(updates).toString('base64'));
  const prior = { departureVersion: '1'.repeat(64), vehicleVersion: '2'.repeat(64), routeVersion: '3'.repeat(64) };
  const next = { ...prior, vehicleVersion: '4'.repeat(64), routeVersion: '5'.repeat(64) };
  assert.deepEqual(changedTripFields(prior, next), { departure: false, vehicle: true, stops: true });
  assert.deepEqual(changedTripFields(prior, { ...prior, departureVersion: '6'.repeat(64) }), { departure: true, vehicle: false, stops: false });
  const handoff = { id, title: 'Vehicle released', message: 'Release complete', actionUrl: 'https://example.test/' };
  assert.deepEqual(parseDriverUpdates({ trips: [], handoffs: [handoff] }), { trips: [], handoffs: [] });
});

test('availability uses a verified server state and rejects malformed or inactive results',()=>{
  const record={driverId:id,driverStatus:'AVAILABLE',vehicle:null};assert.equal(parseDriverAvailability(record).driverStatus,'AVAILABLE');
  for(const invalid of [{...record,driverStatus:'INACTIVE'},{...record,driverId:'other'},{...record,vehicle:{plateNumber:'TEST'}}])assert.throws(()=>parseDriverAvailability(invalid));
});
