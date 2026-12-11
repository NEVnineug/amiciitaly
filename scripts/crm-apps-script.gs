/**
 * Amici Italy — CRM для адмінпанелі (Google Apps Script + Google Таблиця).
 *
 * Що робить:
 *  • приймає заявки з сайту (замовлення, «купити в 1 клік», дзвінок, подарунок, «повідомити про наявність», відгук),
 *    покинуті кошики з номером телефону та пошукові запити без результатів — і записує їх у таблицю;
 *  • віддає дані адмінпанелі лише за персональним ключем і з урахуванням ролі:
 *      власник — усе, включно із закупівельними цінами, собівартістю та прибутком;
 *      працівник — заявки для роботи (за останні 45 днів і всі незакриті), без закупівель, собівартості й прибутку;
 *  • зберігає статуси заявок, нотатки, хто й коли обробив; ключі доступу працівників (власник видає й відкликає);
 *  • надсилає заявки в Telegram, щоранку — звіт власнику; SMS через TurboSMS (за бажанням).
 *
 * Встановлення (≈5 хвилин):
 *  1. Створіть Google Таблицю → Розширення → Apps Script, вставте цей код замість наявного.
 *  2. Змініть SECRET на свій довгий випадковий ключ — це ключ власника.
 *  3. Угорі редактора оберіть функцію setup і натисніть «Виконати» — Google попросить дозволи; погодьтеся.
 *     (Створяться аркуші та щоденний звіт о 9:00. Часовий пояс: Налаштування проєкту → Europe/Kyiv.)
 *  4. Розгорнути → Нове розгортання → тип «Вебзастосунок»: «Виконувати як: я», «Доступ: усі». Скопіюйте URL (…/exec).
 *  5. В адмінпанелі: Налаштування → «Підключити CRM»: вставте URL і SECRET.
 * Після змін у коді: Розгорнути → Керування розгортаннями → редагувати → «Нова версія» (URL не зміниться).
 */
const SECRET = 'ЗАМІНІТЬ-НА-СВІЙ-КЛЮЧ';
const NOTIFY_EMAIL = ''; // необовʼязково: пошта для копії кожної заявки

const SH = {
  leads: ['Заявки', ['Дата', 'Тип', 'Номер', 'Імʼя', 'Телефон', 'Сума, ₴', 'Товари', 'Текст заявки', 'Статус', 'Оновлено', 'Хто', 'Нотатка', 'Перша реакція', 'ID', 'JSON', 'Собівартість, ₴', 'COST']],
  carts: ['Кошики', ['Оновлено', 'Телефон', 'Імʼя', 'Сума, ₴', 'Товари', 'Статус', 'Хто', 'ID', 'JSON', 'Створено']],
  search: ['Пошук без результатів', ['Дата', 'Запит']],
  users: ['Доступи', ['ID', 'Імʼя', 'Роль', 'Ключ (хеш)', 'Активний', 'Створено']],
  costs: ['Собівартість', ['ID товару', 'Артикул', 'Назва', 'Закупівля', 'Валюта', 'Націнка, %', 'Оновлено']],
  reminders: ['Нагадування', ['Дата', 'Телефон', 'Категорія', 'Хто']],
};
const TYPES = { order: 'Замовлення', quick: 'Купити в 1 клік', callback: 'Зворотний дзвінок', gift: 'Підбір подарунка', notify: 'Повідомити про наявність', review: 'Відгук' };
const STATUS = { new: 'Нова', work: 'В роботі', confirmed: 'Підтверджена', shipped: 'Відправлена', done: 'Виконана', cancelled: 'Скасована', waiting: 'Очікує', notified: 'Повідомлено', contacted: 'Звʼязалися', recovered: 'Відновлено', lost: 'Втрачено' };
const ST_CODE = Object.keys(STATUS).reduce(function (m, k) { m[STATUS[k]] = k; return m; }, {});
const STAFF_DAYS = 45;
const DEFAULT_SECRET = 'ЗАМІНІТЬ-НА-СВІЙ-КЛЮЧ';

