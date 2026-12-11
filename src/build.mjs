// Static site generator for the Amici Italy storefront.
// Reads data/*.json (normalised from the current amiciitaly.com.ua) and writes the site to docs/.
import fs from 'node:fs';
import path from 'node:path';
import { BASE, SITE, url, asset, esc, money, plural, strip, clip } from './lib/util.mjs';
import { page } from './lib/layout.mjs';
import { SITE_INFO, DEPT_COPY, REVIEWS, RATING } from './lib/site.mjs';
import { productCard, crumbsLD } from './lib/components.mjs';
import { homeBody } from './pages/home.mjs';
import { categoryBody } from './pages/category.mjs';
import { productBody } from './pages/product.mjs';
import * as info from './pages/info.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, process.env.OUT || 'docs');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const raw = read('products.json');
const CATS = read('categories.json');
const BRANDS = read('brands.json');
const IMGS = fs.existsSync(path.join(ROOT, 'data/images.json')) ? read('images.json') : {};
const t0 = Date.now();

/* ---------- product model ---------- */
const PLACEHOLDER = asset('img/placeholder.svg');
// p.img: list of photo base names (admin panel writes src/static/img/p/{name}-s.webp and -l.webp)
const imgDir = path.join(ROOT, 'src/static/img/p');
const products = raw.filter(p => p.id && p.price != null && p.path).map(p => {
  const names = (p.img ?? Array.from({ length: IMGS[p.id] ?? 0 }, (_, i) => `${p.id}-${i}`)).filter(n => fs.existsSync(path.join(imgDir, `${n}-l.webp`)));
  const imgs = names.map(n => asset(`img/p/${n}-l.webp`));
  const thumb = !names.length ? PLACEHOLDER : fs.existsSync(path.join(imgDir, `${names[0]}-s.webp`)) ? asset(`img/p/${names[0]}-s.webp`) : imgs[0];
  p.feats = p.feats || {}; p.crumbs = p.crumbs || []; p.listed = p.listed || []; p.rank = p.rank ?? 0; p.desc = p.desc || '';
  if (!(p.old > p.price)) p.old = null;
  const feat = (p.feats['Особливості'] || '').split(',').map(s => s.trim()).filter(Boolean);
  const gf = feat.includes('без глютену') || p.crumbs.some(c => c.path === '/bezghliutenovi-produkty/') || p.listed.includes('/bezghliutenovi-produkty/');
  return { ...p, feat, gf, thumb, large: imgs[0] || PLACEHOLDER, images: imgs, brandPath: BRANDS[p.brand] || null };
});
const byPath = new Map(products.map(p => [p.path, p]));
const byId = new Map(products.map(p => [p.id, p]));

/* ---------- categories ---------- */
const nodes = new Map();
function walk(list, parent, depth) {
  return list.map(c => {
    const n = { name: c.name, path: c.path, parent, depth, children: [] };
    nodes.set(c.path, n); n.children = walk(c.children || [], n, depth + 1); return n;
  });
}
const tree = walk(CATS.tree, null, 0);
for (const n of nodes.values()) {
  const meta = CATS.cats[n.path] || {};
  const order = new Map((meta.order || []).map((h, i) => [h, i]));
  const set = new Set();
  for (const p of products) if (p.listed.includes(n.path) || p.crumbs.some(c => c.path === n.path) || (n.path === '/aktsii/' && p.old)) set.add(p);
  n.products = [...set].sort((a, b) => (b.stock - a.stock) || ((order.get(a.path) ?? 1e6) - (order.get(b.path) ?? 1e6)) || a.rank - b.rank);
  n.inStock = n.products.filter(p => p.stock).length;
  n.h1 = meta.h1 || n.name; n.seo = meta.seo || '';
  n.thumb = n.products.find(p => p.stock && p.thumb !== PLACEHOLDER)?.thumb || n.products[0]?.thumb || PLACEHOLDER;
}
const trailOf = n => { const t = []; for (let x = n; x; x = x.parent) t.unshift({ name: x.name, path: x.path }); return t; };
const leafOf = p => { let best = null; for (const n of nodes.values()) if (n.path !== '/aktsii/' && n.path !== '/podarunkovi-sertyfikaty/' && n.products.includes(p) && (!best || n.depth > best.depth)) best = n; return best; };
const nav = tree.map(d => ({ name: d.name, path: d.path, copy: DEPT_COPY[d.path] || '', count: d.inStock, countWord: plural(d.inStock, 'товар у наявності', 'товари у наявності', 'товарів у наявності'),
  children: d.children.map(c => ({ name: c.name, path: c.path, thumb: c.thumb, children: c.children.map(s => ({ name: s.name, path: s.path })) })) }));

