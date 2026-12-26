const CACHE = 'tami-web-v11';
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './app.css', 'js/app-core.js', 'js/app-event.js', 'js/app-db.js', 'js/app-util.js', 'js/app-render.js', 'js/app-media.js', 'js/app-dj.js', 'js/app-pet.js', 'js/app-tools.js', 'js/app-remote.js', 'js/app-room.js', 'js/app-boot.js', './pet.js', './pet-domain.js'];

self.addEventListener('install', (e) => {
  // addAll e atomico: se UM asset falhasse (404, rede), a instalacao inteira
  // abortava e o service worker ANTIGO continuava vivo servindo o cache velho
  // (foi o que prendeu o app em tela branca por varias versoes). Agora cada
  // asset entra separadamente; o que falhar o fetch busca da rede quando
  // precisar, e a instalacao sempre conclui.
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(ASSETS.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

const isNavigation = (req) => req.mode === 'navigate' || (req.url.match(/\/index\.html$|\/$/) && req.headers.get('accept') || '').includes('text/html');

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Navegação: sempre tenta a rede primeiro (mantém o app atualizado), cai no cache se offline.
  if (isNavigation(e.request)) {
    e.respondWith(
      fetch(e.request).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }
  // Assets estáticos: cache-first, com fallback para a rede e cache do resultado.
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === self.location.origin) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});