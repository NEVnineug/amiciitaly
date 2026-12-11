/*
 * Amici Italy — налаштування прийому заявок.
 *
 * LEAD_ENDPOINT — URL, на який сайт надсилає POST-запит (JSON) з кожною заявкою:
 * замовлення, «купити в 1 клік», «передзвоніть мені», підбір подарунка, «повідомити про наявність», відгук.
 * Підходить будь-який обробник форм: Google Apps Script (запис у Google Таблицю), Formspree, Web3Forms,
 * власний webhook, CRM (KeyCRM, SalesDrive), Telegram-бот через проксі тощо.
 *
 * Поки LEAD_ENDPOINT порожній, сайт після заповнення форми пропонує клієнту надіслати вже сформовану
 * заявку в WhatsApp / Viber / Telegram або зателефонувати — тож жодна заявка не губиться.
 */
window.AMICI_CONFIG = {
  LEAD_ENDPOINT: '',
  LEAD_HEADERS: { 'Content-Type': 'application/json' },
  EVENTS: false, // true — також надсилати в CRM покинуті кошики з телефоном і пошукові запити без результатів
  PHONE: '+380502293034',
  PHONE_LABEL: '+38 050 229 30 34',
  WHATSAPP: '380502293034',
  VIBER: '+380502293034',
  TELEGRAM: 'https://t.me/+380502293034',
  FREE_SHIPPING: 3000,
  MIN_ORDER: 500,
};
