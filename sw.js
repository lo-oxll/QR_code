/* ======================= Service Worker — QR CODE =======================
   يوفّر: (1) تحميل أسرع بعد أول زيارة عبر تخزين الملفات الثابتة بالكاش،
          (2) عمل جزئي بدون إنترنت لواجهة المتجر بعد أول تحميل ناجح.
   لا يخزّن أي بيانات من Supabase (منتجات/طلبات) — هذه تبقى تُجلب دائمًا من الشبكة مباشرة
   حتى لا يرى الزبون بيانات قديمة (أسعار/مخزون/طلبات) بسبب الكاش.

   مهم: كل ما تعدّل style.css أو script.js أو أي ملف ثابت آخر، لازم تزيد رقم النسخة
   بالأسفل (v1 -> v2 -> v3 ...) وإلا الزوار العائدون يستمرون يشوفون النسخة القديمة
   المخزّنة بالكاش حتى لو رفعت التعديل الجديد فعليًا على GitHub.
========================================================================= */

const CACHE_NAME = "qrcode-static-v25";

// الملفات الثابتة فقط (لا تتغير كثيرًا) — يُحدَّث رقم النسخة أعلاه عند أي تعديل بها لإجبار تحديث الكاش
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./storefront.css",
  "./components.js",
  "./publish.js",
  "./script.js",
  "./manifest.json",
  "./logo.png",
  "./icon-192.png",
  "./favicon-32x32.png",
  "./favicon-16x16.png",
  "./apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // لا نتدخل إطلاقًا في طلبات Supabase (بيانات المنتجات/الطلبات/الصور المرفوعة) — تبقى دائمًا Network فقط
  if (url.hostname.includes("supabase.co")) return;

  // store-data.json يُطلب كل مرة بـ ?t=timestamp (انظر loadPublished) — تخزينه يملأ الكاش بنسخ لا تُستخدم أبدًا
  if (url.pathname.endsWith("/store-data.json")) return;

  // نفس الأصل فقط: صفحات HTML شبكة أولًا (تحديثات فورية)، وباقي الملفات stale-while-revalidate (سريعة + تتجدد بالخلفية)
  if (url.origin === self.location.origin) {
    const isPage = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
    if (isPage) {
      event.respondWith(
        fetch(req, { cache: "no-cache" })
          .then((res) => { if (res && res.ok) { const c = res.clone(); caches.open(CACHE_NAME).then((ch) => ch.put(req, c)); } return res; })
          .catch(() => caches.match(req).then((r) => r || caches.match("./index.html")))
      );
      return;
    }
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const net = fetch(req).then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => cached);
          return cached || net;
        })
      )
    );
  }
});
