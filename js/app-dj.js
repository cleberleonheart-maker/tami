// ---------- DJ TAMI ----------
export const PERSONAS = {
  tami: {
    key: 'tami', name: 'TAMI', sibling: 'Victor', male: false,
    hair: { cls: 'v-bow', emoji: '🎀' },
    moods: TAMI_MOODS_ALL
  },
  victor: {
    key: 'victor', name: 'Victor', sibling: 'TAMI', male: true,
    hair: { cls: 'v-cap', emoji: '🧢' },
    moods: VICTOR_MOODS_ALL
  }
};
export function persona() { return PERSONAS[state.persona] || PERSONAS.tami; }
export function setPersona(key, speakName) {
  if (!PERSONAS[key]) return;
  state.persona = key;
  try { localStorage.setItem('tami-persona', key); } catch (e) {}
  updateTitle();
  renderUILabels();
  renderVirgin();
  if (window.TamiNative && TamiNative.setPersona) { try { TamiNative.setPersona(key); } catch (e) {} }
  if (speakName && state.djVoice) djSpeak(L('swapTo' + (key === 'victor' ? 'Victor' : 'Tami')), true);
}
export function switchPersona() { setPersona(state.persona === 'tami' ? 'victor' : 'tami', true); }
export function djPersonaText(text) {
  export const p = persona();
  if (!p || !text || p.key === 'tami') return text;
  return String(text)
    .replace(/A TAMI/g, 'O ' + p.name)
    .replace(/a TAMI/g, 'o ' + p.name)
    .replace(/da TAMI/g, 'do ' + p.name)
    .replace(/na TAMI/g, 'no ' + p.name)
    .replace(/sua DJ/g, 'seu DJ')
    .replace(/uma locutora/g, 'um locutor')
    .replace(/una locutora/g, 'un locutor')
    .replace(/TAMI/g, p.name);
}
export let djEntered = false, djLearnTimer = 0, djLastId = null, djAnnounced = new Set();
export function djLearnGet(id) { return state.learn[id] || { plays: 0, skips: 0, liked: false }; }
export function djLearnSet(id, patch) {
  state.learn[id] = Object.assign(djLearnGet(id), patch);
  clearTimeout(djLearnTimer);
  djLearnTimer = setTimeout(() => { if (state.db) putKV('learn', state.learn); }, 400);
}
export function djMarkSkip() { if (!state.djMode || !state.current) return; djLearnSet(state.current.id, { skips: djLearnGet(state.current.id).skips + 1 }); }
export function djMarkDislike() { if (!state.current) return; djLearnSet(state.current.id, { skips: djLearnGet(state.current.id).skips + 5, liked: false }); }
export function pjNext() { if (state.djMode) djMarkSkip(); next(true); }
export function djExit() {
  state.djMode = false;
  state.radio = false;
  stopRadioClock();
  if (state.djPrevRepeat !== undefined) { state.repeat = state.djPrevRepeat; state.djPrevRepeat = undefined; }
  $('p-dj').style.color = 'var(--text)';
  renderVirgin();
}

