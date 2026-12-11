import { esc, url, icon, plural } from '../lib/util.mjs';
import { SITE_INFO as S, DELIVERY, PAYMENT, REVIEWS, RATING } from '../lib/site.mjs';
import { crumbs, reviewCard, stars } from '../lib/components.mjs';
import { consent, messengerPills } from '../lib/layout.mjs';
import { arcSVG } from '../lib/arc.mjs';

export const INFO_NAV = [
  ['/oplata-i-dostavka/', 'Оплата і доставка'],
  ['/obmin-ta-povernennia/', 'Обмін та повернення'],
  ['/pro-nas/', 'Про нас'],
  ['/vidhuky-pro-mahazyn/', 'Відгуки про магазин'],
  ['/kontaktna-informatsiia/', 'Контактна інформація'],
  ['/uhoda-korystuvacha/', 'Угода користувача'],
  ['/polityka-konfidentsiinosti/', 'Політика конфіденційності'],
];

const shell = (path, title, lead, content) => `<div class="page-head"><div class="wrap">${crumbs([{ name: title, path }])}<h1 class="h1">${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div></div>
<div class="wrap info-layout"><nav class="info-nav" aria-label="Інформація для клієнтів">${INFO_NAV.map(([p, n]) => `<a href="${url(p)}"${p === path ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav><div>${content}</div></div>`;

const helpCard = () => `<div class="info-card" style="background:var(--forest);border-color:var(--forest);color:#e6eadf"><h2 style="color:#fff">Залишились питання?</h2><p style="margin-bottom:18px">Зателефонуйте ${S.phones.map(p => `<a href="tel:${p.raw}" style="color:#fff;font-weight:700;white-space:nowrap">${p.label}</a>`).join(' або ')} (${S.hours}) чи напишіть нам.</p><div style="display:flex;flex-wrap:wrap;gap:10px"><button class="btn btn-light" type="button" data-modal="callback">${icon('phone')} Передзвоніть мені</button></div></div>`;

export function deliveryPage() {
  const c = `<div class="info-card">
    <h2>Доставка по всій Україні</h2>
    <div class="callout" style="margin-bottom:18px">${icon('truck')}<span><b>Безкоштовна доставка для оплачених замовлень від ${S.freeShipping} ₴.</b> Мінімальне замовлення — ${S.minOrder} ₴.</span></div>
    <div class="prose" style="margin-bottom:22px"><ul>
      <li>Відправляємо замовлення в робочі дні. Замовлення, оформлені <strong>до ${S.cutoff}</strong>, відправляються в день покупки, оформлені після ${S.cutoff} — наступного дня.</li>
      <li>При замовленні післяплатою посилку завжди оплачує одержувач.</li>
      <li>Замовлення «Укрпоштою» відправляються на умовах повної передоплати.</li>
    </ul></div>
    <div class="ship-grid">${DELIVERY.map(d => `<div class="ship-card"><span class="ic-wrap">${icon(d.icon)}</span><div><b>${d.title}</b><span>${d.id === 'pickup' ? `${S.address}<br>${S.storeHours}` : d.sub}</span><span class="price-chip">${d.id === 'pickup' ? 'Безкоштовно · зберігання 48 год' : 'Мінімальна вартість ' + d.price}</span></div></div>`).join('')}</div>
  </div>
  <div class="info-card">
    <h2>Варіанти оплати</h2>
    <div class="ship-grid">${PAYMENT.map(p => `<div class="ship-card"><span class="ic-wrap">${icon(p.id === 'cash' ? 'store' : p.id === 'cod' ? 'box' : 'card')}</span><div><b>${p.title}</b><span>${p.sub}${p.id === 'cash' ? ' — якщо обрали варіант доставки «Самовивіз»' : ''}</span></div></div>`).join('')}</div>
    <div class="callout red" style="margin-top:16px">${icon('percent')}<span>Обираючи післяплату, ви сплачуєте додаткову комісію «Нової пошти»: 2% від суми + 20 ₴ за повернення коштів.</span></div>
  </div>
  ${helpCard()}`;
  return shell('/oplata-i-dostavka/', 'Оплата і доставка', `Доставляємо по всій Україні «Новою поштою» та «Укрпоштою», а в Коломиї — самовивіз з магазину.`, c);
}

export function returnsPage() {
  const c = `<div class="info-card"><h2>Ваші права</h2><div class="prose">
    <p>Згідно із Законом України «Про захист прав споживачів» покупці інтернет-магазину amiciitaly.com.ua мають право на обмін або повернення придбаного у нас товару належної якості протягом перших <strong>14 днів</strong> з дня його одержання. Доставку, в разі повернення товару належної якості, оплачує покупець.</p>
    <p>Товари неналежної якості покупець має право повернути або замінити на такі ж або аналогічні товари з числа наявних у магазині — в межах терміну придатності товару. Доставка товарів неналежної якості — за рахунок продавця.</p></div></div>
  <div class="info-card"><h2>1. Товари належної якості</h2><div class="prose">
    <p>Товар належної якості — це товар без дефектів, пошкоджень, який відповідає вимогам, встановленим для цієї категорії продукції (засоби для прання, засоби для миття посуду, засоби для прибирання).</p>
    <p>Для повернення або обміну товару необхідно дотримати кількох умов:</p>
    <ul><li>збережено товарний вигляд, споживчі властивості, пломби, ярлики;</li><li>товар не експлуатувався, не має слідів використання та не зазнавав змін;</li><li>збережено комплектність товару;</li><li>збережено всі ярлики та заводське маркування, пакування не пошкоджене;</li><li>є розрахунковий документ, виданий разом із товаром.</li></ul></div></div>
  <div class="info-card"><h2>2. Товари неналежної якості</h2><div class="prose">
    <p>Товар неналежної якості — будь-яка невідповідність продукції вимогам нормативно-правових актів і нормативних документів, а також інформації про продукцію, наданій виробником (продавцем). Обмін або повернення також можливі, якщо вміст посилки не відповідає опису вкладення (порушено асортимент, кількість, комплектність чи пакування).</p></div></div>
  <div class="info-card"><h2>Що не підлягає поверненню чи обміну</h2><div class="prose">
    <p>Товари належної якості з переліку, що не підлягають обміну (поверненню):</p>
    <ul><li>Продовольчі товари (макарони, оливки, кава, чай, олія, консерви рибні та овочеві, шоколад та цукерки, соуси, спеції та приправи, крупи).</li><li>Товари в аерозольній упаковці (парфуми, дезодоранти).</li><li>Парфумерно-косметичні вироби (гелі для душу, шампуні, зубна паста, креми для рук, обличчя та тіла, засоби для гоління).</li><li>Апарати для гоління.</li></ul>
    <p>Також ми змушені відмовити у поверненні чи обміні, якщо:</p>
    <ul><li>товари пошкоджені або модифіковані;</li><li>товари мають сліди використання, упакування пошкоджене;</li><li>минуло понад 14 днів з дня продажу товару належної якості.</li></ul></div></div>
  <div class="info-card"><h2>Як повернути або обміняти товар</h2><div class="prose">
    <ol><li>Напишіть нам на <a href="mailto:${S.email}">${S.email}</a> або зателефонуйте <a href="tel:${S.phones[0].raw}">${S.phones[0].label}</a>.</li>
    <li>Надішліть товар:<br>«Укрпоштою» — 78204, Івано-Франківська обл., м. Коломия, вул. Мазепи, 268а;<br>або «Новою поштою» — відділення №1, м. Коломия, вул. Симоненка, 2б/43. Одержувач: Палагіцький Василь Володимирович, ${S.phones[0].label}.</li>
    <li>Заміна товару або повернення грошей — протягом 10 робочих днів з моменту отримання нами поверненого товару. Якщо була передоплата, кошти повертаємо на банківську картку після отримання посилки та перевірки вмісту.</li></ol></div></div>
  ${helpCard()}`;
  return shell('/obmin-ta-povernennia/', 'Обмін та повернення', 'Повернення та обмін — протягом 14 днів відповідно до Закону України «Про захист прав споживачів».', c);
}

export function aboutPage(art) {
  const c = `<div class="info-card" style="overflow:hidden;position:relative">
    <div class="prose" style="font-size:17px">
      <p><strong>Ми продаємо продукти та засоби, які доставляємо безпосередньо від наших постачальників з Італії.</strong></p>
      <p>Цей бізнес — сімейна справа, що виросла з великої любові до італійської гастрономічної культури. Починалося все з того, що ми привозили невеликі партії італійських продуктів до України. Італія відома великим розмаїттям гастрономічних смаколиків: макарони різних сортів, оливкова олія та оливки, запашна кава та солодощі.</p>
    </div></div>
  <div class="info-card"><h2>Що ви знайдете на наших поличках</h2>
    <div class="ship-grid">
      <a class="ship-card" href="${url('/makarony/')}"><span class="ic-wrap">${icon('leaf')}</span><div><b>Макаронні вироби</b><span>Паста — основа італійської кухні. Понад 99 видів макаронів: не лише спагеті й пенне, а десятки різновидів усіляких форм і розмірів.</span></div></a>
      <a class="ship-card" href="${url('/oliia/')}"><span class="ic-wrap">${icon('sparkle')}</span><div><b>Оливкова олія</b><span>Італійська оливкова олія для справжніх гурманів.</span></div></a>
      <a class="ship-card" href="${url('/kava/')}"><span class="ic-wrap">${icon('clock')}</span><div><b>Італійська кава</b><span>Від різних виробників — на будь-який смак.</span></div></a>
      <a class="ship-card" href="${url('/pobutova-khimiia/')}"><span class="ic-wrap">${icon('shield')}</span><div><b>Побутова хімія</b><span>Засоби для чистоти в оселі, прання та миття посуду.</span></div></a>
      <a class="ship-card" href="${url('/kosmetyka/')}"><span class="ic-wrap">${icon('family')}</span><div><b>Косметичні засоби</b><span>Гелі для душу, шампуні для всієї родини, креми та парфуми.</span></div></a>
      <a class="ship-card" href="${url('/hurman-zona/')}"><span class="ic-wrap">${icon('gift')}</span><div><b>Гурман-зона</b><span>Подарункові набори, мʼясні делікатеси, сири та сезонні товари.</span></div></a>
    </div>
    <p class="prose" style="margin-top:22px">Сподіваємось, що наш магазин стане улюбленим для поціновувачів продуктів та засобів, привезених з Італії!</p>
  </div>
  <div class="info-card"><h2>Магазин у Коломиї</h2><div class="contact-grid">
    <div class="contact-card">${icon('pin')}<b>Адреса</b><span>${S.address}</span><a href="${S.mapUrl}" target="_blank" rel="noopener">Мапа проїзду →</a></div>
    <div class="contact-card">${icon('clock')}<b>Графік роботи</b><span>${S.storeHours}</span></div>
  </div></div>
  ${helpCard()}`;
  return shell('/pro-nas/', 'Про нас', 'Сімейний магазин італійських продуктів і засобів для дому.', c);
}

export function contactsPage() {
  const c = `<div class="info-card"><div class="contact-grid">
    <div class="contact-card">${icon('phone')}<b>Телефони</b>${S.phones.map(p => `<a href="tel:${p.raw}">${p.label}</a>`).join('')}<button class="link" type="button" data-modal="callback" style="justify-self:start;margin-top:6px">Замовити дзвінок</button></div>
    <div class="contact-card">${icon('mail')}<b>Електронна пошта</b><a href="mailto:${S.email}">${S.email}</a></div>
    <div class="contact-card">${icon('pin')}<b>Адреса</b><span>${S.address}</span><a href="${S.mapUrl}" target="_blank" rel="noopener">Мапа проїзду →</a></div>
    <div class="contact-card">${icon('clock')}<b>Графік роботи</b><span>${S.hours}<br>${S.hoursWeekend}</span><span class="small muted">Самовивіз: ${S.storeHours}</span></div>
  </div></div>
  <div class="info-card"><h2>Напишіть нам у месенджер</h2>${messengerPills()}
    <div class="socials" style="margin-top:18px"><a style="border-color:var(--line);color:var(--ink)" href="${S.socials.instagram}" target="_blank" rel="noopener" aria-label="Instagram">${icon('instagram')}</a><a style="border-color:var(--line);color:var(--ink)" href="${S.socials.tiktok}" target="_blank" rel="noopener" aria-label="TikTok">${icon('tiktok')}</a><a style="border-color:var(--line);color:var(--ink)" href="${S.socials.facebook}" target="_blank" rel="noopener" aria-label="Facebook">${icon('facebook')}</a></div>
  </div>
  <div class="info-card"><h2>Залиште номер — передзвонимо</h2>
    <form class="form" data-lead="callback" novalidate style="max-width:520px">
      <div class="form-row"><div class="field"><label for="ct-name">Ваше імʼя</label><input class="input" id="ct-name" name="name" autocomplete="given-name" placeholder="Як до вас звертатися"></div>
      <div class="field"><label for="ct-phone">Телефон <span class="req">*</span></label><input class="input" id="ct-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть коректний номер</span></div></div>
      <div class="field"><label for="ct-msg">Повідомлення</label><textarea class="textarea" id="ct-msg" name="message" placeholder="Ваше питання (необовʼязково)"></textarea></div>
      <button class="btn btn-lg" type="submit" style="justify-self:start">Надіслати</button>${consent()}
    </form></div>`;
  return shell('/kontaktna-informatsiia/', 'Контактна інформація', 'Звʼяжіться з нами зручним способом — допоможемо з вибором і замовленням.', c);
}

export function reviewsPage() {
  const c = `<div class="info-card" style="display:flex;flex-wrap:wrap;align-items:center;gap:24px;justify-content:space-between">
    <div style="display:flex;align-items:flex-end;gap:16px"><span class="rating-big">${RATING.value}</span><span style="padding-bottom:10px">${stars()}<br><span class="small muted">${RATING.count} відгуків покупців</span></span></div>
    <a class="btn btn-forest" href="#write">Написати відгук</a></div>
  <div class="reviews-grid" style="margin-top:16px">${REVIEWS.map(reviewCard).join('')}</div>
  <div class="info-card" id="write" style="margin-top:16px"><h2>Поділіться враженнями</h2>
    <form class="form" data-lead="review" novalidate style="max-width:620px">
      <div class="field"><span class="field-label" id="rate-l">Ваша оцінка</span><div class="chips" role="radiogroup" aria-labelledby="rate-l">${[5, 4, 3, 2, 1].map(n => `<label class="chip"><input type="radio" name="rating" value="${n}"${n === 5 ? ' checked' : ''}>${'★'.repeat(n)}</label>`).join('')}</div></div>
      <div class="form-row"><div class="field"><label for="rv-name">Імʼя <span class="req">*</span></label><input class="input" id="rv-name" name="name" required autocomplete="name"><span class="field-err">Вкажіть імʼя</span></div>
      <div class="field"><label for="rv-phone">Телефон <span class="req">*</span></label><input class="input" id="rv-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть коректний номер</span></div></div>
      <div class="field"><label for="rv-text">Відгук <span class="req">*</span></label><textarea class="textarea" id="rv-text" name="message" required></textarea><span class="field-err">Напишіть кілька слів</span></div>
      <button class="btn btn-lg" type="submit" style="justify-self:start">Надіслати відгук</button>
      <p class="form-note">Відгук зʼявиться на сайті після модерації.</p>
    </form></div>`;
  return shell('/vidhuky-pro-mahazyn/', 'Відгуки про магазин', `Середня оцінка ${RATING.value} з 5 за ${RATING.count} відгуками.`, c);
}

export function legalPage(path, title, html) {
  return shell(path, title, '', `<div class="info-card"><div class="prose">${html}</div></div>`);
}

export function checkoutBody() {
  const fields = `
    <div class="field" data-dfield="city"><label for="co-city">Місто / населений пункт <span class="req">*</span></label><input class="input" id="co-city" name="city" autocomplete="address-level2" placeholder="Наприклад, Київ"><span class="field-err">Вкажіть місто</span></div>
    <div class="field" data-dfield="branch"><label for="co-branch">Номер відділення / поштомата <span class="req">*</span></label><input class="input" id="co-branch" name="branch" placeholder="Наприклад, №12"><span class="field-err">Вкажіть відділення</span></div>
    <div class="field" data-dfield="address"><label for="co-address">Адреса доставки <span class="req">*</span></label><input class="input" id="co-address" name="address" autocomplete="street-address" placeholder="Вулиця, будинок, квартира"><span class="field-err">Вкажіть адресу</span></div>
    <div class="field" data-dfield="zip"><label for="co-zip">Поштовий індекс</label><input class="input" id="co-zip" name="zip" inputmode="numeric" autocomplete="postal-code" placeholder="78200"></div>`;
  return `<div class="wrap co-head">${crumbs([{ name: 'Оформлення замовлення', path: '/checkout/' }])}<h1 class="h1" style="margin-top:16px">Оформлення замовлення</h1></div>
  <div class="wrap" data-checkout-empty hidden><div class="empty" style="margin:32px 0 96px">${icon('cart')}<p class="h3">Кошик порожній</p><p class="muted">Додайте товари з каталогу, щоб оформити замовлення.</p><a class="btn" href="${url('/katalog/')}">Перейти до каталогу</a></div></div>
  <form class="wrap checkout" data-checkout novalidate>
    <div>
      <section class="co-step" aria-labelledby="s1"><div class="co-step-head"><span class="n">1</span><h2 id="s1">Контактні дані</h2></div>
        <div class="form-row">
          <div class="field"><label for="co-name">Імʼя та прізвище <span class="req">*</span></label><input class="input" id="co-name" name="name" autocomplete="name" required placeholder="Як у паспорті — для отримання посилки"><span class="field-err">Вкажіть імʼя та прізвище</span></div>
          <div class="field"><label for="co-phone">Телефон <span class="req">*</span></label><input class="input" id="co-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть номер у форматі +38 0XX XXX XX XX</span></div>
        </div>
        <p class="small muted co-note">Номер потрібен для підтвердження замовлення. Якщо оформлення перерветься, менеджер може зателефонувати й допомогти завершити його.</p>
        <div class="field"><label for="co-email">Email <span class="muted" style="font-weight:500">(необовʼязково)</span></label><input class="input" id="co-email" name="email" type="email" autocomplete="email" placeholder="для підтвердження замовлення"></div>
      </section>
      <section class="co-step" aria-labelledby="s2"><div class="co-step-head"><span class="n">2</span><h2 id="s2">Доставка</h2></div>
        <div class="radio-cards" role="radiogroup" aria-labelledby="s2">${DELIVERY.map((d, i) => `<label class="radio-card"><input type="radio" name="delivery" value="${d.id}" data-fields="${d.fields.join(',')}"${i === 1 ? ' checked' : ''}><span class="dot" aria-hidden="true"></span><span><span class="rc-title">${d.title}</span><span class="rc-sub">${d.sub}</span></span><span class="rc-price">${d.price}</span></label>`).join('')}</div>
        <div class="form-row" data-dfields>${fields}</div>
        <p class="form-note">Вартість доставки — за тарифами перевізника. Для оплачених замовлень від ${S.freeShipping} ₴ доставка безкоштовна.</p>
      </section>
      <section class="co-step" aria-labelledby="s3"><div class="co-step-head"><span class="n">3</span><h2 id="s3">Оплата</h2></div>
        <div class="radio-cards" role="radiogroup" aria-labelledby="s3">${PAYMENT.map((p, i) => `<label class="radio-card" data-only="${(p.only || []).join(',')}"><input type="radio" name="payment" value="${p.id}"${i === 0 ? ' checked' : ''}><span class="dot" aria-hidden="true"></span><span><span class="rc-title">${p.title}</span><span class="rc-sub">${p.sub}</span></span><span></span></label>`).join('')}</div>
      </section>
      <section class="co-step" aria-labelledby="s4"><div class="co-step-head"><span class="n">4</span><h2 id="s4">Коментар</h2></div>
        <div class="field"><label for="co-comment" class="sr-only">Коментар до замовлення</label><textarea class="textarea" id="co-comment" name="comment" placeholder="Побажання щодо замовлення чи доставки (необовʼязково)"></textarea></div>
        <label class="check"><input type="checkbox" name="nocall" value="1"><span class="box">${icon('check')}</span><span>Не телефонуйте мені для підтвердження — я впевнений у замовленні</span></label>
      </section>
    </div>
    <aside class="co-summary" aria-labelledby="sum-t">
      <div style="padding:18px 20px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center"><h2 id="sum-t" style="font-size:18px">Ваше замовлення</h2><button class="link" type="button" data-open="cart-drawer" style="font-size:13.5px">Змінити</button></div>
      <ul class="cart-items" role="list" data-co-items></ul>
      <div class="co-totals">
        <div class="row"><span>Товари (<span data-co-qty>0</span>)</span><b data-co-sub>0 ₴</b></div>
        <div class="row"><span>Доставка</span><b data-co-ship>за тарифами перевізника</b></div>
        <div class="ship-progress" data-ship></div>
        <div class="row total"><span>До сплати</span><b data-co-total>0 ₴</b></div>
        <p class="cart-min" data-cart-min hidden></p>
        <button class="btn btn-block btn-lg" type="submit" data-co-submit>Підтвердити замовлення</button>
        ${consent().replace('Натискаючи кнопку, ви погоджуєтеся з', 'Підтверджуючи замовлення, ви погоджуєтеся з <a href="' + url('/uhoda-korystuvacha/') + '">угодою користувача</a> та')}
      </div>
    </aside>
  </form>`;
}

export function favoritesBody() {
  return `<div class="page-head"><div class="wrap">${crumbs([{ name: 'Обране', path: '/obrane/' }])}<h1 class="h1">Обране</h1><p class="lead">Товари, які ви зберегли. Список зберігається в цьому браузері.</p></div></div>
  <div class="wrap" style="padding:32px var(--gutter) 96px"><div class="grid-products" data-fav-grid></div>
  <div class="empty" data-fav-empty hidden>${icon('heart')}<p class="h3">Тут поки порожньо</p><p class="muted">Натискайте ♡ на картці товару, щоб зберегти його тут.</p><a class="btn" href="${url('/katalog/')}">Перейти до каталогу</a></div></div>`;
}

export function searchBody() {
  return `<div class="page-head"><div class="wrap">${crumbs([{ name: 'Пошук', path: '/poshuk/' }])}<h1 class="h1" data-search-title>Пошук</h1>
  <form class="search" action="${url('/poshuk/')}" style="max-width:640px;margin-top:20px" role="search"><div class="search-field">${icon('search')}<label class="sr-only" for="q2">Пошуковий запит</label><input id="q2" name="q" type="search" placeholder="Назва товару або бренду" data-search-page-input><button type="submit">Знайти</button></div></form></div></div>
  <div class="wrap" style="padding:32px var(--gutter) 96px"><p class="toolbar-count" data-search-count style="margin-bottom:18px"></p><div class="grid-products" data-search-grid></div>
  <div class="empty" data-search-empty hidden>${icon('search')}<p class="h3">Нічого не знайдено</p><p class="muted">Спробуйте інший запит або залиште номер — підберемо товар за вас.</p><button class="btn btn-forest" type="button" data-modal="callback">Допоможіть мені знайти</button></div>
  <div class="load-more-wrap" data-search-more-wrap hidden><button class="btn btn-ghost" type="button" data-search-more>Показати ще</button></div></div>`;
}

export function notFoundBody() {
  return `<section class="section"><div class="wrap" style="display:grid;justify-items:center;text-align:center;gap:20px">
    <div style="width:min(420px,80%)">${arcSVG({ size: 600, stripes: 21 })}</div>
    <span class="eyebrow both">Помилка 404</span><h1 class="h1">Сторінку <em>не знайдено</em></h1>
    <p class="lead">Можливо, товар перемістився або посилання застаріло. Скористайтеся пошуком або поверніться до каталогу.</p>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center"><a class="btn" href="${url('/katalog/')}">До каталогу</a><a class="btn btn-ghost" href="${url('/')}">На головну</a></div></div></section>`;
}
