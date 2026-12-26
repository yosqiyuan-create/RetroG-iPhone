'use strict';
/* レトロG iPhone by Urushihara */
const VERSION = '1.0.0', CORES_V = '1';
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== undefined && v !== null) n[k] = v;
  }
  n.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return n;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- ゲーム機 ---------- */
const SYS = {
  fc: { name: 'ファミコン', ext: ['nes', 'fds', 'unf', 'unif'], core: 'fceumm', art: ['fc'], skip: 16 },
  sfc: { name: 'スーパーファミコン', br: 'スーパー|ファミコン', ext: ['sfc', 'smc', 'fig', 'swc'], core: 'snes9x', art: ['sfc'] },
  gb: { name: 'ゲームボーイ', ext: ['gb', 'dmg'], core: 'gambatte', art: ['gb', 'gbc'] },
  gbc: { name: 'ゲームボーイカラー', br: 'ゲームボーイ|カラー', ext: ['gbc', 'cgb'], core: 'gambatte', art: ['gbc', 'gb'] },
  gba: { name: 'ゲームボーイアドバンス', br: 'ゲームボーイ|アドバンス', ext: ['gba', 'agb'], core: 'mgba', art: ['gba'] },
  md: { name: 'メガドライブ', ext: ['md', 'gen', 'smd', 'bin', '68k'], core: 'genesis_plus_gx', art: ['md'], keys: { y: 'A', b: 'B', a: 'C', l: 'X', x: 'Y', r: 'Z' } },
  sms: { name: 'マスターシステム', br: 'マスター|システム', ext: ['sms'], core: 'genesis_plus_gx', art: ['sms'], keys: { b: '1', a: '2' } },
  gg: { name: 'ゲームギア', ext: ['gg'], core: 'genesis_plus_gx', art: ['gg'], keys: { b: '1', a: '2' } },
  pce: { name: 'PCエンジン', ext: ['pce', 'sgx'], core: 'mednafen_pce', art: ['pce'], keys: { b: 'Ⅱ', a: 'Ⅰ' } },
  arcade: { name: 'アーケード', ext: ['zip'], arcade: true, keys: { select: 'コイン', start: '開始' } },
  neogeo: { name: 'ネオジオ', ext: ['zip'], arcade: true, keys: { b: 'A', a: 'B', y: 'C', x: 'D', select: 'コイン', start: '開始' } }
};
const CORE_NAME = { fbneo: 'FinalBurn Neo', mame2003_plus: 'MAME 2003-Plus（軽いMAME）', fceumm: 'FCEUmm', snes9x: 'Snes9x', gambatte: 'Gambatte', mgba: 'mGBA', genesis_plus_gx: 'Genesis Plus GX', mednafen_pce: 'Beetle PCE' };
const CORE_OPT = {
  fbneo: { 'fbneo-diagnostic-input': 'None', 'fbneo-allow-patched-romsets': 'enabled' },
  mame2003_plus: { 'mame2003-plus_skip_disclaimer': 'enabled', 'mame2003-plus_skip_warnings': 'enabled' },
  snes9x: {}, fceumm: {}, gambatte: { gambatte_gb_colorization: 'disabled' }, mgba: {}, genesis_plus_gx: {}, mednafen_pce: {}
};
const EXT_SYS = {};
for (const [k, s] of Object.entries(SYS)) if (!s.arcade) for (const x of s.ext) if (x !== 'bin') EXT_SYS[x] = k;
const BIOS_FILES = ['disksys.rom'];

/* ---------- 保存場所（IndexedDB） ---------- */
const STORES = ['games', 'roms', 'arts', 'states', 'srams', 'bios'];
let dbp;
function openDB() {
  return dbp || (dbp = new Promise((ok, ng) => {
    const q = indexedDB.open('retrog', 1);
    q.onupgradeneeded = () => STORES.forEach(s => q.result.objectStoreNames.contains(s) || q.result.createObjectStore(s));
    q.onsuccess = () => { q.result.onclose = q.result.onversionchange = () => { try { q.result.close(); } catch (e) {} dbp = null; }; ok(q.result); };
    q.onerror = () => { dbp = null; ng(q.error); };
  }));
}
async function dbDo(store, mode, f) {
  for (let n = 0; ; n++) {
    try {
      const db = await openDB();
      return await new Promise((ok, ng) => {
        const t = db.transaction(store, mode); const r = f(t.objectStore(store));
        t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => ng(t.error || new Error('保存できませんでした'));
      });
    } catch (e) {
      /* iPhoneでは裏に回った後に接続が切れることがあるので、一度だけつなぎ直す */
      if (n || (e && e.name === 'QuotaExceededError')) throw e;
      dbp = null;
    }
  }
}
const db = {
  get: (s, k) => dbDo(s, 'readonly', o => o.get(k)), put: (s, k, v) => dbDo(s, 'readwrite', o => o.put(v, k)),
  del: (s, k) => dbDo(s, 'readwrite', o => o.delete(k)), all: s => dbDo(s, 'readonly', o => o.getAll()), keys: s => dbDo(s, 'readonly', o => o.getAllKeys())
};
const whyDB = e => e && e.name === 'QuotaExceededError' ? 'iPhoneの空き容量が足りないため、保存できませんでした。' : '保存できませんでした。' + (e && e.message || e || '');

/* ---------- 小さな表示 ---------- */
let toastT;
function toast(m, ms = 2600) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function sheet(title, items, body) {
  closeSheet();
  const s = $('#sheet');
  const p = el('div', { class: 'panel' }, el('h2', { textContent: title }), body ? el('p', { textContent: body }) : null,
    ...items.map(i => el('button', { class: 'nav ' + (i.class || ''), onclick: () => { closeSheet(); i.run && i.run(); } }, i.label, i.sub ? el('small', { textContent: i.sub }) : null)));
  s.replaceChildren(p); s.hidden = false; s.onclick = e => { if (e.target === s) closeSheet(); };
  focusFirst();
}
function closeSheet() { const s = $('#sheet'); if (!s.hidden) { s.hidden = true; s.replaceChildren(); refocus(); } }

/* ---------- エラー画面 ---------- */
function envInfo() {
  return `レトロG iPhone by Urushihara v${VERSION}\n日時: ${new Date().toLocaleString('ja-JP')}\n端末: ${navigator.userAgent}\n画面: ${innerWidth}×${innerHeight} (${devicePixelRatio}倍)`;
}
function showError(title, reason, detail, retry) {
  const full = `${title}\n\n理由:\n${reason}\n\n${envInfo()}${detail ? '\n\n--- くわしい記録 ---\n' + detail : ''}`;
  const pre = el('pre', { textContent: full, tabIndex: 0 });
  const copy = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(full); ok = true; } catch (e) {
      const t = el('textarea', { value: full, readOnly: true }); t.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
      document.body.append(t); t.focus(); t.select(); t.setSelectionRange(0, full.length);
      try { ok = document.execCommand('copy'); } catch (e2) {} t.remove();
    }
    if (!ok) { const r = document.createRange(); r.selectNodeContents(pre); const g = getSelection(); g.removeAllRanges(); g.addRange(r); }
    toast(ok ? '全文をコピーしました' : 'コピーは画面のボタンを指で押してください。');
  };
  const close = () => { $('#error').hidden = true; $('#error').replaceChildren(); refocus(); };
  $('#error').replaceChildren(el('div', { class: 'panel' }, el('h2', { textContent: title }), el('p', { textContent: reason }), pre,
    el('div', { class: 'row' }, el('button', { class: 'nav', textContent: '全文コピー', onclick: copy }),
      retry ? el('button', { class: 'nav', textContent: 'もう一度', onclick: () => { close(); retry(); } }) : null,
      el('button', { class: 'nav main', textContent: '一覧へ戻る', onclick: close }))));
  $('#toast').classList.remove('on'); $('#error').hidden = false; focusFirst();
}
addEventListener('error', e => { if (e.message && !/ResizeObserver/.test(e.message)) showError('アプリの中で問題が起きました', e.message, e.error && e.error.stack || ''); });
addEventListener('unhandledrejection', e => { console.warn(e.reason); showError('アプリの中で問題が起きました', String(e.reason && e.reason.message || e.reason), e.reason && e.reason.stack || ''); });

