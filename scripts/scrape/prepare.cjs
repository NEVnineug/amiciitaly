// Normalises the scraped storefront (raw product pages + category listings) into data/*.json.
// Usage: node scripts/scrape/prepare.cjs <scratch-dir>   (needs `cheerio`)
const fs = require('fs'); const path = require('path'); const cheerio = require('cheerio');
const S = process.argv[2]; const OUT = path.join(__dirname, '../../data');
const RAW = S + '/raw/p';
const num = s => (s ? parseFloat(String(s).replace(/[^\d.,]/g, '').replace(',', '.')) : null);
const cleanHTML = h => {
  if (!h) return '';
  const $ = cheerio.load(h, null, false);
  $('script,style,iframe,img,video,form').remove();
  $('*').each((i, e) => { for (const a of Object.keys(e.attribs || {})) if (!['href', 'colspan', 'rowspan'].includes(a)) $(e).removeAttr(a); });
  $('a').each((i, a) => { const h = $(a).attr('href') || ''; if (/^https?:\/\/(www\.)?amiciitaly\.com\.ua/.test(h)) $(a).attr('href', h.replace(/^https?:\/\/(www\.)?amiciitaly\.com\.ua/, '')); else if (!h.startsWith('/')) $(a).replaceWith($(a).html()); });
  $('span, font, div').each((i, e) => { $(e).replaceWith($(e).html() || ''); });
  $('h1').each((i, e) => { e.tagName = 'h2'; });
  $('p, li, h2, h3, h4, strong, b').each((i, e) => { if (!$(e).text().replace(/ /g, ' ').trim()) $(e).remove(); });
  return $.html().replace(/&nbsp;| /g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
};
const products = [];
for (const f of fs.readdirSync(RAW)) {
  const h = fs.readFileSync(RAW + '/' + f, 'utf8'); const $ = cheerio.load(h);
  const name = $('h1.product-title').text().trim(); if (!name) continue;
  const canon = ($('link[rel=canonical]').attr('href') || '').replace(/^https?:\/\/(www\.)?amiciitaly\.com\.ua/, '');
  const idM = h.match(/comparison-product-(\d+)/) || h.match(/data-id="(\d+)"/);
  const crumbs = []; const seen = new Set();
  $('.product__section--header .breadcrumbs .breadcrumbs-i a').each((i, a) => { const href = ($(a).attr('href') || '').replace(/^https?:\/\/(www\.)?amiciitaly\.com\.ua/, ''); if (href === '/' || href === '/katalog/' || seen.has(href)) return; seen.add(href); crumbs.push({ name: $(a).text().trim(), path: href }); });
  const priceBox = $('.product-price').first();
  const price = num(priceBox.find('meta[itemprop=price]').attr('content') || priceBox.find('.product-price__item').first().text());
  const old = num(priceBox.find('.product-price__old-price').first().text());
  const avail = $('.product-header__availability').first().text().trim();
  const sku = $('.product-header__code').first().clone().children().remove().end().text().trim();
  const images = []; $('.gallery__photos-list .gallery__item .gallery__link').each((i, a) => { const d = $(a).attr('data-href'); if (d && !images.includes(d)) images.push(d); });
  if (!images.length) { const s = $('.gallery__photo-img').attr('src'); if (s) images.push(s); }
  const stickers = [...new Set($('.product__section--gallery .productSticker-content').map((i, x) => $(x).text().trim()).get())];
  const desc = cleanHTML($('.product-description .text').first().html());
  const feats = {}; $('.product-features__table').first().find('tr.product-features__row').each((i, tr) => { const k = $(tr).find('.product-features__cell-title').text().trim(); const v = $(tr).find('td').text().trim().replace(/\s+/g, ' '); if (k && v) feats[k] = v; });
  const brandM = h.match(/'item_brand':\s*'((?:\\'|[^'])*)'/);
  products.push({ id: idM ? +idM[1] : null, path: canon || '/' + f.replace(/\.html$/, '').replace(/__/g, '/') + '/', name, price, old: old && old > price ? old : null,
    stock: !/немає|відсут|закінч/i.test(avail), sku, crumbs, images, stickers, desc, feats,
    brand: (feats['Бренд'] || (brandM ? brandM[1].replace(/\\'/g, "'") : '')).trim(),
    metaTitle: $('title').text().trim(), metaDesc: $('meta[name=description]').attr('content') || '' });
}
// listing data: order (popularity), stickers, category SEO, brand slugs
const L = JSON.parse(fs.readFileSync(S + '/listing2.json', 'utf8'));
const byPath = new Map(products.map(p => [p.path, p]));
let rank = 0; const ranks = new Map();
for (const [cat, d] of Object.entries(L.cats)) d.items.forEach((it, i) => { const p = byPath.get(it.href); if (!p) return; if (!ranks.has(p.path)) ranks.set(p.path, rank++); if (it.stickers?.length) p.stickers = [...new Set([...p.stickers, ...it.stickers])]; (p.listed ||= new Set()).add(cat); });
products.forEach(p => { p.rank = ranks.has(p.path) ? ranks.get(p.path) : 99999; p.listed = [...(p.listed || [])]; p.hit = p.stickers.includes('Хіт'); p.isNew = p.stickers.includes('Новинка'); delete p.stickers; });
// brand slugs
const brands = {}; for (const [bp, d] of Object.entries(L.brands || {})) { if (d.h1) brands[d.h1.trim()] = bp; }
products.forEach(p => { if (/^\d*$/.test(p.brand)) p.brand = ''; });
// products listed on a brand page, or whose name contains a brand name, belong to that brand
for (const [bp, d] of Object.entries(L.brands || {})) (d.first || []).forEach(h => { const p = byPath.get(h); if (p && !p.brand && d.h1) p.brand = d.h1.trim(); });
const known = [...new Set([...Object.keys(brands), ...products.map(p => p.brand).filter(Boolean)])].filter(b => b.length > 2 && !['SOLE'].includes(b)).sort((a, b) => b.length - a.length);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const res = known.map(b => [b, new RegExp(`(^|[\\s"«(])${esc(b)}($|[\\s"»),.])`, 'i')]);
let inferred = 0; products.forEach(p => { if (p.brand) return; const m = res.find(([, r]) => r.test(p.name)); if (m) { p.brand = m[0]; inferred++; } });
console.log('brand inferred from name', inferred);
// home order
const home = (L.home || []).map(x => x.href);
const cats = {}; for (const [c, d] of Object.entries(L.cats)) cats[c] = { h1: d.h1, title: d.title, desc: d.desc, seo: cleanHTML(d.seo), order: d.items.map(i => i.href) };
const tree = JSON.parse(fs.readFileSync(S + '/data/tree.json', 'utf8'));
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(OUT + '/products.json', JSON.stringify(products.sort((a, b) => a.rank - b.rank)));
fs.writeFileSync(OUT + '/categories.json', JSON.stringify({ tree: tree.map(c => ({ name: c.name, path: c.href, children: c.subs.map(s => ({ name: s.name, path: s.href, img: s.img, children: s.subs.map(x => ({ name: x.name, path: x.href })) })) })), cats, home }, null, 1));
fs.writeFileSync(OUT + '/brands.json', JSON.stringify(brands, null, 1));
console.log('products', products.length, 'inStock', products.filter(p => p.stock).length, 'hits', products.filter(p => p.hit).length, 'new', products.filter(p => p.isNew).length, 'sale', products.filter(p => p.old).length, 'noId', products.filter(p => !p.id).length, 'brands', Object.keys(brands).length);
