"use strict";

const scope = self.registration.scope;
const cachePrefix = "poker-study-lab:" + scope + ":";
const cacheName = cachePrefix + "14";
const files = ["./", "app.css", "trainer.js", "holdem.js", "poker-math.js", "coach.js", "simulator.js", "app.webmanifest",
  "icon-192.png", "icon-512.png"];
const assets = new Set(files.map((file) => new URL(file, scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map((url) => new Request(url, { cache: "reload" })));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || !assets.has(event.request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(event.request) ?? fetch(event.request);
  })());
});