/* ---------- 部品の読み込み ---------- */
async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf;      /* 置き場所が自動でほどいた場合 */
  if (typeof DecompressionStream === 'function') return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return fflate.gunzipSync(u).buffer;
}
async function getBin(url, onProgress, signal) {
  let r;
  try { r = await fetch(url, { signal }); } catch (e) { if (e.name === 'AbortError') throw e; throw new Error('部品をダウンロードできませんでした。通信を確認してください。（' + url + '）'); }
  if (!r.ok) throw new Error(`部品が見つかりません（${url} / ${r.status}）。ZIPの中身が全部アップロードされているか確認してください。`);
  const total = +r.headers.get('content-length') || 0;
  if (!onProgress || !r.body || !total) return gunzip(await r.arrayBuffer());
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onProgress(Math.min(1, n / total)); }
  return gunzip(await new Blob(parts).arrayBuffer());
}
const memo = {};
const once = (k, f) => memo[k] || (memo[k] = f().catch(e => { delete memo[k]; throw e; }));

/* アーケードの名前表: 短い名前 → 題名・使える部品・親ファイル・絵・縦横 */
const arcadeDB = () => once('arcade', async () => {
  const m = new Map();
  for (const l of new TextDecoder().decode(await getBin('data/arcade.bin')).split('\n')) {
    const [id, title, fl, pf, pm, art, ar] = l.split('\t');
    m.set(id, { id, title, f: fl.includes('f'), m: fl.includes('m'), neo: fl.includes('n'), bios: fl.includes('b'), pf: pf ? pf.split(',') : [], pm: pm ? pm.split(',') : [], art, ar });
  }
  return m;
});

/* ---------- パッケージの絵 ---------- */
const ART_BASE = 'https://raw.githubusercontent.com/libretro-thumbnails/';
const ARC_REPO = { F: 'FBNeo_-_Arcade_Games', M: 'MAME', N: 'SNK_-_Neo_Geo' };
function norm(s) {
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[(\[].*?[)\]]/g, '')
    .replace(/^\d{3,4}\s*[-_.]\s*/, '').replace(/^(.*?), (the|a|an)\b/, '$1').trim().replace(/^(the|a|an) /, '');
  return s.replace(/[^0-9a-z\u3040-\u30ff\u4e00-\u9fff]/g, '');
}
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const arabic = s => s.replace(/\b(ii|iii|iv|v|vi|vii|viii|ix|x)\b/gi, m => ROMAN[m.toLowerCase()]);   /* III と 3 を同じに扱う */
function regionOf(s) {
  if (/\((?:[^)]*\b)?(Japan|J|JP|JPN)\b[^)]*\)|\[J\]/i.test(s)) return 'Japan';
  if (/\((?:[^)]*\b)?(USA|U|US)\b[^)]*\)|\[U\]/i.test(s)) return 'USA';
  if (/\((?:[^)]*\b)?(Europe|E|EU)\b[^)]*\)/i.test(s)) return 'Europe';
  return /\(World|\(W\)/i.test(s) ? 'World' : '';
}
const artIndex = k => once('art-' + k, async () => {
  const [t, c] = await Promise.all([getBin(`data/art-${k}.bin`), getBin(`data/crc-${k}.bin`)]);
  const lines = new TextDecoder().decode(t).split('\n'), by = new Map(), by2 = new Map(), list = []; let repo = '';
  const rows = lines.map(l => {
    if (l[0] === '#') { repo = l.slice(1); return null; }
    const [name, to] = l.split('\t'), r = { repo, name, file: to || name, key: norm(name) };
    if (r.key) { by.has(r.key) ? by.get(r.key).push(r) : by.set(r.key, [r]); list.push(r); const k = norm(arabic(name)); by2.has(k) ? by2.get(k).push(r) : by2.set(k, [r]); }
    return r;
  });
  const n = c.byteLength / 6;
  return { rows, by, by2, list, crcs: new Uint32Array(c, 0, n), idx: new Uint16Array(c, n * 4, n) };
});
const pickRegion = (a, name) => { const r = regionOf(name) || 'Japan'; return [...a].sort((x, y) => (regionOf(y.name) === r) - (regionOf(x.name) === r) || x.name.length - y.name.length)[0]; };
function grams(s) { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; }
async function findArt(g) {
  if (SYS[g.sys].arcade) {
    const a = (await arcadeDB()).get(g.short);
    return a && a.art ? ART_BASE + ARC_REPO[a.art[0]] + '/master/Named_Boxarts/' + encodeURIComponent(a.art.slice(1)) + '.png' : null;
  }
  const url = r => ART_BASE + r.repo + '/master/Named_Boxarts/' + encodeURIComponent(r.file) + '.png';
  const sets = [];
  for (const k of SYS[g.sys].art) sets.push(await artIndex(k));
  /* 1. 中身の番号（日本語のファイル名でも合う） */
  for (const s of sets) for (const crc of g.crcs || []) {
    let lo = 0, hi = s.crcs.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (s.crcs[m] === crc) return url(s.rows[s.idx[m]]); s.crcs[m] < crc ? lo = m + 1 : hi = m - 1; }
  }
  /* 2. ゲーム名（ファイル名、ZIP名） */
  for (const nm of [g.inner, g.file, g.name]) {
    if (!nm) continue;
    const base = nm.replace(/\.[a-z0-9]{1,4}$/i, ''), k = norm(base.replace(/_/g, ' '));
    if (k.length < 2) continue;
    for (const s of sets) if (s.by.has(k)) return url(pickRegion(s.by.get(k), base));
    const k2 = norm(arabic(base.replace(/_/g, ' '))); for (const s of sets) if (s.by2.has(k2)) return url(pickRegion(s.by2.get(k2), base));
    if (k.length < 5) continue;
    const a = grams(k); let best = null, score = 0.82;
    for (const s of sets) for (const r of s.list) {
      if (Math.abs(r.key.length - k.length) > k.length * 0.4) continue;
      if ((k.match(/\d+/g) || []).join() !== (r.key.match(/\d+/g) || []).join()) continue;   /* 続編の番号違いを防ぐ */
      const b = grams(r.key); let n = 0; for (const x of a) if (b.has(x)) n++;
      const v = 2 * n / (a.size + b.size); if (v > score) { score = v; best = [r]; } else if (v === score && best) best.push(r);
    }
    if (best) return url(pickRegion(best, base));
  }
  return null;
}
async function shrink(blob) {
  const u = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = u; await im.decode();
    const k = Math.min(1, 300 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const c = el('canvas', { width: w, height: h }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86)); c.width = c.height = 0;
    return { type: 'image/jpeg', data: await b.arrayBuffer() };
  } finally { URL.revokeObjectURL(u); }
}
const artQ = []; let artRun = 0;
function queueArt(list) {
  for (const g of list) if (!g.art && !g.noArt && !artQ.includes(g)) artQ.push(g);
  while (artRun < 2 && artQ.length) { artRun++; artWorker().finally(() => artRun--); }
}
async function artWorker() {
  while (artQ.length) {
    if (playing) { await sleep(1500); continue; }       /* 遊んでいる間は探さない */
    const g = artQ.shift();
    try {
      const url = await findArt(g);
      if (!url) { g.noArt = VERSION; await saveGame(g); continue; }
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
      const r = await fetch(url, { signal: ac.signal, credentials: 'omit' });
      if (r.status === 404) { clearTimeout(t); g.noArt = VERSION; await saveGame(g); continue; }
      if (!r.ok) { clearTimeout(t); throw new Error(r.status); }
      const b = await r.blob(); clearTimeout(t);
      const a = await shrink(b);
      if (g.art || !games.has(g.id)) continue;             /* 待つ間に自分で選んだ／消した */
      await db.put('arts', g.id, a); g.art = 1; await saveGame(g); paintArt(g);
    } catch (e) { /* 通信できない時は、次に一覧を開いた時にまた探す */ }
    await sleep(30);
  }
}
const artURL = new Map();
async function paintArt(g) {
  const b = document.querySelector(`[data-id="${CSS.escape(g.id)}"] .play`); if (!b || !g.art) return;
  let u = artURL.get(g.id);
  if (!u) { const a = await db.get('arts', g.id); if (!a) return; u = URL.createObjectURL(new Blob([a.data], { type: a.type })); artURL.set(g.id, u); }
  let im = b.querySelector('img'); if (!im) { im = el('img', { alt: '' }); b.prepend(im); }
  im.src = u;
}
async function setArt(g, file) {
  try {
    const a = await shrink(file); await db.put('arts', g.id, a);
    if (artURL.has(g.id)) { URL.revokeObjectURL(artURL.get(g.id)); artURL.delete(g.id); }
    g.art = 2; await saveGame(g); paintArt(g); toast('絵を付けました');
  } catch (e) { showError('絵を付けられませんでした', e && e.name === 'QuotaExceededError' ? whyDB(e) : 'この画像は読み込めません。写真やPNG・JPEGの画像を選んでください。', String(e && e.stack || e)); }
}

