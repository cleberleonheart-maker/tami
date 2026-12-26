// ---------- Render ----------
export const CUTE_ICONS = ['🌸', '💖', '⭐', '🌙', '🦋', '🎀', '🌷', '✨', '🌺', '💫', '🍓', '🌼'];
export function seedHash(str) { let h = 0; for (const c of String(str || '?')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
export function cuteIcon(seed) { return CUTE_ICONS[seedHash(seed) % CUTE_ICONS.length]; }
export function renderArt(art, s, size) {
  art.className = 'art ' + (size || '');
  art.textContent = '';
  if (s.coverUrl) {
    export const img = document.createElement('img');
    img.src = s.coverUrl;
    art.appendChild(img);
  } else if (s.cover) {
    export const img = document.createElement('img');
    img.src = coverUrl(s);
    art.appendChild(img);
  } else {
    export const seed = s.album === UNKNOWN ? (s.title || s.artist) : s.album;
    art.textContent = cuteIcon(seed);
    art.classList.add(grad(seedHash(seed) % 5));
  }
}
export function renderSongs(list, container, favOnly) {
  container.innerHTML = '';
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">♪</div>${
      favOnly ? 'Nenhuma favorita ainda. Toque no coração para favoritar.' : 'Nenhuma música. Importe seus arquivos abaixo.'
    }<br><button class="btn" onclick="$('fileSongs').click()">＋ Importar músicas</button></div>`;
    return;
  }
  for (const s of list) {
    export const row = document.createElement('div');
    row.className = 'item';
    row.dataset.songId = s.id;
    row.innerHTML = `<div class="checkbox" data-cb="${s.id}"></div><div class="art"></div>
      <div class="mid"><div class="it-title">${esc(s.title)}</div><div class="it-sub">${esc(s.artist)} · ${esc(s.album)}</div></div>
      <button class="like ${state.favs.has(s.id) ? 'fav' : ''}" data-fav="${s.id}">${state.favs.has(s.id) ? '♥' : '♡'}</button>
      <button class="like" data-next="${s.id}" title="Tocar a seguir">⏭</button>
      <button class="like" data-info="${s.id}" title="Detalhes">ⓘ</button>
      <button class="like" data-del="${s.id}" title="Excluir">🗑</button>`;
    row.onclick = (e) => {
      // o clique que vem depois de um long-press não pode executar a ação
      if (longPressed) { longPressed = false; return; }
      export const cb = e.target.closest('[data-cb]');
      if (cb || multiSelect) {
        if (cb) cb.classList.toggle('checked');
        if (toggleSongSelect(s.id, cb || row.querySelector('.checkbox'))) return;
      }
      playList(list, s);
    };
    // Long-press marca a música e entra no modo de seleção. Funciona em toda a
    // linha, inclusive sobre os botões: segurar o 🗑 não apaga, marca. O gesto
    // é medido em touch events porque no Android o long-press da WebView
    // dispara pointercancel e mataria o timer dos pointer events.
    export let pressTimer = null;
    export let longPressed = false;
    export function clearPress() { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } }
    export function startPress() {
      longPressed = false;
      clearPress();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        if (!row.isConnected) return;
        longPressed = true;
        enterMultiSelect();
        toggleSongSelect(s.id, row.querySelector('.checkbox'));
      }, 450);
    }
    row.addEventListener('touchstart', startPress, { passive: true });
    row.addEventListener('touchmove', clearPress, { passive: true });
    row.addEventListener('touchend', clearPress, { passive: true });
    row.addEventListener('touchcancel', clearPress, { passive: true });
    // desktop
    row.addEventListener('mousedown', startPress);
    row.addEventListener('mouseup', clearPress);
    row.addEventListener('mouseleave', clearPress);
    // O timer de long-press e verificado com isConnected antes de agir: se a
    // linha sair da tela (busca, troca de aba) ele nao dispara a selecao
    // numa linha que nao existe mais.
    export const onBtn = (sel, fn) => {
      row.querySelector(sel).onclick = (e) => {
        e.stopPropagation();
        if (longPressed) { longPressed = false; return; }
        fn();
      };
    };
    onBtn('[data-fav]', () => toggleFav(s));
    onBtn('[data-next]', () => addUpNext(s));
    onBtn('[data-info]', () => songDetails(s));
    onBtn('[data-del]', () => delSong(s.id));
    renderArt(row.childNodes[1], s);
    container.appendChild(row);
  }
}
export function renderAlbums(container, list) {
  container.innerHTML = '';
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">▣</div>Sem álbuns.<br><button class="btn" onclick="importPrompt(false)">＋ Importar músicas</button></div>`;
    return;
  }
  for (const al of list) {
    export const row = document.createElement('div');
    row.className = 'item';
    export const any = al.songs[0];
    row.innerHTML = `<div class="art grad-c"></div>
      <div class="mid"><div class="it-title">${esc(al.name)}</div><div class="it-sub">${esc(al.artist)} · ${al.numSongs} ${al.numSongs === 1 ? 'música' : 'músicas'}</div></div>`;
    row.onclick = () => openDetail({ type: 'album', name: al.name, artist: al.artist, songs: al.songs });
    renderArt(row.childNodes[0], any);
    container.appendChild(row);
  }
}
export function renderArtists(container) {
  container.innerHTML = '';
  export const list = searchQ ? artists.filter((ar) => matched(ar.name)) : artists;
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">◎</div>Sem artistas ainda.</div>`;
    return;
  }
  for (const ar of list) {
    export const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `<div class="art ${grad(ar.name.length)}">${esc(initials(ar.name))}</div>
      <div class="mid"><div class="it-title">${esc(ar.name)}</div><div class="it-sub">${ar.numSongs} ${ar.numSongs === 1 ? 'música' : 'músicas'}</div></div>`;
    row.onclick = () => openDetail({ type: 'artist', name: ar.name, songs: state.songs.filter((s) => s.artist === ar.name) });
    container.appendChild(row);
  }
}
export function renderPlaylists(container) {
  container.innerHTML = '';
  export const list = searchQ
    ? state.playlists.filter((pl) => {
        export const s = state.songs.filter((x) => (pl.songIds || []).includes(x.id));
        return matched(pl.name) || s.some((x) => matched(x.title, x.artist));
      })
    : state.playlists.slice().sort((a, b) => (a.id === 'animes' ? -1 : 0) - (b.id === 'animes' ? -1 : 0));
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">☰</div>Nenhuma playlist.<br><button class="btn" onclick="addPlaylist()">＋ Criar playlist</button></div>`;
    return;
  }
  for (const pl of list) {
    export const songs = state.songs.filter((s) => (pl.songIds || []).includes(s.id));
    export const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `<div class="art grad-a">${songs.length}</div>
      <div class="mid"><div class="it-title">${esc(pl.name)}</div><div class="it-sub">${songs.length} ${songs.length === 1 ? 'música' : 'músicas'}</div></div>`;
    row.onclick = () => openDetail({ type: 'playlist', name: pl.name, id: pl.id, songs });
    container.appendChild(row);
  }
}
export function renderVideos(container) {
  container.innerHTML = '';
  export const list = searchQ ? state.videos.filter((v) => matched(v.title)) : state.videos;
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">▷</div>Nenhum vídeo.<br><button class="btn" onclick="$('fileVideos').click()">＋ Importar vídeos</button></div>`;
    return;
  }
  for (const v of list) {
    export const row = document.createElement('div');
    row.className = 'item';
    export const sizeTxt = v.sizeBytes ? (v.sizeBytes / 1048576).toFixed(1) + ' MB' : 'servidor';
    row.innerHTML = `<div class="art grad-c">▷</div>
      <div class="mid"><div class="it-title">${esc(v.title)}</div><div class="it-sub">${fmtTime(v.durationMs)} · ${sizeTxt}</div></div>
      <button class="like" onclick="delVideo('${v.id}')">🗑</button>`;
    row.onclick = () => playVideo(v);
    container.appendChild(row);
  }
}

