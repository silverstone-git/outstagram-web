// The website without internet. vite.config.ts fills in the four constants and writes this to dist/sw.js.
//  - the site itself (page, script, styles, fonts): kept when the site is first opened, one copy per build
//  - content (papers, practice questions, chapter notes, translations): the newest from the internet, else the last copy
//  - papers saved with the button in the list (src/lib/offline.ts) sit in their own store and are never trimmed
// Only shared content is kept, never a reply to a signed-in request (translated text is a lookup by question id).
// To switch it all off: ship a sw.js that deletes the caches and calls self.registration.unregister().
const VERSION = '__VERSION__', FILES = __FILES__, API = '__API__', MEDIA = '__MEDIA__';
const SHELL = `outstagram-shell-${VERSION}`, CONTENT = 'outstagram-content-v1', IMAGES = 'outstagram-images-v1', SAVED = 'outstagram-saved-v1';
const BASE = new URL('./', self.location.href);
const INDEX = new URL('index.html', BASE).href;
const CONTENT_PATHS = /^\/(pyq\/papers(\/[^/]+)?|api\/question_bank\/(topics|sample|group_sample)|api\/exam_presets(\/[^/]+\/build)?|notes(\/[^/]+)?|languages)$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL)
    .then((c) => c.addAll(FILES.map((f) => new Request(new URL(f, BASE), { cache: f.startsWith('assets/') ? 'default' : 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('outstagram-shell-') && k !== SHELL).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (u.origin === BASE.origin && u.pathname.startsWith(BASE.pathname)) {
    if (r.method !== 'GET') return;
    const path = u.pathname.slice(BASE.pathname.length);
    if (path.startsWith('api/')) return;
    if (r.mode === 'navigate') e.respondWith(newest(e, fetch(r), () => caches.match(INDEX), 5000));
    else if (path.startsWith('assets/')) e.respondWith(caches.match(r, { cacheName: SHELL }).then((hit) => hit || fetch(r)));
    else if (path.startsWith('i18n/')) e.respondWith(content(e, r, r.url));
    else if (FILES.includes(path)) e.respondWith(fetch(r).catch(() => caches.match(r.url, { cacheName: SHELL }).then(orError)));
  } else if (API && r.url.startsWith(`${API}/`)) {
    const path = r.url.slice(API.length).split('?')[0];
    if (r.method === 'GET' && !r.headers.has('Authorization') && CONTENT_PATHS.test(path)) e.respondWith(content(e, r, r.url));
    else if (r.method === 'POST' && path === '/i18n/questions') {
      const key = textsKey(r.clone());
      e.respondWith(key.then((k) => content(e, r, k)));
    }
  } else if (r.method === 'GET' && r.destination === 'image' && u.origin === MEDIA) {
    e.respondWith(caches.match(r.url).then((hit) => hit || fetch(r).then((res) => {
      if (res.ok || res.type === 'opaque') e.waitUntil(keep(IMAGES, r.url, res.clone(), 250));
      return res;
    })));
  }
});

const orError = (res) => res || Response.error();

const content = (e, r, key) => {
  const net = async () => {
    const res = await fetch(r);
    if (res.ok) e.waitUntil(keep(CONTENT, key, res.clone(), 400));
    return res;
  };
  // papers saved before the site asked for written questions too are stored without the ?written=1
  const copy = async () => (await caches.match(key, { cacheName: SAVED })) || (await caches.match(key, { cacheName: CONTENT }))
    || caches.match(key.replace(/\?written=1$/, ''), { cacheName: SAVED });
  return newest(e, net(), copy, 8000);
};

/** From the internet; when that fails, or takes longer than `ms` and there is a copy, the copy. */
async function newest(e, net, copy, ms) {
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise((ok) => setTimeout(ok, ms, null));
  try {
    const res = await Promise.race([net, slow]);
    if (res && res.status < 500) return res;
    if (res) return (await copy()) || res;
  } catch { return orError(await copy()); }
  return (await copy()) || net;
}

/** Same questions, same language, same fields = same key, whatever order the page asks in (a mock test is shuffled). */
async function textsKey(r) {
  const { ids = [], lang, fields = [] } = await r.json();
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([...ids].sort().join()));
  const hex = [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${API}/i18n/questions?lang=${encodeURIComponent(lang)}&fields=${[...fields].sort().join()}&ids=${hex}`;
}

/** Store a copy, oldest out first. A full disk only means there is no copy. */
async function keep(name, key, res, max) {
  try {
    const c = await caches.open(name);
    await c.delete(key);
    await c.put(key, res);
    const all = await c.keys();
    await Promise.all(all.slice(0, Math.max(0, all.length - max)).map((k) => c.delete(k)));
  } catch { /* no room */ }
}
