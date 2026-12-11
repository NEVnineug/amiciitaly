import { esc, url, asset, icon, SITE, BASE, money } from './util.mjs';
import { SITE_INFO as S } from './site.mjs';
import fs from 'node:fs';

// external (cacheable) logo files: inlining the SVG on 2000+ pages tripled their weight
export const logo = (cls = '', light = false) => `<a class="logo ${cls}" href="${url('/')}" aria-label="Amici Italy — на головну"><img class="logo-svg" src="${asset(light ? 'img/logo-light.svg' : 'img/logo.svg')}" alt="Amici Italy" width="864" height="586"></a>`;

export function head({ title, description = '', canonical = '/', ogImage = '', jsonld = [], noindex = false, preload = [] }) {
  const t = esc(title); const d = esc(description);
  return `<!DOCTYPE html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script>document.documentElement.classList.add('js')</script>
<title>${t}</title>
<meta name="description" content="${d}">
<link rel="canonical" href="${SITE}${canonical}">
${noindex ? '<meta name="robots" content="noindex, follow">' : ''}
<meta name="theme-color" content="#1e402f">
<meta property="og:type" content="website">
<meta property="og:locale" content="uk_UA">
<meta property="og:site_name" content="Amici Italy">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${SITE}${canonical}">
${ogImage ? `<meta property="og:image" content="${ogImage.startsWith('http') ? ogImage : SITE + ogImage}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${asset('img/favicon.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${asset('img/apple-touch-icon.png')}">
<link rel="preload" href="${asset('fonts/montserrat-normal-cyrillic.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${asset('fonts/cormorant-normal-cyrillic.woff2')}" as="font" type="font/woff2" crossorigin>
${preload.map(p => `<link rel="preload" as="image" href="${p}" fetchpriority="high">`).join('\n')}
<link rel="stylesheet" href="${asset('fonts.css')}">
<link rel="stylesheet" href="${asset('css/main.css')}?v=${BUILD_V}">
<meta name="amici-base" content="${BASE}">
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}
</head>`;
}
export const BUILD_V = Date.now().toString(36);

const promo = () => `<ul class="promo-rotator" role="list" aria-label="Умови магазину" data-rotator>
  <li class="is-on">${icon('truck')}<span>Безкоштовна доставка для оплачених замовлень <b>від ${S.freeShipping} ₴</b></span></li>
  <li>${icon('clock')}<span>Замовлення <b>до ${S.cutoff}</b> відправляємо в день покупки</span></li>
  <li>${icon('box')}<span>Мінімальне замовлення — <b>${S.minOrder} ₴</b></span></li>
</ul>`;

function megaFor(dept) {
  if (!dept.children?.length) return '';
  const groups = dept.children.map(c => `<div class="mega-group${c.children?.length ? ' has-sub' : ''}"><a href="${url(c.path)}">${c.thumb ? `<img src="${c.thumb}" alt="" width="36" height="36" loading="lazy">` : ''}<span>${esc(c.name)}</span>${c.children?.length ? icon('chevron-down') : ''}</a>${c.children?.length ? `<ul class="mega-sub">${c.children.map(s => `<li><a href="${url(s.path)}">${esc(s.name)}</a></li>`).join('')}</ul>` : ''}</div>`).join('');
  return `<div class="mega"><div class="wrap mega-inner"><div class="mega-cols">${groups}</div>
  <aside class="mega-aside"><span class="eyebrow">${esc(dept.name)}</span><p class="h3">${esc(dept.copy || '')}</p><p class="small muted">${dept.count} ${dept.countWord}</p><a class="btn btn-forest btn-sm mega-all" href="${url(dept.path)}">Усі товари розділу ${icon('arrow-right', 'ic-move')}</a></aside></div></div>`;
}

export function header(nav, current = '') {
  const items = nav.map(d => {
    const sale = d.path === '/aktsii/';
    return `<li class="nav-item"><a class="nav-link${sale ? ' is-sale' : ''}" href="${url(d.path)}"${current === d.path ? ' aria-current="page"' : ''}>${esc(d.name)}${d.children?.length ? icon('chevron-down') : ''}</a>${megaFor(d)}</li>`;
  }).join('');
  return `<a class="skip-link" href="#main">Перейти до основного вмісту</a>
