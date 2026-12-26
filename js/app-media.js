// ---------- Som de fundo (ambiente) ----------
let ambCtx = null, ambBus = null, ambNodes = [];
const AMBIENT_SOUNDS = [
  { id: 'chuva', icon: '🌧️', name: 'Chuva', sub: 'Chuva constante e calma' },
  { id: 'mar', icon: '🌊', name: 'Mar', sub: 'Ondas do oceano' },
  { id: 'vento', icon: '🌬️', name: 'Vento', sub: 'Brisa e ventania' },
  { id: 'fogo', icon: '🔥', name: 'Fogueira', sub: 'Crepitar de brasas' },
  { id: 'grilos', icon: '🌙', name: 'Noite', sub: 'Grilos e silêncio' },
  { id: 'riacho', icon: '🏞️', name: 'Riacho', sub: 'Água corrente' },
  { id: 'branco', icon: '⬜', name: 'Ruído branco', sub: 'Foco e concentração' },
  { id: 'rosa', icon: '🌸', name: 'Ruído rosa', sub: 'Som suave e acolhedor' }
];
function ambNoise(type) {
  const rate = ambCtx.sampleRate;
  const buf = ambCtx.createBuffer(1, rate * 4, rate);
  const ch = buf.getChannelData(0);
  if (type === 'white') {
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  } else if (type === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < ch.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
      ch[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    let last = 0;
    for (let i = 0; i < ch.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      ch[i] = last * 3.5;
    }
  }
  const src = ambCtx.createBufferSource();
  src.buffer = buf; src.loop = true;
  return src;
}
function ambLfo(freq, depth, target, base) {
  const osc = ambCtx.createOscillator();
  osc.frequency.value = freq;
  const lg = ambCtx.createGain();
  lg.gain.value = depth;
  const g = ambCtx.createGain();
  g.gain.value = base;
  osc.connect(lg).connect(g.gain);
  g.connect(target);
  osc.start();
  return osc;
}
function ambBuilder(id) {
  const ctx = ambCtx;
  const g = ctx.createGain(); g.gain.value = 1;
  const out = ctx.createGain();
  const st = { stop: [] };
  switch (id) {
    case 'chuva': {
      const src = ambNoise('white');
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 260;
      src.connect(lp); lp.connect(hp); hp.connect(g);
      const lfo = ambLfo(5, 0.12, g.gain, 0.45);
      st.stop.push(src, lfo);
      break;
    }
    case 'mar': {
      const src = ambNoise('brown');
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 320; bp.Q.value = 0.55;
      src.connect(bp); bp.connect(g);
      const lfo = ambLfo(0.07, 0.42, g.gain, 0.5);
      st.stop.push(src, lfo);
      break;
    }
    case 'vento': {
      const src = ambNoise('pink');
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.35;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120;
      src.connect(bp); bp.connect(hp); hp.connect(g);
      const lfo = ambLfo(0.1, 0.16, g.gain, 0.4);
      st.stop.push(src, lfo);
      break;
    }
    case 'fogo': {
      const src = ambNoise('brown');
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 950;
      src.connect(lp); lp.connect(g);
      const lfo = ambLfo(0.7, 0.22, g.gain, 0.55);
      const crackle = ctx.createBufferSource();
      crackle.buffer = ambNoise('white').buffer;
      crackle.loop = true;
      const cbp = ctx.createBiquadFilter(); cbp.type = 'bandpass'; cbp.frequency.value = 2400; cbp.Q.value = 2;
      const cg = ctx.createGain(); cg.gain.value = 0;
      crackle.connect(cbp); cbp.connect(cg); cg.connect(g);
      const timer = setInterval(() => {
        if (Math.random() < 0.5) {
          const t = ctx.currentTime;
          cg.gain.cancelScheduledValues(t);
          cg.gain.setValueAtTime(0.02 + Math.random() * 0.25, t);
          cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + Math.random() * 0.12);
        }
      }, 90);
      st.stop.push(src, lfo, crackle);
      st.timer = timer;
      break;
    }
    case 'grilos': {
      for (const f of [4300, 4600, 5000]) {
        const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
        const og = ctx.createGain(); og.gain.value = 0;
        const flfo = ctx.createOscillator(); flfo.frequency.value = 3 + Math.random() * 2;
        const flg = ctx.createGain(); flg.gain.value = 70;
        flfo.connect(flg).connect(osc.frequency);
        const glfo = ctx.createOscillator(); glfo.frequency.value = 2 + Math.random() * 0.6;
        const glg = ctx.createGain(); glg.gain.value = 0.2;
        glfo.connect(glg).connect(og.gain);
        osc.connect(og); og.connect(g);
        osc.start(); flfo.start(); glfo.start();
        st.stop.push(osc, flfo, glfo);
      }
      break;
    }
    case 'riacho': {
      const src = ambNoise('pink');
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 0.3;
      src.connect(lp); lp.connect(g);
      const src2 = ambNoise('pink');
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 1.6;
      const g2 = ctx.createGain(); g2.gain.value = 0.25;
      src2.connect(bp); bp.connect(g2); g2.connect(g);
      const lfo = ambLfo(0.35, 0.12, g2.gain, 0.25);
      const lfo2 = ambLfo(0.9, 0.15, bp.frequency, 1700);
      st.stop.push(src, src2, lfo, lfo2);
      break;
    }
    case 'branco': {
      const src = ambNoise('white');
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
      src.connect(lp); lp.connect(g);
      g.gain.value = 0.5;
      st.stop.push(src);
      break;
    }
    case 'rosa': {
      const src = ambNoise('pink');
      src.connect(g);
      g.gain.value = 0.5;
      st.stop.push(src);
      break;
    }
  }
  g.connect(out); out.connect(ambBus);
  st.start = () => { for (const n of st.stop) { if (n.start) { try { n.start(); } catch (e) {} } } };
  st.stopAll = () => {
    if (st.timer) clearInterval(st.timer);
    for (const n of st.stop) {
      if (n.stop) { try { n.stop(); } catch (e) {} }
      try { n.disconnect(); } catch (e) {}
    }
    try { g.disconnect(); out.disconnect(); } catch (e) {}
  };
  return st;
}
function ensureAmbCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { toast('Áudio não suportado neste navegador.'); return false; }
  if (!ambCtx) {
    ambCtx = new AC();
    ambBus = ambCtx.createGain();
    ambBus.gain.value = state.amb.vol;
    ambBus.connect(ambCtx.destination);
  }
  if (ambCtx.state === 'suspended') ambCtx.resume().catch(() => {});
  return true;
}
function ambStop() {
  for (const n of ambNodes) { try { n.stopAll(); } catch (e) {} }
  ambNodes = [];
  state.amb.playing = false;
}
function ambToggle(id) {
  if (!id || !AMBIENT_SOUNDS.some((s) => s.id === id)) return;
  if (state.amb.id === id && state.amb.playing) {
    ambStop();
    state.amb.id = null;
  } else {
    if (!ensureAmbCtx()) return;
    ambStop();
    state.amb.id = id;
    const b = ambBuilder(id);
    ambNodes = [b];
    b.start();
    state.amb.playing = true;
  }
  persistAmb();
  renderAmb();
}
function persistAmb() {
  if (state.db) putKV('amb', { id: state.amb.id, vol: state.amb.vol });
}
function renderAmb() {
  const list = $('amb-list');
  if (!list) return;
  let html = `<div class="section">Som de fundo</div>
    <div class="p-vol" style="padding:6px 12px 4px">
      <span class="pl">🔊</span>
      <input type="range" id="amb-vol" min="0" max="1" step="0.05" value="${state.amb.vol}">
    </div>
    <div class="p-vol" style="padding:4px 12px 12px">
      <button class="btn ${state.amb.playing ? '' : 'secondary'}" style="margin:0;flex:1" onclick="ambToggle('${state.amb.id || ''}')">${state.amb.playing ? '⏹ Parar som' : '▶ Tocar'}</button>
    </div>`;
  for (const s of AMBIENT_SOUNDS) {
    const active = state.amb.id === s.id && state.amb.playing;
    const grad = { chuva: 'b', mar: 'c', fogo: 'd', grilos: 'a' }[s.id] || 'e';
    html += `<div class="item ${active ? 'active' : ''}" data-amb="${s.id}">
      <div class="art grad-${grad}">${s.icon}</div>
      <div class="mid"><div class="it-title">${esc(s.name)}</div><div class="it-sub">${esc(s.sub)}${active ? ' · Tocando' : ''}</div></div>
      <button class="like ${active ? 'fav' : ''}">${active ? '⏸' : '▶'}</button>
    </div>`;
  }
  list.innerHTML = html;
  list.querySelectorAll('[data-amb]').forEach((row) => {
    row.onclick = () => ambToggle(row.dataset.amb);
  });
  const v = $('amb-vol');
  if (v) v.oninput = () => {
    state.amb.vol = +v.value;
    if (ambBus) ambBus.gain.value = state.amb.vol;
    persistAmb();
  };
}

