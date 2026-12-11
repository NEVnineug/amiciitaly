/* Amici Italy storefront — vanilla JS, no dependencies. */
(() => {
  'use strict';
  const CFG = window.AMICI_CONFIG || {};
  const BASE = document.querySelector('meta[name="amici-base"]')?.content || '/';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const u = p => BASE + String(p).replace(/^\//, '');
  const money = n => Math.round(n).toLocaleString('uk-UA').replace(/ |,/g, ' ') + ' ₴';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (n, c = '') => `<svg class="ic ${c}" aria-hidden="true"><use href="${u('assets/icons.svg')}#${n}"/></svg>`;
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c; };
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('amici.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('amici.' + k, JSON.stringify(v)); } catch {} },
  };

  /* ---------------- catalog data ---------------- */
  let catalogP;
  const catalog = () => catalogP || (catalogP = fetch(u('assets/data/catalog.json')).then(r => r.json()).then(list => { const byId = new Map(list.map(p => [p.i, p])); return { list, byId }; }));
  const snap = p => ({ id: p.i, name: p.n, price: p.p, old: p.o || 0, img: p.t, url: p.u, brand: p.b || '' });

  /* ---------------- product card (mirrors server markup) ---------------- */
  const favs = new Set(store.get('fav', []));
  function card(p) {
    const sale = p.o && p.o > p.p;
    const b = [];
    if (sale) b.push(`<span class="tag tag-sale">−${Math.round((1 - p.p / p.o) * 100)}%</span>`);
    if (p.w) b.push('<span class="tag tag-new">Новинка</span>');
    if (p.h) b.push('<span class="tag tag-hit">Хіт</span>');
    if (p.g && b.length < 2) b.push('<span class="tag tag-gf">Без глютену</span>');
    if (!p.s) b.unshift('<span class="tag tag-oos">Немає в наявності</span>');
    const fav = favs.has(p.i);
    return `<article class="pcard${p.s ? '' : ' is-oos'}" data-pid="${p.i}">
  ${b.length ? `<div class="pcard-badges">${b.slice(0, 2).join('')}</div>` : ''}
  <button class="pcard-fav" type="button" data-fav="${p.i}" aria-pressed="${fav}" aria-label="${fav ? 'Прибрати з обраного' : 'Додати в обране'}: ${esc(p.n)}">${icon('heart')}</button>
  <a class="pcard-media" href="${u(p.u)}" tabindex="-1" aria-hidden="true"><img src="${p.t}" alt="" width="360" height="360" loading="lazy" decoding="async"></a>
  <div class="pcard-body"><span class="pcard-brand">${esc(p.b || '')}</span><h3 class="pcard-title"><a href="${u(p.u)}">${esc(p.n)}</a></h3>
    <div class="pcard-foot"><div class="price${sale ? ' is-sale' : ''}"><span class="price-now">${money(p.p)}</span>${sale ? `<span class="price-old"><span class="sr-only">Стара ціна </span>${money(p.o)}</span>` : ''}</div>
    ${p.s ? `<button class="add-btn" type="button" data-add="${p.i}" aria-label="Додати в кошик: ${esc(p.n)}">${icon('cart')}<span>Купити</span></button>` : `<button class="add-btn is-notify" type="button" data-notify="${p.i}" aria-label="Повідомити про наявність: ${esc(p.n)}"><span>Повідомити</span></button>`}</div></div>
</article>`;
  }

  /* ---------------- overlays: drawers & modals ---------------- */
  let lastFocus = null; const openStack = [];
  function lockScroll(on) { document.documentElement.style.overflow = on ? 'hidden' : ''; }
  function openLayer(el) {
    if (!el || el.classList.contains('is-open')) return;
    lastFocus = document.activeElement; el.classList.add('is-open'); el.setAttribute('aria-hidden', 'false'); openStack.push(el); lockScroll(true);
    $$('[aria-controls="' + el.id + '"]').forEach(b => b.setAttribute('aria-expanded', 'true'));
    setTimeout(() => { const f = el.querySelector('input:not([type=hidden]):not([type=radio]), button:not([data-close]), [href]') || el.querySelector('button'); f?.focus({ preventScroll: true }); }, 60);
  }
  function closeLayer(el) {
    el = el || openStack[openStack.length - 1]; if (!el) return;
    el.classList.remove('is-open'); el.setAttribute('aria-hidden', 'true');
    openStack.splice(openStack.indexOf(el), 1); if (!openStack.length) lockScroll(false);
    $$('[aria-controls="' + el.id + '"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    lastFocus?.focus?.({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if ($('#lightbox.is-open')) return closeLightbox(); if (openStack.length) closeLayer(); closeFilters(); }
    if (e.key === 'Tab' && openStack.length) {
      const el = openStack[openStack.length - 1]; const f = $$('a[href], button:not([disabled]), input:not([type=hidden]), select, textarea', el).filter(x => x.offsetParent !== null);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  });

  function resetFormWrap(modal) {
    const wrap = modal.querySelector('[data-form-wrap]'); if (!wrap) return;
    if (wrap.dataset.orig) wrap.innerHTML = wrap.dataset.orig; else wrap.dataset.orig = wrap.innerHTML;
    bindForms(wrap);
  }
  async function openModal(name, trigger) {
    const m = $('#modal-' + name); if (!m) return;
    resetFormWrap(m);
    const slot = m.querySelector('[data-quick-product]');
    if (slot) {
      slot.innerHTML = ''; delete m.dataset.product; delete m.dataset.cart;
      const pid = trigger?.dataset.quick || trigger?.dataset.notify;
      if (pid) {
        const { byId } = await catalog(); const p = byId.get(+pid);
        if (p) { m.dataset.product = pid; slot.innerHTML = `<div class="modal-product"><img src="${p.t}" alt=""><span><b>${esc(p.n)}</b><br>${money(p.p)}</span></div>`; }
      } else if (trigger?.hasAttribute('data-quick-cart')) {
        const c = cart.items(); m.dataset.cart = '1';
        slot.innerHTML = `<div class="modal-product"><img src="${c[0]?.img || ''}" alt=""><span><b>${cart.count()} ${plural(cart.count(), 'товар', 'товари', 'товарів')} у кошику</b><br>на суму ${money(cart.total())}</span></div>`;
      }
    }
    openLayer(m);
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-open],[data-close],[data-modal],[data-add],[data-fav],[data-notify],[data-scroll],[data-focus-search],[data-rail-prev],[data-rail-next]');
    if (!t) return;
    if (t.dataset.open) { e.preventDefault(); const el = document.getElementById(t.dataset.open); if (openStack.length && el.id !== 'cart-drawer') closeLayer(); if (el.id === 'cart-drawer') { openStack.slice().forEach(x => x.id !== 'cart-drawer' && closeLayer(x)); renderCart(); } openLayer(el); return; }
    if (t.hasAttribute('data-close')) { e.preventDefault(); closeLayer(t.closest('.drawer, .modal')); return; }
    if (t.dataset.modal) { e.preventDefault(); if (t.closest('.drawer')) closeLayer(t.closest('.drawer')); openModal(t.dataset.modal, t); return; }
    if (t.dataset.notify) { e.preventDefault(); openModal('notify', t); return; }
    if (t.dataset.add) { e.preventDefault(); addToCart(+t.dataset.add, t); return; }
    if (t.dataset.fav) { e.preventDefault(); toggleFav(+t.dataset.fav); return; }
    if (t.dataset.scroll) { e.preventDefault(); const el = $(t.dataset.scroll); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => el?.querySelector('input[type=tel]')?.focus({ preventScroll: true }), 700); return; }
    if (t.hasAttribute('data-focus-search')) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); const h = $('[data-header]'); h.classList.remove('is-stuck'); setTimeout(() => $('#q')?.focus(), 250); return; }
    if (t.dataset.railPrev || t.dataset.railNext) { const id = t.dataset.railPrev || t.dataset.railNext; const tr = $(`[data-rail="${id}"] .rail-track`); if (tr) tr.scrollBy({ left: (t.dataset.railPrev ? -1 : 1) * tr.clientWidth * .9, behavior: 'smooth' }); }
  });

  /* ---------------- cart ---------------- */
  const cart = {
    items: () => store.get('cart', []),
    save(list) { store.set('cart', list); updateBadges(); renderCart(); renderCheckout(); renderShipBlocks(); },
    count() { return this.items().reduce((s, i) => s + i.qty, 0); },
    total() { return this.items().reduce((s, i) => s + i.qty * i.price, 0); },
    add(item, qty = 1) { const l = this.items(); const f = l.find(i => i.id === item.id); if (f) f.qty = Math.min(99, f.qty + qty); else l.push({ ...item, qty }); this.save(l); },
    set(id, qty) { let l = this.items(); if (qty <= 0) l = l.filter(i => i.id !== id); else { const f = l.find(i => i.id === id); if (f) f.qty = Math.min(99, qty); } this.save(l); },
    clear() { this.save([]); },
  };
  async function addToCart(id, btn) {
    const { byId } = await catalog(); const p = byId.get(id); if (!p) return;
    let qty = 1; if (btn?.hasAttribute('data-with-qty')) qty = Math.max(1, Math.min(99, parseInt($('#qty')?.value) || 1));
    cart.add(snap(p), qty);
    if (btn) { btn.classList.add('is-added'); const h = btn.innerHTML; if (btn.classList.contains('add-btn')) btn.innerHTML = icon('check') + '<span>Додано</span>'; setTimeout(() => { btn.classList.remove('is-added'); btn.innerHTML = h; }, 1400); }
    toast(p, qty);
  }
  let toastT;
  function toast(p, qty) {
    const el = $('[data-toast]'); if (!el) return;
    el.innerHTML = `<img src="${p.t}" alt=""><div class="t-text"><b>Додано в кошик${qty > 1 ? ' × ' + qty : ''}</b>${esc(p.n).slice(0, 60)}</div><button class="btn btn-sm" type="button" data-open="cart-drawer" aria-controls="cart-drawer">Кошик · ${money(cart.total())}</button>`;
    el.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('is-on'), 3800);
  }
  function updateBadges() {
    const n = cart.count();
    $$('[data-cart-count]').forEach(b => { const prev = +b.textContent; b.textContent = n; b.classList.toggle('is-on', n > 0); if (n > prev) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } });
    $$('[data-cart-sum]').forEach(b => b.textContent = n ? money(cart.total()) : 'Кошик');
    $$('[data-fav-count]').forEach(b => { b.textContent = favs.size; b.classList.toggle('is-on', favs.size > 0); });
  }
  function shipHTML(total) {
    const need = (CFG.FREE_SHIPPING || 3000) - total; const pct = Math.min(100, total / (CFG.FREE_SHIPPING || 3000) * 100);
    return `<span>${need > 0 ? `До безкоштовної доставки бракує <b>${money(need)}</b>` : `<b>Безкоштовна доставка</b> для оплаченого замовлення`}</span><div class="ship-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="Прогрес до безкоштовної доставки"><span style="width:${pct}%"></span></div>`;
  }
  function renderShipBlocks() {
    $$('[data-ship]').forEach(el => el.innerHTML = shipHTML(cart.total()));
    const pdp = $('[data-ship-pdp]'); if (pdp) { const t = cart.total(); pdp.innerHTML = t ? shipHTML(t) : `<span>Безкоштовна доставка для оплачених замовлень від <b>${money(CFG.FREE_SHIPPING || 3000)}</b></span>`; }
    $$('[data-cart-min]').forEach(el => { const t = cart.total(); const need = (CFG.MIN_ORDER || 500) - t; el.hidden = !(t > 0 && need > 0); el.textContent = `Мінімальна сума замовлення — ${money(CFG.MIN_ORDER || 500)}. Додайте товарів ще на ${money(need)}.`; });
    const below = cart.total() < (CFG.MIN_ORDER || 500);
    $$('[data-checkout-btn]').forEach(b => { b.classList.toggle('is-disabled', below); b.setAttribute('aria-disabled', below); });
  }
  const citem = (i, controls = true) => `<li class="citem"><a class="citem-img" href="${u(i.url)}"><img src="${i.img}" alt="" loading="lazy"></a><div><a class="citem-name" href="${u(i.url)}">${esc(i.name)}</a>
    <div class="citem-row">${controls ? `<div class="qty qty-sm"><button type="button" data-ci="${i.id}" data-d="-1" aria-label="Менше">${icon('minus')}</button><input type="number" value="${i.qty}" min="1" max="99" data-ciq="${i.id}" aria-label="Кількість"><button type="button" data-ci="${i.id}" data-d="1" aria-label="Більше">${icon('plus')}</button></div>` : `<span class="muted small">${i.qty} × ${money(i.price)}</span>`}
    <span class="citem-price">${money(i.price * i.qty)}</span>${controls ? `<button class="citem-rm" type="button" data-rm="${i.id}" aria-label="Видалити ${esc(i.name)}">${icon('trash')}</button>` : ''}</div></div></li>`;
  function renderCart() {
    const body = $('[data-cart-body]'), foot = $('[data-cart-foot]'); if (!body) return;
    const l = cart.items();
    if (!l.length) {
      body.innerHTML = `<div class="cart-empty"><svg class="arc-mini" viewBox="0 0 200 100" aria-hidden="true">${Array.from({ length: 11 }, (_, i) => { const x = 9 + i * 18.2, dx = x - 100, h = Math.sqrt(Math.max(100 * 100 - dx * dx, 0)); const c = i < 5 ? '#353332' : i < 6 ? '#7C7C01' : i < 8 ? '#C5C92D' : i < 9 ? '#76421D' : '#353332'; return `<rect x="${x - 4}" y="${100 - h}" width="8" height="${h}" rx="4" fill="${c}"/>`; }).join('')}</svg><p class="h3">Кошик порожній</p><p class="muted">Паста, кава, оливкова олія та ще сотні смаколиків чекають у каталозі.</p><a class="btn btn-forest" href="${u('katalog/')}">Перейти до каталогу</a></div>`;
      foot.hidden = true; return;
    }
    body.innerHTML = `<ul class="cart-items" role="list">${l.map(i => citem(i)).join('')}</ul>`;
    foot.hidden = false; $('[data-cart-total]').textContent = money(cart.total());
    renderShipBlocks();
  }
  document.addEventListener('click', e => {
    const d = e.target.closest('[data-ci]'); if (d) { const id = +d.dataset.ci; const it = cart.items().find(i => i.id === id); if (it) cart.set(id, it.qty + +d.dataset.d); return; }
    const r = e.target.closest('[data-rm]'); if (r) { cart.set(+r.dataset.rm, 0); return; }
    const c = e.target.closest('[data-checkout-btn].is-disabled'); if (c) { e.preventDefault(); }
  });
  document.addEventListener('change', e => { const q = e.target.closest('[data-ciq]'); if (q) cart.set(+q.dataset.ciq, Math.max(0, parseInt(q.value) || 0)); });
  window.addEventListener('storage', e => { if (e.key === 'amici.cart') { updateBadges(); renderCart(); renderCheckout(); renderShipBlocks(); } });

  /* ---------------- favorites ---------------- */
  function toggleFav(id) {
    if (favs.has(id)) favs.delete(id); else favs.add(id);
    store.set('fav', [...favs]); syncFavButtons(); updateBadges();
    if ($('[data-fav-grid]')) renderFavPage();
  }
  function syncFavButtons(root = document) {
    $$('[data-fav]', root).forEach(b => { const on = favs.has(+b.dataset.fav); b.setAttribute('aria-pressed', on); const lbl = b.getAttribute('aria-label') || ''; if (lbl.includes(':')) b.setAttribute('aria-label', (on ? 'Прибрати з обраного' : 'Додати в обране') + lbl.slice(lbl.indexOf(':'))); });
  }
  async function renderFavPage() {
    const grid = $('[data-fav-grid]'); if (!grid) return; const { byId } = await catalog();
    const items = [...favs].map(id => byId.get(id)).filter(Boolean);
    grid.innerHTML = items.map(card).join(''); $('[data-fav-empty]').hidden = items.length > 0;
  }

  /* ---------------- phone mask & forms ---------------- */
  function formatPhone(v) {
    let d = v.replace(/\D/g, ''); if (d.startsWith('380')) d = d.slice(2); else if (d.startsWith('38')) d = d.slice(2); else if (d.startsWith('80')) d = d.slice(1); else if (d && !d.startsWith('0')) d = '0' + d;
    d = d.slice(0, 10); if (!d) return '';
    let o = '+38 (' + d.slice(0, 3); if (d.length >= 3) o += ') '; if (d.length > 3) o += d.slice(3, 6); if (d.length > 6) o += '-' + d.slice(6, 8); if (d.length > 8) o += '-' + d.slice(8, 10);
    return o;
  }
  const phoneOk = v => /^0\d{9}$/.test(v.replace(/\D/g, '').replace(/^38/, ''));
  document.addEventListener('input', e => {
    const el = e.target; if (el.matches?.('[data-phone]')) { const pos = el.value.length === el.selectionStart; el.value = formatPhone(el.value); if (pos) el.setSelectionRange(el.value.length, el.value.length); el.closest('.field')?.classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); }
    else if (el.closest?.('.field.is-invalid')) { el.closest('.field').classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); }
  });
  document.addEventListener('focusin', e => { if (e.target.matches?.('[data-phone]') && !e.target.value) e.target.value = '+38 (0'; });
  document.addEventListener('focusout', e => { if (e.target.matches?.('[data-phone]') && e.target.value.replace(/\D/g, '').length <= 3) e.target.value = ''; });
  function validate(form) {
    let ok = true, first = null;
    $$('input, textarea, select', form).forEach(el => {
      const f = el.closest('.field'); if (!f || f.hidden || f.closest('[hidden]')) return;
      let bad = false; if (el.required && !el.value.trim()) bad = true;
      if (el.matches('[data-phone]') && (el.required || el.value) && !phoneOk(el.value)) bad = true;
      if (el.type === 'email' && el.value && !/^\S+@\S+\.\S+$/.test(el.value)) bad = true;
      f.classList.toggle('is-invalid', bad); if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); if (bad) { ok = false; first = first || el; }
    });
    first?.focus(); return ok;
  }
  const LEAD_TITLES = { callback: 'Зворотний дзвінок', quick: 'Швидке замовлення', notify: 'Повідомити про наявність', gift: 'Підбір подарунка', order: 'Замовлення', review: 'Відгук про магазин' };
  function leadText(p) {
    const L = [`${LEAD_TITLES[p.type] || 'Заявка'} ${p.number} — amiciitaly.com.ua`];
    if (p.name) L.push('Імʼя: ' + p.name); if (p.phone) L.push('Телефон: ' + p.phone); if (p.email) L.push('Email: ' + p.email);
    if (p.budget) L.push('Бюджет: ' + p.budget); if (p.rating) L.push('Оцінка: ' + p.rating);
    if (p.product) L.push(`Товар: ${p.product.name} — ${money(p.product.price)}`);
    if (p.items?.length) { L.push('Товари:'); p.items.forEach(i => L.push(`• ${i.name} × ${i.qty} = ${money(i.price * i.qty)}`)); L.push('Разом: ' + money(p.total)); }
    if (p.delivery) L.push('Доставка: ' + p.delivery + (p.city ? ', ' + p.city : '') + (p.branch ? ', ' + p.branch : '') + (p.address ? ', ' + p.address : '') + (p.zip ? ', ' + p.zip : ''));
    if (p.payment) L.push('Оплата: ' + p.payment); if (p.nocall) L.push('Не телефонувати для підтвердження');
    if (p.message) L.push('Повідомлення: ' + p.message); if (p.comment) L.push('Коментар: ' + p.comment);
    return L.join('\n');
  }
  // service events for the CRM (Google Sheet receiver only): abandoned carts with a phone, searches with no results
  const track = data => { if (!CFG.LEAD_ENDPOINT || !CFG.EVENTS) return; try { fetch(CFG.LEAD_ENDPOINT, { method: 'POST', keepalive: true, headers: CFG.LEAD_HEADERS || { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(() => {}); } catch {} };
  const cartId = () => { let id = store.get('cartId', ''); if (!id) { id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); store.set('cartId', id); } return id; };
  async function sendLead(payload) {
    if (payload.items?.length) payload.cartId = cartId();
    payload.number = (payload.type === 'order' ? '№' : '#') + Date.now().toString().slice(-6);
    payload.page = location.href; payload.created = new Date().toISOString(); payload.text = leadText(payload);
    const log = store.get('leads', []); log.push(payload); store.set('leads', log.slice(-30));
    if (CFG.LEAD_ENDPOINT) {
      try { const r = await fetch(CFG.LEAD_ENDPOINT, { method: 'POST', headers: CFG.LEAD_HEADERS || { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }); if (r.ok) return { sent: true, payload }; } catch {}
    }
    return { sent: false, payload };
  }
  function doneHTML({ sent, payload }) {
    const t = encodeURIComponent(payload.text);
    const head = payload.type === 'order' ? `Замовлення ${payload.number} сформовано` : payload.type === 'review' ? 'Дякуємо за відгук!' : 'Дякуємо! Заявку прийнято';
    const msgs = `<div class="contact-pills" style="justify-content:center">
      <a class="pill whatsapp" href="https://wa.me/${CFG.WHATSAPP}?text=${t}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp</a>
      <a class="pill viber" href="viber://forward?text=${t}" data-copy>${icon('viber')} Viber</a>
      <a class="pill telegram" href="https://t.me/share/url?url=${encodeURIComponent('https://amiciitaly.com.ua')}&text=${t}" target="_blank" rel="noopener">${icon('telegram')} Telegram</a></div>`;
    return `<div class="success"><span class="success-ic">${icon('check')}</span><h2 class="h3" id="done-title">${head}</h2>
      ${sent ? `<p class="muted">${payload.type === 'review' ? 'Відгук зʼявиться після модерації.' : payload.nocall ? 'Ми надішлемо підтвердження та деталі відправлення.' : `Менеджер звʼяжеться з вами найближчим часом у робочий час (Пн–Пт 9:00–18:00).`}</p>`
        : `<p class="muted">Залишився один крок: надішліть заявку нам у месенджер — текст уже сформовано. Або зателефонуйте <a href="tel:${CFG.PHONE}" style="font-weight:700;color:var(--ink);white-space:nowrap">${CFG.PHONE_LABEL}</a>.</p>${msgs}
        <button class="link" type="button" data-copy-text style="font-size:13.5px">Скопіювати текст заявки</button>`}
    </div>`;
  }
  function showDone(res, inline) {
    const html = doneHTML(res);
    const modal = inline.closest('.modal');
    if (modal) { const w = modal.querySelector('[data-form-wrap]'); w.innerHTML = html; }
    else { const m = $('#modal-done'); $('[data-done]', m).innerHTML = html; openLayer(m); }
    const root = modal || $('#modal-done');
    $('[data-copy-text]', root)?.addEventListener('click', ev => { navigator.clipboard?.writeText(res.payload.text); ev.target.textContent = 'Скопійовано ✓'; });
    $('[data-copy]', root)?.addEventListener('click', () => navigator.clipboard?.writeText(res.payload.text));
  }
  function bindForms(root = document) {
    $$('form[data-lead]', root).forEach(form => {
      if (form.dataset.bound) return; form.dataset.bound = '1';
      form.addEventListener('submit', async e => {
        e.preventDefault(); if (!validate(form)) return;
        const btn = form.querySelector('[type=submit]'); btn?.classList.add('is-loading');
        const fd = Object.fromEntries(new FormData(form)); const type = form.dataset.lead;
        const payload = { type, name: fd.name || '', phone: fd.phone || '', message: fd.message || '', budget: fd.budget || '', rating: fd.rating || '' };
        const modal = form.closest('.modal'); const pid = form.dataset.product || modal?.dataset.product;
        if (pid) { const { byId } = await catalog(); const p = byId.get(+pid); if (p) payload.product = { id: p.i, name: p.n, price: p.p, url: 'https://amiciitaly.com.ua' + p.u }; }
        if (type === 'quick' && modal?.dataset.cart) { payload.items = cart.items(); payload.total = cart.total(); }
        const res = await sendLead(payload); btn?.classList.remove('is-loading');
        if (type === 'quick' && modal?.dataset.cart) { cart.clear(); store.set('cartId', ''); }
        form.reset(); showDone(res, form);
      });
    });
  }

  /* ---------------- header behaviour ---------------- */
  const header = $('[data-header]');
  let lastY = 0;
  const onScroll = () => { const y = scrollY; header?.classList.toggle('is-stuck', y > 40); lastY = y; };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const rot = $('[data-rotator]');
  if (rot && !matchMedia('(prefers-reduced-motion: reduce)').matches) { const li = $$('li', rot); let i = 0; setInterval(() => { li[i].classList.remove('is-on'); i = (i + 1) % li.length; li[i].classList.add('is-on'); }, 4200); }
  $$('.mnav-row > button').forEach(b => b.addEventListener('click', () => { const s = document.getElementById(b.getAttribute('aria-controls')); const on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); s.classList.toggle('is-open', on); }));
  // keyboard support for mega menu: close on Escape handled by focus leaving
  $$('.nav-item').forEach(li => li.addEventListener('mouseleave', () => li.classList.remove('is-open')));

  /* ---------------- search ---------------- */
  const norm = s => s.toLowerCase().replace(/[’'`ʼ]/g, '').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();
  const LAT = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia' };
  const tr = s => s.replace(/[а-яіїєґ]/g, c => LAT[c] ?? c);
  // phonetic key so that Cyrillic spellings of Italian brands match (лавацца → Lavazza, де чекко → De Cecco)
  const sk = s => s.replace(/sch/g, 'sk').replace(/c(?=[ei])/g, 'ch').replace(/ch(?![eiaou])/g, 'k').replace(/c(?!h)/g, 'k').replace(/ts/g, 'z').replace(/kh/g, 'h').replace(/(?<![csz])h/g, 'g').replace(/gn/g, 'n').replace(/[yj]/g, 'i').replace(/w/g, 'v').replace(/ph/g, 'f').replace(/(.)\1+/g, '$1');
  function searchList(list, q) {
    const nq = norm(q); if (!nq) return [];
    const toks = nq.split(' ').filter(Boolean);
    const res = [];
    for (const p of list) {
      if (!p._s) { const base = norm(p.n + ' ' + (p.b || '')); p._s = base + ' ' + tr(base) + ' ' + sk(tr(base)); }
      let score = 0, ok = true;
      for (const t of toks) { let it = p._s.indexOf(t); if (it < 0) it = p._s.indexOf(tr(t)); if (it < 0 && t.length > 2) it = p._s.indexOf(sk(tr(t))); if (it < 0) { ok = false; break; } score += it === 0 || p._s[it - 1] === ' ' ? 3 : 1; }
      if (ok) res.push([score + (p.s ? 5 : 0) + (p.h ? 1 : 0), p]);
    }
    return res.sort((a, b) => b[0] - a[0]).map(x => x[1]);
  }
  const hl = (s, q) => { let h = esc(s); norm(q).split(' ').filter(t => t.length > 1).forEach(t => { h = h.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); }); return h; };
  // report a query with no results once per session, only after the visitor stops typing
  const logMiss = q => { q = norm(q); if (q.length < 3) return; let seen = []; try { seen = JSON.parse(sessionStorage.getItem('amici.miss') || '[]'); } catch {} if (seen.some(x => x.startsWith(q) || q.startsWith(x))) return; seen.push(q); try { sessionStorage.setItem('amici.miss', JSON.stringify(seen.slice(-30))); } catch {} track({ type: 'search', q }); };
  let missT; const missLater = q => { clearTimeout(missT); missT = setTimeout(() => { if ($('#q')?.value.trim() === q) logMiss(q); }, 2500); };
  const sform = $('[data-search]');
  if (sform) {
    const input = $('#q', sform), pop = $('#search-pop', sform); let active = -1, timer;
    input.addEventListener('focus', () => catalog());
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    async function run() {
      const q = input.value.trim(); if (q.length < 2) { pop.hidden = true; return; }
      const { list } = await catalog(); const r = searchList(list, q); active = -1;
      pop.innerHTML = r.length ? r.slice(0, 7).map(p => `<a role="option" href="${u(p.u)}"><img src="${p.t}" alt="" width="48" height="48" loading="lazy"><span class="sp-name">${hl(p.n, q)}${p.s ? '' : ' <span class="sp-oos">· немає в наявності</span>'}</span><span class="sp-price">${money(p.p)}</span></a>`).join('') + `<a class="sp-all" href="${u('poshuk/')}?q=${encodeURIComponent(q)}">Усі результати (${r.length}) →</a>`
        : `<div class="sp-empty">Нічого не знайдено за запитом «${esc(q)}». <button class="link" type="button" data-modal="callback">Допоможемо знайти</button></div>`;
      pop.hidden = false; if (!r.length) missLater(q);
    }
    input.addEventListener('keydown', e => {
      const items = $$('a', pop); if (pop.hidden || !items.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((a, i) => a.classList.toggle('is-active', i === active)); items[active].scrollIntoView({ block: 'nearest' }); }
      if (e.key === 'Enter' && active >= 0) { e.preventDefault(); location.href = items[active].href; }
      if (e.key === 'Escape') pop.hidden = true;
    });
    document.addEventListener('click', e => { if (!sform.contains(e.target)) pop.hidden = true; });
  }
  // search page
  if ($('[data-search-grid]')) (async () => {
    const q = new URLSearchParams(location.search).get('q') || ''; $('[data-search-page-input]').value = q;
    if (!q) { $('[data-search-count]').textContent = 'Введіть запит, щоб знайти товар.'; return; }
    $('[data-search-title]').innerHTML = `Результати: <em>«${esc(q)}»</em>`; document.title = `Пошук «${q}» — Amici Italy`;
    const { list } = await catalog(); const r = searchList(list, q); let shown = 0;
    const grid = $('[data-search-grid]'); const more = () => { grid.insertAdjacentHTML('beforeend', r.slice(shown, shown + 24).map(card).join('')); shown += 24; $('[data-search-more-wrap]').hidden = shown >= r.length; };
    $('[data-search-count]').innerHTML = `Знайдено <b>${r.length}</b> ${plural(r.length, 'товар', 'товари', 'товарів')}`;
    if (!r.length) logMiss(q); $('[data-search-empty]').hidden = r.length > 0; more(); $('[data-search-more]').addEventListener('click', more);
  })();

  /* ---------------- rails ---------------- */
  $$('[data-rail]').forEach(r => {
    const t = $('.rail-track', r), bar = $('.rail-progress span', r), id = r.dataset.rail;
    const upd = () => { const max = t.scrollWidth - t.clientWidth; const vis = t.clientWidth / t.scrollWidth; if (bar) { bar.style.width = vis * 100 + '%'; bar.style.transform = `translateX(${max > 0 ? (t.scrollLeft / max) * (1 / vis - 1) * 100 : 0}%)`; } $$(`[data-rail-prev="${id}"]`).forEach(b => b.disabled = t.scrollLeft < 4); $$(`[data-rail-next="${id}"]`).forEach(b => b.disabled = t.scrollLeft > max - 4); };
    t.addEventListener('scroll', upd, { passive: true }); addEventListener('resize', upd); upd();
  });

  /* ---------------- reveal ---------------- */
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -40px 0px' });
    $$('.reveal').forEach(el => io.observe(el));
  } else $$('.reveal').forEach(el => el.classList.add('is-in'));

  /* ---------------- category page ---------------- */
  const catEl = $('[data-catalog]');
  let closeFilters = () => {};
  if (catEl) (async () => {
    const PAGE = 24; const ids = catEl.dataset.ids.split(',').map(Number);
    const grid = $('[data-grid]'), filtersEl = $('[data-filters]'), backdrop = $('.filters-backdrop');
    const params = new URLSearchParams(location.search);
    const state = { stock: $('[data-f-stock]').checked, min: '', max: '', brands: new Set(), feats: new Set(), sort: 'pop', shown: PAGE };
    if (params.has('all')) state.stock = false; if (params.get('sort')) state.sort = params.get('sort');
    params.getAll('brand').forEach(b => state.brands.add(b)); params.getAll('f').forEach(f => state.feats.add(f));
    if (params.get('min')) state.min = params.get('min'); if (params.get('max')) state.max = params.get('max');
    $('[data-f-stock]').checked = state.stock; $('[data-f-min]').value = state.min; $('[data-f-max]').value = state.max; $('[data-sort]').value = state.sort;
    const { byId } = await catalog(); const all = ids.map(i => byId.get(i)).filter(Boolean);
    const sorters = { pop: (a, b) => (b.s - a.s) || (a.r - b.r), cheap: (a, b) => (b.s - a.s) || a.p - b.p, exp: (a, b) => (b.s - a.s) || b.p - a.p, new: (a, b) => (b.s - a.s) || (b.w - a.w) || (a.r - b.r), sale: (a, b) => (b.s - a.s) || ((b.o ? 1 - b.p / b.o : 0) - (a.o ? 1 - a.p / a.o : 0)) || (a.r - b.r), az: (a, b) => a.n.localeCompare(b.n, 'uk') };
    const pass = (p, skip) => (!state.stock || p.s) && (!state.min || p.p >= +state.min) && (!state.max || p.p <= +state.max) && (skip === 'b' || !state.brands.size || state.brands.has(p.b)) && (skip === 'f' || !state.feats.size || [...state.feats].every(f => p.f?.includes(f)));
    function facets() {
      const bc = new Map(), fc = new Map();
      all.forEach(p => { if (pass(p, 'b') && p.b) bc.set(p.b, (bc.get(p.b) || 0) + 1); if (pass(p, 'f')) (p.f || []).forEach(f => fc.set(f, (fc.get(f) || 0) + 1)); });
      all.forEach(p => { if (p.b && !bc.has(p.b)) bc.set(p.b, 0); (p.f || []).forEach(f => { if (!fc.has(f)) fc.set(f, 0); }); });
      const opt = (name, val, n, on) => `<label class="fopt${n ? '' : ' is-zero'}"><span class="check"><input type="checkbox" name="${name}" value="${esc(val)}"${on ? ' checked' : ''}><span class="box">${icon('check')}</span><span>${esc(val)}</span></span><small>${n}</small></label>`;
      const brands = [...bc].sort((a, b) => (b[1] > 0) - (a[1] > 0) || a[0].localeCompare(b[0]));
      const feats = [...fc].sort((a, b) => b[1] - a[1]);
      let h = '';
      if (brands.length > 1) h += `<details class="fgroup" open><summary>Бренд ${icon('chevron-down')}</summary><div class="fgroup-body">${brands.length > 8 ? `<input class="input fsearch" type="search" placeholder="Знайти бренд" aria-label="Знайти бренд" data-bsearch>` : ''}<div data-blist>${brands.map(([b, n], i) => opt('brand', b, n, state.brands.has(b)).replace('class="fopt', `${i >= 8 && !state.brands.has(b) ? 'data-extra hidden ' : ''}class="fopt`)).join('')}</div>${brands.length > 8 ? `<button class="fmore" type="button" data-bmore>Показати всі (${brands.length})</button>` : ''}</div></details>`;
      if (feats.length) h += `<details class="fgroup" open><summary>Особливості ${icon('chevron-down')}</summary><div class="fgroup-body">${feats.map(([f, n]) => opt('feat', f, n, state.feats.has(f))).join('')}</div></details>`;
      const box = $('[data-f-facets]'); const openB = $('[data-blist] [data-extra]:not([hidden])', box); box.innerHTML = h;
      if (openB) { $$('[data-extra]', box).forEach(x => x.hidden = false); $('[data-bmore]', box)?.remove(); }
    }
    function results() { return all.filter(p => pass(p)).sort(sorters[state.sort] || sorters.pop); }
    function syncURL() {
      const p = new URLSearchParams(); if (!state.stock) p.set('all', '1'); if (state.sort !== 'pop') p.set('sort', state.sort);
      state.brands.forEach(b => p.append('brand', b)); state.feats.forEach(f => p.append('f', f)); if (state.min) p.set('min', state.min); if (state.max) p.set('max', state.max);
      history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
    }
    function render(reset = true) {
      if (reset) state.shown = PAGE;
      const r = results(); grid.innerHTML = r.slice(0, state.shown).map(card).join('');
      $('[data-count]').innerHTML = `Показано <b>${Math.min(state.shown, r.length)}</b> з <b>${r.length}</b>`;
      $$('[data-f-count]').forEach(x => x.textContent = `(${r.length})`);
      $('[data-empty]').hidden = r.length > 0; grid.hidden = !r.length;
      const mw = $('[data-more-wrap]'); mw.hidden = state.shown >= r.length; $('[data-more-bar]').style.width = Math.min(100, state.shown / Math.max(1, r.length) * 100) + '%';
      const note = $('[data-oos-note]'); if (note) note.hidden = !state.stock;
      const act = []; if (!state.stock) act.push(['stock', '', 'Усі, включно з відсутніми']);
      state.brands.forEach(b => act.push(['brand', b, b])); state.feats.forEach(f => act.push(['feat', f, f]));
      if (state.min || state.max) act.push(['price', '', `Ціна: ${state.min || 0}–${state.max || '∞'} ₴`]);
      $('[data-active]').innerHTML = act.length ? act.map(([k, v, l]) => `<button class="af" type="button" data-af="${k}" data-v="${esc(v)}">${esc(l)} ${icon('close')}</button>`).join('') + (act.length > 1 ? '<button class="af-clear" type="button" data-f-reset>Скинути все</button>' : '') : '';
      facets(); syncURL();
    }
    filtersEl.addEventListener('change', e => {
      const t = e.target;
      if (t.matches('[data-f-stock]')) state.stock = t.checked;
      if (t.name === 'brand') t.checked ? state.brands.add(t.value) : state.brands.delete(t.value);
      if (t.name === 'feat') t.checked ? state.feats.add(t.value) : state.feats.delete(t.value);
      if (t.matches('[data-f-min],[data-f-max]')) { state.min = $('[data-f-min]').value; state.max = $('[data-f-max]').value; }
      render();
    });
    filtersEl.addEventListener('input', e => { if (e.target.matches('[data-bsearch]')) { const q = norm(e.target.value); $$('[data-blist] .fopt', filtersEl).forEach(o => { o.hidden = q ? !norm(o.textContent).includes(q) : o.hasAttribute('data-extra'); }); } });
    filtersEl.addEventListener('click', e => { if (e.target.closest('[data-bmore]')) { $$('[data-extra]', filtersEl).forEach(x => x.hidden = false); e.target.closest('[data-bmore]').remove(); } });
    $('[data-sort]').addEventListener('change', e => { state.sort = e.target.value; render(); });
    $('[data-more]').addEventListener('click', () => { const before = state.shown; state.shown += PAGE; const r = results(); grid.insertAdjacentHTML('beforeend', r.slice(before, state.shown).map(card).join('')); $('[data-count]').innerHTML = `Показано <b>${Math.min(state.shown, r.length)}</b> з <b>${r.length}</b>`; $('[data-more-wrap]').hidden = state.shown >= r.length; $('[data-more-bar]').style.width = Math.min(100, state.shown / r.length * 100) + '%'; });
    document.addEventListener('click', e => {
      const af = e.target.closest('[data-af]'); if (af) { const k = af.dataset.af, v = af.dataset.v; if (k === 'stock') state.stock = true; if (k === 'brand') state.brands.delete(v); if (k === 'feat') state.feats.delete(v); if (k === 'price') { state.min = state.max = ''; $('[data-f-min]').value = $('[data-f-max]').value = ''; } $('[data-f-stock]').checked = state.stock; render(); return; }
      if (e.target.closest('[data-f-reset]')) { state.stock = true; state.brands.clear(); state.feats.clear(); state.min = state.max = ''; $('[data-f-stock]').checked = true; $('[data-f-min]').value = $('[data-f-max]').value = ''; render(); return; }
      if (e.target.closest('[data-show-oos]')) { state.stock = false; $('[data-f-stock]').checked = false; render(); catEl.scrollIntoView({ behavior: 'smooth' }); return; }
      if (e.target.closest('[data-filters-open]')) { filtersEl.classList.add('is-open'); backdrop.classList.add('is-on'); lockScroll(true); return; }
      if (e.target.closest('[data-filters-close]')) closeFilters();
    });
    closeFilters = () => { if (!filtersEl.classList.contains('is-open')) return; filtersEl.classList.remove('is-open'); backdrop.classList.remove('is-on'); lockScroll(false); };
    if (location.search) render(); else facets();
    syncFavButtons(grid);
  })();
  const seo = $('[data-seo]'); if (seo) { const b = $('[data-seo-toggle]', seo); if (seo.scrollHeight < 320) { seo.classList.remove('is-collapsed'); b.remove(); } else b.addEventListener('click', () => { const c = seo.classList.toggle('is-collapsed'); b.innerHTML = (c ? 'Читати повністю ' : 'Згорнути ') + icon('chevron-down'); }); }

  /* ---------------- product page ---------------- */
  const gal = $('[data-gallery]');
  let lbImgs = [], lbI = 0;
  const lb = $('#lightbox');
  function openLightbox(i) { lbI = i; $('img', lb).src = lbImgs[i]; lb.classList.add('is-open'); lb.setAttribute('aria-hidden', 'false'); lockScroll(true); $('[data-lb-prev]', lb).hidden = $('[data-lb-next]', lb).hidden = lbImgs.length < 2; $('[data-lb-close]', lb).focus(); }
  function closeLightbox() { lb.classList.remove('is-open'); lb.setAttribute('aria-hidden', 'true'); if (!openStack.length) lockScroll(false); }
  if (gal) {
    const main = $('[data-main-img]', gal); lbImgs = JSON.parse(main.dataset.images || '[]');
    $$('[data-thumb]', gal).forEach(b => b.addEventListener('click', () => { const i = +b.dataset.thumb; main.style.opacity = .3; setTimeout(() => { main.src = lbImgs[i]; main.style.opacity = 1; }, 120); $$('[data-thumb]', gal).forEach(x => x.setAttribute('aria-current', x === b)); lbI = i; }));
    $('[data-zoom]', gal).addEventListener('click', () => openLightbox(lbI));
    $('[data-lb-close]', lb).addEventListener('click', closeLightbox);
    $('[data-lb-prev]', lb).addEventListener('click', () => openLightbox((lbI - 1 + lbImgs.length) % lbImgs.length));
    $('[data-lb-next]', lb).addEventListener('click', () => openLightbox((lbI + 1) % lbImgs.length));
    lb.addEventListener('click', e => { if (e.target === lb) closeLightbox(); });
  }
  const qty = $('[data-qty]');
  if (qty) { const inp = $('input', qty); $('[data-qty-dec]', qty).addEventListener('click', () => inp.value = Math.max(1, (+inp.value || 1) - 1)); $('[data-qty-inc]', qty).addEventListener('click', () => inp.value = Math.min(99, (+inp.value || 1) + 1)); }
  const sticky = $('[data-sticky-buy]');
  if (sticky && 'IntersectionObserver' in window) {
    document.body.classList.add('has-sticky-buy');
    const bb = $('.buybox'); new IntersectionObserver(([e]) => sticky.classList.toggle('is-on', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(bb);
  }

  /* ---------------- checkout ---------------- */
  const co = $('[data-checkout]');
  function renderCheckout() {
    if (!co) return; const l = cart.items();
    co.hidden = !l.length; $('[data-checkout-empty]').hidden = !!l.length; if (!l.length) return;
    $('[data-co-items]').innerHTML = l.map(i => citem(i, false)).join('');
    $('[data-co-qty]').textContent = cart.count(); $('[data-co-sub]').textContent = money(cart.total());
    const d = $('input[name=delivery]:checked', co)?.value; const pay = $('input[name=payment]:checked', co)?.value;
    const free = cart.total() >= (CFG.FREE_SHIPPING || 3000) && pay !== 'cod' && pay !== 'cash';
    $('[data-co-ship]').textContent = d === 'pickup' ? 'безкоштовно' : free ? 'безкоштовно' : 'за тарифами перевізника';
    $('[data-co-total]').textContent = money(cart.total()) + (d === 'pickup' || free ? '' : ' + доставка');
    renderShipBlocks();
  }
  if (co) {
    const syncDelivery = () => {
      const r = $('input[name=delivery]:checked', co); const f = (r?.dataset.fields || '').split(',').filter(Boolean);
      $$('[data-dfield]', co).forEach(el => { const on = f.includes(el.dataset.dfield); el.hidden = !on; const i = $('input', el); if (i) i.required = on && el.dataset.dfield !== 'zip'; });
      $('[data-dfields]', co).hidden = !f.length;
      $$('[data-only]', co).forEach(card => { const only = card.dataset.only; const ok = !only || only.split(',').includes(r.value); card.hidden = !ok; if (!ok && $('input', card).checked) { $('input', card).checked = false; $('input[name=payment]', co).checked = true; } });
      if (/^up-/.test(r.value)) { $$('input[name=payment]', co).forEach(i => { if (i.value === 'cod') i.closest('.radio-card').hidden = true; }); }
      renderCheckout();
    };
    co.addEventListener('change', e => { if (e.target.name === 'delivery' || e.target.name === 'payment') syncDelivery(); });
    let cartSig = '';
    co.addEventListener('focusout', () => { const ph = co.elements.phone.value; if (!phoneOk(ph) || !cart.items().length) return; const sig = ph + '|' + co.elements.name.value.trim() + '|' + cart.total() + '|' + cart.count(); if (sig === cartSig) return; cartSig = sig;
      track({ type: 'cart', cartId: cartId(), phone: ph, name: co.elements.name.value.trim(), items: cart.items().map(i => ({ id: i.id, name: i.name, price: i.price, qty: i.qty })), total: cart.total(), page: location.href }); });
    syncDelivery();
    co.addEventListener('submit', async e => {
      e.preventDefault();
      if (cart.total() < (CFG.MIN_ORDER || 500)) { $('[data-cart-min]', co)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      if (!validate(co)) return;
      const btn = $('[data-co-submit]'); btn.classList.add('is-loading');
      const fd = Object.fromEntries(new FormData(co));
      const dl = $('input[name=delivery]:checked', co).closest('.radio-card'); const pl = $('input[name=payment]:checked', co).closest('.radio-card');
      const payload = { type: 'order', name: fd.name, phone: fd.phone, email: fd.email, delivery: $('.rc-title', dl).textContent, city: fd.city, branch: fd.branch, address: fd.address, zip: fd.zip, payment: $('.rc-title', pl).textContent, comment: fd.comment, nocall: !!fd.nocall, items: cart.items(), total: cart.total() };
      const res = await sendLead(payload); btn.classList.remove('is-loading');
      store.set('lastOrder', payload); store.set('cartId', ''); cart.clear(); showDone(res, co);
    });
  }

  /* ---------------- init ---------------- */
  bindForms(); updateBadges(); renderCart(); renderShipBlocks(); renderCheckout(); syncFavButtons(); renderFavPage();
})();
