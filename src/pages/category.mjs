import { esc, url, icon, plural } from '../lib/util.mjs';
import { productCard, crumbs } from '../lib/components.mjs';

export const PAGE_SIZE = 24;

// cat: { path, name, h1, lead, children:[{path,name,thumb,count}], seo, ids:[], products:[] (sorted, all), trail:[] }
export function categoryBody(cat, { mode = 'category' } = {}) {
  const inStock = cat.products.filter(p => p.stock);
  const total = cat.products.length;
  const initial = (inStock.length ? inStock : cat.products).slice(0, PAGE_SIZE);
  const oos = total - inStock.length;

  const subs = cat.children?.length ? `<div class="subcats" role="list" aria-label="Підкатегорії">${cat.children.map(c => `<a role="listitem" class="subcat${c.thumb ? '' : ' no-img'}" href="${url(c.path)}">${c.thumb ? `<img src="${c.thumb}" alt="" width="38" height="38" loading="lazy">` : ''}${esc(c.name)} <small>${c.count}</small></a>`).join('')}</div>` : '';

  const filters = `<aside class="filters" id="filters" aria-label="Фільтри" data-filters>
    <div class="filters-head"><h2 class="h3" style="font-size:26px">Фільтри</h2><button class="icon-btn" type="button" data-filters-close aria-label="Закрити фільтри">${icon('close')}</button></div>
    <div class="filters-inner">
      <div class="fgroup"><label class="toggle"><span>Лише в наявності</span><input type="checkbox" name="stock" ${inStock.length ? 'checked' : ''} data-f-stock><span class="sw" aria-hidden="true"></span></label></div>
      <div class="fgroup"><div class="fgroup-title">Ціна, ₴</div><div class="fgroup-body"><div class="price-range"><label class="sr-only" for="pmin">Ціна від</label><input class="input" id="pmin" type="number" inputmode="numeric" placeholder="від" min="0" data-f-min><span class="muted">—</span><label class="sr-only" for="pmax">Ціна до</label><input class="input" id="pmax" type="number" inputmode="numeric" placeholder="до" min="0" data-f-max></div></div></div>
      <div data-f-facets></div>
    </div>
    <div class="filters-foot"><button class="btn btn-ghost" type="button" data-f-reset>Скинути</button><button class="btn btn-forest" type="button" data-filters-close>Показати <span data-f-count></span></button></div>
  </aside><div class="filters-backdrop" data-filters-close></div>`;

  const grid = `<div class="catalog-main">
    <div class="toolbar">
      <p class="toolbar-count" aria-live="polite" data-count>Показано <b>${initial.length}</b> з <b>${inStock.length || total}</b></p>
      <div class="toolbar-right">
        <button class="btn btn-ghost btn-sm filters-btn" type="button" data-filters-open aria-controls="filters">${icon('filter')} Фільтри</button>
        <label class="sr-only" for="sort">Сортування</label>
        <select class="select" id="sort" data-sort>
          <option value="pop">Спочатку популярні</option>
          <option value="cheap">Спочатку дешевші</option>
          <option value="exp">Спочатку дорожчі</option>
          <option value="new">Спочатку новинки</option>
          <option value="sale">Спочатку зі знижкою</option>
          <option value="az">За назвою А–Я</option>
        </select>
      </div>
    </div>
    <div class="active-filters" data-active></div>
    <div class="grid-products" data-grid>${initial.map((p, i) => productCard(p, { eager: i < 4 })).join('')}</div>
    <div class="empty" data-empty hidden>${icon('search')}<p class="h3">Нічого не знайдено</p><p class="muted">Спробуйте змінити або скинути фільтри.</p><button class="btn btn-forest" type="button" data-f-reset>Скинути фільтри</button></div>
    <div class="load-more-wrap" data-more-wrap ${inStock.length > PAGE_SIZE || (!inStock.length && total > PAGE_SIZE) ? '' : 'hidden'}>
      <div class="progress" aria-hidden="true"><span data-more-bar style="width:${Math.round(initial.length / (inStock.length || total) * 100)}%"></span></div>
      <button class="btn btn-ghost" type="button" data-more>Показати ще</button>
    </div>
    ${oos > 0 && inStock.length ? `<div class="oos-note" data-oos-note><span>Ще <b>${oos}</b> ${plural(oos, 'товар', 'товари', 'товарів')} цього розділу зараз немає в наявності — можемо повідомити про надходження.</span><button class="btn btn-ghost btn-sm" type="button" data-show-oos>Показати всі товари</button></div>` : ''}
    ${cat.seo ? `<section class="seo-text is-collapsed" data-seo><div class="prose">${cat.seo}</div><button class="link" type="button" style="margin-top:16px" data-seo-toggle>Читати повністю ${icon('chevron-down')}</button></section>` : ''}
    <noscript><p class="muted" style="margin-top:24px">Увімкніть JavaScript, щоб бачити всі товари розділу та користуватися фільтрами.</p></noscript>
  </div>`;

  return `<div class="page-head"><div class="wrap">
    ${crumbs(cat.trail)}
    <h1 class="h1">${esc(cat.h1 || cat.name)}</h1>
    ${cat.lead ? `<p class="lead">${esc(cat.lead)}</p>` : ''}
    ${subs}
  </div></div>
  <div class="wrap catalog" data-catalog data-ids="${cat.ids.join(',')}">${filters}${grid}</div>`;
}
