import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
function worker() {
  const handlers = {}, cached = [], matched = [];
  vm.runInNewContext(source, {
    self: {location: {origin: 'https://driver.example'}, addEventListener: (name, handler) => {handlers[name] = handler;}},
    caches: {
      open: async () => ({addAll: async paths => cached.push(...paths)}),
      match: async path => {matched.push(path); return 'offline-page';},
    },
    fetch: async () => {throw Error('Network unavailable');},
    URL,
  });
  return {handlers, cached, matched};
}
test('worker installation caches only public offline assets', async () => {
  const {handlers, cached} = worker();
  let done;
  handlers.install({waitUntil: promise => {done = promise;}});
  await done;
  assert.deepEqual(cached, ['/offline.html', '/icons/driver.svg']);
});
test('worker never intercepts trip commands, private reads or other origins', () => {
  const {handlers} = worker();
  for (const request of [
    {method: 'POST', url: 'https://driver.example/api/driver/trip/start'},
    {method: 'GET', url: 'https://driver.example/api/driver/trip', mode: 'cors'},
    {method: 'GET', url: 'https://another.example/', mode: 'navigate'},
  ]) {
    let intercepted = false;
    handlers.fetch({request, respondWith: () => {intercepted = true;}});
    assert.equal(intercepted, false);
  }
});
test('failed navigation returns only the static offline fallback', async () => {
  const {handlers, matched} = worker();
  let response;
  handlers.fetch({request: {method: 'GET', url: 'https://driver.example/trips/owned', mode: 'navigate'}, respondWith: promise => {response = promise;}});
  assert.equal(await response, 'offline-page');
  assert.deepEqual(matched, ['/offline.html']);
});
