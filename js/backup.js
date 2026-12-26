/* پشتیبان‌گیری — کپی متنِ فایل‌ها و مشتری‌ها (تنظیمات ← پشتیبان‌گیری)
   • خروجی Excel/CSV حذف شده؛ داده‌ها به‌صورت متن کپی می‌شود تا در یادداشت یا «پیام‌های ذخیره‌شده»ی تلگرام بماند.
   • اگر مرورگر یا اپ اجازه‌ی کپی خودکار ندهد، متن در یک برگه نشان داده می‌شود تا دستی انتخاب و کپی شود. */
const Backup = (() => {
  async function copy(text) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* روش بعدی */ }
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand('copy'); ta.remove(); return !!ok;
    } catch (e) { return false; }
  }
  async function exportAll(ctx) {
    const toast = (m, t) => ctx && ctx.showToast && ctx.showToast(m, t);
    if (!Backend.isActive()) { toast('برای پشتیبان‌گیری باید وارد حساب شوی.', 'error'); return false; }
    toast('در حال آماده‌سازی…', 'info');
    let listings, clients;
    try { [listings, clients] = await Promise.all([Backend.getListings(), Backend.getClients()]); }
    catch (err) { toast('خطا: ' + Backend.faErr(err), 'error'); return false; }
    if (!listings.length && !clients.length) { toast('هنوز فایل یا مشتری‌ای ثبت نکرده‌ای.', 'error'); return false; }
    const text = BackupCore.toText(BackupCore.buildSheets(listings, clients));
    if (await copy(text)) { toast('کپی شد ✓ حالا در یادداشت یا «پیام‌های ذخیره‌شده»ی تلگرام بچسبان.', 'success'); return true; }
    if (!ctx || !ctx.showSheet) { toast('کپی خودکار انجام نشد.', 'error'); return false; }
    ctx.showSheet({
      title: 'متن پشتیبان',
      html: '<div class="bk-help">کپی خودکار انجام نشد. داخل کادر زیر را نگه دار، «انتخاب همه» و بعد «کپی» را بزن.</div><textarea id="bk-text" class="bk-text" readonly rows="10" style="width:100%;margin-top:8px;direction:ltr;font-size:12px"></textarea>',
      onMount(body) { const ta = body.querySelector('#bk-text'); if (ta) { ta.value = text; if (ta.focus) ta.focus(); if (ta.select) ta.select(); } }
    });
    return true;
  }
  /* پشتیبان دفتر فروش: مشتری‌ها، فاکتورها، پرداخت‌ها و قول‌ها */
  async function exportExpo(ctx) {
    const toast = (m, t) => ctx && ctx.showToast && ctx.showToast(m, t);
    if (!Backend.isActive()) { toast('برای پشتیبان‌گیری باید وارد حساب شوی.', 'error'); return false; }
    toast('در حال آماده‌سازی…', 'info');
    let cu, od, pr;
    try { [cu, od, pr] = await Promise.all([Backend.expo.getCustomers(), Backend.expo.getOrders(), Backend.expo.getPromises()]); }
    catch (err) { toast('خطا: ' + Backend.faErr(err), 'error'); return false; }
    if (!cu.length && !od.length) { toast('هنوز مشتری یا فاکتوری ثبت نکرده‌ای.', 'error'); return false; }
    const text = BackupCore.toText(BackupCore.buildExpoSheets(cu, od, pr));
    if (await copy(text)) { toast('کپی شد ✓ حالا در یادداشت یا «پیام‌های ذخیره‌شده»ی تلگرام بچسبان.', 'success'); return true; }
    if (!ctx || !ctx.showSheet) { toast('کپی خودکار انجام نشد.', 'error'); return false; }
    ctx.showSheet({
      title: 'متن پشتیبان',
      html: '<div class="bk-help">کپی خودکار انجام نشد. داخل کادر زیر را نگه دار، «انتخاب همه» و بعد «کپی» را بزن.</div><textarea id="bk-text" class="bk-text" readonly rows="10" style="width:100%;margin-top:8px;direction:ltr;font-size:12px"></textarea>',
      onMount(body) { const ta = body.querySelector('#bk-text'); if (ta) { ta.value = text; if (ta.focus) ta.focus(); if (ta.select) ta.select(); } }
    });
    return true;
  }
  return { exportAll, exportExpo };
})();
if (typeof globalThis !== 'undefined') globalThis.Backup = Backup;
if (typeof module !== 'undefined' && module.exports) module.exports = Backup;
