const { chromium } = require('playwright');
const fs = require('fs'); const cheerio = require('cheerio');
const S = '/tmp/claude-0/s/790422295431/scratchpad';
const tree = JSON.parse(fs.readFileSync(S + '/data/tree.json', 'utf8'));
const paths = [];
for (const c of tree) { paths.push(c.href); for (const s of c.subs) { paths.push(s.href); for (const x of s.subs) paths.push(x.href); } }
const brands = [...fs.readFileSync(S + '/raw/brands-sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname);
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); let ctx, p;
  const open = async () => { try { await ctx?.close(); } catch {} ctx = await b.newContext(); p = await ctx.newPage();
    await p.route(/googletagmanager|google-analytics|facebook\.net|tiktok|binotel/, r => r.abort());
    await p.goto('https://amiciitaly.com.ua/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {}); await sleep(3000); };
  await open();
  const get = async rel => { for (let t = 0; t < 5; t++) { try { const [st, body] = await p.evaluate(async u => { const r = await fetch(u); return [r.status, await r.text()]; }, rel); if (st === 200 && body.length > 20000) { await sleep(350); return body; } console.log('bad', st, rel); if (st === 429) await sleep(60000); else await open(); } catch (e) { console.log('err', rel, e.message.slice(0, 60)); await sleep(3000); await open(); } } return null; };
  const parse = h => { const $ = cheerio.load(h); return { h1: $('h1').first().text().trim(), seo: $('#j-catalog-seo .text').first().html() || '', title: $('title').text().trim(), desc: $('meta[name=description]').attr('content') || '',
    items: $('.catalogCard-box').map((i, c) => ({ id: $(c).attr('data-id'), href: $(c).find('.catalogCard-title a').attr('href'), stickers: $(c).find('.productSticker-content').map((i, x) => $(x).text().trim()).get() })).get(),
    pages: Math.max(1, ...$('.pager a, .pager span').map((i, x) => parseInt($(x).text())).get().filter(n => !isNaN(n))) }; };
  const out = { cats: {}, brands: {}, home: null };
  const hh = await get('/'); if (hh) { const $ = cheerio.load(hh); out.home = $('.catalogCard-box').map((i, c) => ({ href: $(c).find('.catalogCard-title a').attr('href'), stickers: $(c).find('.productSticker-content').map((i, x) => $(x).text().trim()).get() })).get(); }
  for (const path of paths) {
    const h = await get(path); if (!h) continue; const r = parse(h); const items = [...r.items];
    for (let pg = 2; pg <= r.pages; pg++) { const hp = await get(path + `filter/page=${pg}/`); if (hp) items.push(...parse(hp).items); }
    out.cats[path] = { h1: r.h1, seo: r.seo, title: r.title, desc: r.desc, items }; console.log(path, items.length);
    fs.writeFileSync(S + '/listing2.json', JSON.stringify(out));
  }
  for (const path of brands) { const h = await get(path); if (!h) continue; const r = parse(h); out.brands[path] = { h1: r.h1, first: r.items.slice(0, 5).map(i => i.href) }; }
  fs.writeFileSync(S + '/listing2.json', JSON.stringify(out)); console.log('FINISHED'); await b.close();
})();
