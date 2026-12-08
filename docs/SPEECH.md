# محرّك التلاوة

## الاعتماد

- `@tilawa/core@2.1.0` — الحزمة الرسمية الوحيدة.
- `onnxruntime-web@1.30.0` — إصدار مثبّت تمامًا يطابق بيان التشغيل المستضاف (`https://tilawa.dev/v2/`).
- لا يوجد أي محرّك أو خدمة تعرّف صوتي أخرى.

## العقد الداخلي

`src/infrastructure/speech/types.ts` يعرّف `SpeechEnginePort`، فلا تعتمد الواجهة على SDK مباشرة:

```ts
interface SpeechEnginePort {
  load(options: {
    tier: 'auto' | 'full' | 'lite';
    onProgress?;
    signal?;
  }): Promise<EngineCapabilities>;
  startFree(policy): SpeechSessionPort;
  startMemorization(passage, policy): SpeechSessionPort;
  prepareMicrophone(): PreparedMicrophoneHandle;
  listen(session, prepared, { vad, onLevel, onError }): Promise<MicrophonePort>;
  getCapabilities(): EngineCapabilities | null;
  getModelInfo(): EngineInfoRecord | null;
  isLoaded(): boolean;
  dispose(): Promise<void>;
}
```

`TilawaWebAdapter` هو التنفيذ الوحيد. استبداله بمحرّك آخر مستقبلًا لا يمسّ الصفحات.

## تحميل ONNX Runtime (WASM)

```ts
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url';

createTilawa({
  tier,
  providers: ['wasm'],
  wasmPaths: { wasm: ortWasmUrl }, // WasmFilePaths: مسار صريح للملف فقط
  threads: 1,
  onProgress,
  signal,
});
```

**لماذا لا يوجد `public/ort`؟**

- SDK يستورد `onnxruntime-web/all` → `dist/ort.all.bundle.min.mjs` (بناء JSEP). هذا الملف يحوي مصنع Emscripten مضمّنًا، ولا يحتاج تحميل `ort-wasm-simd-threaded.jsep.mjs` من الشبكة.
- الطريقة القديمة (`wasmPaths: '/ort/'`) كانت تجعل ORT يطلب `/ort/ort-wasm-simd-threaded.jsep.mjs`؛ وVite يرفض في وضع التطوير تحويل ملفات `public/` كوحدات JS:
  `Failed to load url /ort/… (should not be imported from source code)`.
- الحل: استيراد ملف `.wasm` نفسه من `node_modules` عبر `?url`. Vite يصدره أصلًا كأصل محتوى مُجزّأ (`/assets/ort-wasm-simd-threaded.jsep-<hash>.wasm`)، وORT يستخدم المصنع المضمّن مع مسار الملف الصريح. لا استيراد من `public/`، ولا نسخ يدوي، والإصدار مقفول مع الحزمة.
- النتيجة في التطوير والإنتاج: **صفر** طلبات إلى `/ort/`، وطلب واحد للأصل المُجزّأ.

## النماذج والتخزين

- **النماذج:** `full` = ٦٧٬٨٠٥٬٢٨٩ بايت، `lite` = ٢٤٬٦٨٤٬١٠١ بايت. `auto` يختار وفق إمكانات الجهاز داخل SDK.
- **المرجع:** `ref-v3.json` = ٨٬٥١٧٬٢١٨ بايت.
- **التحقق:** SDK يتحقق من SHA-256 والطول قبل الاستخدام، ويرفع `ModelIntegrityError` / `ModelBudgetError` عند الفشل.
- **التخزين:** نماذج SDK في Cache API `tilawa-models`؛ Workbox يخزّن `tilawa.dev/v2/**` في `tilawa-engine-assets` وملف WASM في `tilawa-ort-wasm` (CacheFirst). مسح كاش المحرّك من الإعدادات يحذف الثلاثة.
- **التقدّم:** يُمرَّر إلى `engine-store` (المرحلة، المحمَّل، الإجمالي، الكسر، من الكاش).
- **الإلغاء:** `AbortSignal` مدعوم؛ `dispose()` يحرّر الجلسة والذاكرة.
- التحميل المتزامن محمي عبر `loadPromise` واحدة.

## الأحداث