/* ---------- ゲームの読み込み（ZIP対応） ---------- */
const games = new Map();
const saveGame = g => games.has(g.id) ? db.put('games', g.id, g) : Promise.resolve();
const CRC_T = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const isZip = u => u[0] === 0x50 && u[1] === 0x4B && (u[2] === 3 || u[2] === 5);
const extOf = n => (n.match(/\.([a-z0-9]+)$/i) || ['', ''])[1].toLowerCase();
const baseOf = n => n.split('/').pop().replace(/\.[a-z0-9]{1,4}$/i, '');
function sjis(n) { /* 日本語WindowsのZIPの文字化けを直す */
  if (!/[\x80-\xff]/.test(n) || /[^\x00-\xff]/.test(n)) return n;
  try { return new TextDecoder('shift_jis', { fatal: true }).decode(Uint8Array.from(n, c => c.charCodeAt(0))); } catch (e) { return n; }
}
function zipList(u) { const a = []; fflate.unzipSync(u, { filter: f => { if (!f.name.endsWith('/') && !/(^|\/)(__MACOSX|\._)/.test(f.name)) a.push({ raw: f.name, name: sjis(f.name), size: f.originalSize, comp: f.compression }); return false; } }); return a; }
function unzipOne(u, raw) {
  const o = fflate.unzipSync(u, { filter: f => f.name === raw }), d = o[raw];
  if (!d) throw new Error('ZIPの中に「' + sjis(raw) + '」がありません。');
  return d;
}
function crcsFor(sys, u) {
  const a = [crc32(u)];
  if (sys === 'fc' && u[0] === 0x4E && u[1] === 0x45 && u[2] === 0x53) a.push(crc32(u.subarray(16)));
  if (sys === 'fc' && u[0] === 0x46 && u[1] === 0x44 && u[2] === 0x53) a.push(crc32(u.subarray(16)));
  if ((sys === 'sfc' || sys === 'pce') && u.length % 1024 === 512) a.push(crc32(u.subarray(512)));
  return a;
}
async function importFiles(files, sys) {
  if (!files.length) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const added = [], bad = [], other = new Set(), bios = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (files.length > 1) toast(`読み込み中 ${i + 1} / ${files.length}`, 60000);
    try {
      const u = new Uint8Array(await f.arrayBuffer());
      if (!u.length) throw new Error('ファイルが空です。iCloudからの取り込みが終わっているか確認してください。');
      const r = await importOne(f.name, u, sys);
      if (r.bios) bios.push(r.bios);
      for (const g of r.games || []) { added.push(g); if (g.sys !== sys) other.add(SYS[g.sys].name); }
    } catch (e) { bad.push(`${f.name}\n  → ${e && e.name === 'QuotaExceededError' ? whyDB(e) : e && e.message || e}`); }
    await sleep(0);
  }
  if (view === sys) renderGames(sys);
  const msg = [added.length && `${added.length}本を追加しました`, other.size && `（${[...other].join('・')}の一覧へ入れました）`, bios.length && `BIOS ${bios.join('・')} を覚えました`].filter(Boolean).join('\n');
  toast(msg || '追加できませんでした', 3600);
  if (bad.length) showError('読み込めないファイルがありました', bad.join('\n'), '');
}
async function addGame(g, rom, romKey) {
  const old = games.get(g.id);
  await db.put('roms', romKey, rom); g.romKey = romKey;
  if (old) Object.assign(old, { file: g.file, inner: g.inner, romKey }); else games.set(g.id, g);
  await saveGame(games.get(g.id));
  return games.get(g.id);
}
async function importOne(fname, u, sys) {
  const ext = extOf(fname), low = fname.toLowerCase();
  if (BIOS_FILES.includes(low)) { await db.put('bios', low, u.buffer); return { bios: low }; }
  const mk = (s, id, name, inner, crcs) => ({ id, sys: s, name, file: fname, inner, crcs, size: u.length, added: Date.now() });
  if (isZip(u)) {
    let list;
    try { list = zipList(u); } catch (e) { throw new Error('ZIPが壊れているか、対応していないZIPです。'); }
    if (!list.length) throw new Error('ZIPの中が空です。');
    const adb = await arcadeDB();
    /* iPhoneが付ける「 2」「(1)」「 のコピー」を外す */
    const short = baseOf(fname).toLowerCase().replace(/(\s*のコピー|\s+copy|\s*\(\d+\)|\s+\d+)+$/, '').trim();
    const pick = s => list.filter(f => SYS[s].ext.includes(extOf(f.name)));
    if (!SYS[sys].arcade) {
      /* 選んだゲーム機の物を優先し、無ければ中身の形から振り分ける */
      let hit = pick(sys).map(f => ({ f, s: sys }));
      if (!hit.length) hit = list.map(f => ({ f, s: EXT_SYS[extOf(f.name)] })).filter(h => h.s);
      if (hit.length) {
        const out = [], key = 'zip:' + crc32(u).toString(16) + ':' + u.length;
        for (const { f, s } of hit) {
          if (f.comp !== 0 && f.comp !== 8) throw new Error('このZIPの圧縮方式には対応していません。普通のZIPで作り直してください。');
          let d; try { d = unzipOne(u, f.raw); } catch (e) { throw new Error('ZIPの中身を取り出せません。パスワード付きか、壊れています。'); }
          const c = crcsFor(s, d);
          out.push(await addGame(mk(s, `${s}:${c[0].toString(16)}:${d.length}`, hit.length > 1 ? baseOf(f.name) : baseOf(fname), f.name, c), u.buffer, key));
        }
        return { games: out };
      }
      if (!adb.has(short)) throw new Error(`ZIPの中に ${SYS[sys].name} のファイル（${SYS[sys].ext.map(x => '.' + x).join(' ')}）がありません。`);
    }
    const a = adb.get(short);
    if (a && a.bios) { await db.put('bios', short + '.zip', u.buffer); return { bios: short + '.zip' }; }
    if (!a) {
      const con = list.map(f => EXT_SYS[extOf(f.name)]).find(Boolean);
      if (con) return importOne(fname, u, con);
    }
    const s = a ? (a.neo ? 'neogeo' : 'arcade') : sys;
    const g = mk(s, 'arc:' + short, a ? a.title : baseOf(fname), null, null); g.short = short;
    return { games: [await addGame(g, u.buffer, 'arc:' + short)] };
  }
  if (u[0] === 0x37 && u[1] === 0x7A) throw new Error('7z形式には対応していません。ZIPにしてください。');
  if (u[0] === 0x52 && u[1] === 0x61 && u[2] === 0x72) throw new Error('RAR形式には対応していません。ZIPにしてください。');
  let s = !SYS[sys].arcade && SYS[sys].ext.includes(ext) ? sys : EXT_SYS[ext];
  if (!s) throw new Error(SYS[sys].arcade ? 'アーケードとネオジオは、ZIPのまま選んでください。' : `この形（.${ext || '不明'}）には対応していません。使える形: ${SYS[sys].ext.map(x => '.' + x).join(' ')} と .zip`);
  const c = crcsFor(s, u);
  const id = `${s}:${c[0].toString(16)}:${u.length}`;
  return { games: [await addGame(mk(s, id, baseOf(fname), null, c), u.buffer, id)] };
}
async function deleteGame(g) {
  games.delete(g.id); await db.del('games', g.id);
  if (![...games.values()].some(x => x.romKey === g.romKey)) await db.del('roms', g.romKey);
  await Promise.all([db.del('arts', g.id), db.del('srams', g.id), db.del('states', g.id + '/save'), db.del('states', g.id + '/auto')]);
  renderGames(g.sys); toast('一覧から消しました');
}

