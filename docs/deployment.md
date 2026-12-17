# إعداد Vercel

## متغيرات البيئة

| المتغير | الاستخدام |
|---|---|
| APP_USERNAME | اسم مستخدم الدخول |
| APP_PASSWORD | كلمة مرور الدخول |
| APP_SESSION_SECRET | سر توقيع الجلسات، 32 حرفاً عشوائياً على الأقل |
| GEMINI_GENERAL_KEYS | مفاتيح Gemini للصياغة والتفنيد والشات |
| GEMINI_GENERAL_KEY_1... | مفاتيح عامة مرقمة إضافية |
| GEMINI_VISION_KEYS | مفاتيح Gemini للصور وOCR فقط |
| GEMINI_VISION_KEY_1... | مفاتيح Vision مرقمة إضافية |
| GEMINI_GENERAL_MODELS | ترتيب نماذج المسار العام (اختياري) |
| GEMINI_VISION_MODELS | ترتيب نماذج الصور (اختياري) |
| DATABASE_URL | رابط PostgreSQL من Neon أو مزود متوافق |
| BLOB_READ_WRITE_TOKEN | رمز Vercel Blob |
| VAPID_PUBLIC_KEY | مفتاح Web Push العام |
| VAPID_PRIVATE_KEY | مفتاح Web Push الخاص |
| VAPID_SUBJECT | mailto أو رابط تواصل صالح |
| APP_BASE_URL | عنوان التطبيق المنشور |

لا تضع أي قيمة سرية في متغير يبدأ بـ NEXT_PUBLIC_.

## الخدمات المطلوبة

1. أنشئ PostgreSQL من Vercel Marketplace أو Neon، ثم نفذ database/schema.sql مرة واحدة.
2. أنشئ Vercel Blob واختر Private، ثم اربط BLOB_READ_WRITE_TOKEN.
3. أضف متغيرات الدخول ومفاتيح General وVision بصورة منفصلة.
4. أنشئ مفاتيح VAPID، وضع القيم في Production وPreview وDevelopment حسب الحاجة.
5. فعّل Fluid Compute للمشروع حتى يعمل Workflow SDK على Vercel World.
6. اربط المستودع بمشروع Vercel باستخدام Next.js framework preset.

## توليد الأسرار

سر الجلسة:
openssl rand -base64 48

مفاتيح VAPID:
npx web-push generate-vapid-keys

لا ترسل القيم السرية في المحادثات ولا تحفظها في GitHub.

## ملاحظات Gemini المجاني

الكود يستخدم Gemini API مباشرة ولا يضمن أهلية كل مشروع لحصة مجانية. توفر الحصة والنماذج يخضعان لحساب Google AI Studio وحدوده الحالية؛ بعض المشاريع قد لا تكون مؤهلة للحصة المجانية. راجع لوحة حدود الاستخدام في مشروعك قبل الاختبار.
