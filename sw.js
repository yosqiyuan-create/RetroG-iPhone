/* 一度開けば通信なしでも動くようにする。ゲーム・絵・途中保存はここでは扱わない（IndexedDB）。 */
const SHELL = 'retrog-shell', CORES = 'retrog-cores';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'sound.js', 'fflate.js', 'player.html', 'player.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png',
  ...['fc', 'sfc', 'gb', 'gbc', 'gba', 'md', 'sms', 'gg', 'pce'].flatMap(s => [`data/art-${s}.bin`, `data/crc-${s}.bin`]), 'data/arcade.bin'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(FILES.map(async f => {
      const u = new URL(f, self.registration.scope).href;
      const r = await fetch(u, { cache: 'reload' });
      if (!r.ok) throw new Error(f + ' ' + r.status);
      await c.put(u, r);
    }));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), scope = self.registration.scope;
  if (e.request.method !== 'GET' || !u.href.startsWith(scope)) return;
  if (u.pathname.endsWith('/version.json') || u.pathname.endsWith('/sw.js') || u.searchParams.has('u')) return;
  e.respondWith((async () => {
    const core = u.pathname.includes('/cores/');
    const key = core ? u.href : u.origin + u.pathname;
    const c = await caches.open(core ? CORES : SHELL);
    const hit = await c.match(key);
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok && r.status === 200) e.waitUntil(c.put(key, r.clone()).catch(() => {}));
    return r;
  })());
});
