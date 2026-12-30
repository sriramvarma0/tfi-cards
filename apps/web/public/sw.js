// Minimal pass-through service worker to enable mobile PWA install prompts
// without caching stale game bundles or API/WebSocket responses.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Always let the network handle requests directly.
});
