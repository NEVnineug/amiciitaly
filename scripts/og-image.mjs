// Renders src/static/img/og.jpg (1200×630 social preview) from the logo and brand colours.
// Usage: node scripts/og-image.mjs   (needs Playwright)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { arcSVG } from '../src/lib/arc.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const logo = fs.readFileSync(path.join(ROOT, 'src/static/img/logo.svg'), 'utf8');
const font = f => 'data:font/woff2;base64,' + fs.readFileSync(path.join(ROOT, 'src/static/fonts', f)).toString('base64');
const fonts = fs.readdirSync(path.join(ROOT, 'src/static/fonts'));
const face = (fam, file, style = 'normal') => `@font-face{font-family:${fam};font-style:${style};font-weight:100 900;src:url(${font(file)});unicode-range:${/cyrillic/.test(file) ? 'U+0400-045F,U+0490-0491,U+2116' : 'U+0000-00FF,U+2000-206F,U+20B4'}}`;
const faces = fonts.map(f => face(/cormorant/.test(f) ? 'S' : 'M', f, /italic/.test(f) ? 'italic' : 'normal')).join('');
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
${faces}
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:radial-gradient(120% 90% at 85% 0%,#fffdf8 0%,#FBF8F1 45%,#F3EBDD 100%);font-family:M;color:#23211F;position:relative}
.logo{position:absolute;left:72px;top:52px;width:170px}.logo svg{width:100%;height:auto}
h1{position:absolute;left:72px;top:215px;margin:0;font:600 86px/1.02 S;letter-spacing:-.01em;width:720px}h1 em{color:#1E402F;font-style:italic;font-weight:500}
p{position:absolute;left:74px;bottom:62px;margin:0;font-size:22px;line-height:1.5;width:520px;font-weight:600;color:#1E402F}
p span{color:#76421D;font-weight:500}
.arc{position:absolute;right:-20px;bottom:30px;width:500px}.arc svg{width:100%;height:auto;display:block}
.base{position:absolute;right:0;bottom:0;width:560px;height:30px;background:#1E402F;border-radius:6px 0 0 0}
</style></head><body><div class="logo">${logo}</div><h1>Італія, яку можна <em>скуштувати</em></h1><p>amiciitaly.com.ua <br><span>товари з Італії з доставкою по Україні</span></p><div class="arc">${arcSVG({ size: 800, stripes: 25 })}</div><div class="base"></div></body></html>`;
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1200, height: 630 } });
await pg.setContent(html); await pg.evaluate(() => document.fonts.ready);
await pg.screenshot({ path: path.join(ROOT, 'src/static/img/og.jpg'), type: 'jpeg', quality: 86 }); await b.close();
console.log('og.jpg written');
