'use strict';
/* ============================================================
   دفتر فروش نمایشگاه — منطق خالص (بدون DOM/شبکه؛ قابل تست در Node)
   مشتری ← چند سفارش ← چند «قول» (هر قول یک تاریخ دارد)
   ============================================================ */
const ExpoCore = (() => {
  const U = (typeof Utils !== 'undefined') ? Utils : require('./utils.js');
  const J = (typeof JDate !== 'undefined') ? JDate : require('./jdate.js');
  const QP = (typeof QuickParse !== 'undefined') ? QuickParse : require('./quickparse-core.js');
  const PA = (typeof PhoneAuthCore !== 'undefined') ? PhoneAuthCore : require('./phone-auth-core.js');
  const bad = (m) => Object.assign(new Error(m), { userFacing: true });
  const fa = (n) => U.faDigits(n);

  /* ---------- نوع قول ---------- */
  const KINDS = {
    delivery: { label: 'تحویل سفارش' },
    change: { label: 'تغییر در سفارش' },
    discount: { label: 'تخفیف' },
    shipping: { label: 'ارسال و نصب' },
    callback: { label: 'تماس و پیگیری' },
    other: { label: 'سایر' }
  };
  const KIND_KEYS = Object.keys(KINDS);
  const kindLabel = (k) => (KINDS[k] || KINDS.other).label;

  /* ---------- تاریخ (ISO میلادی «YYYY-MM-DD»؛ محاسبه به‌صورت UTC) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const parts = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null; };
  const toIso = (dt) => dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  function addDays(iso, n) { const p = parts(iso); return toIso(new Date(Date.UTC(p[0], p[1] - 1, p[2] + n))); }
  function daysBetween(aIso, bIso) { const a = parts(aIso), b = parts(bIso); return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000); }
  /* افزودن ماه شمسی؛ اگر روز در ماه مقصد نبود، به آخر همان ماه می‌رود */
  function addJalaliMonths(iso, n) {
    const p = J.isoToParts(iso); if (!p) return iso;
    const t = p.jy * 12 + (p.jm - 1) + n, jy = Math.floor(t / 12), jm = (t % 12) + 1;
    let jd = p.jd; while (jd > 28 && !J.validParts(jy, jm, jd)) jd--;
    return J.partsToIso(jy, jm, jd);
  }

  /* ---------- وضعیت سررسید ---------- */
  /* state: done | overdue | today | tomorrow | soon (تا ۷ روز) | later */
  function dueState(dueIso, doneAt, todayIso) {
    if (doneAt) return { state: 'done', days: null, label: 'انجام شد', tone: 'ok' };
    const d = daysBetween(todayIso, dueIso);
    if (d < 0) return { state: 'overdue', days: d, label: fa(-d) + ' روز عقب‌افتاده', tone: 'bad' };
    if (d === 0) return { state: 'today', days: 0, label: 'امروز', tone: 'warn' };
    if (d === 1) return { state: 'tomorrow', days: 1, label: 'فردا', tone: 'warn' };
    if (d <= 7) return { state: 'soon', days: d, label: fa(d) + ' روز دیگر', tone: 'info' };
    return { state: 'later', days: d, label: J.label(dueIso), tone: 'muted' };
  }

  /* ---------- «امروز»: گروه‌بندی قول‌های باز ---------- */
  function buildToday(promises, todayIso, windowOf) {
    const open = (promises || []).filter((p) => !p.doneAt);
    const win = (p) => { const w = windowOf ? Number(windowOf(p)) : 7; return Number.isFinite(w) && w >= 0 ? w : 7; };
    const by = (a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : String(a.id) < String(b.id) ? -1 : 1);
    const sorted = open.slice().sort(by);
    const overdue = sorted.filter((p) => p.dueDate < todayIso);
    const today = sorted.filter((p) => p.dueDate === todayIso);
    const week = sorted.filter((p) => p.dueDate > todayIso && daysBetween(todayIso, p.dueDate) <= win(p));
    const later = sorted.filter((p) => p.dueDate > todayIso && daysBetween(todayIso, p.dueDate) > win(p));
    return { overdue, today, week, later, counts: { overdue: overdue.length, today: today.length, week: week.length, open: open.length } };
  }

  /* ---------- اعتبارسنجی ---------- */
  const text = (v, max, label) => {
    const s = String(v == null ? '' : v).trim();
    if (s.length > max) throw bad(label + ' حداکثر ' + fa(max) + ' حرف باشد.');
    return s || null;
  };
  /* شماره‌ی موبایل → '09123456789'؛ خالی مجاز است */
  function normPhone(v, label) {
    const raw = String(v == null ? '' : v).trim();
    if (!raw) return null;
    const e = PA.normalizePhone(raw);
    if (!e) throw bad((label || 'شماره‌ی موبایل') + ' معتبر نیست.');
    return '0' + e.slice(3);
  }
  const money = (v, label) => {
    if (v === '' || v == null) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || Math.round(n) !== n) throw bad(label + ' باید عدد درست و مثبت باشد.');
    if (n > 1e13) throw bad(label + ' بیش از حد بزرگ است.');
    return n;
  };
  function validateCustomer(f) {
    f = f || {};
    const name = text(f.name, 200, 'نام');
    if (!name) throw bad('نام مشتری را وارد کن.');
    return { name, phone: normPhone(f.phone), notes: text(f.notes, 2000, 'یادداشت') };
  }
  function validateOrder(f) {
    f = f || {};
    const title = text(f.title, 300, 'عنوان سفارش');
    if (!title) throw bad('بنویس چه چیزی فروخته‌ای؛ مثلاً «مبل ال کرم».');
    const total = money(f.totalAmount, 'مبلغ کل'), paid = money(f.paidAmount, 'مبلغ پرداخت‌شده');
    if (total != null && paid != null && paid > total) throw bad('مبلغ پرداخت‌شده از مبلغ کل بیشتر است.');
    const orderDate = parts(f.orderDate) ? String(f.orderDate).slice(0, 10) : null;
    return { title, totalAmount: total, paidAmount: paid == null ? 0 : paid, orderDate, notes: text(f.notes, 2000, 'یادداشت') };
  }
  function validatePromise(f) {
    f = f || {};
    const t = text(f.text, 500, 'متن قول');
    if (!t) throw bad('بنویس چه قولی داده‌ای؛ مثلاً «تحویل مبل».');
    const kind = KINDS[f.kind] ? f.kind : 'other';
    if (!parts(f.dueDate)) throw bad('تاریخ قول را مشخص کن.');
    return { text: t, kind, dueDate: String(f.dueDate).slice(0, 10) };
  }

  /* ---------- فهم متن فارسی (نوشته یا صدا یا پیام واتساپ) ---------- */
  const MONTHS = { فروردین: 1, اردیبهشت: 2, خرداد: 3, تیر: 4, مرداد: 5, شهریور: 6, مهر: 7, آبان: 8, آذر: 9, دی: 10, بهمن: 11, اسفند: 12 };
  const MONTH_RE = '(' + Object.keys(MONTHS).join('|') + ')(?!(?!ماه)[آ-ی])';
  const KIND_RULES = [
    ['delivery', /(تحویل|آماده|تکمیل شد|بسته‌بندی)/],
    ['shipping', /(ارسال|حمل|نصب|باربری|بار)/],
    ['discount', /(تخفیف|هدیه|سوغات|بیعانه‌ی|کارت)/],
    ['change', /(تغییر|پارچه|رنگ|اندازه|ابعاد|عوض)/],
    ['callback', /(تماس|زنگ|خبر بده|خبر می‌دم|پیگیری|هماهنگ)/]
  ];

  /* سررسید از متن: مطلق (۱۵ دی، ۱۴۰۵/۱۰/۱۵) یا نسبی (۲۰ روز دیگه، ۳ هفته بعد، یک ماه و نیم، فردا) */
  function dueFromText(raw, todayIso) {
    let t = QP.normalize(raw).replace(/(\d+(?:\.\d+)?)\s*و\s*نیم/g, (m, n) => String(Number(n) + 0.5));
    t = QP.wordsToDigits(t).replace(/(\d+(?:\.\d+)?)\s*(ماه|هفته)\s*و\s*(?:نیم|0\.5)/g, (m, n, u) => (Number(n) + 0.5) + ' ' + u);
    t = t.replace(/\d+(?:\.\d+)?\s*(?:روز|هفته|ماه)\s*(?:پیش(?!\s*پرداخت)|قبل)/g, ' ');   // گذشته سررسید نیست
    const tj = J.isoToParts(todayIso);
    let m = /(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})/.exec(t);
    if (m) { const iso = J.partsToIso(Number(m[1]), Number(m[2]), Number(m[3])); if (iso) return { iso, kind: 'absolute' }; }
    m = new RegExp('(\\d{1,2})\\s*' + MONTH_RE + '(?:\\s*ماه)?(?:\\s*(\\d{4}))?').exec(t);
    if (m) {
      const jd = Number(m[1]), jm = MONTHS[m[2]]; let jy = m[3] ? Number(m[3]) : tj.jy;
      let iso = J.partsToIso(jy, jm, jd);
      if (iso && !m[3] && iso < todayIso) iso = J.partsToIso(jy + 1, jm, jd);
      if (iso) return { iso, kind: 'absolute' };
    }
    if (/(?:آخر|اخر|پایان)\s*(?:این\s*)?ماه/.test(t)) {
      const next = /ماه\s*(دیگه|دیگر|بعد|آینده)/.test(t);
      const p = J.isoToParts(next ? addJalaliMonths(todayIso, 1) : todayIso);
      let jd = 31; while (!J.validParts(p.jy, p.jm, jd)) jd--;
      return { iso: J.partsToIso(p.jy, p.jm, jd), kind: 'absolute' };
    }
    m = /(\d+(?:\.\d+)?)\s*(روز|هفته|ماه)(?:ه)?\s*(?:دیگه|دیگر|بعد|آینده|دیگه‌ست|بعدش)?/.exec(t);
    if (m && Number(m[1]) > 0) {
      const n = Number(m[1]);
      if (m[2] === 'روز') return { iso: addDays(todayIso, Math.round(n)), kind: 'relative' };
      if (m[2] === 'هفته') return { iso: addDays(todayIso, Math.round(n * 7)), kind: 'relative' };
      const whole = Math.floor(n), frac = n - whole;
      let iso = addJalaliMonths(todayIso, whole); if (frac >= 0.5) iso = addDays(iso, 15);
      return { iso, kind: 'relative' };
    }
    if (/هفته(?:\s*ی)?\s*(دیگه|دیگر|بعد|آینده)/.test(t)) return { iso: addDays(todayIso, 7), kind: 'relative' };
    if (/ماه(?:\s*ی)?\s*(دیگه|دیگر|بعد|آینده)/.test(t)) return { iso: addJalaliMonths(todayIso, 1), kind: 'relative' };
    if (/پس\s*فردا/.test(t)) return { iso: addDays(todayIso, 2), kind: 'relative' };
    if (/فردا/.test(t)) return { iso: addDays(todayIso, 1), kind: 'relative' };
    if (/امروز/.test(t)) return { iso: todayIso, kind: 'relative' };
    const w = /(?:^|\s)(?:(یک|دو|سه|چهار|پنج|1|2|3|4|5)[\s\u200c]*)?(شنبه|جمعه)/.exec(t);
    if (w) {
      const day = w[2] === 'جمعه' ? 5 : !w[1] ? 6 : ({ یک: 0, دو: 1, سه: 2, چهار: 3, پنج: 4 }[w[1]] ?? Number(w[1]) - 1);
      const p = parts(todayIso), now = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
      return { iso: addDays(todayIso, (day - now + 7) % 7 || 7), kind: 'relative' };
    }
    return null;
  }

  /* خروجی: { customerName, phone, kind, dueDate, dueKind, text, totalAmount, paidAmount } — هر چه فهمیده شد؛ بقیه null */
  function parsePromiseText(raw, todayIso, opts) {
    const o = opts || {};
    const orig = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    const res = { customerName: null, phone: null, kind: 'other', dueDate: null, dueKind: null, text: orig, title: orig, totalAmount: null, paidAmount: null };
    if (!orig) return res;
    let t = QP.wordsToDigits(QP.normalize(orig)).replace(/(\d+(?:\.\d+)?)\s*و\s*نیم/g, (m, n) => String(Number(n) + 0.5));

    // شماره‌ی موبایل
    t = t.replace(/(?:\+98|0098|0)?9[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}/, (m) => { const e = PA.normalizePhone(m); if (e) res.phone = '0' + e.slice(3); return ' '; });

    // سررسید
    const due = dueFromText(orig, todayIso);
    if (due) { res.dueDate = due.iso; res.dueKind = due.kind; }

    // مبلغ‌ها (کل، پیش‌پرداخت)
    t.replace(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار تومان|تومان|تومن)[هی]?/g, (m, n, u, off, whole) => {
      const val = Math.round(Number(n) * ({ میلیارد: 1e9, میلیون: 1e6, 'هزار تومان': 1e3, تومان: 1, تومن: 1 }[u]));
      const before = whole.slice(Math.max(0, off - 16), off);
      const after = whole.slice(off + m.length);
      // «۴۰ میلیون بیعانه»: کلمه بعد از مبلغ، به شرطی که خودش عدد دیگری به دنبال نداشته باشد
      const trailing = /^\s*(بیعانه|پیش\s*پرداخت|واریز)(?!\s*\d)/.test(after);
      if (trailing || /(پیش|بیعانه|عیدی|واریز|پرداخت)[^\d]*$/.test(before)) { if (res.paidAmount == null) res.paidAmount = val; }
      else if (res.totalAmount == null) res.totalAmount = val;
      return m;
    });

    // نوع قول: اولین قاعده‌ای که جور شد
    for (const [k, re] of KIND_RULES) if (re.test(orig)) { res.kind = k; break; }
    if (res.kind === 'other' && res.dueDate) res.kind = 'callback';

    // نام مشتری: ابتدا از مشتری‌های ثبت‌شده (طولانی‌ترین)، بعد الگوهای «آقای/خانم/برای»
    const known = (o.customers || []).map((c) => String(c.name || '').trim()).filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
    const nt = QP.normalize(orig);
    const hit = known.find((n) => nt.includes(QP.normalize(n)));
    if (hit) res.customerName = hit;
    else {
      // عنوان (آقای/خانم/…) را رد می‌کند و یک کلمه‌ی بعدش را نام می‌گیرد؛ مشتری ثبت‌شده بعداً نام کامل را درست می‌کند
      const STOP = new Set(['سفارش', 'مبل', 'تحویل', 'ارسال', 'نصب', 'تخفیف', 'مشتری', 'روز', 'هفته', 'ماه', 'فردا', 'امروز', 'آقای', 'خانم', 'جناب', 'سرکار']);
      const m = /(?:^|\s)(?:آقای|خانم|جناب|سرکار|برای)\s+(?:(?:آقای|خانم|جناب|سرکار)\s+)?([آ-ی]{2,})/.exec(nt);
      if (m && !STOP.has(m[1])) {
        const rest = nt.slice(m.index + m[0].length);
        const suf = /^[\s\u200c](نیا|زاده|پور|نژاد|فر|راد|منش|مقدم|تبار)(?![آ-ی])/.exec(rest);
        res.customerName = m[1] + (suf ? ' ' + suf[1] : '');
      }
    }
    // متن تمیزتر: بخش‌های مبلغ حذف می‌شود و «برای آقای فلانی» از ابتدای جمله برداشته می‌شود
    const segs = orig.split(/[،,؛;\n]+/).map((x) => x.trim()).filter(Boolean);
    const AMT = /(میلیارد|میلیون|هزار تومان|تومان|تومن|پیش\s*پرداخت|بیعانه)/;
    const lead = /^(?:برای\s+)?(?:آقای|خانم|جناب|سرکار)?\s*/;
    const kept = segs.filter((x) => !AMT.test(QP.normalize(x)));
    if (kept.length) {
      let first = kept[0];
      if (res.customerName) first = first.replace(new RegExp('^(?:برای\\s+)?(?:آقای|خانم|جناب|سرکار)?\\s*' + res.customerName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*'), '');
      else first = first.replace(lead, '');
      kept[0] = first.trim() || kept[0];
      res.text = kept.filter(Boolean).join('، ');
      res.title = kept[0];
    }
    return res;
  }

  /* ---------- پیام واتساپ برای مشتری ---------- */
  function messageText(kind, f) {
    const who = f.customerName ? f.customerName + ' عزیز' : 'مشتری گرامی';
    const what = f.title ? ' (' + f.title + ')' : '';
    const due = f.dueDate ? J.label(f.dueDate) : '';
    switch (kind) {
      case 'delivery': return 'سلام ' + who + '، سفارش شما' + what + ' آماده‌ی تحویل است. هر زمان مناسب است هماهنگ کنیم.';
      case 'shipping': return 'سلام ' + who + '، ارسال و نصب سفارش شما' + what + (due ? ' برای ' + due : '') + ' هماهنگ شده است. لطفاً تأیید بفرمایید.';
      case 'change': return 'سلام ' + who + '، تغییر درخواستی شما' + what + ' ثبت شد' + (due ? ' و تا ' + due + ' اعمال می‌شود' : '') + '.';
      case 'discount': return 'سلام ' + who + '، تخفیفی که قول داده بودیم' + what + ' ثبت شده است' + (due ? ' و تا ' + due + ' اعتبار دارد' : '') + '.';
      default: return 'سلام ' + who + '، برای پیگیری سفارش شما' + what + ' پیام دادم. اگر سؤالی هست در خدمتم.';
    }
  }
  /* لینک واتساپ؛ بدون شماره‌ی معتبر، خود واتساپ مخاطب را می‌پرسد */
  function waLink(phone, msg) {
    const e = PA.normalizePhone(phone);
    return 'https://wa.me/' + (e ? e.slice(1) : '') + '?text=' + encodeURIComponent(msg);
  }

  /* برگه‌ی راننده: عمداً هیچ مبلغی در آن نیست */
  function driverText(f) {
    const line = (label, v) => (String(v || '').trim() ? label + ': ' + String(v).trim() : null);
    return ['🚚 برگه‌ی تحویل', line('زمان', f.when), line('مشتری', f.name), line('تلفن', f.phone),
      line('آدرس', f.address), line('طبقه', f.floor), line('آسانسور', f.elevator), line('بار', f.items), line('مانده برای دریافت', f.balance)].filter(Boolean).join('\n');
  }

  /* ---------- خلاصه‌ی مشتری ---------- */
  function customerStats(customerId, orders, promises, todayIso) {
    const os = (orders || []).filter((o) => String(o.customerId) === String(customerId));
    const ps = (promises || []).filter((p) => String(p.customerId) === String(customerId));
    const open = ps.filter((p) => !p.doneAt).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
    /* فقط سفارش‌های دارای مبلغ کل؛ مانده‌ی هر سفارش جدا حساب می‌شود (پرداختِ سفارشِ بدون مبلغ، مانده‌ی بقیه را کم نکند) */
    let total = 0, paid = 0, balance = 0;
    os.forEach((o) => {
      if (o.totalAmount == null) return;
      const t = Number(o.totalAmount) || 0, p = Number(o.paidAmount) || 0;
      total += t; paid += p; balance += Math.max(0, t - p);
    });
    return {
      orders: os.length, openPromises: open.length, overduePromises: open.filter((p) => p.dueDate < todayIso).length,
      next: open[0] || null, total, paid, balance
    };
  }
  /* مانده‌ی حساب سفارش با واحد فارسی: ۱۲۰ میلیون تومان */
  const faDec = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫');

  /* ============================================================
     فاکتور مبل: شماره، ردیف اقلام، پرداخت (نقد/قسط/چک)، تحویل و یادآوری
     ============================================================ */
  const PAY_KINDS = { cash: 'نقد', installment: 'قسط', cheque: 'چک' };
  const PAY_KEYS = Object.keys(PAY_KINDS);
  const PAY_REMIND_DAYS = 3;            // یادآوری قسط/چک: از ۳ روز قبل
  const DEFAULT_REMIND_DAYS = 6;        // یادآوری تحویل: پیش‌فرض ۶ روز قبل
  const REMIND_CHOICES = [1, 2, 3, 6, 7, 10, 14, 21, 30];
  const ITEM_MAX = 50, PAY_MAX = 120;
  const isoOrNull = (v) => (parts(v) ? String(v).slice(0, 10) : null);
  const intIn = (v, lo, hi, label) => {
    if (v === '' || v == null) return null;
    const n = Number(v);
    if (!Number.isFinite(n) || Math.round(n) !== n || n < lo || n > hi) throw bad(label + ' باید عددی بین ' + fa(lo) + ' و ' + fa(hi) + ' باشد.');
    return n;
  };
  const seatsText = (v) => { const t = String(v == null ? '' : v).trim(); if (!t) return ''; return /^[0-9۰-۹]+$/.test(t) ? U.faDigits(Number(String(t).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))) + 'نفره' : t; };

  /* ردیف‌های اقلام را اعتبارسنجی و مرتب می‌کند؛ ردیف کاملاً خالی حذف می‌شود */
  function validateItems(list) {
    const src = Array.isArray(list) ? list : [];
    const out = [];
    src.forEach((r, i) => {
      r = r || {};
      const it = {
        model: text(r.model, 120, 'نام مدل'), seats: text(r.seats, 20, 'تعداد نفرات'), qty: intIn(r.qty, 1, 999, 'تعداد') || 1,
        wood: text(r.wood, 60, 'رنگ چوب'), fabric: text(r.fabric, 60, 'رنگ پارچه'), fabricType: text(r.fabricType, 60, 'جنس پارچه'),
        cushions: intIn(r.cushions, 0, 99, 'تعداد کوسن'), maker: text(r.maker, 80, 'تولیدی'), note: text(r.note, 300, 'توضیح ردیف'),
        price: money(r.price, 'قیمت ردیف'), deliveryDate: isoOrNull(r.deliveryDate)
      };
      const filled = it.model || it.seats || it.wood || it.fabric || it.fabricType || it.maker || it.note || it.price != null || it.cushions != null;
      if (!filled) return;
      if (!it.model) throw bad('نام مدل ردیف ' + fa(out.length + 1) + ' را بنویس.');
      const cb = (Array.isArray(r.combo) ? r.combo : []).slice(0, 8).map((x) => ({ seats: text(x && x.seats, 20, 'تعداد نفرات'), qty: intIn(x && x.qty, 1, 999, 'تعداد') || 1 })).filter((x) => x.seats);
      const ex = (Array.isArray(r.extras) ? r.extras : []).slice(0, 8).map((x) => ({ name: text(x && x.name, 40, 'مورد خاص'), qty: intIn(x && x.qty, 1, 99, 'تعداد') || 1 })).filter((x) => x.name);
      if (cb.length) { it.combo = cb; it.qty = Math.min(999, cb.reduce((t, x) => t + x.qty, 0)); it.seats = cb.length === 1 ? cb[0].seats : 'ترکیبی'; }
      if (ex.length) it.extras = ex;
      out.push(it);
    });
    if (out.length > ITEM_MAX) throw bad('حداکثر ' + fa(ITEM_MAX) + ' ردیف مجاز است.');
    return out;
  }
  const seatLabel = (s) => (/^تک/.test(String(s || '')) ? 'تک‌نفره' : seatsText(s));
  /* «۲ عدد تک‌نفره و ۲ عدد ۲نفره و ۱ عدد ۳نفره + کنج، ۲ پاف» */
  function comboText(it) {
    const cb = (it.combo || []).map((x) => fa(x.qty) + ' عدد ' + seatLabel(x.seats)).join(' و ');
    const ex = (it.extras || []).map((x) => (x.qty > 1 ? fa(x.qty) + ' ' : '') + x.name).join('، ');
    return cb + (ex ? (cb ? ' + ' : '') + ex : '');
  }
  /* «۲ عدد ۳نفره «رویا» و ۱ عدد تک‌نفره «پارس»» */
  function itemsSummary(items, max) {
    const a = (items || []).map((it) => {
      if (it.combo && it.combo.length) return [comboText(it), it.model ? '«' + it.model + '»' : ''].filter(Boolean).join(' ');
      const seats = /^تک/.test(String(it.seats || '')) ? 'تک‌نفره' : seatsText(it.seats);
      return [fa(it.qty || 1), 'عدد', seats, it.model ? '«' + it.model + '»' : ''].filter(Boolean).join(' ');
    });
    if (!a.length) return '';
    const m = max || 3;
    return a.slice(0, m).join(' و ') + (a.length > m ? ' و ' + fa(a.length - m) + ' ردیف دیگر' : '');
  }
  const itemsTotal = (items) => (items || []).reduce((t, it) => t + (Number(it.price) || 0), 0);
  const itemsHavePrice = (items) => (items || []).some((it) => it.price != null);

  /* پرداخت‌ها: هر ردیف { id, kind, amount, dueDate, paid, ref } */
  function validatePayments(list) {
    const src = Array.isArray(list) ? list : [];
    if (src.length > PAY_MAX) throw bad('حداکثر ' + fa(PAY_MAX) + ' ردیف پرداخت مجاز است.');
    const out = [];
    src.forEach((r, i) => {
      r = r || {};
      const kind = PAY_KINDS[r.kind] ? r.kind : null;
      if (!kind) throw bad('نوع پرداخت ردیف ' + fa(i + 1) + ' را مشخص کن.');
      const amount = money(r.amount, 'مبلغ ' + PAY_KINDS[kind]);
      if (!amount) throw bad('مبلغ ' + PAY_KINDS[kind] + ' ردیف ' + fa(i + 1) + ' را بنویس.');
      const dueDate = isoOrNull(r.dueDate);
      if (kind !== 'cash' && !dueDate) throw bad('تاریخ ' + PAY_KINDS[kind] + ' ردیف ' + fa(i + 1) + ' را مشخص کن.');
      out.push({ id: String(r.id || 'p' + (i + 1) + '-' + Math.abs(Math.round(amount)) % 9973), kind, amount, dueDate, paid: !!r.paid, ref: text(r.ref, 60, 'شماره/توضیح') });
    });
    const seen = {}; out.forEach((p, i) => { if (seen[p.id]) p.id = p.id + '-' + i; seen[p.id] = 1; });
    return out;
  }
  function paymentTotals(payments) {
    const ps = payments || [];
    const sum = (f) => ps.filter(f).reduce((t, p) => t + (Number(p.amount) || 0), 0);
    const count = (k) => ps.filter((p) => p.kind === k).length;
    const unpaid = ps.filter((p) => !p.paid).sort((a, b) => String(a.dueDate || '0000') < String(b.dueDate || '0000') ? -1 : 1);
    return { planned: sum(() => true), paid: sum((p) => p.paid), unpaid: sum((p) => !p.paid), cash: count('cash'), installments: count('installment'), cheques: count('cheque'), next: unpaid.find((p) => p.dueDate) || null };
  }
  /* ساخت قسط/چک ماهانه: n ردیف، هر کدام amount، از تاریخ first */
  function genSchedule(kind, count, amount, firstIso, step) {
    if (!PAY_KINDS[kind] || kind === 'cash') throw bad('نوع باید قسط یا چک باشد.');
    const n = intIn(count, 1, 60, 'تعداد'), amt = money(amount, 'مبلغ هر ' + PAY_KINDS[kind]);
    if (!n) throw bad('تعداد را بنویس.');
    if (!amt) throw bad('مبلغ هر ' + PAY_KINDS[kind] + ' را بنویس.');
    if (!parts(firstIso)) throw bad('تاریخ اولین ' + PAY_KINDS[kind] + ' را مشخص کن.');
    const st = intIn(step == null ? 1 : step, 1, 12, 'فاصله‌ی ماه') || 1;
    const rows = [];
    for (let i = 0; i < n; i++) rows.push({ kind, amount: amt, dueDate: addJalaliMonths(firstIso, i * st), paid: false });
    return rows;
  }
  /* نزدیک‌ترین تاریخ تحویل باز: تاریخ خودِ فاکتور یا تاریخ ردیف‌ها (هرکدام زودتر) */
  function effectiveDelivery(o) {
    if (!o || o.deliveredAt) return null;
    const ds = [o.deliveryDate].concat((o.items || []).map((it) => it.deliveryDate)).filter((d) => parts(d)).map((d) => String(d).slice(0, 10)).sort();
    return ds[0] || null;
  }
  const remindDaysOf = (o) => { const n = Number(o && o.remindDays); return Number.isFinite(n) && n >= 0 ? n : DEFAULT_REMIND_DAYS; };
  /* مبلغ پرداخت‌شده‌ی فاکتور: اگر برنامه‌ی پرداخت دارد از آن، وگرنه همان عدد ثبت‌شده */
  function orderPaid(o) {
    if (o && o.payments && o.payments.length) return paymentTotals(o.payments).paid;
    return Number(o && o.paidAmount) || 0;
  }
  /* یادآوری‌های پرداخت (قسط/چک/نقدِ تاریخ‌دار) که نزدیک یا عقب‌افتاده‌اند */
  function paymentAlerts(orders, todayIso) {
    const out = [];
    (orders || []).forEach((o) => {
      (o.payments || []).forEach((p) => {
        if (p.paid || !p.dueDate) return;
        const d = daysBetween(todayIso, p.dueDate);
        if (d > PAY_REMIND_DAYS) return;
        out.push({ key: o.id + ':' + p.id, orderId: o.id, customerId: o.customerId, payId: p.id, kind: p.kind, amount: p.amount, dueDate: p.dueDate, days: d, invoiceNo: o.invoiceNo || '' });
      });
    });
    return out.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  }
  /* فهرست همه‌ی یادآوری‌ها: تحویل‌های نزدیک + پرداخت‌های نزدیک */
  function allAlerts(orders, todayIso) {
    const out = paymentAlerts(orders, todayIso).map((a) => Object.assign({ type: 'payment' }, a));
    (orders || []).forEach((o) => {
      const d = effectiveDelivery(o); if (!d) return;
      const days = daysBetween(todayIso, d);
      if (days > remindDaysOf(o)) return;
      out.push({ type: 'delivery', key: o.id + ':delivery', orderId: o.id, customerId: o.customerId, dueDate: d, days, invoiceNo: o.invoiceNo || '' });
    });
    return out.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  }
  /* شماره‌ی پیشنهادی بعدی: بزرگ‌ترین عدد + ۱ */
  function nextInvoiceNo(orders) {
    let mx = 0;
    (orders || []).forEach((o) => { const m = /(\d+)\s*$/.exec(String(o.invoiceNo || '')); if (m) mx = Math.max(mx, Number(m[1])); });
    return String(mx + 1);
  }
  const normSearch = (t) => QP.normalize(String(t == null ? '' : t));
  /* جستجو در فروش: مشتری، شماره‌ی فاکتور، مدل، تولیدی، چوب، پارچه، توضیح */
  function searchOrders(q, orders, customers) {
    const k = normSearch(q); if (!k) return orders || [];
    const cs = {}; (customers || []).forEach((c) => { cs[String(c.id)] = c; });
    return (orders || []).filter((o) => {
      const c = cs[String(o.customerId)] || {};
      const hay = [c.name, c.phone, o.invoiceNo, o.title, o.notes].concat((o.items || []).map((it) => [it.model, it.maker, it.wood, it.fabric, it.fabricType, it.note, it.seats].join(' '))).join(' ');
      return normSearch(hay).includes(k) || (/^\d+$/.test(k) && String(o.invoiceNo || '') === k);
    });
  }

  /* نوار «زمان تا تحویل»: از روز ثبت فاکتور تا نزدیک‌ترین تاریخ تحویل پر می‌شود.
     سبز تا روزِ یادآوری، کهربایی از آن روز تا موعد، قرمز بعد از موعد. اگر تاریخ تحویلی نیست null برمی‌گرداند. */
  function timeProgress(o, todayIso) {
    const end = effectiveDelivery(o); if (!end) return null;
    const start0 = String((o && (o.orderDate || o.createdAt)) || '').slice(0, 10);
    const start = parts(start0) ? start0 : todayIso;
    const total = Math.max(1, daysBetween(start, end)), spent = daysBetween(start, todayIso);
    const left = daysBetween(todayIso, end);
    const pct = left <= 0 ? 100 : Math.max(0, Math.min(100, Math.round(spent / total * 100)));
    const tone = left < 0 ? 'late' : (left <= remindDaysOf(o) ? 'warn' : 'ok');
    return { pct, tone, left, start, end };
  }
  /* جستجوی مشتری (نام/شماره) برای مشتری‌هایی که هنوز سفارشی ندارند */
  function searchCustomers(q, customers) {
    const k = normSearch(q); if (!k) return [];
    return (customers || []).filter((c) => normSearch([c.name, c.phone].join(' ')).includes(k));
  }
  /* متن «بار» برای برگه‌ی راننده: هر ردیف یک خط، با چوب/پارچه/کوسن/توضیح */
  function loadText(items) {
    return (items || []).map((it) => {
      const det = [it.wood && 'چوب ' + it.wood, (it.fabric || it.fabricType) && 'پارچه ' + [it.fabric, it.fabricType].filter(Boolean).join(' '), it.cushions != null && 'کوسن ' + fa(it.cushions), it.note].filter(Boolean).join('، ');
      return itemsSummary([it], 1) + (det ? ' — ' + det : '');
    }).join('\n');
  }

  /* فاکتور کامل: اعتبارسنجی همه‌ی فیلدها؛ عنوان خالی از روی اقلام ساخته می‌شود */
  function validateInvoice(f) {
    f = f || {};
    const items = validateItems(f.items);
    const payments = validatePayments(f.payments);
    let title = text(f.title, 300, 'عنوان');
    if (!title && items.length) title = itemsSummary(items, 2).slice(0, 300);
    const total = money(f.totalAmount, 'مبلغ کل');
    const planned = paymentTotals(payments);
    const paidAmount = payments.length ? planned.paid : money(f.paidAmount, 'مبلغ پرداخت‌شده');
    const base = validateOrder({ title, totalAmount: total, paidAmount, orderDate: f.orderDate, notes: f.notes });
    if (total != null && planned.planned > total) throw bad('جمع پرداخت‌های برنامه‌ریزی‌شده از مبلغ کل بیشتر است.');
    const inv = text(f.invoiceNo, 40, 'شماره‌ی فاکتور');
    const rd = intIn(f.remindDays == null || f.remindDays === '' ? DEFAULT_REMIND_DAYS : f.remindDays, 0, 60, 'روز یادآوری');
    return Object.assign(base, { invoiceNo: inv, deliveryDate: isoOrNull(f.deliveryDate), remindDays: rd, items, payments });
  }

  const moneyText = (n) => (n == null || isNaN(n) ? '' : U.moneyShort(n) + ' تومان');

  return {
    KINDS, KIND_KEYS, kindLabel, addDays, daysBetween, addJalaliMonths, dueState, buildToday,
    validateCustomer, validateOrder, validatePromise, normPhone, dueFromText, parsePromiseText,
    messageText, driverText, waLink, customerStats, moneyText,
    PAY_KINDS, PAY_KEYS, PAY_REMIND_DAYS, DEFAULT_REMIND_DAYS, REMIND_CHOICES,
    validateItems, itemsSummary, comboText, seatLabel, itemsTotal, itemsHavePrice, validatePayments, paymentTotals, genSchedule,
    effectiveDelivery, remindDaysOf, orderPaid, paymentAlerts, allAlerts, nextInvoiceNo, searchOrders, validateInvoice, timeProgress, searchCustomers, loadText
  };
})();

if (typeof globalThis !== 'undefined') globalThis.ExpoCore = ExpoCore;
if (typeof module !== 'undefined' && module.exports) module.exports = ExpoCore;