<div class="topbar"><div class="wrap">${promo()}
  <nav class="topbar-links" aria-label="Інформація">
    <a href="${url('/oplata-i-dostavka/')}">Оплата і доставка</a>
    <a href="${url('/obmin-ta-povernennia/')}">Обмін та повернення</a>
    <a href="${url('/pro-nas/')}">Про нас</a>
    <a href="${url('/kontaktna-informatsiia/')}">Контакти</a>
    <span class="sep" aria-hidden="true"></span>
    <span class="topbar-hours">${icon('clock')} ${S.hours}</span>
  </nav></div></div>
<header class="header" data-header>
  <div class="wrap header-main">
    <button class="icon-btn burger" type="button" aria-label="Відкрити меню" aria-controls="menu-drawer" aria-expanded="false" data-open="menu-drawer">${icon('menu')}</button>
    ${logo()}
    <form class="search" role="search" action="${url('/poshuk/')}" data-search>
      <label class="sr-only" for="q">Пошук товарів</label>
      <div class="search-field">${icon('search')}<input id="q" name="q" type="search" placeholder="Паста, кава, оливкова олія, бренд…" autocomplete="off" enterkeyhint="search" aria-autocomplete="list" aria-controls="search-pop"><button type="submit">Знайти</button></div>
      <div class="search-pop" id="search-pop" role="listbox" hidden></div>
    </form>
    <div class="header-contact">
      <a class="phone" href="tel:${S.phones[0].raw}">${S.phones[0].label}</a>
      <button type="button" data-modal="callback">Передзвонити вам?</button>
    </div>
    <div class="header-actions">
      <a class="icon-btn header-fav" href="${url('/obrane/')}" aria-label="Обране">${icon('heart')}<span class="badge-count" data-fav-count>0</span></a>
      <button class="cart-btn" type="button" data-open="cart-drawer" aria-controls="cart-drawer" aria-label="Кошик">${icon('cart')}<span class="cart-sum" data-cart-sum>Кошик</span><span class="badge-count" data-cart-count>0</span></button>
    </div>
  </div>
  <nav class="nav" aria-label="Каталог"><div class="wrap" style="position:relative"><ul class="nav-list" role="list">${items}</ul></div></nav>
</header>`;
}

function mobileMenu(nav) {
  const li = nav.map((d, i) => `<li><div class="mnav-row"><a href="${url(d.path)}">${esc(d.name)}</a>${d.children?.length ? `<button type="button" aria-expanded="false" aria-controls="mn-${i}" aria-label="Підрозділи: ${esc(d.name)}">${icon('chevron-down')}</button>` : ''}</div>
    ${d.children?.length ? `<ul class="mnav-sub" id="mn-${i}">${d.children.map(c => `<li><a href="${url(c.path)}">${esc(c.name)}</a></li>${(c.children || []).map(s => `<li><a class="sub2" href="${url(s.path)}">${esc(s.name)}</a></li>`).join('')}`).join('')}</ul>` : ''}</li>`).join('');
  return `<div class="drawer drawer-left" id="menu-drawer" aria-hidden="true">
  <div class="drawer-backdrop" data-close></div>
  <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="Меню">
    <div class="drawer-head">${logo()}<button class="icon-btn" type="button" data-close aria-label="Закрити меню">${icon('close')}</button></div>
    <div class="drawer-body">
      <ul class="mnav" role="list">${li}</ul>
      <div class="mnav-extra">
        <a href="${url('/obrane/')}">Обране</a>
        <a href="${url('/oplata-i-dostavka/')}">Оплата і доставка</a>
        <a href="${url('/obmin-ta-povernennia/')}">Обмін та повернення</a>
        <a href="${url('/pro-nas/')}">Про нас</a>
        <a href="${url('/vidhuky-pro-mahazyn/')}">Відгуки про магазин</a>
        <a href="${url('/brendy/')}">Бренди</a>
        <a href="${url('/kontaktna-informatsiia/')}">Контакти</a>
      </div>
      <div class="mnav-contacts">
        ${S.phones.map(p => `<a class="phone" href="tel:${p.raw}">${p.label}</a>`).join('')}
        <span class="small muted">${S.hours} · ${S.hoursWeekend}</span>
        <button class="btn btn-forest" type="button" data-modal="callback">${icon('phone')} Передзвоніть мені</button>
        ${messengerPills()}
      </div>
    </div>
  </div>
</div>`;
}

export const messengerPills = () => `<div class="contact-pills">
  <a class="pill viber" href="${S.messengers.viber}">${icon('viber')} Viber</a>
  <a class="pill telegram" href="${S.messengers.telegram}" target="_blank" rel="noopener">${icon('telegram')} Telegram</a>
  <a class="pill whatsapp" href="${S.messengers.whatsapp}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp</a>
