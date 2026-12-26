/* پشتیبان‌گیری — منطق خالص (بدون DOM/دیتابیس؛ قابل تست): فایل‌ها و مشتری‌ها → ردیف‌ها و متن قابل کپی */
const BackupCore = (() => {
  const U = Utils, L = ListingsCore, C = ClientsCore;
  const dateOf = (iso) => (iso ? U.faDateShort(iso) : '');
  const num = (v) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? '' : Number(v));
  const txt = (v) => (v === null || v === undefined ? '' : String(v));
  const floorCell = (f) => (f === null || f === undefined ? '' : f === 0 ? 'همکف' : f < 0 ? 'زیرزمین' : Number(f));
  const byNewest = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

  const LISTING_HEAD = ['ردیف', 'نوع', 'محله', 'متراژ', 'طبقه', 'سن بنا (سال)', 'قیمت فروش (تومان)', 'رهن (تومان)', 'اجاره‌ی ماهانه (تومان)', 'وضعیت', 'ویژگی‌ها', 'نام مالک', 'شماره‌ی مالک', 'آدرس دقیق', 'همکاری باز', 'تاریخ ثبت'];
  const CLIENT_HEAD = ['ردیف', 'نام', 'شماره', 'قصد', 'حداکثر بودجه‌ی خرید (تومان)', 'حداکثر اجاره (تومان)', 'محله‌ها', 'حداقل متراژ', 'حداکثر متراژ', 'موارد مهم', 'مرحله', 'تاریخ پیگیری بعدی', 'دلیل از دست رفتن', 'تاریخ ثبت'];

  function listingRows(listings) {
    return (listings || []).slice().sort(byNewest).map((l, i) => [
      i + 1, (L.TYPES[l.type] || {}).label || txt(l.type), txt(l.area), num(l.size), floorCell(l.floor), num(l.age),
      num(l.price), num(l.deposit), num(l.rentMonthly), L.STATUSES[l.status] || txt(l.status), txt(l.features),
      txt(l.ownerName), txt(l.ownerPhone), txt(l.address), l.collabOpen ? 'بله' : '', dateOf(l.createdAt)
    ]);
  }
  function clientRows(clients) {
    return (clients || []).slice().sort(byNewest).map((c, i) => [
      i + 1, txt(c.name), txt(c.phone), C.INTENTS[c.intent] || txt(c.intent), num(c.budgetMax), num(c.rentMax), txt(c.areas),
      num(c.minSize), num(c.maxSize), txt(c.mustHaves), C.stageLabel(c.stage), c.nextFollowupDate ? dateOf(c.nextFollowupDate) : '',
      c.lostReason ? (C.LOST_REASONS[c.lostReason] || txt(c.lostReason)) : '', dateOf(c.createdAt)
    ]);
  }
  function buildSheets(listings, clients) {
    return [
      { name: 'فایل‌ها', rows: [LISTING_HEAD].concat(listingRows(listings)), widths: [6, 14, 22, 8, 9, 10, 18, 16, 18, 10, 30, 16, 14, 26, 10, 12] },
      { name: 'مشتری‌ها', rows: [CLIENT_HEAD].concat(clientRows(clients)), widths: [6, 18, 14, 14, 20, 16, 24, 10, 10, 26, 14, 14, 16, 12] }
    ];
  }
  /* ---------- پشتیبان دفتر فروش: مشتری‌ها، فاکتورها، پرداخت‌ها و قول‌ها ---------- */
  const EX = () => (typeof ExpoCore !== 'undefined' ? ExpoCore : require('./expo-core.js'));
  function buildExpoSheets(customers, orders, promises) {
    const E = EX(), cname = {};
    (customers || []).forEach((c) => { cname[String(c.id)] = c.name; });
    const custRows = (customers || []).slice().sort(byNewest).map((c, i) => [i + 1, txt(c.name), txt(c.phone), txt(c.notes), dateOf(c.createdAt)]);
    const ords = (orders || []).slice().sort(byNewest);
    const ordRows = ords.map((o, i) => {
      const tot = o.totalAmount, paid = E.orderPaid(o), eff = E.effectiveDelivery(o);
      return [i + 1, txt(cname[String(o.customerId)]), txt(o.invoiceNo), dateOf(o.orderDate || o.createdAt), eff ? dateOf(eff) : '', E.itemsSummary(o.items || []) || txt(o.title), num(tot), num(paid), tot == null ? '' : Math.max(0, tot - paid), o.deliveredAt ? 'تحویل شد' : ''];
    });
    const payRows = [];
    ords.forEach((o) => (o.payments || []).forEach((p) => payRows.push([txt(o.invoiceNo), txt(cname[String(o.customerId)]), (E.PAY_KINDS || {})[p.kind] || txt(p.kind), num(p.amount), p.dueDate ? dateOf(p.dueDate) : '', p.paid ? 'پرداخت شد' : 'پرداخت‌نشده', txt(p.ref)])));
    const prRows = (promises || []).slice().sort(byNewest).map((p) => [txt(cname[String(p.customerId)]), txt(p.text), dateOf(p.dueDate), p.doneAt ? 'انجام شد' : '']);
    return [
      { name: 'مشتری‌ها', rows: [['ردیف', 'نام', 'موبایل', 'یادداشت', 'تاریخ ثبت']].concat(custRows) },
      { name: 'فاکتورها', rows: [['ردیف', 'مشتری', 'شماره‌ی فاکتور', 'تاریخ ثبت', 'تاریخ تحویل', 'اقلام', 'مبلغ کل', 'پرداخت‌شده', 'مانده', 'وضعیت']].concat(ordRows) },
      { name: 'پرداخت‌ها', rows: [['فاکتور', 'مشتری', 'نوع', 'مبلغ', 'تاریخ', 'وضعیت', 'شماره‌ی چک']].concat(payRows) },
      { name: 'قول‌ها', rows: [['مشتری', 'متن', 'تاریخ', 'وضعیت']].concat(prRows) }
    ];
  }
  /* متن قابل کپی: هر برگه با تیتر «# نام» و ستون‌های جدا با تب (تب و خط‌جدید داخل خانه‌ها به فاصله تبدیل می‌شود) */
  function toText(sheets) {
    const cell = (v) => txt(v).replace(/[\t\r\n]+/g, ' ');
    return (sheets || []).map((sh) => '# ' + sh.name + '\n' + sh.rows.map((r) => r.map(cell).join('\t')).join('\n')).join('\n\n');
  }
  /* نام فایل با تاریخ شمسی لاتین: MobleMa-backup-1405-09-15 */
  function filename(now) {
    const fa = U.faDateShort((now || new Date()).toISOString());
    const latin = fa.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\//g, '-');
    return 'MobleMa-backup-' + latin;
  }
  return { LISTING_HEAD, CLIENT_HEAD, buildSheets, buildExpoSheets, toText, filename };
})();

if (typeof globalThis !== 'undefined') globalThis.BackupCore = BackupCore;
if (typeof module !== 'undefined' && module.exports) module.exports = BackupCore;