/* ---------- 一覧の画面 ---------- */
let view = 'home', stateKeys = new Set();
const lastFocus = {};
const gamesOf = s => [...games.values()].filter(g => g.sys === s).sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }));
function renderHome() {
  view = 'home'; $('#back').hidden = true;
  $('#main').replaceChildren(el('h1', { textContent: 'ゲーム機を選ぶ' }),
    el('div', { class: 'systems' }, ...Object.entries(SYS).map(([k, s]) => { const n = gamesOf(k).length; const b = el('button', { class: 'sys nav', onclick: () => { lastFocus.home = k; renderGames(k); scrollTo(0, 0); focusFirst(); } }, el('b', {}, ...(s.br || s.name).split('|').flatMap(t => [t, el('wbr')])), el('span', { textContent: n ? n + '本' : 'まだありません' })); b.dataset.key = k; return b; })),
    el('button', { class: 'wide nav', onclick: () => { setSpatial(!spatial()); drawSpatial(); } , id: 'spatial' }),
    el('p', { class: 'hint', textContent: 'パッド: 十字で選ぶ、A（下のボタン）で決定、B（右のボタン）で戻る。' }));
  drawSpatial();
}
const drawSpatial = () => { const b = $('#spatial'); if (b) b.replaceChildren('立体音: ' + (spatial() ? 'オン' : 'オフ'), el('small', { textContent: 'AirPodsなどで、音の広がり・奥行き・前後を付けます' })); };
let seen;
function renderGames(sys) {
  view = sys; $('#back').hidden = false;
  const list = gamesOf(sys), s = SYS[sys];
  if (seen) seen.disconnect();
  seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); const g = games.get(e.target.dataset.id); if (g) paintArt(g).catch(() => {}); } }), { rootMargin: '500px' });
  const rows = list.map(g => {
    const row = el('div', { class: 'game' },
      el('button', { class: 'play nav', onclick: () => choose(g) }, el('span', { class: 'name' }, el('b', { textContent: g.name }), el('small', { textContent: [isZipName(g) ? 'ZIP' : extOf(g.file).toUpperCase(), stateKeys.has(g.id + '/save') || stateKeys.has(g.id + '/auto') ? '途中保存あり' : ''].filter(Boolean).join('　') }))),
      el('button', { class: 'more nav', textContent: '⋯', ariaLabel: g.name + 'の設定', onclick: () => gameSheet(g) }));
    row.dataset.id = g.id; seen.observe(row); return row;
  });
  $('#main').replaceChildren(
    el('div', { class: 'head' }, el('h1', { textContent: s.name }), el('button', { class: 'main nav', textContent: 'ゲームを追加', onclick: () => { $('#pickGame').click(); } })),
    list.length ? el('div', { class: 'games' }, ...rows) : el('p', { class: 'note', textContent: 'まだゲームがありません。「ゲームを追加」を押して、iPhoneの中のファイルを選んでください。' }),
    el('p', { class: 'note', textContent: s.arcade ? `使える形: MAMEなどの名前のままのZIP（例: ${sys === 'neogeo' ? 'mslug.zip' : 'pacman.zip'}）。名前は変えずに入れてください。${sys === 'neogeo' ? 'ネオジオは neogeo.zip（BIOS）も一緒に入れてください。' : ''}` : `使える形: ${s.ext.map(x => '.' + x).join(' ')} .zip` + (sys === 'fc' ? '（.fds は disksys.rom も入れてください）' : '') }));
  queueArt(list);
}
const isZipName = g => g.inner || g.short;
function gameSheet(g) {
  const it = [{ label: '絵を選ぶ', sub: '写真やファイルから、自分で付けます', run: () => { artFor = g; $('#pickArt').click(); } }];
  it.push({ label: '絵を自動で探し直す', run: async () => { g.art = 0; g.noArt = 0; await db.del('arts', g.id); if (artURL.has(g.id)) { URL.revokeObjectURL(artURL.get(g.id)); artURL.delete(g.id); } await saveGame(g); renderGames(g.sys); toast('絵を探しています'); } });
  it.push({ label: '名前を変える', run: () => renameSheet(g) });
  if (g.short) it.push({ label: '使う部品: ' + (g.force ? CORE_NAME[g.force] : '自動'), sub: '動かない時や、動きがおかしい時に切り替えます', run: async () => { g.force = { '': 'fbneo', fbneo: 'mame2003_plus', mame2003_plus: '' }[g.force || '']; await saveGame(g); gameSheet(g); } });
  it.push({ label: '一覧から消す', class: 'danger', run: () => sheet('消しますか？', [{ label: '消す', class: 'danger', run: () => deleteGame(g) }, { label: 'やめる' }], `「${g.name}」と、その途中保存・絵をアプリから消します。元のファイルは消えません。`) }, { label: '閉じる' });
  sheet(g.name, it, 'ファイル: ' + g.file);
}
function renameSheet(g) {
  sheet('名前を変える', [{ label: '決定', class: 'main', run: async () => { const v = inp.value.trim(); if (v) { g.name = v; if (!g.art) g.noArt = 0; await saveGame(g); renderGames(g.sys); } } }, { label: 'やめる' }]);
  const inp = el('input', { value: g.name }); inp.style.cssText = 'font:inherit;padding:12px;border:1px solid var(--line);border-radius:8px;width:100%;user-select:text;-webkit-user-select:text';
  $('#sheet h2').after(inp);
}
const when = t => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
async function choose(g) {
  const [s, a] = await Promise.all([db.get('states', g.id + '/save'), db.get('states', g.id + '/auto')]);
  if (!s && !a) return play(g);
  const it = [];
  if (a) it.push({ t: a.time, label: '前に終わった所から', sub: when(a.time), run: () => play(g, 'auto') });
  if (s) it.push({ t: s.time, label: '途中保存から', sub: when(s.time), run: () => play(g, 'save') });
  it.sort((x, y) => y.t - x.t); it[0].class = 'main';
  it.push({ label: '最初から', run: () => play(g) }, { label: 'やめる' });
  sheet(g.name, it);
}
let artFor = null;
$('#pickArt').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && artFor) setArt(artFor, f); };
$('#pickGame').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (view !== 'home') importFiles(f, view); };
$('#back').onclick = () => goHome();
function goHome() { renderHome(); scrollTo(0, 0); refocus(); }

/* ---------- 更新 ---------- */
let updating = false;
$('#update').onclick = async () => {
  if (updating) return; updating = true; toast('確認しています…', 30000);
  try {
    let v;
    try { const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; v = await r.json(); } catch (e) { toast('更新を確認できませんでした。通信を確認してください。', 4000); return; }
    if ('caches' in window && navigator.serviceWorker && navigator.serviceWorker.controller) {
      /* 全部そろってから入れ替える（途中で切れても今の版が残る） */
      const c = await caches.open('retrog-shell');
      const list = (await c.keys()).map(q => q.url), got = [];
      await Promise.all(list.map(async u => { const r = await fetch(u + (u.includes('?') ? '&' : '?') + 'u=' + Date.now(), { cache: 'reload' }); if (r.ok) got.push([u, r]); else throw new Error(u); }));
      await Promise.all(got.map(([u, r]) => c.put(u, r)));
      const r = await navigator.serviceWorker.getRegistration(); if (r) r.update().catch(() => {});
    }
    sessionStorage.setItem('updated', v.version === VERSION ? `最新版です（v${VERSION}）` : `v${v.version} に更新しました`);
    location.reload();
  } catch (e) { toast('更新できませんでした。今の版のまま使えます。', 4000); } finally { updating = false; }
};
/* 更新用の取得がサービスワーカーの古い控えに当たらないよう、?u= 付きは sw.js が素通しする */

/* ---------- 音 ---------- */
let audio = null, sound = null, audioTry = 0, audioPos = 0, audioStill = 0;
const spatial = () => localStorage.getItem('retrog-3d') !== '0';     /* はじめはオン。設定を覚える */
function setSpatial(v) { localStorage.setItem('retrog-3d', v ? '1' : '0'); if (sound) sound.set(v); }
function makeAudio() {
  /* playback: 消音スイッチでも鳴らす。マイクを使わないので、AirPodsは高音質の聞く専用のまま、パッドとは別につながる */
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  if (audio && audio.state !== 'closed') return;
  audio = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  sound = buildSound(audio, audio.destination, spatial());
  /* 部品の「出口」を立体音の入口に差し替える */
  Object.defineProperty(audio, 'destination', { value: sound.input, configurable: true });
  audio.onstatechange = () => { if (audio.state !== 'running') audioBack(); };
}
function wakeAudio(tap) {
  try {
    makeAudio();
    if (audio.state !== 'running') audio.resume().catch(() => {});
    if (tap && !audio.primed) { const s = audio.createBufferSource(); s.buffer = audio.createBuffer(1, 1, 22050); s.connect(audio.destination); s.start(); audio.primed = true; }
  } catch (e) { console.warn(e); }
}
for (const t of ['touchend', 'click']) document.addEventListener(t, () => wakeAudio(true), { capture: true, passive: true });
/* AirPodsやパッドのつなぎ替えで音が止まったら、自動で戻す。ゲームと操作は止めない */
async function audioBack() {
  if (audioTry || !audio) return; audioTry = 1;
  try {
    for (const w of [150, 500, 1200, 2500]) {
      await sleep(w);
      if (document.visibilityState !== 'visible' || !audio.primed) return;
      if (audio.state === 'running') { sound.fadeIn(); return; }
      audio.resume().catch(() => {});
    }
    await sleep(300);
    if (audio.state !== 'running' && playing) toast('画面を一度さわると音が戻ります', 3500);
  } finally { audioTry = 0; }
}
async function restartAudio() { if (!audio || !audio.primed) return; try { await Promise.race([audio.suspend(), sleep(400)]); audio.resume().catch(() => {}); sound.fadeIn(); } catch (e) {} }
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) { let t; navigator.mediaDevices.addEventListener('devicechange', () => { clearTimeout(t); t = setTimeout(restartAudio, 400); }); }
setInterval(() => { /* 「鳴っている」のに時計が進まない時（つなぎ替えの後に起きる）も戻す */
  if (!audio || !playing || !playing.ready || document.visibilityState !== 'visible') { audioStill = 0; return; }
  if (audio.state !== 'running') return void audioBack();
  audioStill = audio.currentTime === audioPos ? audioStill + 1 : 0; audioPos = audio.currentTime;
  if (audioStill >= 2) { audioStill = 0; restartAudio(); }
}, 1000);

