// ---------- Remote control (celular via telemetria) ----------
export let phoneTimer = 0;
export function fmtClock(ms) { return fmtTime(ms || 0); }
export function phoneStatusLine() {
  export const p = state.phone;
  export const dev = (p.dev || '').slice(0, 8);
  export const app = p.state && p.state.app ? ' · TAMI ' + p.state.app : '';
  if (p.online) return `<span class="dot on" style="display:inline-block"></span> Celular conectado (${esc(dev)}${app})`;
  return '<span class="dot" style="display:inline-block"></span> Celular offline — abra o TAMI no Android';
}
export function phonePlaying() {
  export const s = state.phone.state;
  return s && s.playing && s.current;
}
export async function pollRemote() {
  if (!getRemote()) { state.phone.online = false; try { renderPhone(); } catch (e) {} return; }
  try {
    export const r = await fetch(getRemote() + '/remote', { cache: 'no-store', headers: remoteHeaders() });
    if (!r.ok) throw new Error('!ok');
    export const d = await r.json();
    state.phone.dev = d.dev || '';
    state.phone.state = d.state || null;
    state.phone.songs = d.songs && d.songs.songs ? d.songs.songs : null;
    state.phone.videos = d.songs && d.songs.videos ? d.songs.videos : null;
    state.phone.server = d.server || { url: getRemote(), publicUrl: getRemote() };
    state.phone.online = !!(d.state && d.state.ts && Date.now() / 1000 - d.state.ts < 20);
    renderPhone();
  } catch (e) {
    state.phone.online = false;
    renderPhone();
  }
}
export async function sendCmd(cmd, value) {
  try {
    await fetch(getRemote() + '/cmd', {
      method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ cmd, value })
    });
  } catch (e) { toast('Sem conexão com o servidor do celular.'); }
}
export function companionExec(cmd, value) {
  try {
    switch (cmd) {
      case 'toggle': togglePlay(); break;
      case 'next': pjNext(); break;
      case 'prev': prev(); break;
      case 'seek': {
        export const t = Math.max(0, (+value || 0) / 1000);
        if (state.current && state.current.type === 'video') video.currentTime = t;
        else audio.currentTime = t;
        break;
      }
      case 'volume': {
        export const v = Math.min(100, Math.max(0, +value || 0)) / 100;
        audio.volume = v; video.volume = v;
        break;
      }
    }
  } catch (e) {}
}
export function companionState() {
  export const el = state.current && state.current.type === 'video' ? video : audio;
  export const cur = state.current ? {
    id: state.current.id, title: state.current.title, artist: state.current.artist,
    album: state.current.album, durationMs: state.current.durationMs
  } : null;
  return {
    ts: Date.now() / 1000,
    app: installedVersion() || '',
    playing: !!(el && el.src && !el.paused),
    current: cur,
    positionMs: el && el.src ? Math.round((el.currentTime || 0) * 1000) : 0,
    durationMs: el && el.src && el.duration ? Math.round(el.duration * 1000) : ((cur && cur.durationMs) || 0),
    volume: Math.round((el && el.volume != null ? el.volume : 1) * 100),
    queue: (state.queue || []).slice(0, 50).map((s) => ({ id: s.id, title: s.title, artist: s.artist, durationMs: s.durationMs }))
  };
}
export function publishState() {
  if (!state.db) return;
  // Precisa usar o mesmo endereco configurado na aba Celular: com '/api/state'
  // relativo o estado ia para o servidor da propria pagina, e nao para o PC.
  export const base = getRemote();
  try { fetch(base + '/api/state', { method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ dev: state.nick || navigator.platform || 'PC', state: companionState() }) }).catch(() => {}); } catch (e) {}
}
export let companionEvents = null;
export let companionTimer = 0;
export async function probeCompanion() {
  try {
    export const base = getRemote();
    export const r = await fetch(base + '/__companion__', { cache: 'no-store', headers: remoteHeaders() });
    if (!r.ok) return;
    await r.json();
    window.__COMPANION__ = true;
    toast('Modo acompanhante ativo — aba Celular conectada.');
    if (companionEvents) { try { companionEvents.close(); } catch (e) {} companionEvents = null; }
    if (companionTimer) { clearInterval(companionTimer); companionTimer = 0; }
    // EventSource nao aceita cabecalhos: o token vai na query (?t=).
    export const es = new EventSource(base + '/api/events' + remoteQuery());
    es.onmessage = (ev) => {
      try {
        export const m = JSON.parse(ev.data);
        if (!m || !m.cmd) return;
        if (m.cmd === 'newlib') { autoImportCompanion(m.value); return; }
        companionExec(m.cmd, m.value);
      } catch (e) {}
    };
    es.onerror = () => { try { es.close(); } catch (e) {} if (companionEvents === es) companionEvents = null; };
    companionEvents = es;
    companionTimer = setInterval(publishState, 2500);
    setTimeout(publishState, 1000);
  } catch (e) {}
}
export function stopCompanion() {
  if (companionEvents) { try { companionEvents.close(); } catch (e) {} companionEvents = null; }
  if (companionTimer) { clearInterval(companionTimer); companionTimer = 0; }
}
window.addEventListener('pagehide', () => { stopCompanion(); stopYtTicker(); });
export function phoneSet() {
  export let v = ($('phone-addr').value || '').trim().replace(/\/+$/, '');
  if (!v) { toast('Digite o endereço do servidor.'); return; }
  if (!/^https?:\/\//i.test(v)) v = 'http://' + v;
  // O token do servidor pode vir na query: http://ip:8081?t=SEGREDO.
  // Ele e guardado separado e vai no cabecalho das requisicoes.
  try {
    export const u = new URL(v);
    export const t = u.searchParams.get('t');
    if (t) {
      REMOTE_TOKEN = t;
      try { localStorage.setItem('tami-token', t); } catch (e2) {}
      u.searchParams.delete('t');
      v = u.toString().replace(/\/+$/, '');
    }
  } catch (e) {}
  REMOTE = v;
  phoneAddrDraftValue = v;
  try { localStorage.setItem('tami-remote', v); } catch (e) {}
  toast('Servidor definido: ' + v);
  $('phone-addr').value = v;
  pollRemote();
}
export function phoneTokenSet() {
  export const el = $('phone-token');
  export const t = el ? String(el.value || '').trim() : '';
  REMOTE_TOKEN = t;
  try { t ? localStorage.setItem('tami-token', t) : localStorage.removeItem('tami-token'); } catch (e) {}
  toast(t ? L('phoneTokenSet') : L('phoneTokenClear'));
  pollRemote();
}
export function phoneTokenClear() {
  REMOTE_TOKEN = '';
  try { localStorage.removeItem('tami-token'); } catch (e) {}
  export const el = $('phone-token');
  if (el) el.value = '';
  toast(L('phoneTokenClear'));
  pollRemote();
}
// navigator.clipboard so existe em contexto seguro (https/localhost). Na LAN
// (http://192.168.x.x:8081) ele e undefined e a chamada estourava. O fallback
// usa um textarea temporario, que funciona em qualquer contexto.
export function copyToClipboard(text) {
  export const t = String(text || '');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(t).then(() => true).catch(() => fallbackCopy(t));
    }
  } catch (e) {}
  return Promise.resolve(fallbackCopy(t));
}
export function fallbackCopy(t) {
  try {
    export const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    export const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}
export function phoneCopyLink() {
  export const pub = (state.phone.server && state.phone.server.publicUrl) || getRemote();
  copyToClipboard(pub).then((ok) => toast(ok ? L('roomLinkCopied') : pub));
}
export function phoneShareLink() {
  export const pub = (state.phone.server && (state.phone.server.publicUrl || state.phone.server.url)) || getRemote();
  try {
    if (navigator.share) {
      navigator.share({ title: 'Servidor TAMI', text: 'Servidor TAMI: ' + pub, url: pub }).catch(() => {});
    } else {
      copyToClipboard(pub).then((ok) => toast(ok ? L('roomLinkCopied') : pub));
    }
  } catch (e) {}
}
export function roomInviteText() {
  export const pub = state.phone.server && (state.phone.server.publicUrl || state.phone.server.url);
  if (!pub) return state.room.code;
  export const host = pub.replace(/^https?:\/\//, '').split(/[:/?#]/)[0];
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/.test(host)) return state.room.code;
  return '🫂 Sala TAMI ' + state.room.code + ' · servidor: ' + pub;
}
export function phonePlay() { sendCmd('toggle'); }
export function phonePrev() { sendCmd('prev'); }
export function phoneNext() { sendCmd('next'); }
export function phoneSeekNow(v) { sendCmd('seek', Math.round(+v * 1000)); }
export function phoneVolume(v) { sendCmd('volume', Math.round(+v * 100)); }
export function phoneReload() {
  pollRemote().then(() => toast('Lista do celular atualizada.'));
}
export async function companionRestore() {
  try {
    export const r = await fetch(getRemote() + '/remote', { cache: 'no-store' });
    if (!r.ok) return;
    export const d = await r.json();
    export const st = d.state || {};
    export const q = Array.isArray(st.queue) ? st.queue.filter((x) => x && x.id) : [];
    if (!q.length || !(state.songs || []).length) return;
    export const pool = new Map(state.songs.map((s) => [s.id, s]));
    export const list = [];
    for (const x of q) { const sm = pool.get(x.id); if (sm) list.push(sm); }
    if (!list.length) return;
    export const curId = st.current && st.current.id;
    export let idx = curId ? list.findIndex((s) => s.id === curId) : 0;
    if (idx < 0) idx = 0;
    state.queue = list;
    state.queueIndex = idx;
    playCurrent();
    export const el = state.current && state.current.type === 'video' ? video : audio;
    if (el) {
      export const pauseIfPaused = () => { if (st.playing === false) { try { el.pause(); } catch (e) {} } };
      export const pos = (Number(st.positionMs) || 0) / 1000;
      export const applyPos = () => {
        try { if (pos > 0) el.currentTime = pos; pauseIfPaused(); } catch (e) {}
      };
      if (el.readyState >= 1) applyPos();
      else el.addEventListener('loadedmetadata', applyPos, { once: true });
      pauseIfPaused();
    }
  } catch (e) {}
}
export async function autoImportCompanion(v) {
  try {
    export const r = await fetch(getRemote() + '/remote', { cache: 'no-store' });
    if (!r.ok) return;
    export const d = await r.json();
    export const list = (d.songs && d.songs.songs) || [];
    if (!list.length) return;
    export const existing = new Set((state.songs || []).map((s) => s.url).filter(Boolean));
    export let added = 0;
    for (const x of list) {
      if (!x.url || existing.has(x.url)) continue;
      try {
        await putSong({
          id: 'r' + seedHash(x.url).toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          title: x.title || 'Música', artist: x.artist || 'Artista desconhecido',
          album: x.album || UNKNOWN, year: new Date().getFullYear(),
          durationMs: x.durationMs || 0, type: 'song', url: x.url,
          name: (x.title || 'Música') + '.mp3', createdAt: Date.now() + added
        });
        existing.add(x.url);
        added++;
      } catch (e) { console.warn('autoimport', e); }
    }
    if (added > 0) {
      await reloadAll();
      toast(L('phAutoImport').replace('{n}', added));
    } else if (v && v.count) {
      toast(L('phAutoImport').replace('{n}', v.count));
    }
  } catch (e) {}
}
export function renderPhone() {
  export const cv = $('phone-view');
  if (!cv) return;
  export const wasQ = document.activeElement && document.activeElement.id === 'phone-q';
  export const addrEl = $('phone-addr');
  // O polling de 3s redesenha a aba inteira. Sem guardar o rascunho do
  // endereco, tudo que o usuario digitava era apagado a cada rodada.
  if (addrEl && document.activeElement !== addrEl) phoneAddrDraftValue = addrEl.value;
  export const wasAddr = document.activeElement && document.activeElement.id === 'phone-addr';
  export const wasToken = document.activeElement && document.activeElement.id === 'phone-token';
  export const tokenEl = $('phone-token');
  // Mesmo problema do endereco: o token digitado sumia no redesenho.
  if (tokenEl && document.activeElement !== tokenEl) phoneTokenDraftValue = tokenEl.value;
  export const p = state.phone;
  export const s = p.state || {};
  export const cur = s.current || null;
  export const q = s.queue && s.queue.length ? s.queue : [];
  export const songs = p.songs || [];
  export const pub = (p.server && (p.server.publicUrl || p.server.url)) || getRemote();
  export const pubHost = pub.replace(/^https?:\/\//, '').split(/[:/?#]/)[0];
  export const isPubRemote = /^https:\/\//i.test(pub) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/.test(pubHost);
  export let html = `<div class="phone-card">
    <div class="phone-status">${phoneStatusLine()}</div>
    <div style="display:flex;gap:6px;margin:10px 2px 6px">
      <input id="phone-addr" value="${esc(phoneAddrDraft())}" placeholder="http://seu-pc:8081" style="flex:1;min-width:0;padding:8px 10px;border:1px solid var(--border,#333);border-radius:10px;background:var(--bg2,#16161d);color:var(--text,#eee);font-size:13px">
      <button class="btn" onclick="phoneSet()" style="flex:0">${esc(L('phoneGo'))}</button>
    </div>
    <div style="font-size:11px;color:var(--text2,#999);margin:-2px 2px 6px">Endereço do PC com o servidor acompanhante — ex.: <b>192.168.1.10:8081</b> ou um link público</div>
    <div style="margin:0 2px 8px">
      <div style="font-size:11px;color:var(--text2,#999);padding:0 2px 4px">${esc(L('phoneTokenLbl'))}</div>
      <div style="display:flex;gap:6px">
        <input id="phone-token" type="password" value="${esc(phoneTokenDraftValue || getRemoteToken())}" placeholder="${esc(L('phoneTokenPh'))}" autocomplete="off" style="flex:1;min-width:0;padding:8px 10px;border:1px solid var(--border,#333);border-radius:10px;background:var(--bg2,#16161d);color:var(--text,#eee);font-size:13px">
        <button class="btn" onclick="phoneTokenSet()" style="flex:0">${esc(L('phoneGo'))}</button>
        <button class="btn secondary" onclick="phoneTokenClear()" style="flex:0">✕</button>
      </div>
    </div>
    <div style="border:1px solid var(--border,#333);border-radius:12px;background:var(--bg2,#16161d);padding:10px;margin:2px 2px 10px">
      <div style="font-size:11px;color:var(--text2,#999);padding:0 2px 4px">${esc(L('phoneServAddr'))}</div>
      <code style="display:block;font-size:12px;color:var(--text,#eee);word-break:break-all;background:var(--surface-v,#1b1b24);border:1px solid var(--divider,#333);border-radius:8px;padding:8px;margin:0 0 8px">${esc(getRemote())}</code>
      <div style="font-size:11px;color:var(--text2,#999);padding:0 2px 4px">${esc(L('phoneServPub'))}</div>
      <code style="display:block;font-size:12px;color:var(--text,#eee);word-break:break-all;background:var(--surface-v,#1b1b24);border:1px solid var(--divider,#333);border-radius:8px;padding:8px;margin:0 0 8px">${esc(pub)}</code>
      <div style="display:flex;gap:6px;padding:0 2px">
        <button class="btn secondary" style="flex:1" onclick="phoneCopyLink()">🔗 ${esc(L('phoneCopy'))}</button>
        <button class="btn secondary" style="flex:1" onclick="phoneShareLink()">📤 ${esc(L('phoneShare'))}</button>
      </div>
      <div style="font-size:11px;color:var(--text2,#999);padding:8px 2px 0;line-height:1.45">${isPubRemote ? esc(L('phonePubFar')) : esc(L('phonePubLan'))}</div>
    </div>
    <div style="border:1px solid var(--border,#333);border-radius:12px;background:var(--bg2,#16161d);padding:10px;margin:0 2px 10px">
      <div style="font-size:13px;font-weight:700;color:var(--text,#eee);padding:0 2px 6px">🫂 ${esc(L('phoneServRoom'))}</div>
      <div style="font-size:12px;color:var(--text2,#999);padding:0 2px 6px;line-height:1.45">${esc(L('phoneServRoomDesc'))}</div>
      <div style="display:flex;gap:6px;padding:0 2px">
        <button class="btn" style="flex:1" onclick="selectTab('room')">🫂 ${esc(L('roomTab'))}</button>
        <button class="btn secondary" style="flex:1" onclick="roomJoin()">${esc(L('roomJoin'))}</button>
      </div>
    </div>`;

  if (cur) {
    export const playing = phonePlaying();
    html += `<div class="phone-song">
      <div class="art grad-e" style="width:54px;height:54px;font-size:20px">${esc(initials((cur.album && cur.album !== UNKNOWN ? cur.album : cur.title) || '?'))}</div>
      <div class="mid">
        <div class="it-title">${esc(cur.title)}</div>
        <div class="it-sub">${esc(cur.artist || '')}${cur.album && cur.album !== UNKNOWN ? ' · ' + esc(cur.album) : ''}</div>
      </div>
    </div>
    <div class="phone-controls">
      <button onclick="phonePrev()" title="Anterior">⏮</button>
      <button class="pmain" onclick="phonePlay()">${playing ? '⏸' : '▶'}</button>
      <button onclick="phoneNext()" title="Próxima">⏭</button>
    </div>
    <input type="range" class="pseek" id="phone-seek" min="0" value="${(s.positionMs || 0) / 1000}" max="${Math.round((cur.durationMs || 1000) / 1000)}" step="0.1">
    <div class="p-time" style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text2);padding:0 2px">
      <span>${fmtClock(s.positionMs)}</span><span>${fmtClock(cur.durationMs)}</span>
    </div>
    <div class="pvol">🔉 <input type="range" id="phone-vol" min="0" max="100" step="1" value="${s.volume != null ? s.volume : 70}"> 🔊</div>`;
  } else {
    html += `<div class="empty" style="padding:20px 8px"><div class="big">📱</div>Nada tocando no celular.</div>`;
  }

  html += `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px">
      <div class="elink" onclick="phoneReload()">🔎 Buscar novidades</div>
      <div class="elink" onclick="phoneReload()">🔄 Atualizar</div>
    </div>
  </div>`;

  html += `<div class="section">Fila no celular${q.length ? ' · ' + q.length : ''}</div>
  <div class="phone-clist" id="phone-queue">`;
  if (q.length) {
    q.slice(0, 20).forEach((x, i) => {
      export const active = cur && cur.id === x.id;
      html += `<div class="item${active ? ' play' : ''}">
        <div class="art small grad-${'abcde'[i % 5]}"></div>
        <div class="mid"><div class="it-title">${esc(x.title)}</div><div class="it-sub">${esc(x.artist || '')}</div></div>
        <span style="color:var(--text2);font-size:12px">${fmtClock(x.durationMs)}</span>
      </div>`;
    });
  } else {
    html += `<div class="empty" style="padding:16px 8px"><div class="big">♪</div>Fila vazia no celular.</div>`;
  }
  html += `</div>`;

  html += `<div class="section" style="display:flex;align-items:center;justify-content:space-between">Músicas do celular${songs.length ? ' · ' + songs.length : ''}</div>
  <div style="display:flex;gap:6px;margin:0 2px 6px">
    <input id="phone-q" value="${esc(phoneSearch)}" placeholder="${esc(L('phSearch'))}" style="flex:1;min-width:0;padding:8px 10px;border:1px solid var(--border,#333);border-radius:10px;background:var(--bg2,#16161d);color:var(--text,#eee);font-size:13px">
    <select id="phone-sort" style="padding:8px;border:1px solid var(--border,#333);border-radius:10px;background:var(--bg2,#16161d);color:var(--text,#eee);font-size:13px">
      <option value="orig"${phoneSort === 'orig' ? ' selected' : ''}>${esc(L('phSortOrig'))}</option>
      <option value="title"${phoneSort === 'title' ? ' selected' : ''}>${esc(L('phSortTitle'))}</option>
      <option value="artist"${phoneSort === 'artist' ? ' selected' : ''}>${esc(L('phSortArtist'))}</option>
      <option value="album"${phoneSort === 'album' ? ' selected' : ''}>${esc(L('phSortAlbum'))}</option>
    </select>
  </div>
  <div id="phone-songs">`;
  if (songs.length) {
    export const filtered = phoneApply(songs);
    if (filtered.length) {
      export const showAll = !!phoneSearch || filtered.length <= 50;
      export const list = showAll ? filtered : filtered.slice(0, 50);
      for (const x of list) {
        html += `<div class="item">
          <div class="art small">${esc(initials((x.album && x.album !== UNKNOWN ? x.album : x.title) || '?'))}</div>
          <div class="mid"><div class="it-title">${esc(x.title)}</div><div class="it-sub">${esc(x.artist || '')} · ${fmtClock(x.durationMs)}</div></div>
        </div>`;
      }
      if (!showAll) html += `<div class="elink" style="padding:10px" onclick="phoneReload()">${L('phMoreSongs').replace('{n}', filtered.length - 50)}</div>`;
    } else {
      html += `<div class="empty" style="padding:16px 8px">${esc(L('phEmptySearch'))}</div>`;
    }
  } else {
    html += `<div class="empty" style="padding:16px 8px">O celular ainda não enviou a biblioteca. Aguarde o app sincronizar.</div>`;
  }
  html += `</div>`;

  export const pvids = p.videos || [];
  html += `<div class="section" style="display:flex;align-items:center;justify-content:space-between">${esc(L('phVideoSec'))}${pvids.length ? ' · ' + pvids.length : ''}${pvids.length ? `<span class="elink" style="font-size:12px" onclick="autoImportCompanionVideos()">${esc(L('phVideoSave'))}</span>` : ''}</div>
  <div id="phone-videos">`;
  if (pvids.length) {
    pvids.forEach((x, i) => {
      html += `<div class="item" data-pvi="${i}">
        <div class="art small grad-c">▷</div>
        <div class="mid"><div class="it-title">${esc(x.title)}</div><div class="it-sub">${esc(x.artist || '')}${x.durationMs ? ' · ' + fmtClock(x.durationMs) : ''}</div></div>
      </div>`;
    });
  } else {
    html += `<div class="empty" style="padding:14px 8px">${esc(L('phVideoNone'))}</div>`;
  }
  html += `</div>`;

  cv.innerHTML = html;
  export const sk = $('phone-seek');
  if (sk) {
    sk.oninput = () => { phoneSeekNow(sk.value); };
    sk.ontouchstart = (e) => e.stopPropagation();
  }
  export const vl = $('phone-vol');
  if (vl) {
    export let t = 0;
    vl.oninput = () => { clearTimeout(t); t = setTimeout(() => phoneVolume(vl.value), 250); };
  }
  export const qe = $('phone-q');
  if (qe) {
    qe.value = phoneSearch;
    qe.oninput = () => { phoneSearch = qe.value; renderPhone(); };
    qe.onpointerup = (e) => e.stopPropagation();
    if (wasQ) qe.focus();
  }
  export const ae = $('phone-addr');
  if (ae) {
    ae.onpointerup = (e) => e.stopPropagation();
    ae.oninput = () => { phoneAddrDraftValue = ae.value; };
    if (wasAddr) { try { ae.focus(); ae.setSelectionRange(ae.value.length, ae.value.length); } catch (e) {} }
  }
  export const te = $('phone-token');
  if (te) {
    te.onpointerup = (e) => e.stopPropagation();
    te.oninput = () => { phoneTokenDraftValue = te.value; };
    if (wasToken) { try { te.focus(); te.setSelectionRange(te.value.length, te.value.length); } catch (e) {} }
  }
  export const so = $('phone-sort');
  if (so) {
    so.onchange = () => { phoneSort = so.value; renderPhone(); };
    so.onpointerup = (e) => { e.stopPropagation(); };
  }
  cv.querySelectorAll('[data-pvi]').forEach((row) => {
    row.onclick = () => {
      export const x = pvids[+row.dataset.pvi];
      if (x && x.url) playRemoteItem({ url: x.url, title: x.title, artist: x.artist || '', durationMs: x.durationMs || 0, video: true });
    };
  });
}
export let phoneSearch = '';
export let phoneSort = 'orig';
export let phoneAddrDraftValue = '';
export let phoneTokenDraftValue = '';
export function phoneAddrDraft() {
  return phoneAddrDraftValue || getRemote();
}
export function phoneApply(list) {
  export let l = list;
  if (phoneSearch) {
    export const q = phoneSearch.trim().toLowerCase();
    l = l.filter((x) =>
      (x.title || '').toLowerCase().includes(q) ||
      (x.artist || '').toLowerCase().includes(q) ||
      (x.album || '').toLowerCase().includes(q));
  }
  if (phoneSort !== 'orig') {
    export const key = phoneSort;
    l = l.slice().sort((a, b) => String(a[key] || '').localeCompare(String(b[key] || ''), 'pt'));
  }
  return l;
}
export function startPhonePoll() {
  clearInterval(phoneTimer);
  phoneTimer = setInterval(pollRemote, 3000);
  pollRemote();
}

// ---------- Vídeos do computador (servidor) ----------
export function playRemoteItem(item) {
  if (!item || !item.url) return;
  try { djExit(); } catch (e) {}
  audio.pause(); video.pause();
  releaseVideoUrl();
  export const it = {
    id: 'rem-' + Math.random().toString(36).slice(2, 10),
    title: item.title || 'Mídia', artist: item.artist || '',
    album: item.album || UNKNOWN, durationMs: item.durationMs || 0,
    type: item.video ? 'video' : 'song', url: item.url, blob: null
  };
  state.current = it;
  openPlayer();
  renderPlayer();
  export const el = it.type === 'video' ? video : audio;
  showEl(it.type === 'video' ? 'video' : 'audio');
  el.src = item.url;
  el.play().catch(() => {});
}
export async function autoImportCompanionVideos(list) {
  try {
    export const r = await fetch(getRemote() + '/remote', { cache: 'no-store' });
    if (!r.ok) return;
    export const d = await r.json();
    export const vids = list || (d.songs && d.songs.videos) || [];
    if (!vids.length) { toast(L('phNoVidServer')); return; }
    export const existing = new Set((state.videos || []).map((v) => v.url).filter(Boolean));
    export let added = 0;
    for (const x of vids) {
      if (!x.url || existing.has(x.url)) continue;
      try {
        await putVideo({
          id: 'r' + seedHash(x.url).toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          title: x.title || 'Vídeo', artist: x.artist || '',
          album: x.album || UNKNOWN, durationMs: x.durationMs || 0,
          sizeBytes: 0, type: 'video', url: x.url,
          name: (x.title || 'Vídeo') + '.mp4', createdAt: Date.now() + added
        });
        existing.add(x.url);
        added++;
      } catch (e) { console.warn('autoimport video', e); }
    }
    if (added > 0) { await reloadAll(); toast(L('phVideoSaved').replace('{n}', added)); }
    else toast(L('phVideoAlready'));
  } catch (e) { toast(L('phNoConn')); }
}
