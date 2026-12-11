import { esc, url, icon, money } from '../lib/util.mjs';
import { SITE_INFO as S, DELIVERY } from '../lib/site.mjs';
import { badges, priceHTML, crumbs, productCard } from '../lib/components.mjs';

export function productBody(p, { related = [], trail = [] }) {
  const imgs = p.images.length ? p.images : [p.large];
  const sale = p.old && p.old > p.price;
  const gallery = `<div class="gallery${imgs.length > 1 ? '' : ' single'}" data-gallery>
    ${imgs.length > 1 ? `<div class="gallery-thumbs" role="tablist" aria-label="Фото товару">${imgs.map((s, i) => `<button type="button" role="tab" aria-current="${i === 0}" aria-label="Фото ${i + 1}" data-thumb="${i}"><img src="${s}" alt="" width="64" height="64" loading="lazy"></button>`).join('')}</div>` : ''}
    <div class="gallery-main" data-zoom>${badges(p, { gf: true })}<img src="${imgs[0]}" alt="${esc(p.name)}" width="720" height="720" fetchpriority="high" data-main-img data-images='${JSON.stringify(imgs)}'></div>
  </div>`;

  const specs = Object.entries(p.feats || {}).filter(([k, v]) => v && k !== 'Бренд');
  const buy = p.stock ? `
      <div class="buy-row">
        <div class="qty" data-qty><button type="button" data-qty-dec aria-label="Менше">${icon('minus')}</button><label class="sr-only" for="qty">Кількість</label><input id="qty" type="number" min="1" max="99" value="1" inputmode="numeric"><button type="button" data-qty-inc aria-label="Більше">${icon('plus')}</button></div>
        <button class="btn btn-lg" type="button" data-add="${p.id}" data-with-qty>${icon('cart')} Додати в кошик</button>
      </div>
      <div class="buy-alt">
        <button class="btn btn-ghost" type="button" data-modal="quick" data-quick="${p.id}">Купити в 1 клік</button>
        <button class="btn btn-ghost fav-btn" type="button" data-fav="${p.id}" aria-pressed="false" aria-label="Додати в обране">${icon('heart')}</button>
      </div>
      <div class="ship-progress" data-ship-pdp data-price="${p.price}"></div>`
    : `<div class="notify-box">
        <p><b>Товару зараз немає в наявності.</b> Залиште номер — повідомимо про надходження або запропонуємо схожий товар.</p>
        <form class="form" data-lead="notify" data-product="${p.id}" novalidate>
          <div class="form-row"><div class="field"><label for="n-phone">Телефон <span class="req">*</span></label><input class="input" id="n-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть коректний номер</span></div>
          <div class="field"><label for="n-name">Імʼя</label><input class="input" id="n-name" name="name" autocomplete="given-name" placeholder="Як до вас звертатися"></div></div>
          <button class="btn btn-forest btn-block" type="submit">Повідомити про наявність</button>
        </form>
      </div>
      <button class="btn btn-ghost fav-btn" type="button" data-fav="${p.id}" aria-pressed="false" aria-label="Додати в обране" style="width:auto;padding:0 20px">${icon('heart')} В обране</button>`;

  const info = `<div class="pinfo">
    ${p.brand ? (p.brandPath ? `<a class="pinfo-brand" href="${url(p.brandPath)}">${esc(p.brand)}</a>` : `<span class="pinfo-brand">${esc(p.brand)}</span>`) : ''}
    <h1>${esc(p.name)}</h1>
    <div class="pinfo-meta"><span class="stock${p.stock ? '' : ' is-oos'}">${p.stock ? 'В наявності' : 'Немає в наявності'}</span>${p.sku ? `<span>Артикул: ${esc(p.sku)}</span>` : ''}${p.feats?.['Країна виробництва'] ? `<span>Країна: ${esc(p.feats['Країна виробництва'])}</span>` : ''}</div>
    <div class="buybox">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">${priceHTML(p)}${sale ? `<span class="save-tag">Економія ${money(p.old - p.price)}</span>` : ''}</div>
      ${buy}
    </div>
    <ul class="perks" role="list">
      <li>${icon('clock')}<span><b>Відправка в день замовлення</b>Замовлення до ${S.cutoff} відправляємо в день покупки, після — наступного робочого дня.</span></li>
      <li>${icon('truck')}<span><b>Доставка по Україні 1–3 дні</b>«Нова пошта» від 70 ₴, «Укрпошта» від 40 ₴. Безкоштовно для оплачених замовлень від ${S.freeShipping} ₴.</span></li>
      <li>${icon('store')}<span><b>Самовивіз у Коломиї — безкоштовно</b>${S.addressShort}</span></li>
      <li>${icon('card')}<span><b>Оплата</b>Карткою онлайн (plata by mono), післяплата, готівкою при самовивозі, за реквізитами.</span></li>
    </ul>
    <div class="ptabs">
      ${p.desc ? `<details class="acc" open><summary>Опис ${icon('plus')}</summary><div class="acc-body prose">${p.desc}</div></details>` : ''}
      ${specs.length ? `<details class="acc"${p.desc ? '' : ' open'}><summary>Характеристики ${icon('plus')}</summary><div class="acc-body"><table class="specs">${p.brand ? `<tr><th scope="row">Бренд</th><td>${esc(p.brand)}</td></tr>` : ''}${specs.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table></div></details>` : ''}
      <details class="acc"><summary>Доставка та оплата ${icon('plus')}</summary><div class="acc-body prose"><ul>${DELIVERY.map(d => `<li><strong>${d.title}</strong> — ${d.price.toLowerCase()}${d.id === 'pickup' ? ', зберігання 48 годин' : `, ${d.term}`}</li>`).join('')}</ul><p>При замовленні післяплатою посилку оплачує одержувач. Замовлення «Укрпоштою» — на умовах повної передоплати.</p><p><a href="${url('/oplata-i-dostavka/')}">Докладніше про доставку й оплату</a></p></div></details>
      <details class="acc"><summary>Обмін та повернення ${icon('plus')}</summary><div class="acc-body prose"><p>Обмін або повернення товару належної якості — протягом 14 днів з дня отримання (крім продовольчих товарів, парфумерно-косметичних виробів та товарів в аерозольній упаковці). Товари неналежної якості можна повернути або замінити в межах терміну придатності.</p><p><a href="${url('/obmin-ta-povernennia/')}">Умови обміну та повернення</a></p></div></details>
    </div>
  </div>`;

  return `<div class="wrap" style="padding-top:24px">${crumbs([...trail, { name: p.name, path: p.path }])}</div>
  <div class="wrap product">${gallery}${info}</div>
  ${related.length ? `<section class="section-sm bg-cream" aria-labelledby="rel-t"><div class="wrap">
    <div class="section-head"><div><span class="eyebrow">Дивіться також</span><h2 class="h2" id="rel-t">${p.stock ? 'Схожі товари' : 'Схожі товари в наявності'}</h2></div>
    <div class="rail-nav rail-head-nav"><button type="button" data-rail-prev="rel" aria-label="Назад">${icon('arrow-left')}</button><button type="button" data-rail-next="rel" aria-label="Вперед">${icon('arrow-right')}</button></div></div>
    <div class="rail" data-rail="rel"><div class="rail-track" tabindex="0" aria-label="Схожі товари">${related.map(r => productCard(r)).join('')}</div><div class="rail-progress" aria-hidden="true"><span></span></div></div>
  </div></section>` : ''}
  ${p.stock ? `<div class="sticky-buy" data-sticky-buy>${priceHTML(p)}<button class="btn" type="button" data-add="${p.id}" data-with-qty>${icon('cart')} У кошик</button><button class="btn btn-ghost" type="button" data-modal="quick" data-quick="${p.id}" style="flex:0 0 auto;padding:0 14px" aria-label="Купити в 1 клік">1 клік</button></div>` : ''}`;
}
