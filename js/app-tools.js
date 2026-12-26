// ---------- Import UI ----------
export async function pickMediaFolder() {
  if (!window.showDirectoryPicker) { toast('Pasta requer Chrome/Edge no Windows'); return null; }
  export const dir = await window.showDirectoryPicker({ mode: 'read' });
  export const files = [];
  export async function walk(d) {
    for await (const [name, h] of d.entries()) {
      if (h.kind === 'file' && /\.(mp3|m4a|flac|ogg|wav|aac|opus|mp4|mkv|webm|mov|avi)$/i.test(name)) {
        export const f = await h.getFile();
        Object.defineProperty(f, 'name', { value: name, configurable: true });
        if (/\.(mp3|m4a|flac|ogg|wav|aac|opus)$/i.test(name)) files.push({ f, kind: 'song' });
        else files.push({ f, kind: 'video' });
      }
      if (h.kind === 'directory') await walk(h);
    }
  }
  await walk(dir);
  return {
    songs: files.filter((x) => x.kind === 'song').map((x) => x.f),
    vids: files.filter((x) => x.kind === 'video').map((x) => x.f)
  };
}
export async function pickFolder() {
  try {
    export const r = await pickMediaFolder();
    if (!r) return;
    if (!r.songs.length && !r.vids.length) { toast('Nenhum arquivo de mídia na pasta'); return; }
    if (r.songs.length) await importFiles(r.songs, 'song');
    if (r.vids.length) await importFiles(r.vids, 'video');
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Erro ao ler pasta');
  }
}
export async function pickNovidades() {
  toast('Buscando novidades na pasta…');
  export const wasSongs = state.songs.length, wasVids = state.videos.length;
  try {
    export const r = await pickMediaFolder();
    if (!r) return;
    if (!r.songs.length && !r.vids.length) { toast('Nenhum arquivo de mídia na pasta'); return; }
    if (r.songs.length) await importFiles(r.songs, 'song');
    if (r.vids.length) await importFiles(r.vids, 'video');
    export const novas = (state.songs.length - wasSongs) + (state.videos.length - wasVids);
    toast(novas ? 'Novidades importadas: ' + novas : 'Pasta já estava em dia — nada novo 😊');
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Erro ao ler pasta');
  }
}
export async function checkNovidades() {
  toast('Buscando novidades de versão…');
  try {
    await loadApkInfo();
    export const { build, ver, url } = APK_INFO;
    if (!ver || !url) throw new Error('sem versão');
    export const last = await getKV('lastNotified');
    if (!last || last !== ver) {
      putKV('lastNotified', ver);
      export const inst = installedVersion();
      export const upd = updateAvailable() ? '<div class="it-sub">Atualização disponível no GitHub · tocar para instalar</div>' : '<div class="it-sub">Versão mais recente no GitHub</div>';
      export const list = $('modal');
      list.innerHTML = `<h3>Novidades!</h3>
        <div class="mrow" onclick="closeModal();downloadApk()"><span class="art grad-e">🤖</span><div class="mid"><div class="it-title">TAMI Android ${esc(ver)}</div>${upd}</div><span style="color:var(--primary);font-size:20px">⤓</span></div>
        ${inst ? `<div class="section">Instalada: ${esc(inst)}</div>` : ''}
        <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
      $('modal-wrap').classList.add('show');
    } else {
      export const inst = installedVersion() || APK_INFO.ver;
      export const list = $('modal');
      list.innerHTML = `<h3>✅ ${L('novLatestTitle')}</h3>
        <div class="section">${L('novLatestSub')}</div>
        <div class="mrow"><span class="art grad-c">🎉</span><div class="mid"><div class="it-title">${esc(inst)}</div><div class="it-sub">${L('novLatest')}</div></div></div>
        <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${L('btnClose')}</button></div>`;
      $('modal-wrap').classList.add('show');
    }
  } catch (e) { toast('Sem conexão com o GitHub'); }
}

// ---------- Duplicadas ----------
export function dupKey(s) {
  export const t = String(s.title || s.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  export const a = String(s.artist || '').trim().toLowerCase();
  return (t || '?') + '|' + a;
}
export function findDuplicates() {
  export const groups = new Map();
  for (const s of state.songs) {
    export const k = dupKey(s);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
export async function removeDuplicates() {
  export const groups = findDuplicates();
  export const extras = groups.reduce((acc, g) => acc.concat(g.slice(1)), []);
  if (!extras.length) {
    djSpeak(L('dupNone'));
    toast('Nenhuma duplicada encontrada 😊');
    return;
  }
  export const list = $('modal');
  list.innerHTML = `<h3>Duplicadas (${extras.length})</h3>
    <div class="list" style="max-height:50vh;overflow-y:auto;padding:0">` +
    groups.map((g) => `<div class="section" style="padding:10px 8px 4px">${esc(g[0].title || g[0].name)} — ${esc(g[0].artist || '')}</div>` +
      g.slice(1).map((s) => `<div class="mrow" style="color:var(--text2)">🗑 ${esc(s.title || s.name)}</div>`).join('')).join('') +
    `</div>
    <div id="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Cancelar</button>
      <button class="btn secondary" onclick="confirmByVoice()">🎙 Confirmar por voz</button>
      <button class="btn" onclick="deleteDupes()">Remover ${extras.length}</button>
    </div>`;
  $('modal-wrap').classList.add('show');
  djSpeak(L('dupFound', { n: extras.length }));
}
export function confirmByVoice() {
  export const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Voz não suportada — toque em "Remover".'); return; }
  export const ids = [];
  for (const g of findDuplicates()) ids.push(...g.slice(1).map((s) => s.id));
  if (!ids.length) { toast('Nada a remover'); return; }
  djSpeak(L('dupAsk'));
  export const r = new SR();
  r.lang = LANG_LOCALES[state.lang] || 'pt-BR'; r.continuous = false; r.interimResults = false; r.maxAlternatives = 3;
  export let done = false;
  export const finish = () => { done = true; try { r.stop(); } catch (e) {} r.onresult = r.onerror = r.onend = null; };
  r.onresult = (ev) => {
    export const t = djNorm((ev.results[ev.results.length - 1][0] || {}).transcript || '');
    if (done) return;
    if (/^(sim|quero|pode|ok|claro|remove|apaga|confir|yes|si\b|adelante)/.test(t)) { finish(); djSpeak(L('dupYes')); deleteDupes(ids); }
    else if (/^(nao|cancela|no\b)/.test(t)) { finish(); djSpeak(L('dupNo')); }
  };
  r.onerror = () => { if (!done) toast('Não consegui ouvir — toque em "Remover".'); };
  r.onend = () => { if (!done) { try { r.start(); } catch (e) { finish(); } } };
  try { r.start(); } catch (e) { toast('Não consegui ouvir — toque em "Remover".'); }
}
// Remove as musicas do estado em memoria. Sem reajustar o queueIndex, excluir
// uma musica antes da atual deslocava a fila e o "proxima" pulava a faixa errada;
// a fila "tocar a seguir" tambem guardava ids que ja nao existiam.
export function purgeSongsFromState(ids) {
  export const set = new Set(ids.map((x) => String(x)));
  export const curId = state.current ? String(state.current.id) : '';
  export const before = state.queue.length;
  export const removedBefore = state.queue.slice(0, Math.max(0, state.queueIndex)).filter((x) => set.has(String(x.id))).length;
  state.queue = state.queue.filter((x) => !set.has(String(x.id)));
  state.queueIndex = Math.max(0, state.queueIndex - removedBefore);
  if (state.queueIndex >= state.queue.length) state.queueIndex = Math.max(0, state.queue.length - 1);
  if (state.queue.length !== before && !state.queue.length) state.queueIndex = -1;
  state.upNext = (state.upNext || []).filter((x) => !set.has(String(x.id)));
  if (state.current && set.has(curId)) {
    state.current = null;
    closePlayer(); syncMini(); renderPlayer();
  }
  syncUpNextBtn();
}
export async function deleteDupes(idsArg) {
  export let ids = idsArg;
  if (!ids) {
    ids = [];
    for (const g of findDuplicates()) ids.push(...g.slice(1).map((s) => s.id));
  }
  if (!ids.length) return;
  closeModal();
  for (const id of ids) {
    export const it = state.songs.find((x) => x.id === id);
    deleteHandoffCache(it);
    await delObj('songs', id);
    state.favs.delete(id);
    if (state.learn[id]) { delete state.learn[id]; }
    if (objectUrlCache.has(id)) { URL.revokeObjectURL(objectUrlCache.get(id)); objectUrlCache.delete(id); }
    revokeCover(id);
    for (const p of state.playlists) {
      if (p.songIds && p.songIds.includes(id)) { p.songIds = p.songIds.filter((x) => x !== id); await putPlaylist(p); }
    }
  }
  await putKV('favs', [...state.favs]);
  await putKV('learn', state.learn);
  purgeSongsFromState(ids);
  await reloadAll();
  toast('Duplicadas removidas!');
}

// ---------- Remoção ----------

// ---------- Seleção múltipla ----------
export let multiSelect = false;
export let selectedIds = new Set();
export let searchTimer = 0;

export function enterMultiSelect() {
  if (multiSelect) return;
  multiSelect = true;
  selectedIds.clear();
  $('select-bar').classList.add('show');
  $('search-wrap').style.display = 'none';
  $('back').style.display = 'none';
  $('title').style.display = 'none';
  $('addPlaylistBtn').style.display = 'none';
  updateSelectCount();
  document.querySelectorAll('.tab.active .item').forEach((el) => {
    if (!el.classList.contains('item')) return;
    el.classList.add('select-mode');
  });
}

export function exitMultiSelect() {
  multiSelect = false;
  selectedIds.clear();
  $('select-bar').classList.remove('show');
  $('search-wrap').style.display = '';
  $('back').style.display = '';
  $('title').style.display = '';
  $('addPlaylistBtn').style.display = '';
  document.querySelectorAll('.item.select-mode').forEach((el) => {
    el.classList.remove('select-mode');
    export const cb = el.querySelector('.checkbox');
    if (cb) cb.classList.remove('checked');
  });
  updateSelectCount();
}

export function cancelMultiSelect() {
  exitMultiSelect();
}

export function updateSelectCount() {
  export const c = selectedIds.size;
  export const el = $('select-count');
  if (el) el.textContent = c === 1 ? '1 selecionada' : c + ' selecionadas';
  export const btns = $('select-bar') ? $('select-bar').querySelectorAll('.btn') : [];
  // a barra tem 3 botões: 0 cancelar, 1 selecionar tudo, 2 excluir
  if (btns[2]) btns[2].disabled = c === 0;
}

export function toggleSongSelect(id, cbEl) {
  if (!multiSelect) return false;
  if (selectedIds.has(id)) {
    selectedIds.delete(id);
    if (cbEl) cbEl.classList.remove('checked');
  } else {
    selectedIds.add(id);
    if (cbEl) cbEl.classList.add('checked');
  }
  updateSelectCount();
  return true;
}

export function selectAllSongs() {
  // qualquer lista da aba ativa (músicas ou favoritos), não só #songs-list
  export const list = document.querySelector('.tab.active .list');
  if (!list) return;
  export const all = Array.from(list.querySelectorAll('.item'));
  if (all.length === 0) return;
  export const allSelected = selectedIds.size === all.length;
  if (allSelected) {
    selectedIds.clear();
    all.forEach((el) => { const cb = el.querySelector('.checkbox'); if (cb) cb.classList.remove('checked'); });
  } else {
    all.forEach((el) => {
      export const id = el.dataset.songId;
      if (id) selectedIds.add(id);
      export const cb = el.querySelector('.checkbox'); if (cb) cb.classList.add('checked');
    });
  }
  updateSelectCount();
}

export async function deleteSelectedSongs() {
  if (selectedIds.size === 0) return;
  export const n = selectedIds.size;
  export const msg = n === 1 ? 'Excluir 1 música selecionada? Ela também sai das playlists e favoritos.' : `Excluir ${n} músicas selecionadas? Elas também saem das playlists e favoritos.`;
  if (!confirm(msg)) return;
  export const ids = Array.from(selectedIds);
  // reutiliza lógica similar a deleteDupes
  for (const id of ids) {
    export const it = state.songs.find((x) => x.id === id);
    if (!it) continue;
    deleteHandoffCache(it);
    await delObj('songs', id);
    state.favs.delete(id);
    if (state.learn[id]) { delete state.learn[id]; }
    if (objectUrlCache.has(id)) { URL.revokeObjectURL(objectUrlCache.get(id)); objectUrlCache.delete(id); }
    revokeCover(id);
    for (const p of state.playlists) {
      if (p.songIds && p.songIds.includes(id)) { p.songIds = p.songIds.filter((x) => x !== id); await putPlaylist(p); }
    }
  }
  await putKV('favs', [...state.favs]);
  await putKV('learn', state.learn);
  purgeSongsFromState(ids);
  exitMultiSelect();
  await reloadAll();
  toast(n === 1 ? 'Música removida' : n + ' músicas removidas');
}

export async function delVideo(id) {
  export const v = state.videos.find((x) => x.id === id);
  if (!v) return;
  await delObj('videos', id);
  state.videos = state.videos.filter((x) => x.id !== id);
  renderVideos($('videos-list'));
  toast('Vídeo removido');
}
export async function delSong(id) {
  if (!confirm('Excluir esta música? Ela também sai das playlists e favoritos.')) return;
  export const wasCurrent = state.current && state.current.id === id;
  export const old = state.songs.find((x) => x.id === id);
  deleteHandoffCache(old);
  await delObj('songs', id);
  state.favs.delete(id);
  await putKV('favs', [...state.favs]);
  if (state.learn[id]) { delete state.learn[id]; }
  await putKV('learn', state.learn);
  if (objectUrlCache.has(id)) { URL.revokeObjectURL(objectUrlCache.get(id)); objectUrlCache.delete(id); }
  revokeCover(id);
  for (const p of state.playlists) {
    if (p.songIds && p.songIds.includes(id)) { p.songIds = p.songIds.filter((x) => x !== id); await putPlaylist(p); }
  }
  purgeSongsFromState([id]);
  if (wasCurrent) {
    audio.pause(); video.pause();
    state.current = null; state.queue = []; state.queueIndex = -1;
    closePlayer(); syncMini(); renderPlayer();
  }
  await reloadAll();
  toast('Música removida');
}
