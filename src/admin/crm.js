/* Amici Italy — CRM частина адмінпанелі: «Сьогодні», заявки, ціни від євро, аналітика, налаштування й доступи.
   Дані заявок і конфіденційні цифри живуть лише в Google Таблиці власника (scripts/crm-apps-script.gs);
   сервер сам віддає кожному лише те, що дозволяє його роль. Тут нічого не зберігається, крім адреси та персонального ключа. */
(() => {
  'use strict';
  const A = window.AdminCore; if (!A) return;
  const { $, $$, esc, money, toast, busy, SITE_BASE } = A;
  const LS = 'amici.crm';
  if (!localStorage.getItem(LS) && localStorage.getItem('amici.analytics')) { localStorage.setItem(LS, localStorage.getItem('amici.analytics')); localStorage.removeItem('amici.analytics'); }
  const C = { cfg: JSON.parse(localStorage.getItem(LS) || 'null'), me: null, d: null, loading: false, err: '', days: 30, at: null,
    lf: { st: 'open', type: '', q: '' }, pf: { q: '', f: '', page: 1, sel: new Set() }, costEdits: new Map(), users: null, invite: null, siteCfg: null };
  const isOwner = () => C.me?.role === 'owner';

  /* ---------- labels ---------- */
  const TYPE = { order: 'Замовлення', quick: 'Купити в 1 клік', callback: 'Зворотний дзвінок', gift: 'Підбір подарунка', notify: 'Повідомити про наявність', review: 'Відгук', cart: 'Покинутий кошик' };
  const ST = { new: 'Нова', work: 'В роботі', confirmed: 'Підтверджена', shipped: 'Відправлена', done: 'Виконана', cancelled: 'Скасована', waiting: 'Очікує', notified: 'Повідомлено', contacted: 'Звʼязалися', recovered: 'Відновлено', lost: 'Втрачено' };
  const FLOW = { order: ['new', 'confirmed', 'shipped', 'done', 'cancelled'], quick: ['new', 'confirmed', 'shipped', 'done', 'cancelled'], callback: ['new', 'work', 'done', 'cancelled'], gift: ['new', 'work', 'done', 'cancelled'], review: ['new', 'done'], notify: ['waiting', 'notified', 'cancelled'], cart: ['new', 'contacted', 'recovered', 'lost'] };
  const OPEN = new Set(['new', 'work', 'confirmed', 'shipped', 'waiting', 'contacted']);
  const TPL = {
    notify: 'Добрий день, {імʼя}! «{товар}» знову в наявності в Amici Italy: {посилання}',
    remind: 'Добрий день, {імʼя}! Це Amici Italy. Можливо, вже час поповнити запас: {категорія}. Підібрати те саме чи щось нове? {посилання}',
    cart: 'Добрий день, {імʼя}! Це Amici Italy. Ви не завершили замовлення на {сума}. Допомогти оформити? {посилання}',
  };
  const DEFAULT_REMIND = [['Кава', 30], ['Чай', 45], ['Засоби для прання', 45], ['Засоби для миття посуду', 45]];

  /* ---------- helpers ---------- */
  const uah = n => money(Math.round(n)) + ' ₴';
  const pct = n => (isFinite(n) ? Math.round(n * 100) : 0) + '%';
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
  const digits = s => String(s || '').replace(/\D/g, '').slice(-9);
  const intl = s => { const d = digits(s); return d.length === 9 ? '380' + d : ''; };
  const ago = d => { if (!d) return '—'; const m = Math.round((Date.now() - d) / 6e4); if (m < 1) return 'щойно'; if (m < 60) return m + ' хв тому'; const h = Math.round(m / 60); if (h < 24) return h + ' год тому'; const dd = Math.round(h / 24); return dd < 8 ? dd + ' ' + plural(dd, 'день', 'дні', 'днів') + ' тому' : d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }); };
  const fdt = d => d ? d.toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fmtDate = d => d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
  const purl = p => SITE_BASE + String(p?.path || '').replace(/^\//, '');
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const dur = ms => ms == null ? '—' : ms < 36e5 ? Math.max(1, Math.round(ms / 6e4)) + ' хв' : ms < 864e5 ? (ms / 36e5).toFixed(1).replace('.0', '') + ' год' : Math.round(ms / 864e5) + ' дн';
  const prod = id => id != null ? A.cur(+id) : null;
  const panel = n => $(`[data-panel="${n}"]`);
  const shown = n => !panel(n).hidden;

  function fill(kind, v) {
    let t = C.d?.settings?.templates?.[kind] || TPL[kind];
    if (!v.name) t = t.replace(/,\s*\{імʼя\}/g, '').replace(/\s*\{імʼя\}/g, '');
    return t.replace(/\{імʼя\}/g, v.name || '').replace(/\{товар\}/g, v.product || '').replace(/\{посилання\}/g, v.link || SITE_BASE).replace(/\{категорія\}/g, v.cat || '').replace(/\{сума\}/g, v.sum || '');
  }
  function contacts(phone, text = '') {
    const n = intl(phone); if (!n) return '';
    const e = encodeURIComponent(text);
    return `<span class="cbtns"><a class="cbtn" href="tel:+${n}" title="Подзвонити">☎</a><a class="cbtn wa" href="https://wa.me/${n}${text ? '?text=' + e : ''}" target="_blank" rel="noopener">WhatsApp</a><a class="cbtn vb" href="viber://chat?number=%2B${n}"${text ? ` data-copy="${esc(text)}"` : ''}>Viber</a><a class="cbtn tgm" href="https://t.me/+${n}" target="_blank" rel="noopener"${text ? ` data-copy="${esc(text)}"` : ''}>Telegram</a><a class="cbtn" href="sms:+${n}${text ? '?body=' + e : ''}">SMS</a></span>`;
  }

  /* ---------- connection ---------- */
  async function api(action, body = {}) {
    const r = await fetch(C.cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, action, key: C.cfg.key }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.error) throw new Error(j.error === 'forbidden' ? 'ключ недійсний або доступ відкликано' : j.error === 'owner only' ? 'доступно лише власнику' : j.error);
    return j;
  }
  function normLead(l) {
    const d = new Date(l.created || NaN);
    let items = Array.isArray(l.items) ? l.items.filter(i => i && i.name).map(i => ({ id: i.id != null ? +i.id : null, name: String(i.name), price: +i.price || 0, qty: Math.max(1, +i.qty || 1) })) : [];
    if (!items.length && l.type === 'quick' && l.product) items = [{ id: +l.product.id || null, name: l.product.name, price: +l.product.price || 0, qty: 1 }];
    const isOrder = (l.type === 'order' || l.type === 'quick') && items.length > 0;
    const total = isOrder ? (+l.total || items.reduce((s, i) => s + i.price * i.qty, 0)) : (l.type === 'cart' ? +l.total || 0 : 0);
    return { ...l, kind: l.kind || 'lead', date: isNaN(d) ? null : d, items, isOrder, total, upd: l.updated ? new Date(l.updated) : null, first: l.firstAt ? new Date(l.firstAt) : null };
  }
  async function loadData(quiet) {
    if (!C.cfg) return;
    C.loading = true; C.err = ''; if (!quiet) renderVisible();
    try {
      const d = await api('data'); C.me = d.me;
      C.d = { ...d, leads: (d.leads || []).map(normLead), carts: (d.carts || []).map(c => normLead({ ...c, kind: 'cart' })), costs: d.costs || {}, settings: d.settings || {} };
      C.at = new Date(); document.body.dataset.role = C.me.role;
    } catch (e) { C.err = e.message; if (!C.d) document.body.dataset.role = 'none'; if (/ключ/.test(e.message)) { C.d = null; C.me = null; document.body.dataset.role = 'none'; } }
    C.loading = false; updateSide(); renderVisible();
  }
  function setCfg(cfg) { C.cfg = cfg; if (cfg) localStorage.setItem(LS, JSON.stringify(cfg)); else localStorage.removeItem(LS); }
  function updateSide() {
    const mi = $('[data-me-info]'); mi.hidden = !C.me; if (C.me) mi.innerHTML = `<b>${esc(C.me.name)}</b> · ${C.me.role === 'owner' ? 'власник' : 'працівник'}`;
    const nNew = C.d ? [...C.d.leads, ...C.d.carts].filter(l => l.status === 'new').length : 0;
    const nb = $('[data-count-new]'); nb.hidden = !nNew; nb.textContent = nNew;
    const t = C.d ? tasks().reduce((s, x) => s + (x.urgent ? x.count : 0), 0) : 0; const tb = $('[data-count-today]'); tb.hidden = !t; tb.textContent = t;
  }
  function renderVisible() { ['today', 'crm', 'prices', 'analytics', 'settings'].forEach(n => { if (shown(n)) R[n](); }); }

  /* ---------- derived data ---------- */
  const allItems = () => C.d ? [...C.d.leads, ...C.d.carts].sort((a, b) => (b.date || 0) - (a.date || 0)) : [];
  const validOrders = () => C.d ? C.d.leads.filter(l => l.isOrder && l.status !== 'cancelled') : [];
  function costUAH(id) {
    const c = C.d?.costs?.[id]; if (!c || !c.cost) return null;
    const rate = +C.d.settings.eurRate || C.d.nbu?.rate || 0; return c.cur === 'UAH' ? c.cost : rate ? c.cost * rate : null;
  }
  function remindRules() {
    const r = C.d?.settings?.remind;
    if (Array.isArray(r)) return r;
    return DEFAULT_REMIND.map(([n, days]) => { const c = A.cats().find(x => x.name === n); return c ? { path: c.path, name: c.name, days } : null; }).filter(Boolean);
  }
  function dueReminders() {
    const rules = remindRules(); if (!rules.length) return [];
    const now = Date.now(); const out = new Map();
    const orders = validOrders().filter(o => o.date && digits(o.phone));
    const done = C.d.reminders || [];
    for (const rule of rules) {
      for (const o of orders) {
        if (!o.items.some(i => { const p = prod(i.id); return p && A.catsOf(p).has(rule.path); })) continue;
        const due = +o.date + rule.days * 864e5; if (due > now + 864e5 || due < now - 14 * 864e5) continue;
        const ph = digits(o.phone);
        const later = orders.some(x => digits(x.phone) === ph && x.date > o.date && x.items.some(i => { const p = prod(i.id); return p && A.catsOf(p).has(rule.path); }));
        const reminded = done.some(r => digits(r.phone) === ph && r.cat === rule.path && new Date(r.date) > o.date);
        if (later || reminded) continue;
        const k = ph + rule.path; if (!out.has(k) || out.get(k).order.date < o.date) out.set(k, { phone: o.phone, name: o.name, rule, order: o, due: new Date(due) });
      }
    }
    return [...out.values()].sort((a, b) => a.due - b.due);
  }
  function topSellers(days = 60) {
    const since = Date.now() - days * 864e5; const m = new Map();
    validOrders().filter(o => o.date && +o.date >= since).forEach(o => o.items.forEach(i => { if (i.id == null) return; m.set(i.id, (m.get(i.id) || 0) + i.qty); }));
    return [...m].sort((a, b) => b[1] - a[1]);
  }

  /* ---------- «Сьогодні»: tasks ---------- */
  function tasks() {
    const T = []; const list = A.merged();
    if (C.d) {
      const nw = allItems().filter(l => l.status === 'new' && l.kind === 'lead').sort((a, b) => (a.date || 0) - (b.date || 0));
      if (nw.length) T.push({ id: 'new', urgent: true, count: nw.length, title: 'Нові заявки', sub: nw.some(l => l.date && Date.now() - l.date > 36e5) ? 'Є заявки, що чекають понад годину' : 'Зв’яжіться з клієнтами, поки вони «гарячі»', list: nw });
      const back = new Map();
      C.d.leads.filter(l => l.type === 'notify' && l.status === 'waiting' && l.product).forEach(l => { const p = prod(l.product.id); if (!p || !p.stock) return; const g = back.get(p.id) || { p, leads: [] }; g.leads.push(l); back.set(p.id, g); });
      if (back.size) T.push({ id: 'back', urgent: true, count: [...back.values()].reduce((s, g) => s + g.leads.length, 0), title: 'Товар з’явився — повідомте клієнтів', sub: 'Ці клієнти просили повідомити про наявність. Товар уже в наявності.', groups: [...back.values()] });
      const carts = C.d.carts.filter(c => c.status === 'new' && c.date && Date.now() - c.date < 14 * 864e5 && Date.now() - c.date > 30 * 6e4);
      if (carts.length) T.push({ id: 'carts', urgent: true, count: carts.length, title: 'Покинуті кошики', sub: 'Клієнт ввів телефон, але не завершив замовлення.', list: carts });
      const rem = dueReminders();
      if (rem.length) T.push({ id: 'remind', urgent: true, count: rem.length, title: 'Час нагадати про повторну покупку', sub: 'За правилами з Налаштувань: клієнт, імовірно, вже використав товар.', list: rem });
      if (isOwner() && Object.keys(C.d.costs).length && C.d.nbu?.rate) {
        const last = +C.d.settings.lastRecalcRate; const now = C.d.nbu.rate;
        if (last && Math.abs(now - last) / last >= 0.02) T.push({ id: 'eur', urgent: true, count: 1, title: `Курс євро змінився на ${((now - last) / last * 100).toFixed(1)}%`, sub: `Останній перерахунок цін — за курсом ${last.toFixed(2)} ₴, НБУ зараз ${now.toFixed(2)} ₴.` });
      }
      const ts = topSellers(); const oos = ts.map(([id, q]) => ({ p: prod(id), q })).filter(x => x.p && !x.p.stock).slice(0, 8);
      const hitsOos = list.filter(p => p.hit && !p.stock && !oos.some(x => x.p.id === p.id)).slice(0, 8 - Math.min(8, oos.length)).map(p => ({ p, q: 0 }));
      if (oos.length || hitsOos.length) T.push({ id: 'oos', count: oos.length + hitsOos.length, title: 'Популярне, якого немає в наявності', sub: 'Товари, які замовляли останні 60 днів, і хіти, що зараз недоступні.', list: [...oos, ...hitsOos] });
      const sm = (C.d.searches || []).filter(s => s.n7 > 0).slice(0, 6);
      if (sm.length) T.push({ id: 'search', count: sm.length, title: 'Шукали й не знайшли', sub: 'Запити з пошуку сайту без жодного результату за 7 днів — що варто завезти або як назвати товар.', list: sm });
    } else {
      const hitsOos = list.filter(p => p.hit && !p.stock).slice(0, 8).map(p => ({ p, q: 0 }));
      if (hitsOos.length) T.push({ id: 'oos', count: hitsOos.length, title: 'Хіти, яких немає в наявності', sub: 'Позначені «Хіт», але зараз недоступні для замовлення.', list: hitsOos });
    }
    const noImg = list.filter(p => !(p.img || []).length).length;
    if (noImg) T.push({ id: 'noimg', count: noImg, title: 'Товари без фото', sub: 'Картки без фото продають гірше.' });
    return T;
  }
  function leadLine(l) {
    const p = l.product ? prod(l.product.id) : null;
    const what = l.items.length ? `${l.items.length} ${plural(l.items.length, 'товар', 'товари', 'товарів')} · ${uah(l.total)}` : p ? esc(p.name) : l.product ? esc(l.product.name) : l.budget ? 'бюджет ' + esc(l.budget) : l.rating ? 'оцінка ' + esc(l.rating) : '';
    const late = l.status === 'new' && l.date && Date.now() - l.date > 36e5;
    return `<li class="tl-row" data-open-lead="${esc(l.id)}" data-kind="${l.kind}"><span class="tl-type">${TYPE[l.type] || esc(l.type)}</span><span class="tl-who">${esc(l.name || 'Без імені')}<small>${esc(l.phone || '')}</small></span><span class="tl-what">${what}</span><span class="tl-age${late ? ' late' : ''}">${late ? '⚠ ' : ''}${ago(l.date)}</span></li>`;
  }
  function renderToday() {
    const el = panel('today'); const T = tasks();
    const hello = C.me && C.me.id !== 'owner' ? `Добрий день, ${esc(C.me.name)}!` : 'Добрий день!';
    let h = `<div class="td-head"><div><h2>${hello}</h2><p class="muted">${new Date().toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' })}${C.at ? ` · дані оновлено о ${C.at.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}` : ''}</p></div>${C.cfg ? `<button class="btn sm" data-crm-refresh>${C.loading ? 'Оновлення…' : 'Оновити'}</button>` : ''}</div>`;
    if (!C.cfg) h += connectPrompt('Тут щодня зʼявлятиметься список справ: нові заявки, клієнти, яким треба повідомити про наявність, покинуті кошики, нагадування про повторні покупки.');
    else if (C.err && !C.d) h += `<div class="note err-note">Не вдалося отримати дані: ${esc(C.err)}. <button class="link" data-crm-refresh>Спробувати ще</button></div>`;
    if (!T.length && C.d) h += `<div class="td-done"><b>Усе зроблено ✓</b><span class="muted">Нових справ немає. Гарного дня!</span></div>`;
    h += `<div class="tasks">${T.map(t => `<article class="task${t.urgent ? ' urgent' : ''}" data-task="${t.id}"><header><div><h3>${t.title}</h3><p class="muted small">${t.sub}</p></div><span class="t-count">${t.count}</span></header>${taskBody(t)}</article>`).join('')}</div>`;
    el.innerHTML = h;
  }
  function taskBody(t) {
    if (t.id === 'new') return `<ul class="tl">${t.list.slice(0, 6).map(leadLine).join('')}</ul><footer><button class="btn sm" data-goto-leads="new">Усі нові (${t.count}) →</button></footer>`;
    if (t.id === 'back') return t.groups.map(g => {
      const text = l => fill('notify', { name: l.name, product: g.p.name, link: purl(g.p) });
      return `<div class="tg"><div class="tg-head">${A.thumbOf(g.p) ? `<img src="${A.thumbOf(g.p)}" alt="">` : ''}<div><b>${esc(g.p.name)}</b><span class="muted small">${g.leads.length} ${plural(g.leads.length, 'клієнт чекає', 'клієнти чекають', 'клієнтів чекають')}</span></div></div>
        <ul class="tl">${g.leads.map(l => `<li class="tl-row static"><span class="tl-who">${esc(l.name || 'Клієнт')}<small>${esc(l.phone || '')}</small></span>${contacts(l.phone, text(l))}</li>`).join('')}</ul>
        <footer>${C.d.settings.smsSet ? `<button class="btn sm" data-sms-group='${esc(JSON.stringify({ ids: g.leads.map(l => l.id), pid: g.p.id }))}'>SMS усім (${g.leads.length})</button>` : ''}<button class="btn sm primary" data-mark='${esc(JSON.stringify({ ids: g.leads.map(l => l.id), status: 'notified' }))}'>Позначити: повідомлено</button></footer></div>`;
    }).join('');
    if (t.id === 'carts') return `<ul class="tl">${t.list.slice(0, 8).map(c => `<li class="tl-row static wrap"><span class="tl-who">${esc(c.name || 'Без імені')}<small>${esc(c.phone || '')} · ${ago(c.date)}</small></span><span class="tl-what">${c.items.length} ${plural(c.items.length, 'товар', 'товари', 'товарів')} · ${uah(c.total)}</span>${contacts(c.phone, fill('cart', { name: c.name, sum: uah(c.total), link: SITE_BASE + 'checkout/' }))}<span class="tl-act"><button class="btn sm" data-mark='${esc(JSON.stringify({ ids: [c.id], status: 'contacted', kind: 'cart' }))}'>Звʼязалися</button><button class="btn sm ghost" data-mark='${esc(JSON.stringify({ ids: [c.id], status: 'lost', kind: 'cart' }))}'>Втрачено</button></span></li>`).join('')}</ul>`;
    if (t.id === 'remind') return `<ul class="tl">${t.list.slice(0, 8).map(r => `<li class="tl-row static wrap"><span class="tl-who">${esc(r.name || 'Клієнт')}<small>${esc(r.phone)} · ${esc(r.rule.name)}: замовлення ${fmtDate(r.order.date)}</small></span>${contacts(r.phone, fill('remind', { name: r.name, cat: r.rule.name.toLowerCase(), link: SITE_BASE + String(r.rule.path).replace(/^\//, '') }))}<span class="tl-act"><button class="btn sm" data-reminded='${esc(JSON.stringify({ phone: r.phone, cat: r.rule.path }))}'>Готово</button></span></li>`).join('')}</ul>`;
    if (t.id === 'eur') return `<footer><button class="btn sm primary" data-goto-tab="prices">Перерахувати ціни →</button></footer>`;
    if (t.id === 'oos') return `<ul class="tl">${t.list.map(x => `<li class="tl-row static"><span class="tl-who"><a href="#" data-edit="${x.p.id}">${esc(x.p.name)}</a><small>${x.q ? `замовили ${x.q} шт. за 60 днів` : 'позначено «Хіт»'}</small></span><span class="tl-act"><button class="btn sm" data-instock="${x.p.id}">Є в наявності</button></span></li>`).join('')}</ul>`;
    if (t.id === 'search') return `<ul class="tl">${t.list.map(s => `<li class="tl-row static"><span class="tl-who">«${esc(s.q)}»<small>${s.n7} за 7 днів · ${s.n} за 90 днів</small></span><span class="tl-act"><button class="btn sm" data-find="${esc(s.q)}">Знайти в каталозі</button><button class="btn sm ghost" data-hide-search="${esc(s.q)}">Сховати</button></span></li>`).join('')}</ul>`;
    if (t.id === 'noimg') return `<footer><button class="btn sm" data-goto-products='{"flag":"noimg"}'>Показати товари без фото →</button></footer>`;
    return '';
  }
  function connectPrompt(text) {
    return `<div class="connect-card"><div><h3>Підключіть CRM</h3><p class="muted">${text} Дані зберігаються у вашій Google Таблиці; кожен працівник отримує власний ключ доступу.</p></div><button class="btn primary" data-goto-tab="settings">Підключити</button></div>`;
  }

  /* ---------- «Заявки» ---------- */
  function renderCrm() {
    const el = panel('crm');
    if (!C.cfg) { el.innerHTML = connectPrompt('Усі заявки з сайту в одному списку зі статусами: нова → підтверджена → відправлена → виконана; хто обробив і коли; нотатки; покинуті кошики.'); return; }
    if (!C.d) { el.innerHTML = C.loading ? '<p class="muted">Завантаження заявок…</p>' : `<div class="note err-note">Не вдалося отримати заявки${C.err ? ': ' + esc(C.err) : ''}. <button class="link" data-crm-refresh>Спробувати ще</button></div>`; return; }
    const all = allItems(); const f = C.lf; const q = f.q.trim().toLowerCase();
    const cnt = { open: all.filter(l => OPEN.has(l.status)).length, new: all.filter(l => l.status === 'new').length };
    const list = all.filter(l => (f.st === 'open' ? OPEN.has(l.status) : f.st === 'new' ? l.status === 'new' : f.st === 'closed' ? !OPEN.has(l.status) : true) && (!f.type || l.type === f.type) && (!q || `${l.name} ${l.phone} ${l.number} ${l.items.map(i => i.name).join(' ')} ${l.product?.name || ''}`.toLowerCase().includes(q)));
    // operational metrics (last 30 days)
    const since = Date.now() - 30 * 864e5; const recent = C.d.leads.filter(l => l.date && +l.date >= since);
    const react = median(recent.filter(l => l.first).map(l => l.first - l.date).filter(x => x >= 0));
    const closedOrders = recent.filter(l => l.isOrder && (l.status === 'done' || l.status === 'cancelled'));
    const conv = closedOrders.length ? closedOrders.filter(l => l.status === 'done').length / closedOrders.length : null;
    const cart30 = C.d.carts.filter(c => c.date && +c.date >= since); const rec = cart30.filter(c => c.status === 'recovered').length;
    el.innerHTML = `<div class="kpis sm">
        <div class="kpi"><span>Нові</span><b>${cnt.new}</b></div>
        <div class="kpi"><span>Відкриті</span><b>${cnt.open}</b></div>
        <div class="kpi"><span>Перша реакція</span><b>${dur(react)}</b><span class="dl">медіана за 30 днів</span></div>
        <div class="kpi"><span>Виконано замовлень</span><b>${conv == null ? '—' : pct(conv)}</b><span class="dl">із закритих за 30 днів</span></div>
        <div class="kpi"><span>Кошики відновлено</span><b>${rec} з ${cart30.length}</b><span class="dl">за 30 днів</span></div>
      </div>
      <div class="toolbar">
        <div class="seg">${[['open', `Відкриті (${cnt.open})`], ['new', `Нові (${cnt.new})`], ['closed', 'Закриті'], ['all', 'Усі']].map(([k, t]) => `<button data-lst="${k}" class="${f.st === k ? 'is-on' : ''}">${t}</button>`).join('')}</div>
        <select class="inp" data-ltype><option value="">Усі типи</option>${Object.entries(TYPE).map(([k, t]) => `<option value="${k}"${f.type === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <input class="inp search" type="search" placeholder="Імʼя, телефон, номер, товар…" value="${esc(f.q)}" data-lq>
        <button class="btn" data-crm-refresh>${C.loading ? 'Оновлення…' : 'Оновити'}</button>
      </div>
      <div class="table-wrap"><table class="tbl leads-tbl"><thead><tr><th>Дата</th><th>Тип</th><th>Клієнт</th><th>Зміст</th><th class="c-num">Сума</th><th>Статус</th><th>Хто</th></tr></thead><tbody>
      ${list.slice(0, 300).map(l => `<tr data-open-lead="${esc(l.id)}" data-kind="${l.kind}" class="${l.status === 'new' ? 'is-new' : ''}"><td class="small">${fdt(l.date)}<div class="t-sub">${ago(l.date)}</div></td><td><span class="ty ty-${l.type}">${TYPE[l.type] || esc(l.type)}</span><div class="t-sub">${esc(l.number || '')}</div></td>
        <td><div class="t-name">${esc(l.name || 'Без імені')}</div><div class="t-sub">${esc(l.phone || '')}</div></td>
        <td class="small">${l.items.length ? esc(l.items.slice(0, 2).map(i => `${i.name} × ${i.qty}`).join(', ')) + (l.items.length > 2 ? ` і ще ${l.items.length - 2}` : '') : l.product ? esc(l.product.name) : l.budget ? 'Бюджет: ' + esc(l.budget) : l.rating ? 'Оцінка: ' + esc(l.rating) : esc((l.message || '').slice(0, 80))}</td>
        <td class="c-num">${l.total ? uah(l.total) : ''}</td><td><span class="st st-${l.status}">${ST[l.status] || l.status}</span></td><td class="small muted">${esc(l.who || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;padding:40px">Заявок немає</td></tr>'}
      </tbody></table></div>${list.length > 300 ? `<p class="small muted">Показано 300 з ${list.length}. Уточніть пошук.</p>` : ''}`;
  }
  function findItem(id, kind) { return (kind === 'cart' ? C.d.carts : C.d.leads).find(l => String(l.id) === String(id)); }
  function openLead(id, kind) {
    const l = findItem(id, kind); if (!l) return; C.openLead = { id, kind };
    const flow = FLOW[l.type] || ['new', 'done'];
    const tplText = l.type === 'notify' && l.product ? fill('notify', { name: l.name, product: l.product.name, link: prod(l.product.id) ? purl(prod(l.product.id)) : l.product.url }) : l.type === 'cart' ? fill('cart', { name: l.name, sum: uah(l.total), link: SITE_BASE + 'checkout/' }) : '';
    const rows = l.items.map(i => { const p = prod(i.id); return `<li>${p && A.thumbOf(p) ? `<img src="${A.thumbOf(p)}" alt="">` : '<span class="ph0"></span>'}<span><b>${p ? `<a href="#" data-edit="${p.id}">${esc(i.name)}</a>` : esc(i.name)}</b><small>${i.qty} × ${uah(i.price)}${p ? (p.stock ? ' · в наявності' : ' · <span class="warn-t">немає в наявності</span>') : ''}</small></span><b>${uah(i.price * i.qty)}</b></li>`; }).join('');
    const det = [['Доставка', [l.delivery, l.city, l.branch, l.address, l.zip].filter(Boolean).join(', ')], ['Оплата', l.payment], ['Email', l.email], ['Бюджет', l.budget], ['Оцінка', l.rating], ['Коментар', l.comment], ['Повідомлення', l.message], ['Не телефонувати', l.nocall ? 'так, лише повідомлення' : '']].filter(x => x[1]);
    $('[data-lead-body]').innerHTML = `<header class="drawer-head"><div><h2 id="ld-title">${TYPE[l.type] || l.type} ${esc(l.number || '')}</h2><span class="muted small">${fdt(l.date)} · ${ago(l.date)}</span></div><button type="button" class="btn ghost sm" data-close-lead>Закрити</button></header>
      <div class="drawer-body">
        <div class="ld-client"><div><b>${esc(l.name || 'Без імені')}</b><div class="muted">${esc(l.phone || '')}</div></div>${contacts(l.phone, tplText)}</div>
        <h3>Статус</h3><div class="st-flow">${flow.map(s => `<button class="st-btn st-${s}${l.status === s ? ' is-on' : ''}" data-set-status="${s}">${ST[s]}</button>`).join('')}</div>
        <p class="small muted">${l.who ? `Останні зміни: ${esc(l.who)}, ${fdt(l.upd)}` : 'Ще не оброблялася'}${l.first ? ` · перша реакція через ${dur(l.first - l.date)}` : ''}</p>
        ${rows ? `<h3>Товари</h3><ul class="ld-items">${rows}</ul><div class="ld-total">Разом: <b>${uah(l.total)}</b></div>` : ''}
        ${l.type === 'notify' && l.product ? `<h3>Товар</h3><p>${prod(l.product.id) ? `<a href="#" data-edit="${l.product.id}">${esc(l.product.name)}</a> · ${prod(l.product.id).stock ? '<b class="ok-t">уже в наявності</b>' : 'досі немає в наявності'}` : esc(l.product.name)}</p>` : ''}
        ${det.length ? `<h3>Деталі</h3><dl class="ld-det">${det.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
        ${l.kind === 'lead' ? `<h3>Нотатка</h3><textarea class="inp" rows="3" data-note placeholder="Напр.: домовились на відправку в п’ятницю">${esc(l.note || '')}</textarea><button class="btn sm" style="margin-top:8px" data-save-note>Зберегти нотатку</button>` : ''}
        ${l.text ? `<h3>Текст заявки</h3><pre class="ld-text">${esc(l.text)}</pre>` : ''}
      </div>`;
    $('[data-lead-drawer]').hidden = false; document.body.style.overflow = 'hidden';
  }
  function closeLead() { $('[data-lead-drawer]').hidden = true; document.body.style.overflow = ''; C.openLead = null; }
  async function setStatus(ids, status, kind = 'lead', note) {
    const items = ids.map(id => findItem(id, kind)).filter(Boolean); const prev = items.map(l => ({ l, status: l.status, note: l.note, who: l.who, upd: l.upd, first: l.first }));
    items.forEach(l => { if (status) { if (!l.first && l.status !== status && kind === 'lead') l.first = new Date(); l.status = status; } if (note !== undefined) l.note = note; l.who = C.me.name; l.upd = new Date(); });
    afterChange();
    try { await api('status', { ids, status, kind, ...(note !== undefined ? { note } : {}) }); toast(status ? `Статус: ${ST[status]}` : 'Нотатку збережено'); }
    catch (e) { prev.forEach(x => Object.assign(x.l, { status: x.status, note: x.note, who: x.who, upd: x.upd, first: x.first })); afterChange(); toast('Не збережено: ' + e.message, true); }
  }
  function afterChange() { updateSide(); renderVisible(); if (C.openLead) openLead(C.openLead.id, C.openLead.kind); }

  /* ---------- «Ціни від євро» (owner) ---------- */
  const rateNow = () => +C.d?.settings?.eurRate || C.d?.nbu?.rate || 0;
  function roundPrice(x) { const r = C.d.settings.rounding || '1'; if (r === '5') return Math.ceil(x / 5) * 5; if (r === '10') return Math.ceil(x / 10) * 10; if (r === '9') return Math.ceil((x + 1) / 10) * 10 - 1; return Math.round(x); }
  function costRow(p) {
    const e = C.costEdits.get(p.id); const c = e || C.d.costs[p.id] || null;
    const cost = c ? +c.cost || 0 : 0; const cur = c?.cur || 'EUR'; const mk = c && c.markup != null && c.markup !== '' ? +c.markup : null;
    const markup = mk != null ? mk : +C.d.settings.markup || 0; const rate = rateNow();
    const cu = !cost ? null : cur === 'UAH' ? cost : rate ? cost * rate : null;
    const calc = cu != null ? roundPrice(cu * (1 + markup / 100)) : null;
    const margin = cu != null && p.price ? (p.price - cu) / p.price : null;
    return { p, cost, cur, mk, markup, cu, calc, margin, diff: calc != null && p.price ? (calc - p.price) / p.price : null, edited: !!e };
  }
  function renderPrices() {
    const el = panel('prices');
    if (!isOwner()) { el.innerHTML = C.cfg && !C.d ? '<p class="muted">Завантаження…</p>' : '<div class="note">Розділ доступний лише власнику.</div>'; return; }
    const s = C.d.settings; const all = A.merged().map(costRow); const f = C.pf; const q = f.q.trim().toLowerCase();
    const withCost = all.filter(r => r.cu != null); const avgM = withCost.length ? withCost.filter(r => r.margin != null).reduce((a, r) => a + r.margin, 0) / withCost.length : null;
    const low = withCost.filter(r => r.margin != null && r.margin < 0.15).length; const changed = withCost.filter(r => r.diff != null && Math.abs(r.diff) >= 0.01);
    const list = all.filter(r => (!q || `${r.p.name} ${r.p.sku} ${r.p.id}`.toLowerCase().includes(q)) && (f.f === 'nocost' ? !r.cost : f.f === 'cost' ? !!r.cost : f.f === 'diff' ? r.diff != null && Math.abs(r.diff) >= 0.01 : f.f === 'low' ? r.margin != null && r.margin < 0.15 : f.f === 'edited' ? r.edited : true));
    const pages = Math.max(1, Math.ceil(list.length / 50)); f.page = Math.min(f.page, pages); const slice = list.slice((f.page - 1) * 50, f.page * 50);
    el.innerHTML = `<div class="note owner-note">🔒 Закупівельні ціни та маржа бачите лише ви: вони зберігаються у вашій Google Таблиці й не публікуються на сайті.</div>
      <div class="pr-set card">
        <label class="fld"><span>Курс євро, ₴</span><input class="inp" type="number" step="0.01" min="0" value="${s.eurRate || ''}" placeholder="${C.d.nbu?.rate || ''}" data-ps="eurRate"></label>
        <div class="pr-nbu">${C.d.nbu ? `НБУ: <b>${C.d.nbu.rate.toFixed(2)}</b> на ${esc(C.d.nbu.date)} <button class="btn sm" data-use-nbu>Підставити</button>` : '<span class="muted small">Курс НБУ недоступний</span>'}</div>
        <label class="fld"><span>Націнка за замовчуванням, %</span><input class="inp" type="number" step="1" value="${s.markup ?? ''}" placeholder="напр. 60" data-ps="markup"></label>
        <label class="fld"><span>Округлення роздрібної ціни</span><select class="inp" data-ps="rounding">${[['1', 'до 1 ₴'], ['5', 'вгору до 5 ₴'], ['10', 'вгору до 10 ₴'], ['9', 'закінчується на 9 (189 ₴)']].map(([v, t]) => `<option value="${v}"${(s.rounding || '1') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <button class="btn" data-save-psettings>Зберегти</button>
      </div>
      <div class="kpis sm">
        <div class="kpi"><span>Із собівартістю</span><b>${withCost.length} з ${all.length}</b><span class="dl">${pct(withCost.length / (all.length || 1))} товарів</span></div>
        <div class="kpi"><span>Середня маржа</span><b>${avgM == null ? '—' : pct(avgM)}</b><span class="dl">за поточними цінами</span></div>
        <div class="kpi" data-pf="low" role="button" tabindex="0"><span>Маржа нижче 15%</span><b>${low}</b><span class="dl">показати</span></div>
        <div class="kpi" data-pf="diff" role="button" tabindex="0"><span>Ціна відрізняється від розрахункової</span><b>${changed.length}</b><span class="dl">показати</span></div>
      </div>
      <div class="toolbar">
        <input class="inp search" type="search" placeholder="Назва, артикул, ID…" value="${esc(f.q)}" data-pq>
        <select class="inp" data-pff>${[['', 'Усі товари'], ['nocost', 'Без собівартості'], ['cost', 'Із собівартістю'], ['diff', 'Ціна ≠ розрахункова'], ['low', 'Маржа < 15%'], ['edited', 'Змінені тут']].map(([v, t]) => `<option value="${v}"${f.f === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <label class="btn">Імпорт CSV<input type="file" accept=".csv,text/csv" hidden data-cost-csv></label>
        <button class="btn ghost" data-cost-tpl>Шаблон CSV</button>
        <span style="flex:1"></span>
        <button class="btn" data-save-costs ${C.costEdits.size ? '' : 'disabled'}>Зберегти собівартість${C.costEdits.size ? ` (${C.costEdits.size})` : ''}</button>
        <button class="btn primary" data-apply-prices ${changed.length ? '' : 'disabled'}>Застосувати розрахункові ціни${f.sel.size ? ` (${f.sel.size})` : changed.length ? ` (${changed.length})` : ''}</button>
      </div>
      <div class="table-wrap"><table class="tbl pr-tbl"><thead><tr><th class="c-chk"></th><th>Товар</th><th>Закупівля</th><th>Валюта</th><th>Націнка, %</th><th class="c-num">Собівартість</th><th class="c-num">Ціна зараз</th><th class="c-num">Розрахункова</th><th class="c-num">Маржа</th></tr></thead><tbody>
      ${slice.map(r => `<tr data-pid="${r.p.id}" class="${r.edited ? 'is-changed' : ''}"><td>${r.diff != null && Math.abs(r.diff) >= 0.01 ? `<input type="checkbox" data-psel ${f.sel.has(r.p.id) ? 'checked' : ''} aria-label="Обрати">` : ''}</td>
        <td><div class="t-name" data-edit="${r.p.id}">${esc(r.p.name)}</div><div class="t-sub">${esc([r.p.sku, 'ID ' + r.p.id].filter(Boolean).join(' · '))}${r.p.stock ? '' : ' · немає в наявності'}</div></td>
        <td><input class="num" type="number" step="0.01" min="0" value="${r.cost || ''}" data-ce="cost" aria-label="Закупівля"></td>
        <td><select class="num cur" data-ce="cur" aria-label="Валюта"><option${r.cur === 'EUR' ? ' selected' : ''}>EUR</option><option${r.cur === 'UAH' ? ' selected' : ''}>UAH</option></select></td>
        <td><input class="num" type="number" step="1" value="${r.mk ?? ''}" placeholder="${s.markup ?? ''}" data-ce="markup" aria-label="Націнка"></td>
        <td class="c-num">${r.cu != null ? uah(r.cu) : '—'}</td><td class="c-num">${r.p.price != null ? uah(r.p.price) : '—'}</td>
        <td class="c-num">${r.calc != null ? `<b>${uah(r.calc)}</b>${r.diff != null && Math.abs(r.diff) >= 0.01 ? `<div class="t-sub ${r.diff > 0 ? 'up-t' : 'down-t'}">${r.diff > 0 ? '+' : ''}${(r.diff * 100).toFixed(1)}%</div>` : ''}` : '—'}</td>
        <td class="c-num${r.margin != null && r.margin < 0.15 ? ' warn-t' : ''}">${r.margin != null ? pct(r.margin) : '—'}</td></tr>`).join('') || '<tr><td colspan="9" class="muted" style="text-align:center;padding:40px">Нічого не знайдено</td></tr>'}
      </tbody></table></div>
      <div class="pager"><span class="muted">Знайдено: ${list.length}</span><div class="pages">${pages > 1 ? Array.from({ length: pages }, (_, i) => i + 1).filter(i => i === 1 || i === pages || Math.abs(i - f.page) <= 2).map(i => `<button data-ppage="${i}" class="${i === f.page ? 'is-on' : ''}">${i}</button>`).join('') : ''}</div></div>`;
  }
  async function saveCosts() {
    if (!C.costEdits.size) return;
    const rows = [...C.costEdits].map(([id, c]) => { const p = A.cur(id); return { id, sku: p?.sku || '', name: p?.name || '', cost: c.cost, cur: c.cur, markup: c.markup }; });
    busy('Зберігаємо собівартість…');
    try { const r = await api('costsSave', { rows }); C.d.costs = r.costs; C.costEdits.clear(); toast(`Збережено: ${r.saved}`); } catch (e) { toast('Не збережено: ' + e.message, true); }
    busy(false); renderPrices();
  }
  async function saveSettings(patch, msg = 'Налаштування збережено') {
    try { const r = await api('settingsSave', { patch }); C.d.settings = { ...C.d.settings, ...r.settings }; toast(msg); return true; } catch (e) { toast('Не збережено: ' + e.message, true); return false; }
  }
  async function applyPrices() {
    const rows = A.merged().map(costRow).filter(r => r.diff != null && Math.abs(r.diff) >= 0.01 && (!C.pf.sel.size || C.pf.sel.has(r.p.id)));
    if (!rows.length) return;
    if (!confirm(`Змінити роздрібну ціну в ${rows.length} ${plural(rows.length, 'товарі', 'товарах', 'товарах')} на розрахункову? Ціни на сайті оновляться після «Опублікувати».`)) return;
    rows.forEach(r => { const p = structuredClone(A.cur(r.p.id)); p.price = r.calc; if (p.old && p.old <= p.price) p.old = null; A.stage(p); });
    C.pf.sel.clear(); A.render(); renderPrices();
    if (C.costEdits.size) await saveCosts();
    await saveSettings({ lastRecalcRate: rateNow() }, `Ціни змінено в ${rows.length} товарах. Натисніть «Опублікувати», щоб оновити сайт.`);
    renderPrices(); updateSide();
  }
  async function importCosts(file) {
    const rows = A.parseCSV((await file.text()).replace(/^﻿/, '')); const h = rows.shift().map(x => x.trim().toLowerCase());
    const ix = (...k) => h.findIndex(x => k.includes(x)); const iId = ix('id'), iSku = ix('sku', 'артикул'), iCost = ix('cost', 'закупівля', 'purchase'), iCur = ix('currency', 'валюта', 'cur'), iMk = ix('markup', 'націнка', 'націнка, %');
    if (iCost < 0) return toast('У файлі немає колонки cost (закупівля)', true);
    const bySku = new Map(A.merged().filter(p => p.sku).map(p => [String(p.sku).trim(), p])); let n = 0, miss = 0;
    const num = v => { const x = parseFloat(String(v).replace(',', '.').replace(/\s/g, '')); return isNaN(x) ? null : x; };
    for (const r of rows) { if (!r.join('').trim()) continue; const p = (iId >= 0 && A.cur(+r[iId])) || (iSku >= 0 && bySku.get(String(r[iSku]).trim())); if (!p) { miss++; continue; }
      C.costEdits.set(p.id, { cost: num(r[iCost]), cur: iCur >= 0 && /uah|грн|₴/i.test(r[iCur]) ? 'UAH' : 'EUR', markup: iMk >= 0 ? num(r[iMk]) : (C.d.costs[p.id]?.markup ?? null) }); n++; }
    toast(`Зчитано: ${n}. Не знайдено: ${miss}. Перевірте й натисніть «Зберегти собівартість».`); C.pf.f = 'edited'; renderPrices();
  }

  /* ---------- «Аналітика» ---------- */
  function hbars(rows, opts = {}) {
    if (!rows.length) return `<p class="muted small an-none">${opts.empty || 'Немає даних за цей період'}</p>`;
    const max = opts.max || Math.max(...rows.map(r => r.value)) || 1;
    return `<ul class="hb">${rows.map(r => `<li><div class="hb-top"><span class="hb-l">${r.label}</span><b>${r.valueText ?? r.value}</b></div><div class="hb-track"><i style="width:${Math.max(2, r.value / max * 100).toFixed(1)}%"></i></div>${r.note ? `<div class="small muted">${r.note}</div>` : ''}</li>`).join('')}</ul>`;
  }
  function delta(cur, prev) {
    if (!C.days || prev == null) return '';
    if (!prev) return cur ? '<span class="dl">нове порівняно з попереднім періодом</span>' : '';
    const d = (cur - prev) / prev * 100; if (Math.abs(d) < .5) return '<span class="dl">без змін</span>';
    return `<span class="dl ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(0)}% до попер. ${C.days} дн.</span>`;
  }
  function bucketize(orders, from, to) {
    const span = (to - from) / 864e5; const unit = span <= 92 ? 'day' : span <= 730 ? 'week' : 'month'; const out = [];
    const start = new Date(from); start.setHours(0, 0, 0, 0); if (unit === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); if (unit === 'month') start.setDate(1);
    for (let d = new Date(start); d <= to;) { const e = new Date(d); if (unit === 'day') e.setDate(e.getDate() + 1); else if (unit === 'week') e.setDate(e.getDate() + 7); else e.setMonth(e.getMonth() + 1);
      out.push({ count: 0, sum: 0, short: unit === 'month' ? d.toLocaleDateString('uk-UA', { month: 'short' }) : fmtDate(d), label: unit === 'day' ? d.toLocaleDateString('uk-UA', { weekday: 'short', day: 'numeric', month: 'long' }) : unit === 'week' ? `${fmtDate(d)} – ${fmtDate(new Date(e - 1))}` : d.toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' }), s: +d, e: +e }); d = e; }
    orders.forEach(o => { const b = out.find(b => o.date >= b.s && o.date < b.e); if (b) { b.count++; b.sum += o.total; } });
    return { out, unit };
  }
  function chartSVG(buckets, money) {
    const W = 900, H = 220, P = { l: 36, r: 8, t: 12, b: 26 }; const n = buckets.length; const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const max = Math.max(1, ...buckets.map(b => b.count)); const step = Math.max(1, Math.ceil(max / 4)); const top = step * Math.ceil(max / step);
    const bw = iw / n; const gap = Math.min(6, Math.max(2, bw * .25)); const y = v => P.t + ih - v / top * ih;
    let g = ''; for (let v = 0; v <= top; v += step) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="${v ? 'gl' : 'base'}"/><text x="${P.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    const every = Math.ceil(n / 8);
    const bars = buckets.map((b, i) => { const x = P.l + i * bw + gap / 2, w = Math.max(1, bw - gap), h = b.count / top * ih, r = Math.min(4, w / 2, h);
      const path = h > 0 ? `<path class="bar" d="M${x},${P.t + ih} V${P.t + ih - h + r} q0,-${r} ${r},-${r} H${x + w - r} q${r},0 ${r},${r} V${P.t + ih} Z"/>` : '';
      const lab = i % every === 0 ? `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${b.short}</text>` : '';
      return `${path}${lab}<rect class="hit" x="${P.l + i * bw}" y="${P.t}" width="${bw}" height="${ih}" data-tip="${esc(`<b>${b.label}</b><br>${b.count} ${plural(b.count, 'замовлення', 'замовлення', 'замовлень')}${money ? ' · ' + uah(b.sum) : ''}`)}"/>`; }).join('');
    return `<svg class="an-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Кількість замовлень за період">${g}${bars}</svg>`;
  }
  function renderAnalytics() {
    const el = panel('analytics'); const owner = isOwner();
    let h = '';
    if (!C.cfg) h += connectPrompt('Тут буде статистика замовлень: що найчастіше замовляють, динаміка, популярні категорії, попит на відсутні товари, повторні клієнти.' + ' Власник додатково бачить виручку, середній чек, прибуток і маржу.');
    else if (!C.d) h += C.loading ? '<p class="muted">Завантаження…</p>' : `<div class="note err-note">Не вдалося отримати дані${C.err ? ': ' + esc(C.err) : ''}. <button class="link" data-crm-refresh>Спробувати ще</button></div>`;
    else h += salesHTML(owner);
    h += `<h2 class="an-h">Каталог зараз</h2>${catalogHTML()}`;
    el.innerHTML = h;
  }
  function salesHTML(owner) {
    const now = new Date(); const all = C.d.leads; const dated = all.filter(l => l.date);
    const from = C.days ? new Date(now - C.days * 864e5) : (dated.length ? new Date(Math.min(...dated.map(l => +l.date))) : now);
    const inP = l => C.days ? (l.date && l.date >= from && l.date <= now) : true;
    const inPrev = l => C.days && l.date && l.date >= new Date(from - C.days * 864e5) && l.date < from;
    const L = all.filter(inP), prevL = C.days ? all.filter(inPrev) : null;
    const ord = x => x.filter(l => l.isOrder && l.status !== 'cancelled');
    const orders = ord(L), prevO = prevL && ord(prevL);
    const sum = orders.reduce((s, o) => s + o.total, 0), prevSum = prevO?.reduce((s, o) => s + o.total, 0);
    const units = orders.reduce((s, o) => s + o.items.reduce((a, i) => a + i.qty, 0), 0);
    const avg = orders.length ? sum / orders.length : 0, prevAvg = prevO?.length ? prevSum / prevO.length : (prevO ? 0 : null);
    const byPhone = new Map(); ord(all).filter(l => digits(l.phone)).forEach(o => byPhone.set(digits(o.phone), (byPhone.get(digits(o.phone)) || 0) + 1));
    const custP = new Set(orders.map(o => digits(o.phone)).filter(Boolean)); const repeatP = [...custP].filter(p => byPhone.get(p) > 1).length;
    // profit (owner): snapshot cost at order time, otherwise estimate from current purchase prices
    const prof = o => { let rev = 0, cost = 0, est = false; o.items.forEach(i => { const u = o.costMap?.[i.id] ?? (() => { const c = costUAH(i.id); if (c != null) est = true; return c; })(); if (u == null) return; rev += i.price * i.qty; cost += u * i.qty; }); return { rev, cost, est }; };
    let P = null; if (owner) { P = orders.map(prof).reduce((a, x) => ({ rev: a.rev + x.rev, cost: a.cost + x.cost, est: a.est || x.est }), { rev: 0, cost: 0, est: false }); P.prev = prevO ? prevO.map(prof).reduce((a, x) => a + x.rev - x.cost, 0) : null; }
    const kpi = (label, value, sub) => `<div class="kpi"><span>${label}</span><b>${value}</b>${sub || ''}</div>`;
    let h = `<div class="an-bar"><div class="an-period" role="group" aria-label="Період">${[[7, '7 днів'], [30, '30 днів'], [90, '90 днів'], [365, 'Рік'], [0, 'Увесь час']].map(([d, t]) => `<button data-an-days="${d}" class="${C.days === d ? 'is-on' : ''}">${t}</button>`).join('')}</div>${owner ? '' : '<span class="small muted">🔒 Фінансові показники бачить лише власник</span>'}</div>`;
    h += `<div class="kpis">${kpi('Замовлень', orders.length, delta(orders.length, prevO?.length))}
      ${owner ? kpi('Виручка', uah(sum), delta(sum, prevSum)) + kpi('Середній чек', orders.length ? uah(avg) : '—', orders.length ? delta(avg, prevAvg) : '') : ''}
      ${owner ? kpi('Валовий прибуток', P.rev ? uah(P.rev - P.cost) : '—', P.rev ? `<span class="dl">маржа ${pct((P.rev - P.cost) / P.rev)}${P.rev < sum * 0.98 ? ` · собівартість відома для ${pct(P.rev / sum)} виручки` : ''}${P.est ? ' · частково оцінка' : ''}</span>` : '<span class="dl">додайте закупівельні ціни в «Ціни від євро»</span>') : ''}
      ${kpi('Одиниць у замовленнях', units, `<span class="dl">${custP.size} ${plural(custP.size, 'клієнт', 'клієнти', 'клієнтів')}, повторних: ${repeatP}</span>`)}
      ${kpi('Усі заявки', L.length, delta(L.length, prevL?.length))}</div>`;
    const { out: bk, unit } = bucketize(orders, from, now);
    h += `<div class="an-card"><div class="an-card-h"><h3>Замовлення ${unit === 'day' ? 'по днях' : unit === 'week' ? 'по тижнях' : 'по місяцях'}</h3><span class="small muted">наведіть на стовпчик</span></div>${orders.length ? chartSVG(bk, owner) : '<p class="muted small an-none">За цей період замовлень немає</p>'}</div>`;
    // products
    const agg = new Map();
    orders.forEach(o => o.items.forEach(i => { const p = prod(i.id); const k = p ? 'id' + p.id : 'n' + i.name.toLowerCase(); const a = agg.get(k) || { p, name: p?.name || i.name, qty: 0, sum: 0, orders: 0, cost: 0, costed: 0 }; a.qty += i.qty; a.sum += i.price * i.qty; a.orders++; const u = o.costMap?.[i.id] ?? costUAH(i.id); if (u != null) { a.cost += u * i.qty; a.costed += i.price * i.qty; } agg.set(k, a); }));
    const top = [...agg.values()].sort((a, b) => b.qty - a.qty || b.sum - a.sum).slice(0, 15);
    h += `<div class="an-card"><div class="an-card-h"><h3>Найчастіше замовляють</h3><span class="small muted">за кількістю одиниць</span></div>${top.length ? `<div class="table-wrap flat"><table class="tbl an-tbl"><thead><tr><th>#</th><th></th><th>Товар</th><th class="c-num">Одиниць</th><th class="c-num">Замовлень</th>${owner ? '<th class="c-num">Виручка</th><th class="c-num">Прибуток</th>' : ''}<th>Зараз</th></tr></thead><tbody>${top.map((a, i) => `<tr><td class="c-rank">${i + 1}</td><td>${a.p && A.thumbOf(a.p) ? `<img src="${A.thumbOf(a.p)}" alt="" loading="lazy">` : '<div class="ph0"></div>'}</td><td><div class="t-name"${a.p ? ` data-edit="${a.p.id}"` : ''}>${esc(a.name)}</div><div class="t-sub">${a.p ? esc(A.leafName(a.p)) : 'товару вже немає в каталозі'}</div></td><td class="c-num">${a.qty}</td><td class="c-num">${a.orders}</td>${owner ? `<td class="c-num">${uah(a.sum)}</td><td class="c-num">${a.costed ? uah(a.costed - a.cost) : '—'}</td>` : ''}<td>${a.p ? (a.p.stock ? '<span class="tag ok">в наявності</span>' : '<span class="tag warn">⚠ немає</span>') : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small an-none">За цей період замовлень немає</p>'}</div>`;
    // grid
    const cat = new Map(); orders.forEach(o => o.items.forEach(i => { const p = prod(i.id); const c = p ? ((p.crumbs || [])[1] || (p.crumbs || [])[0]) : null; const k = c?.name || 'Інше'; const a = cat.get(k) || { sum: 0, qty: 0 }; a.sum += i.price * i.qty; a.qty += i.qty; cat.set(k, a); }));
    const catRows = [...cat].sort((a, b) => owner ? b[1].sum - a[1].sum : b[1].qty - a[1].qty).slice(0, 10).map(([label, v]) => ({ label: esc(label), value: owner ? v.sum : v.qty, valueText: owner ? uah(v.sum) : v.qty + ' шт.' }));
    const nt = new Map(); L.filter(l => l.type === 'notify' && l.product).forEach(l => { const p = prod(l.product.id); const k = p ? p.id : l.product.name; const a = nt.get(k) || { p, name: p?.name || l.product.name, n: 0 }; a.n++; nt.set(k, a); });
    const ntRows = [...nt.values()].sort((a, b) => b.n - a.n).slice(0, 10).map(a => ({ label: a.p ? `<a href="#" data-edit="${a.p.id}">${esc(a.name)}</a>` : esc(a.name), value: a.n, valueText: `${a.n} ${plural(a.n, 'запит', 'запити', 'запитів')}`, note: a.p?.stock ? '✓ уже в наявності' : a.p ? 'досі немає в наявності' : '' }));
    const types = new Map(); L.forEach(l => types.set(l.type, (types.get(l.type) || 0) + 1));
    const revs = L.filter(l => l.type === 'review' && +l.rating); const avgR = revs.length ? (revs.reduce((s, l) => s + +l.rating, 0) / revs.length).toFixed(1) : null;
    const typeRows = [...types].sort((a, b) => b[1] - a[1]).map(([t, v]) => ({ label: esc(TYPE[t] || t), value: v, note: t === 'review' && avgR ? `середня оцінка ${avgR} з 5` : '' }));
    const share = key => { const m = new Map(); orders.filter(o => o[key]).forEach(o => m.set(o[key], (m.get(o[key]) || 0) + 1)); const tot = [...m.values()].reduce((a, b) => a + b, 0); return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: esc(k), value: v, valueText: `${v} · ${Math.round(v / tot * 100)}%` })); };
    const carts = C.d.carts.filter(inP); const rec = carts.filter(c => c.status === 'recovered').length;
    const sm = (C.d.searches || []).slice(0, 10).map(s => ({ label: `«${esc(s.q)}»`, value: s.n, valueText: `${s.n}`, note: `останній раз ${fmtDate(new Date(s.last))}` }));
    h += `<div class="an-grid">
      <div class="an-card"><h3>Категорії ${owner ? 'за виручкою' : 'за кількістю'}</h3>${hbars(catRows)}</div>
      <div class="an-card"><h3>Чекають на товар</h3><p class="small muted an-lead">Запити «Повідомити про наявність» — попит на відсутні товари.</p>${hbars(ntRows, { empty: 'Запитів за цей період немає' })}</div>
      <div class="an-card"><h3>Заявки за типом</h3>${hbars(typeRows)}<h3 class="mt">Покинуті кошики</h3><p class="small">${carts.length ? `${carts.length} ${plural(carts.length, 'кошик', 'кошики', 'кошиків')} з телефоном, відновлено ${rec} (${pct(rec / carts.length)})` : '<span class="muted">Немає за цей період</span>'}</p></div>
      <div class="an-card"><h3>Доставка</h3>${hbars(share('delivery'), { empty: 'Немає замовлень з кошика' })}<h3 class="mt">Оплата</h3>${hbars(share('payment'), { empty: 'Немає замовлень з кошика' })}</div>
      <div class="an-card"><h3>Шукали й не знайшли</h3><p class="small muted an-lead">Пошук на сайті без результатів, 90 днів.</p>${hbars(sm, { empty: 'Таких запитів немає' })}</div>
    </div>`;
    if (owner) h += abcHTML(orders, all);
    return h;
  }
  function abcHTML(orders, all) {
    const rev = new Map(); orders.forEach(o => o.items.forEach(i => { if (i.id == null) return; rev.set(i.id, (rev.get(i.id) || 0) + i.price * i.qty); }));
    const sorted = [...rev].sort((a, b) => b[1] - a[1]); const total = sorted.reduce((s, x) => s + x[1], 0);
    let acc = 0; const cls = { A: [], B: [], C: [] }; sorted.forEach(([id, v]) => { acc += v; (acc / total <= 0.8 || !cls.A.length ? cls.A : acc / total <= 0.95 ? cls.B : cls.C).push({ id, v }); });
    const dated = all.filter(l => l.date); const span = dated.length ? (Date.now() - Math.min(...dated.map(l => +l.date))) / 864e5 : 0;
    const sold90 = new Set(); validOrders().filter(o => o.date && Date.now() - o.date < 90 * 864e5).forEach(o => o.items.forEach(i => sold90.add(i.id)));
    const dead = A.merged().filter(p => p.stock && !sold90.has(p.id));
    const sh = k => total ? cls[k].reduce((s, x) => s + x.v, 0) / total : 0;
    return `<h2 class="an-h">Асортимент і гроші <span class="lock">🔒 лише власник</span></h2><div class="an-grid">
      <div class="an-card"><h3>ABC-аналіз за обраний період</h3><p class="small muted an-lead">Які товари приносять основну виручку.</p>
        ${total ? `<div class="abc">${['A', 'B', 'C'].map(k => `<div class="abc-${k}"><b>${k}</b><span>${cls[k].length} ${plural(cls[k].length, 'товар', 'товари', 'товарів')}</span><span class="muted small">${pct(sh(k))} виручки</span></div>`).join('')}</div>
        <p class="small muted mt">A — дають 80% виручки: завжди мають бути в наявності. C — 5% виручки: кандидати на перегляд.</p>
        <ul class="an-list">${cls.A.slice(0, 8).map(x => { const p = prod(x.id); return `<li>${p ? `<a href="#" data-edit="${p.id}">${esc(p.name)}</a>` : 'ID ' + x.id}<span class="muted small">${uah(x.v)}${p && !p.stock ? ' · ⚠ немає' : ''}</span></li>`; }).join('')}</ul>` : '<p class="muted small an-none">Немає замовлень за цей період</p>'}</div>
      <div class="an-card"><h3>«Мертвий» асортимент</h3><p class="small muted an-lead">У наявності, але жодного замовлення за 90 днів.</p>
        ${span < 60 ? `<p class="muted small an-none">Потрібно щонайменше 60 днів даних (зараз ${Math.round(span)}).</p>` : `<p class="big-n">${dead.length} <span class="muted small">${plural(dead.length, 'товар', 'товари', 'товарів')} з ${A.merged().filter(p => p.stock).length} у наявності</span></p><ul class="an-list">${dead.slice(0, 10).map(p => `<li><a href="#" data-edit="${p.id}">${esc(p.name)}</a><span class="muted small">${money(p.price)} ₴</span></li>`).join('')}</ul>`}</div>
    </div>`;
  }
  function catalogHTML() {
    const list = A.merged(); if (!list.length) return '';
    const inS = list.filter(p => p.stock).length, noImg = list.filter(p => !(p.img || []).length).length, sale = list.filter(p => p.old > p.price).length, hits = list.filter(p => p.hit).length;
    const hitOos = list.filter(p => p.hit && !p.stock);
    const tile = (label, v, sub, act) => `<div class="kpi"${act ? ` data-goto-products='${act}' role="button" tabindex="0" title="Показати ці товари"` : ''}><span>${label}</span><b>${v}</b>${sub ? `<span class="dl">${sub}</span>` : ''}</div>`;
    const depts = A.cats().filter(c => c.depth === 0 && c.path !== '/aktsii/' && c.path !== '/podarunkovi-sertyfikaty/').map(d => { const ps = list.filter(p => A.catsOf(p).has(d.path)); const s = ps.filter(p => p.stock).length; const pc = ps.length ? Math.round(s / ps.length * 100) : 0; return { label: `<a href="#" data-goto-cat="${d.path}">${esc(d.name)}</a>`, value: pc, valueText: `${pc}%`, note: `${s} з ${ps.length} товарів у наявності` }; });
    return `<div class="kpis">${tile('Товарів на сайті', list.length)}${tile('В наявності', inS, `${Math.round(inS / list.length * 100)}% каталогу`, '{"stock":"1"}')}${tile('Немає в наявності', list.length - inS, '', '{"stock":"0"}')}${tile('Без фото', noImg, noImg ? 'варто додати фото' : '', '{"flag":"noimg"}')}${tile('Зі знижкою', sale, 'показуються в «Акціях»', '{"flag":"sale"}')}</div>
    <div class="an-grid"><div class="an-card"><h3>Наявність за розділами</h3>${hbars(depts, { max: 100 })}</div>
      <div class="an-card"><h3>Хіти, яких немає в наявності</h3><p class="small muted an-lead">${hits ? `Усього хітів: ${hits}.` : ''}</p>${hitOos.length ? `<ul class="an-list">${hitOos.slice(0, 12).map(p => `<li><a href="#" data-edit="${p.id}">${esc(p.name)}</a><span class="muted small">${money(p.price)} ₴</span></li>`).join('')}</ul>` : `<p class="muted small an-none">${hits ? 'Усі хіти в наявності ✓' : 'Товарів з позначкою «Хіт» поки немає.'}</p>`}</div></div>`;
  }

  /* ---------- «Налаштування» ---------- */
  async function siteConfig() { if (C.siteCfg) return C.siteCfg; try { const js = A.connected() ? await A.getFile('src/static/js/config.js') : await (await fetch('../assets/js/config.js', { cache: 'no-store' })).text(); C.siteCfg = { endpoint: (js.match(/LEAD_ENDPOINT:\s*'([^']*)'/) || [])[1] || '', events: /EVENTS:\s*true/.test(js) }; } catch { C.siteCfg = { endpoint: '', events: false }; } return C.siteCfg; }
  function renderSettings() {
    const el = panel('settings'); const owner = isOwner(); const s = C.d?.settings || {};
    const pend = A.S.pending.extra; const sc = C.siteCfg || { endpoint: '', events: false };
    const siteOk = C.cfg && sc.endpoint === C.cfg.url && sc.events; const sitePending = pend.has('endpoint') && pend.get('endpoint') === C.cfg?.url;
    let h = `<div class="set-sec card"><h2>CRM: заявки, доступи, фінанси</h2>`;
    if (C.cfg && C.me) h += `<p>Підключено як <b>${esc(C.me.name)}</b> (${owner ? 'власник — бачить усе, включно з фінансами' : 'працівник — заявки й каталог, без фінансових показників'}).</p>
      <div class="row-act"><button class="btn sm" data-crm-refresh>Оновити дані</button><button class="btn sm ghost" data-crm-forget>Відключити на цьому пристрої</button></div>
      ${owner ? `<div class="site-link ${siteOk ? 'ok' : ''}">${siteOk ? '✓ Сайт надсилає заявки, покинуті кошики й пошук без результатів у цю CRM.' : sitePending ? 'Зміни підготовлено — натисніть «Опублікувати» вгорі.' : `<span>Сайт ще не надсилає дані в цю CRM.</span> <button class="btn sm primary" data-site-link>Підключити сайт</button>`}</div>` : ''}`;
    else h += `${C.err ? `<p class="err">${esc(C.err)}</p>` : ''}<p class="muted">Заявки, статуси, доступи працівників, закупівельні ціни й прибуток зберігаються у вашій Google Таблиці. Сервер віддає кожній людині лише те, що дозволяє її роль.</p>
      <ol class="an-steps">
        <li>Створіть Google Таблицю → <b>Розширення → Apps Script</b>, вставте код <button type="button" class="btn sm" data-copy-code>Скопіювати код</button></li>
        <li>У коді замініть <code>SECRET</code> на свій довгий ключ — це ключ власника.</li>
        <li>Оберіть функцію <code>setup</code> угорі редактора й натисніть «Виконати», погодьтеся з дозволами Google.</li>
        <li><b>Розгорнути → Нове розгортання → Вебзастосунок</b>: «Виконувати як: я», «Доступ: усі». Скопіюйте URL <code>…/exec</code>.</li>
        <li>Вставте URL і ключ нижче. Працівники підключаються за посиланням-запрошенням, яке ви створите в розділі «Доступи».</li>
      </ol>
      <form class="an-form" data-crm-form><label class="fld"><span>URL вебзастосунку</span><input name="url" type="url" required placeholder="https://script.google.com/macros/s/…/exec" value="${esc(C.cfg?.url || '')}"></label><label class="fld"><span>Ключ доступу</span><input name="key" type="password" required autocomplete="off"></label><div class="an-form-act"><button class="btn primary" type="submit">Підключити</button></div></form>`;
    h += `</div>`;
    if (owner) {
      h += `<div class="set-sec card"><h2>Доступи</h2><p class="muted small">Власник бачить усе. Працівник — заявки, статуси, повідомлення клієнтам, каталог і аналітику без грошей: без виручки, середнього чеку, прибутку, закупівельних цін і маржі. Заявки — за останні ${45} днів і всі незакриті.</p>
        <div data-users>${C.users ? usersHTML() : '<p class="muted small">Завантаження…</p>'}</div>
        ${C.invite ? `<div class="invite"><b>Запрошення для «${esc(C.invite.name)}» створено.</b> Надішліть це посилання особисто (не в загальний чат): за ним людина одразу увійде з роллю «${C.invite.role === 'owner' ? 'власник' : 'працівник'}». Посилання показується лише зараз.<div class="inv-row"><input class="inp" readonly value="${esc(C.invite.link)}" data-inv-link><button class="btn sm primary" data-copy-inv>Скопіювати</button></div></div>` : ''}
        <form class="user-add" data-user-add><input class="inp" name="name" required placeholder="Імʼя, напр. Оксана (менеджер)"><select class="inp" name="role"><option value="staff">Працівник</option><option value="owner">Власник</option></select><button class="btn primary">Додати й створити запрошення</button></form></div>`;
      const rules = remindRules();
      h += `<div class="set-sec card"><h2>Повідомлення клієнтам</h2><p class="muted small">Шаблони для кнопок WhatsApp / Viber / Telegram / SMS. Підстановки: <code>{імʼя}</code> <code>{товар}</code> <code>{категорія}</code> <code>{сума}</code> <code>{посилання}</code>.</p>
        ${[['notify', 'Товар з’явився в наявності'], ['cart', 'Покинутий кошик'], ['remind', 'Нагадування про повторну покупку']].map(([k, t]) => `<label class="fld"><span>${t}</span><textarea class="inp" rows="2" data-tpl="${k}">${esc(s.templates?.[k] || TPL[k])}</textarea></label>`).join('')}
        <h3>Нагадування про повторну покупку</h3><p class="muted small">Через скільки днів після замовлення нагадати клієнту, що час поповнити запас. Налаштуйте під свій досвід.</p>
        <div class="rules" data-rules>${rules.map(r => ruleRow(r)).join('')}</div><button class="btn sm ghost" data-add-rule>+ Додати правило</button>
        <div class="row-act"><button class="btn primary" data-save-msg>Зберегти</button></div></div>`;
      h += `<div class="set-sec card"><h2>Telegram</h2><p class="muted small">Миттєві сповіщення про кожну заявку та щоденний звіт о 9:00.</p>
        <ol class="an-steps"><li>У Telegram відкрийте <b>@BotFather</b> → <code>/newbot</code>, скопіюйте токен і збережіть нижче.</li><li>Напишіть своєму боту будь-що (або додайте його в робочу групу), потім натисніть «Знайти чати».</li><li>Оберіть, що куди надсилати. Щоденний звіт містить виручку й прибуток — вмикайте його лише для власника.</li></ol>
        <div class="inv-row"><input class="inp" type="password" placeholder="${s.tgSet ? 'Токен збережено — введіть новий, щоб замінити' : '123456789:AA…'}" data-tg-token><button class="btn sm" data-tg-save>Зберегти токен</button><button class="btn sm" data-tg-find ${s.tgSet ? '' : 'disabled'}>Знайти чати</button></div>
        <div data-tg-chats>${(s.tgChats || []).length ? chatsHTML(s.tgChats) : ''}</div>
        <div class="row-act">${s.tgSet ? '<button class="btn sm" data-tg-test>Надіслати тест</button><button class="btn sm" data-tg-report>Надіслати звіт зараз</button>' : ''}</div></div>`;
      h += `<div class="set-sec card"><h2>SMS (TurboSMS)</h2><p class="muted small">Необовʼязково. Для масових SMS «товар з’явився» потрібен акаунт TurboSMS із зареєстрованим альфа-іменем; оплата — за тарифом TurboSMS. Без цього кнопки WhatsApp / Viber / Telegram / SMS з телефона працюють безкоштовно.</p>
        <div class="inv-row"><input class="inp" type="password" placeholder="${s.smsSet ? 'Токен збережено' : 'API-токен TurboSMS'}" data-sms-token><input class="inp" placeholder="Альфа-імʼя відправника" value="${esc(s.smsSender || '')}" data-sms-sender><button class="btn sm" data-sms-save>Зберегти</button></div></div>`;
    }
    h += `<div class="set-sec card"><h2>Приймач заявок сайту</h2><p class="muted small">Адреса, на яку сайт надсилає кожну заявку (<code>LEAD_ENDPOINT</code>). Якщо ви підключили CRM вище, натисніть «Підключити сайт» — адреса встановиться автоматично. Будь-який інший приймач теж підходить: Make, Zapier, CRM із webhook. Поки адреса порожня, клієнт надсилає заявку вам у месенджер.</p>
      <div class="inv-row"><input class="inp" data-endpoint placeholder="https://…" value="${esc(pend.has('endpoint') ? pend.get('endpoint') : sc.endpoint)}"><button class="btn sm" data-save-endpoint>Зберегти</button></div></div>`;
    el.innerHTML = h;
    if (!C.siteCfg) siteConfig().then(() => shown('settings') && renderSettings());
    if (owner && !C.users) loadUsers();
  }
  const ruleRow = r => `<div class="rule"><select class="inp" data-rule-cat>${A.cats().filter(c => c.depth <= 2).map(c => `<option value="${c.path}"${r?.path === c.path ? ' selected' : ''}>${'— '.repeat(c.depth)}${esc(c.name)}</option>`).join('')}</select><input class="inp" type="number" min="1" max="365" value="${r?.days || 30}" data-rule-days><span class="muted small">днів</span><button type="button" class="icon-act" data-rm-rule title="Видалити">✕</button></div>`;
  const chatsHTML = chats => `<div class="table-wrap flat"><table class="tbl chats"><thead><tr><th>Чат</th><th>Заявки</th><th>Щоденний звіт 🔒</th></tr></thead><tbody>${chats.map(c => `<tr data-chat="${esc(String(c.id))}" data-chat-name="${esc(c.name)}"><td>${esc(c.name)}</td><td><label class="sw"><input type="checkbox" data-chat-leads ${c.leads ? 'checked' : ''}><span></span></label></td><td><label class="sw"><input type="checkbox" data-chat-report ${c.report ? 'checked' : ''}><span></span></label></td></tr>`).join('')}</tbody></table></div><button class="btn sm primary" data-chats-save>Зберегти вибір</button>`;
  function usersHTML() {
    if (!C.users.length) return '<p class="muted small">Поки що лише ви (вхід за ключем SECRET із коду скрипта).</p>';
    return `<div class="table-wrap flat"><table class="tbl users"><thead><tr><th>Імʼя</th><th>Роль</th><th>Доступ</th><th>Додано</th></tr></thead><tbody>${C.users.map(u => `<tr data-uid="${esc(u.id)}" class="${u.active ? '' : 'is-oos'}"><td><b>${esc(u.name)}</b></td><td><select class="inp sm" data-urole><option value="staff"${u.role === 'staff' ? ' selected' : ''}>Працівник</option><option value="owner"${u.role === 'owner' ? ' selected' : ''}>Власник</option></select></td><td><label class="sw"><input type="checkbox" data-uactive ${u.active ? 'checked' : ''}><span></span>${u.active ? 'активний' : 'відкликано'}</label></td><td class="small muted">${u.created ? new Date(u.created).toLocaleDateString('uk-UA') : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  async function loadUsers() { try { C.users = (await api('users')).users; } catch (e) { C.users = []; toast('Доступи: ' + e.message, true); } if (shown('settings')) renderSettings(); }
  async function connect(url, key, quietName) {
    const prev = C.cfg; setCfg({ url, key }); C.d = null;
    await loadData();
    if (!C.d) { setCfg(prev); if (prev) loadData(true); return false; }
    toast(`Вітаємо, ${C.me.name}! CRM підключено.`); return true;
  }

  /* ---------- events ---------- */
  const R = { today: renderToday, crm: renderCrm, prices: renderPrices, analytics: renderAnalytics, settings: renderSettings };
  document.addEventListener('admin:tab', e => { const t = e.detail; if (R[t]) R[t](); if (C.cfg && !C.d && !C.loading && R[t]) loadData(); });
  document.addEventListener('admin:catalog', () => { updateSide(); renderVisible(); });
  const go = tab => $(`[data-tab="${tab}"]`).click();
  const main = $('.main');
  main.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('a[href="#"]')) e.preventDefault();
    const q = s => t.closest(s);
    if (q('[data-crm-refresh]')) return loadData();
    if (q('[data-goto-tab]')) return go(q('[data-goto-tab]').dataset.gotoTab);
    if (q('[data-goto-leads]')) { C.lf.st = q('[data-goto-leads]').dataset.gotoLeads; return go('crm'); }
    if (q('[data-goto-products]')) return A.gotoProducts(JSON.parse(q('[data-goto-products]').dataset.gotoProducts));
    if (q('[data-open-lead]')) { const r = q('[data-open-lead]'); if (!t.closest('a,button')) return openLead(r.dataset.openLead, r.dataset.kind); }
    if (q('[data-copy]')) { navigator.clipboard?.writeText(q('[data-copy]').dataset.copy); toast('Текст скопійовано — вставте його в чат'); }
    if (q('[data-mark]')) { const m = JSON.parse(q('[data-mark]').dataset.mark); return setStatus(m.ids, m.status, m.kind || 'lead'); }
    if (q('[data-reminded]')) { const r = JSON.parse(q('[data-reminded]').dataset.reminded); C.d.reminders.push({ ...r, date: new Date().toISOString() }); afterChange(); try { await api('reminded', { list: [r] }); toast('Позначено'); } catch (err) { toast('Не збережено: ' + err.message, true); } return; }
    if (q('[data-instock]')) { const p = structuredClone(A.cur(+q('[data-instock]').dataset.instock)); p.stock = true; A.stage(p); A.render(); renderVisible(); return toast('Позначено «в наявності». Натисніть «Опублікувати».'); }
    if (q('[data-find]')) return A.gotoProducts({ q: q('[data-find]').dataset.find });
    if (q('[data-hide-search]')) { const s = q('[data-hide-search]').dataset.hideSearch; C.d.searches = C.d.searches.filter(x => x.q !== s); renderVisible(); try { await api('hideSearch', { q: s }); } catch {} return; }
    if (q('[data-sms-group]')) { const g = JSON.parse(q('[data-sms-group]').dataset.smsGroup); const p = A.cur(g.pid); const leads = g.ids.map(id => findItem(id, 'lead')).filter(Boolean);
      if (!confirm(`Надіслати SMS ${leads.length} ${plural(leads.length, 'клієнту', 'клієнтам', 'клієнтам')}?\n\n${fill('notify', { name: '', product: p.name, link: purl(p) })}`)) return;
      busy('Надсилаємо SMS…'); try { const r = await api('sms', { phones: leads.map(l => l.phone), text: fill('notify', { name: '', product: p.name, link: purl(p) }) }); busy(false); toast(`Надіслано: ${r.sent}`); await setStatus(g.ids, 'notified'); } catch (err) { busy(false); toast(err.message, true); } return; }
    if (q('[data-an-days]')) { C.days = +q('[data-an-days]').dataset.anDays; return renderAnalytics(); }
    if (q('[data-goto-cat]')) return;
    // prices
    if (q('[data-pf]')) { C.pf.f = q('[data-pf]').dataset.pf; C.pf.page = 1; return renderPrices(); }
    if (q('[data-ppage]')) { C.pf.page = +q('[data-ppage]').dataset.ppage; renderPrices(); return scrollTo(0, 0); }
    if (q('[data-use-nbu]')) { $('[data-ps="eurRate"]').value = C.d.nbu.rate; return; }
    if (q('[data-save-psettings]')) { const patch = {}; $$('[data-ps]').forEach(i => { patch[i.dataset.ps] = i.type === 'number' ? (i.value === '' ? null : +i.value) : i.value; }); if (await saveSettings(patch)) renderPrices(); return; }
    if (q('[data-save-costs]')) return saveCosts();
    if (q('[data-apply-prices]')) return applyPrices();
    if (q('[data-cost-tpl]')) { const rows = [['id', 'sku', 'name', 'cost', 'currency', 'markup']].concat(A.merged().map(p => { const c = C.d.costs[p.id]; return [p.id, p.sku || '', p.name, c?.cost ?? '', c?.cur || 'EUR', c?.markup ?? '']; })); return A.download('amici-zakupivlia.csv', '﻿' + rows.map(r => r.map(v => /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(';')).join('\n'), 'text/csv'); }
    // settings
    if (q('[data-copy-code]')) { try { await navigator.clipboard.writeText(await (await fetch('apps-script.txt', { cache: 'no-store' })).text()); q('[data-copy-code]').textContent = 'Скопійовано ✓'; } catch { toast('Не вдалося скопіювати — код у файлі scripts/crm-apps-script.gs репозиторію', true); } return; }
    if (q('[data-crm-forget]')) { if (!confirm('Відключити CRM на цьому пристрої? Для повторного входу знадобиться ключ або запрошення.')) return; setCfg(null); C.d = null; C.me = null; C.users = null; document.body.dataset.role = 'none'; updateSide(); return renderVisible(); }
    if (q('[data-site-link]')) { A.S.pending.extra.set('endpoint', C.cfg.url); A.S.pending.extra.set('events', true); A.updatePending(); renderSettings(); return toast('Готово. Натисніть «Опублікувати», щоб сайт почав надсилати дані в CRM.'); }
    if (q('[data-save-endpoint]')) { const v = $('[data-endpoint]').value.trim(); if (v && !/^https:\/\//.test(v)) return toast('Адреса має починатися з https://', true); A.S.pending.extra.set('endpoint', v); if (C.cfg && v === C.cfg.url) A.S.pending.extra.set('events', true); A.updatePending(); return toast('Збережено. Натисніть «Опублікувати».'); }
    if (q('[data-copy-inv]')) { navigator.clipboard?.writeText($('[data-inv-link]').value); return toast('Посилання скопійовано'); }
    if (q('[data-add-rule]')) { $('[data-rules]').insertAdjacentHTML('beforeend', ruleRow(null)); return; }
    if (q('[data-rm-rule]')) { q('[data-rm-rule]').closest('.rule').remove(); return; }
    if (q('[data-save-msg]')) { const templates = {}; $$('[data-tpl]').forEach(x => { templates[x.dataset.tpl] = x.value.trim() || TPL[x.dataset.tpl]; }); const remind = $$('.rule').map(r => { const c = A.catBy($('[data-rule-cat]', r).value); return c ? { path: c.path, name: c.name, days: Math.max(1, +$('[data-rule-days]', r).value || 30) } : null; }).filter(Boolean); await saveSettings({ templates, remind }); return renderVisible(); }
    if (q('[data-tg-save]')) { const v = $('[data-tg-token]').value.trim(); if (!v) return; if (await saveSettings({ tgToken: v }, 'Токен збережено')) renderSettings(); return; }
    if (q('[data-tg-find]')) { try { const r = await api('tgChats'); const known = new Map((C.d.settings.tgChats || []).map(c => [String(c.id), c])); const chats = r.chats.map(c => known.get(String(c.id)) || { ...c, leads: true, report: false }); $('[data-tg-chats]').innerHTML = chats.length ? chatsHTML(chats) : '<p class="muted small">Чатів не знайдено. Напишіть боту повідомлення й спробуйте ще раз.</p>'; } catch (err) { toast(err.message, true); } return; }
    if (q('[data-chats-save]')) { const tgChats = $$('[data-chat]').map(r => ({ id: r.dataset.chat, name: r.dataset.chatName, leads: $('[data-chat-leads]', r).checked, report: $('[data-chat-report]', r).checked })); await saveSettings({ tgChats }, 'Чати збережено'); return; }
    if (q('[data-tg-test]')) { try { const r = await api('tgTest'); toast(r.ok ? 'Надіслано ✓' : 'Немає чатів для заявок', !r.ok); } catch (err) { toast(err.message, true); } return; }
    if (q('[data-tg-report]')) { try { const r = await api('report'); toast(r.ok ? 'Звіт надіслано ✓' : 'Немає чатів для звіту', !r.ok); } catch (err) { toast(err.message, true); } return; }
    if (q('[data-sms-save]')) { const patch = { smsSender: $('[data-sms-sender]').value.trim() }; const tk = $('[data-sms-token]').value.trim(); if (tk) patch.smsToken = tk; if (await saveSettings(patch, 'SMS налаштовано')) renderSettings(); return; }
  });
  main.addEventListener('keydown', e => { const k = e.target.closest('[data-goto-products],[data-pf]'); if (k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); k.click(); } });
  main.addEventListener('submit', async e => {
    if (e.target.matches('[data-crm-form]')) { e.preventDefault(); const f = e.target; const ok = await connect(f.url.value.trim(), f.key.value.trim()); if (ok) renderVisible(); else toast('Не вдалося підключитися: ' + (C.err || 'перевірте URL і ключ'), true); }
    if (e.target.matches('[data-user-add]')) { e.preventDefault(); const f = e.target; try { const r = await api('userAdd', { name: f.name.value.trim(), role: f.role.value }); C.users.push(r.user); C.invite = { name: r.user.name, role: r.user.role, link: `${location.origin}${location.pathname}#crm=${btoa(unescape(encodeURIComponent(JSON.stringify({ u: C.cfg.url, k: r.key }))))}` }; renderSettings(); } catch (err) { toast(err.message, true); } }
  });
  main.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('[data-lq]')) { C.lf.q = t.value; clearTimeout(C._lq); C._lq = setTimeout(() => { renderCrm(); const i = $('[data-lq]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); }
    if (t.matches('[data-pq]')) { C.pf.q = t.value; C.pf.page = 1; clearTimeout(C._pq); C._pq = setTimeout(() => { renderPrices(); const i = $('[data-pq]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); }
  });
  main.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches('[data-ltype]')) { C.lf.type = t.value; return renderCrm(); }
    if (t.matches('[data-pff]')) { C.pf.f = t.value; C.pf.page = 1; return renderPrices(); }
    if (t.matches('[data-cost-csv]')) { t.files[0] && importCosts(t.files[0]); t.value = ''; return; }
    if (t.matches('[data-psel]')) { const id = +t.closest('tr').dataset.pid; t.checked ? C.pf.sel.add(id) : C.pf.sel.delete(id); return renderPrices(); }
    if (t.matches('[data-ce]')) { const tr = t.closest('tr'); const id = +tr.dataset.pid; const base = C.costEdits.get(id) || { ...(C.d.costs[id] || { cost: null, cur: 'EUR', markup: null }) };
      const v = t.value; if (t.dataset.ce === 'cur') base.cur = v; else base[t.dataset.ce] = v === '' ? null : +v; C.costEdits.set(id, base); return renderPrices(); }
    if (t.matches('[data-urole],[data-uactive]')) { const id = t.closest('tr').dataset.uid; const patch = t.matches('[data-urole]') ? { role: t.value } : { active: t.checked }; try { await api('userSet', { id, ...patch }); Object.assign(C.users.find(u => u.id === id), patch); toast('Збережено'); } catch (err) { toast(err.message, true); } return renderSettings(); }
  });
  main.addEventListener('click', e => { const b = e.target.closest('[data-lst]'); if (b) { C.lf.st = b.dataset.lst; renderCrm(); } });
  // lead drawer
  const dr = $('[data-lead-drawer]');
  dr.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-close-lead]')) return closeLead();
    if (t.closest('a[href="#"]')) e.preventDefault();
    if (t.closest('[data-edit]')) { closeLead(); return A.openEditor(+t.closest('[data-edit]').dataset.edit); }
    if (t.closest('[data-copy]')) { navigator.clipboard?.writeText(t.closest('[data-copy]').dataset.copy); toast('Текст скопійовано — вставте його в чат'); }
    const s = t.closest('[data-set-status]'); if (s) return setStatus([C.openLead.id], s.dataset.setStatus, C.openLead.kind);
    if (t.closest('[data-save-note]')) return setStatus([C.openLead.id], undefined, 'lead', $('[data-note]', dr).value);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dr.hidden) closeLead(); });
  // chart tooltip
  const tip = $('[data-an-tip]');
  main.addEventListener('mousemove', e => { const r = e.target.closest?.('rect.hit'); $$('.an-chart rect.hit.on').forEach(x => x !== r && x.classList.remove('on')); if (!r) { tip.hidden = true; return; } r.classList.add('on'); tip.innerHTML = r.dataset.tip; tip.hidden = false; const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 12, e.clientX + 14) + 'px'; tip.style.top = (e.clientY - tip.offsetHeight - 12) + 'px'; });

  /* ---------- boot ---------- */
  (async () => {
    const m = location.hash.match(/crm=([^&]+)/);
    if (m) { history.replaceState(null, '', location.pathname + location.search); try { const j = JSON.parse(decodeURIComponent(escape(atob(m[1])))); if (j.u && j.k && await connect(j.u, j.k)) { go('today'); return; } toast('Запрошення недійсне або відкликане', true); } catch { toast('Посилання-запрошення пошкоджене', true); } }
    document.body.dataset.role = 'none';
    if (C.cfg) go('today');
  })();
})();