/* ---------- helpers ---------- */
function sheet_(k) {
  const d = SH[k]; const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(d[0]);
  if (!sh) { sh = ss.insertSheet(d[0]); sh.appendRow(d[1]); sh.setFrozenRows(1); }
  return sh;
}
function rows_(k) { const v = sheet_(k).getDataRange().getValues(); v.shift(); return v.map(function (r, i) { return { r: r, row: i + 2 }; }); }
function col_(k, name) { return SH[k][1].indexOf(name); }
function setRow_(k, row, r) { sheet_(k).getRange(row, 1, 1, r.length).setValues([r]); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function num_(v) { const n = parseFloat(String(v === undefined || v === null ? '' : v).replace(',', '.').replace(/\s/g, '')); return isNaN(n) ? 0 : n; }
function digits_(s) { return String(s || '').replace(/\D/g, '').slice(-9); }
function hash_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function json_(s, d) { try { return JSON.parse(s); } catch (e) { return d; } }
function settings_() { return json_(PropertiesService.getScriptProperties().getProperty('settings') || '{}', {}); }
function saveSettings_(s) { PropertiesService.getScriptProperties().setProperty('settings', JSON.stringify(s)); }
function str_(v) { return v instanceof Date ? v.toISOString() : String(v === undefined || v === null ? '' : v); }

/* ---------- entry points ---------- */
function doGet() { return out_({ ok: true, service: 'amici-crm' }); }
function doPost(e) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = JSON.parse(e.postData.contents);
    return out_(p.action ? admin_(p) : ingest_(p));
  } catch (err) { return out_({ error: String(err && err.message || err) }); }
  finally { lock.releaseLock(); }
}

/* ---------- from the site ---------- */
function ingest_(p) {
  const now = new Date();
  if (p.type === 'search') { const q = String(p.q || '').trim().slice(0, 80); if (q.length >= 2) sheet_('search').appendRow([now, q]); return { ok: true }; }
  if (p.type === 'cart') return cart_(p, now);
  if (!TYPES[p.type]) return { error: 'unknown type' };
  const isOrder = p.type === 'order' || p.type === 'quick';
  const items = (p.items || []).map(function (i) { return i.name + ' × ' + i.qty; }).join('\n') || (p.product ? p.product.name : '');
  const sum = p.total || (p.product && isOrder ? p.product.price : '') || '';
  let costSum = '', costMap = '';
  if (isOrder) { const c = costSnapshot_(p); if (c) { costSum = Math.round(c.sum * 100) / 100; costMap = JSON.stringify(c.map); } }
  sheet_('leads').appendRow([new Date(p.created || now), TYPES[p.type], p.number || '', p.name || '', "'" + (p.phone || ''), sum, items, p.text || '',
    STATUS[p.type === 'notify' ? 'waiting' : 'new'], '', '', '', '', Utilities.getUuid(), JSON.stringify(p), costSum, costMap]);
  if (isOrder) recoverCart_(p, now);
  tgSend_(p.text || (TYPES[p.type] + ' ' + (p.number || '')), 'leads');
  if (NOTIFY_EMAIL) MailApp.sendEmail(NOTIFY_EMAIL, String(p.text || 'Нова заявка').split('\n')[0], p.text || JSON.stringify(p, null, 2));
  return { ok: true };
}