/* ---------- ゲームを動かす ---------- */
let playing = null;     /* { g, core, P, frame, state } */
const cover = (t, p) => { const c = $('#cover'); if (c.hidden) c.hidden = false; c.replaceChildren(el('b', { textContent: playing.g.name }), el('span', { textContent: t }), p === undefined ? '' : el('div', { class: 'meter' }, bar(p)), el('button', { class: 'nav', textContent: 'やめる', onclick: () => cancelPlay() })); if (padOn) focusFirst(); };
const bar = p => { const i = el('i'); i.style.width = Math.round(p * 100) + '%'; return i; };
class Cancel extends Error {}
function cancelPlay() { if (playing) { playing.cancel = true; playing.ac.abort(); if (!playing.ready) endStage(); } }

async function play(g, slot) {
  if (playing) return;
  const me = playing = { g, ac: new AbortController(), ready: false, cancel: false };
  const chk = () => { if (me.cancel || playing !== me) throw new Cancel(); };
  localStorage.setItem('retrog-launch', JSON.stringify({ id: g.id, name: g.name, t: Date.now() }));
  document.body.classList.add('playing'); $('#stage').hidden = false; $('#menu').hidden = true; $('#pad').hidden = true;
  closeSheet(); $('#toast').classList.remove('on'); wakeAudio(); layout(); cover('準備しています');
  const logs = [];
  let files, rom, cores;
  try {
    const raw = await db.get('roms', g.romKey);
    if (!raw) throw new Error('読み込んだゲームがiPhoneの中に見つかりません。「ゲームを追加」でもう一度選んでください。');
    const u = new Uint8Array(raw); chk();
    if (g.short) {
      rom = `/game/${g.short}.zip`; files = [{ path: rom, data: u }];
      const a = (await arcadeDB()).get(g.short);
      me.ar = a && a.ar; me.info = a;
      cores = g.force ? [g.force] : a ? [a.f && 'fbneo', a.m && 'mame2003_plus'].filter(Boolean) : ['fbneo', 'mame2003_plus'];
      if (!g.force && g.core && cores.includes(g.core)) cores = [g.core, ...cores.filter(c => c !== g.core)];
      const need = new Set(a ? [...a.pf, ...a.pm] : []); if (g.sys === 'neogeo') need.add('neogeo');
      me.missing = [];
      for (const n of need) {
        const d = await db.get('bios', n + '.zip') || await db.get('roms', 'arc:' + n);
        if (d) files.push({ path: `/game/${n}.zip`, data: new Uint8Array(d) }); else me.missing.push(n + '.zip');
      }
    } else {
      const d = g.inner ? unzipOne(u, rawName(u, g.inner)) : u;
      let x = extOf(g.inner || g.file); if (g.sys === 'md' && x === '68k') x = 'bin';
      rom = '/game/game.' + x; files = [{ path: rom, data: d }]; cores = [SYS[g.sys].core];
      if (g.sys === 'fc') { const b = await db.get('bios', 'disksys.rom'); if (b) files.push({ path: '/system/disksys.rom', data: new Uint8Array(b) }); else if (x === 'fds') me.missing = ['disksys.rom']; }
    }
    chk();
    let err;
    for (const core of cores) {
      try { await start(me, core, files, rom, slot, chk); err = null; break; }
      catch (e) {
        if (e instanceof Cancel || me.cancel) throw new Cancel();
        err = e; logs.push(`■ ${CORE_NAME[core]}\n${e.stack && !e.message ? e.stack : e.message}\n${me.P ? me.P.logs() : ''}`); dropFrame(me);
        if (e.net) break;
      }
    }
    if (err) throw err;
    localStorage.removeItem('retrog-launch');
    g.last = Date.now(); if (g.short) g.core = me.core; saveGame(g).catch(() => {});
  } catch (e) {
    localStorage.removeItem('retrog-launch');
    dropFrame(me);
    if (e instanceof Cancel || e.name === 'AbortError' || me.cancel) { if (playing === me) endStage(); return; }
    endStage();
    showError(`「${g.name}」を起動できませんでした`, explain(me, e, logs.join('\n')), `ファイル: ${g.file}（${g.size}バイト）\nゲーム機: ${SYS[g.sys].name}\n${logs.join('\n\n') || e.stack || ''}`, () => play(g, slot));
  }
}
function rawName(u, name) { const f = zipList(u).find(f => f.name === name); return f ? f.raw : name; }
function explain(me, e, log) {
  const r = [];
  if (/メモリ|memory|allocat/i.test(e.message + (log.match(/out of memory|Cannot enlarge memory/i) || ''))) r.push('iPhoneのメモリが足りない可能性があります。ほかのアプリを閉じてから、もう一度試してください。');
  if (me.missing && me.missing.length) r.push(`このゲームには、次のファイルも必要な可能性があります。「ゲームを追加」で一緒に入れてください:\n${me.missing.join('、')}`);
  if (me.g.short && !me.info) r.push(`「${me.g.short}.zip」という名前のゲームは、入っている部品の表にありません。ファイル名を元の名前（例: pacman.zip）に戻してから入れ直してください。`);
  const nf = [...new Set([...log.matchAll(/\]\s+(\S+)\s+NOT FOUND|with name (\S+) and CRC \S+ is required/g)].map(m => m[1] || m[2]))];
  if (nf.length) r.push(`ZIPの中に足りない、または版が違うファイルがあります: ${nf.slice(0, 8).join('、')}${nf.length > 8 ? ` ほか${nf.length - 8}個` : ''}\nエミュレータの版（FinalBurn Neo、またはMAME 2003-Plus）に合うZIPが必要です。`);
  if (/marked as not working/.test(log)) r.push('このゲームは、部品がまだ対応していないと記録されています。');
  if (/Not an iNES file/.test(log)) r.push('ファミコンのゲームファイルの形になっていません。ファイルが壊れているか、別の物です。');
  if (!r.length) r.push(e.message || String(e)); else r.unshift(e.message);
  return r.join('\n\n');
}
let keptCore = null;    /* 直前に使った部品だけ、組み立て済みで取っておく */
async function start(me, core, files, rom, slot, chk) {
  const nm = CORE_NAME[core]; me.core = core; me.P = null;
  cover('エミュレータ部品を読み込んでいます', 0);
  me.mod = keptCore && keptCore.core === core ? keptCore.m : null; if (!me.mod) keptCore = null;
  let js, wasm;
  try {
    const q = '?v=' + CORES_V;
    [js, wasm] = await Promise.all([getBin(`cores/${core}.js.bin${q}`, null, me.ac.signal), me.mod || getBin(`cores/${core}.wasm.bin${q}`, p => { if (playing === me && !me.cancel) { const i = $('#cover .meter i'); if (i) i.style.width = Math.round(p * 100) + '%'; } }, me.ac.signal)]);
  } catch (e) { e.net = true; throw e; }
  chk(); cover('起動しています');
  const f = me.frame = el('iframe', { src: 'player.html', title: 'ゲーム画面' }); $('#screen').replaceChildren(f);
  const w = await new Promise((ok, ng) => { const t = setTimeout(() => ng(new Error('ゲーム画面の土台が開きませんでした。')), 15000); f.onload = () => { clearTimeout(t); ok(f.contentWindow); }; });
  chk(); if (!w.P) throw new Error('ゲーム画面の土台を読み込めませんでした。「更新」を押してからもう一度試してください。');
  me.P = w.P;
  const [sram, st] = await Promise.all([db.get('srams', me.g.id), slot ? db.get('states', me.g.id + '/' + slot) : null]);
  /* 部品が変わると途中保存は読めないので、保存した時の部品で動かす */
  let slow;
  await Promise.race([
    w.P.boot({ core, js: new TextDecoder().decode(js), wasm, files: files.map(x => ({ path: x.path, data: x.data })), rom, sram: sram && new Uint8Array(sram), options: CORE_OPT[core], audio, ready: !!me.mod, onModule: m => { keptCore = { core, m }; }, onCrash: e => crashed(me, e) }),
    new Promise((_, ng) => { slow = setTimeout(() => ng(new Error('45秒待っても始まりませんでした。')), 45000); }),
    new Promise((_, ng) => { me.ac.signal.addEventListener('abort', () => ng(new Cancel()), { once: true }); })
  ]).finally(() => clearTimeout(slow));
  chk();
  if (st) {
    if (st.core !== core) toast('前と違う部品で起動したため、途中保存は使えません。', 4000);
    else { const n = w.P.frames(); while (w.P.frames() < n + 20 && !me.cancel) await sleep(30); w.P.load(new Uint8Array(st.data)); await sleep(120); }
  }
  chk();
  me.ready = true; $('#cover').hidden = true; me.sramCrc = sram ? crc32(new Uint8Array(sram)) : 0;
  heldPad = 0xFFFF; keysNow = 0; sent = 0; updatePad(); layout();
  me.tick = setInterval(() => { if (document.visibilityState === 'visible') saveSram(me).catch(() => {}); if (ratio() !== me.shown) layout(); }, 20000);
  me.look = setInterval(() => { if (ratio() !== me.shown) layout(); }, 500);
  if (sound) sound.fadeIn();
  if (audio && audio.state !== 'running') toast('画面を一度さわると音が出ます', 3500);
}
function crashed(me, e) {
  if (playing !== me || !me.ready) return;
  const log = me.P ? me.P.logs() : '';
  endStage(); showError(`「${me.g.name}」が途中で止まりました`, (e && e.message || String(e)) + '\n\n一覧から、もう一度始められます。', `部品: ${CORE_NAME[me.core]}\n${log}`, () => choose(me.g));
}
function dropFrame(me) { clearInterval(me.tick); clearInterval(me.look); if (me.frame) { try { me.P && me.P.stop(); } catch (e) {} me.frame.remove(); me.frame = null; me.P = null; } }
function endStage() {
  const me = playing; if (!me) return; dropFrame(me); playing = null;
  $('#stage').hidden = true; $('#cover').hidden = true; $('#menu').hidden = true; $('#pad').hidden = true; $('#cover').replaceChildren(); document.body.classList.remove('playing');
  heldNav = 0xFFFF; if (view !== 'home') { const y = scrollY; renderGames(view); scrollTo(0, y); focusGame(me.g.id); }
}
async function saveState(me, slot) {
  const d = me.P.save();
  await db.put('states', me.g.id + '/' + slot, { time: Date.now(), core: me.core, version: VERSION, data: d.buffer });
  stateKeys.add(me.g.id + '/' + slot);
}
async function saveSram(me) {
  const d = me.P && me.P.sram(); if (!d || !d.length) return;
  const c = crc32(d); if (c === me.sramCrc) return;
  if (!me.sramCrc && d.every(x => x === d[0])) return;
  await db.put('srams', me.g.id, d.slice().buffer); me.sramCrc = c;
}
let plays = 0;
async function quitGame() {
  const me = playing; if (!me) return;
  let bad = '';
  try { await saveSram(me); } catch (e) { bad = whyDB(e); }
  try { await saveState(me, 'auto'); } catch (e) { bad = bad || (/対応していません/.test(e.message) ? '' : whyDB(e)); }
  endStage();
  /* 何本も続けて遊ぶとiPhoneのメモリがたまるので、一覧に戻った時に静かに開き直す */
  if (++plays >= 10 && !bad) { sessionStorage.setItem('retrog-view', JSON.stringify([me.g.sys, me.g.id])); location.reload(); return; }
  if (bad) toast(bad, 5000);
}
document.addEventListener('visibilitychange', () => {
  const me = playing;
  if (document.visibilityState === 'hidden') {
    if (me && me.ready) { me.P.pause(true); saveSram(me).catch(() => {}); try { saveState(me, 'auto').catch(() => {}); } catch (e) {} }
  } else {
    restartAudio();
    if (me && me.ready && $('#menu').hidden) me.P.pause(false);
    else if (!me && view !== 'home') queueArt(gamesOf(view));
  }
});

