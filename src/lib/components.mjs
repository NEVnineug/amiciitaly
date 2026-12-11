import { esc, url, icon, money } from './util.mjs';

export function badges(p, { gf = true } = {}) {
  const b = [];
  if (p.old && p.old > p.price) b.push(`<span class="tag tag-sale">−${Math.round((1 - p.price / p.old) * 100)}%</span>`);
  if (p.isNew) b.push('<span class="tag tag-new">Новинка</span>');
  if (p.hit) b.push('<span class="tag tag-hit">Хіт</span>');
  if (gf && p.gf && b.length < 2) b.push('<span class="tag tag-gf">Без глютену</span>');
  if (!p.stock) b.unshift('<span class="tag tag-oos">Немає в наявності</span>');
  return b.length ? `<div class="pcard-badges">${b.slice(0, 2).join('')}</div>` : '';
}

export function priceHTML(p) {
  const sale = p.old && p.old > p.price;
  return `<div class="price${sale ? ' is-sale' : ''}"><span class="price-now">${money(p.price)}</span>${sale ? `<span class="price-old"><span class="sr-only">Стара ціна </span>${money(p.old)}</span>` : ''}</div>`;
}

export function productCard(p, { eager = false } = {}) {
  return `<article class="pcard${p.stock ? '' : ' is-oos'}" data-pid="${p.id}">
  ${badges(p)}
  <button class="pcard-fav" type="button" data-fav="${p.id}" aria-pressed="false" aria-label="Додати в обране: ${esc(p.name)}">${icon('heart')}</button>
  <a class="pcard-media" href="${url(p.path)}" tabindex="-1" aria-hidden="true"><img src="${p.thumb}" alt="" width="360" height="360" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></a>
  <div class="pcard-body">
    <span class="pcard-brand">${esc(p.brand || '')}</span>
    <h3 class="pcard-title"><a href="${url(p.path)}">${esc(p.name)}</a></h3>
    <div class="pcard-foot">${priceHTML(p)}
      ${p.stock
        ? `<button class="add-btn" type="button" data-add="${p.id}" aria-label="Додати в кошик: ${esc(p.name)}">${icon('cart')}<span>Купити</span></button>`
        : `<button class="add-btn is-notify" type="button" data-notify="${p.id}" aria-label="Повідомити про наявність: ${esc(p.name)}"><span>Повідомити</span></button>`}
    </div>
  </div>
</article>`;
}

export function rail({ id, eyebrow, title, link, linkText = 'Дивитися всі', products, cls = '' }) {
  if (!products.length) return '';
  return `<section class="section-sm ${cls}" aria-labelledby="${id}-t">
  <div class="wrap">
    <div class="section-head reveal">
      <div>${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ''}<h2 class="h2" id="${id}-t">${title}</h2></div>
      <div style="display:flex;align-items:center;gap:20px">${link ? `<a class="link" href="${url(link)}">${linkText} ${icon('arrow-right')}</a>` : ''}
      <div class="rail-nav rail-head-nav"><button type="button" data-rail-prev="${id}" aria-label="Назад">${icon('arrow-left')}</button><button type="button" data-rail-next="${id}" aria-label="Вперед">${icon('arrow-right')}</button></div></div>
    </div>
    <div class="rail" data-rail="${id}"><div class="rail-track" tabindex="0" aria-label="${esc(title.replace(/<[^>]+>/g, ''))}">${products.map(p => productCard(p)).join('')}</div><div class="rail-progress" aria-hidden="true"><span></span></div></div>
  </div>
</section>`;
}

export function crumbs(list) {
  const items = [{ name: 'Головна', path: '/' }, ...list];
  return `<nav aria-label="Навігаційний ланцюжок"><ol class="crumbs" role="list">${items.map((c, i) => i === items.length - 1
    ? `<li><span aria-current="page">${esc(c.name)}</span></li>`
    : `<li><a href="${url(c.path)}">${esc(c.name)}</a></li>`).join('')}</ol></nav>`;
}
export function crumbsLD(list, SITE) {
  const items = [{ name: 'Головна', path: '/' }, ...list];
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path })) };
}

export const stars = (n = 5) => `<span class="stars" aria-label="Оцінка ${n} з 5">${Array.from({ length: 5 }, () => icon('star')).join('')}</span>`;

export function reviewCard(r) {
  return `<figure class="review">
  ${icon('quote', 'ic-q')}
  <blockquote class="review-text">${esc(r.text)}</blockquote>
  <figcaption class="review-meta"><span class="avatar" aria-hidden="true">${esc(r.name.trim()[0])}</span><span><b>${esc(r.name)}</b><span>${esc(r.date)}</span></span></figcaption>
</figure>`;
}
