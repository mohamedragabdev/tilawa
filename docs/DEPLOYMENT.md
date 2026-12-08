# النشر

## المتطلبات

- بناء ثابت فقط (`dist/`) — لا خادم تطبيق ولا قاعدة بيانات.
- **HTTPS** إلزامي (الميكروفون + Service Worker)، عدا `localhost`.
- إعادة توجيه كل المسارات إلى `/index.html`.

## البناء

```bash
pnpm install --frozen-lockfile
pnpm data:verify
pnpm typecheck
pnpm test
pnpm build
```

`pnpm build` ينفّذ:

1. `tsc -b`.
2. `vite build` — توليد `dist/` و`dist/sw.js` و`dist/workbox-*.js`، وإصدار `assets/ort-wasm-simd-threaded.jsep-<hash>.wasm`.

## نشر ثابت

### Netlify

```toml
[build]
  command = "pnpm build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[[headers]]
  for = "/sw.js"
  [headers.values]
    Cache-Control = "public, max-age=0, must-revalidate"

[[headers]]
  for = "/data/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"
```

### Vercel

```json
{
  "buildCommand": "pnpm build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }],
  "headers": [
    {
      "source": "/sw.js",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }]
    }
  ]
}
```

### Nginx

```nginx
root /var/www/tilawa/dist;
index index.html;

location /sw.js {
  add_header Cache-Control "public, max-age=0, must-revalidate";
}
location /data/ {
  add_header Cache-Control "public, max-age=31536000, immutable";
}
location / {
  try_files $uri $uri/ /index.html;
}
```

> لا تضف `Cache-Control: immutable` إلى `index.html` أو `sw.js`، وإلا تعطّل التحديث التلقائي.

### Docker

البناء يشمل `tsc -b` ثم `vite build`، ويُخدَم الناتج عبر nginx مع إعادة توجيه SPA ورؤوس كاش صحيحة:

```bash
docker build -t tilawa .
docker run --rm -p 8080:80 tilawa
```

- `Dockerfile` — مرحلة بناء `node:22-alpine` ثم `nginx:1.27-alpine`.
- `docker/nginx.conf` — `sw.js` بلا كاش، و`/assets`, `/data` بكاش سنة، وباقي المسارات إلى `index.html`.
- `.dockerignore` يستثني `node_modules` و`dist` وملفات التقارير.
- أنشئ TLS أمام الحاوية؛ الحاوية تستمع على HTTP فقط.

### التكامل المستمر

`.github/workflows/ci.yml`:

- **verify:** `pnpm install --frozen-lockfile` ← `data:verify` ← `typecheck` ← `lint` ← `format:check` ← `test` ← `build`، ويرفع `dist` كأثر.
- **e2e:** يثبّت Chromium (`playwright install --with-deps`) ويشغّل `pnpm e2e`، ويرفع التقرير عند الفشل.

أي تغيير في بيانات المصحف أو المخطط أو إعدادات العمل دون اتصال يجب أن يمرّ بهذين المسارين قبل النشر.

## التحقق بعد النشر

1. افتح الموقع، وتأكد من ظهور الرئيسية وبيانات المصحف.
2. من DevTools → Application: Manifest صالح، Service Worker `activated`، و`Cache Storage` تضم `workbox-precache` و`quran.json`.
3. أعد التحميل، ثم فعّل **Offline** وافتح `/read/surah/1` — يجب أن تظهر الفاتحة.
4. افتح **تلاوة مباشرة**، حمّل النموذج مرة واحدة، واسمح بالميكروفون.
5. جرّب تصدير نسخة احتياطية واستعادتها.

أمر آلي:

```bash
pnpm build
pnpm preview -- --port 4173 &
pnpm verify:pwa
```

النتيجة المتوقعة:

```json
{
  "serviceWorker": { "supported": true, "active": "activated", "controller": true },
  "controlledAfterReload": true,
  "offlineReader": { "ok": true },
  "manifest": { "display": "standalone", "icons": 3 },
  "pageErrors": []
}
```

## التحديثات

- `registerType: 'autoUpdate'` — SW جديد يحل محل القديم تلقائيًا.
- بعد النشر، قد يحتاج المستخدم إعادة تحميل واحدة لالتقاط الحزمة الجديدة.
- لا تغيّر أسماء مسارات `data/quran.json` أو `ort/` دون مراجعة الكاش.

## التراجع

1. أعد نشر البناء السابق (احتفظ بآخر نسختين).
2. إن تغيّر مخطط IndexedDB، لا تُنزل `DB_SCHEMA_VERSION`. التراجع عن إصدار أعلى قد يترك جداول غير مفهومة؛ الأفضل نشر إصلاح للأمام.
3. المستخدمون لا يفقدون البيانات المحلية بالتراجع عن حزمة الواجهة، إلا إذا حذفوا بيانات المتصفح.

## قائمة تحقق الإصدار

- [ ] `pnpm data:verify`
- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test`
- [ ] `pnpm e2e`
- [ ] `pnpm build`
- [ ] `pnpm verify:pwa`
- [ ] مراجعة `docs/` عند تغيير أي عقد أو مخطط
- [ ] اختبار يدوي للميكروفون على جهاز حقيقي (لا يمكن أتمتته هنا)
