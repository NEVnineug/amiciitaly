// Downloads product photos from the current store as optimised WebP (360px card, 720px gallery).
// Usage: node scripts/scrape/images.cjs   (reads data/products.json, writes src/static/img/p and data/images.json)
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '../..'); const DIR = path.join(ROOT, 'src/static/img/p'); fs.mkdirSync(DIR, { recursive: true });
const products = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/products.json'), 'utf8'));
const MAX = 4; const jobs = [];
const variant = (src, size) => 'https://amiciitaly.com.ua' + src.replace(/\/\d+x\d+[a-z0-9]*\//, `/${size}/`).replace(/\.(jpe?g|png|webp)$/i, '.webp');
for (const p of products) {
  if (!p.id) continue;
  p.images.slice(0, p.stock ? MAX : 2).forEach((src, i) => {
    if (i === 0) jobs.push([variant(src, '360x360l80nn0'), path.join(DIR, `${p.id}-${i}-s.webp`)]);
    jobs.push([variant(src, '720x720l80nn0'), path.join(DIR, `${p.id}-${i}-l.webp`)]);
  });
}
const todo = jobs.filter(([, f]) => !fs.existsSync(f) || fs.statSync(f).size < 200);
console.log('jobs', jobs.length, 'todo', todo.length);
const list = path.join(require('os').tmpdir(), 'amici-img-jobs.txt');
fs.writeFileSync(list, todo.map(([u, f]) => `url = "${u}"\noutput = "${f}"`).join('\n'));
if (todo.length) { try { execFileSync('curl', ['-s', '-f', '-A', 'Mozilla/5.0', '--parallel', '--parallel-max', '6', '--retry', '3', '--retry-delay', '2', '-K', list], { stdio: 'inherit', maxBuffer: 1e9 }); } catch (e) { console.log('some downloads failed'); } }
const manifest = {};
for (const p of products) { let n = 0; while (fs.existsSync(path.join(DIR, `${p.id}-${n}-l.webp`)) && fs.statSync(path.join(DIR, `${p.id}-${n}-l.webp`)).size > 200) n++; if (n && !fs.existsSync(path.join(DIR, `${p.id}-0-s.webp`))) n = 0; manifest[p.id] = n; }
// store photo base names on each product (the format the admin panel edits)
for (const p of products) p.img = Array.from({ length: manifest[p.id] || 0 }, (_, i) => `${p.id}-${i}`);
fs.writeFileSync(path.join(ROOT, 'data/products.json'), JSON.stringify(products));
console.log('with images', Object.values(manifest).filter(Boolean).length, '/', products.length);