// ---------- Tabs ----------
function selectTab(tab, updateDetail) {
  // Valida o alvo ANTES de mexer nas classes: remover 'active' de todas as
  // abas e so depois falhar em ativar a nova deixava a tela sem nada visivel
  // (branco) se a funcao fosse chamada com um nome de aba invalido.
  const target = $('tab-' + tab);
  if (!target) return;
  if (multiSelect) exitMultiSelect();
  state.tab = tab;
  state.detail = null;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const navEl = $('nav');
  const activeBtn = navEl.querySelector('button.active');
  if (activeBtn) navEl.scrollLeft = Math.max(0, activeBtn.offsetLeft - (navEl.clientWidth - activeBtn.offsetWidth) / 2);
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  target.classList.add('active');
  $('search-wrap').classList.toggle('hidden', tab === 'pet');
  if (tab === 'pet') renderPet();
  $('addPlaylistBtn').classList.toggle('hidden', tab !== 'playlists');
  $('back').classList.remove('show');
  updateTitle();
}
let detailBackStack = null;
function openDetail(d) {
  // Mesmo criterio de selectTab: checa o alvo antes de remover 'active' de
  // tudo, para nunca deixar a tela sem aba visivel.
  const target = $('tab-detail');
  if (!target) return;
  state.detail = d;
  detailBackStack = state.tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  target.classList.add('active');
  document.querySelectorAll('nav button').forEach((b) => b.classList.remove('active'));
  $('back').classList.add('show');
  $('title').textContent = d.name;
  $('addPlaylistBtn').classList.add('hidden');
  renderDetail();
}
function renderDetail() {
  const d = state.detail;
  if (!d || !$('detail-list')) return;
  if (d.type === 'playlist') {
    $('detail-list').innerHTML = `<div class="section">${(d.songs || []).length} músicas</div>`;
    $('detail-list').innerHTML += `<div class="item" onclick="addSongsToPlaylist('${d.id}')"><div class="art grad-a">＋</div><div class="mid"><div class="it-title" style="color:var(--primary)">Adicionar músicas</div></div></div>`;
    renderDetailSongs();
    return;
  }
  $('detail-list').innerHTML = `<div class="section">${esc(d.type === 'album' ? d.artist : '')}${d.type === 'album' ? ' · ' : ''}${(d.songs || []).length} músicas</div>`;
  renderDetailSongs();
}
function renderDetailSongs() {
  const d = state.detail;
  const list = $('detail-list');
  let html = list.innerHTML;
  for (const s of d.songs) {
    html += `<div class="item" data-id="${s.id}">
      <div class="art" id="da-${s.id}"></div>
      <div class="mid"><div class="it-title">${esc(s.title)}</div><div class="it-sub">${esc(s.album)}</div></div>
      <button class="like ${state.favs.has(s.id) ? 'fav' : ''}" onclick="event.stopPropagation();toggleFav(&quot;${s.id}&quot;)">${state.favs.has(s.id) ? '♥' : '♡'}</button>
    </div>`;
  }
  list.innerHTML = html;
  list.querySelectorAll('[data-id]').forEach((row) => {
    const s = d.songs.find((x) => x.id === row.dataset.id);
    row.onclick = () => playList(d.songs, s);
    renderArt(row.querySelector('.art'), s, '');
  });
}
async function addSongsToPlaylist(plId) {
  closeModal();
  const list = $('modal');
  const pl = state.playlists.find((p) => p.id === plId);
  list.innerHTML = `<h3>Adicionar à playlist</h3><div class="list" style="max-height:60vh;overflow-y:auto;padding:0">`;
  for (const s of state.songs) {
    const already = (pl.songIds || []).includes(s.id);
    list.innerHTML += `<div class="mrow" data-s="${s.id}">${already ? '✓ ' : ''}${esc(s.title)} — ${esc(s.artist)}</div>`;
  }
  list.innerHTML += `</div><div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
  $('modal-wrap').classList.add('show');
  list.querySelectorAll('[data-s]').forEach((row) => {
    row.onclick = async () => {
      const p = state.playlists.find((x) => x.id === plId);
      if (!(p.songIds || []).includes(row.dataset.s)) {
        p.songIds = p.songIds || [];
        p.songIds.push(row.dataset.s);
        await putPlaylist(p);
        toast('Adicionada à playlist');
        state.detail.songs = state.songs.filter((x) => (p.songIds || []).includes(x.id));
        renderDetail();
      }
    };
  });
}
function goBack() {
  if (multiSelect) { exitMultiSelect(); return; }
  if (state.detail) {
    state.detail = null;
    selectTab(detailBackStack || 'songs');
    renderAll();
  }
}

// ---------- Favoritos ----------
async function toggleFav(s) {
  const id = typeof s === 'string' ? s : s.id;
  if (state.favs.has(id)) state.favs.delete(id);
  else state.favs.add(id);
  djLearnSet(id, { liked: state.favs.has(id) });
  await putKV('favs', [...state.favs]);
  renderAll();
}

// ---------- Playlists ----------
function putPlaylist(p) {
  return new Promise((res, rej) => { const r = tx('playlists', 'readwrite').put(p); r.onsuccess = () => res(); r.onerror = () => rej(r.error); });
}
function addPlaylist() {
  const list = $('modal');
  list.innerHTML = `<h3>Nova playlist</h3><input type="text" id="pl-name" placeholder="Nome da playlist">
    <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Cancelar</button><button class="btn" onclick="createPlaylist()">Criar</button></div>`;
  $('modal-wrap').classList.add('show');
  setTimeout(() => $('pl-name').focus(), 100);
  $('pl-name').onkeydown = (e) => { if (e.key === 'Enter') createPlaylist(); };
}
async function createPlaylist() {
  const name = $('pl-name').value.trim();
  if (!name) return toast('Digite um nome');
  const pl = { id: 'pl' + Date.now(), name, songIds: [], createdAt: Date.now() };
  await putPlaylist(pl);
  state.playlists.push(pl);
  closeModal();
  renderPlaylists($('playlists-list'));
  toast('Playlist criada');
}
function importPrompt() { $('fileSongs').click(); }

async function syncAnimesPlaylist() {
  if (!state.db || !state.songs) return;
  const ids = state.songs
    .filter((s) => /anime/i.test([s.title, s.name, s.artist, s.album].filter(Boolean).join(' ')))
    .map((s) => s.id);
  let pl = state.playlists.find((p) => p.id === 'animes');
  if (!pl) {
    pl = { id: 'animes', name: 'Animes', songIds: ids, createdAt: 0 };
    try { await putPlaylist(pl); state.playlists.push(pl); } catch (e) { console.warn('animes', e); }
  } else if (JSON.stringify(pl.songIds || []) !== JSON.stringify(ids)) {
    pl.songIds = ids;
    try { await putPlaylist(pl); } catch (e) { console.warn('animes', e); }
  }
}

// ---------- Player ----------
let objectUrlCache = new Map();
let coverUrlCache = new Map();
function objUrl(s) {
  if (!s.blob) return s.url || '';
  if (!objectUrlCache.has(s.id)) objectUrlCache.set(s.id, URL.createObjectURL(s.blob));
  return objectUrlCache.get(s.id);
}
function codecNeeded(s) {
  if (!s || s.blob || s.type === 'video') return false;
  if (!s.url || !/^(content|file):/.test(s.url)) return false;
  if (!window.TamiNative || !window.TamiNative.mediaInfo) return false;
  let info = s.__codec;
  if (!info) {
    try { info = JSON.parse(String(window.TamiNative.mediaInfo(s.url))); } catch (e) { info = null; }
    if (info) s.__codec = info;
  }
  if (!info) return false;
  const m = String(info.m || '');
  const c = String(info.c || '');
  return /wma|amr|ape|wavpack|ac-3|ec-3|alac|\.ape/i.test(m + ' ' + c);
}
let codecTimer = 0;
function startCodecTick() { clearInterval(codecTimer); codecTimer = setInterval(codecTickRender, 250); }
function stopCodecTick() { clearInterval(codecTimer); codecTimer = 0; }
function codecTickRender() {
  if (!state.codec) { stopCodecTick(); return; }
  let o = null;
  try { o = JSON.parse(String(window.TamiNative.codecInfo() || '{}')); } catch (e) {}
  if (!o) return;
  const pos = (Number(o.pos) || 0) / 1000;
  const dur = (Number(o.dur) || 0) / 1000;
  const playing = !!o.playing;
  const seek = $('seek');
  if (seek) {
    seek.disabled = dur <= 0;
    seek.max = dur || 0;
    if (document.activeElement !== seek) seek.value = Math.min(pos, dur || pos);
  }
  if ($('time-cur')) $('time-cur').textContent = fmtTime(pos * 1000);
  if ($('time-dur')) $('time-dur').textContent = fmtTime(dur * 1000);
  if ($('p-play')) $('p-play').textContent = playing ? '⏸' : '▶';
  if ($('mini-play')) $('mini-play').textContent = playing ? '⏸' : '▶';
  state.codecPlaying = playing;
  syncNativeNow(false);
  lyrTick();
}
function codecEnded() {
  if (!state.codec) return;
  state.codec = null;
  state.codecPlaying = false;
  stopCodecTick();
  const s = state.current;
  if (state.repeat === 2) { if (s) nativeCodecStart(s); return; }
  if (state.repeat === 1 || state.queueIndex < state.queue.length - 1 || state.upNext.length) next();
  else { renderPlayer(); syncNativeNow(true); }
}
function nativeCodecStart(s) {
  audio.pause();
  try { audio.removeAttribute('src'); } catch (e) {}
  state.codec = s.id;
  try { window.TamiNative.codecPlay(s.url, s.title || s.name || '', s.artist || '', 0); } catch (e) {}
  if (state.djMode) {
    if (s.id !== djLastId) { djLearnSet(s.id, { plays: djLearnGet(s.id).plays + 1 }); djLastId = s.id; }
    if (djEntered) djEntered = false;
    else if (!djAnnounced.has(s.id)) { djAnnounced.add(s.id); djAnnounceTrack(s); }
  } else announceNowPlaying(s);
  updateMediaSession();
  startCodecTick();
}
function nativeCodecStop() {
  if (!state.codec) return;
  state.codec = null;
  state.codecPlaying = false;
  stopCodecTick();
  try { if (window.TamiNative && window.TamiNative.codecStop) window.TamiNative.codecStop(); } catch (e) {}
}

// ---------- Letras + karaokê + tradução ----------
const lyr = { open: false, songId: null, songTitle: '', kind: 'none', lines: [], tr: new Map(), timer: 0, idx: -1, trOn: true };
const lyrBusy = new Set();
function parseLrc(raw) {
  const out = [];
  const re = /\[(\d{1,2}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
  for (const line of String(raw).split(/\r?\n/)) {
    const times = [];
    let m;
    while ((m = re.exec(line))) times.push((+m[1]) * 60 + parseFloat(m[2].replace(',', '.')));
    if (!times.length) continue;
    const text = line.replace(re, '').trim();
    for (const t of times) out.push({ t, text });
  }
  return out.sort((a, b) => a.t - b.t);
}
function lyrTrLang() { return state.lang === 'en' ? 'en' : state.lang === 'es' ? 'es' : 'pt'; }
async function translateText(text) {
  try {
    const q = encodeURIComponent(text);
    const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lyrTrLang()}&dt=t&q=${q}`);
    if (!r.ok) return '';
    const j = await r.json();
    if (!j || !Array.isArray(j[0])) return '';
    return j[0].map((x) => (x && x[0]) || '').join('');
  } catch (e) { return ''; }
}
async function fetchLyrics(s) {
  const artist = (s.artist || s.album || '').trim();
  const title = (s.title || s.name || '').trim();
  if (!title) return null;
  try {
    const r = await fetch(
      `https://lrclib.net/api/search?artist_name=${encodeURIComponent(artist)}&track_name=${encodeURIComponent(title)}`
    );
    if (r.ok) {
      const arr = await r.json();
      if (Array.isArray(arr) && arr.length && arr[0]) {
        const it = arr[0];
        const syn = it.syncedLyrics || '';
        if (syn) {
          const lines = parseLrc(syn);
          if (lines.length) return { kind: 'lrc', lines };
        }
        const pl = String(it.plainLyrics || '').trim();
        if (pl) return { kind: 'text', lines: pl.split(/\r?\n/).map((x) => ({ t: 0, text: x.trim() })) };
      }
    }
  } catch (e) {}
  try {
    const r = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`);
    if (r.ok) {
      const j = await r.json();
      const ly = String((j && j.lyrics) || '').trim();
      if (ly) return { kind: 'text', lines: ly.split(/\r?\n/).map((x) => ({ t: 0, text: x.trim() })) };
    }
  } catch (e) {}
  return null;
}
function addLyrStyles() {
  if (document.getElementById('lyr-css')) return;
  const css = `#lyr-scroll{max-height:52vh;overflow-y:auto;padding:4px 2px;scroll-behavior:smooth}
  .lyr-col{display:flex;flex-direction:column;gap:2px}
  .lyr-line{padding:5px 10px;border-radius:10px;transition:all .25s;border-left:3px solid transparent}
  .lyr-o{font-size:15px;line-height:1.4}.lyr-t{font-size:13px;opacity:.95;margin-top:2px;color:var(--text2,#9DB4D5)}
  .lyr-line.lyr-now{background:rgba(127,127,127,.16);background:color-mix(in srgb,var(--primary,#22c55e) 16%,transparent);border-left-color:var(--primary,#22c55e)}
  .lyr-line.lyr-now .lyr-o{font-weight:700;font-size:16px}`;
  const st = document.createElement('style'); st.id = 'lyr-css'; st.textContent = css; document.head.appendChild(st);
}
function openLyrics(s) {
  const wrap = $('modal-wrap');
  addLyrStyles();
  lyr.open = true;
  lyr.songId = s ? s.id : null;
  lyr.songTitle = s ? (s.title || s.name || '') : '';
  lyr.kind = 'none';
  lyr.lines = [];
  lyr.tr = new Map();
  lyr.idx = -1;
  const name = s ? `${esc(s.title || s.name || '')}${s.artist ? ' · ' + esc(s.artist) : ''}` : '';
  $('modal').innerHTML = `<h3>📜 ${name || L('lyrTitle')}</h3>
    <div id="lyr-status" style="opacity:.65;padding:8px 0">${L('lyrLoading')}</div>
    <div id="lyr-scroll"></div>
    <div id="modal-actions">
      <button class="btn secondary" id="lyr-trbtn" onclick="lyrToggleTr()">🔤 ${L('lyrTr')}</button>
      <button class="btn secondary" id="lyr-allbtn" onclick="lyrTranslateAll()" style="display:none">🌐 ${L('lyrAll')}</button>
      <button class="btn secondary" onclick="closeModal()">${L('detClose')}</button>
    </div>`;
  wrap.classList.add('show');
  clearInterval(lyr.timer);
  lyr.timer = setInterval(lyrTick, 300);
  if (s) lsLoad(s);
}
async function lsLoad(s) {
  const res = await fetchLyrics(s);
  if (!lyr.open || (state.current && s.id !== state.current.id)) return;
  if (!res || !res.lines.length) {
    lyr.lines = []; lyr.kind = 'none';
    const st = $('lyr-status');
    if (st) st.textContent = L('lyrNone');
    renderLyrics();
    return;
  }
  lyr.lines = res.lines;
  lyr.kind = res.kind;
  lyr.tr = new Map();
  const st = $('lyr-status');
  if (st) st.textContent = res.kind === 'lrc' ? '♪ Karaokê síncrono' : '♪ Letra';
  renderLyrics();
  if ($('lyr-allbtn')) $('lyr-allbtn').style.display = lyr.lines.length ? '' : 'none';
  if (lyr.trOn) lyrTranslateNear(0);
}
function renderLyrics() {
  const box = $('lyr-scroll');
  if (!box) return;
  box.innerHTML = '';
  if (!lyr.lines.length) {
    box.innerHTML = `<div style="opacity:.6;padding:12px">${L('lyrNone')}</div>`;
    return;
  }
  const col = document.createElement('div');
  col.className = 'lyr-col';
  lyr.lines.forEach((ln, i) => {
    const d = document.createElement('div');
    d.className = 'lyr-line';
    d.dataset.i = i;
    const o = document.createElement('div');
    o.className = 'lyr-o';
    o.textContent = ln.text || ' ';
    const t = document.createElement('div');
    t.className = 'lyr-t';
    t.textContent = ' ';
    t.style.display = 'none';
    d.appendChild(o);
    d.appendChild(t);
    col.appendChild(d);
  });
  box.appendChild(col);
}
function lyrTick() {
  if (!lyr.open) return;
  const cur = state.current;
  if (!cur) return;
  if (cur.id !== lyr.songId) {
    lyr.songId = cur.id;
    lyr.songTitle = cur.title || cur.name || '';
    lyr.tr = new Map();
    lyr.idx = -1;
    const st = $('lyr-status');
    if (st) st.textContent = L('lyrLoading');
    lsLoad(cur);
    return;
  }
  if (lyr.kind !== 'lrc' || !lyr.lines.length) return;
  let t = 0;
  if (state.codec) {
    let o = null;
    try { o = JSON.parse(String(window.TamiNative.codecInfo() || '{}')); } catch (e) {}
    if (o) t = (Number(o.pos) || 0) / 1000;
  } else {
    const el = cur.type === 'video' ? video : audio;
    t = (el && el.currentTime) || 0;
  }
  let i = -1;
  for (let k = 0; k < lyr.lines.length; k++) {
    if (lyr.lines[k].t <= t + 0.15) i = k; else break;
  }
  if (i === lyr.idx) return;
  if (i < 0) return;
  lyr.idx = i;
  const box = $('lyr-scroll');
  if (!box) return;
  const prev = box.querySelector('.lyr-now');
  if (prev) prev.classList.remove('lyr-now');
  const el = box.querySelector(`[data-i="${i}"]`);
  if (el) {
    el.classList.add('lyr-now');
    try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); }
    if (lyr.trOn) lyrTranslateNear(i);
  }
}
async function lyrTranslateOne(i) {
  const ln = lyr.lines[i];
  if (!ln || !ln.text || lyrBusy.has(i) || lyr.tr.has(i)) return;
  lyrBusy.add(i);
  const box = $('lyr-scroll');
  const node = box ? box.querySelector(`[data-i="${i}"] .lyr-t`) : null;
  if (node) { node.style.display = 'block'; node.textContent = L('lyrLoc'); }
  const res = await translateText(ln.text);
  lyrBusy.delete(i);
  lyr.tr.set(i, res);
  if (!res || !node) return;
  const same = res.trim().toLowerCase() === ln.text.trim().toLowerCase();
  node.style.display = same ? 'none' : 'block';
  node.textContent = same ? ' ' : res.trim();
}
function lyrTranslateNear(i) {
  const max = lyr.lines.length;
  for (let k = Math.max(0, i); k < Math.min(i + 3, max); k++) lyrTranslateOne(k);
}
async function lyrTranslateAll() {
  for (let i = 0; i < lyr.lines.length; i++) {
    if (lyr.lines[i].text && !lyr.tr.has(i)) { lyrTranslateOne(i); }
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 120));
  }
}
function lyrToggleTr() {
  lyr.trOn = !lyr.trOn;
  const b = $('lyr-trbtn');
  if (b) b.textContent = '🔤 ' + (lyr.trOn ? L('lyrTr') : L('lyrTrOff'));
  if (lyr.trOn) lyrTranslateNear(lyr.idx >= 0 ? lyr.idx : 0);
  else { if ($('lyr-scroll')) $('lyr-scroll').querySelectorAll('.lyr-t').forEach((t) => { t.style.display = 'none'; t.textContent = ' '; }); }
}
function lyrOpenCurrent() { if (state.current) openLyrics(state.current); }
function openLyricsFor(id) {
  const s = (state.songs || []).find((x) => String(x.id) === String(id));
  if (s) openLyrics(s);
}
function readSongChunk(url, start, len) {
  try {
    const chunk = window.TamiNative && window.TamiNative.readSong ? window.TamiNative.readSong(url, start, len) : '';
    if (!chunk) return null;
    const bin = atob(chunk);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  } catch (e) { console.warn('readSongChunk', e); return null; }
}
async function blobForSong(s) {
  if (!s || s.blob) return true;
  if (!s.url) return false;
  if (window.TamiNative && window.TamiNative.songSize) {
    try {
      const size = Number(window.TamiNative.songSize(s.url)) || 0;
      if (size <= 0) return false;
      const CH = 512 * 1024;
      let off = 0;
      const parts = [];
      while (off < size) {
        const data = readSongChunk(s.url, off, Math.min(CH, size - off));
        if (!data || !data.length) return false;
        parts.push(data);
        off += data.length;
      }
      s.blob = new Blob(parts, { type: '' });
      return true;
    } catch (e) { console.warn('native blob', e); }
  }
  try {
    const r = await fetch(s.url);
    if (!r.ok) return false;
    const b = await r.blob();
    if (!b || !b.size) return false;
    s.blob = b;
    return true;
  } catch (e) { console.warn('fetch blob', s.url, e); return false; }
}
function songDetails(s) {
  let sizeTxt = '', codecTxt = '', fileTxt = '', durTxt = '', srcTxt = L('detSourceImported');
  if (s.blob) {
    sizeTxt = fmtBytes(s.blob.size);
    if (s.name) fileTxt = esc(s.name);
    if (s.durationMs) durTxt = fmtMs(s.durationMs);
  } else if (s.url && window.TamiNative && window.TamiNative.mediaInfo) {
    try {
      const info = JSON.parse(window.TamiNative.mediaInfo(s.url));
      if (info && typeof info === 'object') {
        sizeTxt = (info.s && Number(info.s) > 0) ? fmtBytes(Number(info.s)) : '';
        codecTxt = info.c || '';
        fileTxt = info.n ? esc(info.n) : '';
        if (info.m) codecTxt += (codecTxt ? ' · ' : '') + info.m;
        if (info.d && Number(info.d) > 0) durTxt = fmtMs(Number(info.d));
        srcTxt = L('detSourceDevice');
      }
    } catch (e) {}
  }
  const html = `<h3>${L('detTitle')}</h3>
    <div class="me-row"><span class="me-k">${L('detTitle2')}</span><span class="me-v">${esc(s.title)}</span></div>
    <div class="me-row"><span class="me-k">${L('detArtist')}</span><span class="me-v">${esc(s.artist)}</span></div>
    <div class="me-row"><span class="me-k">${L('detAlbum')}</span><span class="me-v">${esc(s.album)}</span></div>
    ${fileTxt ? `<div class="me-row"><span class="me-k">${L('detFile')}</span><span class="me-v">${fileTxt}</span></div>` : ''}
    ${sizeTxt ? `<div class="me-row"><span class="me-k">${L('detSize')}</span><span class="me-v">${sizeTxt}</span></div>` : ''}
    ${durTxt ? `<div class="me-row"><span class="me-k">${L('detDur')}</span><span class="me-v">${durTxt}</span></div>` : ''}
    ${codecTxt ? `<div class="me-row"><span class="me-k">${L('detCodec')}</span><span class="me-v">${esc(codecTxt)}</span></div>` : ''}
    <div class="me-row"><span class="me-k">${L('detSource')}</span><span class="me-v">${srcTxt}</span></div>
    <div id="modal-actions"><button class="btn" id="det-upnext">${L('upNextAddBtn')}</button><button class="btn" id="det-lyrics">📜 ${L('lyrTitle')}</button><button class="btn secondary" onclick="closeModal()">${L('detClose')}</button></div>`;
  const modal = $('modal');
  const wrap = $('modal-wrap');
  modal.innerHTML = html;
  addModalStyles();
  // Os ids vao por data-attribute: colocar o id direto no onclick quebrava o
  // HTML (aspas do JSON.stringify encerravam o atributo) e os botões morriam.
  const upBtn = $('det-upnext');
  if (upBtn) upBtn.onclick = () => { addUpNextId(s.id); closeModal(); };
  const lyBtn = $('det-lyrics');
  if (lyBtn) lyBtn.onclick = () => { closeModal(); openLyricsFor(s.id); };
  wrap.classList.add('show');
}

function addModalStyles() {
  const css = '#modal .me-row{display:flex;justify-content:space-between;gap:12px;padding:9px 2px;border-bottom:1px solid var(--border,#00000022)}' +
    '#modal .me-k{opacity:.6;font-size:13px;white-space:nowrap}' +
    '#modal .me-v{text-align:right;word-break:break-word}';
  if (!document.getElementById('modal-details-style')) { const st = document.createElement('style'); st.id = 'modal-details-style'; st.textContent = css; document.head.appendChild(st); }
}
function fmtBytes(n) {
  if (!(n > 0)) return '';
  const un = ['B', 'KB', 'MB', 'GB'];
  let i = 0, v = n;
  while (v >= 1024 && i < un.length - 1) { v /= 1024; i++; }
  return (v >= 100 ? Math.round(v) : v.toFixed(1)) + ' ' + un[i];
}
function fmtMs(ms) {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60), r = s % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}
function coverUrl(s) {
  if (!s || !s.cover) return null;
  if (s.coverUrl) return s.coverUrl;
  if (!coverUrlCache.has(s.id)) coverUrlCache.set(s.id, URL.createObjectURL(s.cover));
  return coverUrlCache.get(s.id);
}
function revokeCover(id) {
  if (coverUrlCache.has(id)) { URL.revokeObjectURL(coverUrlCache.get(id)); coverUrlCache.delete(id); }
}
