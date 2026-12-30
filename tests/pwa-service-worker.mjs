import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const listeners = new Map();
const offlinePage = { status: 200, page: 'offline' };
runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
  URL,
  Response,
  self: {
    location: { origin: 'https://sales.pulungsejagat.com' },
    addEventListener: (name, callback) => listeners.set(name, callback),
  },
  caches: { match: async (url) => url === '/offline.html' ? offlinePage : undefined },
  fetch: async () => { throw new Error('network unavailable'); },
});

let navigationResponse;
listeners.get('fetch')({
  request: { method: 'GET', mode: 'navigate', url: 'https://sales.pulungsejagat.com/aktivitas' },
  respondWith: (response) => { navigationResponse = response; },
});
assert.equal(await navigationResponse, offlinePage, 'offline navigation should show the cached offline page');

let interceptedApi = false;
listeners.get('fetch')({
  request: { method: 'GET', mode: 'cors', url: 'https://sales.pulungsejagat.com/api/data' },
  respondWith: () => { interceptedApi = true; },
});
assert.equal(interceptedApi, false, 'API responses must never be served from the PWA cache');
