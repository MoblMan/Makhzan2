'use strict';
/* ============================================================
   دفتر فروش نمایشگاه — رابط: «امروز» (قول‌ها)، مشتری‌ها، صفحه‌ی مشتری، فروش‌ها، فرم‌ها، ثبت سریع (متن/صدا/واتساپ)
   منطق: expo-core.js  ·  داده: Backend.getCustomers / getOrders / getPromises …
   ============================================================ */
const ExpoUI = (() => {
  const E = ExpoCore, U = Utils, J = JDate;
  const esc = (s) => U.esc(s);
  const fa = (n) => U.faDigits(n);
  const faStr = (t) => String(t == null ? '' : t).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);   // رشته‌ی شماره: صفر اول حفظ می‌شود
  /* سه خط روشن: مبلغ کل، پرداخت‌شده، مانده */
  const moneyLines = (o) => {
    if (o.totalAmount == null) return '<span class="ex-ml">مبلغ ثبت نشده</span>';
    const paid = E.orderPaid(o), bal = Math.max(0, o.totalAmount - paid);
    return `<span class="ex-ml">مبلغ کل: ${esc(E.moneyText(o.totalAmount))}</span><span class="ex-ml">پرداخت‌شده: ${esc(E.moneyText(paid))}</span>` + (bal ? `<span class="ex-ml bad">مانده: ${esc(E.moneyText(bal))}</span>` : '<span class="ex-ml ok">تسویه شده ✓</span>');
  };
  const $ = (id) => document.getElementById(id);

  /* ---------- طرح «مهر روی کاغذ»: آیکن مبل و رنگ پارچه ---------- */
  const SOFA_PATHS = {
    three: '<rect x="10" y="4" width="36" height="15" rx="5"/><rect x="3" y="14" width="10" height="16" rx="4"/><rect x="43" y="14" width="10" height="16" rx="4"/><path d="M13 19h30v9H13z"/><path d="M23 7v12M33 7v12"/><path d="M7 30v4M49 30v4"/>',
    L: '<rect x="6" y="4" width="30" height="15" rx="5"/><rect x="2" y="14" width="9" height="16" rx="4"/><path d="M11 19h26v9H11z"/><path d="M37 14h14a3 3 0 013 3v11H37z"/><path d="M16 7v12M26 7v12"/><path d="M6 30v4M50 28v6"/>',
    chair: '<rect x="16" y="4" width="24" height="16" rx="6"/><rect x="9" y="14" width="9" height="16" rx="4"/><rect x="38" y="14" width="9" height="16" rx="4"/><path d="M18 20h20v9H18z"/><path d="M13 30v4M43 30v4"/>'
  };
  const sofaSvg = (kind, w) => { const k = SOFA_PATHS[kind] ? kind : 'three'; const width = w || 34; return `<svg viewBox="0 0 56 36" width="${width}" height="${Math.round(width * 36 / 56)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SOFA_PATHS[k]}</svg>`; };
  const kindOf = (title) => { const t = String(title || ''); if (/(^|\s)ال(\s|\u200c|$)|ال\u200cشکل|ال شکل/.test(t)) return 'L'; if (/تک|راحتی|صندلی/.test(t)) return 'chair'; return 'three'; };
  const FABRICS = ['#4338ca', '#d97706', '#5a6a80', '#0d9488', '#be7b5a', '#d8c28f'];
  const fabricOf = (id) => { const s = String(id == null ? '' : id); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return FABRICS[h % FABRICS.length]; };
  let ctx = null;
  const st = { customers: [], orders: [], promises: [], loaded: false, loading: null, cur: null, q: '', sq: '', salesFilter: 'open', salesMode: 'open', showAllToday: false };

  const today = () => J.todayISO();
  const byId = (arr, id) => arr.find((x) => String(x.id) === String(id));
  const cust = (id) => byId(st.customers, id);
  const ordersOf = (cid) => st.orders.filter((o) => String(o.customerId) === String(cid));
  const promisesOf = (cid) => st.promises.filter((p) => String(p.customerId) === String(cid));
  const orderTitle = (p) => { const o = p.orderId ? byId(st.orders, p.orderId) : null; return o ? o.title : ''; };
  const toast = (m, t) => ctx.showToast(m, t || 'success');
  const fail = (e) => ctx.showToast(e && e.userFacing ? e.message : Backend.faErr(e), 'error');

  const IC = {
    check: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    wa: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1.4-4A8 8 0 1 1 8 18.6z"/></svg>',
    phone: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
    dots: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="12" r=".6"/><circle cx="12" cy="12" r=".6"/><circle cx="19" cy="12" r=".6"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17h12l-1.5-2V11a4.5 4.5 0 00-9 0v4z"/><path d="M10 20a2 2 0 004 0"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    chk: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h6M7 14h4"/></svg>',
    inst: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 14h3M13 14h3"/></svg>',
    cash: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="11" rx="2"/><circle cx="12" cy="12.5" r="2.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'
  };

  /* ---------- داده ---------- */
  function load(force) {
    if (st.loading) return st.loading;
    if (st.loaded && !force) return Promise.resolve();
    st.loading = (async () => {
      try {
        const [c, o, p] = await Promise.all([Backend.expo.getCustomers(), Backend.expo.getOrders(), Backend.expo.getPromises()]);
        st.customers = c; st.orders = o; st.promises = p; st.loaded = true;
      } finally { st.loading = null; }
    })();
    return st.loading;
  }
  function reset() { st.customers = []; st.orders = []; st.promises = []; st.loaded = false; st.cur = null; }
  const repaintAll = () => { badge(); paintToday(); if (isOn('customers')) paintCustomers(); if (isOn('customer')) paintCustomer(); if (isOn('sales')) paintSales(); };
  const isOn = (name) => { const s = $('screen-' + name); return !!(s && s.classList.contains('active')); };

  /* ---------- «امروز» ---------- */
  function promiseRow(p, opts) {
    const c = cust(p.customerId); if (!c) return '';
    const ds = E.dueState(p.dueDate, p.doneAt, today());
    const o = opts || {};
    const open = o.noOpen ? '' : ` data-ex-open="${esc(c.id)}"`;
    return `<div class="ex-row"${open}>
      <span class="ex-bar ${ds.tone}"></span>
      <div class="ex-main">
        ${o.noName ? '' : `<div class="ex-name">${esc(c.name)}</div>`}
        <div class="ex-text">${esc(p.text)}</div>
        <div class="ex-due ${ds.tone}">${esc(ds.label)} · ${esc(E.kindLabel(p.kind))}</div>
      </div>
      <div class="ex-acts">
        ${p.doneAt ? `<button type="button" class="ex-act" data-ex-undone="${esc(p.id)}" aria-label="برگرداندن">↩</button>`
          : `<button type="button" class="ex-act" data-ex-done="${esc(p.id)}" aria-label="انجام شد">${IC.check}</button><button type="button" class="ex-act wa" data-ex-wa="${esc(p.id)}" aria-label="پیام به مشتری">${IC.wa}</button>`}
        <button type="button" class="ex-act" data-ex-pmenu="${esc(p.id)}" aria-label="گزینه‌ها">${IC.dots}</button>
      </div></div>`;
  }

  /* «برنامه‌ی امروز» با همان طرح hm2 صفحه‌ی خانه؛ today.js آن را داخل #hm2-plan می‌گذارد */
  const BAR = { bad: 'red', warn: 'indigo', info: 'sky', muted: 'sky', ok: 'sky' };
  const TONE_COLOR = { bad: 'var(--danger)', warn: 'var(--indigo)', info: 'var(--muted)', muted: 'var(--muted)', ok: 'var(--muted)' };
  function hmPromiseRow(p) {
    const c = cust(p.customerId); if (!c) return '';
    const ds = E.dueState(p.dueDate, p.doneAt, today());
    return `<div class="hm2-row mb-prow" data-bar="${BAR[ds.tone] || 'sky'}" data-ex-open="${esc(c.id)}">
      <button type="button" class="mb-cb" data-ex-done="${esc(p.id)}" aria-label="انجام شد"></button>
      <div class="hm2-main"><div class="hm2-t">${esc(c.name)}</div><div class="hm2-s" style="color:${TONE_COLOR[ds.tone] || 'var(--muted)'}">${esc(ds.label)} · ${esc(p.text)}</div></div>
      <button type="button" class="mb-dots" data-ex-pmenu="${esc(p.id)}" aria-label="گزینه‌ها">${IC.dots}</button></div>`;
  }
  const PAYN = E.PAY_KINDS;
  const payIcon = (k) => (k === 'cheque' ? IC.chk : k === 'installment' ? IC.inst : IC.cash);
  /* یادآوری پرداخت‌ها مثل قول در همین فهرست می‌آید (تیک = پرداخت شد) */
  function alertPromises() {
    return E.paymentAlerts(st.orders, today()).filter((a) => cust(a.customerId)).map((a) => ({
      id: 'a:' + a.key, _alert: a, customerId: a.customerId, orderId: a.orderId, dueDate: a.dueDate, doneAt: null, kind: 'payment',
      text: PAYN[a.kind] + ' ' + E.moneyText(a.amount)
    }));
  }
  const windowOf = (p) => {
    if (p._alert) return E.PAY_REMIND_DAYS;
    const o = p.orderId && p.kind === 'delivery' ? byId(st.orders, p.orderId) : null;
    return o ? E.remindDaysOf(o) : 7;
  };
  function hmAlertRow(p) {
    const c = cust(p.customerId); if (!c) return '';
    const ds = E.dueState(p.dueDate, null, today());
    return `<div class="hm2-row mb-prow mb-arow" data-bar="${BAR[ds.tone] || 'sky'}" data-ex-inv="${esc(p.orderId)}">
      <button type="button" class="mb-cb" data-ex-paid="${esc(p._alert.orderId + ':' + p._alert.payId)}" aria-label="پرداخت شد"></button>
      <div class="hm2-main"><div class="hm2-t">${esc(c.name)}</div><div class="hm2-s" style="color:${TONE_COLOR[ds.tone] || 'var(--muted)'}">${esc(ds.label)} · ${esc(p.text)}</div></div>
      <span class="mb-dots mb-bellic" aria-hidden="true">${payIcon(p._alert.kind)}</span></div>`;
  }
  function todayHtml() {
    if (!st.loaded) return '<div class="hm2-empty"><b>در حال بارگذاری…</b></div>';
    const g = E.buildToday(st.promises.filter((p) => cust(p.customerId)).concat(alertPromises()), today(), windowOf);
    if (!st.customers.length) return '<div class="hm2-empty"><b>هنوز مشتری ثبت نکرده‌ای</b><span>با دکمه‌ی + یا «ثبت سریع» شروع کن</span></div>';
    const rows = g.overdue.concat(g.today);
    const MAX = 5;
    let list = rows.slice();
    if (st.showAllToday) list = list.concat(g.week); else if (list.length < MAX) list = list.concat(g.week.slice(0, MAX - list.length));
    const total = rows.length + g.week.length;
    if (!list.length) return `<div class="hm2-empty"><b>${g.counts.open ? 'تا یک هفته‌ی آینده قولی نداری 🎉' : 'قول بازی نداری 🎉'}</b><span>${g.counts.open ? 'قول‌های بعدی‌ات دورتر است' : 'هر قولی دادی ثبت کن تا فراموش نشود'}</span></div>`;
    const chips = (g.counts.today ? `<span class="hm2-chip ok">${fa(g.counts.today)} امروز</span>` : '') + (g.counts.overdue ? `<span class="hm2-chip bad">${fa(g.counts.overdue)} عقب‌افتاده</span>` : '');
    return `<div class="hm2-list mb-pcard"><div class="mb-ch"><b>${rows.length ? 'قول‌ها و یادآوری‌های امروز' : 'قول‌ها و یادآوری‌های این هفته'}</b>${chips}${total > list.length ? `<button type="button" data-ex-all="1">همه (${fa(total)}) ›</button>` : ''}</div>${list.map((p) => (p._alert ? hmAlertRow(p) : hmPromiseRow(p))).join('')}</div>`;
  }
  function paintToday() { if (typeof Today === 'undefined') return; if (st.loaded && Today.repaint) Today.repaint(); else Today.render(); }

  /* ---------- مشتری‌ها ---------- */
  function custStats(c) { return E.customerStats(c.id, st.orders, st.promises, today()); }
  function paintCustomers() {
    const box = $('cu-list'), empty = $('cu-empty'); if (!box) return;
    const q = QuickParse.normalize(st.q || '');
    let list = st.customers.filter((c) => !q || QuickParse.normalize(c.name).includes(q) || String(c.phone || '').includes(q.replace(/\D/g, '') || '§'));
    const rank = (c) => { const s = custStats(c); return s.overduePromises ? 0 : s.openPromises ? 1 : 2; };
    list = list.slice().sort((a, b) => rank(a) - rank(b) || String(b.createdAt).localeCompare(String(a.createdAt)));
    empty.hidden = list.length > 0;
    if (empty.firstElementChild) empty.querySelector('p').textContent = st.customers.length ? 'مشتری‌ای با این مشخصات پیدا نشد.' : 'هنوز مشتری‌ای ثبت نشده است.';
    box.innerHTML = list.map((c) => {
      const s = custStats(c), nx = s.next ? E.dueState(s.next.dueDate, null, today()) : null;
      const os = ordersOf(c.id).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      const item = os.length ? esc(os[0].title) + (os.length > 1 ? ' · ' + fa(os.length) + ' سفارش' : '') : 'بدون سفارش';
      const due = nx ? (s.overduePromises ? fa(s.overduePromises) + ' قول عقب‌افتاده' : nx.label) : '';
      const left = s.balance ? `<span class="mb-amt">${esc(E.moneyText(s.balance))}</span>` : (s.orders ? '<span class="mb-ok">تسویه</span>' : '');
      return `<button type="button" class="ex-cu" data-ex-open="${esc(c.id)}" style="--fab:${fabricOf(c.id)}">
        <span class="ex-av">${sofaSvg(os.length ? kindOf(os[0].title) : 'three', 34)}</span>
        <span class="ex-cu-m"><b>${esc(c.name)}</b><span class="ex-cu-s">${item}</span>${due ? `<span class="ex-cu-s${nx && nx.tone === 'bad' ? ' bad' : ''}">${esc(due)}</span>` : ''}</span>
        <span class="ex-cu-l">${left}</span>
      </button>`;
    }).join('');
  }

  /* ---------- صفحه‌ی مشتری ---------- */
  function openCustomer(id) { st.cur = id; ctx.showScreen('customer'); }
  function paintCustomer() {
    const box = $('cust-detail'); if (!box) return;
    const c = cust(st.cur);
    if (!c) { box.innerHTML = '<div class="ex-empty"><b>این مشتری پیدا نشد.</b></div>'; return; }
    const s = custStats(c);
    const open = promisesOf(c.id).filter((p) => !p.doneAt).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
    const done = promisesOf(c.id).filter((p) => p.doneAt).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
    const os = ordersOf(c.id).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const tel = c.phone ? `<a class="ex-btn" href="tel:${esc(c.phone)}">${IC.phone}<span>تماس</span></a>` : '';
    const wa = `<a class="ex-btn wa" href="${esc(E.waLink(c.phone, ''))}" target="_blank" rel="noopener">${IC.wa}<span>واتساپ</span></a>`;
    const orderCard = (o) => {
      const ps = promisesOf(c.id).filter((p) => String(p.orderId) === String(o.id));
      const nOpen = ps.filter((p) => !p.doneAt).length, di = deliveryInfo(o);
      return `<button type="button" class="ex-order" data-ex-inv="${esc(o.id)}">
        <span class="ex-order-h"><b>${o.invoiceNo ? 'فاکتور ' + esc(faStr(o.invoiceNo)) + ' · ' : ''}${esc(sumOf(o))}</b>${di ? dChip(di) : `<span class="ex-pill ${nOpen ? 'warn' : 'ok'}">${nOpen ? fa(nOpen) + ' قول باز' : 'بدون قول باز'}</span>`}</span>
        <span class="ex-order-m">${moneyLines(o)}</span>${nextPayLine(o)}
      </button>`;
    };
    box.innerHTML = `
      <div class="ex-card ex-head">
        <div class="ex-head-t"><span class="ex-av big">${esc(c.name.charAt(0))}</span><div class="ex-head-n"><b>${esc(c.name)}</b><span>${c.phone ? esc(faStr(c.phone)) : 'شماره ثبت نشده'}</span></div><button type="button" class="ex-link" data-ex-cedit="1">ویرایش</button></div>
        <div class="ex-btns">${tel}${wa}</div>
        ${c.notes ? `<div class="ex-note">${esc(c.notes)}</div>` : ''}
        ${s.balance ? `<div class="ex-bal">مانده‌ی حساب این مشتری: <b>${esc(E.moneyText(s.balance))}</b></div>` : ''}
      </div>
      <div class="ex-two"><button type="button" class="ex-add" data-ex-new-order="1">+ فاکتور جدید</button><button type="button" class="ex-add alt" data-ex-new-promise="1">+ قول جدید</button></div>
      <div class="ex-card"><div class="ex-sec-h"><b>قول‌های باز</b><span class="ex-sub">${fa(open.length)} مورد</span></div>
        ${open.length ? `<div class="ex-list flat">${open.map((p) => promiseRow(p, { noName: true, noOpen: true })).join('')}</div>` : '<div class="ex-none">قول بازی نداری.</div>'}</div>
      <div class="ex-card"><div class="ex-sec-h"><b>فاکتورها</b><span class="ex-sub">${fa(os.length)} مورد</span></div>
        ${os.length ? os.map(orderCard).join('') : '<div class="ex-none">هنوز سفارشی ثبت نشده.</div>'}</div>
      ${done.length ? `<details class="ex-card ex-done"><summary>قول‌های انجام‌شده (${fa(done.length)})</summary><div class="ex-list flat">${done.map((p) => promiseRow(p, { noName: true, noOpen: true })).join('')}</div></details>` : ''}
      <button type="button" class="ex-del" data-ex-cdel="1">حذف مشتری</button>`;
  }

  /* ============================================================
     فاکتور مبل: لیست فروش، صفحه‌ی فاکتور، فرم، پرداخت‌ها، تحویل و یادآوری
     ============================================================ */
  const isoText = (iso) => { const p = iso && J.isoToParts(iso); return p ? faStr(p.jy + '/' + String(p.jm).padStart(2, '0') + '/' + String(p.jd).padStart(2, '0')) : ''; };
  const orderDay = (o) => String(o.orderDate || o.createdAt || '').slice(0, 10);
  const kindOfOrder = (o) => kindOf(E.itemsSummary(o.items, 1) || o.title);
  const sumOf = (o) => E.itemsSummary(o.items) || o.title;
  function deliveryInfo(o) {
    const d = E.effectiveDelivery(o); if (!d) return null;
    const days = E.daysBetween(today(), d), rd = E.remindDaysOf(o);
    if (days < 0) return { label: fa(-days) + ' روز از تحویل گذشته', hot: true, bell: true, days, date: d };
    if (days === 0) return { label: 'امروز تحویل', hot: true, bell: true, days, date: d };
    if (days <= rd) return { label: fa(days) + ' روز تا تحویل', hot: days <= 3, bell: true, days, date: d };
    return { label: 'تحویل: ' + J.label(d), hot: false, bell: false, days, date: d };
  }
  const dChip = (di) => (di ? `<span class="mb-bell${di.hot ? ' hot' : ''}">${di.bell ? IC.bell : IC.cal}${esc(di.label)}</span>` : '');
  function nextPayLine(o) {
    const t = E.paymentTotals(o.payments).next; if (!t) return '';
    const ds = E.dueState(t.dueDate, null, today());
    return `<span class="mb-due${ds.tone === 'bad' ? ' bad' : ''}">${payIcon(t.kind)}<span>${PAYN[t.kind]} بعدی: <b>${esc(E.moneyText(t.amount))}</b> · ${esc(ds.state === 'overdue' ? ds.label : J.label(t.dueDate))}</span></span>`;
  }
  function orderIsOpen(o) {
    const bal = o.totalAmount != null ? o.totalAmount - E.orderPaid(o) : 0;
    return bal > 0 || (o.payments || []).some((p) => !p.paid) || !!E.effectiveDelivery(o) || st.promises.some((p) => String(p.orderId) === String(o.id) && !p.doneAt);
  }
  /* کوتاه‌کردن «پرداخت‌شده از کل»: واحد مشترک فقط یک‌بار نوشته می‌شود (۱۱۳ از ۷۲۵ میلیون تومان) */
  const shortPair = (ps, ts) => { const pw = String(ps).split(' '), tw = String(ts).split(' '); while (pw.length > 1 && tw.length > 1 && pw[pw.length - 1] === tw[tw.length - 1]) pw.pop(); return pw.join(' ') + ' از ' + ts; };
  function bandOf(o, di, nx) {
    if (di) {
      if (di.days < 0) return { k: 'late', ic: IC.bell, t: fa(-di.days) + ' روز عقب‌افتاده' };
      if (di.days === 0) return { k: 'today', ic: IC.bell, t: 'تحویل امروز' };
      return { k: 'soon', ic: IC.cal, t: J.label(di.date) };
    }
    if (nx) return { k: nx.tone === 'bad' ? 'late' : 'soon', ic: IC.cal, t: nx.label };
    return { k: 'none', ic: IC.cal, t: 'قول تحویل ثبت نشده' };
  }
  function promiseRank(o) {   // کوچک‌تر = فوری‌تر: عقب‌افتاده، امروز، نزدیک؛ بدون قول آخر
    const di = deliveryInfo(o); if (di) return di.days;
    return st.promises.some((p) => String(p.orderId) === String(o.id) && !p.doneAt) ? 100000 : 1e9;
  }
  function paintSales() {
    const box = $('sales-list'), empty = $('sales-empty'); if (!box) return;
    const arch = st.salesMode === 'archive';
    const tt = document.getElementById('topbar-title'); if (tt && arch) tt.textContent = 'آرشیو سفارش‌ها';
    let list = st.orders.filter((o) => cust(o.customerId) && (arch ? !orderIsOpen(o) : orderIsOpen(o)));
    if (st.sq) list = E.searchOrders(st.sq, list, st.customers);
    const byNew = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
    list = arch ? list.sort(byNew) : list.map((o) => [promiseRank(o), o]).sort((a, b) => (a[0] - b[0]) || byNew(a[1], b[1])).map((x) => x[1]);
    /* مشتری‌هایی که با جستجو پیدا شدند ولی سفارشی در این فهرست ندارند: دکمه‌ی «سفارش جدید» */
    const shown = {}; list.forEach((o) => { shown[String(o.customerId)] = 1; });
    const extra = st.sq && !arch ? E.searchCustomers(st.sq, st.customers).filter((c) => !shown[String(c.id)]).slice(0, 5) : [];
    const extraHtml = extra.length ? `<div class="mb-ncs"><div class="mb-ncs-h">مشتری بدون سفارش در جریان</div>${extra.map((c) => `<div class="mb-nc"><span class="mb-nc-n"><b>${esc(c.name)}</b>${c.phone ? `<em>${esc(faStr(c.phone))}</em>` : ''}</span><button type="button" class="mb-nc-b" data-ex-ncust="${esc(c.id)}">＋ سفارش جدید</button><button type="button" class="mb-nc-b alt" data-ex-ocust="${esc(c.id)}">پرونده</button></div>`).join('')}</div>` : '';
    empty.hidden = list.length > 0 || extra.length > 0;
    empty.querySelector('p').textContent = st.sq ? 'سفارشی با این مشخصات پیدا نشد.' : (arch ? 'آرشیو خالی است.' : (st.orders.length ? 'سفارشی در جریان نداری.' : 'هنوز سفارشی ثبت نشده است.'));
    box.innerHTML = list.map((o) => {
      const c = cust(o.customerId), di = deliveryInfo(o);
      const next = !di ? st.promises.filter((p) => String(p.orderId) === String(o.id) && !p.doneAt).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0] : null;
      const nx = next ? E.dueState(next.dueDate, null, today()) : null;
      const bd = arch ? { k: 'done', ic: IC.check || '', t: 'تمام‌شده' } : bandOf(o, di, nx);
      const tot = o.totalAmount, paid = E.orderPaid(o), bal = tot != null ? Math.max(0, tot - paid) : 0;
      const pct = tot ? Math.max(0, Math.min(100, Math.round(paid / tot * 100))) : 0;
      const money = tot == null ? '<span class="mb-nomoney">مبلغ ثبت نشده</span>' : `<span class="mb-pay"><span class="mb-paid">${esc(shortPair(E.moneyText(paid), E.moneyText(tot)))} پرداخت شده</span>${bal ? `<b class="mb-rem">مانده ${esc(E.moneyText(bal))}</b>` : '<b class="mb-ok">تسویه</b>'}</span>`;
      const day = orderDay(o);
      const t = E.paymentTotals(o.payments).next, ds = t ? E.dueState(t.dueDate, null, today()) : null;
      const late = t ? `<span class="mb-due${ds.tone === 'bad' ? ' bad' : ''}">${payIcon(t.kind)}<span>${PAYN[t.kind]} ${ds.tone === 'bad' ? 'عقب‌افتاده' : 'بعدی'}: <b>${esc(E.moneyText(t.amount))}</b> · ${esc(ds.tone === 'bad' ? ds.label : J.label(t.dueDate))}</span></span>` : '';
      const tp = arch ? null : E.timeProgress(o, today());
      const tl = tp ? `<span class="mb-tl t-${tp.tone}" title="زمان تا تحویل"><i style="width:${tp.pct}%"></i></span>` : '';
      return `<button type="button" class="ex-order card mb-sale" data-ex-inv="${esc(o.id)}" style="--fab:${fabricOf(c.id)}">
        <span class="mb-band b-${bd.k}">${bd.ic}<span>${esc(bd.t)}</span></span>${tl}
        <span class="mb-sale-h"><span class="ex-av">${sofaSvg(kindOfOrder(o), 34)}</span><span class="mb-sale-t"><b>${esc(c.name)}</b><span class="ex-order-c">${esc(sumOf(o))}${o.invoiceNo ? ' · فاکتور ' + esc(faStr(o.invoiceNo)) : ''}${day ? ' · ' + esc(J.label(day)) : ''}</span></span></span>
        ${tot == null ? '' : `<span class="mb-pb"><i style="width:${pct}%"></i></span>`}
        ${money}
        ${late}
      </button>`;
    }).join('') + extraHtml;
  }

  function openArchive() { st.salesMode = 'archive'; st.sq = ''; const i = $('sales-search'); if (i) i.value = ''; ctx.showScreen('sales'); paintSales(); }
  function resetSalesMode() { if (st.salesMode !== 'open') { st.salesMode = 'open'; } }
  /* عدد روی «برنامه روزانه»: تحویل‌های امروز و عقب‌افتاده + کارهای روزانه‌ی موعدرسیده */
  async function badge() {
    const el = document.getElementById('bn-plan-badge'); if (!el) return;
    let n = st.orders.filter((o) => { const di = deliveryInfo(o); return di && di.days <= 0 && orderIsOpen(o); }).length;
    try {
      if (typeof DailyPlan !== 'undefined' && DailyPlan.dueCount) {
        if (!st.planAt || Date.now() - st.planAt > 30000) { const d = await DailyPlan.dueCount(); st.planN = (d && typeof d === 'object' ? Number(d.total) : Number(d)) || 0; st.planAt = Date.now(); }
        n += st.planN || 0;
      }
    } catch (e) { /* بی‌اثر */ }
    el.textContent = fa(n); el.hidden = !n;
  }

  /* ---------- پرداخت و تحویل ---------- */
  async function savePaidState(o, mutate, undoMsg) {
    const snap = JSON.stringify({ p: o.payments, paid: o.paidAmount, d: o.deliveredAt, r: o.remindDays });
    try {
      mutate();
      o.paidAmount = E.orderPaid(o);
      const saved = await Backend.expo.putOrder(o); Object.assign(o, saved);
      repaintAll();
      return true;
    } catch (e) {
      const b = JSON.parse(snap); o.payments = b.p; o.paidAmount = b.paid; o.deliveredAt = b.d; o.remindDays = b.r; fail(e); return false;
    }
  }
  async function setPayPaid(oid, pid, val) {
    const o = byId(st.orders, oid); const p = o && (o.payments || []).find((x) => x.id === pid); if (!p) return;
    const want = val == null ? !p.paid : val;
    const okk = await savePaidState(o, () => { p.paid = want; });
    if (okk && want) toastUndo('پرداخت ثبت شد ✓', () => setPayPaid(oid, pid, false).catch(fail));
  }
  async function syncDelivery(o, c, oldDate) {
    const d = E.effectiveDelivery(o);
    const dps = st.promises.filter((p) => String(p.orderId) === String(o.id) && p.kind === 'delivery' && !p.doneAt).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
    if (!d) {   // تاریخ تحویل از فاکتور برداشته شد: فقط قولِ همان تاریخِ قبلی پاک شود، نه قول‌هایی که دستی ساخته‌ای
      if (oldDate) { for (const p of dps.filter((x) => x.dueDate === oldDate)) { await Backend.expo.deletePromise(p.id); st.promises = st.promises.filter((x) => x.id !== p.id); } }
      return;
    }
    if (dps[0]) {
      if (dps[0].dueDate !== d) { const saved = await Backend.expo.putPromise(Object.assign({}, dps[0], { customerId: c.id, orderId: o.id, dueDate: d })); Object.assign(dps[0], saved); }
    } else {
      const pv = E.validatePromise({ text: ('تحویل ' + sumOf(o)).slice(0, 300), kind: 'delivery', dueDate: d });
      const made = await Backend.expo.putPromise(Object.assign({}, pv, { customerId: c.id, orderId: o.id })); st.promises.push(made);
    }
  }
  async function setDelivered(o, on) {
    const okk = await savePaidState(o, () => { o.deliveredAt = on ? new Date().toISOString() : null; });
    if (!okk) return;
    try {
      const mine = st.promises.filter((p) => String(p.orderId) === String(o.id) && p.kind === 'delivery');
      for (const p of mine) { if (on && !p.doneAt) { const sv = await Backend.expo.setPromiseDone(p.id, true); p.doneAt = sv.doneAt; } else if (!on && p.doneAt) { const sv = await Backend.expo.setPromiseDone(p.id, false); p.doneAt = sv.doneAt; } }
      if (!on) { const c = cust(o.customerId); if (c) await syncDelivery(o, c); }
      repaintAll();
    } catch (e) { fail(e); }
  }

  /* ---------- صفحه‌ی فاکتور (برگه‌ی پایین‌کشو) ---------- */
  function itemCard(it) {
    const sp = [['چوب', it.wood], ['پارچه', it.fabric], ['جنس', it.fabricType], ['کوسن', it.cushions != null ? fa(it.cushions) + ' عدد' : ''], ['تولیدی', it.maker]].filter((x) => x[1]).map(([k, v]) => `<span class="mb-sp"><em>${k}</em>${esc(v)}</span>`).join('');
    const seats = /^تک/.test(String(it.seats || '')) ? 'تک‌نفره' : (it.seats ? faStr(it.seats).replace(/^([۰-۹]+)$/, '$1نفره') : '');
    const title = it.combo && it.combo.length ? [esc(E.comboText(it)), it.model ? '«' + esc(it.model) + '»' : ''].filter(Boolean).join(' ') : [fa(it.qty || 1) + ' عدد', seats, it.model ? '«' + esc(it.model) + '»' : ''].filter(Boolean).join(' ');
    return `<div class="mb-itc"><div class="mb-itc-h"><span class="ex-av">${sofaSvg(kindOf(seats + ' ' + (it.model || '')), 30)}</span><b>${title}</b>${it.price != null ? `<span class="mb-itc-p">${esc(E.moneyText(it.price))}</span>` : ''}</div>
      ${sp ? `<div class="mb-sps">${sp}</div>` : ''}${it.deliveryDate ? `<div class="mb-itc-n">${IC.cal} تحویل این ردیف: ${esc(J.label(it.deliveryDate))}</div>` : ''}${it.note ? `<div class="mb-itc-n">${esc(it.note)}</div>` : ''}</div>`;
  }
  function payRow(o, p) {
    const ds = p.dueDate ? E.dueState(p.dueDate, p.paid ? 'x' : null, today()) : null;
    const chip = p.paid ? '<span class="mb-pc ok">پرداخت شد</span>' : (ds ? `<span class="mb-pc${ds.tone === 'bad' ? ' bad' : ''}">${esc(ds.state === 'overdue' || ds.state === 'today' || ds.state === 'tomorrow' || ds.state === 'soon' ? ds.label : J.label(p.dueDate))}</span>` : '');
    return `<div class="mb-pay${p.paid ? ' done' : ''}"><button type="button" class="mb-cb${p.paid ? ' on' : ''}" data-ex-ppay="${esc(p.id)}" aria-label="${p.paid ? 'برگرداندن' : 'پرداخت شد'}">${p.paid ? IC.check : ''}</button>
      <span class="mb-pi">${payIcon(p.kind)}</span><span class="mb-pt2"><b>${PAYN[p.kind]}${p.ref ? ' ' + esc(p.ref) : ''}</b><em>${p.dueDate ? esc(J.label(p.dueDate)) : 'بدون تاریخ'}</em></span><span class="mb-pa">${esc(E.moneyText(p.amount))}${chip}</span></div>`;
  }
  function invHtml(o) {
    const c = cust(o.customerId) || { name: '' }, di = deliveryInfo(o), tot = o.totalAmount, paid = E.orderPaid(o), bal = tot != null ? Math.max(0, tot - paid) : 0, pct = tot ? Math.max(0, Math.min(100, Math.round(paid / tot * 100))) : 0;
    const t = E.paymentTotals(o.payments);
    const rdChips = E.REMIND_CHOICES.map((n) => `<button type="button" class="${n === E.remindDaysOf(o) ? 'on' : ''}" data-ex-remind="${n}">${fa(n)}</button>`).join('');
    const items = (o.items || []).length ? o.items.map(itemCard).join('') : `<div class="mb-itc"><div class="mb-itc-h"><span class="ex-av">${sofaSvg(kindOf(o.title), 30)}</span><b>${esc(o.title)}</b></div></div>`;
    const payBlock = (o.payments || []).length ? o.payments.slice().sort((a, b) => String(a.dueDate || '9999') < String(b.dueDate || '9999') ? -1 : 1).map((p) => payRow(o, p)).join('') : '<div class="ex-none">برنامه‌ی پرداختی ثبت نشده.</div>';
    const counts = [t.cash && 'نقد', t.installments && fa(t.installments) + ' قسط', t.cheques && fa(t.cheques) + ' چک'].filter(Boolean).join('، ');
    return `<div class="mb-inv-h"><div class="mb-inv-n"><button type="button" class="mb-cl" data-ex-iact="cust">${esc(c.name)} ›</button><span>${o.invoiceNo ? 'فاکتور ' + esc(faStr(o.invoiceNo)) : 'بدون شماره'}${orderDay(o) ? ' · ' + esc(J.label(orderDay(o))) : ''}</span></div>${o.deliveredAt ? '<span class="mb-ok">تحویل شد</span>' : dChip(di)}</div>
      ${!o.deliveredAt && E.effectiveDelivery(o) ? `<div class="mb-rd"><span>${IC.bell} یادآوری، چند روز قبل از تحویل</span><div class="mb-rdc">${rdChips}</div></div>` : ''}
      <div class="mb-sec">اقلام (${fa((o.items || []).length || 1)})</div>${items}
      <div class="mb-sec">پرداخت${counts ? ' · ' + counts : ''}</div>
      <div class="mb-box">${tot == null ? '<span class="mb-nomoney">مبلغ کل ثبت نشده</span>' : `<span class="mb-pb"><i style="width:${pct}%"></i></span><span class="mb-tri"><span><em>مبلغ کل</em><b>${esc(E.moneyText(tot))}</b></span><span><em>پرداخت‌شده</em><b class="ok">${esc(E.moneyText(paid))}</b></span><span><em>مانده</em>${bal ? `<b class="mb-rem">${esc(E.moneyText(bal))}</b>` : '<b class="mb-ok">تسویه</b>'}</span></span>`}
        <div class="mb-pays">${payBlock}</div></div>
      ${o.notes ? `<div class="mb-itc-n" style="margin-top:8px">${esc(o.notes)}</div>` : ''}
      <div class="mb-inv-bar"><button type="button" class="btn btn-ghost" data-ex-iact="edit">ویرایش</button><button type="button" class="btn btn-ghost" data-ex-iact="${o.deliveredAt ? 'undeliver' : 'deliver'}">${o.deliveredAt ? 'برگرداندن تحویل' : 'تحویل شد'}</button><button type="button" class="btn btn-ghost" data-ex-iact="menu" aria-label="گزینه‌ها">${IC.dots}</button></div>`;
  }
  function openInvoice(id) {
    const o0 = byId(st.orders, id); if (!o0) return;
    ctx.showSheet({
      title: o0.invoiceNo ? 'فاکتور ' + faStr(o0.invoiceNo) : 'فاکتور',
      html: `<div class="mb-inv">${invHtml(o0)}</div>`,
      onMount(body, close) {
        const cur = () => byId(st.orders, id);
        const redraw = () => { const o = cur(); const b = body.querySelector('.mb-inv'); if (o && b) b.innerHTML = invHtml(o); };
        body.addEventListener('click', async (e) => {
          const o = cur(); if (!o) return;
          const pp = e.target.closest('[data-ex-ppay]');
          if (pp) { await setPayPaid(o.id, pp.dataset.exPpay); redraw(); return; }
          const rd = e.target.closest('[data-ex-remind]');
          if (rd) { const n = Number(rd.dataset.exRemind); if (await savePaidState(o, () => { o.remindDays = n; })) { redraw(); } return; }
          const a = e.target.closest('[data-ex-iact]'); if (!a) return;
          const k = a.dataset.exIact;
          if (k === 'edit') { close(); setTimeout(() => orderForm({ order: o }), 60); }
          else if (k === 'deliver') { await setDelivered(o, true); redraw(); }
          else if (k === 'undeliver') { await setDelivered(o, false); redraw(); }
          else if (k === 'cust') { close(); setTimeout(() => openCustomer(o.customerId), 60); }
          else if (k === 'menu') { close(); setTimeout(() => openOrderMenu(o.id), 60); }
        });
      }
    });
  }

  /* ---------- «یادآوری‌ها»: تحویل‌ها و پرداخت‌های نزدیک یا عقب‌افتاده ---------- */
  function alertsSheet() {
    const list = E.allAlerts(st.orders, today()).filter((a) => cust(a.customerId));
    const row = (a) => {
      const c = cust(a.customerId), ds = E.dueState(a.dueDate, null, today());
      const t = a.type === 'delivery' ? 'تحویل سفارش' : PAYN[a.kind] + ' ' + E.moneyText(a.amount);
      return `<div class="mb-al${ds.tone === 'bad' ? ' bad' : ''}" data-ex-inv="${esc(a.orderId)}"><span class="mb-pi">${a.type === 'delivery' ? IC.bell : payIcon(a.kind)}</span><span class="mb-pt2"><b>${esc(c.name)}</b><em>${esc(t)}${a.invoiceNo ? ' · فاکتور ' + esc(faStr(a.invoiceNo)) : ''}</em></span><span class="mb-pc${ds.tone === 'bad' ? ' bad' : ''}">${esc(ds.label)}</span>${a.type === 'payment' ? `<button type="button" class="mb-cb" data-ex-paid="${esc(a.orderId + ':' + a.payId)}" aria-label="پرداخت شد"></button>` : ''}</div>`;
    };
    ctx.showSheet({
      title: 'یادآوری‌ها',
      html: `<div class="mb-als">${list.length ? list.map(row).join('') : '<div class="ex-none">یادآوری فعالی نداری. تحویل‌ها از روزِ انتخابی و قسط و چک‌ها از ۳ روز قبل اینجا می‌آیند.</div>'}</div>`,
      onMount(body, close) {
        body.addEventListener('click', async (e) => {
          const pd = e.target.closest('[data-ex-paid]');
          if (pd) { e.stopPropagation(); const [oid, pid] = pd.dataset.exPaid.split(':'); await setPayPaid(oid, pid, true); close(); setTimeout(alertsSheet, 60); return; }
          const iv = e.target.closest('[data-ex-inv]'); if (iv) { close(); setTimeout(() => openInvoice(iv.dataset.exInv), 60); }
        });
      }
    });
  }

  /* ---------- عملیات روی قول ---------- */
  function toastUndo(msg, undo) {
    const root = $('toast-root'); if (!root) return;
    const t = document.createElement('div'); t.className = 'toast td-undo';
    t.innerHTML = '<span>' + esc(msg) + '</span><button type="button">برگردان</button>';
    let gone = false; const rm = () => { if (!gone) { gone = true; t.remove(); } };
    t.querySelector('button').addEventListener('click', () => { undo(); rm(); });
    root.appendChild(t); setTimeout(rm, 7000);
  }
  async function setDone(id, done) {
    const p = byId(st.promises, id); if (!p) return;
    const prev = p.doneAt;
    try {
      const saved = await Backend.expo.setPromiseDone(p.id, done);
      p.doneAt = saved.doneAt; repaintAll();
      if (done) toastUndo('انجام شد ✓', () => setDone(id, false).catch(fail));
    } catch (e) { p.doneAt = prev; fail(e); }
  }
  function sendWa(id) {
    const p = byId(st.promises, id), c = p && cust(p.customerId); if (!c) return;
    const msg = E.messageText(p.kind, { customerName: c.name, title: orderTitle(p), dueDate: p.dueDate });
    window.open(E.waLink(c.phone, msg), '_blank', 'noopener');
  }
  function openPromiseMenu(id) {
    const p = byId(st.promises, id), c = p && cust(p.customerId); if (!p || !c) return;
    ctx.showSheet({
      title: c.name,
      html: `<div class="ex-menu"><div class="ex-menu-t">${esc(p.text)}</div>
        <button type="button" data-m="date">تغییر تاریخ</button><button type="button" data-m="edit">ویرایش قول</button>
        ${p.doneAt ? '<button type="button" data-m="undone">برگرداندن به «باز»</button>' : '<button type="button" data-m="done">انجام شد</button>'}
        <button type="button" data-m="wa">پیام به مشتری</button><button type="button" data-m="open">رفتن به صفحه‌ی مشتری</button><button type="button" class="bad" data-m="del">حذف قول</button></div>`,
      onMount(body, close) {
        body.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m; close();
          if (m === 'date' || m === 'edit') setTimeout(() => promiseForm({ promise: p }), 60);
          else if (m === 'done') setDone(p.id, true);
          else if (m === 'undone') setDone(p.id, false);
          else if (m === 'wa') sendWa(p.id);
          else if (m === 'open') openCustomer(c.id);
          else if (m === 'del') {
            const ok = await ctx.showDialog({ title: 'حذف قول', message: 'این قول حذف شود؟', buttons: [{ label: 'انصراف', value: false }, { label: 'حذف', value: true, kind: 'btn-danger' }] });
            if (!ok) return;
            try { await Backend.expo.deletePromise(p.id); st.promises = st.promises.filter((x) => x.id !== p.id); repaintAll(); toast('حذف شد'); } catch (er) { fail(er); }
          }
        });
      }
    });
  }
  function openOrderMenu(id) {
    const o = byId(st.orders, id), c = o && cust(o.customerId); if (!o || !c) return;
    ctx.showSheet({
      title: o.title,
      html: `<div class="ex-menu"><button type="button" data-m="promise">+ قول جدید برای این فاکتور</button><button type="button" data-m="driver">ارسال برای راننده</button><button type="button" data-m="edit">ویرایش فاکتور و پرداخت</button><button type="button" class="bad" data-m="del">حذف فاکتور</button></div>`,
      onMount(body, close) {
        body.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m; close();
          if (m === 'promise') setTimeout(() => promiseForm({ customerId: c.id, orderId: o.id }), 60);
          else if (m === 'edit') setTimeout(() => orderForm({ order: o }), 60);
          else if (m === 'driver') setTimeout(() => driverForm(o, c), 60);
          else if (m === 'del') {
            const ok = await ctx.showDialog({ title: 'حذف فاکتور', message: 'فاکتور «' + o.title + '» با قول‌هایش حذف شود؟', buttons: [{ label: 'انصراف', value: false }, { label: 'حذف', value: true, kind: 'btn-danger' }] });
            if (!ok) return;
            try { await Backend.expo.deleteOrder(o.id); st.orders = st.orders.filter((x) => x.id !== o.id); st.promises = st.promises.filter((p) => String(p.orderId) !== String(o.id)); repaintAll(); toast('حذف شد'); } catch (er) { fail(er); }
          }
        });
      }
    });
  }

  /* ---------- برگه‌ی راننده (آدرس فقط روی همین گوشی می‌ماند) ---------- */
  function driverForm(o, c) {
    const key = 'expo-driver-' + o.id;
    let d = {}; try { d = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { d = {}; }
    const due = st.promises.filter((p) => String(p.orderId) === String(o.id) && !p.doneAt && (p.kind === 'delivery' || p.kind === 'shipping')).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
    const row = (id, label, v) => `<div class="set-row"><label for="${id}">${label}</label><input type="text" id="${id}" value="${esc(v || '')}" autocomplete="off"></div>`;
    ctx.showSheet({
      title: 'برگه‌ی راننده',
      html: row('ex-dw', 'روز و ساعت', due ? J.label(due.dueDate) : '') +
        `<div class="set-row"><label for="ex-da">آدرس</label><textarea id="ex-da" rows="3" style="width:100%">${esc(d.address || '')}</textarea></div>` +
        row('ex-df', 'طبقه', d.floor) +
        `<div class="set-row"><label for="ex-de">آسانسور</label><select id="ex-de">${['', 'دارد', 'ندارد'].map((v) => `<option value="${v}"${d.elevator === v ? ' selected' : ''}>${v || 'نامشخص'}</option>`).join('')}</select></div>` +
        `<div class="set-row"><label for="ex-di">بار، رنگ و تعداد</label><textarea id="ex-di" rows="4" style="width:100%">${esc(d.items || E.loadText(o.items) || o.title)}</textarea></div>` +
        '<div class="dialog-btns"><button class="btn btn-primary" id="ex-ds">ارسال در واتساپ</button></div>',
      onMount(body, close) {
        const v = (s) => body.querySelector(s).value.trim();
        const ask = (title, message) => ctx.showDialog({ title, message, buttons: [{ label: 'برگشت', value: false }, { label: 'بفرست', value: true, kind: 'btn-primary' }] });
        body.querySelector('#ex-ds').onclick = async () => {
          const f = { when: v('#ex-dw'), name: c.name, phone: faStr(c.phone), address: v('#ex-da'), floor: v('#ex-df'), elevator: v('#ex-de'), items: v('#ex-di'), balance: (o.totalAmount != null && o.totalAmount - E.orderPaid(o) > 0) ? E.moneyText(o.totalAmount - E.orderPaid(o)) : '' };
          try { localStorage.setItem(key, JSON.stringify({ address: f.address, floor: f.floor, elevator: f.elevator, items: f.items })); } catch (e) { /* بدون ذخیره ادامه می‌دهیم */ }
          const missing = [!f.address && 'آدرس', !c.phone && 'شماره‌ی مشتری', !f.when && 'زمان تحویل'].filter(Boolean);
          if (missing.length && !(await ask('اطلاعات ناقص', missing.join('، ') + ' خالی است. بفرستم؟'))) return;
          const bal = o.totalAmount != null ? o.totalAmount - E.orderPaid(o) : 0;
          if (bal > 0 && !(await ask('مانده‌حساب', 'این سفارش ' + E.moneyText(bal) + ' مانده دارد. بفرستم؟'))) return;
          close(); window.open(E.waLink('', E.driverText(f)), '_blank', 'noopener');
        };
      }
    });
  }

  /* ---------- اجزای مشترک فرم ---------- */
  const DATE_CHIPS = [['امروز', { d: 0 }], ['فردا', { d: 1 }], ['۳ روز', { d: 3 }], ['هفته‌ی دیگر', { d: 7 }], ['۲ هفته', { d: 14 }], ['۲۰ روز', { d: 20 }], ['یک ماه', { m: 1 }], ['۲ ماه', { m: 2 }]];
  const dateHtml = (id) => `<div class="ex-dp" id="${id}"><div class="ex-chips">${DATE_CHIPS.map(([t, v], i) => `<button type="button" class="ex-chip" data-i="${i}">${t}</button>`).join('')}</div>
    <input type="text" class="ex-dp-in" placeholder="یا بنویس: ۲۵ دی  یا  ۱۴۰۵/۱۰/۲۵" autocomplete="off"><div class="ex-dp-l" aria-live="polite"></div></div>`;
  function wireDate(root, init, onChange) {
    let iso = init || null;
    const lab = root.querySelector('.ex-dp-l'), inp = root.querySelector('.ex-dp-in');
    const show = () => {
      root.querySelectorAll('.ex-chip').forEach((b) => {
        const v = DATE_CHIPS[b.dataset.i][1], t = v.m ? E.addJalaliMonths(today(), v.m) : E.addDays(today(), v.d);
        b.classList.toggle('on', iso === t);
      });
      if (iso) { const ds = E.dueState(iso, null, today()); lab.textContent = J.label(iso) + ' (' + (ds.state === 'later' ? fa(ds.days) + ' روز دیگر' : ds.label) + ')'; lab.className = 'ex-dp-l ' + ds.tone; } else { lab.textContent = 'تاریخ را انتخاب کن.'; lab.className = 'ex-dp-l'; }
      if (onChange) onChange(iso);
    };
    root.addEventListener('click', (e) => {
      const b = e.target.closest('.ex-chip'); if (!b) return;
      const v = DATE_CHIPS[b.dataset.i][1]; iso = v.m ? E.addJalaliMonths(today(), v.m) : E.addDays(today(), v.d); inp.value = ''; show();
    });
    inp.addEventListener('input', () => { const d = E.dueFromText(inp.value, today()); if (d) { iso = d.iso; show(); } else if (!inp.value.trim()) { show(); } });
    show();
    return { get: () => iso, set: (v) => { iso = v; show(); } };
  }
  const kindsHtml = (sel) => `<div class="ex-chips" id="ex-kinds">${E.KIND_KEYS.map((k) => `<button type="button" class="ex-chip${k === sel ? ' on' : ''}" data-k="${k}">${esc(E.kindLabel(k))}</button>`).join('')}</div>`;
  function wireKinds(body, init) {
    let kind = init || 'other';
    body.querySelector('#ex-kinds').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k;
      body.querySelectorAll('#ex-kinds .ex-chip').forEach((x) => x.classList.toggle('on', x === b));
    });
    return () => kind;
  }
  /* انتخاب مشتری: از میان مشتری‌های ثبت‌شده یا «مشتری جدید» */
  function custPickerHtml(fixedId) {
    if (fixedId) return '';
    return `<div class="set-row"><label for="ex-cp">مشتری</label><select id="ex-cp">${st.customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="new">＋ مشتری جدید</option></select></div>
      <div id="ex-cp-new" hidden><div class="set-row"><label for="ex-cn">نام مشتری</label><input type="text" id="ex-cn" autocomplete="off"></div><div class="set-row"><label for="ex-cph">شماره‌ی موبایل (اختیاری)</label><input type="tel" id="ex-cph" inputmode="numeric" dir="ltr" autocomplete="off"></div></div>`;
  }
  function wireCustPicker(body, fixedId, preselect) {
    if (fixedId) return () => ({ id: fixedId });
    const sel = body.querySelector('#ex-cp'), nw = body.querySelector('#ex-cp-new');
    const sync = () => { nw.hidden = sel.value !== 'new'; };
    if (preselect && st.customers.some((c) => String(c.id) === String(preselect))) sel.value = String(preselect); else if (!st.customers.length) sel.value = 'new';
    sel.addEventListener('change', sync); sync();
    return () => (sel.value === 'new' ? { fresh: { name: body.querySelector('#ex-cn').value, phone: body.querySelector('#ex-cph').value } } : { id: sel.value });
  }
  async function ensureCustomer(pick) {
    if (pick.id) return cust(pick.id);
    const v = E.validateCustomer(pick.fresh);
    const saved = await Backend.expo.putCustomer(v);
    st.customers.unshift(saved);
    return saved;
  }
  const moneyNum = (body, id) => { const v = U.moneyRead(body, id); return v === '' || v == null ? null : Number(v); };

  /* ---------- فرم مشتری ---------- */
  function customerForm(opts) {
    const c = (opts && opts.customer) || null, cb = opts && opts.onSaved;
    ctx.showSheet({
      title: c ? '✏️ ویرایش مشتری' : '＋ مشتری جدید',
      html: `<div class="set-row"><label for="ex-n">نام *</label><input type="text" id="ex-n" value="${esc(c ? c.name : '')}" autocomplete="off"></div>
        <div class="set-row"><label for="ex-ph">شماره‌ی موبایل</label><input type="tel" id="ex-ph" inputmode="numeric" dir="ltr" value="${esc(c ? c.phone : '')}" autocomplete="off"></div>
        <div class="set-row"><label for="ex-no">یادداشت</label><textarea id="ex-no" rows="3" style="width:100%;resize:vertical">${esc(c ? c.notes : '')}</textarea></div>
        <div class="dialog-btns"><button class="btn btn-ghost" id="ex-x">انصراف</button><button class="btn btn-primary" id="ex-ok">ذخیره</button></div>`,
      onMount(body, close) {
        const q = (s) => body.querySelector(s);
        q('#ex-x').onclick = close;
        q('#ex-ok').onclick = async () => {
          try {
            const v = E.validateCustomer({ name: q('#ex-n').value, phone: q('#ex-ph').value, notes: q('#ex-no').value });
            const dup = v.phone && st.customers.find((x) => x.phone === v.phone && (!c || String(x.id) !== String(c.id)));
            if (dup) {
              const ok = await ctx.showDialog({ title: 'شماره‌ی تکراری', message: 'این شماره قبلاً برای «' + dup.name + '» ثبت شده. باز هم ذخیره شود؟', buttons: [{ label: 'انصراف', value: false }, { label: 'ذخیره', value: true, kind: 'btn-primary' }] });
              if (!ok) return;
            }
            q('#ex-ok').disabled = true;
            const saved = await Backend.expo.putCustomer(Object.assign({}, v, c ? { id: c.id } : {}));
            if (c) Object.assign(c, saved); else st.customers.unshift(saved);
            close(); repaintAll(); toast(c ? 'ذخیره شد' : 'مشتری ثبت شد');
            if (cb) cb(saved);
          } catch (e) { fail(e); const b = q('#ex-ok'); if (b) b.disabled = false; }
        };
        setTimeout(() => q('#ex-n').focus(), 120);
      }
    });
  }

  /* ---------- فرم سفارش ---------- */
  /* ---------- فرم فاکتور ---------- */
  const bad2 = (m) => Object.assign(new Error(m), { userFacing: true });
  const latin = (v) => String(v == null ? '' : v).trim().replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const uniqVals = (f) => { const m = {}; st.orders.forEach((o) => (o.items || []).forEach((it) => { const v = String(it[f] || '').trim(); if (v) m[v] = (m[v] || 0) + 1; })); return Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, 30); };
  const dlist = (id, f, extra) => `<datalist id="${id}">${(extra || []).concat(uniqVals(f)).filter((v, i, a) => a.indexOf(v) === i).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const dateIn = (id, iso, raw, ph) => `<input type="text" id="${id}" class="mb-di" dir="ltr" inputmode="numeric" placeholder="${ph || '۱۴۰۵/۱۰/۲۵'}" value="${esc(iso ? isoText(iso) : (raw || ''))}" autocomplete="off">`;
  function parseDateRaw(raw, what) {
    const t = String(raw || '').trim(); if (!t) return { iso: null, raw: '' };
    const d = E.dueFromText(t, today()); return d ? { iso: d.iso, raw: t } : { iso: null, raw: t, err: what };
  }
  /* ---------- ترکیب مبل و موارد خاص ---------- */
  const SEAT_OPTS = [['', 'نفره؟'], ['تک', 'تک‌نفره'], ['۲', 'دو نفره'], ['۳', 'سه نفره'], ['۴', 'چهار نفره'], ['۵', 'پنج نفره'], ['۶', 'شش نفره'], ['۷', 'هفت نفره']];
  const XTRA = ['کنج', 'پاف', 'تخت', 'میز جلومبلی', 'عسلی'];
  const seatKey = (x) => String(x == null ? '' : x).trim().replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  /* پیش‌فرض ردیف تازه: ۲ عدد تک‌نفره، ۱ عدد دونفره، ۱ عدد سه‌نفره؛ ردیف قدیمی (فقط تعداد و نفرات) به ترکیب تبدیل می‌شود */
  const comboOf = (it) => {
    if (Array.isArray(it.combo) && it.combo.length) return it.combo.map((c) => ({ seats: seatKey(c.seats), qty: Number(c.qty) || 1 }));
    const sk = seatKey(it.seats);
    if (sk || (it.qty && it.qty > 1)) return [{ seats: sk === 'ترکیبی' ? '' : sk, qty: Number(it.qty) || 1 }];
    return it.model || it.price != null ? [] : [{ seats: 'تک', qty: 2 }, { seats: '۲', qty: 1 }, { seats: '۳', qty: 1 }];
  };
  const normItem = (x) => Object.assign({}, x, { combo: comboOf(x), extras: (x.extras || []).map((e) => ({ name: e.name, qty: Number(e.qty) || 1 })) });
  const comboHtml = (it, i) => {
    const cb = it.combo || [], ex = it.extras || [];
    const row = (c, j) => {
      const opts = SEAT_OPTS.slice(); if (c.seats && !opts.some((o) => o[0] === c.seats)) opts.push([c.seats, c.seats]);
      return `<div class="mb-cr"><select id="ex-i${i}-cs${j}" aria-label="نفره">${opts.map((o) => `<option value="${esc(o[0])}"${o[0] === c.seats ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select><span class="mb-cx">×</span><input type="text" id="ex-i${i}-cq${j}" inputmode="numeric" dir="ltr" value="${esc(String(c.qty))}" aria-label="تعداد"><button type="button" class="mb-px" data-ex-cdel="${i}:${j}" aria-label="حذف">✕</button></div>`;
    };
    const chips = ex.map((x, j) => `<span class="mb-qc on"><button type="button" class="mb-cnt" data-ex-xinc="${i}:${j}">${esc(x.name)} ×${fa(x.qty)}</button><button type="button" data-ex-xdel="${i}:${j}" aria-label="حذف">✕</button></span>`).join('');
    const sugg = XTRA.filter((n) => !ex.some((x) => x.name === n)).map((n) => `<button type="button" class="mb-qc add" data-ex-xadd="${i}:${esc(n)}">＋ ${esc(n)}</button>`).join('');
    return `<div class="mb-lbl">ترکیب (نفره × تعداد)</div><div class="mb-combo">${cb.map(row).join('')}</div>
        <button type="button" class="mb-add2" data-ex-cadd="${i}">＋ افزودن نفره</button><div class="ex-hint" id="ex-i${i}-cs"></div>
        <div class="mb-xtra"><div class="mb-lbl">موارد خاص</div>${chips ? `<div class="mb-chips">${chips}</div>` : ''}<div class="mb-chips">${sugg}</div>
          <div class="mb-xr"><input type="text" id="ex-i${i}-xn" maxlength="40" placeholder="مورد دیگر…" autocomplete="off"><button type="button" data-ex-xnew="${i}" aria-label="افزودن">＋</button></div></div>`;
  };

  function orderForm(opts) {
    const o = (opts && opts.order) || null, fixed = o ? o.customerId : opts && opts.customerId;
    let items = o && (o.items || []).length ? o.items.map(normItem) : [normItem({})];
    let pays = o && (o.payments || []).length ? o.payments.map((x) => Object.assign({}, x)) : (o && o.paidAmount > 0 ? [{ kind: 'cash', amount: o.paidAmount, paid: true }] : []);
    let remind = o ? E.remindDaysOf(o) : E.DEFAULT_REMIND_DAYS;
    const legacyTitle = o && !(o.items || []).length ? o.title : '';
    const v = (x) => esc(x == null ? '' : x);
    const itemRow = (it, i) => {
      const more = it.wood || it.fabric || it.fabricType || it.cushions != null || it.maker || it.note || it.deliveryDate || it._dr;
      return `<div class="mb-ir"><div class="mb-ir-h"><b>ردیف ${fa(i + 1)}</b><span><button type="button" data-ex-ir="dup:${i}">کپی</button>${items.length > 1 ? `<button type="button" data-ex-ir="del:${i}">حذف</button>` : ''}</span></div>
        <div class="set-row"><label for="ex-i${i}-m">مدل *</label><input type="text" id="ex-i${i}-m" list="ex-dl-m" value="${v(it.model)}" placeholder="مثلاً رویا" autocomplete="off"></div>
        ${comboHtml(it, i)}
        <div class="set-row"><label>قیمت ردیف</label>${U.moneyHtml('ex-i' + i + '-p', it.price, 'm')}</div>
        <details class="mb-more"${more ? ' open' : ''}><summary>چوب، پارچه، کوسن، تولیدی، توضیح…</summary>
          <div class="mb-two"><div class="set-row"><label for="ex-i${i}-w">رنگ چوب</label><input type="text" id="ex-i${i}-w" list="ex-dl-w" value="${v(it.wood)}" autocomplete="off"></div>
            <div class="set-row"><label for="ex-i${i}-f">رنگ پارچه</label><input type="text" id="ex-i${i}-f" list="ex-dl-f" value="${v(it.fabric)}" autocomplete="off"></div></div>
          <div class="mb-two"><div class="set-row"><label for="ex-i${i}-t">جنس پارچه</label><input type="text" id="ex-i${i}-t" list="ex-dl-t" value="${v(it.fabricType)}" autocomplete="off"></div>
            <div class="set-row"><label for="ex-i${i}-c">تعداد کوسن</label><input type="text" id="ex-i${i}-c" inputmode="numeric" dir="ltr" value="${v(it.cushions)}"></div></div>
          <div class="mb-two"><div class="set-row"><label for="ex-i${i}-k">تولیدی</label><input type="text" id="ex-i${i}-k" list="ex-dl-k" value="${v(it.maker)}" autocomplete="off"></div>
            <div class="set-row"><label for="ex-i${i}-dd">تحویل این ردیف</label>${dateIn('ex-i' + i + '-dd', it.deliveryDate, it._dr, 'اختیاری')}</div></div>
          <div class="set-row"><label for="ex-i${i}-n">توضیح خاص</label><input type="text" id="ex-i${i}-n" value="${v(it.note)}" placeholder="مثلاً پایه‌ی طلایی" autocomplete="off"></div>
        </details></div>`;
    };
    const payEdit = (p, i) => `<div class="mb-pe"><div class="mb-pe-r"><select id="ex-p${i}-k" aria-label="نوع">${E.PAY_KEYS.map((k) => `<option value="${k}"${p.kind === k ? ' selected' : ''}>${PAYN[k]}</option>`).join('')}</select>${dateIn('ex-p' + i + '-d', p.dueDate, p._dr, 'تاریخ')}<label class="mb-pk"><input type="checkbox" id="ex-p${i}-c"${p.paid ? ' checked' : ''}>شد</label><button type="button" class="mb-px" data-ex-pdel="${i}" aria-label="حذف">✕</button></div>${U.moneyHtml('ex-pa' + i, p.amount, 'm')}</div>`;
    ctx.showSheet({
      title: o ? '✏️ ویرایش فاکتور' : '＋ فاکتور جدید',
      html: `${custPickerHtml(fixed)}
        <div class="mb-two"><div class="set-row"><label for="ex-no">شماره‌ی فاکتور</label><input type="text" id="ex-no" dir="ltr" value="${v(o ? o.invoiceNo : E.nextInvoiceNo(st.orders))}" autocomplete="off"></div>
          <div class="set-row"><label for="ex-t">عنوان (اختیاری)</label><input type="text" id="ex-t" value="${v(legacyTitle)}" placeholder="از روی اقلام ساخته می‌شود" autocomplete="off"></div></div>
        <div class="set-row"><label>تاریخ تحویل (اختیاری)</label>${dateHtml('ex-dp')}<button type="button" class="mb-lnk" id="ex-dp-clr">پاک کردن تاریخ تحویل</button></div>
        <div class="set-row"><label>یادآوری تحویل، چند روز قبل</label><div class="mb-rdc" id="ex-rd">${E.REMIND_CHOICES.map((n) => `<button type="button" class="${n === remind ? 'on' : ''}" data-ex-rd="${n}">${fa(n)}</button>`).join('')}</div></div>
        <div class="mb-fsec">اقلام</div><div id="ex-items"></div>
        <button type="button" class="mb-add" id="ex-add-i">＋ افزودن ردیف</button>
        <div class="mb-fsec">مبلغ و پرداخت</div>
        <div class="set-row"><label>مبلغ کل فاکتور</label><div id="ex-totw">${U.moneyHtml('ex-tot', o ? o.totalAmount : null, 'm')}</div><div class="ex-hint" id="ex-sum"></div></div>
        <div class="mb-lbl" style="margin-top:8px">نوع پرداخت را انتخاب کن</div>
        <div class="mb-seg" id="ex-pk"></div>
        <div class="mb-pf" id="ex-pf"></div>
        <div class="mb-lbl">ثبت‌شده‌ها</div><div id="ex-pays"></div>
        <details class="mb-gen"><summary>ساخت خودکار قسط یا چک ماهانه</summary>
          <div class="mb-two"><div class="set-row"><label for="ex-g-k">نوع</label><select id="ex-g-k"><option value="cheque">چک</option><option value="installment">قسط</option></select></div>
            <div class="set-row"><label for="ex-g-n">تعداد</label><input type="text" id="ex-g-n" inputmode="numeric" dir="ltr" value="3"></div></div>
          <div class="set-row"><label>مبلغ هر کدام</label>${U.moneyHtml('ex-g-amt', null, 'm')}</div>
          <div class="mb-two"><div class="set-row"><label for="ex-g-d">تاریخ اولین</label>${dateIn('ex-g-d', null, '', '۱۴۰۵/۱۰/۲۵')}</div>
            <div class="set-row"><label for="ex-g-s">فاصله (ماه)</label><select id="ex-g-s"><option value="1">۱</option><option value="2">۲</option><option value="3">۳</option></select></div></div>
          <button type="button" class="btn btn-ghost" id="ex-g-go">بساز</button></details>
        <div class="set-row"><label for="ex-note">توضیحات فاکتور</label><textarea id="ex-note" rows="2" placeholder="اختیاری">${v(o ? o.notes : '')}</textarea></div>
        <div class="dialog-btns"><button class="btn btn-ghost" id="ex-x">انصراف</button><button class="btn btn-primary" id="ex-ok">ذخیره</button></div>
        ${dlist('ex-dl-m', 'model')}${dlist('ex-dl-s', 'seats', ['تک', '۲', '۳', '۴', '۵', '۶', '۷'])}${dlist('ex-dl-w', 'wood')}${dlist('ex-dl-f', 'fabric')}${dlist('ex-dl-t', 'fabricType')}${dlist('ex-dl-k', 'maker')}`,
      onMount(body, close) {
        const q = (s) => body.querySelector(s);
        const val = (id) => { const e = q('#' + id); return e ? e.value : ''; };
        const renderItems = () => { q('#ex-items').innerHTML = items.map(itemRow).join(''); U.moneyBind(q('#ex-items')); };
        const readCombo = (i) => { const out = []; for (let j = 0; ; j++) { const sel = q(`#ex-i${i}-cs${j}`); if (!sel) break; out.push({ seats: sel.value, qty: Number(latin(val(`ex-i${i}-cq${j}`))) || 1 }); } return out; };
        let pkind = pays.length ? 'installment' : 'cash', editIdx = null;
        const KSHORT = { cash: [['امروز', 0, 0]], installment: [['امروز', 0, 0], ['۱۵ روز دیگر', 15, 0], ['۱ ماه دیگر', 0, 1], ['۲ ماه دیگر', 0, 2]], cheque: [['۱ ماه دیگر', 0, 1], ['۲ ماه دیگر', 0, 2], ['۳ ماه دیگر', 0, 3]] };
        const payItem = (p, i) => `<div class="mb-py${editIdx === i ? ' ed' : ''}"><button type="button" class="mb-py-b" data-ex-pedit="${i}"><span class="mb-pkd k-${p.kind}">${PAYN[p.kind]}</span><b>${p.amount != null ? esc(E.moneyText(p.amount)) : ''}</b><span class="s">${p.dueDate ? esc(J.label(p.dueDate)) : esc(p._dr || '')}</span></button><label class="mb-pk"><input type="checkbox" data-ex-ptog="${i}"${p.paid ? ' checked' : ''}>پرداخت شد</label><button type="button" class="mb-px" data-ex-pdel="${i}" aria-label="حذف">✕</button></div>`;
        const renderPays = () => { q('#ex-pays').innerHTML = pays.length ? pays.map(payItem).join('') : '<div class="ex-hint">هنوز پرداختی ثبت نشده.</div>'; updateSum(); };
        const renderPayForm = (pre) => {
          pre = pre || {};
          q('#ex-pk').innerHTML = E.PAY_KEYS.map((k) => `<button type="button" class="${k === pkind ? 'on' : ''}" data-ex-pk="${k}">${PAYN[k]}</button>`).join('');
          const sc = (KSHORT[pkind] || []).map(([t, d, m]) => `<button type="button" class="mb-qc" data-ex-dsc="${d}:${m}">${t}</button>`).join('');
          const paidOn = pre.paid == null ? pkind === 'cash' : pre.paid;
          q('#ex-pf').innerHTML = `<div class="set-row"><label>مبلغ</label>${U.moneyHtml('ex-pn-a', pre.amount == null ? null : pre.amount, 'm')}</div>
            <div class="set-row"><label for="ex-pn-d">${pkind === 'cash' ? 'تاریخ (اختیاری)' : (pkind === 'cheque' ? 'تاریخ سررسید' : 'تاریخ')}</label>${dateIn('ex-pn-d', pre.dueDate, pre._dr, '۱۴۰۵/۱۰/۲۵')}</div>
            ${sc ? `<div class="mb-chips">${sc}</div>` : ''}
            ${pkind === 'cheque' ? `<div class="set-row"><label for="ex-pn-r">شماره‌ی چک (اختیاری)</label><input type="text" id="ex-pn-r" dir="ltr" value="${v(pre.ref)}" autocomplete="off"></div>` : ''}
            <label class="mb-pk" style="margin:6px 0"><input type="checkbox" id="ex-pn-c"${paidOn ? ' checked' : ''}>پرداخت شد</label>
            <button type="button" class="btn btn-primary mb-pgo" data-ex-pgo>${editIdx != null ? 'ذخیره‌ی تغییر' : 'افزودن ' + PAYN[pkind]}</button>`;
          U.moneyBind(q('#ex-pf'));
        };
        const peekForm = () => ({ amount: moneyNum(body, 'ex-pn-a'), _dr: val('ex-pn-d'), paid: !!(q('#ex-pn-c') && q('#ex-pn-c').checked), ref: val('ex-pn-r') });
        const pending = () => { const a = moneyNum(body, 'ex-pn-a'); return a != null && a > 0; };
        const addPay = () => {
          const amount = moneyNum(body, 'ex-pn-a'), d = parseDateRaw(val('ex-pn-d'), 'تاریخ پرداخت را درست بنویس.');
          if (d.err) throw bad2(d.err);
          if (!amount) throw bad2('مبلغ ' + PAYN[pkind] + ' را بنویس.');
          if (pkind !== 'cash' && !d.iso) throw bad2('تاریخ ' + PAYN[pkind] + ' را مشخص کن.');
          const rec = { kind: pkind, amount, dueDate: d.iso, _dr: d.raw, paid: !!q('#ex-pn-c').checked, ref: pkind === 'cheque' ? val('ex-pn-r') : (editIdx != null ? (pays[editIdx].ref || '') : '') };
          if (editIdx != null) { rec.id = pays[editIdx].id; pays[editIdx] = rec; } else pays.push(rec);
          editIdx = null; renderPays(); renderPayForm({});
        };
        function collect() {
          items = [...body.querySelectorAll('.mb-ir')].map((r, i) => {
            const dd = parseDateRaw(val(`ex-i${i}-dd`), 'تاریخ تحویل ردیف ' + fa(i + 1) + ' را درست بنویس.');
            const cbx = readCombo(i);
            return { model: val(`ex-i${i}-m`), combo: cbx, extras: (items[i] && items[i].extras) || [], qty: cbx.reduce((t, c) => t + c.qty, 0) || 1, seats: '', price: moneyNum(body, `ex-i${i}-p`), wood: val(`ex-i${i}-w`), fabric: val(`ex-i${i}-f`), fabricType: val(`ex-i${i}-t`), cushions: latin(val(`ex-i${i}-c`)), maker: val(`ex-i${i}-k`), note: val(`ex-i${i}-n`), deliveryDate: dd.iso, _dr: dd.raw, _derr: dd.err };
          });
        }
        function updateSum() {
          body.querySelectorAll('.mb-ir').forEach((r, i) => { const e2 = q(`#ex-i${i}-cs`); if (!e2) return; const n = readCombo(i).filter((c) => c.seats).reduce((t, c) => t + c.qty, 0); e2.textContent = n ? 'جمع: ' + fa(n) + ' عدد' : ''; });
          const el = q('#ex-sum'); if (!el) return;
          const ip = [...body.querySelectorAll('.mb-ir')].map((r, i) => moneyNum(body, `ex-i${i}-p`));
          const pa = pays.map((p) => ({ a: Number(p.amount) || 0, p: !!p.paid }));
          const sumItems = ip.reduce((t, x) => t + (x || 0), 0), planned = pa.reduce((t, x) => t + x.a, 0), paid = pa.filter((x) => x.p).reduce((t, x) => t + x.a, 0), tot = moneyNum(body, 'ex-tot');
          const out = [];
          if (sumItems) out.push(`جمع قیمت ردیف‌ها: ${E.moneyText(sumItems)}${tot !== sumItems ? ' <button type="button" class="mb-lnk" data-ex-use="' + sumItems + '">استفاده به‌عنوان مبلغ کل</button>' : ''}`);
          if (planned) { out.push(`برنامه‌ی پرداخت: ${E.moneyText(planned)} · پرداخت‌شده: ${E.moneyText(paid)}`); if (tot != null && planned > tot) out.push('<span class="mb-warn">جمع پرداخت‌ها از مبلغ کل بیشتر است.</span>'); else if (tot != null && planned < tot) out.push(`هنوز ${E.moneyText(tot - planned)} در برنامه‌ی پرداخت نیامده.`); }
          el.innerHTML = out.map((t) => `<div>${t}</div>`).join('');
        }
        U.moneyBind(body);
        renderItems(); renderPays(); renderPayForm({});
        const pick = wireCustPicker(body, fixed, opts && opts.preselect);
        const dp = wireDate(q('#ex-dp'), o ? E.effectiveDelivery(o) || o.deliveryDate : null);
        body.addEventListener('input', updateSum); body.addEventListener('change', updateSum);
        body.addEventListener('click', (e) => {
          const t = e.target;
          const rd = t.closest('[data-ex-rd]'); if (rd) { remind = Number(rd.dataset.exRd); q('#ex-rd').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === rd)); return; }
          const ir = t.closest('[data-ex-ir]');
          if (ir) { collect(); const [k, n] = ir.dataset.exIr.split(':'), i = Number(n); if (k === 'del') items.splice(i, 1); else items.splice(i + 1, 0, normItem(items[i])); renderItems(); updateSum(); return; }
          const pd = t.closest('[data-ex-pdel]'); if (pd) { pays.splice(Number(pd.dataset.exPdel), 1); editIdx = null; renderPays(); renderPayForm({}); return; }
          const pk = t.closest('[data-ex-pk]'); if (pk) { const pre = peekForm(); pkind = pk.dataset.exPk; renderPayForm(pre); return; }
          const dsc = t.closest('[data-ex-dsc]'); if (dsc) { const [dd, mm] = dsc.dataset.exDsc.split(':').map(Number); let iso = today(); if (mm) iso = E.addJalaliMonths(iso, mm); if (dd) iso = E.addDays(iso, dd); q('#ex-pn-d').value = isoText(iso); return; }
          const pgo = t.closest('[data-ex-pgo]'); if (pgo) { try { addPay(); } catch (e) { fail(e); } return; }
          const ped = t.closest('[data-ex-pedit]'); if (ped) { const i = Number(ped.dataset.exPedit); editIdx = i; pkind = pays[i].kind; renderPays(); renderPayForm(pays[i]); q('#ex-pf').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
          const ptg = t.closest('[data-ex-ptog]'); if (ptg) { pays[Number(ptg.dataset.exPtog)].paid = ptg.checked; updateSum(); return; }
          const cadd = t.closest('[data-ex-cadd]'); if (cadd) { collect(); items[Number(cadd.dataset.exCadd)].combo.push({ seats: '۲', qty: 1 }); renderItems(); updateSum(); return; }
          const cdel = t.closest('[data-ex-cdel]'); if (cdel) { collect(); const [ci, cj] = cdel.dataset.exCdel.split(':').map(Number); items[ci].combo.splice(cj, 1); renderItems(); updateSum(); return; }
          const xadd = t.closest('[data-ex-xadd]'); if (xadd) { collect(); const k = xadd.dataset.exXadd, cp = k.indexOf(':'); items[Number(k.slice(0, cp))].extras.push({ name: k.slice(cp + 1), qty: 1 }); renderItems(); return; }
          const xinc = t.closest('[data-ex-xinc]'); if (xinc) { collect(); const [xi, xj] = xinc.dataset.exXinc.split(':').map(Number); const xo = items[xi].extras[xj]; xo.qty = xo.qty >= 9 ? 1 : xo.qty + 1; renderItems(); return; }
          const xdel = t.closest('[data-ex-xdel]'); if (xdel) { collect(); const [xi, xj] = xdel.dataset.exXdel.split(':').map(Number); items[xi].extras.splice(xj, 1); renderItems(); return; }
          const xnew = t.closest('[data-ex-xnew]'); if (xnew) { const xi = Number(xnew.dataset.exXnew), nm = val(`ex-i${xi}-xn`).trim(); if (!nm) return; collect(); items[xi].extras.push({ name: nm.slice(0, 40), qty: 1 }); renderItems(); return; }
          const us = t.closest('[data-ex-use]'); if (us) { q('#ex-totw').innerHTML = U.moneyHtml('ex-tot', Number(us.dataset.exUse), 'm'); U.moneyBind(q('#ex-totw')); updateSum(); }
        });
        q('#ex-add-i').onclick = () => { collect(); items.push(normItem({})); renderItems(); const rows = body.querySelectorAll('.mb-ir'); const last = rows[rows.length - 1]; if (last) last.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
        q('#ex-g-go').onclick = () => {
          try {
            collect();
            const d = parseDateRaw(val('ex-g-d'), '');
            if (!d.iso) throw bad2('تاریخ اولین قسط/چک را درست بنویس.');
            const rows = E.genSchedule(val('ex-g-k'), latin(val('ex-g-n')), moneyNum(body, 'ex-g-amt'), d.iso, Number(val('ex-g-s')));
            pays = pays.concat(rows); renderPays(); toast(fa(rows.length) + ' ردیف ساخته شد ✓');
          } catch (e) { fail(e); }
        };
        const clr = q('#ex-dp-clr'); if (clr) clr.onclick = () => { dp.set(null); const di = q('#ex-dp .ex-dp-in'); if (di) di.value = ''; };
        q('#ex-x').onclick = close;
        q('#ex-ok').onclick = async () => {
          try {
            collect();
            if (pending()) addPay();
            items.forEach((it) => { if (it._derr) throw bad2(it._derr); });
            pays = pays.filter((p) => p.amount != null || p._dr);
            pays.forEach((p) => { if (p._derr) throw bad2(p._derr); });
            let total = moneyNum(body, 'ex-tot');
            const clean = E.validateItems(items);
            if (total == null && E.itemsHavePrice(clean)) total = E.itemsTotal(clean);
            const dv = dp.get();
            const inv = E.validateInvoice({ invoiceNo: val('ex-no'), title: val('ex-t'), totalAmount: total, notes: val('ex-note'), deliveryDate: dv, remindDays: remind, items, payments: pays, paidAmount: o && !pays.length && !(o.payments || []).length ? o.paidAmount : null });
            q('#ex-ok').disabled = true;
            const oldEff = o ? E.effectiveDelivery(o) : null;
            const c = o ? cust(o.customerId) : await ensureCustomer(pick());
            const saved = await Backend.expo.putOrder(Object.assign({}, inv, { customerId: c.id }, o ? { id: o.id, deliveredAt: o.deliveredAt } : {}));
            let cur = saved;
            if (o) { Object.assign(o, saved); cur = o; } else st.orders.unshift(saved);
            await syncDelivery(cur, c, oldEff);
            close(); repaintAll();
            toast(Backend.expo.isLegacy && Backend.expo.isLegacy() ? 'ذخیره شد؛ اما SQL فاکتور هنوز اجرا نشده و فقط عنوان و مبلغ ثبت شد.' : (o ? 'فاکتور ذخیره شد' : 'فاکتور ثبت شد'));
          } catch (e) { fail(e); const b = q('#ex-ok'); if (b) b.disabled = false; }
        };
      }
    });
  }

  /* ---------- فرم قول ---------- */
  function promiseForm(opts) {
    const p = (opts && opts.promise) || null, fixed = p ? p.customerId : opts && opts.customerId;
    const orders = fixed ? ordersOf(fixed) : [];
    ctx.showSheet({
      title: p ? '✏️ ویرایش قول' : '＋ قول جدید',
      html: `${custPickerHtml(fixed)}
        <div class="set-row"><label for="ex-pt">چه قولی دادی؟ *</label><input type="text" id="ex-pt" value="${esc(p ? p.text : '')}" placeholder="مثلاً تحویل مبل، تغییر پارچه" autocomplete="off"></div>
        <div class="set-row"><label>نوع قول</label>${kindsHtml(p ? p.kind : 'other')}</div>
        ${orders.length ? `<div class="set-row"><label for="ex-po">مربوط به سفارش (اختیاری)</label><select id="ex-po"><option value="">بدون سفارش</option>${orders.map((o) => `<option value="${esc(o.id)}"${(p && String(p.orderId) === String(o.id)) || (opts && String(opts.orderId) === String(o.id)) ? ' selected' : ''}>${esc(o.title)}</option>`).join('')}</select></div>` : ''}
        <div class="set-row"><label>تاریخ قول *</label>${dateHtml('ex-dp')}</div>
        <div class="dialog-btns"><button class="btn btn-ghost" id="ex-x">انصراف</button><button class="btn btn-primary" id="ex-ok">ذخیره</button></div>`,
      onMount(body, close) {
        const q = (s) => body.querySelector(s);
        const pick = wireCustPicker(body, fixed, opts && opts.preselect);
        const getKind = wireKinds(body, p ? p.kind : 'other');
        const dp = wireDate(q('#ex-dp'), p ? p.dueDate : null);
        q('#ex-x').onclick = close;
        q('#ex-ok').onclick = async () => {
          try {
            const v = E.validatePromise({ text: q('#ex-pt').value, kind: getKind(), dueDate: dp.get() });
            q('#ex-ok').disabled = true;
            const c = p ? cust(p.customerId) : await ensureCustomer(pick());
            const oSel = q('#ex-po');
            const row = Object.assign({}, v, { customerId: c.id, orderId: oSel && oSel.value ? oSel.value : (p ? p.orderId : (opts && opts.orderId) || null) });
            if (p) row.id = p.id;
            const saved = await Backend.expo.putPromise(row);
            if (p) Object.assign(p, saved); else st.promises.push(saved);
            close(); repaintAll(); toast(p ? 'ذخیره شد' : 'قول ثبت شد');
          } catch (e) { fail(e); const b = q('#ex-ok'); if (b) b.disabled = false; }
        };
        setTimeout(() => q('#ex-pt').focus(), 120);
      }
    });
  }

  /* ---------- ثبت سریع: بگو / بنویس / از واتساپ بچسبان ---------- */
  function quickEntry(mode) {
    ctx.showSheet({
      title: 'ثبت سریع قول',
      html: `<div class="ex-q">
        <div class="ex-q-h">بگو یا بنویس یا پیام واتساپ را بچسبان؛ مشتری، قول و تاریخ را خودم پیدا می‌کنم.</div>
        <div class="ex-q-row"><textarea id="ex-qt" rows="3" placeholder="مثلاً: برای آقای احمدی مبل ال کرم، ۲۰ روز دیگه آماده‌ست" autocomplete="off"></textarea>
          <button type="button" id="ex-qm" class="ex-qm" aria-label="شروع گفتن">${IC.mic}<span>بگو</span></button></div>
        <div id="ex-qs" class="ex-qs" aria-live="polite"></div>
        <div class="ex-q-btns"><button type="button" class="btn btn-ghost" id="ex-qp">چسباندن</button><button type="button" class="btn btn-primary" id="ex-qgo">بفهم</button></div>
        <div id="ex-qprev"></div></div>`,
      onMount(body, close) {
        const q = (s) => body.querySelector(s);
        const ta = q('#ex-qt');
        let last = '', ctl = null;
        if (typeof Voice !== 'undefined') ctl = Voice.attach({ textarea: ta, button: q('#ex-qm'), status: q('#ex-qs') });
        const mic = q('#ex-qm');
        const analyze = () => {
          const txt = ta.value.trim(); if (!txt) { q('#ex-qprev').innerHTML = ''; return; }
          last = txt;
          const r = E.parsePromiseText(txt, today(), { customers: st.customers });
          preview(r);
        };
        const preview = (r) => {
          const matched = r.customerName ? st.customers.find((c) => QuickParse.normalize(c.name) === QuickParse.normalize(r.customerName)) : null;
          q('#ex-qprev').innerHTML = `<div class="ex-pv">
            <div class="set-row"><label for="ex-pvc">مشتری ${matched ? '(ثبت‌شده)' : '(جدید)'}</label><input type="text" id="ex-pvc" list="ex-pvl" value="${esc(r.customerName || '')}" autocomplete="off"><datalist id="ex-pvl">${st.customers.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist></div>
            <div class="set-row"><label for="ex-pvt">قول</label><input type="text" id="ex-pvt" value="${esc(r.text)}" autocomplete="off"></div>
            <div class="set-row"><label>نوع قول</label>${kindsHtml(r.kind)}</div>
            <div class="set-row"><label>تاریخ قول *</label>${dateHtml('ex-dp')}</div>
            ${r.totalAmount != null ? `<label class="ex-ck"><input type="checkbox" id="ex-pvo" checked> سفارش هم ثبت شود (مبلغ ${esc(E.moneyText(r.totalAmount))}${r.paidAmount ? '، پیش‌پرداخت ' + esc(E.moneyText(r.paidAmount)) : ''})</label><div class="set-row"><label for="ex-pvot">عنوان سفارش</label><input type="text" id="ex-pvot" value="${esc(r.title)}" autocomplete="off"></div>` : ''}
            <div class="dialog-btns"><button class="btn btn-ghost" id="ex-x">انصراف</button><button class="btn btn-primary" id="ex-ok">ذخیره</button></div></div>`;
          const getKind = wireKinds(body, r.kind);
          const dp = wireDate(q('#ex-dp'), r.dueDate);
          q('#ex-x').onclick = close;
          q('#ex-ok').onclick = async () => {
            try {
              const name = q('#ex-pvc').value.trim();
              if (!name) throw Object.assign(new Error('نام مشتری را بنویس.'), { userFacing: true });
              const v = E.validatePromise({ text: q('#ex-pvt').value, kind: getKind(), dueDate: dp.get() });
              q('#ex-ok').disabled = true;
              let c = st.customers.find((x) => QuickParse.normalize(x.name) === QuickParse.normalize(name));
              if (!c) c = await ensureCustomer({ fresh: { name, phone: r.phone } });
              let orderId = null;
              const wantOrder = q('#ex-pvo') && q('#ex-pvo').checked;
              if (wantOrder) {
                const ov = E.validateOrder({ title: (q('#ex-pvot').value || v.text || 'سفارش').trim().slice(0, 120), totalAmount: r.totalAmount, paidAmount: r.paidAmount });
                const o = await Backend.expo.putOrder(Object.assign({}, ov, { customerId: c.id })); st.orders.unshift(o); orderId = o.id;
              }
              const saved = await Backend.expo.putPromise(Object.assign({}, v, { customerId: c.id, orderId }));
              st.promises.push(saved);
              close(); repaintAll(); toast('قول برای «' + c.name + '» ثبت شد');
            } catch (e) { fail(e); const b = q('#ex-ok'); if (b) b.disabled = false; }
          };
        };
        q('#ex-qgo').onclick = analyze;
        q('#ex-qp').onclick = async () => {
          try { const t = await navigator.clipboard.readText(); if (t) { ta.value = t; analyze(); } else toast('چیزی برای چسباندن نیست.', 'error'); }
          catch (e) { ctx.showToast('اجازه‌ی چسباندن داده نشد؛ داخل کادر نگه دار و «Paste» بزن.', 'error'); }
        };
        // بعد از تمام شدن صدا، خودکار تحلیل می‌شود
        if (mic) new MutationObserver((muts) => {
          muts.forEach((m) => { if (m.oldValue && m.oldValue.includes('is-listening') && !mic.classList.contains('is-listening')) setTimeout(() => { if (ta.value.trim() && ta.value.trim() !== last) analyze(); }, 250); });
        }).observe(mic, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
        ta.addEventListener('paste', () => setTimeout(() => { if (ta.value.trim() && ta.value.trim() !== last) analyze(); }, 50));
        if (mode === 'voice' && mic && !mic.hidden) setTimeout(() => mic.click(), 250); else setTimeout(() => ta.focus(), 150);
      }
    });
  }

  /* ---------- اتصال رویدادها ---------- */
  function onTodayClick(e) {
    const t = e.target;
    const done = t.closest('[data-ex-done]'); if (done) { e.stopPropagation(); setDone(done.dataset.exDone, true); return; }
    const und = t.closest('[data-ex-undone]'); if (und) { e.stopPropagation(); setDone(und.dataset.exUndone, false); return; }
    const wa = t.closest('[data-ex-wa]'); if (wa) { e.stopPropagation(); sendWa(wa.dataset.exWa); return; }
    const pd = t.closest('[data-ex-paid]'); if (pd) { e.stopPropagation(); const [oid, pid] = pd.dataset.exPaid.split(':'); setPayPaid(oid, pid, true).catch(fail); return; }
    const iv = t.closest('[data-ex-inv]'); if (iv) { openInvoice(iv.dataset.exInv); return; }
    const pm = t.closest('[data-ex-pmenu]'); if (pm) { e.stopPropagation(); openPromiseMenu(pm.dataset.exPmenu); return; }
    if (t.closest('[data-ex-all]')) { st.showAllToday = true; paintToday(); return; }
    const op = t.closest('[data-ex-open]'); if (op) openCustomer(op.dataset.exOpen);
  }
  function init(c) {
    ctx = c;
    const tb = $('hm2-plan'); if (tb) tb.addEventListener('click', onTodayClick);
    const cd = $('cust-detail');
    if (cd) cd.addEventListener('click', async (e) => {
      const t = e.target; const cur = cust(st.cur); if (!cur) return;
      if (t.closest('[data-ex-cedit]')) { customerForm({ customer: cur }); return; }
      if (t.closest('[data-ex-new-order]')) { orderForm({ customerId: cur.id }); return; }
      if (t.closest('[data-ex-new-promise]')) { promiseForm({ customerId: cur.id }); return; }
      const om = t.closest('[data-ex-omenu]'); if (om) { openOrderMenu(om.dataset.exOmenu); return; }
      const ivb = t.closest('[data-ex-inv]'); if (ivb && !t.closest('[data-ex-pmenu],[data-ex-done],[data-ex-undone],[data-ex-wa]')) { openInvoice(ivb.dataset.exInv); return; }
      if (t.closest('[data-ex-cdel]')) {
        const ok = await ctx.showDialog({ title: 'حذف مشتری', message: '«' + cur.name + '» با همه‌ی سفارش‌ها و قول‌هایش برای همیشه حذف شود؟', buttons: [{ label: 'انصراف', value: false }, { label: 'حذف', value: true, kind: 'btn-danger' }] });
        if (!ok) return;
        try {
          await Backend.expo.deleteCustomer(cur.id);
          st.customers = st.customers.filter((x) => x.id !== cur.id); st.orders = st.orders.filter((x) => String(x.customerId) !== String(cur.id)); st.promises = st.promises.filter((x) => String(x.customerId) !== String(cur.id));
          st.cur = null; ctx.showScreen('customers'); toast('مشتری حذف شد');
        } catch (er) { fail(er); }
        return;
      }
      onTodayClick(e);
    });
    const cl = $('cu-list'); if (cl) cl.addEventListener('click', (e) => { const b = e.target.closest('[data-ex-open]'); if (b) openCustomer(b.dataset.exOpen); });
    const cs = $('cu-search'); if (cs) cs.addEventListener('input', () => { st.q = cs.value; paintCustomers(); });
    const ca = $('btn-cu-add'); if (ca) ca.addEventListener('click', () => customerForm({}));
    const sl = $('sales-list'); if (sl) sl.addEventListener('click', (e) => {
      const nc = e.target.closest('[data-ex-ncust]'); if (nc) { orderForm({ customerId: nc.dataset.exNcust }); return; }
      const oc = e.target.closest('[data-ex-ocust]'); if (oc) { openCustomer(oc.dataset.exOcust); return; }
      const b = e.target.closest('[data-ex-inv]'); if (b) openInvoice(b.dataset.exInv);
    });
    const ssr = $('sales-search'); if (ssr) ssr.addEventListener('input', () => { st.sq = ssr.value; paintSales(); });
    const sf = $('sales-filters'); if (sf) sf.addEventListener('click', (e) => { const b = e.target.closest('[data-ex-sf]'); if (b) { st.salesFilter = b.dataset.exSf; paintSales(); } });
    const sa = $('btn-sale-add'); if (sa) sa.addEventListener('click', () => orderForm({}));
    const wq = $('hm2-want'); if (wq) wq.addEventListener('click', (e) => { const b = e.target.closest('[data-ex-quick]'); if (b) quickEntry(b.dataset.exQuick); });
  }

  /* هر بار صفحه‌ای باز می‌شود (از app.js صدا زده می‌شود) */
  async function show(name) {
    try { await load(); } catch (e) { fail(e); return; }
    if (name === 'customers') paintCustomers();
    else if (name === 'customer') paintCustomer();
    else if (name === 'sales') paintSales();
  }

  return { init, load, reset, show, openArchive, resetSalesMode, badge, todayHtml, customerForm, orderForm, promiseForm, quickEntry, openInvoice, alertsSheet, sofa: sofaSvg, st: () => st };
})();
if (typeof globalThis !== 'undefined') globalThis.ExpoUI = ExpoUI;
