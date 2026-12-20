'use strict';
/* ============================================================
   ورود و ثبت‌نام با کد پیامکی — منطق خالص (بدون DOM/شبکه؛ قابل تست در Node)
   ============================================================ */
const PhoneAuthCore = (() => {
  const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
  const latin = (s) => String(s == null ? '' : s).replace(/[۰-۹]/g, (d) => FA.indexOf(d)).replace(/[٠-٩]/g, (d) => AR.indexOf(d));

  /* شماره‌ی موبایل ایران → '+989123456789' (یا null اگر معتبر نبود).
     می‌پذیرد: 09123456789 / 9123456789 / 989123456789 / +989123456789 / 0098… / با فاصله، خط تیره و ارقام فارسی */
  function normalizePhone(input) {
    let d = latin(input).replace(/[^\d+]/g, '');
    if (d.startsWith('+')) d = d.slice(1);
    if (d.startsWith('0098')) d = d.slice(4);
    else if (d.startsWith('98')) d = d.slice(2);
    else if (d.startsWith('0')) d = d.slice(1);
    return /^9\d{9}$/.test(d) ? '+98' + d : null;
  }
  /* نمایش خوانا: '+989123456789' → '0912 345 6789' */
  function displayPhone(e164) {
    const m = /^\+98(9\d{2})(\d{3})(\d{4})$/.exec(String(e164 || ''));
    return m ? '0' + m[1] + ' ' + m[2] + ' ' + m[3] : String(e164 || '');
  }
  /* کد پیامکی: فقط ۶ رقم */
  function normalizeCode(input) {
    const d = latin(input).replace(/\D/g, '');
    return /^\d{6}$/.test(d) ? d : null;
  }

  /* پیام خطای فارسی و روشن برای خطاهای Supabase */
  function mapError(err) {
    const m = String((err && (err.message || err.error_description)) || err || '').toLowerCase();
    const code = String((err && (err.code || err.error_code)) || '').toLowerCase();
    const wait = /(\d+)\s*seconds?/.exec(m);
    if (code === 'over_sms_send_rate_limit' || /rate limit|too many|only request this after|security purposes/.test(m)) return wait ? 'کمی صبر کن؛ ' + wait[1] + ' ثانیه‌ی دیگر دوباره درخواست کد بده.' : 'درخواست‌های زیادی فرستادی. چند دقیقه بعد دوباره امتحان کن.';
    if (code === 'otp_expired' || /expired|invalid/.test(m) && /token|otp|code/.test(m)) return 'کد اشتباه است یا منقضی شده. کد تازه بگیر.';
    if (code === 'otp_disabled' || /signups not allowed|user not found/.test(m)) return 'این شماره هنوز ثبت نشده. از «ساخت حساب» شروع کن.';
    if (/unable to get sms|error sending|hook|sms provider|sms_send_failed/.test(m) || code === 'sms_send_failed' || code === 'hook_payload_invalid_content_type') return 'ارسال پیامک ممکن نشد. کمی بعد دوباره امتحان کن.';
    if (/phone.*(already|registered|exists)|duplicate/.test(m) || code === 'phone_exists') return 'این شماره قبلاً برای حساب دیگری ثبت شده.';
    if (/network|failed to fetch|fetch/.test(m)) return 'اتصال اینترنت را بررسی کن.';
    if (/phone.*(invalid|format)|invalid.*phone/.test(m)) return 'شماره‌ی موبایل معتبر نیست.';
    return 'مشکلی پیش آمد. دوباره امتحان کن.';
  }

  /* شمارش معکوس «ارسال دوباره» */
  const RESEND_SECONDS = 60;
  const resendLeft = (sentAtMs, nowMs) => Math.max(0, RESEND_SECONDS - Math.floor(((nowMs == null ? Date.now() : nowMs) - sentAtMs) / 1000));

  return { normalizePhone, displayPhone, normalizeCode, mapError, resendLeft, RESEND_SECONDS };
})();

if (typeof globalThis !== 'undefined') globalThis.PhoneAuthCore = PhoneAuthCore;
if (typeof module !== 'undefined' && module.exports) module.exports = PhoneAuthCore;
