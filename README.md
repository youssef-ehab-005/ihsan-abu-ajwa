# Ihsan Abu Ajwa Academy

منصة كورسات اللغة الفرنسية. الواجهة متصلة بمشروع Firebase الحالي `mohamed-atya`؛ تم الإبقاء على معرف المشروع حتى لا تتعطل قاعدة البيانات وتسجيل الدخول.

## الخدمات
- Firebase Authentication (Email/Password)
- Cloud Firestore للكورسات والدروس والطلبات والصلاحيات
- Firebase Storage لإيصالات التحويل
- Cloud Functions لاعتماد الدفع ومنح صلاحية الكورس
- YouTube Unlisted لتضمين الفيديو بعد منح الصلاحية

## الإعداد
1. من Firebase Console فعّل Authentication > Email/Password.
2. أنشئ Firestore Database بنمط Native وفعّل Storage.
3. ثبّت Firebase CLI: `npm i -g firebase-tools`
4. نفّذ `firebase login` ثم `firebase use --add` واختر مشروع Firebase الحالي `mohamed-atya`.
5. انشر القواعد والدوال: `firebase deploy --only firestore:rules,storage,functions`.
   نشر Cloud Functions يتطلب خطة Blaze وقد يتطلب تفعيل الفوترة.
6. أنشئ حساب المدير من واجهة الموقع أولًا، ثم خذ UID من Authentication.
7. في Firestore أنشئ collection باسم `admins` ووثيقة ID تساوي UID المدير، وأضف `role: "admin"`.
8. افتح `admin.html` وسجّل الدخول. أضف الكورسات والدروس وأرقام InstaPay وVodafone Cash.

## سير الدفع
- الطالب ينشئ حسابًا، يختار كورسًا، ويرفع إيصال التحويل.
- يظهر الطلب في لوحة الإدارة.
- بعد التأكد يدويًا من وصول المبلغ، يضغط المدير «اعتماد».
- Cloud Function تنشئ entitlement للطالب، وعندها فقط يستطيع الموقع قراءة رابط YouTube من `lessonsPrivate`.

## تنبيه YouTube
اجعل الفيديو Unlisted وليس Public. غير المدرج لا يظهر عادةً في البحث، لكن من يمتلك الرابط يمكنه مشاركته ومشاهدته خارج المنصة؛ هذا ليس DRM ولا يمنع تسجيل الشاشة.

## مهم
لا تضع مفاتيح Service Account أو كلمات مرور في ملفات الموقع. Firebase Web API key إعداد عميل عام، والحماية تعتمد على Authentication وSecurity Rules وCloud Functions. اختبر بحساب مدير وحساب طالب منفصلين قبل الإنتاج.
