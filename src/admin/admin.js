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
      buildCatIndex(); fillFilters(); render(); renderCats(); if (!$('[data-panel="analytics"]').hidden) renderAnalytics();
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
  function filtered() {
    const q = $('[data-q]').value.trim().toLowerCase(); const cat = $('[data-f-cat]').value; const st = $('[data-f-stock]').value; const fl = $('[data-f-flag]').value;
    return merged().filter(p => {
      if (q && !(`${p.name} ${p.brand} ${p.sku} ${p.id}`.toLowerCase().includes(q))) return false;
      if (cat && !catsOf(p).has(cat)) return false;
      if (st !== '' && (+!!p.stock) !== +st) return false;
      if (fl === 'sale' && !(p.old > p.price)) return false; if (fl === 'hit' && !p.hit) return false; if (fl === 'new' && !p.isNew) return false;
      if (fl === 'noimg' && (p.img || []).length) return false; if (fl === 'changed' && !S.pending.upsert.has(p.id)) return false;
      return true;
    });
  }
  function thumbOf(p) { const f = (p.img || [])[0]; if (!f) return ''; const pend = S.pending.files.get(`src/static/img/p/${f}-s.webp`); return pend ? pend.url : IMG(f + '-s.webp'); }
  function render() {
    const list = filtered(); const pages = Math.max(1, Math.ceil(list.length / S.perPage)); S.page = Math.min(S.page, pages);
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
    updateBulk();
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
      if (S.pending.extra.has('endpoint')) { const cfgJs = await getFile('src/static/js/config.js'); const ep = S.pending.extra.get('endpoint').replace(/'/g, ''); let js = cfgJs.replace(/LEAD_ENDPOINT:\s*'[^']*'/, `LEAD_ENDPOINT: '${ep}'`);
        // Google Apps Script does not answer CORS preflight: send leads as text/plain there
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
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => { $$('[data-tab]').forEach(x => x.classList.toggle('is-active', x === b)); $$('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== b.dataset.tab); $('[data-title]').textContent = b.textContent.replace(/\d+/g, '').trim(); if (b.dataset.tab === 'leads') loadEndpoint(); if (b.dataset.tab === 'analytics') openAnalytics(); }));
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
    const gc = e.target.closest('[data-goto-cat]'); if (gc) { $('[data-tab="products"]').click(); $('[data-f-cat]').value = gc.dataset.gotoCat; S.page = 1; render(); }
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
  $('[data-chk-all]').addEventListener('change', e => { const list = filtered().slice((S.page - 1) * S.perPage, S.page * S.perPage); list.forEach(p => e.target.checked ? S.sel.add(p.id) : S.sel.delete(p.id)); render(); });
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
  // leads endpoint
  async function loadEndpoint() { try { const js = connected() ? await getFile('src/static/js/config.js') : await (await fetch('../assets/js/config.js', { cache: 'no-store' })).text(); $('[data-endpoint]').value = (js.match(/LEAD_ENDPOINT:\s*'([^']*)'/) || [])[1] || ''; } catch {} }
  $('[data-save-endpoint]').addEventListener('click', () => { const v = $('[data-endpoint]').value.trim(); if (v && !/^https:\/\//.test(v)) return toast('Адреса має починатися з https://', true); S.pending.extra.set('endpoint', v); updatePending(); toast('Збережено. Натисніть «Опублікувати».'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('[data-connect]').hidden) return closeConnect(false); if (e.key === 'Escape' && !$('[data-editor]').hidden) closeEditor(); if ((e.ctrlKey || e.metaKey) && e.key === 's' && !$('[data-editor]').hidden) { e.preventDefault(); $('[data-form]').requestSubmit(); } });


  /* ---------------- analytics ---------------- */
  // Sales numbers come only from real leads: the Google Sheet receiver (scripts/leads-apps-script.gs) or an imported file.
  const AN = { cfg: JSON.parse(localStorage.getItem('amici.analytics') || 'null'), leads: null, src: '', days: 30, loading: false };
  const LT = { order: 'Замовлення з кошика', quick: 'Купити в 1 клік', callback: 'Зворотний дзвінок', gift: 'Підбір подарунка', notify: 'Повідомити про наявність', review: 'Відгук' };
  const uah = n => money(Math.round(n)) + ' ₴';
  const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fmtDate = d => d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
  const digits = s => String(s || '').replace(/\D/g, '').slice(-9);

  function normLead(l) {
    if (!l || typeof l !== 'object' || !l.type) return null;
    const d = new Date(l.created || l['Дата'] || NaN);
    let items = Array.isArray(l.items) ? l.items.filter(i => i && i.name).map(i => ({ id: +i.id || null, name: String(i.name), price: +i.price || 0, qty: Math.max(1, +i.qty || 1) })) : [];
    if (!items.length && l.type === 'quick' && l.product) items = [{ id: +l.product.id || null, name: l.product.name, price: +l.product.price || 0, qty: 1 }];
    const isOrder = (l.type === 'order' || l.type === 'quick') && items.length > 0;
    const total = isOrder ? (+l.total || items.reduce((s, i) => s + i.price * i.qty, 0)) : 0;
    return { ...l, date: isNaN(d) ? null : d, items, isOrder, total };
  }
  function setLeads(list, src) {
    const seen = new Set(); AN.leads = list.map(normLead).filter(l => { if (!l) return false; const k = (l.number || '') + '|' + (l.created || '') + '|' + digits(l.phone); if (seen.has(k)) return false; seen.add(k); return true; });
    AN.src = src; renderAnalytics();
  }
  async function fetchLeads() {
    if (!AN.cfg) return; AN.loading = true; renderSource();
    try {
      const u = new URL(AN.cfg.url); u.searchParams.set('key', AN.cfg.key); u.searchParams.set('t', Date.now());
      const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); if (j.error) throw new Error(j.error === 'forbidden' ? 'неправильний ключ' : j.error);
      setLeads(j.leads || [], 'sheet');
    } catch (e) { toast('Не вдалося отримати заявки: ' + e.message, true); }
    AN.loading = false; renderSource();
  }
  async function importLeads(file) {
    try {
      const t = (await file.text()).replace(/^﻿/, ''); let list;
      if (/^\s*[\[{]/.test(t)) { const j = JSON.parse(t); list = Array.isArray(j) ? j : (j.leads || []); }
      else { const rows = parseCSV(t); const h = rows.shift().map(x => x.trim().toLowerCase()); const ix = h.findIndex(x => x === 'json' || x === 'payload'); if (ix < 0) throw new Error('у файлі немає колонки JSON'); list = rows.map(r => { try { return JSON.parse(r[ix]); } catch { return null; } }); }
      setLeads(list, 'file:' + file.name); toast(`Завантажено заявок: ${AN.leads.length}`);
    } catch (e) { toast('Не вдалося прочитати файл: ' + e.message, true); }
  }
  function openAnalytics() { renderAnalytics(); if (AN.cfg && !AN.leads && !AN.loading) fetchLeads(); }
  function renderSource() {
    const st = $('[data-an-status]'), sub = $('[data-an-status-sub]');
    $('[data-an-refresh]').hidden = !AN.cfg; $('[data-an-forget]').hidden = !AN.cfg;
    if (AN.loading) { st.textContent = 'Завантаження заявок…'; sub.textContent = ''; return; }
    if (AN.leads && AN.src.startsWith('file:')) { st.textContent = `Дані з файлу «${AN.src.slice(5)}»`; sub.textContent = `${AN.leads.length} ${plural(AN.leads.length, 'заявка', 'заявки', 'заявок')} · лише для перегляду, ніде не зберігаються`; return; }
    if (AN.cfg) { st.textContent = 'Google Таблиця заявок підключена'; sub.textContent = AN.leads ? `${AN.leads.length} ${plural(AN.leads.length, 'заявка', 'заявки', 'заявок')} у таблиці` : 'Дані ще не завантажено'; return; }
    st.textContent = 'Замовлення ще не підключені'; sub.textContent = 'Каталог нижче рахується одразу; для статистики продажів підключіть Google Таблицю заявок або імпортуйте файл.';
  }

  function hbars(rows, opts = {}) {
    // rows: [{label, value, note, href}] — single-hue horizontal bars, value label in text ink
    if (!rows.length) return `<p class="muted small an-none">${opts.empty || 'Немає даних за цей період'}</p>`;
    const max = opts.max || Math.max(...rows.map(r => r.value)) || 1;
    return `<ul class="hb">${rows.map(r => `<li><div class="hb-top"><span class="hb-l">${r.label}</span><b>${r.valueText ?? r.value}</b></div><div class="hb-track"><i style="width:${Math.max(2, r.value / max * 100).toFixed(1)}%"></i></div>${r.note ? `<div class="small muted">${r.note}</div>` : ''}</li>`).join('')}</ul>`;
  }
  function delta(cur, prev) {
    if (!AN.days || prev == null) return '';
    if (!prev) return cur ? '<span class="dl">нове порівняно з попереднім періодом</span>' : '';
    const d = (cur - prev) / prev * 100; if (Math.abs(d) < .5) return '<span class="dl">без змін до попереднього періоду</span>';
    return `<span class="dl ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(0)}% до попередніх ${AN.days} дн.</span>`;
  }
  function chartSVG(buckets) {
    const W = 900, H = 220, P = { l: 36, r: 8, t: 12, b: 26 }; const n = buckets.length; const iw = W - P.l - P.r, ih = H - P.t - P.b;
    const max = Math.max(1, ...buckets.map(b => b.count)); const step = Math.max(1, Math.ceil(max / 4)); const top = step * Math.ceil(max / step);
    const bw = iw / n; const gap = Math.min(6, Math.max(2, bw * .25)); const y = v => P.t + ih - v / top * ih;
    let g = ''; for (let v = 0; v <= top; v += step) g += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="${v ? 'gl' : 'base'}"/><text x="${P.l - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    const every = Math.ceil(n / 8);
    const bars = buckets.map((b, i) => { const x = P.l + i * bw + gap / 2, w = Math.max(1, bw - gap), h = b.count / top * ih, r = Math.min(4, w / 2, h);
      const path = h > 0 ? `<path class="bar" d="M${x},${P.t + ih} V${P.t + ih - h + r} q0,-${r} ${r},-${r} H${x + w - r} q${r},0 ${r},${r} V${P.t + ih} Z"/>` : '';
      const lab = (i % every === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= every / 2 || i % every === 0) ? `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${b.short}</text>` : '';
      return `${path}${lab}<rect class="hit" x="${P.l + i * bw}" y="${P.t}" width="${bw}" height="${ih}" data-tip="${esc(`<b>${b.label}</b><br>${b.count} ${plural(b.count, 'замовлення', 'замовлення', 'замовлень')} · ${uah(b.sum)}`)}"/>`; }).join('');
    return `<svg class="an-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Кількість замовлень за період">${g}${bars}</svg>`;
  }
  function bucketize(orders, from, to) {
    const span = (to - from) / 864e5; const unit = span <= 92 ? 'day' : span <= 730 ? 'week' : 'month'; const out = []; const idx = new Map();
    const start = new Date(from); start.setHours(0, 0, 0, 0); if (unit === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); if (unit === 'month') start.setDate(1);
    for (let d = new Date(start); d <= to;) { const k = dayKey(d); const e = new Date(d);
      if (unit === 'day') e.setDate(e.getDate() + 1); else if (unit === 'week') e.setDate(e.getDate() + 7); else e.setMonth(e.getMonth() + 1);
      const last = new Date(e - 1);
      out.push({ k, count: 0, sum: 0, short: unit === 'month' ? d.toLocaleDateString('uk-UA', { month: 'short' }) : fmtDate(d), label: unit === 'day' ? d.toLocaleDateString('uk-UA', { weekday: 'short', day: 'numeric', month: 'long' }) : unit === 'week' ? `${fmtDate(d)} – ${fmtDate(last)}` : d.toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' }), s: +d, e: +e });
      d = e; }
    orders.forEach(o => { const b = out.find(b => o.date >= b.s && o.date < b.e); if (b) { b.count++; b.sum += o.total; } });
    return { out, unit };
  }

  function renderAnalytics() {
    renderSource(); renderCatalogStats();
    const box = $('[data-an-sales]'); $('.an-period').hidden = !AN.leads; $$('[data-an-days]').forEach(b => b.classList.toggle('is-on', +b.dataset.anDays === AN.days));
    if (!AN.leads) { box.innerHTML = `<div class="an-empty"><h3>Тут буде статистика замовлень</h3><p class="muted">Що найчастіше замовляють, сума й середній чек, динаміка по днях, популярні категорії, які відсутні товари чекають клієнти, способи доставки й оплати, останні заявки. Дані беруться лише з реальних заявок сайту — підключіть Google Таблицю заявок (кнопка «Налаштувати» вище) або імпортуйте файл.</p></div>`; return; }
    const now = new Date(); const all = AN.leads;
    const dated = all.filter(l => l.date); const from = AN.days ? new Date(now - AN.days * 864e5) : (dated.length ? new Date(Math.min(...dated.map(l => +l.date))) : now);
    const inP = l => AN.days ? (l.date && l.date >= from && l.date <= now) : true;
    const inPrev = l => AN.days && l.date && l.date >= new Date(from - AN.days * 864e5) && l.date < from;
    const L = all.filter(inP), prevL = AN.days ? all.filter(inPrev) : null;
    const orders = L.filter(l => l.isOrder), prevO = prevL?.filter(l => l.isOrder);
    const sum = orders.reduce((s, o) => s + o.total, 0), prevSum = prevO?.reduce((s, o) => s + o.total, 0);
    const units = orders.reduce((s, o) => s + o.items.reduce((a, i) => a + i.qty, 0), 0);
    const avg = orders.length ? sum / orders.length : 0, prevAvg = prevO?.length ? prevSum / prevO.length : (prevO ? 0 : null);
    // customers by phone across all time: repeat = more than one order ever
    const byPhone = new Map(); all.filter(l => l.isOrder && digits(l.phone)).forEach(o => byPhone.set(digits(o.phone), (byPhone.get(digits(o.phone)) || 0) + 1));
    const custP = new Set(orders.map(o => digits(o.phone)).filter(Boolean)); const repeatP = [...custP].filter(p => byPhone.get(p) > 1).length;

    const kpi = (label, value, sub) => `<div class="kpi"><span>${label}</span><b>${value}</b>${sub || ''}</div>`;
    let h = `<div class="kpis">
      ${kpi('Замовлень', orders.length, delta(orders.length, prevO?.length))}
      ${kpi('Сума замовлень', uah(sum), delta(sum, prevSum))}
      ${kpi('Середній чек', orders.length ? uah(avg) : '—', orders.length ? delta(avg, prevAvg) : '')}
      ${kpi('Одиниць у замовленнях', units, `<span class="dl">${custP.size} ${plural(custP.size, 'клієнт', 'клієнти', 'клієнтів')}, з них повторних: ${repeatP}</span>`)}
      ${kpi('Усі заявки', L.length, delta(L.length, prevL?.length))}
    </div>`;
    const { out: bk, unit } = bucketize(orders, from, now);
    h += `<div class="an-card"><div class="an-card-h"><h3>Замовлення ${unit === 'day' ? 'по днях' : unit === 'week' ? 'по тижнях' : 'по місяцях'}</h3><span class="small muted">наведіть на стовпчик, щоб побачити суму</span></div>${orders.length ? chartSVG(bk) : '<p class="muted small an-none">За цей період замовлень немає</p>'}</div>`;

    // products
    const agg = new Map();
    orders.forEach(o => o.items.forEach(i => { const p = i.id && cur(i.id); const k = p ? 'id' + p.id : 'n' + i.name.toLowerCase(); const a = agg.get(k) || { p, name: p?.name || i.name, qty: 0, sum: 0, orders: 0 }; a.qty += i.qty; a.sum += i.price * i.qty; a.orders++; agg.set(k, a); }));
    const top = [...agg.values()].sort((a, b) => b.qty - a.qty || b.sum - a.sum).slice(0, 15);
    const pRow = (a, i) => `<tr><td class="c-rank">${i + 1}</td><td>${a.p && thumbOf(a.p) ? `<img src="${thumbOf(a.p)}" alt="" loading="lazy">` : '<div class="ph0"></div>'}</td>
      <td><div class="t-name"${a.p ? ` data-edit="${a.p.id}"` : ''}>${esc(a.name)}</div><div class="t-sub">${a.p ? esc(leafName(a.p)) : 'товару вже немає в каталозі'}</div></td>
      <td class="c-num">${a.qty}</td><td class="c-num">${a.orders}</td><td class="c-num">${uah(a.sum)}</td>
      <td>${a.p ? (a.p.stock ? '<span class="tag ok">в наявності</span>' : '<span class="tag warn">⚠ немає в наявності</span>') : ''}</td></tr>`;
    h += `<div class="an-card"><div class="an-card-h"><h3>Найчастіше замовляють</h3><span class="small muted">за кількістю одиниць</span></div>${top.length ? `<div class="table-wrap flat"><table class="tbl an-tbl"><thead><tr><th>#</th><th></th><th>Товар</th><th class="c-num">Одиниць</th><th class="c-num">Замовлень</th><th class="c-num">Сума</th><th>Зараз</th></tr></thead><tbody>${top.map(pRow).join('')}</tbody></table></div>` : '<p class="muted small an-none">За цей період замовлень немає</p>'}</div>`;

    // categories, notify demand, lead types, delivery, payment
    const cat = new Map(); orders.forEach(o => o.items.forEach(i => { const p = i.id && cur(i.id); const c = p ? ((p.crumbs || [])[1] || (p.crumbs || [])[0]) : null; const k = c?.name || 'Інше'; cat.set(k, (cat.get(k) || 0) + i.price * i.qty); }));
    const catRows = [...cat].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, v]) => ({ label: esc(label), value: v, valueText: uah(v) }));
    const nt = new Map(); L.filter(l => l.type === 'notify' && l.product).forEach(l => { const p = cur(+l.product.id); const k = p ? p.id : l.product.name; const a = nt.get(k) || { p, name: p?.name || l.product.name, n: 0 }; a.n++; nt.set(k, a); });
    const ntRows = [...nt.values()].sort((a, b) => b.n - a.n).slice(0, 10).map(a => ({ label: a.p ? `<a href="#" data-edit="${a.p.id}">${esc(a.name)}</a>` : esc(a.name), value: a.n, valueText: `${a.n} ${plural(a.n, 'запит', 'запити', 'запитів')}`, note: a.p?.stock ? '✓ уже в наявності — повідомте клієнтів' : a.p ? 'досі немає в наявності' : '' }));
    const types = new Map(); L.forEach(l => types.set(l.type, (types.get(l.type) || 0) + 1));
    const revs = L.filter(l => l.type === 'review' && +l.rating); const avgR = revs.length ? (revs.reduce((s, l) => s + +l.rating, 0) / revs.length).toFixed(1) : null;
    const typeRows = [...types].sort((a, b) => b[1] - a[1]).map(([t, v]) => ({ label: esc(LT[t] || t), value: v, note: t === 'review' && avgR ? `середня оцінка ${avgR} з 5` : '' }));
    const share = key => { const m = new Map(); orders.filter(o => o[key]).forEach(o => m.set(o[key], (m.get(o[key]) || 0) + 1)); const tot = [...m.values()].reduce((a, b) => a + b, 0); return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: esc(k), value: v, valueText: `${v} · ${Math.round(v / tot * 100)}%` })); };
    h += `<div class="an-grid">
      <div class="an-card"><h3>Категорії за сумою замовлень</h3>${hbars(catRows)}</div>
      <div class="an-card"><h3>Чекають на товар</h3><p class="small muted an-lead">Запити «Повідомити про наявність» — попит на відсутні товари.</p>${hbars(ntRows, { empty: 'Запитів за цей період немає' })}</div>
      <div class="an-card"><h3>Заявки за типом</h3>${hbars(typeRows)}</div>
      <div class="an-card"><h3>Доставка</h3>${hbars(share('delivery'), { empty: 'Немає замовлень з кошика за цей період' })}<h3 class="mt">Оплата</h3>${hbars(share('payment'), { empty: 'Немає замовлень з кошика за цей період' })}</div>
    </div>`;

    // recent
    const recent = [...L].sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 25);
    h += `<div class="an-card"><div class="an-card-h"><h3>Останні заявки</h3><span class="small muted">натисніть на рядок, щоб побачити повний текст</span></div>${recent.length ? `<div class="an-recent">${recent.map(l => `<details><summary><span class="r-d">${l.date ? l.date.toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</span><span class="r-t">${esc(LT[l.type] || l.type)} ${esc(l.number || '')}</span><span class="r-n">${esc(l.name || '')}</span><a class="r-p" href="tel:${esc(String(l.phone || '').replace(/[^\d+]/g, ''))}">${esc(l.phone || '')}</a><b class="r-s">${l.isOrder ? uah(l.total) : ''}</b></summary><pre>${esc(l.text || JSON.stringify(l, null, 2))}</pre></details>`).join('')}</div>` : '<p class="muted small an-none">За цей період заявок немає</p>'}</div>`;
    box.innerHTML = h;
  }

  function renderCatalogStats() {
    const list = merged(); if (!list.length) return;
    const inS = list.filter(p => p.stock).length, noImg = list.filter(p => !(p.img || []).length).length, sale = list.filter(p => p.old > p.price).length, hits = list.filter(p => p.hit).length;
    const hitOos = list.filter(p => p.hit && !p.stock);
    const tile = (label, v, sub, act) => `<div class="kpi"${act ? ` data-an-goto='${act}' role="button" tabindex="0" title="Показати ці товари"` : ''}><span>${label}</span><b>${v}</b>${sub ? `<span class="dl">${sub}</span>` : ''}</div>`;
    const depts = (S.cats?.tree || []).filter(d => d.path !== '/aktsii/' && d.path !== '/podarunkovi-sertyfikaty/').map(d => { const ps = list.filter(p => catsOf(p).has(d.path)); const s = ps.filter(p => p.stock).length; const pct = ps.length ? Math.round(s / ps.length * 100) : 0; return { label: `<a href="#" data-goto-cat="${d.path}">${esc(d.name)}</a>`, value: pct, valueText: `${pct}%`, note: `${s} з ${ps.length} товарів у наявності` }; });
    const price = list.filter(p => p.stock && p.price > 0).map(p => p.price).sort((a, b) => a - b); const med = price.length ? price[Math.floor(price.length / 2)] : 0;
    $('[data-an-catalog]').innerHTML = `<div class="kpis">
      ${tile('Товарів на сайті', list.length)}
      ${tile('В наявності', inS, `${Math.round(inS / list.length * 100)}% каталогу`, '{"stock":"1"}')}
      ${tile('Немає в наявності', list.length - inS, '', '{"stock":"0"}')}
      ${tile('Без фото', noImg, noImg ? 'варто додати фото' : '', '{"flag":"noimg"}')}
      ${tile('Зі знижкою', sale, 'показуються в «Акціях»', '{"flag":"sale"}')}
    </div>
    <div class="an-grid">
      <div class="an-card"><h3>Наявність за розділами</h3>${hbars(depts, { max: 100 })}</div>
      <div class="an-card"><h3>Хіти, яких немає в наявності</h3><p class="small muted an-lead">Позначені «Хіт», але зараз недоступні для замовлення${hits ? ` (усього хітів: ${hits})` : ''}.</p>${hitOos.length ? `<ul class="an-list">${hitOos.slice(0, 12).map(p => `<li><a href="#" data-edit="${p.id}">${esc(p.name)}</a><span class="muted small">${money(p.price)} ₴</span></li>`).join('')}</ul>` : (hits ? '<p class="muted small an-none">Усі хіти в наявності ✓</p>' : '<p class="muted small an-none">Товарів з позначкою «Хіт» поки немає.</p>')}<p class="small muted mt">Медіанна ціна товару в наявності: <b>${money(med)} ₴</b></p></div>
    </div>`;
  }

  // analytics events
  $$('[data-an-days]').forEach(b => b.addEventListener('click', () => { AN.days = +b.dataset.anDays; renderAnalytics(); }));
  $('[data-an-setup-toggle]').addEventListener('click', () => { const s = $('[data-an-setup]'); s.hidden = !s.hidden; if (!s.hidden) { const f = $('[data-an-form]'); f.url.value = AN.cfg?.url || ''; f.key.value = AN.cfg?.key || ''; f.url.focus(); } });
  $('[data-an-refresh]').addEventListener('click', fetchLeads);
  $('[data-an-file]').addEventListener('change', e => { e.target.files[0] && importLeads(e.target.files[0]); e.target.value = ''; });
  $('[data-an-copy]').addEventListener('click', async e => { try { const t = await (await fetch('apps-script.txt', { cache: 'no-store' })).text(); await navigator.clipboard.writeText(t); e.target.textContent = 'Скопійовано ✓'; } catch { toast('Не вдалося скопіювати — відкрийте файл scripts/leads-apps-script.gs у репозиторії', true); } });
  $('[data-an-form]').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; const url = f.url.value.trim(), key = f.key.value.trim(); const er = $('[data-an-err]'); er.hidden = true;
    if (!/^https:\/\//.test(url)) { er.hidden = false; er.textContent = 'Адреса має починатися з https://'; return; }
    const prev = AN.cfg; AN.cfg = { url, key }; AN.leads = null; await fetchLeads();
    if (!AN.leads) { AN.cfg = prev; er.hidden = false; er.textContent = 'Не вдалося отримати дані. Перевірте URL (має закінчуватися на /exec), ключ і що вебзастосунок розгорнуто з доступом «усі».'; renderSource(); return; }
    localStorage.setItem('amici.analytics', JSON.stringify(AN.cfg)); $('[data-an-setup]').hidden = true;
    if (f.site.checked) { S.pending.extra.set('endpoint', url); updatePending(); toast('Таблицю підключено. Натисніть «Опублікувати», щоб сайт надсилав заявки в неї.'); } else toast('Таблицю підключено');
  });
  $('[data-an-forget]').addEventListener('click', () => { if (!confirm('Відключити таблицю заявок на цьому пристрої?')) return; localStorage.removeItem('amici.analytics'); AN.cfg = null; AN.leads = null; AN.src = ''; $('[data-an-setup]').hidden = true; renderAnalytics(); });
  const anGoto = el => { const o = JSON.parse(el.dataset.anGoto); $('[data-tab="products"]').click(); $('[data-q]').value = ''; $('[data-f-cat]').value = ''; $('[data-f-stock]').value = o.stock ?? ''; $('[data-f-flag]').value = o.flag ?? ''; S.page = 1; render(); };
  $('[data-panel="analytics"]').addEventListener('click', e => { const g = e.target.closest('[data-an-goto]'); if (g) anGoto(g); if (e.target.closest('a[href="#"]')) e.preventDefault(); });
  $('[data-panel="analytics"]').addEventListener('keydown', e => { const g = e.target.closest('[data-an-goto]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); anGoto(g); } });
  // chart tooltip
  const tip = $('[data-an-tip]');
  $('[data-an-sales]').addEventListener('mousemove', e => { const r = e.target.closest('rect.hit'); $$('.an-chart rect.hit.on').forEach(x => x !== r && x.classList.remove('on')); if (!r) { tip.hidden = true; return; } r.classList.add('on'); tip.innerHTML = r.dataset.tip; tip.hidden = false; const w = tip.offsetWidth; tip.style.left = Math.min(innerWidth - w - 12, e.clientX + 14) + 'px'; tip.style.top = (e.clientY - tip.offsetHeight - 12) + 'px'; });
  $('[data-an-sales]').addEventListener('mouseleave', () => { tip.hidden = true; $$('.an-chart rect.hit.on').forEach(x => x.classList.remove('on')); });

  /* ---------------- boot ---------------- */
  load();
})();