function cart_(p, now) {
  if (!p.cartId || digits_(p.phone).length < 9 || !(p.items || []).length) return { ok: false };
  const ix = col_('carts', 'ID'); const found = rows_('carts').filter(function (x) { return String(x.r[ix]) === String(p.cartId); })[0];
  const items = (p.items || []).map(function (i) { return i.name + ' × ' + i.qty; }).join('\n');
  const status = found ? found.r[col_('carts', 'Статус')] : STATUS.new;
  if (found && (status === STATUS.recovered)) return { ok: true };
  const r = [now, "'" + p.phone, p.name || '', p.total || '', items, status, found ? found.r[6] : '', String(p.cartId), JSON.stringify(p), found ? found.r[9] : now];
  if (found) setRow_('carts', found.row, r); else sheet_('carts').appendRow(r);
  return { ok: true };
}
function recoverCart_(p, now) {
  const ph = digits_(p.phone); const st = col_('carts', 'Статус');
  rows_('carts').forEach(function (x) {
    const same = p.cartId && String(x.r[7]) === String(p.cartId);
    const samePhone = ph && digits_(x.r[1]) === ph && (now - new Date(x.r[0])) < 7 * 864e5;
    if ((same || samePhone) && (x.r[st] === STATUS.new || x.r[st] === STATUS.contacted)) { x.r[st] = STATUS.recovered; x.r[0] = now; setRow_('carts', x.row, x.r.map(function (v, i) { return i === 1 ? "'" + str_(v).replace(/^'/, '') : v; })); }
  });
}

/* ---------- costs (owner-only data) ---------- */
function costsMap_() {
  const m = {}; rows_('costs').forEach(function (x) { const id = String(x.r[0]).trim(); if (!id) return; m[id] = { sku: str_(x.r[1]), name: str_(x.r[2]), cost: num_(x.r[3]), cur: String(x.r[4]).toUpperCase() === 'UAH' ? 'UAH' : 'EUR', markup: x.r[5] === '' ? null : num_(x.r[5]) }; });
  return m;
}
function rate_() { const s = settings_(); return num_(s.eurRate) || (nbuRate_() || {}).rate || 0; }
function costSnapshot_(p) {
  const costs = costsMap_(); const rate = rate_(); const items = (p.items && p.items.length) ? p.items : (p.product ? [{ id: p.product.id, qty: 1, price: p.product.price }] : []);
  const map = {}; let sum = 0, any = false;
  items.forEach(function (i) { const c = costs[String(i.id)]; if (!c || !c.cost) return; const unit = c.cur === 'UAH' ? c.cost : c.cost * rate; if (!unit) return; map[i.id] = Math.round(unit * 100) / 100; sum += unit * (+i.qty || 1); any = true; });
  return any ? { sum: sum, map: map } : null;
}
function nbuRate_(force) {
  const cache = CacheService.getScriptCache(); const c = !force && cache.get('nbu'); if (c) return JSON.parse(c);
  try {
    const r = UrlFetchApp.fetch('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&json', { muteHttpExceptions: true });
    const j = JSON.parse(r.getContentText())[0]; const v = { rate: j.rate, date: j.exchangedate };
    cache.put('nbu', JSON.stringify(v), 6 * 3600); return v;
  } catch (e) { return null; }
}

/* ---------- auth ---------- */
function who_(key) {
  if (!key) return null;
  if (SECRET !== DEFAULT_SECRET && key === SECRET) return { id: 'owner', name: 'Власник', role: 'owner' };
  const h = hash_(String(key));
  const u = rows_('users').filter(function (x) { return x.r[3] === h && String(x.r[4]) !== 'ні'; })[0];
  return u ? { id: String(u.r[0]), name: str_(u.r[1]), role: u.r[2] === 'owner' || u.r[2] === 'Власник' ? 'owner' : 'staff' } : null;
}

/* ---------- admin panel API ---------- */
function admin_(p) {
  const me = who_(p.key); if (!me) return { error: 'forbidden' };
  const owner = me.role === 'owner';
  const ownerOnly = { users: 1, userAdd: 1, userSet: 1, settingsSave: 1, costsSave: 1, nbu: 1, tgChats: 1, tgTest: 1, report: 1 };
  if (ownerOnly[p.action] && !owner) return { error: 'owner only' };
  switch (p.action) {
    case 'me': return { me: me };
    case 'data': return data_(me);
    case 'status': return setStatus_(me, p);
    case 'reminded': (p.list || []).forEach(function (x) { sheet_('reminders').appendRow([new Date(), "'" + x.phone, x.cat, me.name]); }); return { ok: true };
    case 'hideSearch': { const s = settings_(); s.hiddenSearch = (s.hiddenSearch || []).concat([String(p.q).toLowerCase()]).slice(-300); saveSettings_(s); return { ok: true }; }
    case 'sms': return sms_(p);
    case 'users': return { users: users_() };
    case 'userAdd': return userAdd_(p);
    case 'userSet': return userSet_(p);
    case 'settingsSave': return { settings: settingsSave_(p.patch || {}) };
    case 'costsSave': return costsSave_(p.rows || []);
    case 'nbu': return { nbu: nbuRate_(true) };
    case 'tgChats': return tgChats_();
    case 'tgTest': return { ok: tgSend_('✅ Amici Italy: тестове повідомлення з адмінпанелі', p.kind || 'leads') > 0 };
    case 'report': return { ok: dailyReport() > 0 };
  }
  return { error: 'unknown action' };
}

function leadOut_(x, owner) {
  const L = SH.leads[1]; const r = x.r; const p = json_(r[L.indexOf('JSON')], null); if (!p) return null;
  p.id = str_(r[L.indexOf('ID')]) || 'row' + x.row;
  p.status = ST_CODE[r[L.indexOf('Статус')]] || 'new';
  p.updated = str_(r[L.indexOf('Оновлено')]); p.who = str_(r[L.indexOf('Хто')]); p.note = str_(r[L.indexOf('Нотатка')]); p.firstAt = str_(r[L.indexOf('Перша реакція')]);
  p.created = p.created || str_(r[0]);
  if (owner) { const c = r[L.indexOf('Собівартість, ₴')]; if (c !== '') { p.cost = num_(c); p.costMap = json_(r[L.indexOf('COST')], {}); } }
  return p;
}
function data_(me) {
  const owner = me.role === 'owner'; const now = new Date(); const since = new Date(now - STAFF_DAYS * 864e5);
  const open = { new: 1, work: 1, confirmed: 1, shipped: 1, waiting: 1, contacted: 1 };
  let leads = rows_('leads').map(function (x) { return leadOut_(x, owner); }).filter(Boolean);
  if (!owner) leads = leads.filter(function (l) { return open[l.status] || new Date(l.created) >= since; });
  let carts = rows_('carts').map(function (x) { const p = json_(x.r[8], {}); return { id: str_(x.r[7]), kind: 'cart', type: 'cart', created: str_(x.r[9] || x.r[0]), updated: str_(x.r[0]), phone: p.phone, name: p.name, items: p.items || [], total: num_(x.r[3]), status: ST_CODE[x.r[5]] || 'new', who: str_(x.r[6]) }; });
  if (!owner) carts = carts.filter(function (c) { return open[c.status] || new Date(c.updated) >= since; });
  const s = settings_(); const hidden = {}; (s.hiddenSearch || []).forEach(function (q) { hidden[q] = 1; });
  const agg = {}; const s90 = new Date(now - 90 * 864e5);
  rows_('search').forEach(function (x) { const d = new Date(x.r[0]); if (d < s90) return; const q = String(x.r[1]).trim().toLowerCase(); if (!q || hidden[q]) return; const a = agg[q] || (agg[q] = { q: q, n: 0, n7: 0, last: '' }); a.n++; if (now - d < 7 * 864e5) a.n7++; if (!a.last || d > new Date(a.last)) a.last = d.toISOString(); });
  const searches = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 150);
  const reminders = rows_('reminders').map(function (x) { return { date: str_(x.r[0]), phone: str_(x.r[1]).replace(/^'/, ''), cat: str_(x.r[2]) }; });
  const out = { me: me, leads: leads, carts: carts, searches: searches, reminders: reminders, settings: settingsOut_(owner) };
  if (owner) { out.costs = costsMap_(); out.nbu = nbuRate_(); }
  return out;
}
function setStatus_(me, p) {
  const k = p.kind === 'cart' ? 'carts' : 'leads'; const ids = {}; (p.ids || []).forEach(function (i) { ids[String(i)] = 1; });
  if (!STATUS[p.status] && p.note === undefined) return { error: 'bad status' };
  const L = SH[k][1]; const idC = L.indexOf('ID'), stC = L.indexOf('Статус'), upC = k === 'leads' ? L.indexOf('Оновлено') : 0, whoC = L.indexOf('Хто');
  let n = 0; const now = new Date();
  rows_(k).forEach(function (x) {
    const id = str_(x.r[idC]) || 'row' + x.row; if (!ids[id]) return;
    if (STATUS[p.status]) { if (k === 'leads' && !x.r[L.indexOf('Перша реакція')] && x.r[stC] !== STATUS[p.status]) x.r[L.indexOf('Перша реакція')] = now; x.r[stC] = STATUS[p.status]; }
    if (k === 'leads' && p.note !== undefined) x.r[L.indexOf('Нотатка')] = String(p.note).slice(0, 2000);
    x.r[upC] = now; x.r[whoC] = me.name;
    const ph = k === 'leads' ? L.indexOf('Телефон') : 1; x.r[ph] = "'" + str_(x.r[ph]).replace(/^'/, '');
    setRow_(k, x.row, x.r); n++;
  });
  return { ok: true, updated: n };
}

/* ---------- users ---------- */
function users_() { return rows_('users').map(function (x) { return { id: str_(x.r[0]), name: str_(x.r[1]), role: x.r[2] === 'owner' || x.r[2] === 'Власник' ? 'owner' : 'staff', active: String(x.r[4]) !== 'ні', created: str_(x.r[5]) }; }); }
function userAdd_(p) {
  const name = String(p.name || '').trim().slice(0, 60); if (!name) return { error: 'name required' };
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40); const id = 'u' + Date.now().toString(36);
  sheet_('users').appendRow([id, name, p.role === 'owner' ? 'Власник' : 'Працівник', hash_(key), 'так', new Date()]);
  return { key: key, user: { id: id, name: name, role: p.role === 'owner' ? 'owner' : 'staff', active: true } };
}
function userSet_(p) {
  const x = rows_('users').filter(function (u) { return str_(u.r[0]) === String(p.id); })[0]; if (!x) return { error: 'not found' };
  if (p.active !== undefined) x.r[4] = p.active ? 'так' : 'ні';
  if (p.role) x.r[2] = p.role === 'owner' ? 'Власник' : 'Працівник';
  if (p.name) x.r[1] = String(p.name).slice(0, 60);
  setRow_('users', x.row, x.r); return { ok: true };
}

/* ---------- settings ---------- */
const PUBLIC_KEYS = ['templates', 'remind', 'hiddenSearch'];
const OWNER_KEYS = ['eurRate', 'eurRateDate', 'markup', 'rounding', 'lastRecalcRate', 'tgChats', 'smsSender', 'reportHour'];
function settingsOut_(owner) {
  const s = settings_(); const o = {};
  PUBLIC_KEYS.forEach(function (k) { if (s[k] !== undefined) o[k] = s[k]; });
  o.smsSet = !!s.smsToken;
  if (owner) { OWNER_KEYS.forEach(function (k) { if (s[k] !== undefined) o[k] = s[k]; }); o.tgSet = !!s.tgToken; }
  return o;
}
function settingsSave_(patch) {
  const s = settings_();
  PUBLIC_KEYS.concat(OWNER_KEYS).forEach(function (k) { if (patch[k] !== undefined) s[k] = patch[k]; });
  ['tgToken', 'smsToken'].forEach(function (k) { if (patch[k] === '') delete s[k]; else if (patch[k]) s[k] = String(patch[k]).trim(); });
  saveSettings_(s); return settingsOut_(true);
}
function costsSave_(list) {
  const sh = sheet_('costs'); const idx = {}; rows_('costs').forEach(function (x) { idx[String(x.r[0]).trim()] = x; });
  const now = new Date(); let n = 0;
  list.forEach(function (c) {
    const id = String(c.id).trim(); if (!id) return;
    const r = [id, c.sku || '', c.name || '', c.cost === null || c.cost === '' ? '' : num_(c.cost), c.cur === 'UAH' ? 'UAH' : 'EUR', c.markup === null || c.markup === '' || c.markup === undefined ? '' : num_(c.markup), now];
    if (idx[id]) setRow_('costs', idx[id].row, r); else sh.appendRow(r); n++;
  });
  return { ok: true, saved: n, costs: costsMap_() };
}

/* ---------- messages ---------- */
function sms_(p) {
  const s = settings_(); if (!s.smsToken) return { error: 'SMS не налаштовано' };
  const rec = (p.phones || []).map(function (x) { const d = String(x).replace(/\D/g, ''); return d.length === 9 ? '380' + d : d.length === 10 && d[0] === '0' ? '38' + d : d; }).filter(function (d) { return /^380\d{9}$/.test(d); });
  if (!rec.length || !p.text) return { error: 'немає отримувачів' };
  const r = UrlFetchApp.fetch('https://api.turbosms.ua/message/send.json', { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + s.smsToken }, payload: JSON.stringify({ recipients: rec, sms: { sender: s.smsSender || 'Amici', text: String(p.text).slice(0, 600) } }), muteHttpExceptions: true });
  const j = json_(r.getContentText(), {}); const ok = r.getResponseCode() === 200 && (j.response_code === 800 || j.response_code === 0 || j.response_status === 'SUCCESS_MESSAGE_ACCEPTED' || j.response_status === 'OK');
  return ok ? { ok: true, sent: rec.length } : { error: 'TurboSMS: ' + (j.response_status || r.getResponseCode()) };
}
function tgSend_(text, kind) {
  const s = settings_(); if (!s.tgToken) return 0; let n = 0;
  (s.tgChats || []).filter(function (c) { return kind === 'report' ? c.report : c.leads; }).forEach(function (c) {
    const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + s.tgToken + '/sendMessage', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ chat_id: c.id, text: String(text).slice(0, 4000), disable_web_page_preview: true }), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) n++;
  });
  return n;
}
function tgChats_() {
  const s = settings_(); if (!s.tgToken) return { error: 'Спершу збережіть токен бота' };
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + s.tgToken + '/getUpdates', { muteHttpExceptions: true }); const j = json_(r.getContentText(), {});
  if (!j.ok) return { error: 'Telegram: ' + (j.description || r.getResponseCode()) };
  const seen = {}; const chats = [];
  (j.result || []).forEach(function (u) { const m = u.message || u.channel_post || u.my_chat_member; const c = m && m.chat; if (!c || seen[c.id]) return; seen[c.id] = 1; chats.push({ id: c.id, name: c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || String(c.id) }); });
  return { chats: chats };
}

/* ---------- daily report (owner) ---------- */
function dailyReport() {
  const tz = Session.getScriptTimeZone(); const now = new Date(); const day = Utilities.formatDate(new Date(now - 864e5), tz, 'yyyy-MM-dd');
  const leads = rows_('leads').map(function (x) { return leadOut_(x, true); }).filter(Boolean);
  const y = leads.filter(function (l) { return Utilities.formatDate(new Date(l.created), tz, 'yyyy-MM-dd') === day; });
  const orders = y.filter(function (l) { return (l.type === 'order' || l.type === 'quick') && l.status !== 'cancelled'; });
  const sum = orders.reduce(function (s, o) { return s + num_(o.total || (o.product && o.product.price)); }, 0);
  const costed = orders.filter(function (o) { return o.cost; }); const cost = costed.reduce(function (s, o) { return s + o.cost; }, 0);
  const costedSum = costed.reduce(function (s, o) { return s + num_(o.total || (o.product && o.product.price)); }, 0);
  const open = leads.filter(function (l) { return l.status === 'new'; }).length;
  const carts = rows_('carts').filter(function (x) { return Utilities.formatDate(new Date(x.r[9] || x.r[0]), tz, 'yyyy-MM-dd') === day && x.r[5] !== STATUS.recovered; }).length;
  const f = function (n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₴'; };
  const L = ['📊 Amici Italy — підсумок за ' + Utilities.formatDate(new Date(now - 864e5), tz, 'dd.MM.yyyy'), '',
    'Замовлень: ' + orders.length + (orders.length ? ' на ' + f(sum) + ' (середній чек ' + f(sum / orders.length) + ')' : '')];
  if (costed.length) L.push('Валовий прибуток: ' + f(costedSum - cost) + ' (маржа ' + Math.round((costedSum - cost) / costedSum * 100) + '%' + (costed.length < orders.length ? ', за ' + costed.length + ' з ' + orders.length + ' замовлень із відомою собівартістю' : '') + ')');
  L.push('Усі заявки: ' + y.length, 'Покинуті кошики з телефоном: ' + carts, 'Необроблені заявки зараз: ' + open);
  return tgSend_(L.join('\n'), 'report');
}

/* ---------- one-time setup ---------- */
function setup() {
  Object.keys(SH).forEach(sheet_);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyReport') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyReport').timeBased().everyDays(1).atHour(9).create();
  nbuRate_(true);
}
