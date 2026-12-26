// ---------- Util ----------
function fmtTime(ms) {
  const s = Math.floor((ms || 0) / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function grad(idx) { return ['grad-a', 'grad-b', 'grad-c', 'grad-d', 'grad-e'][idx % 5]; }
function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return (parts[0][0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '').toUpperCase();
}
function esc(s) { return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
let searchQ = '';
function matched(...vals) { return vals.some((v) => String(v || '').toLowerCase().includes(searchQ)); }
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- Leitura de metadados (ID3) ----------
function readHead(file, size) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(new Uint8Array(fr.result));
    fr.onerror = () => rej(fr.error);
    fr.readAsArrayBuffer(file.slice(0, Math.min(size, file.size)));
  });
}
function tv4size(b, at) { return ((b[at] & 0x7f) << 21) | ((b[at + 1] & 0x7f) << 14) | ((b[at + 2] & 0x7f) << 7) | (b[at + 3] & 0x7f); }
function tv3size(b, at) { return ((b[at] & 0xff) << 24) | ((b[at + 1] & 0xff) << 16) | ((b[at + 2] & 0xff) << 8) | (b[at + 3] & 0xff); }
function decodeText(enc, bytes) {
  try {
    if (enc === 3) return new TextDecoder('utf-8').decode(bytes);
    if (enc === 0) return new TextDecoder('latin1').decode(bytes);
    if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
    let s = new TextDecoder('utf-16le').decode(bytes);
    s = s.replace(/^\uFEFF/, '');
    return s;
  } catch (e) { return ''; }
}
function stripNull(s) { return String(s).replace(/\u0000/g, '').trim(); }
function parseId3(file, bytes) {
  const meta = { title: '', artist: '', album: '', year: '', cover: null, index: null };
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x53) return meta;
  const ver = bytes[3];
  let size;
  if (ver === 2) {
    size = tv4size(bytes, 6);
    let pos = 10, end = Math.min(10 + size, bytes.length);
    while (pos + 6 <= end) {
      const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2]);
      const fsize = tv3size(bytes, pos + 3);
      const data = bytes.slice(pos + 6, pos + 6 + fsize);
      applyFrame(meta, id, data, 2);
      pos += 6 + fsize;
    }
  } else {
    size = tv4size(bytes, 6);
    const flags = bytes[5];
    let pos = 10;
    if (flags & 0x40) pos += tv4size(bytes, 10); // ext header
    let end = Math.min(10 + size, bytes.length);
    while (pos + 10 <= end) {
      const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      if (!id.replace(/\0/g, '')) break;
      const fsize = ver === 4 ? tv4size(bytes, pos + 4) : tv3size(bytes, pos + 4);
      const data = bytes.slice(pos + 10, pos + 10 + fsize);
      applyFrame(meta, id, data, ver);
      pos += 10 + fsize;
    }
  }
  return meta;
}
function applyFrame(meta, id, data, ver) {
  const textLens = ['TIT2', 'TPE1', 'TALB', 'TYER', 'TCON'];
  const q = { TT2: 'TIT2', TP1: 'TPE1', TAL: 'TALB', TYE: 'TYER', TCO: 'TCON' };
  const real = q[id] || id;
  if (textLens.includes(real)) {
    if (data.length < 2) return;
    const enc = data[0];
    let text = decodeText(enc, data.slice(1));
    if (enc === 1) {
      text = text.replace(/\u0000+$/, '');
      if (!text && data.length > 3) text = decodeText(enc, data.slice(4)).replace(/\u0000+$/, '');
    }
    text = stripNull(text);
    if (real === 'TIT2') meta.title = text;
    else if (real === 'TPE1') meta.artist = text;
    else if (real === 'TALB') meta.album = text;
    else if (real === 'TYER') meta.year = text;
  } else if (id === 'APIC') {
    if (data.length < 6) return;
    const enc = data[0];
    function nullEnd(start) {
      if (enc === 1 || enc === 2) {
        for (let i = start; i + 1 < data.length; i++) if (data[i] === 0 && data[i + 1] === 0) return i;
        return data.length;
      }
      for (let i = start; i < data.length; i++) if (data[i] === 0) return i;
      return data.length;
    }
    const mimeEnd = nullEnd(1);
    const mime = String.fromCharCode.apply(null, Array.from(data.slice(1, mimeEnd)));
    let p = mimeEnd + 1;
    const typeByte = data[p]; p++;
    p = nullEnd(p) + (enc === 1 || enc === 2 ? 2 : 1);
    const img = data.slice(p);
    if (img.length > 100) {
      meta.cover = { mime: mime || 'image/jpeg', blob: new Blob([img], { type: mime || 'image/jpeg' }) };
    }
    if (typeByte === 0x03 || typeByte === 0x04) meta.index = 1; // front cover
  }
}
function fallbackName(name) {
  let cn = stripNull(name).replace(/\.[^.]+$/, '').trim();
  const sep = cn.lastIndexOf(' - ');
  if (sep > 0) return { title: cn.slice(sep + 3).trim() || cn, artist: cn.slice(0, sep).trim() };
  return { title: cn, artist: '' };
}
function metadataOf(file) {
  return readHead(file, 512 * 1024).then((bytes) => {
    const m = parseId3(file, bytes);
    if (m.title) return m;
    const f = fallbackName(file.name);
    return { title: f.title, artist: f.artist, album: '', year: '', cover: null };
  });
}
function durationOf(file, isVideo) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = isVideo ? document.createElement('video') : document.createElement('audio');
    el.preload = 'metadata';
    el.src = url;
    const done = () => { resolve(el.duration ? el.duration * 1000 : 0); URL.revokeObjectURL(url); };
    el.onloadedmetadata = done;
    el.onerror = () => { resolve(0); URL.revokeObjectURL(url); };
    setTimeout(() => { el.onloadedmetadata = null; el.onerror = null; URL.revokeObjectURL(url); resolve(0); }, 15000);
  });
}

