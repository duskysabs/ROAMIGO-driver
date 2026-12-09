import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
async function source(path, imports = {}) {
  const input = await readFile(new URL(path, import.meta.url), 'utf8');
  const {outputText} = ts.transpileModule(input, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}});
  return url(outputText.replace(/from (["'])([^"']+)\1/g, (match, quote, name) => imports[name] ? 'from ' + JSON.stringify(imports[name]) : match));
}
const commands = await source('../lib/driver.ts');
const issuePhotos = await source('../lib/issue-photos.ts');
const id = '00000000-0000-4000-8000-000000000001';
let instance = 0;
async function harness(status, action = 'start', body = {reason: 'Synthetic action'}, origin = 'https://driver.example', requestOrigin = 'https://driver.example') {
  const mocks = url([
    'export const state={calls:[]};',
    'export const NextResponse={json:(...args)=>Response.json(...args)};',
    'export class BackendRequestError extends Error {}',
    'export const driverSession=async()=>(' + JSON.stringify({status, token: 'server-only-test-token'}) + ');',
    'export const backendRequest=async(...args)=>{state.calls.push(args);return {assignmentId:' + JSON.stringify(id) + ',tripState:"STARTED"};};',
    'export const instance=' + (++instance) + ';',
  ].join('\n'));
  const route = await import(await source('../app/api/driver/[id]/[action]/route.ts', {'next/server': mocks, '@/lib/auth/session': mocks, '@/lib/api/backend': mocks, '@/lib/driver': commands, '@/lib/issue-photos': issuePhotos}));
  const init = body instanceof FormData
    ? {method: 'POST', headers: {Origin: origin}, body}
    : {method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json'}, body: JSON.stringify(body)};
  const response = await route.POST(new Request(requestOrigin + '/api/driver/' + id + '/' + action, init), {params: Promise.resolve({id, action})});
  return {response, calls: (await import(mocks)).state.calls};
}
test('unverified Driver sessions never forward commands', async () => {
  for (const [status, expected] of [['anonymous', 401], ['denied', 403], ['unavailable', 503]]) {
    const result = await harness(status);
    assert.equal(result.response.status, expected);
    assert.equal(result.calls.length, 0);
  }
});
test('foreign origins, unknown actions and actor injection never reach the backend', async () => {
  for (const [action, body, origin, expected] of [
    ['start', {reason: 'Synthetic action'}, 'https://foreign.example', 403],
    ['override-status', {reason: 'Synthetic action'}, 'https://driver.example', 400],
    ['start', {reason: 'Synthetic action', actorUserId: id}, 'https://driver.example', 400],
  ]) {
    const result = await harness('ready', action, body, origin);
    assert.equal(result.response.status, expected);
    assert.equal(result.calls.length, 0);
  }
});
test('verified Driver commands forward only the owned endpoint and server token', async () => {
  const result = await harness('ready');
  assert.equal(result.response.status, 200);
  assert.equal(result.calls[0][0], 'driver/trips/' + id + '/start');
  assert.deepEqual(JSON.parse(result.calls[0][1].body), {reason: 'Synthetic action'});
  assert.equal(result.calls[0][1].headers.get('Authorization'), 'Bearer server-only-test-token');
  assert.equal((await result.response.text()).includes('server-only-test-token'), false);
});
test('vehicle issue photos are forwarded only with the validated issue description', async () => {
  const upload = new FormData();
  upload.set('reason', '  Sample tire damage  ');
  const photo = new Blob([new Uint8Array([137, 80, 78, 71])], {type: 'image/png'});
  upload.append('photos', photo, 'sample.png');
  const result = await harness('ready', 'report-issue', upload);
  assert.equal(result.response.status, 200);
  const [[path, request]] = result.calls;
  assert.equal(path, 'driver/turnarounds/' + id + '/report-issue');
  assert.equal(request.headers.get('authorization'), 'Bearer server-only-test-token');
  assert.equal(request.headers.get('content-type'), null);
  assert.equal(request.body.get('description'), 'Sample tire damage');
  assert.deepEqual(await request.body.get('photos').bytes(), await photo.bytes());
  const wrongAction = await harness('ready', 'decline', upload);
  assert.equal(wrongAction.response.status, 400);
  assert.deepEqual(wrongAction.calls, []);
  upload.set('actorUserId', id);
  const injectedActor = await harness('ready', 'report-issue', upload);
  assert.equal(injectedActor.response.status, 400);
  assert.deepEqual(injectedActor.calls, []);
});

test('configured public HTTPS origin works behind an internal proxy and rejects forged origins', async () => {
 const previous = process.env.APP_ORIGIN; process.env.APP_ORIGIN = 'https://driver.example';
 try {
 const body = {reason:'Synthetic action'};
 const allowed = await harness('ready', 'start', body, 'https://driver.example', 'http://localhost:10000');
 assert.equal(allowed.response.status, 200); assert.equal(allowed.calls.length, 1);
 const denied = await harness('ready', 'start', body, 'https://foreign.example', 'http://localhost:10000');
 assert.equal(denied.response.status, 403); assert.equal(denied.calls.length, 0);
 } finally { if(previous===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=previous; }
 });

test('Driver readiness commands forward only owned turnaround endpoints', async () => {
  for (const action of ['release', 'resolve-issue']) {
    const result = await harness('ready', action);
    assert.equal(result.response.status, 200);
    assert.equal(result.calls.length, 1);
    assert.equal(result.calls[0][0], 'driver/turnarounds/' + id + '/' + action);
    assert.deepEqual(JSON.parse(result.calls[0][1].body), {reason: 'Synthetic action'});
    const injected = await harness('ready', action, {reason: 'Synthetic action', actorUserId: id});
    assert.equal(injected.response.status, 400);
    assert.equal(injected.calls.length, 0);
  }
});