/* ---------- ゲーム中のメニュー ---------- */
const canResume = () => stateKeys.has(playing.g.id + '/save');
function openMenu() {
  const me = playing; if (!me || !me.ready || !$('#menu').hidden) return;
  releaseAll(); me.P.pause(true); drawMenu();
}
function drawMenu(keep) {
  const me = playing, g = me.g, at = keep && [...document.querySelectorAll('#menu .nav')].indexOf(cur);
  const b = (label, run, cls, sub) => el('button', { class: 'nav ' + (cls || ''), onclick: run }, label, sub ? el('small', { textContent: sub }) : null);
  const turn = { auto: '自動', 0: '回さない', 90: '右へ90°', 270: '左へ90°' };
  $('#menu').replaceChildren(el('div', { class: 'panel' }, el('div', { class: 'grid' },
    b('ゲームに戻る', closeMenu, 'main'),
    b('途中保存', async () => { try { await saveState(me, 'save'); await saveSram(me); toast('途中保存しました'); drawMenu(true); } catch (e) { toast(e.message && /対応/.test(e.message) ? e.message : whyDB(e), 4500); } }),
    canResume() ? b('途中保存の所へ戻る', async () => { const s = await db.get('states', g.id + '/save'); if (!s) return; if (s.core !== me.core) return toast('別の部品で保存した物なので読めません。', 4000); closeMenu(); me.P.load(new Uint8Array(s.data)); toast('途中保存の所へ戻りました'); }) : null,
    b('終了して一覧へ戻る', () => quitGame(), '', '今の所を自動で覚えます'),
    b('立体音: ' + (spatial() ? 'オン' : 'オフ'), () => { setSpatial(!spatial()); drawMenu(true); toast(spatial() ? '立体音をオンにしました' : '立体音をオフにしました'); }, '', 'AirPodsなどのイヤホン用'),
    b('最初からやり直す', () => { closeMenu(); me.P.restart(); }),
    b('画面の向き: ' + turn[g.rot === undefined ? 'auto' : g.rot], async () => { g.rot = { auto: 0, 0: 90, 90: 270, 270: undefined }[g.rot === undefined ? 'auto' : g.rot]; layout(); drawMenu(true); await saveGame(g); }),
    b('パッドのA/BとX/Y: ' + (swap() ? '入れ替え' : '標準'), () => { localStorage.setItem('retrog-swap', swap() ? '' : '1'); drawMenu(true); }, '', 'Backbone Proのボタン用'))));
  $('#menu').hidden = false;
  const n = [...document.querySelectorAll('#menu .nav')]; if (at >= 0 && n[at]) setCur(n[at]); else focusFirst();
}
function closeMenu() { if (!playing) return; $('#menu').hidden = true; heldPad = 0xFFFF; playing.P.pause(false); updatePad(); if (audio && audio.state !== 'running') audio.resume().catch(() => {}); }
const swap = () => localStorage.getItem('retrog-swap') === '1';