// ---------- Importação ----------
function fileReaderB64(blob) {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result || '').split(',')[1] || '');
    r.onerror = () => res('');
    r.readAsDataURL(blob);
  });
}
async function cacheHandoffPath(file, id) {
  try {
    if (!(window.TamiNative && window.TamiNative.cacheStart && window.TamiNative.cacheAppend)) return '';
    if (!file || !file.size) return '';
    const base = (file.name || 'music').replace(/[^A-Za-z0-9._ -]/g, '_');
    const path = window.TamiNative.cacheStart(base + '-' + String(id).replace(/[^A-Za-z0-9_-]/g, ''));
    if (!path) return '';
    const CH = 512 * 1024;
    for (let off = 0; off < file.size; off += CH) {
      const slice = file.slice(off, off + CH);
      const b64 = await fileReaderB64(slice);
      if (!b64 || !window.TamiNative.cacheAppend(path, b64)) return '';
    }
    return path;
  } catch (e) { return ''; }
}
function deleteHandoffCache(s) {
  try { if (s && s.handoffPath && window.TamiNative && window.TamiNative.cacheDelete) window.TamiNative.cacheDelete(s.handoffPath); } catch (e) {}
}
const handoffBusy = new Set();
async function ensureHandoffPath(s) {
  try {
    if (!s || s.handoffPath || s.type === 'video') return;
    if (!(window.TamiNative && window.TamiNative.cacheStart && window.TamiNative.cacheAppend)) return;
    if (!s.blob || !s.blob.size || handoffBusy.has(s.id)) return;
    handoffBusy.add(s.id);
    try {
      const base = (s.name || s.title || 'music').replace(/[^A-Za-z0-9._ -]/g, '_');
      const path = window.TamiNative.cacheStart(base + '-' + String(s.id).replace(/[^A-Za-z0-9_-]/g, ''));
      if (!path) return;
      const CH = 512 * 1024;
      for (let off = 0; off < s.blob.size; off += CH) {
        const b64 = await fileReaderB64(s.blob.slice(off, off + CH));
        if (!b64 || !window.TamiNative.cacheAppend(path, b64)) return;
      }
      s.handoffPath = path;
      try { await putSong(s); } catch (e) {}
    } finally {
      handoffBusy.delete(s.id);
    }
  } catch (e) {}
}
async function importFiles(fileList, kind) {
  const existing = new Set();
  const seeds = kind === 'song' ? state.songs : state.videos;
  for (const it of seeds) {
    const b = it.blob || {};
    existing.add((b.lastModified || it.createdAt || 0) + '|' + (b.size || it.sizeBytes || 0) + '|' + it.name);
  }
  let added = 0, skipped = 0;
  toast(`Importando ${fileList.length} arquivos…`);
  if (!(await ensureDB())) { toast('Armazenamento indisponível: não é possível importar músicas.'); return; }
  for (const file of fileList) {
    const key = (file.lastModified || 0) + '|' + file.size + '|' + file.name;
    if (existing.has(key)) { skipped++; continue; }
    existing.add(key);
    try {
      if (kind === 'song') {
        const meta = await metadataOf(file);
        const dur = await durationOf(file, false);
        const id = 's' + (file.lastModified) + '-' + Math.random().toString(36).slice(2, 8);
        const handoffPath = await cacheHandoffPath(file, id);
        await putSong({
          id: id,
          title: meta.title || file.name, artist: meta.artist || 'Artista desconhecido',
          album: meta.album || UNKNOWN, year: meta.year || (new Date().getFullYear()),
          durationMs: dur, cover: meta.cover ? meta.cover.blob : null,
          coverMime: meta.cover ? meta.cover.mime : null,
          type: 'song', createdAt: Date.now(), blob: file, name: file.name, handoffPath
        });
      } else {
        const dur = await durationOf(file, true);
        await putVideo({
          id: 'v' + Math.random().toString(36).slice(2, 10),
          title: file.name.replace(/\.[^.]+$/, '').trim(), durationMs: dur,
          sizeBytes: file.size, type: 'video', blob: file, name: file.name, createdAt: Date.now()
        });
      }
      added++;
    } catch (e) { console.warn('falha ao importar', file.name, e); }
  }
  await reloadAll();
  toast(`Importadas ${added} ${kind === 'song' ? 'músicas' : 'vídeos'}${skipped ? ` (${skipped} duplicada${skipped === 1 ? '' : 's'} ignorada${skipped === 1 ? '' : 's'})` : ''}.`);
  if (added && kind === 'song') buildAlbums();
}
function putSong(s) { return new Promise((res, rej) => { const r = tx('songs', 'readwrite').put(s); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); }
function putVideo(v) { return new Promise((res, rej) => { const r = tx('videos', 'readwrite').put(v); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); }
function delObj(store, id) { return new Promise((res, rej) => { const r = tx(store, 'readwrite').delete(id); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); }

// ---------- Álbuns / Artistas ----------
let albums = [], artists = [];
const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];
let speedIdx = 0;
function buildAlbums() {
  const map = new Map();
  const amap = new Map();
  for (const s of state.songs) {
    if (!map.has(s.album)) map.set(s.album, []);
    map.get(s.album).push(s);
    if (!amap.has(s.artist)) amap.set(s.artist, []);
    amap.get(s.artist).push(s);
  }
  albums = [...map.entries()].map(([name, songs]) => ({ name, artist: songs[0] && songs[0].artist || '', numSongs: songs.length, songs }));
  artists = [...amap.entries()].map(([name, songs]) => ({ name, numSongs: songs.length }));
}
function urlOfSong(s) { return URL.createObjectURL(s.blob); }