</div>`;

function cartDrawer() {
  return `<div class="drawer drawer-right" id="cart-drawer" aria-hidden="true">
  <div class="drawer-backdrop" data-close></div>
  <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="cart-title">
    <div class="drawer-head"><h2 class="h3" id="cart-title">Кошик</h2><button class="icon-btn" type="button" data-close aria-label="Закрити кошик">${icon('close')}</button></div>
    <div class="drawer-body" data-cart-body></div>
    <div class="drawer-foot" data-cart-foot hidden>
      <div class="ship-progress" data-ship></div>
      <div class="cart-sum-row"><span>Разом</span><b data-cart-total>0 ₴</b></div>
      <p class="cart-min" data-cart-min hidden></p>
      <a class="btn btn-block btn-lg" href="${url('/checkout/')}" data-checkout-btn style="margin-top:14px">Оформити замовлення ${icon('arrow-right', 'ic-move')}</a>
      <button class="btn btn-ghost btn-block" type="button" data-modal="quick" data-quick-cart>Швидке замовлення за номером телефону</button>
    </div>
  </div>
</div>`;
}

const phoneField = (id, dark = false) => `<div class="field"><label for="${id}">Телефон <span class="req">*</span></label><input class="input" id="${id}" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть номер у форматі +38 0XX XXX XX XX</span></div>`;
const nameField = (id, req = false) => `<div class="field"><label for="${id}">Ваше імʼя${req ? ' <span class="req">*</span>' : ''}</label><input class="input" id="${id}" name="name" type="text" autocomplete="given-name" placeholder="Як до вас звертатися"${req ? ' required' : ''}><span class="field-err">Вкажіть імʼя</span></div>`;
export const consent = () => `<p class="form-note">Натискаючи кнопку, ви погоджуєтеся з <a href="${url('/polityka-konfidentsiinosti/')}">політикою конфіденційності</a>.</p>`;

function modals() {
  return `
<div class="modal" id="modal-callback" aria-hidden="true">
  <div class="modal-backdrop" data-close></div>
  <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="cb-title">
    <button class="icon-btn modal-close" type="button" data-close aria-label="Закрити">${icon('close')}</button>
    <div data-form-wrap>
      <h2 class="h3" id="cb-title">Передзвонимо вам</h2>
      <p class="lead">Залиште номер — менеджер зателефонує в робочий час (${S.hours}), допоможе з вибором і оформить замовлення.</p>
      <form class="form" data-lead="callback" novalidate style="margin-top:20px">
        ${nameField('cb-name')}${phoneField('cb-phone')}
        <button class="btn btn-block btn-lg" type="submit">${icon('phone')} Чекаю на дзвінок</button>
        ${consent()}
      </form>
    </div>
  </div>
</div>
<div class="modal" id="modal-quick" aria-hidden="true">
  <div class="modal-backdrop" data-close></div>
  <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="qo-title">
    <button class="icon-btn modal-close" type="button" data-close aria-label="Закрити">${icon('close')}</button>
    <div data-form-wrap>
      <h2 class="h3" id="qo-title">Швидке замовлення</h2>
      <p class="lead">Без заповнення форм: залиште телефон, і менеджер уточнить доставку та оплату.</p>
      <div data-quick-product></div>
      <form class="form" data-lead="quick" novalidate style="margin-top:18px">
        ${nameField('qo-name')}${phoneField('qo-phone')}
        <button class="btn btn-block btn-lg" type="submit">Замовити ${icon('arrow-right', 'ic-move')}</button>
        ${consent()}
      </form>
    </div>
  </div>
</div>
<div class="modal" id="modal-notify" aria-hidden="true">
  <div class="modal-backdrop" data-close></div>
  <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="nt-title">
    <button class="icon-btn modal-close" type="button" data-close aria-label="Закрити">${icon('close')}</button>
    <div data-form-wrap>
      <h2 class="h3" id="nt-title">Повідомити про наявність</h2>
      <p class="lead">Товару зараз немає в наявності. Залиште номер — повідомимо, щойно він зʼявиться, або запропонуємо схожий.</p>
      <div data-quick-product></div>
      <form class="form" data-lead="notify" novalidate style="margin-top:18px">
        ${nameField('nt-name')}${phoneField('nt-phone')}
        <button class="btn btn-forest btn-block btn-lg" type="submit">Повідомте мене</button>
        ${consent()}
      </form>
    </div>
  </div>
</div>
<div class="modal" id="modal-done" aria-hidden="true">
  <div class="modal-backdrop" data-close></div>
  <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="done-title"><button class="icon-btn modal-close" type="button" data-close aria-label="Закрити">${icon('close')}</button><div data-done></div></div>