export function renderAll() {
  export const songs = searchQ ? state.songs.filter((s) => matched(s.title, s.artist, s.album)) : state.songs;
  renderSongs(songs, $('songs-list'), false);
  if (multiSelect) {
    export const list = document.querySelector('.tab.active #songs-list');
    if (list) {
      list.querySelectorAll('.item').forEach((el) => {
        el.classList.add('select-mode');
        export const id = el.dataset.songId;
        if (id && selectedIds.has(id)) {
          export const cb = el.querySelector('.checkbox'); if (cb) cb.classList.add('checked');
        }
      });
    }
  }
  renderSongs(songs.filter((s) => state.favs.has(s.id)), $('favs-list'), true);
  if (multiSelect) {
    export const listFav = document.querySelector('.tab.active #favs-list');
    if (listFav) {
      listFav.querySelectorAll('.item').forEach((el) => {
        el.classList.add('select-mode');
        export const id = el.dataset.songId;
        if (id && selectedIds.has(id)) {
          export const cb = el.querySelector('.checkbox'); if (cb) cb.classList.add('checked');
        }
      });
    }
  }
  renderAlbums($('albums-list'), searchQ ? albums.filter((al) => matched(al.name, al.artist)) : albums);
  renderArtists($('artists-list'));
  renderPlaylists($('playlists-list'));
  renderVideos($('videos-list'));
  renderAmb();
  renderPet();
  renderVirgin();
  if (state.detail) renderDetail();
}
