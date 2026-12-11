import { esc, url, icon, money, plural } from '../lib/util.mjs';
import { SITE_INFO as S, REVIEWS, RATING } from '../lib/site.mjs';
import { rail, reviewCard, stars } from '../lib/components.mjs';
import { arcSVG } from '../lib/arc.mjs';
import { consent, messengerPills } from '../lib/layout.mjs';

export function homeBody(m) {
  const { heroProducts, tiles, hits, news, sale, gfProducts, brands, giftArt, storyArt, counts } = m;

  const hero = `<section class="hero" aria-labelledby="hero-t">
  <div class="wrap hero-grid">
    <div class="hero-copy">
      <span class="eyebrow">Товари з Італії · сімейний магазин</span>
      <h1 class="display" id="hero-t">Італія, яку можна <em>скуштувати</em></h1>
      <p class="lead">Паста, оливкова олія та оливки, запашна кава, солодощі й побутова хімія — доставляємо по всій Україні від наших постачальників з Італії.</p>
      <div class="hero-cta">
        <a class="btn btn-lg" href="${url('/katalog/')}">Перейти до каталогу ${icon('arrow-right', 'ic-move')}</a>
        <button class="btn btn-ghost btn-lg" type="button" data-scroll="#gift">${icon('gift')} Підібрати подарунок</button>
      </div>
      <ul class="hero-facts" role="list">
        <li><b>${RATING.value}</b><span>${stars()}<br>${RATING.count} відгуків покупців</span></li>
        <li><b>до ${S.cutoff}</b><span>замовили — відправимо в той самий день</span></li>
        <li><b>${counts.products}+</b><span>товарів у каталозі, ${counts.pasta}+ видів пасти</span></li>
      </ul>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="hero-arc">${arcSVG({ size: 800, stripes: 25 })}</div>
      <div class="hero-shelf">${heroProducts.map((p, i) => `<div class="hero-p"><img src="${p.large}" alt="" width="720" height="720" ${i < 2 ? 'fetchpriority="high"' : 'loading="lazy"'}></div>`).join('')}</div>
      <div class="hero-tag t1"><span class="dot">${icon('truck')}</span><span><b>Безкоштовна доставка</b>від ${S.freeShipping} ₴</span></div>
      <div class="hero-tag t2"><span class="dot" style="background:var(--red)">${icon('store')}</span><span><b>Самовивіз у Коломиї</b>безкоштовно</span></div>
    </div>
  </div>
</section>
<section class="benefits" aria-label="Переваги">
  <div class="wrap"><ul class="benefits-list" role="list">
    <li>${icon('leaf')}<span><b>Напряму з Італії</b>від наших постачальників</span></li>
    <li>${icon('clock')}<span><b>Відправка в день замовлення</b>при оформленні до ${S.cutoff}</span></li>
    <li>${icon('truck')}<span><b>Доставка 1–3 дні</b>«Нова пошта» по всій Україні</span></li>
    <li>${icon('gift')}<span><b>Безкоштовна доставка</b>для оплачених замовлень від ${S.freeShipping} ₴</span></li>
  </ul></div>
</section>`;

  const cats = `<section class="section" aria-labelledby="cats-t">
  <div class="wrap">
    <div class="section-head reveal"><div><span class="eyebrow">Каталог</span><h2 class="h2" id="cats-t">Що покласти в <em>кошик</em> сьогодні?</h2></div><a class="link" href="${url('/katalog/')}">Усі категорії ${icon('arrow-right')}</a></div>
    <div class="cats">${tiles.map((t, i) => `<a class="cat-tile ${t.cls || ''} reveal${i % 4 ? ' reveal-d' + (i % 4) : ''}" href="${url(t.path)}">
      <div><span class="ct-name">${esc(t.name)}</span><div class="ct-count">${t.count} ${plural(t.count, 'товар', 'товари', 'товарів')}</div>${t.desc ? `<p class="ct-desc">${esc(t.desc)}</p>` : ''}</div>
      <span class="ct-go" aria-hidden="true">${icon('arrow-right')}</span>
      <span class="ct-imgs" aria-hidden="true">${t.imgs.map(s => `<img src="${s}" alt="" width="360" height="360" loading="lazy">`).join('')}</span>
    </a>`).join('')}</div>
  </div>
</section>`;

  const gift = `<section class="section-sm" id="gift" aria-labelledby="gift-t">
  <div class="wrap">
    <div class="lead-split on-dark reveal">
      <div class="ls-copy">
        <span class="eyebrow">Гурман-зона · подарунки</span>
        <h2 class="h2" id="gift-t">Не всі подарунки <em>представлені</em> на сайті</h2>
        <p class="lead">У нас у наявності значно більший асортимент. Залиште контакти — допоможемо підібрати ідеальний подарунок під ваш бюджет та побажання.</p>
        <form class="form" data-lead="gift" novalidate>
          <div class="field"><span class="field-label" id="budget-l" style="color:#e6eadf">Бюджет подарунка</span>
            <div class="chips" role="radiogroup" aria-labelledby="budget-l">
              ${['до 1000 ₴', '1000–2500 ₴', '2500–5000 ₴', 'від 5000 ₴'].map((b, i) => `<label class="chip"><input type="radio" name="budget" value="${b}"${i === 1 ? ' checked' : ''}>${b}</label>`).join('')}
            </div>
          </div>
          <div class="form-row">
            <div class="field"><label for="g-name">Ваше імʼя</label><input class="input" id="g-name" name="name" autocomplete="given-name" placeholder="Як до вас звертатися"></div>
            <div class="field"><label for="g-phone">Телефон <span class="req">*</span></label><input class="input" id="g-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть коректний номер</span></div>
          </div>
          <button class="btn btn-light btn-lg" type="submit">${icon('gift')} Підібрати подарунок</button>
          ${consent()}
        </form>
      </div>
      <div class="ls-art" aria-hidden="true">
        <div class="arc-bg">${arcSVG({ size: 800, stripes: 23, ink: '#F4EEE2' })}</div>
        ${giftArt.map((p, i) => `<img src="${p.large}" alt="" loading="lazy" style="${['width:58%;bottom:6%;left:4%;z-index:2', 'width:46%;bottom:10%;right:2%;z-index:1', 'width:34%;bottom:44%;right:24%;z-index:0'][i]}">`).join('')}
      </div>
    </div>
  </div>
</section>`;

  const story = `<section class="section" aria-labelledby="story-t">
  <div class="wrap story">
    <div class="story-visual reveal" aria-hidden="true">
      <div class="arc-bg">${arcSVG({ size: 800, stripes: 25 })}</div>
      <div class="sv-products">${storyArt.map(p => `<img src="${p.large}" alt="" loading="lazy">`).join('')}</div>
    </div>
    <div class="reveal reveal-d1" style="display:grid;gap:22px">
      <span class="eyebrow">Про нас</span>
      <h2 class="h2" id="story-t">Сімейна справа, що виросла з <em>любові</em> до італійської кухні</h2>
      <p class="lead">Починалося все з того, що ми привозили невеликі партії італійських продуктів до України. Сьогодні на наших поличках — продукти та засоби, які ми доставляємо безпосередньо від постачальників з Італії.</p>
      <ul class="story-points" role="list">
        <li>${icon('leaf')}<b>Паста — основа італійської кухні</b>Понад ${counts.pasta} видів макаронів: не лише спагеті й пенне, а десятки форм і розмірів.</li>
        <li>${icon('sparkle')}<b>Оливкова олія для гурманів</b>Італійська олія та оливки — від класики до Bella di Cerignola.</li>
        <li>${icon('family')}<b>Кава на будь-який смак</b>У зернах, мелена, в капсулах і без кофеїну — від різних виробників.</li>
        <li>${icon('shield')}<b>Для дому та догляду</b>Засоби для прання, миття посуду й прибирання, косметика для всієї родини.</li>
      </ul>
      <div><a class="link" href="${url('/pro-nas/')}">Більше про Amici Italy ${icon('arrow-right')}</a></div>
    </div>
  </div>
</section>`;

  const gf = gfProducts.length ? `<section class="section-sm bg-cream" aria-labelledby="gf-t">
  <div class="wrap">
    <div class="section-head reveal"><div><span class="eyebrow">Окремий розділ</span><h2 class="h2" id="gf-t">Без глютену — <em>смачно, безпечно, різноманітно</em></h2><p class="lead">${counts.gf} ${plural(counts.gf, 'товар', 'товари', 'товарів')} без глютену: паста, солодощі, соуси, снеки та напої.</p></div><a class="link" href="${url('/bezghliutenovi-produkty/')}">Увесь розділ ${icon('arrow-right')}</a></div>
    <div class="rail" data-rail="gf"><div class="rail-track" tabindex="0" aria-label="Безглютенові продукти">${gfProducts.map(p => m.card(p)).join('')}</div><div class="rail-progress" aria-hidden="true"><span></span></div></div>
  </div>
</section>` : '';

  const how = `<section class="section bg-forest on-dark" aria-labelledby="how-t">
  <div class="wrap">
    <div class="section-head reveal"><div><span class="eyebrow">Доставка та оплата</span><h2 class="h2" id="how-t">Від кошика до вашої кухні — <em style="white-space:nowrap">за 1–3 дні</em></h2></div><a class="btn btn-outline-light" href="${url('/oplata-i-dostavka/')}">Усі умови доставки</a></div>
    <ol class="steps reveal" role="list">
      <li><b>Оформіть замовлення</b>На сайті, телефоном або в месенджері. Мінімальне замовлення — ${S.minOrder} ₴.</li>
      <li><b>Відправимо в той самий день</b>Замовлення до ${S.cutoff} відправляємо в день покупки, після ${S.cutoff} — наступного робочого дня.</li>
      <li><b>Отримайте зручно</b>«Нова пошта» — відділення, поштомат або курʼєр; «Укрпошта»; самовивіз у Коломиї.</li>
      <li><b>Оплатіть як вам зручно</b>Онлайн карткою (plata by mono), післяплата, готівкою при самовивозі або за реквізитами.</li>
    </ol>
    <div class="delivery-table reveal">
      <div class="dt-item"><b>Безкоштовна доставка</b><span>для оплачених замовлень від ${S.freeShipping} ₴</span></div>
      <div class="dt-item"><b>«Нова пошта» від 70 ₴</b><span>відділення та поштомати · курʼєр від 115 ₴</span></div>
      <div class="dt-item"><b>Самовивіз — безкоштовно</b><span>${S.addressShort} · зберігання 48 годин</span></div>
    </div>
  </div>
</section>`;

  const reviews = `<section class="section" aria-labelledby="rev-t">
  <div class="wrap reviews-wrap">
    <div class="rating-card reveal">
      <span class="eyebrow">Відгуки про магазин</span>
      <div style="display:flex;align-items:flex-end;gap:14px"><span class="rating-big">${RATING.value}</span><span style="padding-bottom:10px">${stars()}<br><span class="small muted">${RATING.count} відгуків</span></span></div>
      <h2 class="h3" id="rev-t">Що кажуть наші покупці</h2>
      <a class="btn btn-ghost" href="${url('/vidhuky-pro-mahazyn/')}">Усі відгуки</a>
    </div>
    <div class="rail reviews-rail reveal reveal-d1" data-rail="rev">
      <div class="rail-track" tabindex="0" aria-label="Відгуки">${REVIEWS.filter(r => r.text.length > 40).slice(0, 8).map(reviewCard).join('')}</div>
      <div style="display:flex;align-items:center;gap:16px;margin-top:4px"><div class="rail-progress" style="flex:1;margin:0" aria-hidden="true"><span></span></div><div class="rail-nav"><button type="button" data-rail-prev="rev" aria-label="Попередні відгуки">${icon('arrow-left')}</button><button type="button" data-rail-next="rev" aria-label="Наступні відгуки">${icon('arrow-right')}</button></div></div>
    </div>
  </div>
</section>`;

  const brandStrip = brands.length ? `<section aria-label="Бренди"><div class="marquee"><div class="marquee-track">${[...brands, ...brands].map((b, i) => `<a href="${url(b.path)}"${i >= brands.length ? ' tabindex="-1" aria-hidden="true"' : ''}>${esc(b.name)}</a>`).join('')}</div></div></section>` : '';

  const cta = `<section class="section" aria-labelledby="cta-t">
  <div class="wrap"><div class="cta-band reveal">
    <div class="arc-deco" aria-hidden="true">${arcSVG({ size: 600, stripes: 19 })}</div>
    <div style="display:grid;gap:18px;position:relative">
      <span class="eyebrow">Потрібна порада?</span>
      <h2 class="h2" id="cta-t">Допоможемо з вибором і <em>оформимо</em> замовлення</h2>
      <p class="lead">Зателефонуйте ${S.phones.map(p => `<a href="tel:${p.raw}" style="color:var(--ink);font-weight:700;white-space:nowrap">${p.label}</a>`).join(' або ')}, напишіть у месенджер чи залиште номер — передзвонимо (${S.hours}).</p>
      ${messengerPills()}
    </div>
    <form class="form" data-lead="callback" novalidate style="position:relative;background:#fff;border-radius:16px;padding:clamp(20px,3vw,32px);border:1px solid var(--line)">
      <h3 style="font-size:20px">Замовити дзвінок</h3>
      <div class="field"><label for="c-name">Ваше імʼя</label><input class="input" id="c-name" name="name" autocomplete="given-name" placeholder="Як до вас звертатися"></div>
      <div class="field"><label for="c-phone">Телефон <span class="req">*</span></label><input class="input" id="c-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+38 (0__) ___-__-__" required data-phone><span class="field-err">Вкажіть коректний номер</span></div>
      <button class="btn btn-block btn-lg" type="submit">${icon('phone')} Передзвоніть мені</button>
      ${consent()}
    </form>
  </div></div>
</section>`;

  return [
    hero,
    cats,
    rail({ id: 'hits', eyebrow: 'Обирають найчастіше', title: 'Хіти <em>продажу</em>', link: '/katalog/', products: hits }),
    gift,
    rail({ id: 'new', eyebrow: 'Щойно на поличках', title: '<em>Новинки</em> асортименту', link: '/katalog/', products: news }),
    story,
    gf,
    sale.length ? rail({ id: 'sale', eyebrow: 'Ціни зі знижкою', title: '<em>Акції</em> та знижки', link: '/aktsii/', linkText: 'Усі акції', products: sale }) : '',
    how,
    reviews,
    brandStrip,
    cta,
  ].join('\n');
}
