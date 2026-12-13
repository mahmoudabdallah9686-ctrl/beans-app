var CACHE = 'beans-v1';
var CORE = ['./', './index.html', './app.js', './manifest.webmanifest'];
var ICONS = ['./icon-192.png', './icon-512.png'];

// كل ملف بيتخزن لوحده: لو أيقونة ناقصة أو أي ملف رجع 404، الباقي بيتخزن عادي والوركر بيكمل.
function precache(cache, urls) {
    return Promise.all(urls.map(function (url) {
        return cache.add(url).catch(function () { return null; });
    }));
}

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(CACHE).then(function (cache) {
            return precache(cache, CORE).then(function () {
                return precache(cache, ICONS);
            });
        }).then(function () {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (key) {
                // بيمسح كاشات التطبيق ده بس. أي كاش تاني على نفس الأصل (زي تطبيق الصلاة) بيتساب.
                if (key.indexOf('beans-') === 0 && key !== CACHE) return caches.delete(key);
                return null;
            }));
        }).then(function () {
            return self.clients.claim();
        })
    );
});

self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (request.method !== 'GET') return;
    event.respondWith(
        caches.match(request).then(function (cached) {
            if (cached) return cached;
            return fetch(request).then(function (response) {
                var copy = response.clone();
                caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
                return response;
            }).catch(function () {
                return caches.match('./index.html');
            });
        })
    );
});
