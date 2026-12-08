# معمارية تلاوة

## 1. نظرة عامة

تلاوة تطبيق ويب ثابت (static SPA) يعمل محليًا بالكامل:

```
┌──────────────────────────────────────────────────────────────┐
│                        React UI (features)                    │
│  Dashboard · Reader · Live · Test · Hifz · Plans · Revision   │
│  Analytics · Settings · Backup · About                        │
└───────────────┬──────────────────────────────┬───────────────┘
                │ hooks / stores                │ useQuran()
┌───────────────▼────────────────┐   ┌──────────▼───────────────┐
│      Application services      │   │   Domain (pure logic)    │
│  reading · recitation · plans  │   │  QuranIndex · scheduler  │
│  hifz · revision · backup      │   │  generator · mistakes    │
└───────────────┬────────────────┘   │  analytics · hifz        │
                │ repositories        └──────────────────────────┘
┌───────────────▼────────────────┐   ┌──────────────────────────┐
│   Infrastructure (adapters)    │   │      public/data         │
│  Dexie/IndexedDB · Tilawa SDK  │   │  quran.json (1.75 MB)    │
└────────────────────────────────┘   └──────────────────────────┘
```

### قاعدة الاعتماد

- `domain/` لا يعرف React ولا Dexie ولا المتصفح. دوال نقية قابلة للاختبار.
- `application/` ينسّق حالات الاستخدام ويستدعي المستودعات. لا JSX.
- `features/` واجهة فقط + ربط الحالة. لا استعلامات IndexedDB مباشرة إلا عبر المستودعات.
- `infrastructure/` يغلّف المكتبات الخارجية: Dexie و`@tilawa/core`.
- الصفحات تُحمَّل كسولًا عبر `React.lazy` لتقسيم الحزمة.

## 2. التمهيد

`src/main.tsx → boot()`:

1. `useSettingsStore.hydrate()` — يقرأ الإعدادات من IndexedDB ويطبّق المظهر/تقليل الحركة قبل أول رسم.
2. `loadQuran()` — يجلب `public/data/quran.json`، يتحقق من الشكل والأعداد (١١٤/٦٢٣٦)، ويبني `QuranIndex`.
3. `useEngineStore.hydrateLastModel()` — يستعيد معلومات النموذج السابقة للعرض فقط؛ لا يحمّل النموذج تلقائيًا.
4. يُركَّب `<App quran={...}>`، ثم يُسجَّل Service Worker في الإنتاج.

عند فشل التمهيد تُعرض شاشة خطأ عربية مع إعادة المحاولة، بدل شاشة بيضاء.

## 3. التوجيه

| المسار                                                                                           | الصفحة            |
| ------------------------------------------------------------------------------------------------ | ----------------- |
| `/`                                                                                              | الرئيسية          |
| `/read`                                                                                          | تصفّح المصحف       |
| `/read/surah/:surah`, `/read/page/:page`, `/read/juz/:juz`, `/read/hizb/:hizb`, `/read/rub/:rub` | القارئ            |
| `/read/mushaf/:page`                                                                             | صفحة مصحف ١٥ سطرًا |
| `/listen`                                                                                        | الاستماع          |
| `/live`                                                                                          | تلاوة مباشرة      |
| `/test`                                                                                          | اختبار الحفظ      |
| `/hifz`                                                                                          | أهداف الحفظ       |
| `/plans`                                                                                         | الخطط             |
| `/revision`                                                                                      | المراجعة الذكية   |
| `/progress`                                                                                      | الإحصاءات         |
| `/settings`                                                                                      | الإعدادات         |
| `/backup`                                                                                        | النسخ الاحتياطي   |
| `/about`, `*`                                                                                    | حول / 404         |

## 4. نموذج البيانات المحلي

Dexie v3 — ١٤ جدولًا. كل السجلات مُعرَّفة بمخططات Zod في `src/infrastructure/db/records.ts`.

| الجدول               | المفتاح             | الغرض                                |
| -------------------- | ------------------- | ------------------------------------ |
| `settings`           | `key`               | سجل إعدادات واحد                     |
| `bookmarks`          | `id`                | علامات الآيات                        |
| `readingProgress`    | `surah`             | آخر موضع لكل سورة                    |
| `readingHistory`     | `id`                | سجل المواضع                          |
| `recitationSessions` | `id`                | جلسات تلاوة حقيقية                   |
| `memorizationTests`  | `id`                | نتائج الاختبارات                     |
| `hifzTracks`         | `id`                | أهداف الحفظ                          |
| `memorizedAyahs`     | `id` (`surah:ayah`) | الآيات المحفوظة                      |
| `plans`              | `id`                | الخطط                                |
| `planTasks`          | `id`                | مهام يومية                           |
| `revisionCards`      | `id`                | بطاقات SM-2                          |
| `revisionLogs`       | `id`                | سجل التقييمات                        |
| `dailyActivity`      | `date`              | عدّادات النشاط اليومي                 |
| `audioDownloads`     | `id`                | بيانات التلاوات المنزّلة (بلا بايتات) |

