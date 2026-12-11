const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('https://amiciitaly.com.ua/', { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  const tree = await p.evaluate(() => [...document.querySelectorAll('.products-menu__item')].map(li => {
    const a = li.querySelector('.products-menu__title-link');
    return { name: a.innerText.trim(), href: a.getAttribute('href'),
      subs: [...li.querySelectorAll('.productsMenu-submenu-i')].map(s => {
        const sa = s.querySelector('.productsMenu-submenu-a'); const img = s.querySelector('img');
        return { name: s.querySelector('.productsMenu-submenu-t')?.innerText.trim(), href: sa?.getAttribute('href'),
          img: img ? (img.getAttribute('srcset')||'').split(',').pop().trim().split(' ')[0] || img.src : null,
          subs: [...s.querySelectorAll('.productsMenu-list-i a')].map(x => ({ name: x.innerText.trim(), href: x.getAttribute('href') })) };
      }) };
  }));
  console.log(JSON.stringify(tree, null, 1)); await b.close();
})();
