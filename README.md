# VORO-QR Restaurant Management System 

## 🍽️ نظام إدارة المطاعم المتطور

نظام متكامل لإدارة المطاعم مع ميزات PWA وإشعارات فورية

### ✨ الميزات الرئيسية
- 📱 تطبيق ويب قابل للتثبيت (PWA)
- 🔔 إشعارات فورية في الخلفية
- 👨‍💼 إدارة استدعاءات الكابتن
- 🍽️ إدارة الوجبات والأسعار
- 💰 نظام الكاشير المتقدم
- 📊 تقارير مفصلة
- 🔒 نظام مستخدمين متعدد المستويات

### 🚀 التقنيات المستخدمة
- HTML5, CSS3, JavaScript (Vanilla)
- Service Workers لـ PWA
- Web Push API للإشعارات
- Supabase للقاعدة البيانات
- Tailwind CSS للتصميم

### 🔧 Deployment على Cloudflare Pages

#### الخطوات:
1. رفع الملفات على GitHub
2. ربط Repository بـ Cloudflare Pages
3. إعدادات Build:
   - **Build command**: `echo "Static site - no build needed"`
   - **Build output directory**: `.` (root)
   - **Root directory**: `/`

#### الملفات المهمة:
- `_headers`: إعدادات HTTP headers
- `manifest.json`: PWA manifest
- `sw.js`: Service Worker للإشعارات
- `wrangler.toml`: إعدادات Cloudflare

### 📱 ميزات PWA
- ✅ قابل للتثبيت على الأجهزة المحمولة
- ✅ يعمل offline
- ✅ إشعارات push حتى لو التطبيق مقفول
- ✅ تجربة مستخدم مشابهة للتطبيقات الأصلية

### 🔔 نظام الإشعارات المتقدم
- فحص كل 10-30 ثانية للطلبات الجديدة
- 7 مصادر مختلفة للفحص
- Wake Lock لمنع نوم الجهاز
- إشعارات باللغة العربية مع RTL support

### 📞 التواصل
**شركة العبد للبرمجيات**  
م. عبدالله هاني  
📱 01220200747

---
Made with ❤️ by Al-Abd Software Company