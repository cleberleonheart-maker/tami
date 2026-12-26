// ---------- Util ----------
export function fmtTime(ms) {
  export const s = Math.floor((ms || 0) / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export function grad(idx) { return ['grad-a', 'grad-b', 'grad-c', 'grad-d', 'grad-e'][idx % 5]; }
export function initials(name) {
  export const parts = String(name || '?').trim().split(/\s+/);
  return (parts[0][0] || '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '').toUpperCase();
}
export function esc(s) { return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export let searchQ = '';
export function matched(...vals) { return vals.some((v) => String(v || '').toLowerCase().includes(searchQ)); }
export function toast(msg) {
  export const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- Leitura de metadados (ID3) ----------
export function readHead(file, size) {
  return new Promise((res, rej) => {
    export const fr = new FileReader();
    fr.onload = () => res(new Uint8Array(fr.result));
    fr.onerror = () => rej(fr.error);
    fr.readAsArrayBuffer(file.slice(0, Math.min(size, file.size)));
  });
}
export function tv4size(b, at) { return ((b[at] & 0x7f) << 21) | ((b[at + 1] & 0x7f) << 14) | ((b[at + 2] & 0x7f) << 7) | (b[at + 3] & 0x7f); }
export function tv3size(b, at) { return ((b[at] & 0xff) << 24) | ((b[at + 1] & 0xff) << 16) | ((b[at + 2] & 0xff) << 8) | (b[at + 3] & 0xff); }
export function decodeText(enc, bytes) {
  try {
    if (enc === 3) return new TextDecoder('utf-8').decode(bytes);
    if (enc === 0) return new TextDecoder('latin1').decode(bytes);
    if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
    export let s = new TextDecoder('utf-16le').decode(bytes);
    s = s.replace(/^\uFEFF/, '');
    return s;
  } catch (e) { return ''; }
}
export function stripNull(s) { return String(s).replace(/\u0000/g, '').trim(); }
export function parseId3(file, bytes) {
  export const meta = { title: '', artist: '', album: '', year: '', cover: null, index: null };
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x53) return meta;
  export const ver = bytes[3];
  export let size;
  if (ver === 2) {
    size = tv4size(bytes, 6);
    export let pos = 10, end = Math.min(10 + size, bytes.length);
    while (pos + 6 <= end) {
      export const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2]);
      export const fsize = tv3size(bytes, pos + 3);
      export const data = bytes.slice(pos + 6, pos + 6 + fsize);
      applyFrame(meta, id, data, 2);
      pos += 6 + fsize;
    }
  } else {
    size = tv4size(bytes, 6);
    export const flags = bytes[5];
    export let pos = 10;
    if (flags & 0x40) pos += tv4size(bytes, 10); // ext header
    export let end = Math.min(10 + size, bytes.length);
    while (pos + 10 <= end) {
      export const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      if (!id.replace(/\0/g, '')) break;
      export const fsize = ver === 4 ? tv4size(bytes, pos + 4) : tv3size(bytes, pos + 4);
      export const data = bytes.slice(pos + 10, pos + 10 + fsize);
      applyFrame(meta, id, data, ver);
      pos += 10 + fsize;
    }
  }
  return meta;
}
export function applyFrame(meta, id, data, ver) {
  export const textLens = ['TIT2', 'TPE1', 'TALB', 'TYER', 'TCON'];
  export const q = { TT2: 'TIT2', TP1: 'TPE1', TAL: 'TALB', TYE: 'TYER', TCO: 'TCON' };
  export const real = q[id] || id;
  if (textLens.includes(real)) {
    if (data.length < 2) return;
    export const enc = data[0];
    export let text = decodeText(enc, data.slice(1));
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
    export const enc = data[0];
    export function nullEnd(start) {
      if (enc === 1 || enc === 2) {
        for (let i = start; i + 1 < data.length; i++) if (data[i] === 0 && data[i + 1] === 0) return i;
        return data.length;
      }
      for (let i = start; i < data.length; i++) if (data[i] === 0) return i;
      return data.length;
    }
    export const mimeEnd = nullEnd(1);
    export const mime = String.fromCharCode.apply(null, Array.from(data.slice(1, mimeEnd)));
    export let p = mimeEnd + 1;
    export const typeByte = data[p]; p++;
    p = nullEnd(p) + (enc === 1 || enc === 2 ? 2 : 1);
    export const img = data.slice(p);
    if (img.length > 100) {
      meta.cover = { mime: mime || 'image/jpeg', blob: new Blob([img], { type: mime || 'image/jpeg' }) };
    }
    if (typeByte === 0x03 || typeByte === 0x04) meta.index = 1; // front cover
  }
}
export function fallbackName(name) {
  export let cn = stripNull(name).replace(/\.[^.]+$/, '').trim();
  export const sep = cn.lastIndexOf(' - ');
  if (sep > 0) return { title: cn.slice(sep + 3).trim() || cn, artist: cn.slice(0, sep).trim() };
  return { title: cn, artist: '' };
}
export function metadataOf(file) {
  return readHead(file, 512 * 1024).then((bytes) => {
    export const m = parseId3(file, bytes);
    if (m.title) return m;
    export const f = fallbackName(file.name);
    return { title: f.title, artist: f.artist, album: '', year: '', cover: null };
  });
}
export function durationOf(file, isVideo) {
  return new Promise((resolve) => {
    export const url = URL.createObjectURL(file);
    export const el = isVideo ? document.createElement('video') : document.createElement('audio');
    el.preload = 'metadata';
    el.src = url;
    export const done = () => { resolve(el.duration ? el.duration * 1000 : 0); URL.revokeObjectURL(url); };
    el.onloadedmetadata = done;
    el.onerror = () => { resolve(0); URL.revokeObjectURL(url); };
    setTimeout(() => { el.onloadedmetadata = null; el.onerror = null; URL.revokeObjectURL(url); resolve(0); }, 15000);
  });
}

// ---------- Importação ----------
export function fileReaderB64(blob) {
  return new Promise((res) => {
    export const r = new FileReader();
    r.onload = () => res(String(r.result || '').split(',')[1] || '');
    r.onerror = () => res('');
    r.readAsDataURL(blob);
  });
}
export async function cacheHandoffPath(file, id) {
  try {
    if (!(window.TamiNative && window.TamiNative.cacheStart && window.TamiNative.cacheAppend)) return '';
    if (!file || !file.size) return '';
    export const base = (file.name || 'music').replace(/[^A-Za-z0-9._ -]/g, '_');
    export const path = window.TamiNative.cacheStart(base + '-' + String(id).replace(/[^A-Za-z0-9_-]/g, ''));
    if (!path) return '';
    export const CH = 512 * 1024;
    for (let off = 0; off < file.size; off += CH) {
      export const slice = file.slice(off, off + CH);
      export const b64 = await fileReaderB64(slice);
      if (!b64 || !window.TamiNative.cacheAppend(path, b64)) return '';
    }
    return path;
  } catch (e) { return ''; }
}
export function deleteHandoffCache(s) {
  try { if (s && s.handoffPath && window.TamiNative && window.TamiNative.cacheDelete) window.TamiNative.cacheDelete(s.handoffPath); } catch (e) {}
}
export const handoffBusy = new Set();
export async function ensureHandoffPath(s) {
  try {
    if (!s || s.handoffPath || s.type === 'video') return;
    if (!(window.TamiNative && window.TamiNative.cacheStart && window.TamiNative.cacheAppend)) return;
    if (!s.blob || !s.blob.size || handoffBusy.has(s.id)) return;
    handoffBusy.add(s.id);
    try {
      export const base = (s.name || s.title || 'music').replace(/[^A-Za-z0-9._ -]/g, '_');
      export const path = window.TamiNative.cacheStart(base + '-' + String(s.id).replace(/[^A-Za-z0-9_-]/g, ''));
      if (!path) return;
      export const CH = 512 * 1024;
      for (let off = 0; off < s.blob.size; off += CH) {
        export const b64 = await fileReaderB64(s.blob.slice(off, off + CH));
        if (!b64 || !window.TamiNative.cacheAppend(path, b64)) return;
      }
      s.handoffPath = path;
      try { await putSong(s); } catch (e) {}
    } finally {
      handoffBusy.delete(s.id);
    }
  } catch (e) {}
}
export async function importFiles(fileList, kind) {
  export const existing = new Set();
  export const seeds = kind === 'song' ? state.songs : state.videos;
  for (const it of seeds) {
    export const b = it.blob || {};
    existing.add((b.lastModified || it.createdAt || 0) + '|' + (b.size || it.sizeBytes || 0) + '|' + it.name);
  }
  export let added = 0, skipped = 0;
  toast(`Importando ${fileList.length} arquivos…`);
  if (!(await ensureDB())) { toast('Armazenamento indisponível: não é possível importar músicas.'); return; }
  for (const file of fileList) {
    export const key = (file.lastModified || 0) + '|' + file.size + '|' + file.name;
    if (existing.has(key)) { skipped++; continue; }
    existing.add(key);
    try {
      if (kind === 'song') {
        export const meta = await metadataOf(file);
        export const dur = await durationOf(file, false);
        export const id = 's' + (file.lastModified) + '-' + Math.random().toString(36).slice(2, 8);
        export const handoffPath = await cacheHandoffPath(file, id);
        await putSong({
          id: id,
          title: meta.title || file.name, artist: meta.artist || 'Artista desconhecido',
          album: meta.album || UNKNOWN, year: meta.year || (new Date().getFullYear()),
          durationMs: dur, cover: meta.cover ? meta.cover.blob : null,
          coverMime: meta.cover ? meta.cover.mime : null,
          type: 'song', createdAt: Date.now(), blob: file, name: file.name, handoffPath
        });
      } else {
        export const dur = await durationOf(file, true);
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
export function putSong(s) { return new Promise((res, rej) => { const r = tx('songs', 'readwrite').put(s); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); }
export function putVideo(v) { return new Promise((res, rej) => { const r = tx('videos', 'readwrite').put(v); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); }
export function delObj(store, id) { return new Promise((res, rej) => { const r = tx(store, 'readwrite').delete(id); r.onsuccess = () => res(); r.onerror = () => rej(r.error); }); }

// ---------- Álbuns / Artistas ----------
export let albums = [], artists = [];
export const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.75];
export let speedIdx = 0;
export function buildAlbums() {
  export const map = new Map();
  export const amap = new Map();
  for (const s of state.songs) {
    if (!map.has(s.album)) map.set(s.album, []);
    map.get(s.album).push(s);
    if (!amap.has(s.artist)) amap.set(s.artist, []);
    amap.get(s.artist).push(s);
  }
  albums = [...map.entries()].map(([name, songs]) => ({ name, artist: songs[0] && songs[0].artist || '', numSongs: songs.length, songs }));
  artists = [...amap.entries()].map(([name, songs]) => ({ name, numSongs: songs.length }));
}
export function urlOfSong(s) { return URL.createObjectURL(s.blob); }
