/**
 * Amici Italy — приймач заявок для Google Таблиці (Google Apps Script).
 *
 * Що робить:
 *  • doPost — сайт надсилає кожну заявку (замовлення, «купити в 1 клік», дзвінок, подарунок,
 *    «повідомити про наявність», відгук), і вона додається рядком у аркуш «Заявки»;
 *  • doGet  — адмінпанель (вкладка «Аналітика») читає заявки, лише якщо передано правильний ключ SECRET.
 *
 * Встановлення:
 *  1. Створіть Google Таблицю → Розширення → Apps Script, вставте цей код замість наявного.
 *  2. Змініть SECRET на свій довгий випадковий ключ (його ж введете в адмінпанелі).
 *     За бажанням вкажіть NOTIFY_EMAIL — на цю пошту приходитиме кожна заявка.
 *  3. Розгорнути → Нове розгортання → тип «Вебзастосунок»: «Виконувати як: я», «Доступ: усі».
 *  4. Скопіюйте URL вебзастосунку (…/exec) і вставте його в адмінпанелі на вкладці «Аналітика».
 */
const SECRET = 'ЗАМІНІТЬ-НА-СВІЙ-КЛЮЧ';
const NOTIFY_EMAIL = '';
const SHEET = 'Заявки';
const HEAD = ['Дата', 'Тип', 'Номер', 'Імʼя', 'Телефон', 'Сума, ₴', 'Товари', 'Текст заявки', 'JSON'];
const TYPES = { order: 'Замовлення', quick: 'Купити в 1 клік', callback: 'Зворотний дзвінок', gift: 'Підбір подарунка', notify: 'Повідомити про наявність', review: 'Відгук' };

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) { sh = ss.insertSheet(SHEET); sh.appendRow(HEAD); sh.setFrozenRows(1); }
  return sh;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const p = JSON.parse(e.postData.contents);
    const items = (p.items || []).map(function (i) { return i.name + ' × ' + i.qty; }).join('\n') || (p.product ? p.product.name : '');
    const sum = p.total || (p.product && (p.type === 'quick' || p.type === 'order') ? p.product.price : '') || '';
    sheet_().appendRow([new Date(p.created || Date.now()), TYPES[p.type] || p.type, p.number || '', p.name || '', "'" + (p.phone || ''), sum, items, p.text || '', JSON.stringify(p)]);
    if (NOTIFY_EMAIL) MailApp.sendEmail(NOTIFY_EMAIL, String(p.text || 'Нова заявка').split('\n')[0], p.text || JSON.stringify(p, null, 2));
    return out_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  if (!e.parameter.key || e.parameter.key !== SECRET || SECRET === 'ЗАМІНІТЬ-НА-СВІЙ-КЛЮЧ') return out_({ error: 'forbidden' });
  const rows = sheet_().getDataRange().getValues();
  rows.shift();
  const col = HEAD.indexOf('JSON');
  const leads = [];
  rows.forEach(function (r) { try { leads.push(JSON.parse(r[col])); } catch (err) {} });
  return out_({ leads: leads });
}
