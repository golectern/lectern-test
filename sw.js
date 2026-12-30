/* Keeps Lectern working without internet. The name changes whenever any file changes. */
const NAME = 'lectern-class-9bb9c356';
const FILES = [
"./",
"activities.html",
"class.html",
"config.js",
"css/activities.css",
"css/app.css",
"css/class.css",
"css/glass.css",
"css/shell.css",
"engine/Class.js",
"engine/Code.js",
"engine/Extra.js",
"engine/MyMarks.js",
"engine/google-local.js",
"exams.html",
"favicon.ico",
"fonts/Inter-LICENSE.txt",
"fonts/Vazirmatn-LICENSE.txt",
"fonts/inter-latin-ext.woff2",
"fonts/inter-latin.woff2",
"fonts/vazirmatn-arabic.woff2",
"icons/lectern-l-192.png",
"icons/lectern-l-48.png",
"icons/lectern-l-512.png",
"icons/lectern-l-mask-512.png",
"icons/lectern-l.svg",
"index.html",
"js/activities-data.js",
"js/activities.js",
"js/attendance.js",
"js/bridge.js",
"js/checkin.js",
"js/class.js",
"js/glass.js",
"js/install.js",
"js/logic.js",
"js/pictures.js",
"js/push.js",
"js/sample.js",
"js/say.js",
"js/shell.js",
"js/student-class.js",
"js/student-lang.js",
"js/sync.js",
"js/timer.js",
"js/try.js",
"js/ui.js",
"js/words-bank.js",
"js/words-common.js",
"js/words-idioms.js",
"js/words.js",
"live/css/app.css",
"live/index.html",
"live/js/audience.js",
"live/js/config.js",
"live/js/core.js",
"live/js/exports.js",
"live/js/home.js",
"live/js/i18n.js",
"live/js/icons.js",
"live/js/importers.js",
"live/js/ink.js",
"live/js/live.js",
"live/js/net.js",
"live/js/present.js",
"live/js/quiz.js",
"live/js/remote.js",
"live/js/roster.js",
"live/js/store.js",
"live/js/ui.js",
"live/vendor/peerjs.min.js",
"live/vendor/qrcode.js",
"manifest.webmanifest",
"student.html",
"student.webmanifest",
"vendor/xlsx.full.min.js",
"words.html"
];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith('lectern-class-') && k !== NAME) || (k.startsWith('lectern-sound') && k !== VOICES)).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// The last words of a page that is closing: its own requests would be lost with it
self.addEventListener('message', (e) => { const m = e.data; if (m && m.lectern === 'last' && /^https?:/.test(m.url)) e.waitUntil(fetch(m.url, { method: 'POST', body: m.body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit' }).catch(() => {})); });
// Notifications: the text is made by the teacher's script and never contains private words
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch (x) { /* a notification without words */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'Lectern', { body: m.body || 'There is something new.', tag: m.tag || 'lectern', renotify: true, icon: 'icons/lectern-l-192.png', data: m.go || '' }),
    self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => {}) : null,
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => l.forEach((c) => c.postMessage({ lectern: 'new' }))),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const go = String(e.notification.data || ''), teacher = /^(chat|sent|news)=/.test(go), page = teacher ? 'class.html' : 'student.html', c = l.find((x) => x.url.includes('/' + page));
    if (c) { if (go) c.postMessage(teacher ? { lectern: 'open', go } : { lectern: go }); return c.focus(); }
    return self.clients.openWindow(new URL(page + (go ? '#' + go : ''), self.registration.scope).href);
  }));
});
// Count VOICES up whenever sound files change, so phones do not keep the old ones.
const VOICES = 'lectern-sound-4';
// The voices of the words: kept after the first time in a store of their own, and given in parts, as an iPhone asks for them
async function sound(q) {
  const c = await caches.open(VOICES), u = q.url.split('?')[0]; let r = await c.match(u);
  if (!r) { r = await fetch(u, { cache: 'no-cache' }); if (r.status !== 200) return r; await c.put(u, r.clone()); }
  const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.get('range') || ''); if (!m) return r;
  const b = await r.arrayBuffer(), from = +m[1], to = Math.min(m[2] ? +m[2] : Infinity, b.byteLength - 1); if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + b.byteLength } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Length': String(to - from + 1), 'Content-Range': 'bytes ' + from + '-' + to + '/' + b.byteLength } });
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  if (e.request.url.startsWith(self.registration.scope + 'audio/')) { e.respondWith(sound(e.request)); return; }
  e.respondWith(caches.open(NAME).then((c) => c.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok && r.status === 200) c.put(e.request, r.clone()); return r; }))));
});