</div>
<div class="lightbox" id="lightbox" aria-hidden="true" role="dialog" aria-label="Перегляд фото">
  <button class="icon-btn lb-close" type="button" data-lb-close aria-label="Закрити">${icon('close')}</button>
  <button class="icon-btn lb-prev" type="button" data-lb-prev aria-label="Попереднє фото">${icon('arrow-left')}</button>
  <img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
  <button class="icon-btn lb-next" type="button" data-lb-next aria-label="Наступне фото">${icon('arrow-right')}</button>
</div>
<div class="toast" role="status" aria-live="polite" data-toast></div>`;
}

export function footer(nav) {
  const y = new Date().getFullYear();
  return `<footer class="footer">
  <div class="wrap">
    <div class="footer-top">
      <div class="footer-about">${logo('', true)}
        <p>Сімейний магазин італійських продуктів і засобів для дому. Доставляємо по всій Україні від наших постачальників з Італії.</p>
        <div class="socials">
          <a href="${S.socials.instagram}" target="_blank" rel="noopener" aria-label="Instagram">${icon('instagram')}</a>
          <a href="${S.socials.tiktok}" target="_blank" rel="noopener" aria-label="TikTok">${icon('tiktok')}</a>
          <a href="${S.socials.facebook}" target="_blank" rel="noopener" aria-label="Facebook">${icon('facebook')}</a>
        </div>
      </div>
      <div><h3>Каталог</h3><ul role="list">${nav.map(d => `<li><a href="${url(d.path)}">${esc(d.name)}</a></li>`).join('')}<li><a href="${url('/brendy/')}">Бренди</a></li></ul></div>
      <div><h3>Клієнтам</h3><ul role="list">
        <li><a href="${url('/oplata-i-dostavka/')}">Оплата і доставка</a></li>
        <li><a href="${url('/obmin-ta-povernennia/')}">Обмін та повернення</a></li>
        <li><a href="${url('/pro-nas/')}">Про нас</a></li>
        <li><a href="${url('/vidhuky-pro-mahazyn/')}">Відгуки про магазин</a></li>
        <li><a href="${url('/kontaktna-informatsiia/')}">Контактна інформація</a></li>
        <li><a href="${url('/uhoda-korystuvacha/')}">Угода користувача</a></li>
        <li><a href="${url('/polityka-konfidentsiinosti/')}">Політика конфіденційності</a></li>
      </ul></div>
      <div><h3>Контакти</h3><ul role="list">
        ${S.phones.map(p => `<li><a class="phone" href="tel:${p.raw}">${p.label}</a></li>`).join('')}
        <li><button type="button" class="link" style="color:var(--lime)" data-modal="callback">Передзвонити вам?</button></li>
        <li style="margin-top:8px"><a href="mailto:${S.email}">${S.email}</a></li>
        <li>${S.hours}<br>${S.hoursWeekend}</li>
        <li><a href="${S.mapUrl}" target="_blank" rel="noopener">${S.address}</a></li>
      </ul></div>
    </div>
    <div class="footer-bottom"><span>© ${y} Amici Italy · amiciitaly.com.ua</span><div class="pay-icons" aria-label="Приймаємо до оплати"><span>VISA</span><span>Mastercard</span><span>plata by mono</span></div></div>
  </div>
</footer>`;
}

function tabbar() {
  return `<nav class="tabbar" aria-label="Швидкі дії">
  <a href="${url('/katalog/')}">${icon('grid')}Каталог</a>
  <button type="button" data-focus-search>${icon('search')}Пошук</button>
  <a class="is-call" href="tel:${S.phones[0].raw}">${icon('phone')}Дзвінок</a>
  <button type="button" data-open="cart-drawer">${icon('cart')}Кошик<span class="badge-count" data-cart-count>0</span></button>
</nav>`;
}

export function page({ nav, current, body, scripts = [], bodyClass = '', ...meta }) {
  return `${head(meta)}
<body class="has-tabbar ${bodyClass}">
${header(nav, current)}
<main id="main">
${body}
</main>
${footer(nav)}
${tabbar()}
${mobileMenu(nav)}
${cartDrawer()}
${modals()}
<script src="${asset('js/config.js')}?v=${BUILD_V}"></script>
<script src="${asset('js/app.js')}?v=${BUILD_V}" defer></script>
${scripts.map(s => `<script>${s}</script>`).join('\n')}
</body>
</html>`;
}
