// ---------- Salas (watch party na LAN) ----------
export function roomEl() { return state.current && state.current.type === 'video' ? video : audio; }
export async function roomCmd(payload) {
  try {
    export const r = await fetch(getRemote() + '/api/room/' + state.room.code + '/cmd', {
      method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ key: state.room.key, evt: payload })
    });
    return r.ok;
  } catch (e) { toast(L('roomNoConn')); return false; }
}
export function roomReset(closed) {
  roomStopStream();
  ytStop();
  state.room = { role: 'off', code: '', key: '', nick: '', media: null, playing: false, positionMs: 0, members: [], messages: [], sse: null, timer: 0, poll: 0, retry: 0 };
  if ($('room-view')) roomRender();
  if (closed) toast(L('roomClosed'));
}
// Desliga so o SSE. Os timers (host tick e poll) tem vida propria: se o
// roomSub limpasse tudo, uma queda de Wi-Fi parava a transmissao da sala.
export function roomStopSse() {
  if (state.room.sse) { try { state.room.sse.close(); } catch (e) {} state.room.sse = null; }
  if (state.room.retry) { clearTimeout(state.room.retry); state.room.retry = 0; }
}
export function roomStopStream() {
  roomStopSse();
  if (state.room.timer) { clearInterval(state.room.timer); state.room.timer = 0; }
  if (state.room.poll) { clearInterval(state.room.poll); state.room.poll = 0; }
  state.room._sentPlaying = undefined; state.room._sentPos = 0;
}
export function roomSub() {
  roomStopSse();
  try {
    export const es = new EventSource(getRemote() + '/api/room/' + state.room.code + '/events' + remoteQuery());
    es.onmessage = (ev) => { try { roomGuestBackend(JSON.parse(ev.data)); } catch (e) {} };
    es.onerror = () => {
      try { es.close(); } catch (e) {}
      state.room.sse = null;
      if (state.room.role !== 'off' && !state.room.retry) {
        state.room.retry = setTimeout(() => { state.room.retry = 0; roomSub(); }, 3000);
      }
    };
    state.room.sse = es;
  } catch (e) {}
}
export async function roomPoll() {
  export const r = state.room;
  if (r.role === 'off' || !r.code) return;
  try {
    export const res = await fetch(getRemote() + '/api/room/' + r.code, { cache: 'no-store', headers: remoteHeaders() });
    if (!res.ok) { if (res.status === 404) roomReset(true); return; }
    export const snap = await res.json();
    r.members = snap.members || [];
    if (Array.isArray(snap.messages)) {
      export const has = new Set(snap.messages.map((m) => m.nick + '|' + m.text));
      export const extra = (r.messages || []).filter((m) => !has.has(m.nick + '|' + m.text));
      r.messages = extra.concat(snap.messages).slice(-150);
    }
    if (snap.media) r.media = snap.media;
    r.playing = !!snap.playing;
    r.positionMs = Number(snap.positionMs) || 0;
    if (r.role === 'guest' && r.media && (r.media.url || r.media.videoId)) {
      export const cur = state.current;
      export const yout = isYtMedia(r.media);
      export const needLoad = !cur || (yout ? cur.videoId !== (r.media.videoId || ytParseId(r.media.url)) || cur.url !== r.media.url : cur.url !== r.media.url);
      if (needLoad) {
        loadRoomMedia(r.media, false);
      } else if (yout) {
        if (r.playing !== r._lastSyncPlay || r.positionMs !== r._lastSyncPos) {
          r._lastSyncPlay = r.playing; r._lastSyncPos = r.positionMs;
          applyRoomSync(r.playing, r.positionMs);
        }
      } else {
        export const el = roomEl();
        if (el && el.src && state.current && state.current.url === r.media.url) {
          applyRoomSync(r.playing, r.positionMs);
        }
      }
    }
    roomRender();
  } catch (e) {}
}
export function roomGuestBackend(evt) {
  if (!evt || !evt.cmd) return;
  if (evt.cmd === 'msg') { roomAddMsg(evt); return; }
  if (state.room.role === 'host' || state.room.role === 'off') return;
  export const r = state.room;
  if (evt.cmd === 'media') {
    export const m = evt.media || {};
    if (!m.url && !m.videoId) return;
    export const yt = isYtMedia(m);
    r.media = { url: m.url || (m.videoId ? 'https://www.youtube.com/watch?v=' + m.videoId : ''), title: m.title || 'Mídia', artist: m.artist || '', durationMs: m.durationMs || 0, video: true, youtube: yt, videoId: m.videoId || ytParseId(m.url) };
    r.playing = false;
    r.positionMs = Number(evt.positionMs) || 0;
    loadRoomMedia(r.media, false);
    roomRender();
    return;
  }
  if (evt.cmd === 'sync') {
    if (!r.media || (!r.media.url && !r.media.videoId)) return;
    if (isYtMedia(r.media)) {
      if (evt.durationMs && !r.media.durationMs) { r.media.durationMs = evt.durationMs; }
      applyRoomSync(!!evt.playing, Number(evt.positionMs) || 0);
      roomRender();
      return;
    }
    applyRoomSync(!!evt.playing, Number(evt.positionMs) || 0);
    roomRender();
    return;
  }
  if (evt.cmd === 'close' || evt.cmd === 'roomClosed') roomReset(true);
}
export function applyRoomSync(playing, pos) {
  export const r = state.room;
  if (isYtMedia(r.media)) {
    export const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) { r.playing = !!playing; r.positionMs = pos; return; }
    export const t = pos / 1000;
    try {
      export const cur = p.getCurrentTime() || 0;
      export const drift = Math.abs(cur - t);
      if (playing) {
        if (p.getPlayerState() !== 1) {
          p.seekTo(t, true);
          p.playVideo();
        } else if (drift > 1.5) {
          p.seekTo(t, true);
        }
      } else {
        if (p.getPlayerState() === 1) p.pauseVideo();
        if (drift > 1.5) p.seekTo(t, true);
      }
    } catch (e) {}
    r.playing = !!playing;
    r.positionMs = pos;
    return;
  }
  export const el = roomEl();
  if (!el || !el.src) return;
  export const t = pos / 1000;
  export const drift = Math.abs((el.currentTime || 0) - t);
  if (playing) {
    if (el.paused) {
      try { el.currentTime = t; } catch (e) {}
      export const p = el.play();
      if (p && p.catch) p.catch(() => {});
    } else if (drift > 1.5) {
      try { el.currentTime = t; } catch (e) {}
    }
  } else {
    if (!el.paused) { try { el.pause(); } catch (e) {} }
    if (drift > 1.5) { try { el.currentTime = t; } catch (e) {} }
  }
  r.playing = !!playing;
  r.positionMs = pos;
}
export function loadRoomMedia(m, autoplay) {
  audio.pause(); video.pause();
  releaseVideoUrl();
  export const it = {
    id: 'room-' + Math.random().toString(36).slice(2, 10),
    title: m.title || 'Mídia', artist: m.artist || '', album: '',
    durationMs: m.durationMs || 0, type: 'video',
    url: m.url || (m.videoId ? 'https://www.youtube.com/watch?v=' + m.videoId : ''),
    blob: null, youtube: !!(m.youtube || m.videoId), videoId: m.videoId || ytParseId(m.url || '')
  };
  state.current = it;
  openPlayer();
  renderPlayer();
  if (it.youtube && it.videoId) {
    export const t = (Number(m.positionMs) || 0) / 1000;
    ytMount(it.videoId, t, autoplay);
    return;
  }
  export const el = it.type === 'video' ? video : audio;
  showEl(it.type === 'video' ? 'video' : 'audio');
  export const t = (Number(m.positionMs) || 0) / 1000;
  el.src = m.url;
  try { el.currentTime = t; } catch (e) {}
  if (autoplay) el.play().catch(() => {}); else el.pause();
}
export function roomCreateApply(nick) {
  (async () => {
    try {
      export const res = await fetch(getRemote() + '/api/room', {
        method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ nick })
      });
      if (!res.ok) { toast(L('roomNoConn')); return; }
      export const d = await res.json();
      state.room = { role: 'host', code: d.code, key: d.key, nick, media: null, playing: false, positionMs: 0, members: [{ nick }], messages: [], sse: null, timer: 0, poll: 0, retry: 0 };
      roomSub();
      state.room.poll = setInterval(roomPoll, 2500);
      state.room.timer = setInterval(roomHostTick, 1000);
      selectTab('room');
      roomRender();
      toast('Sala criada: ' + d.code);
    } catch (e) { toast(L('roomNoConn')); }
  })();
}
export function roomJoinApply(code, nick) {
  (async () => {
    try {
      export const res = await fetch(getRemote() + '/api/room/' + encodeURIComponent(code) + '/join', {
        method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ nick })
      });
      if (!res.ok) { toast(L('roomNotFind')); return; }
      export const snap = await res.json();
      state.room = { role: 'guest', code, key: '', nick, media: snap.media || null, playing: snap.playing, positionMs: snap.positionMs || 0, members: snap.members || [], messages: snap.messages || [], sse: null, timer: 0, poll: 0, retry: 0 };
      if (snap.media && (snap.media.url || snap.media.videoId)) loadRoomMedia(snap.media, false);
      roomSub();
      state.room.poll = setInterval(roomPoll, 2500);
      selectTab('room');
      roomRender();
    } catch (e) { toast(L('roomNoConn')); }
  })();
}
export function roomCreate() {
  export const modal = $('modal');
  modal.innerHTML = `<h3>＋ ${esc(L('roomCreate'))}</h3>
    <div style="display:grid;gap:8px;padding:6px 0">
      <input id="r-nick" placeholder="${esc(L('roomNickLbl'))}" value="${esc(state.nick || '')}" class="inp">
    </div>
    <div id="modal-actions">
      <button class="btn secondary" onclick="closeModal()">${esc(L('detClose'))}</button>
      <button class="btn" id="r-go">${esc(L('roomCreateGo'))}</button>
    </div>`;
  $('modal-wrap').classList.add('show');
  $('r-go').onclick = () => {
    export const nick = ($('r-nick').value || '').trim().slice(0, 32);
    if (!nick) { toast(L('roomNeedNick')); return; }
    closeModal();
    roomCreateApply(nick);
  };
  setTimeout(() => { const n = $('r-nick'); if (n) n.focus(); }, 60);
}
export function roomJoin() {
  export const modal = $('modal');
  modal.innerHTML = `<h3>🫂 ${esc(L('roomJoin'))}</h3>
    <div style="display:grid;gap:8px;padding:6px 0">
      <input id="r-code" placeholder="${esc(L('roomCodeLbl'))} — ABCD" maxlength="4" style="text-transform:uppercase" class="inp">
      <input id="r-nick" placeholder="${esc(L('roomNickLbl'))}" value="${esc(state.nick || '')}" class="inp">
    </div>
    <div id="modal-actions">
      <button class="btn secondary" onclick="closeModal()">${esc(L('detClose'))}</button>
      <button class="btn" id="r-go">${esc(L('roomGo'))}</button>
    </div>`;
  $('modal-wrap').classList.add('show');
  $('r-go').onclick = () => {
    export const code = ($('r-code').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    export const nick = ($('r-nick').value || '').trim().slice(0, 32);
    if (!code) { toast(L('roomNeedCode')); return; }
    if (!nick) { toast(L('roomNeedNick')); return; }
    closeModal();
    roomJoinApply(code, nick);
  };
  setTimeout(() => { const c = $('r-code'); if (c) c.focus(); }, 60);
}
export function roomLeave() {
  export const r = state.room;
  if (r.role === 'guest' && r.code) {
    try { fetch(getRemote() + '/api/room/' + r.code + '/leave', { method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ nick: r.nick }) }).catch(() => {}); } catch (e) {}
  } else if (r.role === 'host' && r.code) {
    roomCmd({ cmd: 'close' });
  }
  roomReset(false);
  toast(L('roomAutoLeave'));
}
export function roomCopyCode() {
  export const pub = state.phone.server && (state.phone.server.publicUrl || state.phone.server.url);
  export const invite = roomInviteText();
  export const share = () => copyToClipboard(invite).then((ok) => toast(ok ? L('roomCopied') : invite));
  try {
    if (navigator.share && invite !== state.room.code) {
      navigator.share({ title: 'Sala TAMI ' + state.room.code, text: invite, url: pub || '' }).catch(share);
    } else {
      share();
    }
  } catch (e) { share(); }
}
export async function roomSendMedia(item) {
  if (state.room.role !== 'host') return;
  export const yt = !!(item.videoId || isYtMedia(item));
  export const media = {
    url: item.url || (item.videoId ? 'https://www.youtube.com/watch?v=' + item.videoId : ''),
    title: item.title || item.name || 'Mídia',
    artist: item.artist || '', durationMs: item.durationMs || 0,
    video: !!(item.video || item.type === 'video') || yt,
    youtube: yt,
    videoId: item.videoId || ytParseId(item.url || '')
  };
  export const ok = await roomCmd({ cmd: 'media', media, positionMs: 0 });
  if (!ok) return;
  state.room.media = media;
  state.room.playing = false;
  state.room.positionMs = 0;
  loadRoomMedia(media, false);
  export const el = roomEl();
  if (el && el.src) { try { el.pause(); } catch (e) {} }
  closeModal();
  if (state.tab !== 'room') selectTab('room');
  roomRender();
}
export function roomPickMedia() {
  if (state.room.role !== 'host') return;
  export const songs = state.phone.songs || [];
  export const vids = state.phone.videos || [];
  export const modal = $('modal');
  export let html = `<h3>🎬 ${esc(L('roomPickTitle'))}</h3><div class="list" style="max-height:52vh;overflow-y:auto;padding:0">`;
  if (!songs.length && !vids.length) {
    html += `<div class="empty" style="padding:14px 8px">${esc(L('roomServerEmpty'))}</div>`;
  }
  if (vids.length) {
    html += `<div class="section">▶ ${esc(L('phVideoSec'))}</div>`;
    vids.forEach((x, i) => {
      html += `<div class="mrow" data-pvm="v${i}"><span class="art small grad-c">▷</span><div class="mid"><div class="it-title">${esc(x.title)}</div></div></div>`;
    });
  }
  if (songs.length) {
    html += `<div class="section">♪ ${esc(L('phSongsSec'))}</div>`;
    songs.forEach((x, i) => {
      html += `<div class="mrow" data-pvm="s${i}"><span class="art small grad-e">♪</span><div class="mid"><div class="it-title">${esc(x.title)}</div><div class="it-sub">${esc(x.artist || '')}</div></div></div>`;
    });
  }
  html += `</div>
    <div style="padding:6px 0;display:flex;flex-direction:column;gap:6px">
      <button class="btn secondary" style="width:100%" id="r-urlbtn">⤴ ${esc(L('roomPasteUrl'))}</button>
      <button class="btn secondary" style="width:100%" id="r-ytbtn">🔴 ${esc(L('roomYt'))}</button>
    </div>
    <div id="r-urlbox" style="display:none;gap:8px;padding:2px 0">
      <input id="r-urlin" placeholder="${esc(L('roomUrlPh'))}" class="inp">
      <input id="r-title" placeholder="${esc(L('roomTitlePh'))}" class="inp">
      <button class="btn" id="r-urlgo" style="width:100%">OK</button>
    </div>
    <div id="r-ytbox" style="display:none;gap:8px;padding:2px 0">
      <input id="r-yturl" placeholder="${esc(L('roomYtPh'))}" class="inp">
      <input id="r-yttitle" placeholder="${esc(L('roomTitlePh'))}" class="inp">
      <button class="btn" id="r-ytgo" style="width:100%">OK</button>
    </div>
    <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${esc(L('detClose'))}</button></div>`;
  modal.innerHTML = html;
  $('modal-wrap').classList.add('show');
  modal.querySelectorAll('[data-pvm]').forEach((row) => {
    row.onclick = () => {
      export const t = row.dataset.pvm;
      export const i = +t.slice(1);
      export const item = t[0] === 'v' ? vids[i] : songs[i];
      if (item && item.url) roomSendMedia(item);
    };
  });
  $('r-urlbtn').onclick = () => { const b = $('r-urlbox'); b.style.display = 'grid'; };
  $('r-ytbtn').onclick = () => { const b = $('r-ytbox'); b.style.display = 'grid'; };
  $('r-ytgo').onclick = () => {
    export const v = ($('r-yturl').value || '').trim();
    export const id = ytParseId(v);
    if (!id) { toast(L('ytBad')); return; }
    export const title = ($('r-yttitle').value || '').trim();
    closeModal();
    roomSendMedia({ videoId: id, url: 'https://www.youtube.com/watch?v=' + id, title: title || '', video: true });
  };
  $('r-urlgo').onclick = () => {
    export const url = ($('r-urlin').value || '').trim();
    if (!url) { toast(L('roomNeedCode')); return; }
    export const title = ($('r-title').value || '').trim();
    export const video = /\.(mp4|mkv|webm|m4v|mov|avi)(\?|#|$)/i.test(url);
    closeModal();
    roomSendMedia({ url, title: title || url.split('/').pop() || 'Mídia', video });
  };
}
export function roomHostTick() {
  export const r = state.room;
  if (r.role !== 'host' || !r.media) return;
  export let playing, pos;
  if (isYtMedia(r.media)) {
    export const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) return;
    try { playing = p.getPlayerState() === 1; pos = Math.round((p.getCurrentTime() || 0) * 1000); } catch (e) { return; }
    try { const d = p.getDuration && p.getDuration(); if (d && !r.media.durationMs) r.media.durationMs = Math.round(d * 1000); } catch (e) {}
  } else {
    export const el = roomEl();
    if (!el || !el.src) return;
    playing = !el.paused && !el.ended && !!el.src;
    pos = Math.round((el.currentTime || 0) * 1000);
  }
  r.playing = playing; r.positionMs = pos;
  export const bar = $('room-bar');
  if (bar && r.media.durationMs) bar.style.width = Math.min(100, (pos / r.media.durationMs) * 100) + '%';
  if (playing !== r._sentPlaying || Math.abs(pos - (r._sentPos || 0)) > 800) {
    r._sentPlaying = playing;
    r._sentPos = pos;
    roomCmd({ cmd: 'sync', playing, positionMs: pos, durationMs: r.media.durationMs || 0 });
  }
  if (!r._lastRender || Date.now() - r._lastRender > 2000) {
    r._lastRender = Date.now();
    roomRender();
  }
}
export async function roomToggle() {
  export const r = state.room;
  if (!r.media) { toast(L('roomPickMediaFirst')); return; }
  if (isYtMedia(r.media)) {
    export const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) { toast(L('roomPickMediaFirst')); return; }
    export let playing;
    try {
      export const playingNow = p.getPlayerState() === 1;
      if (playingNow) p.pauseVideo(); else p.playVideo();
      playing = !playingNow;
      r.playing = playing;
      r.positionMs = Math.round((p.getCurrentTime() || 0) * 1000);
    } catch (e) { return; }
    await roomCmd({ cmd: 'sync', playing, positionMs: r.positionMs, durationMs: r.media.durationMs || 0 });
    roomRender();
    return;
  }
  export const el = roomEl();
  if (!el || !el.src) { toast(L('roomPickMediaFirst')); return; }
  if (el.paused || el.ended) safePlay(el); else el.pause();
  state.room.playing = !el.paused && !el.ended && !!el.src;
  state.room.positionMs = Math.round((el.currentTime || 0) * 1000);
  await roomCmd({ cmd: 'sync', playing: state.room.playing, positionMs: state.room.positionMs });
  roomRender();
}
export function roomGuestTap() {
  export const r = state.room;
  if (isYtMedia(r.media)) {
    export const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) return;
    export const playingNow = p.getPlayerState() === 1;
    try { if (playingNow) p.pauseVideo(); else p.playVideo(); } catch (e) {}
    roomRender();
    return;
  }
  export const el = roomEl();
  if (!el || !el.src) return;
  if (el.paused) safePlay(el); else el.pause();
  roomRender();
}
export function roomAddMsg(m) {
  if (!m || !m.text) return;
  export const r = state.room;
  if (r.role === 'off') return;
  export const dup = (r.messages || []).some((x) => x.nick === m.nick && x.text === m.text);
  if (!dup) r.messages = (r.messages || []).concat([{ t: m.t, nick: m.nick, text: m.text }]).slice(-150);
  renderChat();
}
export function roomClock(t) {
  if (!t) return '';
  export const d = new Date(t);
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}
export function renderChat() {
  export const bx = $('rt-msgs');
  if (!bx) return;
  export const near = bx.scrollHeight - bx.scrollTop - bx.clientHeight < 40;
  bx.innerHTML = (state.room.messages || []).map((m) => `<div class="rt-msg"><b>${esc(m.nick || '?')}</b> ${esc(m.text)}<span class="rt-time">${roomClock(m.t)}</span></div>`).join('') || '';
  if (near) bx.scrollTop = bx.scrollHeight;
}
export async function roomSendMsg() {
  export const r = state.room;
  if (!r.code || r.role === 'off') { toast(L('roomNeedRoom')); return; }
  export const inp = $('rt-input');
  if (!inp) return;
  export const text = (inp.value || '').trim().slice(0, 500);
  if (!text) { toast(L('roomNeedMsg')); return; }
  inp.value = '';
  roomAddMsg({ t: Date.now(), nick: r.nick || '?', text, local: true });
  export let res;
  try {
    res = await fetch(getRemote() + '/api/room/' + encodeURIComponent(r.code) + '/msg', {
      method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ nick: r.nick, text })
    });
  } catch (e) { res = null; }
  if (!res || !res.ok) {
    r.messages = (r.messages || []).filter((m) => !(m.local && m.nick === r.nick && m.text === text));
    renderChat();
    toast(L('roomNoConn'));
    return;
  }
  export const echo = await res.json().catch(() => null);
  if (echo && echo.msg && echo.msg.t) {
    export const dup = (r.messages || []).some((x) => x.nick === echo.msg.nick && x.text === echo.msg.text);
    if (dup) r.messages = (r.messages || []).map((x) => (x.nick === echo.msg.nick && x.text === echo.msg.text ? { t: echo.msg.t, nick: x.nick, text: x.text } : x));
    renderChat();
  }
}
export function roomRender() {
  export const cv = $('room-view');
  if (!cv) return;
  export const r = state.room;
  // O roomRender roda ~1x/s. Recriar o input de chat a cada passada fechava o
  // teclado no meio da digitacao; agora o input so e reconstruido quando a
  // estrutura muda de verdade.
  export const prevInput = $('rt-input');
  export const prevVal = prevInput ? prevInput.value : '';
  export const keepFocus = document.activeElement && document.activeElement.id === 'rt-input';
  export let html = '';
  if (r.role === 'off') {
    html = `<div class="section">🫂 ${esc(L('roomTab'))}</div>
      <div class="empty" style="padding:18px 8px"><div class="big">🫂</div>${esc(L('roomIntro'))}</div>
      <div style="display:flex;gap:8px;padding:0 2px 10px">
        <button class="btn" style="flex:1" onclick="roomCreate()">＋ ${esc(L('roomCreate'))}</button>
        <button class="btn secondary" style="flex:1" onclick="roomJoin()">${esc(L('roomJoin'))}</button>
      </div>`;
  } else {
    export const host = r.role === 'host';
    export const media = r.media;
    html = `<div class="section" style="display:flex;align-items:center;justify-content:space-between">🫂 ${esc(L('roomMembers'))}${host ? ' · <b>' + esc(r.code) + '</b>' : ''}
        <span class="elink" style="font-size:12px" onclick="${host ? 'roomCopyCode()' : 'roomLeave()'}">${esc(host ? L('roomCopy') : L('roomLeave'))}</span></div>`;
    export const members = r.members && r.members.length ? r.members : [{ nick: host ? r.nick : '…' }];
    html += `<div style="display:flex;flex-wrap:wrap;gap:6px;padding:2px 2px 8px">` +
      members.map((m) => `<span class="member-chip">${esc(m.nick)}</span>`).join('') +
      `</div>`;
    html += `<div class="section">🎬 ${esc(L('roomPalco'))}</div>`;
    if (media) {
      export const yout = isYtMedia(media);
      export const playingNow = host
        ? (yout
          ? (() => { const p = ytPlayer; return !!(p && p.getPlayerState && p.getPlayerState() === 1); })()
          : (() => { const el = roomEl(); return !!(el && el.src && !el.paused && state.current && state.current.url === media.url); })())
        : r.playing;
      export const srcIcon = yout ? '<span style="color:#FF0000;font-weight:800">▶</span>' : (media.video ? '▷' : '♪');
      html += `<div class="item">
        <div class="art small grad-c">${srcIcon}</div>
        <div class="mid"><div class="it-title">${esc(media.title)}</div><div class="it-sub">${esc(media.artist || '')}${media.durationMs ? ' · ' + fmtClock(media.durationMs) : ''}${yout ? ' · YouTube' : ''}</div></div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;padding:6px 2px">
        <button class="pmain" ${host ? 'onclick="roomToggle()"' : 'onclick="roomGuestTap()"'} title="${esc(host ? L('roomPlay') : L('roomGuestStart'))}" style="min-width:52px;height:52px">${playingNow ? '⏸' : '▶'}</button>
        <div style="flex:1;min-width:0">
          <div class="p-time" style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text2) !important;padding:0 2px">
            <span>${fmtClock(state.room.positionMs)}</span><span>${media.durationMs ? fmtClock(media.durationMs) : ''}</span>
          </div>
          <div class="p-progress"><div class="p-bar" id="room-bar" style="width:${media.durationMs ? Math.min(100, (state.room.positionMs / media.durationMs) * 100) : 0}%"></div></div>
        </div>
      </div>`;
      html += `<div class="sub-hint">${host ? esc(L('roomWaiting')) : '◉ ' + esc(L('roomFollow'))}</div>`;
    } else {
      html += `<div class="empty" style="padding:14px 8px">${esc(L('roomNoMedia'))}</div>`;
      if (host) html += `<div class="sub-hint">${esc(L('roomWaiting'))}</div>`;
    }
    if (host) {
      html += `<div style="display:flex;gap:8px;margin:6px 2px 12px">
        <button class="btn" style="flex:1" onclick="roomPickMedia()">🎬 ${esc(L('roomPick'))}</button>
        <button class="btn secondary" style="flex:0" onclick="roomLeave()">${esc(L('roomLeave'))}</button>
      </div>`;
    }
    html += `<div class="section">${esc(L('roomChat'))}</div>
      <div class="rt-box"><div id="rt-msgs"></div></div>
      <div class="rt-row" id="rt-row">
        <input id="rt-input" placeholder="${esc(L('roomMsgPh'))}">
        <button class="btn" onclick="roomSendMsg()">${esc(L('roomSend'))}</button>
      </div>`;
    if (host) html += `<div class="sub-hint">${esc(L('roomFarTip'))}</div>`;
  }
  // Preserva o mesmo no do input em vez de recria-lo: recriar o elemento a
  // cada roomRender (~1x/s) fechava o teclado e perdia a composicao IME
  // enquanto o usuario digitava no chat.
  export const oldInput = $('rt-input');
  if (oldInput && oldInput.parentElement) oldInput.parentElement.removeChild(oldInput);
  cv.innerHTML = html;
  renderChat();
  export const ri = $('rt-input');
  export const row = $('rt-row');
  if (ri && row && oldInput) {
    row.insertBefore(oldInput, row.firstChild);
    ri.value = prevVal;
    if (keepFocus) { try { ri.focus(); } catch (e) {} }
  } else if (ri) {
    ri.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) roomSendMsg(); });
    ri.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  }
}