/* ---------- 画面の大きさ（割合を守って最大に） ---------- */
function ratio() {
  const me = playing; if (!me) return 4 / 3;
  if (me.ar) { const [a, b] = me.ar.split(':'); if (+a && +b) return a / b; }
  const v = me.P && me.ready ? me.P.aspect() : 0; return v > 0.3 && v < 4 ? v : 4 / 3;
}
let deg = 0;
function layout() {
  const me = playing; if (!me) return;
  const st = $('#stage'), vw = st.clientWidth, vh = st.clientHeight, a = me.shown = ratio();
  const area = (w, h) => { const x = Math.min(w, h * a); return x * x / a; };
  if (me.g.rot !== undefined) deg = me.g.rot;
  /* 縦向きロックのままでも、横のゲームは横いっぱいに出す */
  else deg = vh > vw && area(vh, vw) > area(vw, vh) * 1.3 ? 90 : 0;
  const side = deg !== 0, W = side ? vh : vw, H = side ? vw : vh, t = $('#turn');
  t.style.width = W + 'px'; t.style.height = H + 'px';
  t.style.transform = deg === 90 ? `translate(${vw}px,0) rotate(90deg)` : deg === 270 ? `translate(0,${vh}px) rotate(270deg)` : 'none';
  const c = getComputedStyle($('#safe')), s = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat);
  const ins = deg === 90 ? [s[1], s[2], s[3], s[0]] : deg === 270 ? [s[3], s[0], s[1], s[2]] : s;   /* 上右下左 */
  const w = Math.min(W, H * a), h = w / a, sc = $('#screen');
  let y = (H - h) / 2;
  if (!padOn && H > W) y = Math.max(0, Math.min(y, ins[0] + (H - ins[0] - ins[2] - h) * 0.06));
  sc.style.cssText = `width:${w}px;height:${h}px;left:${(W - w) / 2}px;top:${y}px`;
  if (!$('#pad').hidden) drawPad(W, H, ins, y + h);
}
const relayout = () => { layout(); setTimeout(layout, 250); setTimeout(layout, 700); };
addEventListener('resize', relayout); addEventListener('orientationchange', relayout);