/* ---------- output helpers ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
const write = (p, html) => { const f = path.join(OUT, p.replace(/^\//, ''), p.endsWith('.html') || p.endsWith('.xml') || p.endsWith('.txt') || p.endsWith('.json') ? '' : 'index.html'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); };
const copyDir = (src, dst) => fs.cpSync(src, dst, { recursive: true });
copyDir(path.join(ROOT, 'src/static'), path.join(OUT, 'assets'));
copyDir(path.join(ROOT, 'src/admin'), path.join(OUT, 'admin'));
// the admin panel opens without a key and reads the published copy of the data
fs.mkdirSync(path.join(OUT, 'admin/data'), { recursive: true });
for (const f of ['products.json', 'categories.json', 'brands.json']) fs.copyFileSync(path.join(ROOT, 'data', f), path.join(OUT, 'admin/data', f));
fs.copyFileSync(path.join(ROOT, 'scripts/leads-apps-script.gs'), path.join(OUT, 'admin/apps-script.txt'));
fs.rmSync(path.join(OUT, 'assets/img/logo-inline.svg'), { force: true });
const urls = [];
const emit = (p, html, { sitemap = true, prio = 0.5 } = {}) => { write(p, html); if (sitemap) urls.push([p, prio]); };

/* ---------- JSON-LD ---------- */
const orgLD = { '@context': 'https://schema.org', '@type': 'GroceryStore', name: 'Amici Italy', url: SITE + '/', logo: SITE + '/assets/img/logo.svg', image: SITE + '/assets/img/og.jpg', telephone: SITE_INFO.phones.map(p => p.raw), email: SITE_INFO.email,
  address: { '@type': 'PostalAddress', streetAddress: 'вул. Гетьмана Івана Мазепи, 268а', addressLocality: 'Коломия', postalCode: '78204', addressRegion: 'Івано-Франківська обл.', addressCountry: 'UA' },
  openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '09:00', closes: '18:00' }],
  sameAs: Object.values(SITE_INFO.socials), aggregateRating: { '@type': 'AggregateRating', ratingValue: RATING.value, reviewCount: RATING.count } };

/* ---------- catalog.json for client ---------- */
const compact = products.map(p => ({ i: p.id, n: p.name, b: p.brand || undefined, p: p.price, o: p.old || undefined, s: p.stock ? 1 : 0, u: p.path, t: p.thumb, h: p.hit ? 1 : 0, w: p.isNew ? 1 : 0, g: p.gf ? 1 : undefined, f: p.feat.length ? p.feat : undefined, r: p.rank }));
write('/assets/data/catalog.json', JSON.stringify(compact));

