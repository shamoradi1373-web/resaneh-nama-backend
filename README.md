# رسانه‌نما | بک‌اند مستقل + رابط وب

سرور Node.js مستقل برای اپ رسانه‌نما. رابط فارسی در `public/index.html` و API در همان سرور اجرا می‌شود.

## منابع خبری (۱۵ منبع)
BBC، DW، France 24، Euronews، The Guardian، The Independent، VOA فارسی، NPR، Al Jazeera، Sky News، New York Times، NHK World، Reuters، Associated Press و CNN. چند منبع از RSS جست‌وجوی Google News استفاده می‌کنند.

## امکانات
- دریافت خبر از ۱۵ منبع RSS و انتخاب حداکثر ۲۰ خبر
- ترجمه عنوان و خلاصه با Grok از طریق xAI API
- در نبود `XAI_API_KEY`، نمایش عنوان و خلاصه اصلی بدون ترجمه، به‌جای از کار افتادن خبرخوان
- کش خبرها ۳۰ دقیقه و پادکست یک ساعت
- دریافت حداکثر ۳۰ قسمت پادکست از RSS قابل تنظیم
- endpoint سلامت `/health` و مسیرهای `/api/news` و `/api/podcast`

## اجرا
نیازمند Node.js نسخه ۲۰ یا بالاتر:
```bash
npm install
npm start
```
برای ترجمه فارسی، مقدار `XAI_API_KEY` را در متغیرهای محیطی تنظیم کنید. کلید را هرگز در GitHub یا فایل HTML قرار ندهید. مقدار پیش‌فرض `GROK_MODEL` برابر `grok-3-mini` است و باید در حساب xAI فعال باشد.

## استقرار Render
فایل `render.yaml` برای Render Free در منطقه Frankfurt آماده است. پس از استقرار، کلید `XAI_API_KEY` را فقط از داشبورد Render در Environment Variables اضافه کنید. سرویس رایگان ممکن است پس از بی‌کاری به خواب برود.
