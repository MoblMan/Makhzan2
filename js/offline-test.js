'use strict';
// تست حالت «فقط آنلاین»: بدون مهلت آفلاین، بدون ورود با هویت کش‌شده، صفحه و نوار «اینترنت قطع است» — اجرا: node tests/offline-test.js
const fs = require('fs');
const path = require('path');
const rd = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗ FAIL:', n); } };

const be = rd('js/backend.js');
const app = rd('js/app.js');
const html = rd('index.html');
const css = rd('css/style.css');
const sw = rd('sw.js');

console.log('\n[1] backend.js — بدون مهلت و هویت کش‌شده');
ok(!/OFFLINE_GRACE_MS/.test(be), 'مهلت آفلاین حذف شده');
ok(!/cacheUser|readCachedUser/.test(be), 'کش هویت (نوشتن/خواندن) حذف شده');
ok(!/setItem\([^)]*CACHED_USER/.test(be), 'هویت کاربر در گوشی ذخیره نمی‌شود');
ok(/removeItem\(LEGACY_CACHED_USER_KEY\)/.test(be), 'کلید قدیمی هویت کش‌شده پاک می‌شود');
ok(/pingServer: serverReachable/.test(be), 'pingServer در دسترس است');

console.log('\n[2] رفتار Backend.init با شبیه‌ساز');
function load(env) {
  delete require.cache[require.resolve('../js/backend.js')];
  global.window = {
    APP_CONFIG: { backendEnabled: true, crmOnly: true, supabaseUrl: 'https://abc.supabase.co', supabaseAnonKey: 'k' },
    supabase: { createClient: () => env.client }
  };
  const store = Object.assign({}, env.store || {});
  global.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  Object.defineProperty(global, 'navigator', { value: { onLine: env.onLine !== false }, configurable: true, writable: true });
  global.fetch = env.fetch;
  global.AbortController = AbortController;
  return { Backend: require('../js/backend.js'), store };
}
const staleCached = JSON.stringify({ user: { id: 'u1', email: 'a@b.c', role: 'user', plan_status: 'active' }, cachedAt: Date.now() });
const sessionClient = {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.c' } } } }), signOut: async () => {} },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: 'user', plan_status: 'active', plan_name: 'trial' }, error: null }) }) }) })
};
(async () => {
  // سرور در دسترس نیست + هویت کش‌شده‌ی معتبر → ورود ممنوع، آفلاین
  let e = load({ client: sessionClient, store: { 'anbar-cached-user': staleCached }, fetch: async () => { throw new Error('net'); } });
  let r = await e.Backend.init();
  ok(r.active && r.offline === true && !r.user, 'سرور قطع + هویت کش‌شده → ورود نمی‌شود، فقط آفلاین');
  ok(e.Backend.isOffline() === true && e.Backend.getUser() === null, 'isOffline درست و کاربری ثبت نشده');
  ok(!('anbar-cached-user' in e.store), 'هویت کش‌شده‌ی قدیمی پاک شد');

  // navigator.onLine=false
  e = load({ client: sessionClient, onLine: false, fetch: async () => ({}) });
  r = await e.Backend.init();
  ok(r.offline === true && !r.user, 'navigator.onLine=false → آفلاین');

  // سرور در دسترس + نشست معتبر → ورود
  e = load({ client: sessionClient, fetch: async () => ({ ok: true }) });
  r = await e.Backend.init();
  ok(r.active && !r.offline && r.user && r.user.id === 'u1', 'آنلاین + نشست معتبر → ورود');
  ok(e.Backend.isOffline() === false, 'آنلاین: isOffline = false');
  ok(!Object.keys(e.store).some((k) => /cached-user/.test(k)), 'بعد از ورود هیچ هویتی کش نمی‌شود');

  // خواندن پروفایل بدون شبکه → آفلاین (وضعیت اشتراک حدس زده نمی‌شود)
  const failingProfile = Object.assign({}, sessionClient, {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { throw new Error('Failed to fetch'); } }) }) })
  });
  let calls = 0;
  e = load({ client: failingProfile, fetch: async () => { calls++; if (calls > 1) throw new Error('net'); return {}; } });
  r = await e.Backend.init();
  ok(r.offline === true && !r.user, 'قطع شدن حین خواندن پروفایل → آفلاین، نه ورود با اشتراک پیش‌فرض');

  // recheckConnection
  let up = false;
  e = load({ client: sessionClient, fetch: async () => { if (!up) throw new Error('net'); return {}; } });
  await e.Backend.init();
  ok(e.Backend.isOffline() === true, 'قبل از وصل شدن: آفلاین');
  up = true;
  ok((await e.Backend.recheckConnection()) === true && e.Backend.isOffline() === false, 'recheckConnection بعد از وصل شدن آنلاین می‌شود');

  console.log('\n[3] رابط کاربری');
  ok(/id="screen-offline"/.test(html) && /اینترنت قطع است/.test(html), 'صفحه‌ی «اینترنت قطع است» در index.html');
  ok(/id="offline-bar"/.test(html) && /برای ادامه به اینترنت وصل شو/.test(html), 'نوار «اینترنت قطع است؛ برای ادامه به اینترنت وصل شو»');
  ok(/\.offline-screen/.test(css) && /\.offline-bar/.test(css), 'استایل صفحه و نوار');
  ok(/if \(bk\.offline\)[\s\S]{0,80}showOfflineScreen\(\)/.test(app), 'در شروع، آفلاین → صفحه‌ی «اینترنت قطع است»');
  ok(/startConnectionWatch/.test(app) && /location\.reload\(\)/.test(app), 'با وصل شدن، صفحه دوباره بارگذاری می‌شود');
  ok(/addEventListener\('offline'/.test(app) && /Backend\.pingServer/.test(app), 'تشخیص قطع شدن وسط کار (رویداد + چک دوره‌ای)');
  const watch = app.slice(app.indexOf('function startConnectionWatch'), app.indexOf('/* ---------- صفحه انسداد'));
  ok(!/localStorage|indexedDB|DB\.put|setItem/.test(watch), 'نگهبان اتصال هیچ داده‌ای ذخیره نمی‌کند');

  console.log('\n[4] سرویس‌ورکر');
  ok(/anbar-app-v187/.test(sw), 'CACHE_NAME = v187');
  ok(/'\.\/index\.html'/.test(sw) && /'\.\/css\/style\.css'/.test(sw) && /'\.\/js\/app\.js'/.test(sw) && /'\.\/js\/backend\.js'/.test(sw), 'فایل‌های برنامه کش می‌شوند');
  ok(/mode === 'navigate'\) return caches\.match\('\.\/index\.html'\)/.test(sw), 'بدون اینترنت، صفحه از کش باز می‌شود');

  ok(!/pdf\.min|xlsx\.full|jspdf|html2canvas|tesseract\.min/.test(sw) && !/pdf\.min|xlsx\.full|jspdf|html2canvas|tesseract\.min/.test(html), 'کتابخانه‌های PDF/Excel/OCR از کش و index.html برداشته شده');
  ok(/vendor\/supabase\.min\.js/.test(sw) && /vendor\/supabase\.min\.js/.test(html) && /Vazirmatn-Regular/.test(sw), 'supabase و فونت‌ها می‌مانند');
  console.log('\nنتیجه: ' + pass + ' موفق / ' + fail + ' ناموفق');
  process.exit(fail ? 1 : 0);
})();
