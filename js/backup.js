/* پشتیبان‌گیری — خروجی Excel از فایل‌ها و مشتری‌ها (تنظیمات ← پشتیبان‌گیری)
   • کتابخانه‌ی Excel فقط با لمس دکمه بارگذاری می‌شود (وزنی به اپ اضافه نمی‌کند)؛ اگر نیامد (آفلاین) دو فایل CSV ساخته می‌شود.
   • داخل APK (Capacitor) دانلود با لینک کار نمی‌کند و بی‌صدا هیچ فایلی نمی‌سازد؛ برای همین بعد از ساخت، یک برگه با دکمه‌ی
     «ذخیره یا ارسال فایل» (منوی اشتراک‌گذاری گوشی) باز می‌شود. دکمه‌ی لمسیِ تازه لازم است چون اشتراک‌گذاری به لمس کاربر نیاز دارد. */
const Backup = (() => {
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  let xlsxPromise = null;
  function loadXlsx() {
    if (typeof window !== 'undefined' && window.XLSX) return Promise.resolve(window.XLSX);
    if (xlsxPromise) return xlsxPromise;
    xlsxPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/xlsx.full.min.js';
      s.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error('xlsx')));
      s.onerror = () => reject(new Error('xlsx-load'));
      document.head.appendChild(s);
    }).catch((e) => { xlsxPromise = null; throw e; });
    return xlsxPromise;
  }
  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const isNative = () => !!(typeof window !== 'undefined' && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  /* راه موقت برای APKِ بدون افزونه‌ی ذخیره‌ی فایل: همه‌ی داده‌ها به‌صورت متن کپی می‌شود (برای چسباندن در یادداشت یا «پیام‌های ذخیره‌شده»ی تلگرام) */
  async function copyAll(sheets) {
    const text = sheets.map((sh) => '# ' + sh.name + '\n' + sh.rows.map((r) => r.join('\t')).join('\n')).join('\n\n');
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* روش بعدی */ }
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand('copy'); ta.remove(); return !!ok;
    } catch (e) { return false; }
  }
  const kb = (f) => Utils.faDigits(Math.max(1, Math.round(f.size / 1024))) + ' کیلوبایت';
  /* APK (Capacitor) با افزونه‌های Filesystem و Share: فایل را در حافظه‌ی موقت می‌نویسد و منوی اشتراک‌گذاری گوشی را باز می‌کند.
     اگر این افزونه‌ها در APK نباشند false برمی‌گرداند و روش وب (navigator.share) امتحان می‌شود. */
  const toBase64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  async function nativeShare(files) {
    const P = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins;
    if (!P || !P.Filesystem || !P.Share) return false;
    const uris = [];
    for (const f of files) {
      await P.Filesystem.writeFile({ path: f.name, data: await toBase64(f), directory: 'CACHE' });
      const u = await P.Filesystem.getUri({ path: f.name, directory: 'CACHE' });
      uris.push(u.uri);
    }
    await P.Share.share({ title: 'پشتیبان دفتر فروش', files: uris, dialogTitle: 'ذخیره یا ارسال فایل' });
    return true;
  }
  const canShareFiles = (files) => typeof navigator !== 'undefined' && navigator.share && navigator.canShare && navigator.canShare({ files });

  /* بعد از ساخت فایل: برگه‌ی «ذخیره یا ارسال» (لمس تازه = اجازه‌ی منوی اشتراک‌گذاری) */
  function offer(ctx, files, isCsv, sheets) {
    const toast = (m, t) => ctx && ctx.showToast && ctx.showToast(m, t);
    if (!ctx || !ctx.showSheet) { files.forEach(download); return; }
    ctx.showSheet({
      title: 'پشتیبان آماده است',
      html: `<div class="bk-help">${isCsv ? 'اینترنت برای ساخت Excel نبود؛ دو فایل CSV ساخته شد (Excel هم باز می‌کند).' : 'فایل Excel با دو برگه‌ی «فایل‌ها» و «مشتری‌ها» ساخته شد.'}</div>
        <div class="bk-files">${files.map((f) => `<div class="bk-file"><span>📄 ${f.name}</span><em>${kb(f)}</em></div>`).join('')}</div>
        <button type="button" class="btn btn-primary" id="bk-share" style="width:100%;margin-top:10px">📤 ذخیره یا ارسال فایل</button>
        <div class="bk-help" style="margin-top:6px">در منوی باز‌شده «ذخیره در فایل‌ها / Drive» یا ارسال به تلگرام و واتساپ خودت را بزن تا فایل جایی بماند.</div>
        <button type="button" class="btn btn-ghost" id="bk-copy" style="width:100%;margin-top:6px">📋 کپی همه‌ی داده‌ها (متن)</button>
        ${isNative() ? '' : '<button type="button" class="btn btn-ghost" id="bk-dl" style="width:100%;margin-top:6px">⬇️ دانلود (فقط در مرورگر)</button>'}`,
      onMount(body, close) {
        const q = (s) => body.querySelector(s);
        q('#bk-share').onclick = async () => {
          try {
            if (await nativeShare(files)) { toast('منوی ذخیره/ارسال باز شد ✓', 'success'); close(); return; }
            if (!canShareFiles(files)) { toast('این نسخه‌ی اپ ذخیره‌ی فایل را پشتیبانی نمی‌کند (نسخه‌ی جدید اپ لازم است). فعلاً «کپی همه‌ی داده‌ها» را بزن؛ داده‌ها در حساب تو سالم است.', 'error'); return; }
            await navigator.share({ files, title: 'پشتیبان دفتر فروش' });
            toast('فایل ارسال یا ذخیره شد ✓', 'success'); close();
          } catch (err) {
            if (err && (err.name === 'AbortError' || /cancel/i.test(String(err.message || '')))) return;   // کاربر منو را بست
            toast('ارسال نشد؛ دوباره امتحان کن یا «دانلود» را بزن.', 'error');
          }
        };
        q('#bk-copy').onclick = async () => { const done = await copyAll(sheets); toast(done ? 'کپی شد ✓ حالا در یادداشت یا «پیام‌های ذخیره‌شده»ی تلگرام بچسبان.' : 'کپی نشد.', done ? 'success' : 'error'); }
        if (q('#bk-dl')) q('#bk-dl').onclick = () => { files.forEach(download); toast('دانلود شروع شد؛ اگر فایلی نیامد، «ذخیره یا ارسال فایل» را بزن.', 'info'); };
      }
    });
  }

  async function exportAll(ctx) {
    const toast = (m, t) => ctx && ctx.showToast && ctx.showToast(m, t);
    if (!Backend.isActive()) { toast('برای پشتیبان‌گیری باید وارد حساب شوی.', 'error'); return false; }
    toast('در حال آماده‌سازی…', 'info');
    let listings, clients;
    try { [listings, clients] = await Promise.all([Backend.getListings(), Backend.getClients()]); }
    catch (err) { toast('خطا: ' + Backend.faErr(err), 'error'); return false; }
    if (!listings.length && !clients.length) { toast('هنوز فایل یا مشتری‌ای ثبت نکرده‌ای.', 'error'); return false; }
    const sheets = BackupCore.buildSheets(listings, clients), name = BackupCore.filename(new Date());
    let files, isCsv = false;
    try {
      const X = await loadXlsx();
      const wb = X.utils.book_new();
      sheets.forEach((sh) => {
        const ws = X.utils.aoa_to_sheet(sh.rows);
        ws['!views'] = [{ rightToLeft: true }];
        ws['!cols'] = sh.widths.map((w) => ({ wch: w }));
        X.utils.book_append_sheet(wb, ws, sh.name);
      });
      const data = X.write(wb, { bookType: 'xlsx', type: 'array' });
      files = [new File([data], name + '.xlsx', { type: XLSX_MIME })];
    } catch (err) {
      /* بدون کتابخانه (آفلاین): دو فایل CSV که Excel هم باز می‌کند */
      isCsv = true;
      files = sheets.map((sh, i) => new File([BackupCore.toCsv(sh.rows)], name + (i ? '-clients' : '-listings') + '.csv', { type: 'text/csv;charset=utf-8' }));
    }
    offer(ctx, files, isCsv, sheets);
    return true;
  }
  return { exportAll, loadXlsx };
})();
if (typeof globalThis !== 'undefined') globalThis.Backup = Backup;
if (typeof module !== 'undefined' && module.exports) module.exports = Backup;
