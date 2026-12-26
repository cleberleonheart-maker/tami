// ---------- IndexedDB ----------
export function openDB() {
  return new Promise((resolve, reject) => {
    try {
      export const req = indexedDB.open('tami-app', 1);
      req.onupgradeneeded = (e) => {
        export const db = e.target.result;
        if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => {
        export const db = req.result;
        // Sem isso, uma segunda aba que atualiza o schema bloqueia esta
        // conexao para sempre e state.db passa a apontar para uma conexao morta.
        db.onversionchange = () => { try { db.close(); } catch (e) {} if (state.db === db) state.db = null; };
        db.onclose = () => { if (state.db === db) state.db = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('blocked'));
    } catch (e) { reject(e); }
  });
}
export async function ensureDB() {
  if (state.db) return state.db;
  for (let i = 0; i < 3; i++) {
    try {
      export const db = await Promise.race([
        openDB(),
        new Promise((r) => setTimeout(() => r(null), 8000))
      ]);
      if (db) { state.db = db; return db; }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 1500));
  }
  return state.db;
}
export function tx(store, mode) { return state.db.transaction(store, mode).objectStore(store); }
// O timeout antigo resolvia com [] (ou "sucesso" mudo) e a biblioteca
// sumia da tela sem erro nenhum. Agora a espera e longa e o erro propaga:
// quem chama decide o que fazer, em vez de fingir que a leitura deu vazio.
export function getAll(store) {
  if (!state.db) return Promise.resolve([]);
  return new Promise((res, rej) => {
    export let done = false;
    export const t = setTimeout(() => {
      if (done) return;
      done = true;
      rej(new Error('getAll timeout: ' + store));
    }, 30000);
    try {
      export const r = tx(store).getAll();
      r.onsuccess = () => { if (done) return; done = true; clearTimeout(t); res(r.result || []); };
      r.onerror = () => { if (done) return; done = true; clearTimeout(t); rej(r.error); };
    } catch (e) { if (done) return; done = true; clearTimeout(t); rej(e); }
  });
}
export function putKV(k, v) {
  if (!state.db) return Promise.resolve(false);
  return new Promise((res) => {
    export let done = false;
    export const finish = (ok, err) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      if (!ok) console.warn('putKV falhou: ' + k, err);
      res(ok);
    };
    export const t = setTimeout(() => finish(false, new Error('timeout')), 15000);
    try {
      export const r = tx('kv', 'readwrite').put(v, k);
      r.onsuccess = () => finish(true);
      r.onerror = () => finish(false, r.error);
    } catch (e) { finish(false, e); }
  });
}
export function getKV(k) {
  if (!state.db) return Promise.resolve(undefined);
  return new Promise((res) => {
    export let done = false;
    export const t = setTimeout(() => {
      if (done) return;
      done = true;
      res(undefined);
    }, 15000);
    try {
      export const r = tx('kv').get(k);
      r.onsuccess = () => { if (done) return; done = true; clearTimeout(t); res(r.result); };
      r.onerror = () => { if (done) return; done = true; clearTimeout(t); res(undefined); };
    } catch (e) { if (done) return; done = true; clearTimeout(t); res(undefined); }
  });
}
export function persistLastSong() {
  if (!state.db || !state.current) return Promise.resolve();
  export let playing = false;
  if (state.codec) {
    try {
      export const o = JSON.parse(String(window.TamiNative && window.TamiNative.codecInfo ? window.TamiNative.codecInfo() : '{}') || '{}');
      playing = !!o.playing;
    } catch (e) {}
  } else {
    export const el = state.current.type === 'video' ? video : audio;
    playing = !el.paused && !el.ended && !!el.src;
  }
  return putKV('lastSong', { id: state.current.id, playing });
}
export function clearStore(store) {
  if (!state.db) return Promise.resolve();
  return new Promise((res, rej) => {
    export const t = setTimeout(() => res(), 3000);
    try {
      export const r = tx(store, 'readwrite').clear();
      r.onsuccess = () => { clearTimeout(t); res(); };
      r.onerror = () => { clearTimeout(t); rej(r.error); };
    } catch (e) { clearTimeout(t); rej(e); }
  });
}