بايتات الصوت نفسها في قاعدة منفصلة `tilawa-audio` (مخزن `blobs`) حتى لا تتضخم قاعدة البيانات
الرئيسية ولا تدخل في النسخ الاحتياطي. سجل `audioDownloads` يحمل بيانات المصدر والجودة والحجم
والبصمة وتوقيتات الآيات، بينما البايتات لا تُنسخ في JSON.

### الترقية v1 → v2

أُضيف `dailyActivity` مع Backfill من الجلسات والقراءات والمراجعات والاختبارات داخل معاملة ترقية، فلا تُفقد سجلات قديمة.

### الترقية v2 → v3

أُضيف جدول `audioDownloads` فقط؛ لا تُمس الجداول السابقة. الترقية متسلسلة ومغطّاة باختبارات
تحفظ الصفوف وتتحقق من إضافة الجدول الجديد.

### لماذا ISO strings؟

تواريخ الآيات/الجلسات مخزّنة كنصوص ISO (قابلة للفرز والمقارنة)، بينما مفاتيح الأيام اليومية `YYYY-MM-DD` محلية. `parseDateKey` يستخدم منتصف النهار لتجنّب أخطاء DST.

## 5. تدفّق التلاوة والاختبار

```
tap → prepareMicrophone() متزامن (iOS)
    → adapter.startFree/startMemorization
    → adapter.listen(session, prepared, {vad,onLevel,onError})
    → أحداث SDK: capabilities | position | checker
    → useSpeechCapture يترجمها إلى حالة React
    → عند الإنهاء: finishFreeRecitation/finishMemorizationTest
    → Dexie + dailyActivity (+ memorizedAyahs + revisionCard عند النجاح)
```

- `suspected` يُفلتر في المحوّل ولا يظهر خطأً.
- لا تُحفظ الجلسة إذا لم تُتعرَّف أي كلمة.
- يُشترط للنجاح: `recognized && coverage ≥ 80 && accuracy ≥ threshold`، مع فشل تلقائي إذا
  كانت الدقة أقل من نصف الحد (`threshold / 2`).
- الدقة = (كلمات المقطع − الأخطاء المؤكدة) ÷ كلمات المقطع. «غير المؤكد» و«غير المدعوم» لا
  يُحتسبان خطأً مؤكدًا.
- تلوين الكلمات يعتمد على أحداث المحرّك فقط: أخضر للكلمة المؤكدة، أحمر للخطأ، أصفر لعدم
  اليقين، وبلا لون للمعلّق. لا ادعاء بتشكيل أو تجويد غير مدعومين في المحرّك.

## 6. الجدولة والتقدّم

- **الخطط:** `generatePlan` توزّع نطاق الآيات على أيام الدراسة مع مراجعات بإزاحات (١، ٣، ٧ أيام). المولّد نقي ويُختبر على التغطية الكاملة دون تكرار أو فجوات.
- **المراجعة:** `scheduleReview` تشبه SM-2 بأربع درجات، حدود سهولة ١٫٣–٢٫٨، و`again` بعد ١٠ دقائق.
- **الحفظ:** التقدّم محسوب من `memorizedAyahs` الفعلية، وليس من عدّاد منفصل قد ينحرف.

## 7. الحالة في الواجهة

- **Zustand:** الإعدادات (وتطبيق `.dark`/`.reduce-motion` على `<html>`)، حالة المحرّك (idle/loading/ready/error + التقدّم + النموذج)، التنبيهات.
- **Dexie live queries:** كل القوائم والإحصاءات تتفاعل تلقائيًا مع الكتابة. الصفحات تعالج `undefined` كحالة تحميل.
- **QuranProvider:** يضع `QuranIndex` في Context بعد التمهيد.

## 8. PWA