| حدث SDK        | التحويل                                                           |
| -------------- | ----------------------------------------------------------------- |
| `capabilities` | إصدار النموذج/المرجع/الواجهة الخلفية                              |
| `position`     | `state` (acquiring/locked/ambiguous/lost)، `observed`، `expected` |
| `checker`      | خطأ مع الحالة والصنف والموضع والثقة                               |

قاعدة صارمة: **`suspected` يُفلتر ولا يُعرض خطأً.** تظهر فقط `confirmed` و`resolved` و`uncertain`، والإحصاءات تحتسب المؤكد/المحلول فقط.

## دورة الحياة في الواجهة

`useSpeechCapture`:

1. `prepareMicrophone()` **متزامن داخل معالج النقر** (شرط iOS Safari).
2. `startFree` أو `startMemorization` بعد تحميل المحوّل.
3. `subscribe` قبل `listen`، ثم `client.listen(session, prepared, { vad, onLevel, onError })`.
4. تراكم المواضع والأخطاء والكلمات، مع `elapsedMs` من عدّاد الجلسة.
5. `stop()` يوقف الميكروفون وينهي الجلسة ويعيد ملخّصًا.
6. التنظيف عند إلغاء التركيب يوقف الميكروفون ويحرّر الجلسة.

لا يبدأ الميكروفون تلقائيًا أبدًا؛ كل جلسة تبدأ بنقرة.

## التقييم

```
coverage = min(wordsRecited, passageWords) / passageWords × 100
accuracy = (passageWords − confirmedMistakes) / passageWords × 100
passed   = recognized && coverage ≥ 80 && accuracy ≥ threshold
```

- `recognized` = تعرّف المحرّك على آية واحدة وكلمة واحدة على الأقل.
- كل خطأ مؤكد (كلمة خاطئة/محذوفة/زائدة/مقطع متجاوز) = كلمة مفقودة واحدة.
- الدقة والتغطية معروضتان صراحةً، ولا تُضخَّم النتيجة عند ضعف التغطية.
- عند النجاح: تُعلَّم آيات المقطع محفوظة، وتُنشأ/تُحدَّث بطاقة مراجعة، ويُحدَّث هدف الحفظ إن وُجد.

## إعدادات المستخدم

| الإعداد                | الافتراضي   | الأثر                                  |
| ---------------------- | ----------- | -------------------------------------- |
| `modelTier`            | `auto`      | يُطبَّق عند التحميل التالي                |
| `vad`                  | `false`     | تجاهل الصمت/الضجيج                     |
| `confirmPolicy`        | `next-word` | تأكيد الخطأ بعد الكلمة التالية أو مهلة |
| `minConfidence`        | `0.6`       | أدنى ثقة لقبول الخطأ                   |
| `countSelfCorrections` | `false`     | معالجة التصحيح السريع كتصحيح           |
| `passThreshold`        | `90`        | حد النجاح في الاختبار                  |

## البيئة

قبل عرض الميكروفون:

- سياق آمن (`isSecureContext`) — HTTPS أو localhost.
- WebAssembly (SIMD إن توفّر؛ ORT يختار أفضل بناء).
- `navigator.mediaDevices.getUserMedia`.
- `AudioContext` أو `webkitAudioContext`.

إن اختلّ شرط، تُعرض الأسباب بالعربية وتظل القراءة والمراجعة والاختبار اليدوي متاحة. لا محاكاة.

## تشخيصات التطوير

`src/infrastructure/speech/debug.ts` — يُستدعى فقط عند `import.meta.env.DEV` (يُحذف من حزمة الإنتاج)، ولا يسجّل صوتًا أو نصوصًا أو عينات:

| النطاق        | ما يُسجَّل                                                       |
| ------------- | ------------------------------------------------------------- |
| `engine`      | المسار الفعلي لملف WASM، المزوّد، الخيوط، نجاح/فشل التهيئة     |
| `model`       | تغيّر المرحلة، الحجم الكلي، من الكاش، الأكواد                  |
| `mic`         | تجهيز الميكروفون، بدء/إيقاف الاستماع، معدّل العينات، أول إشارة |
| `capture`     | بدء الجلسة، فحص البيئة، الحالة النشطة                         |
| `recognition` | تغيّر حالة التتبّع، عدد الأحداث، الثقة، أولويات الأخطاء         |
| `audio`       | أخطاء دفع الصوت من المحرّك (بدون محتوى)                        |

