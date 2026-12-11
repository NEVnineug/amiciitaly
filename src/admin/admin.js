/* Amici Italy — адмінпанель (Git-based CMS). Дані: data/products.json у репозиторії GitHub.
   Відкривається одразу: без підключення дані читаються з опублікованого сайту (admin/data/).
   Публікація = один коміт через GitHub API → GitHub Actions перезбирає та публікує сайт;
   ключ GitHub запитується лише при першій публікації й зберігається в цьому браузері. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => (n == null || n === '' ? '' : (+n).toLocaleString('uk-UA', { maximumFractionDigits: 2 }));
  const SITE_BASE = new URL('..', location.href).href; // site root (admin lives in /admin/)
  const IMG = name => `${SITE_BASE}assets/img/p/${name}`;
  const DEFAULT_REPO = { owner: 'nevnineug', repo: 'amiciitaly', branch: '' };
  const PRESETS = ['без глютену', 'без лактози', 'без ГМО', 'без цукру', 'без консервантів', 'без пальмової олії', 'без барвників', 'без кофеїну', 'без алергенів'];

  const S = {
    cfg: JSON.parse(localStorage.getItem('amici.admin') || 'null'),
    products: [], byId: new Map(), cats: null, brands: {}, headSha: null,
    pending: { upsert: new Map(), del: new Set(), files: new Map(), extra: new Map() },
    page: 1, perPage: 50, sel: new Set(), editing: null,
  };

  /* ---------------- GitHub API ---------------- */
  async function gh(path, opts = {}) {
    const { owner, repo, token } = S.cfg;
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, { ...opts, headers: { Authorization: `Bearer ${token}`, Accept: opts.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!r.ok) { let m = r.status + ''; try { m += ' ' + (await r.json()).message; } catch {} throw new Error(m); }
    return opts.raw ? r.text() : r.json();
  }
  const getFile = p => gh(`/contents/${p}?ref=${encodeURIComponent(S.cfg.branch)}`, { raw: true });
  async function headSha() { const r = await gh(`/git/ref/heads/${encodeURIComponent(S.cfg.branch)}`); return r.object.sha; }
  const b64 = str => btoa(unescape(encodeURIComponent(str)));

  async function commit(files, message) {
    // files: Map(path -> {content(base64)} | null for delete)
    const head = await headSha(); const c = await gh(`/git/commits/${head}`);
    const tree = [];
    for (const [path, f] of files) {
      if (f === null) { tree.push({ path, mode: '100644', type: 'blob', sha: null }); continue; }
      const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: f.content, encoding: 'base64' }) });
      tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const t = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: c.tree.sha, tree }) });
    const nc = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: t.sha, parents: [head] }) });
    await gh(`/git/refs/heads/${encodeURIComponent(S.cfg.branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: nc.sha }) });
    return nc.sha;
  }

  /* ---------------- data loading ---------------- */
  const connected = () => !!S.cfg?.token;
  async function resolveBranch() { if (!S.cfg.branch) S.cfg.branch = (await gh('')).default_branch; }
  // published copy of the data that ships with the site (no key needed)
  const siteJSON = async f => { const r = await fetch(`data/${f}?v=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error(r.status + ' ' + f); return r.text(); };
  async function load() {
    busy('Завантаження товарів…');
    let src = 'site';
    try {
      let p, c, b;
      if (connected()) {
        try { await resolveBranch(); localStorage.setItem('amici.admin', JSON.stringify(S.cfg)); [p, c, b] = await Promise.all([getFile('data/products.json'), getFile('data/categories.json'), getFile('data/brands.json')]); S.headSha = await headSha(); src = 'github'; }
        catch (e) { toast('Не вдалося зв’язатися з GitHub (' + e.message + '). Показано дані сайту.', true); }
      }
      if (src === 'site') [p, c, b] = await Promise.all([siteJSON('products.json'), siteJSON('categories.json'), siteJSON('brands.json')]);
      S.products = JSON.parse(p); S.cats = JSON.parse(c); S.brands = JSON.parse(b);
      S.byId = new Map(S.products.map(x => [x.id, x]));
      buildCatIndex(); fillFilters(); render(); renderCats(); document.dispatchEvent(new CustomEvent('admin:catalog'));
      $('[data-sync]').textContent = src === 'github' ? `${S.products.length} товарів · актуальна версія` : `${S.products.length} товарів`;
      $('[data-count-products]').textContent = S.products.length;
    } catch (e) { toast('Не вдалося завантажити товари: ' + e.message, true); }
    updateConn(); busy(false);
  }
  function updateConn() {
    $('[data-repo-info]').textContent = connected() ? `GitHub підключено: ${S.cfg.owner}/${S.cfg.repo}` : 'GitHub не підключено — ключ знадобиться лише для публікації';
    $('[data-connect-open]').hidden = connected(); $('[data-logout]').hidden = !connected();
  }
  // ask for the key only when it is needed; resolves when connected, rejects if closed
  let connectWait = null;
  function needConnect() {
    if (connected()) return Promise.resolve();
    const lf = $('[data-login]'); const d = S.cfg || DEFAULT_REPO; lf.owner.value = d.owner; lf.repo.value = d.repo; lf.branch.value = d.branch || '';
    $('[data-login-err]').hidden = true; $('[data-connect]').hidden = false; setTimeout(() => lf.token.focus(), 30);
    return new Promise((res, rej) => { connectWait = { res, rej }; });
  }
  function closeConnect(ok) { $('[data-connect]').hidden = true; const w = connectWait; connectWait = null; if (w) ok ? w.res() : w.rej(new Error('cancelled')); }

  /* ---------------- categories ---------------- */
  let CAT_LIST = [], CAT_BY = new Map();
  function buildCatIndex() {
    CAT_LIST = []; CAT_BY = new Map();
    const walk = (list, d, parent) => list.forEach(c => { const n = { name: c.name, path: c.path, depth: d, parent }; CAT_LIST.push(n); CAT_BY.set(c.path, n); walk(c.children || [], d + 1, n); });
    walk(S.cats.tree, 0, null);
  }
  const trailOf = path => { const t = []; for (let n = CAT_BY.get(path); n; n = n.parent) t.unshift({ name: n.name, path: n.path }); return t; };
  const catsOf = p => new Set([...(p.listed || []), ...(p.crumbs || []).map(c => c.path)]);
  const leafName = p => { const c = (p.crumbs || []).filter(x => CAT_BY.has(x.path)); return c.length ? c[c.length - 1].name : ((p.listed || []).map(x => CAT_BY.get(x)?.name).filter(Boolean)[0] || '—'); };

  /* ---------------- pending changes ---------------- */
  const cur = id => S.pending.upsert.get(id) || S.byId.get(id);
  function stage(p) { S.pending.upsert.set(p.id, p); updatePending(); }
  function updatePending() {
    const n = S.pending.upsert.size + S.pending.del.size + S.pending.extra.size;
    $('[data-pending]').hidden = !n; $('[data-pending]').textContent = `Неопубліковані зміни: ${n}`;
    $('[data-publish]').disabled = !n; $('[data-discard]').hidden = !n;
    window.onbeforeunload = n ? () => true : null;
  }
  function merged() {
    const list = S.products.filter(p => !S.pending.del.has(p.id)).map(p => S.pending.upsert.get(p.id) || p);
    for (const [id, p] of S.pending.upsert) if (!S.byId.has(id)) list.unshift(p);
    return list;
  }

  /* ---------------- products table ---------------- */
  function filtered(except) {
    const q = $('[data-q]').value.trim().toLowerCase(); const cat = $('[data-f-cat]').value; const st = $('[data-f-stock]').value; const fl = $('[data-f-flag]').value;
    return merged().filter(p => {
      if (q && !(`${p.name} ${p.brand} ${p.sku} ${p.id}`.toLowerCase().includes(q))) return false;
      if (cat && !catsOf(p).has(cat)) return false;
      if (st !== '' && (+!!p.stock) !== +st) return false;
      if (fl === 'sale' && !(p.old > p.price)) return false; if (fl === 'hit' && !p.hit) return false; if (fl === 'new' && !p.isNew) return false;
      if (fl === 'noimg' && (p.img || []).length) return false; if (fl === 'changed' && !S.pending.upsert.has(p.id)) return false;
      return colPass(p, except);
    });
  }
  // visible order: filters + column sort
  function view() {
    const list = filtered(); if (!S.sort) return list;
    const o = (COLS[S.sort.col]?.sort || []).find(x => x.id === S.sort.id); if (!o) return list;
    const empty = v => v == null || v === '' || Number.isNaN(v);
    return list.map((p, i) => [p, o.key(p), i]).sort((a, b) => {
      if (empty(a[1]) || empty(b[1])) return empty(a[1]) - empty(b[1]) || a[2] - b[2]; // empty values always last
      const c = typeof a[1] === 'string' ? coll.compare(a[1], b[1]) : a[1] - b[1];
      return c * o.dir || a[2] - b[2];
    }).map(x => x[0]);
  }

  /* ---------------- column menus: sort + filter (Excel-style) ---------------- */
  const coll = new Intl.Collator('uk', { sensitivity: 'base', numeric: true });
  const FLAGS = [['Зі знижкою', p => p.old > p.price], ['Хіт', p => p.hit], ['Новинка', p => p.isNew], ['Без фото', p => !(p.img || []).length], ['Змінені', p => S.pending.upsert.has(p.id)]];
  const disc = p => p.old > p.price ? (p.old - p.price) / p.old : null;
  const COLS = {
    name: { label: 'Товар', text: p => `${p.name} ${p.sku || ''} ${p.id}`, textLabel: 'Назва або артикул містить',
      sort: [{ id: 'az', label: 'Від А до Я', key: p => p.name || '', dir: 1 }, { id: 'za', label: 'Від Я до А', key: p => p.name || '', dir: -1 }, { id: 'brand', label: 'За брендом (А → Я)', key: p => p.brand || '', dir: 1 }],
      vals: p => [p.brand || 'Без бренду'], valsLabel: 'Бренд' },
    cat: { label: 'Категорія', sort: [{ id: 'az', label: 'Від А до Я', key: p => leafName(p), dir: 1 }, { id: 'za', label: 'Від Я до А', key: p => leafName(p), dir: -1 }],
      vals: p => [leafName(p)], valsLabel: 'Категорії' },
    price: { label: 'Ціна', num: p => p.price,
      sort: [{ id: 'desc', label: 'Від дорожчих до дешевших', key: p => p.price, dir: -1 }, { id: 'asc', label: 'Від дешевших до дорожчих', key: p => p.price, dir: 1 }] },
    old: { label: 'Стара ціна', num: p => p.old,
      sort: [{ id: 'disc', label: 'Найбільша знижка спершу', key: disc, dir: -1 }, { id: 'desc', label: 'Від дорожчих до дешевших', key: p => p.old, dir: -1 }, { id: 'asc', label: 'Від дешевших до дорожчих', key: p => p.old, dir: 1 }] },
    stock: { label: 'Наявність', vals: p => [p.stock ? 'В наявності' : 'Немає в наявності'], valsLabel: 'Показати', noSearch: true,
      sort: [{ id: 'in', label: 'Спершу в наявності', key: p => +!p.stock, dir: 1 }, { id: 'out', label: 'Спершу відсутні', key: p => +!!p.stock, dir: 1 }] },
    flags: { label: 'Позначки', vals: p => { const a = FLAGS.filter(f => f[1](p)).map(f => f[0]); return a.length ? a : ['Без позначок']; }, valsLabel: 'Показати товари з позначкою', noSearch: true, fixed: [...FLAGS.map(f => f[0]), 'Без позначок'],
      sort: [{ id: 'sale', label: 'Спершу зі знижкою', key: p => +!(p.old > p.price), dir: 1 }, { id: 'hit', label: 'Спершу хіти', key: p => +!p.hit, dir: 1 }, { id: 'new', label: 'Спершу новинки', key: p => +!p.isNew, dir: 1 }] },
  };
  S.cf = {}; S.sort = null;
  function colPass(p, except) {
    for (const k in S.cf) {
      if (k === except) continue; const f = S.cf[k], c = COLS[k];
      if (f.text && !c.text(p).toLowerCase().includes(f.text.toLowerCase())) return false;
      if (f.vals && !c.vals(p).some(v => f.vals.has(v))) return false;
      if (f.min != null || f.max != null) { const v = c.num(p); if (v == null || v === '' || (f.min != null && v < f.min) || (f.max != null && v > f.max)) return false; }
    }
    return true;
  }
  const fmtN = n => money(n) + ' ₴';
  function cfSummary(k) {
    const f = S.cf[k], c = COLS[k], parts = [];
    if (f.text) parts.push(`«${f.text}»`);
    if (f.vals) { const a = [...f.vals]; parts.push(a.slice(0, 2).join(', ') + (a.length > 2 ? ` +${a.length - 2}` : '')); }
    if (f.min != null && f.max != null) parts.push(`${fmtN(f.min)} – ${fmtN(f.max)}`); else if (f.min != null) parts.push(`від ${fmtN(f.min)}`); else if (f.max != null) parts.push(`до ${fmtN(f.max)}`);
    return `${c.label}: ${parts.join(' · ')}`;
  }
  function renderColState() {
    $$('[data-col]').forEach(b => {
      const k = b.dataset.col, sorted = S.sort?.col === k; b.classList.toggle('is-f', !!S.cf[k]); b.classList.toggle('is-s', sorted);
      const o = sorted && COLS[k].sort.find(x => x.id === S.sort.id);
      b.querySelector('.th-sort').textContent = o ? (o.dir < 0 ? '↓' : '↑') : '';
      b.setAttribute('aria-label', `${COLS[k].label}: сортування і фільтр${S.cf[k] ? ' (фільтр увімкнено)' : ''}${o ? ', ' + o.label.toLowerCase() : ''}`);
    });
    const chips = Object.keys(S.cf).map(k => `<span class="fchip">${esc(cfSummary(k))}<button type="button" data-cf-clear="${k}" aria-label="Прибрати фільтр «${esc(COLS[k].label)}»">×</button></span>`);
    if (S.sort) { const o = COLS[S.sort.col].sort.find(x => x.id === S.sort.id); chips.push(`<span class="fchip sort">⇅ ${esc(COLS[S.sort.col].label)}: ${esc(o.label.toLowerCase())}<button type="button" data-sort-clear aria-label="Скасувати сортування">×</button></span>`); }
    const el = $('[data-fchips]'); el.hidden = !chips.length;
    el.innerHTML = chips.join('') + (chips.length > 1 ? '<button type="button" class="link" data-cf-all>Скинути все</button>' : '');
  }
  let CM = null; // open menu: { k, btn, el }
  function closeCM(focus) { if (!CM) return; CM.el.remove(); CM.btn.setAttribute('aria-expanded', 'false'); if (focus) CM.btn.focus(); CM = null; }
  function placeCM() {
    if (!CM) return; const r = CM.btn.getBoundingClientRect(), el = CM.el, w = el.offsetWidth, vw = innerWidth, vh = innerHeight;
    const left = Math.max(8, Math.min(r.left, vw - w - 8)); let top = r.bottom + 6;
    el.style.maxHeight = ''; const h = el.offsetHeight;
    if (top + h > vh - 8 && r.top - 6 - h > 8) top = r.top - 6 - h; else if (top + h > vh - 8) el.style.maxHeight = Math.max(200, vh - top - 8) + 'px';
    el.style.left = left + 'px'; el.style.top = top + 'px';
  }
  function openCM(btn) {
    const k = btn.dataset.col; if (CM?.k === k) return closeCM(true); closeCM();
    const c = COLS[k], f = S.cf[k] || {}; let h = '';
    if (c.sort?.length) h += `<div class="cm-sec"><div class="cm-t">Сортування</div>${c.sort.map(o => `<button type="button" class="cm-sort${S.sort?.col === k && S.sort.id === o.id ? ' is-on' : ''}" data-cm-sort="${o.id}"><span aria-hidden="true">${o.dir < 0 ? '↓' : '↑'}</span>${esc(o.label)}</button>`).join('')}</div>`;
    if (c.text) h += `<div class="cm-sec"><label class="cm-t" for="cm-text">${esc(c.textLabel)}</label><input class="inp" id="cm-text" type="search" data-cm-text value="${esc(f.text || '')}" placeholder="Наприклад: кава"></div>`;
    if (c.num) {
      const nums = filtered(k).map(c.num).filter(v => v != null && v !== ''); const lo = nums.length ? Math.min(...nums) : null, hi = nums.length ? Math.max(...nums) : null;
      h += `<div class="cm-sec"><div class="cm-t">Діапазон, ₴</div><div class="cm-range"><input class="inp" type="number" min="0" step="any" inputmode="decimal" data-cm-min value="${f.min ?? ''}" placeholder="${lo != null ? 'від ' + money(lo) : 'від'}" aria-label="Від"><span>–</span><input class="inp" type="number" min="0" step="any" inputmode="decimal" data-cm-max value="${f.max ?? ''}" placeholder="${hi != null ? 'до ' + money(hi) : 'до'}" aria-label="До"></div></div>`;
    }
    if (c.vals) {
      const cnt = new Map(); filtered(k).forEach(p => c.vals(p).forEach(v => cnt.set(v, (cnt.get(v) || 0) + 1)));
      let vals = c.fixed ? [...c.fixed] : [...cnt.keys()].sort(coll.compare); (f.vals ? [...f.vals] : []).forEach(v => { if (!vals.includes(v)) vals.push(v); });
      const on = v => !f.vals || f.vals.has(v);
      h += `<div class="cm-sec"><div class="cm-t">${esc(c.valsLabel)}</div>${!c.noSearch && vals.length > 8 ? '<input class="inp cm-find" type="search" data-cm-find placeholder="Пошук…" aria-label="Пошук у списку">' : ''}
        <label class="cm-v all"><input type="checkbox" data-cm-all ${vals.every(on) ? 'checked' : ''}><span>Виділити все</span></label>
        <div class="cm-list">${vals.map(v => `<label class="cm-v"><input type="checkbox" data-cm-v value="${esc(v)}" ${on(v) ? 'checked' : ''}><span>${esc(v)}</span><em>${cnt.get(v) || 0}</em></label>`).join('')}</div></div>`;
    }
    h += `<div class="cm-foot"><button type="button" class="btn sm ghost" data-cm-reset>Скинути</button><button type="button" class="btn sm primary" data-cm-apply>Застосувати</button></div>`;
    const el = document.createElement('div'); el.className = 'cm'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `${c.label}: сортування і фільтр`); el.innerHTML = h;
    document.body.appendChild(el); CM = { k, btn, el }; btn.setAttribute('aria-expanded', 'true'); placeCM(); syncAll();
    (el.querySelector('[data-cm-text],[data-cm-min],[data-cm-find]') || el.querySelector('button')).focus({ preventScroll: true });
  }
  function syncAll() {
    if (!CM) return; const all = CM.el.querySelector('[data-cm-all]'); if (!all) return; const bx = [...CM.el.querySelectorAll('[data-cm-v]')];
    const vis = bx.filter(b => !b.closest('.cm-v').hidden), n = vis.filter(b => b.checked).length; // «select all» follows the visible (searched) items
    all.checked = vis.length > 0 && n === vis.length; all.indeterminate = n > 0 && n < vis.length; all.disabled = !vis.length;
    all.nextElementSibling.textContent = vis.length < bx.length ? `Виділити знайдені (${vis.length})` : 'Виділити все';
    CM.el.querySelector('[data-cm-apply]').disabled = !bx.some(b => b.checked);
  }
  function applyCM() {
    const { k, el } = CM, c = COLS[k], f = {};
    const t = el.querySelector('[data-cm-text]')?.value.trim(); if (t) f.text = t;
    const num = s => { const v = el.querySelector(s)?.value; return v === '' || v == null ? null : parseFloat(v); };
    if (c.num) { let lo = num('[data-cm-min]'), hi = num('[data-cm-max]'); if (lo != null && hi != null && lo > hi) [lo, hi] = [hi, lo]; if (lo != null) f.min = lo; if (hi != null) f.max = hi; }
    if (c.vals) { const bx = [...el.querySelectorAll('[data-cm-v]')]; if (bx.some(b => !b.checked)) f.vals = new Set(bx.filter(b => b.checked).map(b => b.value)); }
    if (Object.keys(f).length) S.cf[k] = f; else delete S.cf[k];
    closeCM(true); S.page = 1; render();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-col]'); if (b) return openCM(b);
    if (CM && CM.el.contains(e.target)) {
      const so = e.target.closest('[data-cm-sort]'); if (so) { const id = so.dataset.cmSort; S.sort = S.sort?.col === CM.k && S.sort.id === id ? null : { col: CM.k, id }; closeCM(true); S.page = 1; return render(); }
      if (e.target.closest('[data-cm-apply]')) return applyCM();
      if (e.target.closest('[data-cm-reset]')) { delete S.cf[CM.k]; if (S.sort?.col === CM.k) S.sort = null; closeCM(true); S.page = 1; return render(); }
      return;
    }
    const cc = e.target.closest('[data-cf-clear]'); if (cc) { delete S.cf[cc.dataset.cfClear]; S.page = 1; return render(); }
    if (e.target.closest('[data-sort-clear]')) { S.sort = null; return render(); }
    if (e.target.closest('[data-cf-all]')) { S.cf = {}; S.sort = null; S.page = 1; return render(); }
  });
  document.addEventListener('pointerdown', e => { if (CM && !CM.el.contains(e.target) && !CM.btn.contains(e.target)) closeCM(); });
  document.addEventListener('change', e => {
    if (!CM || !CM.el.contains(e.target)) return;
    if (e.target.matches('[data-cm-all]')) CM.el.querySelectorAll('[data-cm-v]').forEach(b => { if (!b.closest('.cm-v').hidden) b.checked = e.target.checked; });
    syncAll();
  });
  document.addEventListener('input', e => {
    if (!CM || !e.target.matches('[data-cm-find]')) return; const q = e.target.value.trim().toLowerCase();
    CM.el.querySelectorAll('.cm-list .cm-v').forEach(l => { l.hidden = !!q && !l.querySelector('span').textContent.toLowerCase().includes(q); }); syncAll();
  });
  document.addEventListener('keydown', e => {
    if (!CM) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeCM(true); }
    else if (e.key === 'Enter' && e.target.matches('input.inp:not([data-cm-find])')) { e.preventDefault(); applyCM(); }
    else if (e.key === 'Tab') { const f = [...CM.el.querySelectorAll('button:not([disabled]),input')].filter(x => x.offsetParent); if (!f.length) return; if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } }
  }, true);
  addEventListener('resize', placeCM); addEventListener('scroll', e => { if (CM && !CM.el.contains(e.target)) placeCM(); }, true);
  function thumbOf(p) { const f = (p.img || [])[0]; if (!f) return ''; const pend = S.pending.files.get(`src/static/img/p/${f}-s.webp`); return pend ? pend.url : IMG(f + '-s.webp'); }
  function render() {
    const list = view(); const pages = Math.max(1, Math.ceil(list.length / S.perPage)); S.page = Math.min(S.page, pages);
    const slice = list.slice((S.page - 1) * S.perPage, S.page * S.perPage);
    $('[data-rows]').innerHTML = slice.map(p => `<tr data-id="${p.id}" class="${S.pending.upsert.has(p.id) ? 'is-changed' : ''} ${p.stock ? '' : 'is-oos'}">
      <td><input type="checkbox" data-chk="${p.id}" ${S.sel.has(p.id) ? 'checked' : ''} aria-label="Виділити"></td>
      <td>${thumbOf(p) ? `<img src="${thumbOf(p)}" alt="" loading="lazy">` : '<div style="width:44px;height:44px;border-radius:6px;background:var(--cream)"></div>'}</td>
      <td><div class="t-name" data-edit="${p.id}">${esc(p.name)}</div><div class="t-sub">${esc([p.brand, p.sku, 'ID ' + p.id].filter(Boolean).join(' · '))}</div></td>
      <td class="small">${esc(leafName(p))}</td>
      <td><input class="num" type="number" min="0" step="0.01" value="${p.price ?? ''}" data-inline="price" aria-label="Ціна"></td>
      <td><input class="num" type="number" min="0" step="0.01" value="${p.old ?? ''}" data-inline="old" placeholder="—" aria-label="Стара ціна"></td>
      <td><label class="sw"><input type="checkbox" data-inline="stock" ${p.stock ? 'checked' : ''}><span></span></label></td>
      <td>${p.old > p.price ? '<span class="tag sale">%</span>' : ''}${p.hit ? '<span class="tag hit">Хіт</span>' : ''}${p.isNew ? '<span class="tag new">Новинка</span>' : ''}${(p.img || []).length ? '' : '<span class="tag">без фото</span>'}</td>
      <td style="white-space:nowrap"><button class="icon-act" data-edit="${p.id}" title="Редагувати">✎</button><a class="icon-act" href="${SITE_BASE}${String(p.path).replace(/^\//, '')}" target="_blank" rel="noopener" title="На сайті">↗</a></td></tr>`).join('') || `<tr><td colspan="9" style="text-align:center;padding:40px" class="muted">Нічого не знайдено</td></tr>`;
    const pg = []; for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - S.page) <= 2) pg.push(i); else if (pg[pg.length - 1] !== '…') pg.push('…');
    $('[data-pager]').innerHTML = `<span class="muted">Знайдено: ${list.length}</span><div class="pages">${pg.map(i => i === '…' ? '<span style="padding:6px">…</span>' : `<button data-page="${i}" class="${i === S.page ? 'is-on' : ''}">${i}</button>`).join('')}</div>`;
    $('[data-chk-all]').checked = slice.length && slice.every(p => S.sel.has(p.id));
    renderColState(); updateBulk();
  }
  function updateBulk() { $('[data-bulk]').hidden = !S.sel.size; $('[data-bulk-n]').textContent = `Виділено: ${S.sel.size}`; }
  function fillFilters() {
    $('[data-f-cat]').innerHTML = '<option value="">Усі категорії</option>' + CAT_LIST.map(c => `<option value="${c.path}">${'— '.repeat(c.depth)}${esc(c.name)}</option>`).join('');
    const brands = [...new Set(S.products.map(p => p.brand).filter(Boolean))].sort(); $('#brands').innerHTML = brands.map(b => `<option value="${esc(b)}">`).join('');
  }
  function renderCats() {
    const list = merged(); const cnt = new Map(); list.forEach(p => catsOf(p).forEach(c => cnt.set(c, (cnt.get(c) || 0) + 1)));
    const inS = new Map(); list.filter(p => p.stock).forEach(p => catsOf(p).forEach(c => inS.set(c, (inS.get(c) || 0) + 1)));
    $('[data-cat-tree]').innerHTML = CAT_LIST.map(c => `<div class="row d${c.depth}"><a href="${SITE_BASE}${c.path.replace(/^\//, '')}" target="_blank" rel="noopener">${esc(c.name)}</a><span class="muted">${inS.get(c.path) || 0} у наявності / ${cnt.get(c.path) || 0} всього · <button class="btn sm ghost" data-goto-cat="${c.path}">Товари</button></span></div>`).join('');
  }

  /* ---------------- editor ---------------- */
  const translit = s => { const m = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ё: 'e', ъ: '' }; return s.toLowerCase().replace(/[а-яіїєґыэёъ]/g, c => m[c] ?? c).replace(/['’ʼ`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90); };
  let ED = null; // working copy
  function openEditor(id) {
    const isNew = id == null;
    const base = isNew ? { id: Math.max(0, ...merged().map(p => p.id)) + 1, path: '', name: '', price: null, old: null, stock: true, sku: '', crumbs: [], listed: [], images: [], img: [], desc: '', feats: {}, brand: '', hit: false, isNew: true, rank: 0, _new: true } : structuredClone(cur(id));
    ED = base; const f = $('[data-form]');
    $('[data-ed-title]').textContent = isNew ? 'Новий товар' : 'Редагування товару';
    $('[data-ed-view]').hidden = isNew; $('[data-ed-view]').href = SITE_BASE + String(base.path).replace(/^\//, '');
    $('[data-delete]').hidden = isNew;
    for (const k of ['name', 'brand', 'sku', 'price', 'old', 'path', 'rank', 'seoTitle', 'seoDesc']) f.elements[k].value = base[k] ?? '';
    for (const k of ['stock', 'hit', 'isNew']) f.elements[k].checked = !!base[k];
    $('[data-desc]').innerHTML = base.desc || ''; $('[data-desc-src]').hidden = true; $('[data-desc]').hidden = false;
    const cs = catsOf(base);
    $('[data-cat-pick]').innerHTML = CAT_LIST.map(c => `<label class="d${c.depth}"><input type="checkbox" value="${c.path}" ${cs.has(c.path) ? 'checked' : ''}>${esc(c.name)}</label>`).join('');
    const feats = { ...(base.feats || {}) }; const ospl = (feats['Особливості'] || '').split(',').map(s => s.trim()).filter(Boolean); delete feats['Особливості'];
    $('[data-presets]').innerHTML = `<span class="small muted" style="align-self:center">Особливості (фільтри на сайті):</span>` + [...new Set([...PRESETS, ...ospl])].map(x => `<label class="chip"><input type="checkbox" value="${esc(x)}" ${ospl.includes(x) ? 'checked' : ''}>${esc(x)}</label>`).join('');
    $('[data-feats]').innerHTML = ''; Object.entries(feats).forEach(([k, v]) => addFeat(k, v)); if (!Object.keys(feats).length) addFeat('Країна виробництва', '');
    renderPhotos(); $('[data-editor]').hidden = false; document.body.style.overflow = 'hidden'; setTimeout(() => f.elements.name.focus(), 50);
  }
  function closeEditor() { $('[data-editor]').hidden = true; document.body.style.overflow = ''; ED = null; }
  function addFeat(k = '', v = '') { $('[data-feats]').insertAdjacentHTML('beforeend', `<div class="feat-row"><input class="inp" placeholder="Назва, напр. Вага, г" value="${esc(k)}"><input class="inp" placeholder="Значення" value="${esc(v)}"><button type="button" class="icon-act" data-rm-feat title="Видалити">✕</button></div>`); }
  function photoUrl(name) { const p = S.pending.files.get(`src/static/img/p/${name}-l.webp`); return p ? p.url : IMG(name + '-l.webp'); }
  function renderPhotos() {
    $('[data-photos]').innerHTML = (ED.img || []).map((n, i) => `<div class="photo${S.pending.files.has(`src/static/img/p/${n}-l.webp`) ? ' new' : ''}" draggable="true" data-ph="${i}"><img src="${photoUrl(n)}" alt=""><div class="ph-act">${i ? `<button type="button" data-ph-main="${i}" title="Зробити головним">★</button>` : ''}<button type="button" data-ph-rm="${i}" title="Видалити фото">✕</button></div></div>`).join('');
  }
  async function resize(file, size, q = .82) {
    const bmp = await createImageBitmap(file); const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); const s = Math.min(size / bmp.width, size / bmp.height); const w = bmp.width * s, h = bmp.height * s; x.imageSmoothingQuality = 'high'; x.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h);
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', q)); const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { content: btoa(bin), url: URL.createObjectURL(blob) };
  }
  async function addPhotos(files) {
    busy('Обробка фото…');
    for (const f of files) { if (!f.type.startsWith('image/')) continue; const name = `${ED.id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      try { S.pending.files.set(`src/static/img/p/${name}-l.webp`, await resize(f, 720)); S.pending.files.set(`src/static/img/p/${name}-s.webp`, await resize(f, 360, .8)); ED.img = [...(ED.img || []), name]; } catch (e) { toast('Не вдалося обробити ' + f.name, true); } }
    busy(false); renderPhotos();
  }
  function sanitize(html) {
    const d = document.createElement('div'); d.innerHTML = html; const ok = new Set(['P', 'BR', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'H2', 'H3', 'H4', 'A', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH']);
    const clean = n => [...n.childNodes].forEach(c => { if (c.nodeType === 1) { if (!ok.has(c.tagName)) { clean(c); c.replaceWith(...c.childNodes); return; } [...c.attributes].forEach(a => { if (!(c.tagName === 'A' && a.name === 'href') || /^\s*javascript:/i.test(a.value)) c.removeAttribute(a.name); }); clean(c); } else if (c.nodeType === 8) c.remove(); });
    clean(d); return d.innerHTML.replace(/<p>(\s|<br>)*<\/p>/g, '').trim();
  }
  function saveEditor(e) {
    e.preventDefault(); const f = $('[data-form]');
    const name = f.elements.name.value.trim(); const price = parseFloat(f.elements.price.value);
    if (!name) { f.elements.name.focus(); return toast('Вкажіть назву товару', true); }
    if (!(price >= 0)) { f.elements.price.focus(); return toast('Вкажіть ціну', true); }
    const p = ED; p.name = name; p.price = price; const old = parseFloat(f.elements.old.value); p.old = old > price ? old : null;
    p.brand = f.elements.brand.value.trim(); p.sku = f.elements.sku.value.trim(); p.rank = f.elements.rank.value === '' ? (p.rank ?? 0) : +f.elements.rank.value;
    p.stock = f.elements.stock.checked; p.hit = f.elements.hit.checked; p.isNew = f.elements.isNew.checked;
    p.seoTitle = f.elements.seoTitle.value.trim() || undefined; p.seoDesc = f.elements.seoDesc.value.trim() || undefined;
    p.desc = sanitize($('[data-desc-src]').hidden ? $('[data-desc]').innerHTML : $('[data-desc-src]').value);
    const feats = {}; $$('[data-feats] .feat-row').forEach(r => { const [k, v] = $$('input', r).map(i => i.value.trim()); if (k && v) feats[k] = v; });
    const os = $$('[data-presets] input:checked').map(i => i.value); if (os.length) feats['Особливості'] = os.join(', ');
    if (p.brand) feats['Бренд'] = p.brand; else delete feats['Бренд'];
    p.feats = feats;
    const chosen = $$('[data-cat-pick] input:checked').map(i => i.value);
    if (!chosen.length) return toast('Оберіть хоча б одну категорію', true);
    p.listed = chosen; const deepest = chosen.filter(c => !['/aktsii/', '/podarunkovi-sertyfikaty/'].includes(c)).sort((a, b) => CAT_BY.get(b).depth - CAT_BY.get(a).depth)[0] || chosen[0]; p.crumbs = trailOf(deepest);
    let path = f.elements.path.value.trim(); if (!path) path = '/' + translit(name) + '/'; if (!path.startsWith('/')) path = '/' + path; if (!path.endsWith('/')) path += '/';
    const clash = merged().find(x => x.path === path && x.id !== p.id) || CAT_BY.has(path) || Object.values(S.brands).includes(path);
    if (clash) { if (p._new) path = path.replace(/\/$/, '') + '-' + p.id + '/'; else return toast('Така адреса сторінки вже зайнята', true); }
    p.path = path;
    if (p.brand && !S.brands[p.brand]) { let bp = '/' + translit(p.brand) + '/'; if (CAT_BY.has(bp) || merged().some(x => x.path === bp)) bp = '/brand-' + translit(p.brand) + '/'; S.brands[p.brand] = bp; S.pending.extra.set('brands', true); }
    delete p._new; stage(p); closeEditor(); render(); renderCats(); toast('Збережено. Натисніть «Опублікувати», щоб оновити сайт.');
  }
  function deleteProduct(id) {
    const p = cur(id); if (!confirm(`Видалити «${p.name}»? Сторінка товару зникне з сайту після публікації.`)) return;
    if (S.byId.has(id)) S.pending.del.add(id); S.pending.upsert.delete(id); (p.img || []).forEach(n => { ['s', 'l'].forEach(s => { const k = `src/static/img/p/${n}-${s}.webp`; if (S.pending.files.has(k)) S.pending.files.delete(k); }); });
    S.sel.delete(id); updatePending(); closeEditor(); render(); renderCats();
  }

  /* ---------------- publish ---------------- */
  async function publish() {
    const n = S.pending.upsert.size + S.pending.del.size + S.pending.extra.size; if (!n) return;
    if (!connected()) $('[data-connect-submit]').textContent = 'Підключити й опублікувати';
    try { await needConnect(); } catch { return; }
    busy('Публікуємо зміни…');
    try {
      // rebase pending changes on the latest data (someone may have published meanwhile)
      const latest = JSON.parse(await getFile('data/products.json')); const map = new Map(latest.map(p => [p.id, p]));
      for (const id of S.pending.del) map.delete(id);
      for (const [id, p] of S.pending.upsert) map.set(id, p);
      const list = [...map.values()].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
      const files = new Map();
      // removed images of deleted/edited products are kept in the repo history only
      const usedNow = new Set(list.flatMap(p => p.img || []));
      for (const id of S.pending.del) (S.byId.get(id)?.img || []).forEach(nm => { if (!usedNow.has(nm)) { files.set(`src/static/img/p/${nm}-s.webp`, null); files.set(`src/static/img/p/${nm}-l.webp`, null); } });
      for (const [id, p] of S.pending.upsert) { const before = S.byId.get(id); (before?.img || []).filter(nm => !(p.img || []).includes(nm) && !usedNow.has(nm)).forEach(nm => { files.set(`src/static/img/p/${nm}-s.webp`, null); files.set(`src/static/img/p/${nm}-l.webp`, null); }); }
      for (const [path, f] of S.pending.files) if ([...usedNow].some(nm => path.includes(`/${nm}-`))) files.set(path, { content: f.content });
      files.set('data/products.json', { content: b64(JSON.stringify(list)) });
      if (S.pending.extra.has('brands')) files.set('data/brands.json', { content: b64(JSON.stringify(S.brands, null, 1)) });
      if (S.pending.extra.has('endpoint') || S.pending.extra.has('events')) { if (!S.pending.extra.has('endpoint')) S.pending.extra.set('endpoint', ((await getFile('src/static/js/config.js')).match(/LEAD_ENDPOINT:\s*'([^']*)'/) || [])[1] || ''); const cfgJs = await getFile('src/static/js/config.js'); const ep = S.pending.extra.get('endpoint').replace(/'/g, ''); let js = cfgJs.replace(/LEAD_ENDPOINT:\s*'[^']*'/, `LEAD_ENDPOINT: '${ep}'`);
        // Google Apps Script does not answer CORS preflight: send leads as text/plain there
        if (S.pending.extra.has('events')) js = js.replace(/EVENTS:\s*(true|false)/, `EVENTS: ${S.pending.extra.get('events') ? 'true' : 'false'}`);
        js = js.replace(/LEAD_HEADERS:\s*\{[^}]*\}/, `LEAD_HEADERS: { 'Content-Type': '${/script\.google(usercontent)?\.com/.test(ep) ? 'text/plain;charset=utf-8' : 'application/json'}' }`);
        files.set('src/static/js/config.js', { content: b64(js) }); }
      const parts = []; if (S.pending.upsert.size) parts.push(`оновлено ${S.pending.upsert.size}`); if (S.pending.del.size) parts.push(`видалено ${S.pending.del.size}`);
      const sha = await commit(files, `Адмінпанель: товари — ${parts.join(', ') || 'налаштування'}`);
      S.pending = { upsert: new Map(), del: new Set(), files: new Map(), extra: new Map() }; updatePending();
      await load();
      toast(`Опубліковано (${sha.slice(0, 7)}). Сайт оновиться за 2–5 хвилин.`);
    } catch (e) { toast('Помилка публікації: ' + e.message, true); }
    busy(false);
  }

  /* ---------------- CSV ---------------- */
  function exportCSV() {
    const rows = [['id', 'sku', 'name', 'price', 'old_price', 'in_stock']].concat(merged().map(p => [p.id, p.sku || '', p.name, p.price ?? '', p.old ?? '', p.stock ? 1 : 0]));
    download('amici-prices.csv', '﻿' + rows.map(r => r.map(v => /[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(';')).join('\n'), 'text/csv');
  }
  function parseCSV(t) { const sep = (t.split('\n')[0].match(/;/g) || []).length >= (t.split('\n')[0].match(/,/g) || []).length ? ';' : ','; const rows = []; let row = [], cell = '', q = false; for (let i = 0; i < t.length; i++) { const ch = t[i]; if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; } else if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; } if (cell || row.length) { row.push(cell); rows.push(row); } return rows; }
  async function importCSV(file) {
    const rows = parseCSV((await file.text()).replace(/^﻿/, '')); const h = rows.shift().map(x => x.trim().toLowerCase()); const ix = k => h.indexOf(k);
    let upd = 0, miss = 0; const bySku = new Map(merged().filter(p => p.sku).map(p => [p.sku, p]));
    for (const r of rows) { if (!r.join('').trim()) continue; const p0 = (ix('id') >= 0 && cur(+r[ix('id')])) || (ix('sku') >= 0 && bySku.get(r[ix('sku')]?.trim())); if (!p0) { miss++; continue; } const p = structuredClone(p0); let ch = false;
      const num = v => parseFloat(String(v).replace(',', '.').replace(/\s/g, ''));
      if (ix('price') >= 0 && r[ix('price')] !== '' && num(r[ix('price')]) !== p.price) { p.price = num(r[ix('price')]); ch = true; }
      if (ix('old_price') >= 0) { const o = r[ix('old_price')] === '' ? null : num(r[ix('old_price')]); const nv = o > p.price ? o : null; if (nv !== (p.old || null)) { p.old = nv; ch = true; } }
      if (ix('in_stock') >= 0 && r[ix('in_stock')] !== '') { const s = /^(1|так|yes|true|\+)$/i.test(r[ix('in_stock')].trim()); if (s !== !!p.stock) { p.stock = s; ch = true; } }
      if (ch) { stage(p); upd++; } }
    $('[data-import-res]').textContent = `Оновлено: ${upd}. Не знайдено: ${miss}. Перевірте зміни та натисніть «Опублікувати».`; render();
  }
  function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  /* ---------------- ui helpers ---------------- */
  function show(v) { $$('[data-view]').forEach(x => x.hidden = x.dataset.view !== v); }
  function busy(t) { $('[data-busy]').hidden = !t; if (t) $('[data-busy-text]').textContent = t; }
  let tt; function toast(m, err) { const t = $('[data-toast]'); t.textContent = m; t.classList.toggle('err', !!err); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4200); }

  /* ---------------- events ---------------- */
  $('[data-login]').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; const cfg = { token: f.token.value.trim(), owner: f.owner.value.trim(), repo: f.repo.value.trim(), branch: f.branch.value.trim() };
    const prev = S.cfg; S.cfg = cfg; const btn = $('[data-connect-submit]'); btn.disabled = true;
    try { await resolveBranch(); await headSha(); localStorage.setItem('amici.admin', JSON.stringify(S.cfg)); updateConn(); closeConnect(true); }
    catch (err) { S.cfg = prev; const er = $('[data-login-err]'); er.hidden = false; er.textContent = 'Не вдалося підключитися: ' + err.message + '. Перевірте ключ і назву репозиторію.'; }
    btn.disabled = false;
  });
  $('[data-connect-close]').addEventListener('click', () => closeConnect(false));
  $('[data-connect]').addEventListener('click', e => { if (e.target === e.currentTarget) closeConnect(false); });
  $('[data-connect-open]').addEventListener('click', () => { $('[data-connect-submit]').textContent = 'Підключити'; needConnect().then(() => { toast('GitHub підключено'); load(); }).catch(() => {}); });
  $('[data-logout]').addEventListener('click', () => { if (!confirm('Відключити GitHub на цьому пристрої? Для наступної публікації знадобиться ключ.')) return; localStorage.removeItem('amici.admin'); S.cfg = null; updateConn(); toast('GitHub відключено'); });
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => { $$('[data-tab]').forEach(x => x.classList.toggle('is-active', x === b)); $$('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== b.dataset.tab); $('[data-title]').textContent = b.textContent.replace(/\d+/g, '').trim(); document.dispatchEvent(new CustomEvent('admin:tab', { detail: b.dataset.tab })); }));
  ['[data-q]', '[data-f-cat]', '[data-f-stock]', '[data-f-flag]'].forEach(s => $(s).addEventListener('input', () => { S.page = 1; render(); }));
  $('[data-new]').addEventListener('click', () => openEditor(null));
  document.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]'); if (ed) return openEditor(+ed.dataset.edit);
    const pg = e.target.closest('[data-page]'); if (pg) { S.page = +pg.dataset.page; render(); scrollTo(0, 0); }
    if (e.target.closest('[data-close-editor]')) closeEditor();
    if (e.target.closest('[data-add-feat]')) addFeat();
    const rf = e.target.closest('[data-rm-feat]'); if (rf) rf.parentElement.remove();
    const pm = e.target.closest('[data-ph-main]'); if (pm) { const i = +pm.dataset.phMain; ED.img.unshift(ED.img.splice(i, 1)[0]); renderPhotos(); }
    const pr = e.target.closest('[data-ph-rm]'); if (pr) { ED.img.splice(+pr.dataset.phRm, 1); renderPhotos(); }
    const gc = e.target.closest('[data-goto-cat]'); if (gc) { $('[data-tab="products"]').click(); $('[data-f-cat]').value = gc.dataset.gotoCat; S.cf = {}; S.page = 1; render(); }
    const ba = e.target.closest('[data-bulk-act]'); if (ba) bulk(ba.dataset.bulkAct);
  });
  $('[data-delete]').addEventListener('click', () => deleteProduct(ED.id));
  $('[data-form]').addEventListener('submit', saveEditor);
  $('[data-rows]').addEventListener('change', e => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return; const id = +tr.dataset.id;
    if (e.target.matches('[data-chk]')) { e.target.checked ? S.sel.add(id) : S.sel.delete(id); updateBulk(); return; }
    const k = e.target.dataset.inline; if (!k) return; const p = structuredClone(cur(id));
    if (k === 'stock') p.stock = e.target.checked; else if (k === 'price') { const v = parseFloat(e.target.value); if (!(v >= 0)) return render(); p.price = v; if (p.old && p.old <= v) p.old = null; } else if (k === 'old') { const v = parseFloat(e.target.value); p.old = v > p.price ? v : null; }
    stage(p); render();
  });
  $('[data-chk-all]').addEventListener('change', e => { const list = view().slice((S.page - 1) * S.perPage, S.page * S.perPage); list.forEach(p => e.target.checked ? S.sel.add(p.id) : S.sel.delete(p.id)); render(); });
  function bulk(act) {
    if (act === 'clear') { S.sel.clear(); return render(); }
    if (act === 'delete') { if (!confirm(`Видалити ${S.sel.size} товарів?`)) return; S.sel.forEach(id => { if (S.byId.has(id)) S.pending.del.add(id); S.pending.upsert.delete(id); }); S.sel.clear(); updatePending(); return render(); }
    S.sel.forEach(id => { const p = structuredClone(cur(id)); if (act === 'stock1') p.stock = true; if (act === 'stock0') p.stock = false; if (act === 'hit') p.hit = !p.hit; if (act === 'new') p.isNew = !p.isNew; stage(p); });
    render(); toast('Готово. Не забудьте опублікувати зміни.');
  }
  $('[data-publish]').addEventListener('click', publish);
  $('[data-discard]').addEventListener('click', () => { if (!confirm('Скасувати всі неопубліковані зміни?')) return; S.pending = { upsert: new Map(), del: new Set(), files: new Map(), extra: new Map() }; updatePending(); render(); renderCats(); });
  // photos
  const drop = $('[data-drop]'); $('[data-file]').addEventListener('change', e => { addPhotos([...e.target.files]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('is-over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('is-over'); }));
  drop.addEventListener('drop', e => addPhotos([...e.dataTransfer.files]));
  let dragI = null; const ph = $('[data-photos]');
  ph.addEventListener('dragstart', e => { const el = e.target.closest('[data-ph]'); if (el) { dragI = +el.dataset.ph; el.classList.add('dragging'); } });
  ph.addEventListener('dragover', e => e.preventDefault());
  ph.addEventListener('drop', e => { e.preventDefault(); const el = e.target.closest('[data-ph]'); if (el && dragI != null) { const to = +el.dataset.ph; ED.img.splice(to, 0, ED.img.splice(dragI, 1)[0]); renderPhotos(); } dragI = null; });
  // rich text
  $('.rte-bar').addEventListener('click', e => {
    const b = e.target.closest('[data-cmd]'); if (!b) return; const c = b.dataset.cmd; const area = $('[data-desc]'), src = $('[data-desc-src]');
    if (c === 'html') { if (src.hidden) { src.value = area.innerHTML; src.hidden = false; area.hidden = true; } else { area.innerHTML = sanitize(src.value); src.hidden = true; area.hidden = false; } return; }
    area.focus(); if (c === 'h3' || c === 'p') document.execCommand('formatBlock', false, c); else document.execCommand(c, false, null);
  });
  // CSV / JSON
  $('[data-export-csv]').addEventListener('click', exportCSV);
  $('[data-import-csv]').addEventListener('change', e => e.target.files[0] && importCSV(e.target.files[0]));
  $('[data-export-json]').addEventListener('click', () => download('products.json', JSON.stringify(merged(), null, 1), 'application/json'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('[data-connect]').hidden) return closeConnect(false); if (e.key === 'Escape' && !$('[data-editor]').hidden) closeEditor(); if ((e.ctrlKey || e.metaKey) && e.key === 's' && !$('[data-editor]').hidden) { e.preventDefault(); $('[data-form]').requestSubmit(); } });


  /* ---------------- shared with crm.js ---------------- */
  window.AdminCore = {
    $, $$, esc, money, toast, busy, download, parseCSV, SITE_BASE, IMG, S, cur, merged, stage, render, renderCats, thumbOf, leafName, catsOf, openEditor, updatePending, getFile, connected,
    cats: () => CAT_LIST, catBy: path => CAT_BY.get(path),
    gotoProducts(o = {}) { $('[data-tab="products"]').click(); $('[data-q]').value = o.q || ''; $('[data-f-cat]').value = o.cat || ''; $('[data-f-stock]').value = o.stock ?? ''; $('[data-f-flag]').value = o.flag || ''; S.cf = {}; S.sort = null; S.page = 1; render(); scrollTo(0, 0); },
  };

  /* ---------------- boot ---------------- */
  load();
})();