- Workbox precache: JS/CSS/HTML/SVG/PNG/خطوط/JSON (بما فيها بيانات المصحف وخط المصحف وتخطيط الصفحات).
- ملف ORT `.wasm` المُصدَّر تحت `/assets/` مستثنى من precache (٢٨ م.ب) ومخزَّن عند الطلب في `tilawa-ort-wasm` (CacheFirst).
- `https://tilawa.dev/v2/**` (نموذج + مرجع) CacheFirst لمدة سنة في `tilawa-engine-assets`؛ بايتات النموذج في `tilawa-models`.
- الصوت المنزّل في `tilawa-audio` (IndexedDB) ويعمل دون اتصال؛ لا يُخزَّن في Cache API ولا في precache.
- التفسير يُخزَّن في `localStorage` مع TTL ٣٠ يومًا، مع كاش ذاكرة مطابق.
- `navigateFallback: /index.html`.
- التحديث تلقائي (`autoUpdate`).

## 9. المحتوى الخارجي

- **الصوت:** `infrastructure/audio/mp3quran-client.ts` عميل قراءة فقط لواجهة MP3Quran v4،
  و`audio-download-service.ts` للتنزيل الصريح (تقدّم/إلغاء/بصمة/حصة). التشغيل المباشر يبثّ
  من خادم المصدر، وتشغيل الآية يستخدم نوافذ `ayah-timings` الموثقة فقط. عند غياب نافذة
  توقيت نرفض التشغيل بدل قصّ تخميني.
- **التفسير:** `infrastructure/tafsir/quranenc-repository.ts` يجلب `arabic_moyassar` ويتحقق من
  تطابق السورة/الآية، ويحفظ الإسناد والإصدار، ويوحّد الطلبات المتزامنة، ويخدم من الكاش.
- **المصحف:** `infrastructure/quran/mushaf-layout.ts` يحمّل تخطيط ١٥ سطرًا المشتق من QDC،
  و`MushafPageView` يرسمه بنص `ref-v3` وخط Amiri Quran. البسملة/الرؤوس/العلامات كلها طبقة
  عرض، ولا تُعدّل بيانات المصحف.
- التفاصيل والتراخيص في `docs/ADR/0006-external-content-licensing.md`.

## 10. النسخ الاحتياطي

مغلّف ثابت:

```json
{
  "app": "tilawa",
  "formatVersion": 1,
  "exportedAt": "ISO",
  "schemaVersion": 3,
  "data": { "<table>": [] }
}
```

- التحقق من المغلّف أولًا، ثم Zod لكل صف.
- `merge`: `bulkPut` (يستبدل نفس المفتاح).
- `replace`: `clear` ثم إدخال.
- الصفوف غير الصالحة تُتخطّى وتُعاد أسبابها، بدل إفشال الاستعادة كلها.
- `formatVersion` الأحدث من التطبيق يُرفض برسالة واضحة.
- `audioDownloads` مستثنى من التصدير صراحةً؛ بايتات الصوت لا تُضمَّن أبدًا، ويُبلَّغ المستخدم بأن
  التلاوات المنزّلة لا تنتقل مع النسخة وأنه يعيد تنزيلها عند الحاجة.

## 11. معالجة الأخطاء

- `SpeechError` بأكواد (`module-load-failed`, `microphone-denied`, `insecure-context`, …) ورسائل عربية.
- فحص بيئة قبل عرض الميكروفون (`secureContext`, WebAssembly, mediaDevices, AudioContext).
- حدود أخطاء على مستوى الصفحات؟ لا توجد حاليًا؛ الأخطاء المتوقّعة تُعالج محليًا، وأخطاء التمهيد تُعرض في شاشة مخصّصة.
- التنبيهات عبر Toaster واحد في الهيكل.

## 12. الأداء

- تقسيم الحزمة: صفحات كسولة، وحزمة SDK منفصلة (~١ م.ب قبل الضغط) تُحمَّل عند الحاجة.
- فهرس المصحف يُبنى مرة واحدة (خرائط حسب السورة/الصفحة/الجزء/الحزب/الربع).
- البحث خطّي على ٦٢٣٦ آية بعد تطبيع عربي مبسّط؛ سريع عمليًا.
- الخطوط محليّة. الصوت يُبثّ/يُنزَّل عند الطلب، والتفسير يُجلب عند فتحه ثم من الكاش؛ لا شيء
  من ذلك في حزمة التطبيق.
- `React.StrictMode` في التطوير يكشف آثارًا جانبية.

## 13. قرارات معمارية

انظر `docs/ADR/`:

- `0001-local-first-pwa.md`
- `0002-tilawa-core-adapter.md`
- `0003-quran-dataset.md`
- `0004-spaced-repetition.md`
- `0005-zod-validated-backups.md`
- `0006-external-content-licensing.md`