تُطبع الأخطاء كـ `name/message/stage/reason` فقط عبر `summarizeError`، مع قصّ أي كائن غير معروف.

## حالات الواجهة

`/live` و`/test` يميّزان صراحةً:

1. المحرّك غير مُجهّز (`idle`).
2. جارٍ التنزيل مع المرحلة والنسبة والميجابايت (`loading` + `progress`).
3. تهيئة ORT وتجربة الاستدلال (`warmup`).
4. جاهز (`ready`).
5. خطأ تحميل مع رمز (`engineStatus === 'error'` + `errorCode`): وحدة، تنزيل، سلامة، مساحة، مرجع، تهيئة.
6. الميكروفون مرفوض/غير متاح/سياق غير آمن.
7. يستمع ولا صوت (`hasSignal === false`).
8. يستمع ولم يتعرّف على كلمات (`wordsRecited === 0 && hasSignal`).
9. تعرّف ويعرض الكلمات والآية المتوقعة.
10. خطأ معالجة صوت أثناء الاستماع (`recognitionError`) دون إسقاط الجلسة.

## الأخطاء

`SpeechError` بأكواد ورسائل عربية: `module-load-failed`, `model-load-failed`, `model-download-failed`, `model-integrity-failed`, `model-budget-exceeded`, `reference-load-failed`, `engine-init-failed`, `not-loaded`, `microphone-denied`, `microphone-unavailable`, `insecure-context`, `listen-failed`, `recognition-failed`, `unsupported`, `aborted`.

## التحقق الصوتي الحقيقي

اختبار يدوي آلي بـ Chromium 159 (Playwright) مع جهاز صوت وهمي يقرأ **تسجيلًا حقيقيًا** لسورة الفاتحة (مشاري العفاسي، ٥١٫٩ ثانية، حُوِّل إلى WAV أحادي ١٦ ك.هز):

```
--use-fake-ui-for-media-stream
--use-fake-device-for-media-stream
--use-file-for-fake-audio-capture=fatiha.wav%noloop
```

النتائج المرصودة (نموذج `lite`):

| السيناريو                | النتيجة                                                          |
| ------------------------ | ---------------------------------------------------------------- |
| تحميل المحرّك (أول مرة)   | نموذج + مرجع من `tilawa.dev`، ثم `warmup`، ثم `ready`            |
| `position` أثناء التلاوة | ١٠ كلمات عند ١٠ث، ٢٣ عند ٢٠ث، ٤٢ عند ٥٠ث؛ الحالة `locked` من ٢٠ث |
| الآية المتوقعة           | تقدّمت الفاتحة ٣ → ٥ → ٧                                          |
| إيقاف التلاوة            | عادت الواجهة إلى `idle` وتحرّرت المسارات                          |
| بدء جلسة ثانية           | نجح، وبدأ العدّ من جديد                                           |
| إعادة تحميل الصفحة       | المحرّك جاهز من الكاش في ٢–٣ ثوانٍ                                 |
| دون اتصال بعد تحميل ناجح | التطبيق يعمل، والمحرّك يتهيّأ، والتعرّف أعاد ٢٣ كلمة والآية ٣       |
| الشبكة                   | صفر طلبات `/ort/`، صفر أخطاء 4xx/5xx، لا تظهر إشعارات أخطاء Vite |

## ما لم يُختبر

- ميكروفون فيزيائي حقيقي وضوضاء غرفة ولهجات/قرّاء مختلفون (الاختبار أعلاه يستخدم جهازًا وهميًا يقرأ تسجيلًا حقيقيًا).
- النموذج `full` (٦٨ م.ب) لم يُختبر في جلسة تعرّف كاملة؛ اختبار الصوت استخدم `lite`. مسار التنزيل والتحقق واحد، لكن زمن التهيئة والذاكرة على الأجهزة الضعيفة غير مقيسين.
- Safari/iOS الحقيقي (Playwright/Chromium فقط).
- أجهزة ضعيفة الذاكرة (اختبار `ModelBudgetError` غير مغطّى فعليًا).

هذه حدود بيئة التطوير، وليست ادعاءات نجاح. الواجهة تعرض حالة المحرّك الحقيقية ولا تعرض نتائج عند غياب الميكروفون.