/* ---------- home ---------- */
const inStock = products.filter(p => p.stock);
const pick = (paths, fallback, n) => { const out = paths.map(s => byPath.get(s)).filter(p => p && p.stock && p.images.length); for (const p of fallback) { if (out.length >= n) break; if (!out.includes(p) && p.images.length) out.push(p); } return out.slice(0, n); };
const node = p => nodes.get(p);
const homeOrder = new Map((CATS.home || []).map((h, i) => [h, i]));
const byHome = (a, b) => (homeOrder.get(a.path) ?? 1e6) - (homeOrder.get(b.path) ?? 1e6) || a.rank - b.rank;
const hits = inStock.filter(p => p.hit).sort(byHome);
const top = (n, k) => (node(n)?.products || []).filter(p => p.stock && p.images.length).slice(0, k);
const HERO = fs.existsSync(path.join(ROOT, 'data/curation.json')) ? read('curation.json') : {};
const tileDefs = [
  ['/hurman-zona/', 'big', DEPT_COPY['/hurman-zona/']],
  ['/makarony/', 'mid'], ['/kava/', 'mid c-cream'], ['/olyvky/', 'mid c-cream'], ['/solodoshchi/', 'mid'],
  ['/bezghliutenovi-produkty/', 'mid c-lime'], ['/pobutova-khimiia/', 'mid'], ['/kosmetyka/', 'mid c-cream'], ['/aktsii/', 'mid c-red'],
];
const tiles = tileDefs.filter(([p]) => node(p)).map(([p, cls, desc]) => { const n = node(p); const imgs = (HERO.tiles?.[p] || []).map(s => byPath.get(s)).filter(x => x?.images.length).concat(top(p, 4)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2).map(x => cls.includes('big') ? x.large : x.thumb); return { path: p, name: n.name, count: n.inStock, cls, desc, imgs }; });
const brandCounts = new Map(); inStock.forEach(p => { if (p.brandPath) brandCounts.set(p.brand, (brandCounts.get(p.brand) || 0) + 1); });
const topBrands = [...brandCounts].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([name]) => ({ name, path: BRANDS[name] }));
const homeModel = {
  heroProducts: pick(HERO.hero || [], hits, 4),
  giftArt: pick(HERO.gift || [], top('/hurman-zona/', 6), 3),
  storyArt: pick(HERO.story || [], [...top('/makarony/', 2), ...top('/oliia/', 2), ...top('/kava/', 2)], 3),
  tiles,
  hits: hits.concat(inStock.filter(p => !p.hit).sort((a, b) => a.rank - b.rank)).slice(0, 12),
  news: inStock.filter(p => p.isNew).sort(byHome).slice(0, 12),
  sale: inStock.filter(p => p.old).sort((a, b) => (1 - a.price / a.old) < (1 - b.price / b.old) ? 1 : -1).slice(0, 12),
  gfProducts: top('/bezghliutenovi-produkty/', 12),
  brands: topBrands,
  counts: { products: Math.floor(inStock.length / 10) * 10, pasta: 99, gf: node('/bezghliutenovi-produkty/')?.inStock || 0 },
  card: p => productCard(p),
};
emit('/', page({ nav, current: '/', title: 'Amici Italy — товари з Італії: паста, кава, оливкова олія, солодощі, побутова хімія', description: `Сімейний інтернет-магазин італійських продуктів і побутової хімії. Відправка в день замовлення до ${SITE_INFO.cutoff}, безкоштовна доставка від ${SITE_INFO.freeShipping} ₴, самовивіз у Коломиї. ☎ ${SITE_INFO.phones[0].label}`, canonical: '/', ogImage: '/assets/img/og.jpg', jsonld: [orgLD, { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Amici Italy', url: SITE + '/', potentialAction: { '@type': 'SearchAction', target: SITE + '/poshuk/?q={q}', 'query-input': 'required name=q' } }], preload: homeModel.heroProducts.slice(0, 2).map(p => p.large), body: homeBody(homeModel) }), { prio: 1 });

/* ---------- catalog index ---------- */
const katalogBody = `<div class="page-head"><div class="wrap">${(await import('./lib/components.mjs')).crumbs([{ name: 'Каталог', path: '/katalog/' }])}<h1 class="h1">Каталог товарів</h1><p class="lead">${inStock.length} ${plural(inStock.length, 'товар', 'товари', 'товарів')} у наявності: продукти з Італії, безглютенові товари, побутова хімія та косметика.</p></div></div>
<div class="wrap" style="padding:24px var(--gutter) 96px;display:grid;gap:56px">${tree.map(d => `<section aria-labelledby="k-${d.path.replace(/\W/g, '')}">
  <div class="section-head" style="margin-bottom:20px"><div><h2 class="h2" id="k-${d.path.replace(/\W/g, '')}">${esc(d.name)}</h2>${DEPT_COPY[d.path] ? `<p class="muted">${esc(DEPT_COPY[d.path])}</p>` : ''}</div><a class="link" href="${url(d.path)}">Усі ${d.inStock} ${plural(d.inStock, 'товар', 'товари', 'товарів')} ${'→'}</a></div>
  ${d.children.length ? `<div class="grid-products" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))">${d.children.map(c => `<a class="cat-tile" style="min-height:190px" href="${url(c.path)}"><div><span class="ct-name" style="font-size:24px">${esc(c.name)}</span><div class="ct-count">${c.inStock} ${plural(c.inStock, 'товар', 'товари', 'товарів')}</div></div><span class="ct-imgs" aria-hidden="true" style="width:58%;height:62%"><img src="${c.thumb}" alt="" width="360" height="360" loading="lazy"></span></a>`).join('')}</div>`
    : `<div class="grid-products">${d.products.filter(p => p.stock).slice(0, 5).map(p => productCard(p)).join('')}</div>`}
</section>`).join('')}</div>`;
emit('/katalog/', page({ nav, current: '/katalog/', title: 'Каталог товарів з Італії — Amici Italy', description: `Каталог Amici Italy: ${inStock.length} товарів у наявності — паста, кава, оливки та олія, солодощі, безглютенові продукти, побутова хімія та косметика з Італії.`, canonical: '/katalog/', body: katalogBody }), { prio: 0.9 });

/* ---------- category pages ---------- */
for (const n of nodes.values()) {
  const trail = trailOf(n);
  const stockPrices = n.products.filter(p => p.stock).map(p => p.price);
  const minP = stockPrices.length ? Math.min(...stockPrices) : null;
  const lead = n.depth === 0 && DEPT_COPY[n.path] ? DEPT_COPY[n.path] : (n.inStock ? `${n.inStock} ${plural(n.inStock, 'товар', 'товари', 'товарів')} у наявності${minP ? ` · від ${money(minP)}` : ''}` : 'Товари розділу тимчасово відсутні — залиште заявку, і ми повідомимо про надходження.');
  const cat = { ...n, trail, lead, ids: n.products.map(p => p.id), children: n.children.filter(c => c.products.length).map(c => ({ path: c.path, name: c.name, thumb: c.thumb, count: c.inStock })) };
  const title = `${n.h1} — купити в інтернет-магазині Amici Italy`;
  const desc = n.inStock ? `${n.h1}: ${n.inStock} ${plural(n.inStock, 'товар', 'товари', 'товарів')} у наявності${minP ? ` від ${Math.round(minP)} грн` : ''}. Товари з Італії, доставка по Україні 1–3 дні, безкоштовно від ${SITE_INFO.freeShipping} грн. ☎ ${SITE_INFO.phones[0].label}` : `${n.h1} в інтернет-магазині Amici Italy. Товари з Італії з доставкою по Україні.`;
  emit(n.path, page({ nav, current: trail[0].path, title, description: desc, canonical: n.path, ogImage: n.products[0]?.large?.replace(BASE, '/'), jsonld: [crumbsLD(trail, SITE)], body: categoryBody(cat) }), { prio: n.depth === 0 ? 0.9 : 0.8 });
}

/* ---------- product pages ---------- */
for (const p of products) {
  const leaf = leafOf(p);
  const trail = leaf ? trailOf(leaf) : (p.crumbs || []);
  const pool = (leaf?.products || []).filter(x => x !== p && x.stock);
  const related = pool.slice(0, 12);
  if (related.length < 6 && leaf?.parent) for (const x of leaf.parent.products) { if (related.length >= 12) break; if (x !== p && x.stock && !related.includes(x)) related.push(x); }
  const plain = strip(p.desc);
  const description = clip(`${p.name} — ${money(p.price).replace('₴', 'грн')}. ${p.stock ? 'В наявності.' : ''} ${plain}`, 158);
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, sku: p.sku || undefined, gtin13: /^\d{13}$/.test(p.sku) ? p.sku : undefined, image: p.images.map(i => SITE + i.replace(BASE, '/')), description: clip(plain, 500) || p.name, brand: p.brand ? { '@type': 'Brand', name: p.brand } : undefined, category: trail.map(t => t.name).join(' / '),
    offers: { '@type': 'Offer', url: SITE + p.path, priceCurrency: 'UAH', price: p.price, availability: p.stock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name: 'Amici Italy' } } };
  emit(p.path, page({ nav, current: trail[0]?.path, title: p.seoTitle || `${p.name} — купити за ${Math.round(p.price)} грн | Amici Italy`, description: p.seoDesc || description, canonical: p.path, ogImage: p.large === PLACEHOLDER ? undefined : p.large.replace(BASE, '/'), jsonld: [ld, crumbsLD([...trail, { name: p.name, path: p.path }], SITE)], preload: p.large === PLACEHOLDER ? [] : [p.large], body: productBody(p, { related, trail }), bodyClass: 'is-product' }), { prio: p.stock ? 0.7 : 0.4 });
}

/* ---------- brands ---------- */
const brandMap = new Map();
products.forEach(p => { if (p.brandPath) { if (!brandMap.has(p.brandPath)) brandMap.set(p.brandPath, { name: p.brand, path: p.brandPath, products: [] }); brandMap.get(p.brandPath).products.push(p); } });
for (const b of brandMap.values()) {
  if (nodes.has(b.path) || byPath.has(b.path)) continue;
  b.products.sort((a, c) => (c.stock - a.stock) || a.rank - c.rank);
  const st = b.products.filter(p => p.stock).length;
  const cat = { path: b.path, name: b.name, h1: b.name, trail: [{ name: 'Бренди', path: '/brendy/' }, { name: b.name, path: b.path }], lead: `${b.products.length} ${plural(b.products.length, 'товар', 'товари', 'товарів')} бренду ${b.name}${st ? `, ${st} у наявності` : ''}.`, ids: b.products.map(p => p.id), products: b.products, children: [], seo: '' };
  emit(b.path, page({ nav, current: '', title: `${b.name} — купити товари бренду в Amici Italy`, description: `Товари ${b.name} в інтернет-магазині Amici Italy: ${b.products.length} позицій. Доставка по Україні, безкоштовно від ${SITE_INFO.freeShipping} грн.`, canonical: b.path, jsonld: [crumbsLD(cat.trail, SITE)], body: categoryBody(cat) }), { prio: 0.5 });
}
const letters = new Map(); [...brandMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'en')).forEach(b => { const l = /[a-z]/i.test(b.name[0]) ? b.name[0].toUpperCase() : /\d/.test(b.name[0]) ? '0–9' : b.name[0].toUpperCase(); if (!letters.has(l)) letters.set(l, []); letters.get(l).push(b); });
emit('/brendy/', page({ nav, current: '', title: 'Бренди — Amici Italy', description: `${brandMap.size} брендів в інтернет-магазині Amici Italy: Barilla, Lavazza, De Cecco та інші.`, canonical: '/brendy/', body: `<div class="page-head"><div class="wrap">${(await import('./lib/components.mjs')).crumbs([{ name: 'Бренди', path: '/brendy/' }])}<h1 class="h1">Бренди</h1><p class="lead">${brandMap.size} ${plural(brandMap.size, 'бренд', 'бренди', 'брендів')} у нашому асортименті.</p></div></div><div class="wrap" style="padding:32px var(--gutter) 96px"><div class="brand-index">${[...letters].map(([l, bs]) => `<div class="brand-letter"><h2>${esc(l)}</h2>${bs.map(b => `<a href="${url(b.path)}"><span>${esc(b.name)}</span><small>${b.products.length}</small></a>`).join('')}</div>`).join('')}</div></div>` }), { prio: 0.5 });

/* ---------- info pages ---------- */
const legal = f => fs.readFileSync(path.join(ROOT, 'data/pages', f + '.html'), 'utf8');
const infoPages = [
  ['/oplata-i-dostavka/', 'Оплата і доставка — Amici Italy', `Доставка по Україні «Новою поштою» та «Укрпоштою» 1–3 дні, безкоштовно для оплачених замовлень від ${SITE_INFO.freeShipping} грн. Відправка в день замовлення до ${SITE_INFO.cutoff}. Самовивіз у Коломиї.`, info.deliveryPage()],
  ['/obmin-ta-povernennia/', 'Обмін та повернення — Amici Italy', 'Умови обміну та повернення товарів в інтернет-магазині Amici Italy: 14 днів для товарів належної якості, порядок повернення та повернення коштів.', info.returnsPage()],
  ['/pro-nas/', 'Про нас — Amici Italy', 'Amici Italy — сімейний магазин італійських продуктів та засобів для дому. Доставляємо від наших постачальників з Італії.', info.aboutPage()],
  ['/kontaktna-informatsiia/', 'Контакти — Amici Italy', `Телефони ${SITE_INFO.phones.map(p => p.label).join(', ')}, ${SITE_INFO.email}. ${SITE_INFO.address}. ${SITE_INFO.hours}.`, info.contactsPage()],
  ['/vidhuky-pro-mahazyn/', 'Відгуки про магазин Amici Italy', `Відгуки покупців про інтернет-магазин Amici Italy: середня оцінка ${RATING.value} з 5.`, info.reviewsPage()],
  ['/uhoda-korystuvacha/', 'Угода користувача — Amici Italy', 'Публічна оферта інтернет-магазину amiciitaly.com.ua на замовлення, придбання, продаж та доставку товарів.', info.legalPage('/uhoda-korystuvacha/', 'Угода користувача', legal('uhoda-korystuvacha'))],
  ['/polityka-konfidentsiinosti/', 'Політика конфіденційності — Amici Italy', 'Політика конфіденційності та захисту персональних даних інтернет-магазину amiciitaly.com.ua.', info.legalPage('/polityka-konfidentsiinosti/', 'Політика конфіденційності', legal('polityka-konfidentsiinosti'))],
];
for (const [p, title, description, body] of infoPages) emit(p, page({ nav, current: '', title, description, canonical: p, jsonld: p === '/kontaktna-informatsiia/' ? [orgLD] : [], body }), { prio: 0.4 });
emit('/checkout/', page({ nav, current: '', title: 'Оформлення замовлення — Amici Italy', description: 'Оформлення замовлення в інтернет-магазині Amici Italy.', canonical: '/checkout/', noindex: true, body: info.checkoutBody(), bodyClass: 'is-checkout' }), { sitemap: false });
emit('/obrane/', page({ nav, current: '', title: 'Обране — Amici Italy', description: 'Збережені товари.', canonical: '/obrane/', noindex: true, body: info.favoritesBody() }), { sitemap: false });
emit('/poshuk/', page({ nav, current: '', title: 'Пошук — Amici Italy', description: 'Пошук товарів в інтернет-магазині Amici Italy.', canonical: '/poshuk/', noindex: true, body: info.searchBody() }), { sitemap: false });
write('/404.html', page({ nav, current: '', title: 'Сторінку не знайдено — Amici Italy', description: 'Сторінку не знайдено.', canonical: '/404.html', noindex: true, body: info.notFoundBody() }));
// legacy URL from the old site
write('/profile/favorites/index.html', `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${url('/obrane/')}"><link rel="canonical" href="${SITE}/obrane/"><title>Обране</title>`);

/* ---------- sitemap / robots ---------- */
const today = new Date().toISOString().slice(0, 10);
write('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, pr]) => `<url><loc>${SITE}${p}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`);
write('/robots.txt', `User-agent: *\nDisallow: /checkout/\nDisallow: /poshuk/\nDisallow: /obrane/\nDisallow: /admin/\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

console.log(`Built ${urls.length} indexed pages (${products.length} products, ${nodes.size} categories, ${brandMap.size} brands) → ${path.relative(ROOT, OUT)}/ with BASE=${BASE} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