// ---------- Rádio: hora, clima e saudação ----------
export let climaCache = null, climaAt = 0;
export let radioClockTimer = 0, lastRadioHour = -1;
export function periodOfDay() {
  export const h = new Date().getHours();
  return h < 12 ? 'day' : h < 18 ? 'after' : 'night';
}
export function clockSpeech() {
  export const d = new Date();
  export const h = d.getHours(), m = d.getMinutes();
  if (state.lang === 'en') return m ? `${h}:${String(m).padStart(2, '0')}` : `${h} o'clock`;
  if (state.lang === 'es') return m ? `${h} y ${m}` : `${h} en punto`;
  return m ? `${h} horas e ${m} minutos` : `${h} horas em ponto`;
}
export function perLang(lang) { return state.lang === 'en' ? 'en' : state.lang === 'es' ? (lang === 'es' ? 'es' : 'pt-br') : 'pt-br'; }
export async function fetchClima() {
  try {
    export const ctl = new AbortController();
    export const t = setTimeout(() => ctl.abort(), 2500);
    export const r = await fetch('https://wttr.in/?format=j1&lang=' + perLang('pt-br'), { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    export const j = await r.json();
    export const cc = j && j.current_condition && j.current_condition[0];
    if (!cc) return null;
    export const cand = state.lang === 'es' ? cc.lang_es : state.lang === 'en' ? cc.lang_en : cc.lang_pt;
    export const desc = (cand && cand[0] && cand[0].value) || (cc.weatherDesc && cc.weatherDesc[0] && cc.weatherDesc[0].value) || '';
    export const temp = String(cc.temp_C || '');
    climaCache = { desc, temp };
    climaAt = Date.now();
    return climaCache;
  } catch (e) { return null; }
}
export function climaText() {
  if (!climaCache) return '';
  export const clean = String(climaCache.desc || '').trim();
  export const t = String(climaCache.temp || '').trim();
  if (state.lang === 'en') return [clean, t && `${t} degrees`].filter(Boolean).join(', ');
  if (state.lang === 'es') return [clean, t && `${t} grados`].filter(Boolean).join(', ');
  return [clean, t && `${t} graus`].filter(Boolean).join(', ');
}
export async function radioWelcome(prefix) {
  try {
    if (!climaCache || Date.now() - climaAt > 30 * 60 * 1000) {
      await Promise.race([fetchClima(), new Promise((r) => setTimeout(r, 2600))]);
    }
  } catch (e) {}
  if (!state.radio || !state.djMode || !state.djVoice) return;
  export const p = periodOfDay();
  export const greet = L(p === 'day' ? 'dayGreet' : p === 'after' ? 'afterGreet' : 'nightGreet');
  export const starter = L(p === 'day' ? 'dayStart' : p === 'after' ? 'afterStart' : 'nightStart');
  export const s = state.current;
  export const track = s ? ((s.artist ? s.artist + ', ' : '') + (s.title || '')) : '';
  export const clima = climaText() ? ` ${L('weatherIntro', { w: climaText() })}` : '';
  export const body = `${greet} ${L('clockIntro', { t: clockSpeech() })}${clima} ${starter} ${track}`.trim();
  djSpeak([prefix, body].filter(Boolean).join(' '));
}
export function startRadioClock() {
  clearInterval(radioClockTimer);
  lastRadioHour = new Date().getHours();
  radioClockTimer = setInterval(() => {
    if (!state.radio || !state.djMode || !state.djVoice) return;
    export const now = new Date();
    if (now.getMinutes() === 0 && now.getHours() !== lastRadioHour) {
      lastRadioHour = now.getHours();
      radioWelcome();
    }
  }, 30000);
}
export function stopRadioClock() {
  clearInterval(radioClockTimer);
  radioClockTimer = 0;
  lastRadioHour = -1;
}
export function pickDjVoice(u) {
  export const vs = speechSynthesis.getVoices();
  if (!vs.length) return;
  export const myLang = (LANG_LOCALES[state.lang] || 'pt-BR').toLowerCase().slice(0, 2);
  export const langPref = [myLang, 'pt', 'pt-BR', 'en', 'es'];
  export const genderRx = persona().male
    ? /male|masculin|hombre|Man$|\bBoy\b|\bMale\b|Daniel|David|George|Joao|Juan|Mark|Fred|Alex|Ricardo|Tiago|Diego|Carlos|Miguel|Lucas|Google UK English Male|Guy\b/i
    : /female|feminina|femenine|woman|mulher|Paula|Helena|Samantha|Google UK English Female|Karen|Zira/i;
  export const pick =
    langPref.map(l => vs.filter(v => (v.lang || '').toLowerCase().startsWith(l.toLowerCase()))
      .find(v => genderRx.test(v.name)))
      .find(Boolean) ||
    langPref.map(l => vs.find(v => (v.lang || '').toLowerCase().startsWith(l.toLowerCase())))
      .find(Boolean) ||
    vs[0];
  if (pick) { u.voice = pick; u.lang = pick.lang; }
}
export async function djSpeak(text, noPersona) {
  if (!state.djVoice || !text) return;
  if (!noPersona) text = djPersonaText(text);
  micHold(text);
  try {
    if (window.TamiNative && window.TamiNative.speak) { window.TamiNative.speak(text); return; }
  } catch (e) {}
  if (!('speechSynthesis' in window)) return;
  try {
    await djWaitVoices();
    speechSynthesis.cancel();
    export const u = new SpeechSynthesisUtterance(text);
    u.pitch = 1.2; u.rate = 0.95;
    pickDjVoice(u);
    u.onend = () => micBack();
    speechSynthesis.speak(u);
  } catch (e) {}
}
export function djWaitVoices() {
  if (!('speechSynthesis' in window) || (speechSynthesis.getVoices && speechSynthesis.getVoices().length)) return Promise.resolve();
  return new Promise((r) => {
    export let done = false;
    export const fin = () => { if (!done) { done = true; r(); } };
    speechSynthesis.addEventListener('voiceschanged', fin, { once: true });
    setTimeout(fin, 1000);
  });
}
export function djVoiceToggle() {
  state.djVoice = !state.djVoice;
  $('p-djvoice').style.color = state.djVoice ? 'var(--primary)' : 'var(--text)';
  if (state.djVoice) djSpeak(L('hiIntro'));
  renderVirgin();
}
export const CMDS = {
  pt: [
    ['TAMI ou Victor', 'Chama a DJ e troca para o nome falado'],
    ['troca o DJ', 'Alterna entre TAMI e Victor'],
    ['ambos / TAMI e Victor', 'As duas se apresentam juntas'],
    ['cadê o Victor? / cadê a TAMI?', 'Responde citando o irmão'],
    ['próxima / pular', 'Próxima música'],
    ['anterior / volta', 'Volta para a anterior'],
    ['pausa / para', 'Pausa a música'],
    ['toca / continua', 'Retoma a música'],
    ['bombar / festa', 'Playlist animada para a festa'],
    ['relaxar / calma', 'Playlist tranquila'],
    ['modo locutor / rádio', 'Alterna o locutor de rádio'],
    ['uma piada', 'Conta uma piada'],
    ['uma curiosidade / sabia?', 'Conta um fato curioso'],
    ['dormir em 30 minutos', 'Timer de sono'],
    ['qual está tocando?', 'Anuncia o que está tocando'],
    ['recomenda uma', 'Sugere músicas para você'],
    ['curti / favorita', 'Favorita a música'],
    ['não gostei', 'Pula e aprende sua preferência'],
    ['fala boa vibe', 'Repete o que você disser'],
    ['obrigada / valeu', 'Responde ao agradecimento'],
    ['oi / olá', 'Cumprimenta'],
  ],
  en: [
    ['TAMI or Victor', 'Wakes up and switches to the spoken name'],
    ['switch the DJ', 'Toggles between TAMI and Victor'],
    ['both / TAMI and Victor', 'Both introduce themselves'],
    ['where is Victor? / where is TAMI?', 'Answers pointing to the sibling'],
    ['next / skip', 'Next song'],
    ['previous / back', 'Goes back'],
    ['pause', 'Pauses the music'],
    ['play / resume', 'Resumes the music'],
    ['party up', 'Upbeat party playlist'],
    ['relax', 'Chill playlist'],
    ['announcer mode / radio', 'Toggles the radio announcer'],
    ['tell a joke', 'Tells a joke'],
    ['a fun fact', 'Tells a fun fact'],
    ['sleep in 30 minutes', 'Sleep timer'],
    ['what song is this?', 'Announces the current song'],
    ['recommend one', 'Suggests songs for you'],
    ['like it', 'Favorites the song'],
    ['I do not like it', 'Skips and learns your taste'],
    ['say good vibes', 'Repeats what you say'],
    ['thanks', 'Replies to your thanks'],
    ['hello', 'Says hi'],
  ],
  es: [
    ['TAMI o Victor', 'Despierta y cambia al nombre dicho'],
    ['cambia el DJ', 'Alterna entre TAMI y Victor'],
    ['ambos / TAMI y Victor', 'Ambos se presentan juntos'],
    ['¿dónde está Victor? / ¿dónde está TAMI?', 'Responde señalando al hermano'],
    ['siguiente / saltar', 'Siguiente canción'],
    ['anterior / atrás', 'Vuelve a la anterior'],
    ['pausa', 'Pausa la música'],
    ['toca / continúa', 'Reanuda la música'],
    ['fiesta', 'Lista animada de fiesta'],
    ['relaja', 'Lista tranquila'],
    ['modo locutor / radio', 'Alterna el locutor de radio'],
    ['un chiste', 'Cuenta un chiste'],
    ['una curiosidad', 'Cuenta un dato curioso'],
    ['dormir en 30 minutos', 'Temporizador de sueño'],
    ['¿qué está sonando?', 'Anuncia la canción actual'],
    ['recomienda una', 'Sugiere canciones'],
    ['me gusta', 'Favorece la canción'],
    ['no me gusta', 'Salta y aprende tu gusto'],
    ['dí buena vibra', 'Repite lo que digas'],
    ['gracias', 'Responde al agradecimiento'],
    ['hola', 'Saluda'],
  ],
};
export function tamiComandos() {
  export const list = $('modal');
  export const rows = (CMDS[state.lang] || CMDS.pt).map(([say, doWhat]) =>
    `<div class="mrow">
      <div style="flex:1;min-width:0">
        <div class="it-title" style="color:var(--primary)">${esc(say)}</div>
        <div class="it-sub">${esc(doWhat)}</div>
      </div>
    </div>`).join('');
  list.innerHTML = `<h3>📜 ${L('vCmd')}</h3>
    <div class="section" style="font-size:13px;opacity:.85">${esc(L('vCmdTip'))}</div>
    <div class="list" style="max-height:52vh;overflow-y:auto;padding:0">${rows}</div>
    <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${L('btnClose')}</button></div>`;
  $('modal-wrap').classList.add('show');
}
export function tamiLang() {
  export const list = $('modal');
  export const order = ['pt', 'en', 'es'];
  list.innerHTML = `<h3>🌐 ${djPersonaText(L('langTitle'))}</h3>
    <div class="list" style="padding:0">` +
    order.map((code, i) => `<div class="mrow" onclick="setLang('${code}')">
      <span class="art ${state.lang === code ? 'grad-a' : 'grad-' + 'abcde'[i]}">${LANG_FLAGS[code]}</span>
      <div class="mid"><div class="it-title">${LANG_LABELS[code]}</div><div class="it-sub">${state.lang === code ? '✓' : ''}</div></div>
    </div>`).join('') +
    `</div><div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${L('btnClose')}</button></div>`;
  $('modal-wrap').classList.add('show');
}
export function setLang(code) {
  if (!LANG_LOCALES[code]) return;
  state.lang = code;
  try { localStorage.setItem('tami-lang', code); } catch (e) {}
  applyLang();
  export const sr = state.sr;
  if (sr) { try { sr.lang = LANG_LOCALES[code]; } catch (e) {} }
  closeModal();
  renderAll();
  updateTitle();
  toast(L('langChanged', { lang: LANG_LABELS[code] }));
  if (state.djMode && state.djVoice) djSpeak(L('hello'));
}
export function applyLang() {
  document.documentElement.lang = LANG_LOCALES[state.lang] || 'pt-BR';
  try { if (window.TamiNative && TamiNative.setLang) TamiNative.setLang(state.lang); } catch (e) {}
  renderUILabels();
}
export function renderUILabels() {
  document.querySelectorAll('#nav button[data-label]').forEach((b) => {
    export const ic = b.querySelector('.ic');
    export const icHtml = ic ? ic.outerHTML : '';
    export const lbl = b.dataset.label;
    b.innerHTML = icHtml + (lbl === 'TAMI' ? persona().name : L(lbl || ''));
  });
  export const s = $('search');
  if (s) s.placeholder = L('searchPh');
  updateTitle();
}
export function updateTitle() {
  if (state.detail) { $('title').textContent = state.detail.name || ''; return; }
  export const key = { pet: 'petTab', virgin: 'TAMI', songs: 'tSongs', albums: 'tAlbums', artists: 'tArtists', playlists: 'tPlaylists', favs: 'tFavs', videos: 'tVideos', amb: 'tAmb', phone: 'tPhone', room: 'roomTab' }[state.tab];
  $('title').textContent = key === 'TAMI' ? persona().name : L(key);
}
export function djAnnounceTrack(s) {
  if (!s) return;
  djSpeak(L('nowPlaying', { track: (s.artist ? s.artist + ', ' : '') + (s.title || '') }));
  export const st = djLearnGet(s.id);
  if (state.djMode && Math.random() < 0.4) {
    export const comments = [L('cGood'), L('cLike'), L('cMachine'), L('cParty')];
    export const pick = state.favs.has(s.id) ? L('cFav') : comments[Math.floor(Math.random() * comments.length)];
    setTimeout(() => { if (state.djMode) djSpeak(pick); }, 2800);
  }
}
export function announceNowPlaying(s) {
  if (!s || s.type === 'video' || !state.djVoice) return;
  djSpeak(L('nowPlaying', { track: (s.artist ? s.artist + ', ' : '') + (s.title || '') }));
}
export function djEngine(pool) {
  export const set = pool.slice();
  if (!set.length) return [];
  export const favSet = new Set(Array.from(state.favs));
  export const disliked = [];
  export const dislikedSet = new Set();
  for (const s of set) if (djLearnGet(s.id).skips >= 3) { disliked.push(s); dislikedSet.add(s.id); }
  export const candidatesPool = disliked.length === set.length ? set.slice() : set.filter(s => !dislikedSet.has(s.id));
  export const remaining = candidatesPool.slice();
  export const out = [];
  export const recent = [];
  export const cap = 4;
  export let guard = 0;
  while (remaining.length && guard < 20000) {
    guard++;
    export let pick = null;
    if (favSet.size && Math.random() < 0.45) {
      export const fs = remaining.filter(s => favSet.has(s.id) && !recent.includes(s.artist));
      if (fs.length) pick = fs[Math.floor(Math.random() * fs.length)];
    }
    export let tries = 0;
    while (!pick && tries++ < 40) {
      export const c = remaining[Math.floor(Math.random() * remaining.length)];
      export const st = djLearnGet(c.id);
      if ((!recent.includes(c.artist) || tries > 30) && !(st.skips >= 1 && Math.random() < 0.55)) pick = c;
    }
    if (!pick) pick = remaining[0];
    remaining.splice(remaining.indexOf(pick), 1);
    recent.push(pick.artist);
    if (recent.length > cap) recent.shift();
    out.push(pick);
  }
  return out.concat(remaining);
}
export function djMix(vibe) {
  export let pool = state.songs.filter(s => !s.type || s.type !== 'video');
  if (!pool.length) { toast(L('mixNeed')); return; }
  export let msg = L('mixIntro', { n: pool.length });
  if (vibe === 'bombar' || vibe === 'festa') {
    export const fav = pool.filter(s => state.favs.has(s.id));
    if (fav.length) { pool = fav; msg = L('mixFav'); }
    else msg = L('mixNoFav');
  } else if (vibe === 'relaxar') {
    msg = L('mixRelax');
  }
  state.djMode = true;
  state.shuffle = false;
  state.djPrevRepeat = state.repeat;
  state.repeat = 1;
  state.queue = djEngine(pool);
  state.queueIndex = 0;
  djEntered = true;
  djAnnounced = new Set();
  playCurrent();
  openPlayer();
  $('p-dj').style.color = 'var(--primary)';
  renderVirgin();
  djSpeak(msg);
}
export function artistFacts(banda) {
  if (!banda) return null;
  try {
    export const key = banda.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim();
    for (const k in ARTIST_FACTS_ALL) {
      if (k === key || key.includes(k) || k.includes(key)) {
        export const arr = langArr(ARTIST_FACTS_ALL[k]);
        if (arr && arr.length) return arr;
      }
    }
  } catch (e) {}
  return null;
}
export async function wikiSummary(term) {
  export const lang = lyrTrLang();
  if (!term) return '';
  try {
    export const sr = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=1&srsearch=${encodeURIComponent(term)}`);
    if (!sr.ok) return '';
    export const sj = await sr.json();
    export const hit = sj && sj.query && sj.query.search && sj.query.search[0];
    if (!hit || !hit.title) return '';
    export const sm = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(String(hit.title).replace(/ /g, '_'))}`);
    if (!sm.ok) return '';
    export const mj = await sm.json();
    if (!mj || mj.type === 'disambiguation') return '';
    export let ex = String(mj.extract || '').replace(/\s+/g, ' ').trim();
    if (!ex) return '';
    if (ex.length > 320) {
      export const cut = ex.slice(0, 320);
      export const dot = cut.lastIndexOf('. ');
      ex = dot > 80 ? cut.slice(0, dot + 1) : cut + '…';
    }
    return ex;
  } catch (e) { return ''; }
}
export async function tamiCuriosidade(opts) {
  export const cur = state.current;
  export const banda = cur && (cur.artist || cur.album || '').trim();
  export const af = artistFacts(banda);
  if (af && af.length) {
    export const msg = af[Math.floor(Math.random() * af.length)];
    djSpeak(L('factBand', { band: banda, fact: msg }));
    toast(L('factToast'));
    return true;
  }
  export const song = cur && (cur.title || cur.name || '').trim();
  export const term = banda || song;
  export let wf = '';
  if (term) wf = await wikiSummary(term);
  if (!wf && song && song !== term) wf = await wikiSummary(song);
  if (wf) {
    djSpeak(banda ? L('factBand', { band: banda, fact: wf }) : L('factSong', { song: song || '', fact: wf }));
    toast(L('factToast'));
    return true;
  }
  if (opts && opts.generic) {
    export const gf = langArr(TAMI_FACTS_ALL);
    djSpeak(L('factSolo', { fact: gf[Math.floor(Math.random() * gf.length)] }));
    toast(L('factToast'));
    return true;
  }
  return false;
}
export function tamiLocutorToggle() {
  state.djLocutor = !state.djLocutor;
  renderVirgin();
  export const c = $('p-djvoice');
  if (c) c.style.color = state.djLocutor ? 'var(--primary)' : 'var(--text)';
  djSpeak(state.djLocutor ? L('annOn') : L('annOff'));
  if (state.djLocutor) tamiFactTimerStart(); else tamiFactTimerStop();
}
export let tamiFactTimer = null;
export function tamiFactTimerStart() {
  tamiFactTimerStop();
  tamiFactTimer = setInterval(() => {
    if (state.djMode && state.djLocutor) tamiCuriosidade();
  }, 5 * 60 * 1000);
  setTimeout(() => { if (state.djLocutor && state.djMode) tamiCuriosidade(); }, 20000);
}
export function tamiFactTimerStop() {
  if (tamiFactTimer) { clearInterval(tamiFactTimer); tamiFactTimer = null; }
}
export function tamiPiada() {
  export const jokes = langArr(TAMI_JOKES_ALL);
  export const j = jokes[Math.floor(Math.random() * jokes.length)];
  djSpeak(L('jokeIntro', { joke: j }));
  toast(j);
}
export function tamiFato() {
  export const facts = langArr(TAMI_FACTS_ALL);
  export const f = facts[Math.floor(Math.random() * facts.length)];
  djSpeak(L('factSolo', { fact: f }));
  toast(f);
}
export function tamiSleep(min) {
  export const cycle = [15, 30, 60, 0];
  export const cur = state.sleep || 0;
  export let next = 0;
  if (min !== undefined) {
    if (cur === min) next = 0; else next = min;
  } else {
    next = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
  }
  clearTimeout(state.sleepId);
  state.sleepId = null;
  state.sleep = next;
  if (next) {
    state.sleepId = setTimeout(() => {
      try { audio.pause(); } catch (e) {}
      try { video.pause(); } catch (e) {}
      ambStop();
      syncMini();
      renderAll();
      djSpeak(L('sleepOff'));
      state.sleep = 0; state.sleepId = null;
      renderVirgin();
    }, next * 60000);
    if (next > 2) {
      setTimeout(() => {
        if (state.sleep === next) djSpeak(L('sleepWarn'));
      }, (next - 2) * 60000);
    }
    djSpeak(L('sleepSet', { n: next }));
  } else {
    clearTimeout(state.sleepId);
    djSpeak(L('sleepCancel'));
  }
  renderVirgin();
}
export function tamiStats() {
  export const byId = new Map(state.songs.map((s) => [s.id, s]));
  export const entries = Object.keys(state.learn)
    .map((id) => ({ id, ...state.learn[id] }))
    .filter((e) => byId.has(e.id) && ((e.plays || 0) + (e.skips || 0)) > 0);
  entries.sort((a, b) => ((b.plays || 0) + (b.skips || 0) * 2) - ((a.plays || 0) + (a.skips || 0) * 2));
  export const totalPlays = entries.reduce((n, e) => n + (e.plays || 0), 0);
  export const list = $('modal');
  export let html = `<h3>📊 Estatísticas</h3>
    <div class="section">${state.songs.length} músicas · ${state.favs.size} favoritas · ${state.playlists.length} playlists · ${totalPlays} plays</div>`;
  if (!entries.length) {
    html += `<div class="empty"><div class="big">📈</div>Sem dados ainda.<br>Toque, favoritize e pule músicas que a TAMI monta seu ranking.</div>`;
  } else {
    html += `<div class="section">Mais tocadas</div>`;
    for (const e of entries.slice(0, 10)) {
      export const s = byId.get(e.id);
      export const fav = state.favs.has(e.id) ? '♥ ' : '';
      html += `<div class="item" onclick="closeModal()"><div class="art ${grad(seedHash(e.id) % 5)}">${cuteIcon(s.title)}</div><div class="mid"><div class="it-title">${fav}${esc(s.title)}</div><div class="it-sub">${esc(s.artist)} · ${e.plays || 0} plays${(e.skips || 0) ? ' · ' + (e.skips || 0) + ' puladas' : ''}</div></div></div>`;
    }
  }
  html += `<div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
  list.innerHTML = html;
  $('modal-wrap').classList.add('show');
}
export function tamiRadio() {
  if (!state.songs.length) { toast(L('radioNeed')); return; }
  if (state.radio) {
    state.radio = false;
    if (state.djLocutor) tamiLocutorToggle();
    if (state.djMode) djExit();
    toast(L('radioOff'));
    renderVirgin();
    return;
  }
  state.radio = true;
  state.djMode = true;
  state.djVoice = true;
  state.shuffle = true;
  state.djPrevRepeat = state.repeat;
  state.repeat = 1;
  if (!state.djLocutor) tamiLocutorToggle();
  export const q = state.songs.filter((s) => !s.type || s.type !== 'video').slice().sort(() => Math.random() - 0.5);
  state.queue = q;
  state.queueIndex = 0;
  djEntered = true;
  djAnnounced = new Set();
  playCurrent();
  openPlayer();
  $('p-dj').style.color = 'var(--primary)';
  renderVirgin();
  startRadioClock();
  radioWelcome(L('radioOn', { n: q.length }));
}
export let micItems = [];
export let micHoldUntil = 0;
export let micLastIdx = -1;
export function micHold(text) {
  if (!state.djMic) return;
  micItems.length = 0;
  micHoldUntil = Date.now() + 250 + 60 * String(text).length;
}
export function micBack() { micHoldUntil = 0; }
export function micStart() {
  export const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || !state.djMic) return;
  export const r = new SR();
  state.sr = r;
  r.lang = LANG_LOCALES[state.lang] || 'pt-BR';
  r.continuous = true;
  r.interimResults = false;
  r.maxAlternatives = 1;
  micItems.length = 0;
  micLastIdx = -1;
  export let restarted = false;
  export const doStart = () => { restarted = false; try { r.start(); } catch (e) {} };
  export const recycle = (delay) => {
    if (restarted) return;
    restarted = true;
    setTimeout(() => { state.sr = null; micStart(); }, delay);
  };
  r.onresult = (ev) => {
    export const now = Date.now();
    for (let i = Math.max(0, micLastIdx + 1); i < ev.results.length; i++) {
      export const t = ((ev.results[i] && ev.results[i][0] && ev.results[i][0].transcript) || '').trim();
      if (!t) continue;
      if (now < micHoldUntil) { micItems.length = 0; continue; }
      micItems.push({ t, at: now });
    }
    micLastIdx = ev.results.length - 1;
    if (!micItems.length) return;
    while (micItems.length && now - micItems[0].at > 9000) micItems.shift();
    if (djCommand(micItems.map((x) => x.t).join(' '))) {
      micItems.length = 0;
      micLastIdx = ev.results.length;
      try { r.abort(); } catch (e) {}
    }
  };
  r.onerror = (ev) => {
    if (ev.error === 'not-allowed') { toast('Permita o microfone para comandar a TAMI.'); stopDjMic(); return; }
    if (!state.djMic) return;
    recycle(600);
  };
  r.onend = () => { if (state.djMic) recycle(350); };
  doStart();
}
export function pjMicToggle() {
  export const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Reconhecimento de voz não suportado neste navegador.'); return; }
  if (state.djMic) { stopDjMic(); return; }
  state.djMic = true;
  $('p-djmic').style.color = 'var(--primary)';
  micItems.length = 0;
  renderVirgin();
  djSpeak(L('micListen'));
  micStart();
}
export function stopDjMic() {
  state.djMic = false;
  $('p-djmic').style.color = 'var(--text)';
  micHoldUntil = 0;
  micItems.length = 0;
  if (state.sr) { try { state.sr.stop(); } catch (e) {} state.sr = null; }
  renderVirgin();
}
export function djNorm(t) {
  return String(t).toLowerCase()
    .replace(/[áàâãä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[íìîï]/g, 'i')
    .replace(/[óòôõö]/g, 'o').replace(/[úùûü]/g, 'u').replace(/ç/g, 'c');
}
export function djCommand(raw) {
  export const norm = djNorm(raw);
  export const hasTami = /tami|tammi|tammy|tamy|tani|tamni/.test(norm);
  export const hasVictor = /\b(victor|vitor|viktor|victorr)\b/.test(norm);
  export const hasBoth = /ambos|as duas|os dois\b|juntos?\b|a dupla|\bdupla\b|tami e (o )?victor|victor e (a )?tami|familia|irm[aã]os|voces\b|ustedes\b|los dos\b/.test(norm);
  export const swap = /troca|trocar|muda|mudar|mude|alter|alterna|switch|chama o|chama a|chamar|chame|fala com|falar com|fale com/.test(norm);
  if (hasBoth || (hasTami && hasVictor)) {
    if (swap) {
      export let lastV = -1;
      for (const v of ['victor', 'vitor', 'viktor', 'victorr']) lastV = Math.max(lastV, norm.lastIndexOf(v));
      export const lastT = norm.lastIndexOf('tami');
      setPersona(lastT > lastV ? 'tami' : 'victor', true);
      return true;
    }
    djSpeak(L('bothIntro'), true);
    return true;
  }
  export const whereQue = /cade\b|cadê|onde\b|aonde\b|donde\b|where\b|dónde\b|procur|localiz/.test(norm);
  if (whereQue && (hasTami || hasVictor)) {
    export const active = persona();
    if (hasVictor && !hasTami) djSpeak(active.key === 'tami' ? L('sibT') : L('whereSelf'), true);
    else if (hasTami && !hasVictor) djSpeak(active.key === 'tami' ? L('whereSelf') : L('sibV'), true);
    else djSpeak(L('bothIntro'), true);
    return true;
  }
  export const action = /bombar|festa|balada|anima|party|fiesta/.test(norm) ? 'bombar'
    : /relaxa|calma|calm|tranquil|light|relax|suave/.test(norm) ? 'relaxar'
    : /curiosidade|fato curioso|sabia|curios|fact|interesting|dato/.test(norm) ? 'curiosidade'
    : /locutor|radio\b|apresenta|anunci|announcer|presentador/.test(norm) ? 'locutor'
    : /piada|zoeira|\bconta\b|\bcontar\b|engracad|sorri|joke|funny|laugh|chiste|cuenta/.test(norm) ? 'piada'
    : /odia|odeio|nao gostei|nao curti|hat[eo]|dislike|no me gusta|detest/.test(norm) ? 'dislike'
    : /duplicad|repetid|duplicate|repeat/.test(norm) ? 'dupes'
    : /mix|mistur|shuffle|embaralha/.test(norm) ? 'mix'
    : /pula|pular|pule\b|salta\b|skip\b|saltar/.test(norm) ? 'skip'
    : /proxim[ao]|passa|passe\b|avanc|next\b|siguiente|adelante/.test(norm) ? 'next'
    : /anterior|volta|voltar|volte\b|back\b|previous|retroced/.test(norm) ? 'prev'
    : /pausa|pausar|pause|parar|pare\b|stop\b|\bpara (a|o|de|com|por|tudo)\b|para agora|\bpara\s*$/.test(norm) ? 'pause'
    : /\btoca\b|\btocar\b|\btoque\b|\bcontinua\b|play\b|roda\b|resume|reanud|\bpon(me)?\b/.test(norm) ? 'play'
    : /timer|dorme|dormi|dormir|sleep|desligar|desliga|deslig|alarma|apagar.*(minut|\d)|minutos?/.test(norm) ? 'timer'
    : /favorit|curti|gostei|amei|like\b|megusta|favorit[oa]/.test(norm) ? 'fav'
    : /qual|\bessa\b|tocando|\bnome\b|\bo que\b|what|song\b|que suena|cual|info\b/.test(norm) ? 'info'
    : /recomend|suger|sugest|indica|dicas?\b|recommend|suggest|sugiere/.test(norm) ? 'recomenda'
    : /obrigad|valeu|thanks|thank|gracias/.test(norm) ? 'thanks'
    : /oi\b|ola\b|hello\b|hola\b|hi\b|e ai\b/.test(norm) ? 'hello'
    : null;
  if (!hasTami && !hasVictor) {
    if (!action && swap) { switchPersona(); return true; }
    if (!action) return false;
  }
  if (hasVictor) setPersona('victor', false);
  else if (hasTami && state.persona !== 'tami') setPersona('tami', false);
  if (!action) {
    if (hasVictor && !hasTami) { djSpeak(L('swapToVictor'), true); return true; }
    if (hasTami && !hasVictor) { djSpeak(L('swapToTami'), true); return true; }
    if (swap) { switchPersona(); return true; }
    djSpeak(L('comNo')); return true;
  }
  export const cur = state.current;
  switch (action) {
    case 'bombar': djSpeak(L('actBombar')); setTimeout(() => djMix('bombar'), 1500); break;
    case 'relaxar': djSpeak(L('actRelaxar')); setTimeout(() => djMix('relaxar'), 1500); break;
    case 'piada': setTimeout(tamiPiada, 600); break;
    case 'curiosidade': {
      djSpeak(L('actFact'));
      setTimeout(() => tamiCuriosidade({ generic: true }), 700);
      break;
    }
    case 'locutor': tamiLocutorToggle(); break;
    case 'timer': {
      export const m = parseInt((norm.match(/(\d+)/) || [])[1], 10);
      if (m && m > 0 && m <= 120) { djSpeak(L('actTimer', { n: m })); tamiSleep(m); }
      else { djSpeak(L('actTimerAsk')); }
      break;
    }
    case 'mix': djSpeak(L('actMix')); setTimeout(djMix, 1500); break;
    case 'recomenda': djSpeak(L('actThink')); setTimeout(tamiRecomenda, 800); break;
    case 'dislike':
      djMarkDislike();
      djSpeak(L('actNoLike'));
      if (state.queue.length) next(true);
      break;
    case 'dupes':
      removeDuplicates();
      break;
    case 'skip':
      djMarkSkip();
      djSpeak(L('actSkip'));
      if (state.queue.length) next(true);
      break;
    case 'next':
      djMarkSkip();
      djSpeak(L('actNext'));
      if (state.queue.length) next(true);
      break;
    case 'prev': djSpeak(L('actPrev')); prev(); break;
    case 'pause': {
      export const el2 = state.current && state.current.type === 'video' ? video : audio;
      if (el2.src && !el2.paused) { el2.pause(); djSpeak(L('actPause')); }
      else { djSpeak(L('actNothing')); }
      break;
    }
    case 'play': {
      export const el2 = state.current && state.current.type === 'video' ? video : audio;
      if (el2.src && el2.paused) { safePlay(el2); djSpeak('Tocando de novo!'); }
      else if (!el2.src) { djSpeak(L('actNothing')); }
      break;
    }
    case 'fav':
      if (cur) { toggleFav(cur); djSpeak(L('actFav')); }
      break;
    case 'info':
      if (cur) djAnnounceTrack(cur); else djSpeak(L('actNothing'));
      break;
    case 'thanks': djSpeak(L('actThanks')); break;
    case 'hello': djSpeak(L('hello')); break;
  }
  return true;
}

// ---------- Recomendações ----------
export function learnArtistPref() {
  export const pref = {};
  for (const s of state.songs) {
    export const k = s.artist || UNKNOWN;
    if (!pref[k]) pref[k] = { artist: k, n: 0, plays: 0, likes: 0, skips: 0 };
    pref[k].n++;
    export const l = djLearnGet(s.id);
    pref[k].plays += l.plays;
    pref[k].likes += l.liked ? 1 : 0;
    pref[k].skips += l.skips;
    if (state.favs.has(s.id)) pref[k].likes++;
  }
  return pref;
}
export function songRecScore(s, pref) {
  export const l = djLearnGet(s.id);
  if (l.skips >= 3) return -Infinity;
  export const p = pref[s.artist] || { n: 0, plays: 0, likes: 0, skips: 0 };
  export const known = p.plays > 0 || p.likes > 0;
  export let score = 0;
  score += Math.min(p.plays * 0.6, 6);      // artistas que você mais ouve
  score += Math.min(p.likes * 2.2, 8);      // artistas com favoritas
  score += (l.liked ? 6 : 0) + (state.favs.has(s.id) ? 5 : 0);
  score += Math.min(l.plays, 3) * 0.4;      // músicas que você repete
  score -= l.skips * 1.5;                   // as que você pula
  score += known ? 2 : 0.5;                 // descoberta de artistas novos (leve)
  return score;
}
export function recReason(s, pref) {
  export const l = djLearnGet(s.id);
  if (state.favs.has(s.id) || l.liked) return 'Você curtiu ♥';
  export const p = pref[s.artist];
  if (p && p.plays > 0) return 'Do artista que você mais ouve';
  if (p && p.likes > 0) return 'Você favoritou músicas dele';
  return 'Descoberta nova ✨';
}
export function recommendTop(n) {
  export const pref = learnArtistPref();
  return state.songs
    .filter(s => !s.type || s.type !== 'video')
    .map(s => ({ song: s, score: songRecScore(s, pref) }))
    .filter(x => x.score !== -Infinity)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(x => ({ song: x.song, reason: recReason(x.song, pref) }));
}
export function tamiRecomenda() {
  export const recs = recommendTop(10);
  if (!recs.length) {
    djSpeak(L('recNone'));
    toast('Toque e favorite músicas para eu aprender 🎧');
    return;
  }
  export const list = $('modal');
  list.innerHTML = `<h3>🎯 Recomendadas pela TAMI</h3>
    <div class="list" style="max-height:58vh;overflow-y:auto;padding:0">` +
    recs.map((r, i) => `<div class="mrow" data-rec="${i}">
      <span class="art small ${grad(i)}">${esc(initials((r.song.album === UNKNOWN ? r.song.title : r.song.album) || '?'))}</span>
      <div class="mid"><div class="it-title">${esc(r.song.title)}</div><div class="it-sub">${esc(r.song.artist)} · ${esc(r.reason)}</div></div>
      <span style="color:var(--primary);font-size:15px">▶</span>
    </div>`).join('') +
    `</div>
    <div id="modal-actions">
      <button class="btn secondary" onclick="closeModal()">Fechar</button>
      <button class="btn" id="rec-play-all">▶ Tocar todas</button>
    </div>`;
  $('modal-wrap').classList.add('show');
  list.querySelectorAll('[data-rec]').forEach((row) => {
    row.onclick = () => {
      export const r = recs[+row.dataset.rec];
      playList(recs.map(x => x.song), r.song);
      closeModal();
    };
  });
  $('rec-play-all').onclick = () => {
    export const songs = recs.map(r => r.song);
    playList(songs, songs[0]);
    closeModal();
  };
  djSpeak(L('recDone', { n: recs.length }));
}

export function playList(list, song) {
  if (!song || !list.length) return;
  djExit();
  state.queue = list;
  state.queueIndex = list.indexOf(song);
  if (state.queueIndex < 0) { state.queue.unshift(song); state.queueIndex = 0; }
  playCurrent();
  openPlayer();
}
export function releaseVideoUrl() {
  if (state.videoUrl && state.videoUrl.startsWith('blob:')) {
    try { URL.revokeObjectURL(state.videoUrl); } catch (e) {}
  }
  state.videoUrl = null;
}
export function playVideo(v) {
  djExit();
  ytStop();
  audio.pause();
  releaseVideoUrl();
  state.current = v;
  openPlayer();
  renderPlayer();
  if (v.blob) {
    state.videoUrl = URL.createObjectURL(v.blob);
    video.src = state.videoUrl;
  } else {
    state.videoUrl = v.url || '';
    video.src = v.url || '';
  }
  video.play().catch(() => {});
}
export function showEl(id) {
  if (id === 'audio') { video.pause(); video.removeAttribute('src'); video.style.display = 'none'; ytHide(); audio.style.display = 'block'; }
  else { ytHide(); audio.pause(); audio.style.display = 'none'; video.style.display = 'block'; }
}
export function playCurrent() {
  export const s = state.queue[state.queueIndex];
  if (!s) return;
  ytStop();
  state.current = s;
  releaseVideoUrl();
  renderPlayer();
  video.pause();
  video.removeAttribute('src');
  video.style.display = 'none';
  if (codecNeeded(s)) { setAudioSource(s); return; }
  if (s.type !== 'video' && s.url && !s.blob) {
    blobForSong(s).finally(() => { if (state.current === s) setAudioSource(s); });
    return;
  }
  setAudioSource(s);
}
export function setAudioSource(s) {
  if (codecNeeded(s)) { nativeCodecStart(s); return; }
  if (state.codec) nativeCodecStop();
  audio.src = objUrl(s);
  audio.play().then(() => updateMediaSession()).catch(() => {});
  ensureHandoffPath(s);
  if (state.db) putKV('lastSong', { id: s.id, playing: true });
  if (state.djMode) {
    if (s.id !== djLastId) { djLearnSet(s.id, { plays: djLearnGet(s.id).plays + 1 }); djLastId = s.id; }
    if (djEntered) djEntered = false;
    else if (!djAnnounced.has(s.id)) { djAnnounced.add(s.id); djAnnounceTrack(s); }
  } else announceNowPlaying(s);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'playing';
    if (s.cover) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: s.title, artist: s.artist, album: s.album,
          artwork: coverUrl(s) ? [{ src: coverUrl(s), sizes: '512x512' }] : []
        });
      } catch (e) {}
    }
  }
}
export function syncNativeQueue() {
  try {
    if (!window.TamiNative || !window.TamiNative.syncQueue) return;
    // Sem filtro: o índice enviado precisa bater com state.queue, senão o player
    // nativo pula a música errada. Quem não tem cópia ainda vai com url vazia.
    export const q = state.queue.map((x) => ({
      id: String(x.id || ''),
      url: nativeHandoffUrl(x),
      title: x.title || x.name || '',
      artist: x.artist || x.album || ''
    }));
    window.TamiNative.syncQueue(JSON.stringify(q), state.queueIndex);
  } catch (e) {}
}
export function updateMediaSession() {
  if (!('mediaSession' in navigator)) return;
  export const s = state.queue[state.queueIndex];
  if (!s) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.title, artist: s.artist, album: s.album,
      artwork: coverUrl(s) ? [{ src: coverUrl(s), sizes: '512x512' }] : []
    });
    navigator.mediaSession.setActionHandler('play', togglePlay);
    navigator.mediaSession.setActionHandler('pause', togglePlay);
    navigator.mediaSession.setActionHandler('previoustrack', prev);
    navigator.mediaSession.setActionHandler('nexttrack', () => next(true));
  } catch (e) {}
  syncNativeQueue();
}

// ---------- Visualizador + Efeitos (8D) ----------
export let visCtx = null, visAnalyser = null, visData = null;
export const fx = { engine: null, src: null, master: null, panner: null, lfo: null, wet: null, dry: null, rev: null, on: false };
export function ensureFx() {
  if (fx.engine) return true;
  export const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try {
    fx.engine = new AC();
    fx.src = fx.engine.createMediaElementSource(audio);
    fx.master = fx.engine.createGain();
    fx.master.gain.value = 1;
    visCtx = fx.engine;
    visAnalyser = fx.engine.createAnalyser();
    visAnalyser.fftSize = 256;
    visAnalyser.smoothingTimeConstant = 0.82;
    visData = new Uint8Array(visAnalyser.frequencyBinCount);
    fx.src.connect(visAnalyser);
    visAnalyser.connect(fx.master);
    fx.master.connect(fx.engine.destination);
    return true;
  } catch (e) { fx.engine = null; return false; }
}
export function ensureVis() {
  if (!ensureFx()) return false;
  try {
    if (!video._visAnalyser) {
      export const vAnalyser = fx.engine.createAnalyser();
      vAnalyser.fftSize = 256;
      vAnalyser.smoothingTimeConstant = 0.82;
      export const vsrc = fx.engine.createMediaElementSource(video);
      vsrc.connect(vAnalyser);
      vAnalyser.connect(fx.engine.destination);
      video._visAnalyser = vAnalyser;
    }
    $('vis-wrap').style.display = 'flex';
  } catch (e) { return false; }
  if (fx.engine.state === 'suspended') fx.engine.resume().catch(() => {});
  return true;
}
export function update8dUI() {
  export const b = $('p-8d');
  if (b) { b.style.color = fx.on ? 'var(--primary)' : 'var(--text2)'; b.style.textShadow = fx.on ? 'var(--glow-soft)' : 'none'; }
}
export function makeImpulse(duration, decay) {
  export const rate = fx.engine.sampleRate;
  export const len = Math.floor(rate * duration);
  export const buf = fx.engine.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    export const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
export function tami8d() {
  if (!ensureFx()) { toast(L('d8Need')); return; }
  if (fx.on) {
    try {
      visAnalyser.disconnect();
      visAnalyser.connect(fx.master);
      if (fx.lfo) { try { fx.lfo.stop(); } catch (e) {} fx.lfo.disconnect(); }
      if (fx.wet) fx.wet.disconnect();
      if (fx.dry) fx.dry.disconnect();
      if (fx.rev) fx.rev.disconnect();
      if (fx.panner) fx.panner.disconnect();
      fx.lfo = fx.wet = fx.dry = fx.rev = fx.panner = null;
      fx.on = false;
    } catch (e) {}
  } else {
    try {
      fx.panner = fx.engine.createStereoPanner();
      fx.lfo = fx.engine.createOscillator();
      fx.lfo.frequency.value = 0.12;
      export const lfoGain = fx.engine.createGain();
      lfoGain.gain.value = 1;
      fx.lfo.connect(lfoGain);
      lfoGain.connect(fx.panner.pan);
      fx.rev = fx.engine.createConvolver();
      fx.rev.buffer = makeImpulse(2.4, 2.4);
      fx.wet = fx.engine.createGain();
      fx.wet.gain.value = 0.35;
      fx.dry = fx.engine.createGain();
      fx.dry.gain.value = 0.85;
      visAnalyser.disconnect();
      visAnalyser.connect(fx.panner);
      fx.panner.connect(fx.dry); fx.dry.connect(fx.master);
      fx.panner.connect(fx.rev); fx.rev.connect(fx.wet); fx.wet.connect(fx.master);
      fx.lfo.start();
      fx.on = true;
    } catch (e) { fx.on = false; }
  }
  if (fx.engine.state === 'suspended') fx.engine.resume().catch(() => {});
  update8dUI();
  toast(fx.on ? L('d8On') : L('d8Off'));
}
export function visAnalyserOf() {
  if (!visCtx) return null;
  return state.current && state.current.type === 'video' ? (video._visAnalyser || visAnalyser) : visAnalyser;
}
export function visPlaying() {
  if (!state.current) return false;
  export const el = state.current.type === 'video' ? video : audio;
  return !!(el.src && !el.paused);
}
export function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
export function visHeart(g, cx, cy, s, color) {
  g.save(); g.translate(cx, cy); g.scale(s, s);
  g.beginPath();
  g.moveTo(0, 0.35);
  g.bezierCurveTo(0, 0.1, -0.38, 0.1, -0.38, 0.35);
  g.bezierCurveTo(-0.38, 0.58, 0, 0.8, 0, 1);
  g.bezierCurveTo(0, 0.8, 0.38, 0.58, 0.38, 0.35);
  g.bezierCurveTo(0.38, 0.1, 0, 0.1, 0, 0.35);
  g.fillStyle = color; g.fill();
  g.restore();
}
export function visStar(g, cx, cy, s, color) {
  g.save(); g.translate(cx, cy); g.beginPath();
  for (let k = 0; k < 10; k++) {
    export const rad = k % 2 ? s * 0.42 : s;
    export const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    export const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (k) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.closePath(); g.fillStyle = color; g.fill(); g.restore();
}
export function visFlower(g, cx, cy, s, hue) {
  g.save(); g.translate(cx, cy);
  for (let p = 0; p < 5; p++) {
    export const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.arc(Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5, s * 0.42, 0, Math.PI * 2);
    g.fillStyle = 'hsl(' + hue + ',95%,72%)'; g.fill();
  }
  g.beginPath(); g.arc(0, 0, s * 0.3, 0, Math.PI * 2);
  g.fillStyle = 'hsl(50,100%,72%)'; g.fill();
  g.restore();
}
export const VIS_STYLES = ['hearts', 'flowers', 'stars', 'bars'];
export const VIS_ICONS = { hearts: '♥', flowers: '✿', stars: '★', bars: '▮' };
export function visCycle() {
  export const i = VIS_STYLES.indexOf(state.visStyle);
  state.visStyle = VIS_STYLES[(i + 1) % VIS_STYLES.length];
  export const b = $('vis-style');
  if (b) b.textContent = VIS_ICONS[state.visStyle];
  if (state.db) putKV('visStyle', state.visStyle);
  toast('Visualizador: ' + ({ hearts: 'corações', flowers: 'flores', stars: 'estrelas', bars: 'barras' }[state.visStyle]));
}
export function drawVis() {
  export const cv = $('vis');
  if (cv && $('player').classList.contains('show') && visCtx && visAnalyser) {
    export const dpr = window.devicePixelRatio || 1;
    export const W = cv.clientWidth, H = cv.clientHeight;
    if (W) {
      // Redimensionar o canvas a cada quadro realoca o back-buffer inteiro.
      // So refaz quando o tamanho realmente mudou.
      export const wantW = Math.round(W * dpr), wantH = Math.round(H * dpr);
      if (cv.width !== wantW || cv.height !== wantH) { cv.width = wantW; cv.height = wantH; }
      export const g = cv.getContext('2d');
      export const analyser = visAnalyserOf();
      g.clearRect(0, 0, cv.width, cv.height);
      if (analyser) analyser.getByteFrequencyData(visData);
      export const active = visPlaying();
      export const mode = state.visStyle || 'hearts';
      if (mode === 'bars') {
        export const n = 32, bw = cv.width / n, t = Date.now() / 600;
        for (let i = 0; i < n; i++) {
          export const raw = visData[Math.floor((i / n) * visData.length)] / 255;
          export const v = active ? raw : 0.06 + 0.04 * Math.sin(i * 0.5 + t);
          export const bh = Math.max(3, v * (cv.height - 6));
          export const x = i * bw + bw * 0.18, y = (cv.height - bh) / 2;
          g.fillStyle = 'hsla(' + (187 + (i / n) * 70) + ',100%,' + Math.round(50 + v * 30) + '%,.85)';
          rr(g, x, y, bw * 0.64, bh, Math.min(bw * 0.32, 5));
          g.fill();
        }
      } else {
        export const n = 18, t = Date.now() / 1000;
        for (let i = 0; i < n; i++) {
          export const raw = visData[Math.floor((i / n) * visData.length)] / 255;
          export const v = active ? raw : 0.15 + 0.08 * Math.sin(i + t * 2);
          export const x = (i + 0.5) * (cv.width / n);
          export const size = cv.height * (0.22 + v * 0.62);
          export const float = (t * 0.3 + i * 0.13) % 1;
          export const y = cv.height - cv.height * 0.12 - float * (cv.height * 0.82);
          g.globalAlpha = active ? 0.4 + v * 0.6 : 0.3;
          if (mode === 'stars') visStar(g, x, y, size * 0.55, 'hsl(' + (45 + i * 3) + ',100%,72%)');
          else if (mode === 'flowers') visFlower(g, x, y, size * 0.5, 325 - i * 4);
          else visHeart(g, x, y, size * 0.6, 'hsl(' + (330 - i * 5) + ',100%,66%)');
        }
        g.globalAlpha = 1;
      }
    }
  }
  // O rAF fica sempre ativo, mesmo com o player fechado: consome bateria no
  // Android. Agora ele para quando o player nao esta na tela e volta quando abre.
  if (visRaf) return;
  visRaf = requestAnimationFrame(drawVis);
}
export let visRaf = 0;
export function startVis() {
  export const p = $('player');
  if (p && !p.classList.contains('show')) return;
  if (visRaf) return;
  visRaf = requestAnimationFrame(drawVis);
}
export function stopVis() {
  if (visRaf) { cancelAnimationFrame(visRaf); visRaf = 0; }
}
audio.addEventListener('play', () => { if (visCtx && visCtx.state === 'suspended') visCtx.resume().catch(() => {}); });
video.addEventListener('play', () => { if (visCtx && visCtx.state === 'suspended') visCtx.resume().catch(() => {}); });

export function togglePlay() {
  if (!state.current) return;
  if (state.codec) {
    try { window.TamiNative.codecToggle(); } catch (e) {}
    setTimeout(codecTickRender, 120);
    return;
  }
  if (isYtMedia(state.current)) {
    try {
      if (!ytPlayer) return;
      export const st = ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : -1;
      if (st === 1) ytPlayer.pauseVideo(); else ytPlayer.playVideo();
    } catch (e) {}
    renderPlayer();
    syncNativeNow(true);
    return;
  }
  export const el = state.current.type === 'video' ? video : audio;
  if (el.src) {
    if (el.paused) safePlay(el); else el.pause();
  }
  renderPlayer();
  syncNativeNow(true);
}
export let interruptionPaused = false;
export function pauseForInterruption() {
  if (state.codec) { interruptionPaused = true; try { window.TamiNative.codecPause(); } catch (e) {} return; }
  export const el = state.current && state.current.type === 'video' ? video : audio;
  if (!state.current || !el.src || el.paused) return;
  interruptionPaused = true;
  try { el.pause(); renderPlayer(); syncNativeNow(true); } catch (e) {}
}
export function resumeFromInterruption() {
  if (!interruptionPaused || !state.current) return;
  interruptionPaused = false;
  if (state.codec) { try { window.TamiNative.codecPlayResume(); } catch (e) {} return; }
  export const el = state.current.type === 'video' ? video : audio;
  if (el.src && el.paused) { try { safePlay(el); } catch (e) {} }
}
export let lastNativeSync = 0;
export function nativeHandoffUrl(s) {
  if (!s) return '';
  export const path = String(s.handoffPath || '');
  if (path) return path;
  export const url = String(s.url || '');
  return /^(?:content|file|https?):/i.test(url) ? url : '';
}
export function syncNativeNow(force) {
  try {
    if (!window.TamiNative || !window.TamiNative.updateNowPlaying) return;
    export const s = state.current;
    if (!s) return;
    if (!force && Date.now() - lastNativeSync < 5000) return;
    lastNativeSync = Date.now();
    export let pos = 0, dur = 0, playing = false;
    if (state.codec) {
      export let o = null;
      try { o = JSON.parse(String(window.TamiNative.codecInfo() || '{}')); } catch (e) {}
      if (o) { pos = Math.floor((Number(o.pos) || 0)); dur = Math.floor((Number(o.dur) || 0)); playing = !!o.playing; }
    } else {
      export const el = s.type === 'video' ? video : audio;
      try {
        pos = Math.floor((el.currentTime || 0) * 1000);
        dur = Math.floor((el.duration || 0) * 1000);
        playing = !el.paused && !el.ended && !!el.src;
      } catch (e) {}
    }
    export const url = nativeHandoffUrl(s);
    window.TamiNative.updateNowPlaying(JSON.stringify({
      id: String(s.id || ''), title: s.title || s.name || '', artist: s.artist || s.album || '',
      url, pos, dur, playing
    }));
  } catch (e) {}
}
export function remotePlayPause(wantPlay) {
  try {
    if (state.codec) {
      try { if (wantPlay) window.TamiNative.codecPlayResume(); else window.TamiNative.codecPause(); } catch (e) {}
      setTimeout(codecTickRender, 120);
      return;
    }
    if (!state.current) return;
    export const el = state.current.type === 'video' ? video : audio;
    if (!el || !el.src) return;
    if (wantPlay) { if (el.paused) safePlay(el); }
    else if (!el.paused) el.pause();
    renderPlayer();
    syncNativeNow(true);
  } catch (e) {}
}
export function tamiRemote(cmd) {
  if (cmd === 'next') { next(true); syncNativeNow(true); }
  else if (cmd === 'prev') { prev(); syncNativeNow(true); }
  else if (cmd === 'play') remotePlayPause(true);
  else if (cmd === 'pause') remotePlayPause(false);
  else if (cmd === 'playpause') togglePlay();
  else if (cmd === 'codecEnd') { codecEnded(); }
  else if (cmd === 'codecStopped') { if (state.codec) { state.codec = null; state.codecPlaying = false; stopCodecTick(); renderPlayer(); syncNativeNow(true); } }
  else if (cmd === 'handoffFailed') { pendingHandoff = false; remotePlayPause(true); }
}
export function checkBackgroundHandoff() {
  try {
    if (!window.TamiNative || !window.TamiNative.finishBackground) return;
    if (state.codec) {
      try { if (!(window.TamiNative.codecActive && window.TamiNative.codecActive())) codecEnded(); } catch (e) {}
      return;
    }
    export let active = false;
    try { active = !!(window.TamiNative.backgroundActive && window.TamiNative.backgroundActive()); } catch (e) {}
    if (!active) return;
    export let h = '';
    try { h = window.TamiNative.finishBackground(); } catch (e) {}
    if (!h) return;
    export let o = null;
    try { o = JSON.parse(h); } catch (e) {}
    if (!o || !o.id) return;
    export const s = state.songs.find((x) => String(x.id) === String(o.id));
    export const posS = Math.max(0, Math.floor((o.pos || 0) / 1000) - 1);
    if (!s) return;
    if (state.current && state.current.id === s.id) {
      try { audio.currentTime = posS; if (audio.paused) safePlay(audio); } catch (e) {}
      toast('Retomando onde parou.');
      return;
    }
    export const i = state.queue.findIndex((x) => String(x.id) === String(s.id));
    if (i >= 0) state.queueIndex = i;
    else { state.queue = [s]; state.queueIndex = 0; }
    state.current = state.queue[state.queueIndex];
    playCurrent();
    export const seekBack = () => {
      if (audio.readyState >= 1 && audio.duration > 0) {
        try { audio.currentTime = posS; safePlay(audio); toast('Retomando onde parou.'); } catch (e) {}
      } else {
        setTimeout(seekBack, 170);
      }
    };
    seekBack();
  } catch (e) {}
}
export let pendingHandoff = false;
export function maybeHandoffToNative() {
  try {
    if (state.codec) return;
    if (state.djMic) return;
    if (!window.TamiNative || !window.TamiNative.handoffNow) return;
    export let active = false;
    try { active = !!(window.TamiNative.handoffActive && window.TamiNative.handoffActive()); } catch (e) {}
    if (active) return;
    export const s = state.current;
    if (!s || s.type === 'video') return;
    export const el = audio;
    if (!el || !el.src || el.paused || el.ended) return;
    export const url = nativeHandoffUrl(s);
    if (!url) return;
    export const pos = Math.floor((el.currentTime || 0) * 1000);
    syncNativeQueue();
    export let ok = false;
    try { ok = !!window.TamiNative.handoffNow(String(s.id || ''), url, s.title || s.name || '', s.artist || s.album || '', pos); } catch (e) {}
    if (ok) { pendingHandoff = true; try { el.pause(); } catch (e) {} }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (petRuntime) petRuntime.tick().catch(() => {});
    checkBackgroundHandoff();
    if (pendingHandoff) {
      pendingHandoff = false;
      export let active = false;
      try { active = !!(window.TamiNative.handoffActive && window.TamiNative.handoffActive()); } catch (e) {}
      if (!active) {
        export const s = state.current;
        export const el = s && s.type === 'video' ? video : audio;
        if (s && el && el.src && el.paused) { try { safePlay(el); } catch (e) {} }
      } else {
        // O servico nativo ainda esta encerrando: espera ele terminar antes de
        // devolver o som para a WebView (senao o app volta sem tocar).
        export let tries = 12;
        export const waitStop = () => {
          export let on = false;
          try { on = !!(window.TamiNative.handoffActive && window.TamiNative.handoffActive()); } catch (e) {}
          if (on && tries-- > 0) { setTimeout(waitStop, 300); return; }
          export const s = state.current;
          export const el = s && s.type === 'video' ? video : audio;
          if (s && el && el.src && el.paused) { try { safePlay(el); } catch (e) {} }
        };
        setTimeout(waitStop, 300);
      }
    }
  } else {
    maybeHandoffToNative();
  }
});
window.addEventListener('pagehide', () => { maybeHandoffToNative(); });
export function toggleShuffle() {
  state.shuffle = !state.shuffle;
  renderPlayer();
  if (state.shuffle && state.queue.length) {
    export const i = Math.floor(Math.random() * state.queue.length);
    export const cur = state.queue[state.queueIndex];
    state.queue[state.queueIndex] = state.queue[i];
    state.queue[i] = cur;
    state.queueIndex = i;
  }
}
export function toggleRepeat() {
  state.repeat = (state.repeat + 1) % 3; // 0 off, 1 all, 2 one
  renderPlayer();
}
export function next(user) {
  if (!state.queue.length) return;
  if (state.repeat === 2 && !user) {
    if (isYtMedia(state.current)) {
      try { if (ytPlayer && ytPlayer.seekTo) ytPlayer.seekTo(0, true); if (ytPlayer) ytPlayer.playVideo(); } catch (e) {}
      return;
    }
    export const el = state.current && state.current.type === 'video' ? video : audio;
    try { el.currentTime = 0; safePlay(el); } catch (e) {}
    return;
  }
  if (state.upNext.length) { playUpNext(); return; }
  if (state.queue.length === 1 && user) {
    export const el = state.current && state.current.type === 'video' ? video : audio;
    if (!state.codec && el && el.src) {
      try { el.currentTime = 0; if (el.paused) safePlay(el); return; } catch (e) {}
    }
    playCurrent();
    return;
  }
  state.queueIndex = (state.queueIndex + 1) % state.queue.length;
  playCurrent();
}
export function addUpNext(s) {
  if (!s) return;
  if (state.current && state.current.id === s.id) { toast(L('upNextCur')); return; }
  state.upNext = state.upNext.filter((x) => x.id !== s.id);
  state.upNext.push(s);
  toast(L('upNextAdd', { t: s.title || s.name || '' }));
  syncUpNextBtn();
}
export function addUpNextId(id) {
  export const s = state.songs.find((x) => String(x.id) === String(id));
  if (s) addUpNext(s);
}
export function playUpNext() {
  if (!state.upNext.length) return false;
  export const s = state.upNext.shift();
  if (!s) return false;
  export let curIdx = state.queue.indexOf(state.current);
  if (curIdx < 0) curIdx = state.queueIndex;
  export const pos = state.queue.indexOf(s);
  if (pos >= 0) state.queue.splice(pos, 1);
  if (pos >= 0 && pos <= curIdx) curIdx--;
  if (curIdx < 0) curIdx = 0;
  state.queue.splice(curIdx + 1, 0, s);
  state.queueIndex = curIdx + 1;
  playCurrent();
  syncUpNextBtn();
  return true;
}
export function syncUpNextBtn() {
  export const b = $('p-upnext');
  if (b) b.style.color = state.upNext.length ? 'var(--primary)' : 'var(--text)';
  export const c = $('p-upnext-count');
  if (c) c.textContent = state.upNext.length ? String(state.upNext.length) : '';
}
export function openUpNext() {
  export const modal = $('modal');
  export const wrap = $('modal-wrap');
  if (!state.upNext.length) {
    modal.innerHTML = `<h3>${L('upNextTitle')}</h3><p style="opacity:.65">${L('upNextEmpty')}</p>
      <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${L('detClose')}</button></div>`;
  } else {
    modal.innerHTML = `<h3>⤴ ${L('upNextTitle')} (${state.upNext.length})</h3>
      <div class="list" style="max-height:56vh;overflow-y:auto;padding:0">` +
      state.upNext.map((s, i) => `<div class="mrow">
        <span class="art small ${grad((s.title || '?').length % 6 + 1)}">${esc(initials(s.artist || s.title || '?'))}</span>
        <div class="mid"><div class="it-title">${esc(s.title || s.name || '')}</div><div class="it-sub">${esc(s.artist || '')}${s.album ? ' · ' + esc(s.album) : ''}</div></div>
        <button class="like" data-un="${i}" title="Remover">✕</button>
      </div>`).join('') +
      `</div>
      <div id="modal-actions">
        <button class="btn secondary" onclick="closeModal()">${L('detClose')}</button>
        <button class="btn" id="upnext-clear">${L('upNextClear')}</button>
      </div>`;
  }
  addModalStyles();
  wrap.classList.add('show');
  export const clr = $('upnext-clear');
  if (clr) clr.onclick = () => { state.upNext = []; syncUpNextBtn(); openUpNext(); };
  modal.querySelectorAll('[data-un]').forEach((btn) => {
    btn.onclick = () => { state.upNext.splice(+btn.dataset.un, 1); syncUpNextBtn(); openUpNext(); };
  });
}
export function prev() {
  if (!state.queue.length) return;
  // A regra "se ja passou de 3s, volta ao comeco" precisa olhar o elemento que
  // esta tocando de verdade: com video ou YouTube no audio.currentTime era
  // sempre 0 e o botao pulava a faixa em vez de reiniciar.
  if (isYtMedia(state.current)) {
    try {
      export const t = ytPlayer && ytPlayer.getCurrentTime ? (ytPlayer.getCurrentTime() || 0) : 0;
      if (t > 3) { if (ytPlayer && ytPlayer.seekTo) ytPlayer.seekTo(0, true); return; }
    } catch (e) {}
  } else {
    export const el = state.current && state.current.type === 'video' ? video : audio;
    if (el && (el.currentTime || 0) > 3) { try { el.currentTime = 0; } catch (e) {} return; }
  }
  state.queueIndex = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
  playCurrent();
}
audio.addEventListener('ended', () => {
  if (state.repeat === 2) { if (audio.currentTime) { audio.currentTime = 0; } safePlay(audio); return; }
  if (state.repeat === 1 || state.queueIndex < state.queue.length - 1 || state.upNext.length) next();
  else syncNativeNow(true);
});
audio.addEventListener('timeupdate', updateProgress);
audio.addEventListener('play', () => { renderPlayer(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; updateAvatarMood(); syncNativeNow(true); persistLastSong(); });
audio.addEventListener('pause', () => { if (pendingHandoff) return; renderPlayer(); if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'; updateAvatarMood(); syncNativeNow(true); persistLastSong(); });
video.addEventListener('timeupdate', updateProgress);
video.addEventListener('play', () => { renderPlayer(); updateAvatarMood(); syncNativeNow(true); });
video.addEventListener('pause', () => { renderPlayer(); updateAvatarMood(); syncNativeNow(true); });
video.addEventListener('ended', () => {
  if (state.current && state.current.type === 'video') {
    if (state.repeat === 2) { video.currentTime = 0; video.play().catch(() => {}); return; }
    if (state.upNext.length) { next(); return; }
    if (state.queue.length > 1 && state.queueIndex < state.queue.length - 1) { next(); return; }
    closePlayer();
    syncNativeNow(true);
    return;
  }
  if (state.repeat === 2) next();
  else if (state.repeat === 1 || state.queueIndex < state.queue.length - 1) next();
  else { closePlayer(); syncNativeNow(true); }
});
export function updateProgress() {
  if (state.codec) { codecTickRender(); return; }
  if (isYtMedia(state.current)) {
    export let cur = 0, dur = 0, playing = false;
    try {
      cur = ytPlayer && ytPlayer.getCurrentTime ? (ytPlayer.getCurrentTime() || 0) : 0;
      dur = ytPlayer && ytPlayer.getDuration ? (ytPlayer.getDuration() || 0) : 0;
      playing = !!(ytPlayer && ytPlayer.getPlayerState && ytPlayer.getPlayerState() === 1);
    } catch (e) {}
    export const seek = $('seek');
    seek.disabled = !dur || !isFinite(dur);
    seek.max = dur || 0;
    seek.value = cur || 0;
    $('time-cur').textContent = fmtTime(cur * 1000);
    $('time-dur').textContent = fmtTime(dur * 1000);
    $('p-play').textContent = playing ? '⏸' : '▶';
    $('mini-play').textContent = playing ? '⏸' : '▶';
    syncMini();
    syncNativeNow(false);
    return;
  }
  export const el = state.current && state.current.type === 'video' ? video : audio;
  export const dur = el.duration || 0;
  export const seek = $('seek');
  seek.disabled = dur === 0;
  seek.max = dur || 0;
  seek.value = el.currentTime || 0;
  $('time-cur').textContent = fmtTime((el.currentTime || 0) * 1000);
  $('time-dur').textContent = fmtTime(dur * 1000);
  syncNativeNow(false);
}
$('seek').addEventListener('input', () => {
  if (state.codec) {
    try { window.TamiNative.codecSeek(Math.floor((+$('seek').value || 0) * 1000)); } catch (e) {}
    syncNativeNow(true);
    return;
  }
  if (isYtMedia(state.current)) {
    try { if (ytPlayer && ytPlayer.seekTo) ytPlayer.seekTo(+$('seek').value || 0, true); } catch (e) {}
    syncNativeNow(true);
    return;
  }
  export const el = state.current && state.current.type === 'video' ? video : audio;
  el.currentTime = $('seek').value;
  syncNativeNow(true);
});
export function openPlayer() {
  if (!state.current) return;
  $('player').classList.add('show');
  renderPlayer();
  syncMini();
  try { startVis(); } catch (e) {}
}
export function closePlayer() {
  $('player').classList.remove('show');
  stopVis();
}
export function renderPlayer() {
  export const s = state.current;
  if (!s) return;
  export const isYt = isYtMedia(s);
  $('player-title').textContent = s.title || s.name || '';
  $('player-sub').textContent = (s.artist || s.album || 'TAMI') + (s.artist && s.album ? ' · ' + s.album : '');
  export const art = $('player-art');
  if (isYt) {
    ytEnsureDom();
    export const b = $('ytbox');
    if (b) {
      if (art.querySelector('#ytbox')) b.style.display = 'block';
      else { art.innerHTML = ''; art.appendChild(b); b.style.display = 'block'; }
    }
    export const yPlaying = !!(ytPlayer && ytPlayer.getPlayerState && ytPlayer.getPlayerState() === 1);
    $('p-play').textContent = yPlaying ? '⏸' : '▶';
    $('mini-play').textContent = yPlaying ? '⏸' : '▶';
    $('p-shuffle').style.color = state.shuffle ? 'var(--primary)' : 'var(--text)';
    $('p-repeat').textContent = state.repeat === 2 ? '🔂' : '🔁';
    $('p-repeat').style.color = state.repeat ? 'var(--primary)' : 'var(--text)';
    $('mini-shuffle').style.color = state.shuffle ? 'var(--primary)' : 'var(--text)';
    $('p-dj').style.color = state.djMode ? 'var(--primary)' : 'var(--text)';
    $('p-djvoice').style.color = state.djVoice ? 'var(--primary)' : 'var(--text)';
    $('p-djmic').style.color = state.djMic ? 'var(--primary)' : 'var(--text)';
    return;
  }
  ytHide();
  export const isVideo = s.type === 'video';
  if (isVideo) {
    if (art.querySelector('#video')) {
      video.style.display = 'block';
    } else {
      art.innerHTML = '';
      video.style.display = 'block';
      art.appendChild(video);
    }
    // Video do servidor/sala nao tem blob local: usa a URL remota. Sem isso o
    // createObjectURL(null) estoura e o video nunca chega a tocar.
    if (!state.videoUrl) {
      state.videoUrl = s.blob ? URL.createObjectURL(s.blob) : (s.url || '');
    }
    if (state.videoUrl && video.getAttribute('src') !== state.videoUrl) video.src = state.videoUrl;
    export const vPlaying = !video.paused;
    $('p-play').textContent = vPlaying ? '⏸' : '▶';
    $('mini-play').textContent = vPlaying ? '⏸' : '▶';
    $('p-shuffle').style.color = state.shuffle ? 'var(--primary)' : 'var(--text)';
    $('p-repeat').textContent = state.repeat === 2 ? '🔂' : '🔁';
    $('p-repeat').style.color = state.repeat ? 'var(--primary)' : 'var(--text)';
    $('mini-shuffle').style.color = state.shuffle ? 'var(--primary)' : 'var(--text)';
    $('p-dj').style.color = state.djMode ? 'var(--primary)' : 'var(--text)';
    $('p-djvoice').style.color = state.djVoice ? 'var(--primary)' : 'var(--text)';
    $('p-djmic').style.color = state.djMic ? 'var(--primary)' : 'var(--text)';
    updateProgress();
    syncMini();
    return;
  }
  video.pause();
  video.style.display = 'none';
  art.innerHTML = '';
  if (coverUrl(s)) {
    export const img = document.createElement('img');
    img.src = coverUrl(s);
    art.appendChild(img);
  } else {
    export const seed = s.album === UNKNOWN ? s.title : s.album;
    art.innerHTML = `<div class="ph">${cuteIcon(seed)}</div>`;
  }
  export const el = audio;
  export const playing = state.codec ? !!state.codecPlaying : !el.paused;
  $('p-play').textContent = playing ? '⏸' : '▶';
  $('mini-play').textContent = playing ? '⏸' : '▶';
  $('p-shuffle').style.color = state.shuffle ? 'var(--primary)' : 'var(--text)';
  $('p-repeat').textContent = state.repeat === 2 ? '🔂' : '🔁';
  $('p-repeat').style.color = state.repeat ? 'var(--primary)' : 'var(--text)';
  $('mini-shuffle').style.color = state.shuffle ? 'var(--primary)' : 'var(--text)';
  $('p-dj').style.color = state.djMode ? 'var(--primary)' : 'var(--text)';
  $('p-djvoice').style.color = state.djVoice ? 'var(--primary)' : 'var(--text)';
  $('p-djmic').style.color = state.djMic ? 'var(--primary)' : 'var(--text)';
  updateProgress();
  syncMini();
}
export function syncMini() {
  export const s = state.current;
  if (!s) {
    $('mini').classList.remove('show');
    return;
  }
  $('mini').classList.add('show');
  $('mini-title').textContent = s.title || s.name || '';
  $('mini-sub').textContent = s.artist || s.album || '';
  export const art = $('mini-art');
  art.innerHTML = '';
  art.className = 'art small';
  if (coverUrl(s)) {
    export const img = document.createElement('img');
    img.src = coverUrl(s);
    art.appendChild(img);
  } else if (s.cover) {
    art.appendChild(Object.assign(document.createElement('img'), { src: coverUrl(s) }));
  } else {
    art.textContent = s.type === 'video' ? '▷' : '♪';
    art.classList.add(grad(1));
  }
  export const playing = s.type === 'video' ? !video.paused : !audio.paused;
  $('mini-play').textContent = playing ? '⏸' : '▶';
}

export function renderPet() {
  if (petRuntime) {
    petRuntime.render($('pet-list'));
    return;
  }
  export const list = $('pet-list');
  if (list && !list.innerHTML) list.innerHTML = '<div class="empty"><div class="big">◉</div>Carregando o pet…</div>';
}
