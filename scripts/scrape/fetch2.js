const { chromium } = require('playwright');
const fs = require('fs');
const RAW = '/tmp/claude-0/s/790422295431/scratchpad/raw';
const urls = JSON.parse(fs.readFileSync(RAW + '/urls.json', 'utf8'));
const catRe = /pages-sitemap|brands/;
const pageUrls = new Set([...fs.readFileSync(RAW + '/pages-sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
const brandUrls = new Set([...fs.readFileSync(RAW + '/brands-sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
const prod = urls.filter(u => !pageUrls.has(u) && !brandUrls.has(u));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); let ctx, p;
  const open = async () => { try { await ctx?.close(); } catch {} ctx = await b.newContext(); p = await ctx.newPage();
    await p.route(/googletagmanager|google-analytics|facebook\.net|tiktok|binotel/, r => r.abort());
    await p.goto('https://amiciitaly.com.ua/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {}); await sleep(3000); };
  await open();
  let done = 0, bad = 0;
  for (const u of prod) {
    const rel = new URL(u).pathname; const f = RAW + '/p/' + rel.replace(/^\/|\/$/g, '').replace(/\//g, '__') + '.html';
    if (fs.existsSync(f)) { done++; continue; }
    for (let t = 0; t < 5; t++) {
      try {
        const [st, body] = await p.evaluate(async u => { const r = await fetch(u); return [r.status, await r.text()]; }, rel);
        if (st === 200 && body.length > 20000) { fs.writeFileSync(f, body); break; }
        console.log('bad', st, body.length, rel); bad++;
        if (st === 429) await sleep(60000); else if (body.includes('challenge_passed')) await open(); else { await sleep(3000); }
      } catch (e) { console.log('err', rel, e.message.slice(0, 80)); await sleep(3000); await open(); }
    }
    await sleep(400);
    if (++done % 50 === 0) console.log('done', done, '/', prod.length);
  }
  console.log('FINISHED', done, bad); await b.close();
})();
