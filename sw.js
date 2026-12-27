// ==========================================================================
// sw.js — 學測英文喵喵 iOS/跨平台離線 PWA 快取與自動更新引擎
// 未來更新資料庫（data/vocab-level1-6.js 或 data/exam-vocab.js）後，
// 只要遞增下方 CACHE_VERSION（例如 v1.0.0 → v1.1.0）並重新上傳，
// 學生連網打開一次就會在背景自動下載新版並顯示「題庫已更新」提示條！
// ==========================================================================
const CACHE_VERSION = 'hs-english-vocab-v1.0.0';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png',
  './mascot.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './styles/theme.css',
  './core/db-loader.js',
  './core/lemmatizer.js',
  './core/export-image.js',
  './tabs/tab0-daily-home.js',
  './tabs/tab1-vocab-search.js',
  './tabs/tab3-exam-quiz.js',
  './data/vocab-level1-6.js',
  './data/exam-vocab.js'
];

// 1. 安裝階段：強制從伺服器抓最新完整離線資源包（包含 2 份核心資料庫）
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async cache => {
      await Promise.all(
        PRECACHE_URLS.map(async url => {
          const req = new Request(url, { cache: 'reload' });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(url, res);
          }
        })
      );
      // 首次安裝（尚無舊版控制頁面時）立即接管，讓離線模式立刻就緒；
      // 若已有舊版運作中，則留在 waiting 狀態，交由頁面顯示「題庫已更新」提示條讓學生點選更新。
      const existingClients = await self.clients.matchAll({ type: 'window' });
      if (!self.registration.active || existingClients.length === 0) {
        await self.skipWaiting();
      }
    })
  );
});

// 2. 接收頁面「立即更新」訊息
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// 3. 啟用階段：清除所有舊版本快取並接管頁面
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_VERSION)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// 4. 離線攔截：Cache-First 確保無網路環境 0 延遲秒開
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 外部網址（如劍橋字典、Oxford 字典）直接走網路，不攔截
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;

      return fetch(req)
        .then(networkRes => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const copy = networkRes.clone();
            caches.open(CACHE_VERSION).then(cache => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() => {
          // 離線瀏覽頁面時一律回退至離線首頁 index.html
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