/* ---------- 画面コントローラー ---------- */
const RP = { b: 0, y: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7, a: 8, x: 9, l: 10, r: 11 };
let padBtns = [], keysTouch = 0, keysPad = 0, keysNow = 0, sent = 0, crossTouch = new Map();
function drawPad(W, H, ins, below) {
  const p = $('#pad'), tall = H > W, k = SYS[playing.g.sys].keys || {};
  const u = Math.max(46, Math.min(66, Math.min(W, H) * (tall ? 0.152 : 0.158)));
  const L = Math.max(ins[3], 10), R = Math.max(ins[1], 10), B = Math.max(ins[2], 12), T = Math.max(ins[0], 10);
  padBtns = []; p.replaceChildren();
  const add = (id, x, y, w, h, cls, txt) => {
    const n = el('i', { class: cls }, txt, k[id] ? el('small', { textContent: k[id] }) : null);
    n.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;` + (cls === 'round' ? `font-size:${u * 0.36}px` : '');
    p.append(n); padBtns.push({ id, n, cls }); return n;
  };
  const cs = u * 2.9, by = tall ? H - B - u * 1.7 - cs : H - B - cs - (H > u * 5.6 ? u * 0.45 : 0);
  const cross = add('cross', L, by, cs, cs, 'cross', '');
  cross.innerHTML = '<svg viewBox="0 0 90 90"><path d="M32 4h26a5 5 0 0 1 5 5v18h18a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H63v18a5 5 0 0 1-5 5H32a5 5 0 0 1-5-5V63H9a5 5 0 0 1-5-5V32a5 5 0 0 1 5-5h18V9a5 5 0 0 1 5-5z"/><path class="d" data-d="4" d="M45 11l8 11H37z"/><path class="d" data-d="5" d="M45 79l8-11H37z"/><path class="d" data-d="6" d="M11 45l11-8v16z"/><path class="d" data-d="7" d="M79 45l-11-8v16z"/></svg>';
  const cx = W - R - cs / 2, cy = by + cs / 2, o = u * 0.97;
  add('x', cx - u / 2, cy - o - u / 2, u, u, 'round', 'X'); add('b', cx - u / 2, cy + o - u / 2, u, u, 'round', 'B');
  add('y', cx - o - u / 2, cy - u / 2, u, u, 'round', 'Y'); add('a', cx + o - u / 2, cy - u / 2, u, u, 'round', 'A');
  const lw = u * 1.5, lh = u * 0.72, ly = tall ? Math.max(by - lh - u * 0.45, Math.min(below + 10, by - lh - 6)) : T;
  add('l', L, ly, lw, lh, 'pill', 'L'); add('r', W - R - lw, ly, lw, lh, 'pill', 'R');
  const sw = u * 1.34, sh = u * 0.62;
  if (tall) {
    const sy = H - B - sh - u * 0.2;
    add('select', W / 2 - sw - 8, sy, sw, sh, 'pill', 'SELECT'); add('start', W / 2 + 8, sy, sw, sh, 'pill', 'START');
    add('menu', W / 2 - sw / 2, ly + (lh - sh) / 2, sw, sh, 'pill', '≡ メニュー');
  } else {
    /* 横画面: 指が絵にかからないよう左右の端に寄せる */
    const sy = T + lh + 8;
    add('select', L, sy, sw, sh, 'pill', 'SELECT'); add('start', W - R - sw, sy, sw, sh, 'pill', 'START');
    add('menu', L + lw + 10, T, sw, lh, 'pill', '≡ メニュー');
  }
}
function touchPad(e) {
  e.preventDefault();
  if (e.type === 'touchend') wakeAudio(true);
  if (!playing || !playing.ready || !$('#menu').hidden) return;
  let bits = 0, menu = false; const live = new Set();
  const list = e.touches || [e];
  for (const t of list) {
    const id = t.identifier || 0; live.add(id);
    for (const b of padBtns) {
      const r = b.n.getBoundingClientRect(), dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
      if (b.cls === 'cross') {
        const rad = r.width / 2;
        if (crossTouch.get(id) || (Math.hypot(dx, dy) < rad * 1.3 && e.type === 'touchstart')) {
          crossTouch.set(id, true);
          const x = deg === 90 ? dy : deg === 270 ? -dy : dx, y = deg === 90 ? -dx : deg === 270 ? dx : dy, d = Math.hypot(x, y);
          if (d > rad * 0.2) { if (Math.abs(x) > d * 0.38) bits |= 1 << (x < 0 ? 6 : 7); if (Math.abs(y) > d * 0.38) bits |= 1 << (y < 0 ? 4 : 5); }
        }
      } else if (crossTouch.get(id)) continue;
      else if (b.cls === 'round') { if (Math.hypot(dx, dy) < r.width * 0.64) bits |= 1 << RP[b.id]; }
      else if (Math.abs(dx) < r.width / 2 + 7 && Math.abs(dy) < r.height / 2 + 6) { if (b.id === 'menu') menu = e.type === 'touchstart'; else bits |= 1 << RP[b.id]; }
    }
  }
  for (const k of crossTouch.keys()) if (!live.has(k)) crossTouch.delete(k);
  keysTouch = bits; pushKeys();
  for (const b of padBtns) if (b.id !== 'cross') b.n.classList.toggle('on', b.id !== 'menu' && !!(bits & (1 << RP[b.id]))); else b.n.querySelectorAll('.d').forEach(d => d.classList.toggle('on', !!(bits & (1 << d.dataset.d))));
  if (menu) openMenu();
}
for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) $('#pad').addEventListener(t, touchPad, { passive: false });
/* パッド使用中は画面にボタンが無いので、画面をさわるとメニューを開く */
$('#stage').addEventListener('click', e => { if (playing && playing.ready && padOn && $('#menu').hidden && !e.target.closest('#menu')) openMenu(); });
$('#menu').addEventListener('click', e => { if (e.target.id === 'menu') { e.stopPropagation(); closeMenu(); } });
document.addEventListener('gesturestart', e => e.preventDefault());
function pushKeys() {
  keysNow = keysTouch | keysPad; if (!playing || !playing.ready) return;
  const ch = keysNow ^ sent; if (!ch) return;
  for (let i = 0; i < 12; i++) if (ch & (1 << i)) playing.P.input(i, keysNow >> i & 1);
  sent = keysNow;
}
function releaseAll() { keysTouch = keysPad = 0; crossTouch.clear(); pushKeys(); }
function updatePad() {
  const show = !!playing && playing.ready && !padOn;
  if (show === !$('#pad').hidden) { if (playing) layout(); return; }
  if (!show) { keysTouch = 0; crossTouch.clear(); pushKeys(); }
  $('#pad').hidden = !show; layout();
}

/* ---------- Backbone Pro などのパッド ---------- */
let padOn = false, heldNav = 0, heldPad = 0, cur = null, repAt = 0, repKey = 0, comboAt = 0;
function readPad() {
  let list; try { list = navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected !== false) : []; } catch (e) { list = []; }
  if (!list.length) return null;
  let m = 0;
  for (const p of list) {
    p.buttons.forEach((b, i) => { if (i < 17 && (b.pressed || b.value > 0.5)) m |= 1 << i; });
    const x = p.axes[0] || 0, y = p.axes[1] || 0;
    if (x < -0.5) m |= 1 << 14; if (x > 0.5) m |= 1 << 15; if (y < -0.5) m |= 1 << 12; if (y > 0.5) m |= 1 << 13;
  }
  return m;
}
function setPadOn(on) {
  if (on === padOn) return; padOn = on;
  if (!on) { keysPad = 0; pushKeys(); }
  if (playing && playing.ready) { updatePad(); toast(on ? 'パッドで操作中　メニュー: L2とR2を同時' : 'パッドが外れました。画面のボタンで続けられます。', 3200); }
  if (on) { if (!cur || !cur.isConnected) focusFirst(); } else if (cur) { cur.classList.remove('focus'); }
}
const STD = [0, 8, 1, 9, 10, 11, -1, -1, 2, 3, -1, -1, 4, 5, 6, 7], SWP = [8, 0, 9, 1, 10, 11, -1, -1, 2, 3, -1, -1, 4, 5, 6, 7];
function padLoop(now) {
  requestAnimationFrame(padLoop);
  const m = document.visibilityState === 'visible' ? readPad() : 0;
  if (m === null) { setPadOn(false); return; }
  setPadOn(true);
  if (playing && playing.ready && $('#menu').hidden && $('#error').hidden) {
    /* メニュー: L2+R2、または SELECT+START を長押し */
    const lr = (m & 0xC0) === 0xC0, ss = (m & 0x300) === 0x300;
    if (ss) comboAt = comboAt || now; else comboAt = 0;
    if ((lr && (heldPad & 0xC0) !== 0xC0) || (ss && now - comboAt > 700)) { comboAt = 0; heldNav = 0xFFFF; openMenu(); return; }
    const held = heldPad; heldPad = held === 0xFFFF && m ? 0xFFFF : m;   /* 決定に使った指が離れるまで、ゲームへは送らない */
    let k = 0; if (heldPad !== 0xFFFF) { const map = swap() ? SWP : STD; for (let i = 0; i < 16; i++) if (m & (1 << i) && map[i] >= 0) k |= 1 << map[i]; }
    keysPad = k; pushKeys(); return;
  }
  if (heldNav === 0xFFFF) { if (m) return; heldNav = 0; }
  const down = m & ~heldNav; heldNav = m;
  const dirs = m & 0xF000;
  if (!dirs) repKey = 0; else if (dirs !== repKey) { repKey = dirs; repAt = now + 380; move(dirs); } else if (now > repAt) { repAt = now + 95; move(dirs); }
  if (down & 1 && cur && cur.isConnected) {
    if (/ゲームを追加|絵を選ぶ|全文コピー/.test(cur.textContent)) { const c = cur; c.click(); if (!/全文コピー/.test(c.textContent)) toast('ファイルを選ぶ時だけは、画面のボタンを指で押してください。', 3500); } else cur.click();
  } else if (down & 2) {
    if (!$('#error').hidden) $('#error .main').click(); else if (!$('#sheet').hidden) closeSheet(); else if (playing && !$('#menu').hidden) closeMenu(); else if (playing) cancelPlay(); else if (view !== 'home') goHome();
  } else if (down & 12 && !playing && $('#sheet').hidden && $('#error').hidden && cur) { const r = cur.closest('.game'); if (r) r.querySelector('.more').click(); }
}
function layer() { return !$('#error').hidden ? $('#error') : playing ? (!$('#menu').hidden ? $('#menu') : $('#cover')) : !$('#sheet').hidden ? $('#sheet') : document.body; }
const navs = () => [...layer().querySelectorAll('.nav')].filter(n => n.offsetParent !== null);
function setCur(n) {
  if (cur) cur.classList.remove('focus'); cur = n; if (!n) return;
  if (!playing && !n.closest('#sheet,#error')) { const r = n.closest('.game'); lastFocus[view] = r ? r.dataset.id : n.dataset.key || lastFocus[view]; }
  if (padOn) { n.classList.add('focus'); if (!n.closest('#bar')) n.scrollIntoView({ block: 'center' }); }
}
function focusFirst() { const a = navs(); setCur(a.find(n => n.classList.contains('sys') || n.classList.contains('play')) || (layer() === document.body ? $('.head .main') : null) || a[0] || null); }
function focusGame(id) { const n = document.querySelector(`[data-id="${CSS.escape(id)}"] .play`); n ? setCur(n) : focusFirst(); }
function refocus() { const k = lastFocus[view]; const n = layer() === document.body && k && (document.querySelector(`[data-id="${CSS.escape(k)}"] .play`) || document.querySelector(`[data-key="${CSS.escape(k)}"]`)); n ? setCur(n) : focusFirst(); }
function move(d) {
  const a = navs(); if (!cur || !a.includes(cur)) return focusFirst();
  const r = cur.getBoundingClientRect(), side = playing && deg;
  /* 90度回して出している時は、見た目の方向に直す */
  let v = d & 0x1000 ? [0, -1] : d & 0x2000 ? [0, 1] : d & 0x4000 ? [-1, 0] : [1, 0];
  if (side === 90) v = [-v[1], v[0]]; else if (side === 270) v = [v[1], -v[0]];
  let best = null, bs = 1e9;
  for (const n of a) {
    if (n === cur) continue; const q = n.getBoundingClientRect();
    const dx = q.left + q.width / 2 - r.left - r.width / 2, dy = q.top + q.height / 2 - r.top - r.height / 2;
    const f = dx * v[0] + dy * v[1]; if (f < 6) continue;
    const gap = v[0] ? Math.max(0, Math.max(q.top - r.bottom, r.top - q.bottom)) : Math.max(0, Math.max(q.left - r.right, r.left - q.right));
    if (v[0] && gap > 0) continue;
    const s = f + gap * 3 + Math.abs(v[0] ? dy : dx) * 0.3; if (s < bs) { bs = s; best = n; }
  }
  if (best) setCur(best);
}
addEventListener('gamepadconnected', () => setPadOn(true));
addEventListener('gamepaddisconnected', () => { if (readPad() === null) setPadOn(false); });

/* ---------- はじまり ---------- */
(async () => {
  renderHome(); requestAnimationFrame(padLoop);
  if (!window.indexedDB || !window.WebAssembly) return showError('このブラウザでは動きません', 'iPhoneを新しいiOSにして、Safariからホーム画面に追加してください。', '');
  try {
    for (const g of await db.all('games')) games.set(g.id, g);
    stateKeys = new Set(await db.keys('states'));
    /* 新しい版では、見つからなかった絵をもう一度探す */
    for (const g of games.values()) if (g.noArt && g.noArt !== VERSION) g.noArt = 0;
  } catch (e) { showError('保存したデータを開けませんでした', 'アプリを一度閉じて、開き直してください。', String(e && e.stack || e)); }
  const back = sessionStorage.getItem('retrog-view');
  if (back) { sessionStorage.removeItem('retrog-view'); const [s, id] = JSON.parse(back); renderGames(s); focusGame(id); }
  else if (view === 'home') { renderHome(); if (padOn) focusFirst(); } else renderGames(view);
  const m = sessionStorage.getItem('updated'); if (m) { sessionStorage.removeItem('updated'); toast(m, 3500); }
  const l = localStorage.getItem('retrog-launch');
  if (l) { localStorage.removeItem('retrog-launch'); try { const j = JSON.parse(l); showError(`前回「${j.name}」の起動中にアプリが止まりました`, 'このゲームがiPhoneのメモリに入り切らないか、ファイルが合っていない可能性があります。ほかのゲームはそのまま遊べます。', `起動した時刻: ${new Date(j.t).toLocaleString('ja-JP')}\n番号: ${j.id}`); } catch (e) {} }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(async () => {
      /* 古い部品の控えを片付け、残りの部品は手が空いた時に取っておく（通信なしで遊べるように） */
      const c = await caches.open('retrog-cores'); for (const q of await c.keys()) if (!q.url.endsWith('?v=' + CORES_V)) await c.delete(q);
      await sleep(6000);
      const used = new Set([...games.values()].flatMap(g => g.short ? ['fbneo', 'mame2003_plus'] : [SYS[g.sys].core]));
      for (const core of used) for (const x of ['js', 'wasm']) { while (playing) await sleep(4000); const u = new URL(`cores/${core}.${x}.bin?v=${CORES_V}`, location.href).href; if (!await c.match(u)) { const r = await fetch(u); await r.arrayBuffer(); } }
    }).catch(e => console.warn('控えを作れません', e));
  }
})();
