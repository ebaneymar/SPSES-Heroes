'use strict';

const scope = self.registration.scope;
const cachePrefix = 'spses-heroes|' + scope + '|';
const cacheName = cachePrefix + '7.3.2';
const entry = new URL('index.html', scope).href;
const files = [
  'version.json', 'index.html', 'game.css', 'game.js', 'install.js', 'manifest.webmanifest',
  'icons/app-192.png', 'icons/app-512.png',
  'assets/banner.jpg', 'assets/quiz.jpg', 'assets/arena.jpg'
];
const gameUrls = new Set(files.map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const requests = Array.from(gameUrls, url => new Request(url, { cache: 'reload' }));
    await cache.addAll(requests);
  })());
});

self.addEventListener('message',event=>{
  if(event.data==='apply-update')event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    const old = names.filter(name => name.startsWith(cachePrefix) && name !== cacheName);
    await Promise.all(old.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  const key = event.request.mode === 'navigate' && url.href === scope ? entry : url.href;
  if (!gameUrls.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const saved = await cache.match(key);
    return saved || fetch(event.request);
  })());
});
