'use strict';
/* ============================================================
   طرح «مهر روی کاغذ» — لوگوی مهری «ثبت سریع» + «برنامه‌ی امروز» در صفحه‌ی خانه (نوار هفته حذف شد)
   وابستگی: ExpoUI (expo.js)، DailyPlanCore (daily-plan-core.js)، Backend (getDailyTasks / updateDailyTask)
   داده‌ی برنامه فقط از سرور خوانده می‌شود؛ چیزی در گوشی ذخیره نمی‌شود.
   ============================================================ */
const MbHome = (() => {
  const LETTER = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'];            // یکشنبه … شنبه (getDay)
  const fa = (n) => (typeof Utils !== 'undefined' ? Utils.faDigits(n) : String(n));
  const esc = (s) => (typeof Utils !== 'undefined' ? Utils.esc(s) : String(s));
  const P = () => (typeof DailyPlanCore !== 'undefined' ? DailyPlanCore : null);
  const st = { tasks: [], seq: 0 };
  const CHECK = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  function promisesOpen() {
    try { return (ExpoUI.st().promises || []).filter((p) => !p.doneAt); } catch (e) { return []; }
  }
  function timeText(t) { return t ? String(t).slice(0, 5).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]) : ''; }

  function paint() {
    const box = document.getElementById('mb-home'); const core = P();
    if (!box || !core) return;
    const today = core.todayISO();
    const pr = promisesOpen();
    const mine = st.tasks.filter((t) => t.date === today).sort((a, b) => (a.time || '99:99') < (b.time || '99:99') ? -1 : 1);
    const done = mine.filter((t) => t.done).length;
    const rows = mine.slice(0, 4).map((t) => `<div class="mb-pr${t.done ? ' done' : ''}">
        <button type="button" class="mb-cb${t.done ? ' on' : ''}" data-mb-task="${esc(t.id)}" aria-label="${t.done ? 'برگرداندن' : 'انجام شد'}">${t.done ? CHECK : ''}</button>
        <span class="mb-pt">${esc(t.title)}</span>${t.time ? `<span class="mb-chip">${timeText(t.time)}</span>` : ''}</div>`).join('');
    const body = mine.length ? rows : '<div class="mb-none">برنامه‌ای برای امروز ثبت نشده.</div>';
    box.innerHTML = `<div class="mb-plan"><div class="mb-plan-h" data-mb-all="1"><b>برنامه امروز</b><span>${mine.length ? fa(done) + ' از ' + fa(mine.length) : ''}</span>${mine.length > 4 ? '<button type="button" data-mb-all="1">همه (' + fa(mine.length) + ')</button>' : ''}</div>${body}</div>`;
    setHeadH(); requestAnimationFrame(setHeadH);
  }

  function setHeadH() {
    const h = document.querySelector('.hm2-head');
    if (h && h.offsetHeight > 0) document.documentElement.style.setProperty('--mb-head-h', h.offsetHeight + 'px');
  }
  window.addEventListener('resize', setHeadH);

  async function load() {
    const my = ++st.seq; const core = P();
    if (!core || typeof Backend === 'undefined' || !Backend.isActive || !Backend.isActive() || (Backend.isOffline && Backend.isOffline())) return;
    try {
      const list = await Backend.getDailyTasks(core.todayISO());
      if (my === st.seq) { st.tasks = list || []; paint(); }
    } catch (e) { /* بدون برنامه: فقط هفته و پیام خالی نشان داده می‌شود */ }
  }
  function render() { paint(); load(); }

  async function toggle(id) {
    const t = st.tasks.find((x) => String(x.id) === String(id)); if (!t) return;
    t.done = !t.done; paint();
    try { await Backend.updateDailyTask(t.id, { done: t.done }); }
    catch (e) { t.done = !t.done; paint(); }
  }
  function openPlan() { const b = document.querySelector('[data-action="quick-note"]'); if (b) b.click(); }

  function initStamp() {
    if (document.getElementById('mb-stamp')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'mb-stamp'; b.setAttribute('aria-label', 'ثبت سریع');
    b.innerHTML = (typeof ExpoUI !== 'undefined' && ExpoUI.sofa ? ExpoUI.sofa('three', 34) : '') + '<span>ثبت سریع</span>';
    b.addEventListener('click', () => { if (typeof ExpoUI !== 'undefined') ExpoUI.quickEntry('text'); });
    document.body.appendChild(b);
  }
  function init() {
    initStamp();
    const box = document.getElementById('mb-home');
    if (box) box.addEventListener('click', (e) => {
      const c = e.target.closest('[data-mb-task]'); if (c) { toggle(c.dataset.mbTask); return; }
      if (e.target.closest('[data-mb-all]')) openPlan();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { render };
})();

/* ---------- رنگ یکدست دکمه‌ها در پنجره‌ها و برگه‌ها: قرمز = حذف / انصراف ، سبز = تأیید ---------- */
/* BTN-KIND-START */
function btnKind(label) {
  const s = String(label || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[^\u0600-\u06FF ]/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/^(انصراف|لغو|بعداً|بعدا|خیر|نه|بازگشت)$/.test(s) || /^(نه|خیر)،/.test(s)) return 'cancel';
  if (/حذف|پاک|خروج/.test(s)) return 'danger';
  if (/^(تأیید|تایید|ذخیره|افزودن|اضافه|ثبت|باشه|بله|قبول|ادامه|ارسال|اعمال|ایجاد|تمام|انجام شد)/.test(s)) return 'ok';
  return '';
}
/* BTN-KIND-END */
const MbBtn = (() => {
  const SEL = '.dialog button.btn, .sheet button.btn, .dialog-btns button.btn';
  function paint(root) {
    const list = [];
    if (root.matches && root.matches(SEL)) list.push(root);
    if (root.querySelectorAll) root.querySelectorAll(SEL).forEach((b) => list.push(b));
    list.forEach((b) => {
      b.classList.remove('mb-danger', 'mb-cancel', 'mb-ok');
      const k = btnKind(b.textContent);
      if (k) b.classList.add('mb-' + k);
    });
  }
  function init() {
    paint(document.body);
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) paint(n); })))
      .observe(document.body, { childList: true, subtree: true });
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init(); }
  return { paint };
})();
if (typeof globalThis !== 'undefined') { globalThis.MbHome = MbHome; globalThis.MbBtn = MbBtn; }
