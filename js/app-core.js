'use strict';

// ---------- Estado ----------
const state = {
  songs: [], videos: [], playlists: [],
  tab: 'pet', detail: null, // {type:'album'|'artist'|'playlist', ...}
  queue: [], queueIndex: -1, current: null, upNext: [], codec: null, codecPlaying: false,
  shuffle: false, repeat: 0, favs: new Set(), nick: '', theme: 'dark', accent: 'cyan', visStyle: 'hearts',
  djMode: false, djVoice: true, djMic: false, learn: {},
  persona: 'tami',
  radio: false, djLocutor: false,
  amb: { id: null, vol: 0.4, playing: false },
  sleep: 0, sleepId: null,
  phone: { dev: '', online: false, state: null, songs: null, videos: null, server: null, syncing: false },
  room: { role: 'off', code: '', key: '', nick: '', media: null, playing: false, positionMs: 0, members: [], messages: [], sse: null, timer: 0, poll: 0, retry: 0 },
  db: null,
  lang: (() => { try { return ['pt', 'en', 'es'].includes(localStorage.getItem('tami-lang')) ? localStorage.getItem('tami-lang') : 'pt'; } catch (e) { return 'pt'; } })()
};

const $ = (id) => document.getElementById(id);
const audio = $('audio'), video = $('video');
let ytPlayer = null, ytApiQueued = false, ytApiReadyCbs = [];
function isYtMedia(m) {
  if (!m) return false;
  if (m.youtube || m.videoId) return true;
  const u = String(m.url || '');
  return /youtube\.com|youtu\.be/i.test(u) && !!ytParseId(u);
}
function ytParseId(input) {
  const v = String(input || '').trim();
  const m = v.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?[^#\s]*v=|embed\/|shorts\/|live\/))([\w-]{11})/) || v.match(/^([\w-]{11})$/);
  return m ? m[1] : '';
}
function loadYtApi(cb) {
  ytApiReadyCbs.push(cb);
  if (window.YT && YT.Player) { const q = ytApiReadyCbs.splice(0); q.forEach((f) => f()); return; }
  if (ytApiQueued) return;
  ytApiQueued = true;
  const prev = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => {
    if (prev) prev();
    const q = ytApiReadyCbs.splice(0);
    q.forEach((f) => { try { f(); } catch (e) { console.warn('yt init', e); } });
  };
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  // Sem onerror/timeout, uma API bloqueada deixava ytApiQueued travado em
  // true para sempre e o palco ficava preto sem nenhuma mensagem.
  s.onerror = () => {
    ytApiQueued = false;
    ytApiReadyCbs.splice(0);
    try { toast(L('ytBad')); } catch (e) {}
  };
  document.head.appendChild(s);
  setTimeout(() => {
    if (!window.YT || !YT.Player) {
      ytApiQueued = false;
      ytApiReadyCbs.splice(0);
      try { toast(L('ytBad')); } catch (e) {}
    }
  }, 12000);
}
function ytEnsureDom() {
  if (!document.getElementById('ytbox')) {
    if (ytPlayer && ytPlayer.destroy) { try { ytPlayer.destroy(); } catch (e) {} }
    ytPlayer = null;
    const b = document.createElement('div');
    b.id = 'ytbox';
    b.style.cssText = 'display:none;width:100%;height:100%;background:#000';
    document.body.appendChild(b);
  }
}
function ytStop() {
  if (ytPlayer && ytPlayer.stopVideo) { try { ytPlayer.stopVideo(); } catch (e) {} }
  ytEnsureDom();
  const b = $('ytbox');
  if (b) b.style.display = 'none';
}
function ytHide() { ytStop(); }
// O player do YouTube nao emite "timeupdate": o tempo so vem por consulta.
// Um ticker leve atualiza a barra de progresso e detecta o fim da faixa.
let ytTicker = 0;
function startYtTicker() {
  if (ytTicker) return;
  ytTicker = setInterval(() => {
    try {
      if (!ytPlayer || !state.current || !isYtMedia(state.current)) { stopYtTicker(); return; }
      const st = ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : -1;
      if (st === 0) { stopYtTicker(); ytOnEnded(); return; }
      if (st === 1) updateProgress();
    } catch (e) { stopYtTicker(); }
  }, 500);
}
function stopYtTicker() {
  if (ytTicker) { clearInterval(ytTicker); ytTicker = 0; }
}
function ytOnEnded() {
  try {
    if (state.repeat === 2) {
      if (ytPlayer && ytPlayer.seekTo) { ytPlayer.seekTo(0, true); ytPlayer.playVideo(); }
      return;
    }
    if (state.upNext.length) { next(); return; }
    if (state.queue.length > 1 && state.queueIndex < state.queue.length - 1) { next(); return; }
    closePlayer();
    syncNativeNow(true);
  } catch (e) {}
}
function ytMount(videoId, positionMs, autoplay) {
  if (!videoId) return;
  loadYtApi(() => {
    if (!state.current || !isYtMedia(state.current)) return;
    ytEnsureDom();
    const b = $('ytbox');
    if (!b) return;
    b.style.display = 'block';
    if (ytPlayer && ytPlayer.loadVideoById) {
      const cur = (() => { try { return ytPlayer.getVideoData && ytPlayer.getVideoData().video_id; } catch (e) { return ''; } })();
      if (cur && cur !== videoId) ytPlayer.loadVideoById(videoId, positionMs / 1000);
      else try { ytPlayer.seekTo(positionMs / 1000, true); } catch (e) {}
      if (autoplay) { try { ytPlayer.playVideo(); } catch (e) {} } else { try { ytPlayer.pauseVideo(); } catch (e) {} }
      return;
    }
    const pv = { playsinline: 1, rel: 0, modestbranding: 1 };
    if (location.origin && location.origin !== 'null') pv.origin = location.origin;
    ytPlayer = new YT.Player('ytbox', {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: pv,
      events: {
        onReady: () => {
          try { if (positionMs > 0) ytPlayer.seekTo(positionMs / 1000, true); } catch (e) {}
          if (autoplay) { try { ytPlayer.playVideo(); } catch (e) {} }
          startYtTicker();
        },
        // Sem onStateChange o video do YouTube terminava e a fila ficava
        // congelada: o <video> do DOM nunca dispara "ended" no YouTube.
        onStateChange: (e) => {
          try {
            if (e.data === 1) startYtTicker();
            else if (e.data === 0 || e.data === 2) stopYtTicker();
            else if (e.data === 3) stopYtTicker();
            else if (e.data === 5) { try { toast(L('ytBad')); } catch (err) {} }
          } catch (err) {}
        },
        onError: (e) => {
          const code = e && e.data;
          const msg = code === 2 ? 'youtubeEmbed'
            : code === 100 ? 'youtubeRemoved'
            : code === 101 || code === 150 ? 'youtubeDenied'
            : 'ytBad';
          try { toast(L(msg)); } catch (err) {}
          if (state.djMode && state.queue.length) { try { pjNext(); } catch (err) {} }
        }
      }
    });
  });
}
const UNKNOWN = 'Desconhecido';
let mediaSkipGuard = {};
let petRuntime = null;
function mediaError(ev, reason) {
  const el = ev && ev.target ? ev.target : null;
  if (!el) return;
  const err = el.error;
  const code = err ? err.code : 0;
  const msg = (err && err.message) || (reason && reason.message) || '';
  if (code !== 4 && !/supported sources|no hay fuentes|sem origens|origens suportadas|fuentes soportadas|cannot play|not supported/i.test(msg)) return;
  // O erro precisa apontar para a faixa que esta tocando: usar o indice da
  // fila mostrava o nome errado e, no modo DJ, pulava a musica errada.
  const cur = state.current || state.queue[state.queueIndex];
  const now = Date.now();
  if (cur && mediaSkipGuard[cur.id] && now - mediaSkipGuard[cur.id] < 4000) return;
  if (cur) mediaSkipGuard[cur.id] = now;
  try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) {}
  if (state.djMode && state.queue.length) { toast(L('mediaDjSkip')); pjNext(); }
  else toast(L('mediaCodec', { name: cur ? (cur.title || cur.name || '') : '' }));
}
function safePlay(el) {
  if (!el) return;
  try {
    const p = el.play();
    if (p && typeof p.catch === 'function') p.catch((reason) => mediaError({ target: el }, reason));
  } catch (e) {}
}
audio.addEventListener('error', mediaError);
video.addEventListener('error', mediaError);

// ---------- Idiomas (pt / en / es) ----------
const LANG_LOCALES = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' };
const LANG_LABELS = { pt: 'Português', en: 'English', es: 'Español' };
const LANG_FLAGS = { pt: '🇧🇷', en: '🇺🇸', es: '🇪🇸' };
function L(key, vars) {
  const row = I18N[key] || {};
  let s = row[state.lang] || row.pt || row.en || row.es || key;
  if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(vars[k]);
  return s;
}
function langArr(arr) { return arr[state.lang] || arr.pt || arr.en || arr.es || []; }
const I18N = {
  hiIntro: { pt: 'Oi! Eu sou a TAMI, sua DJ virtual!', en: 'Hi! I\'m TAMI, your virtual DJ!', es: '¡Hola! Soy TAMI, tu DJ virtual.' },
  hello: { pt: 'Olá! Sou a TAMI, sua DJ virtual.', en: 'Hello! I\'m TAMI, your virtual DJ.', es: '¡Hola! Soy TAMI, tu DJ virtual.' },
  welcome: { pt: 'Bem-vindo(a)! Eu sou a TAMI, sua DJ virtual.', en: 'Welcome! I\'m TAMI, your virtual DJ.', es: '¡Bienvenido(a)! Soy TAMI, tu DJ virtual.' },
  eventGreeting: { pt: 'Tempo de festa: missões especiais de fim de ano até o dia 1º. 🎉', en: 'Party time: special new year quests until January 1st. 🎉', es: 'Tiempo de fiesta: misiones especiales de fin de año hasta el 1 de enero. 🎉' },
  eventGreetingNYE: { pt: 'Hoje é réveillon! A festa só acaba na meia-noite. 🥳', en: 'It\'s New Year\'s Eve! The party only ends at midnight. 🥳', es: '¡Hoy es Nochevieja! La fiesta solo termina a medianoche. 🥳' },
  eventGreetingNewYear: { pt: 'Feliz {year}! Que o ano venha cheio de música e festa. 🎆', en: 'Happy {year}! May the year be full of music and celebration. 🎆', es: '¡Feliz {year}! Que el año venga lleno de música y fiesta. 🎆' },
  eventDaysLeft: { pt: 'Faltam {days} dias para o Ano Novo', en: '{days} days until New Year', es: 'Faltan {days} días para Año Nuevo' },
  eventLastDay: { pt: 'Hoje é o último dia da festa!', en: 'Today is the last day of the party!', es: '¡Hoy es el último día de la fiesta!' },
  nowPlaying: { pt: 'Agora tocando: {track}.', en: 'Now playing: {track}.', es: 'Ahora suena: {track}.' },
  cGood: { pt: 'Essa é umas boas!', en: 'That one is amazing!', es: '¡Esa es muy buena!' },
  cLike: { pt: 'Tipo essa eu gosto de tocar.', en: 'I love playing songs like this one.', es: 'Me encanta tocar canciones así.' },
  cMachine: { pt: 'Boa escolha da máquina, né?', en: 'Great pick by the machine, right?', es: 'Buena elección de la máquina, ¿eh?' },
  cParty: { pt: 'Essa vai longe na balada.', en: 'This one goes far at the party.', es: 'Esta llega lejos en la fiesta.' },
  cFav: { pt: 'Essa é das suas favoritas!', en: 'That\'s one of your favorites!', es: '¡Esta es de tus favoritas!' },
  mixIntro: { pt: 'Olá! Eu sou a TAMI, sua DJ virtual. Bora! Vou tocar {n} músicas para você.', en: 'Hi! I\'m TAMI, your virtual DJ. Let\'s go! I\'ll play {n} songs for you.', es: '¡Hola! Soy TAMI, tu DJ virtual. ¡Vamos! Voy a tocar {n} canciones para ti.' },
  mixFav: { pt: 'Bora bombar! Vou tocar só as suas favoritas.', en: 'Let\'s rock! I\'ll play only your favorites.', es: '¡A darle! Tocaré solo tus favoritas.' },
  mixNoFav: { pt: 'Bora bombar! Você ainda não escolheu favoritas, então vou misturar tudo de bom.', en: 'Let\'s rock! You haven\'t picked favorites yet, so I\'ll mix the best of everything.', es: '¡A darle! Aún no has elegido favoritas, así que mezclaré lo mejor de todo.' },
  mixRelax: { pt: 'Relaxa que eu cuido da trilha sonora. Vou deixar um clima leve pra você.', en: 'Relax, I\'ll handle the soundtrack. I\'ll set a light mood for you.', es: 'Tranquilo(a), yo me encargo de la música. Te dejo un ambiente ligero.' },
  mixNeed: { pt: 'Importe músicas para a TAMI mixar.', en: 'Import some songs so TAMI can mix.', es: 'Importa canciones para que TAMI mezcle.' },
  factBand: { pt: 'Curiosidade sobre a banda {band}. {fact}', en: 'A fun fact about {band}. {fact}', es: 'Una curiosidad sobre la banda {band}. {fact}' },
  factSolo: { pt: 'Curiosidade da TAMI. {fact}', en: 'A TAMI fun fact. {fact}', es: 'Una curiosidad de TAMI. {fact}' },
  factSong: { pt: 'Curiosidade sobre essa música. {fact}', en: 'A fun fact about this song. {fact}', es: 'Una curiosidad sobre esta canción. {fact}' },
  factToast: { pt: '🥸 Curiosidade sobre a banda!', en: '🥸 Fun fact about the band!', es: '🥸 ¡Curiosidad sobre la banda!' },
  annOn: { pt: 'Modo locutor ativado! Agora eu apresento cada música como uma locutora de rádio de verdade, e trago curiosidades sobre as bandas e as músicas a cada cinco minutos.', en: 'Announcer mode on! Now I introduce every song like a real radio host, and I bring fun facts about the bands and songs every five minutes.', es: '¡Modo locutor activado! Ahora presento cada canción como una locutora de radio de verdad y traigo curiosidades sobre las bandas y las canciones cada cinco minutos.' },
  annOff: { pt: 'Modo locutor desativado. Voltamos ao modo DJ normal.', en: 'Announcer mode off. Back to normal DJ mode.', es: 'Modo locutor desactivado. Volvemos al modo DJ normal.' },
  jokeIntro: { pt: 'Sabe o que é engraçado? {joke}', en: 'Wanna hear something funny? {joke}', es: '¿Sabes qué es gracioso? {joke}' },
  sleepOff: { pt: 'Boa noite! Desliguei tudo por aqui. Até amanhã.', en: 'Good night! I\'ve turned everything off here. See you tomorrow.', es: '¡Buenas noches! Apagué todo por aquí. Hasta mañana.' },
  sleepWarn: { pt: 'Faltam dois minutos para eu desligar tudo. Se quiser continuar, é só cancelar o timer.', en: 'Two minutes left until I shut everything down. If you want to keep going, just cancel the timer.', es: 'Faltan dos minutos para que apague todo. Si quieres continuar, solo cancela el temporizador.' },
  sleepSet: { pt: 'Beleza! Vou desligar a música daqui a {n} minutos. Boa noite já adiantada.', en: 'Alright! I\'ll turn the music off in {n} minutes. Sleep well in advance.', es: '¡Listo! Apagaré la música en {n} minutos. Buenas noches anticipadas.' },
  sleepCancel: { pt: 'Ok! Cancelei o timer. A festa continua.', en: 'Okay! I\'ve cancelled the timer. The party goes on.', es: '¡Ok! Cancelé el temporizador. La fiesta continúa.' },
  idleSleep: { pt: 'Estou dormindo... venha me acordar!', en: 'I\'m sleeping... come wake me up!', es: 'Estoy durmiendo... ¡ven a despertarme!' },
  radioOn: { pt: 'Você está ouvindo a Rádio TAMI F.M., tocando {n} músicas de todos os estilos!', en: 'You\'re listening to TAMI F.M. Radio, playing {n} songs of every style!', es: '¡Estás escuchando Radio TAMI F.M., tocando {n} canciones de todos los estilos!' },
  dayGreet: { pt: 'Bom dia!', en: 'Good morning!', es: '¡Buenos días!' },
  afterGreet: { pt: 'Boa tarde!', en: 'Good afternoon!', es: '¡Buenas tardes!' },
  nightGreet: { pt: 'Boa noite!', en: 'Good evening!', es: '¡Buenas noches!' },
  clockIntro: { pt: 'Agora são {t}.', en: 'It\'s {t}.', es: 'Son las {t}.' },
  weatherIntro: { pt: 'O clima de hoje: {w}.', en: 'Today\'s weather: {w}.', es: 'El clima de hoy: {w}.' },
  dayStart: { pt: 'Vamos começar o seu dia com essa música:', en: 'Let\'s start your day with this song:', es: '¡Empecemos tu día con esta canción!' },
  afterStart: { pt: 'Vamos começar a sua tarde com essa música:', en: 'Let\'s start your afternoon with this song:', es: '¡Empecemos tu tarde con esta canción!' },
  nightStart: { pt: 'Vamos começar a sua noite com essa música:', en: 'Let\'s start your evening with this song:', es: '¡Empecemos tu noche con esta canción!' },
  upNextAdd: { pt: 'Vai tocar a seguir: {t}', en: 'Up next: {t}', es: 'Sonará a continuación: {t}' },
  upNextCur: { pt: 'Essa já está tocando!', en: 'That\'s already playing!', es: '¡Esa ya está sonando!' },
  upNextTitle: { pt: 'Fila · Tocar a seguir', en: 'Queue · Up next', es: 'Fila · A continuación' },
  upNextEmpty: { pt: 'Nenhuma música na fila. Toque em ⏭ numa música para ela tocar logo após a atual.', en: 'No songs queued. Tap ⏭ on a song to play it right after the current one.', es: 'Ninguna canción en la fila. Toca ⏭ en una canción para que suene justo después de la actual.' },
  upNextClear: { pt: 'Limpar fila', en: 'Clear queue', es: 'Vaciar fila' },
  upNextAddBtn: { pt: '⏭ Tocar a seguir', en: '⏭ Play next', es: '⏭ A continuación' },
  lyrTitle: { pt: 'Letras', en: 'Lyrics', es: 'Letras' },
  lyrLoading: { pt: 'Buscando letras…', en: 'Looking up lyrics…', es: 'Buscando letras…' },
  lyrNone: { pt: 'Não encontrei letra para essa música.', en: 'No lyrics found for this song.', es: 'No encontré letra para esta canción.' },
  lyrTr: { pt: 'Traduzir', en: 'Translate', es: 'Traducir' },
  lyrTrOff: { pt: 'Sem tradução', en: 'No translation', es: 'Sin traducción' },
  lyrAll: { pt: 'Traduzir tudo', en: 'Translate all', es: 'Traducir todo' },
  lyrLoc: { pt: 'Traduzindo…', en: 'Translating…', es: 'Traduciendo…' },
  radioNeed: { pt: 'Importe músicas para a Rádio TAMI tocar.', en: 'Import some songs so Radio TAMI can play.', es: 'Importa canciones para que Radio TAMI toque.' },
  radioOff: { pt: 'Rádio desligada.', en: 'Radio off.', es: 'Radio apagada.' },
  micListen: { pt: 'Oi! Sou a TAMI! Estou ouvindo. Fale: próxima música, pausa, uma piada... ou diga TAMI ou Victor para chamar um DJ.', en: 'Hi! I\'m TAMI! I\'m listening. Say: next song, pause, a joke... or say TAMI or Victor to call a DJ.', es: '¡Hola! Soy TAMI! Estoy escuchando. Di: siguiente canción, pausa, un chiste... o di TAMI o Victor para llamar a un DJ.' },
  comNo: { pt: 'Desculpa, não entendi. Tente: TAMI, próxima música.', en: 'Sorry, I didn\'t get that. Try: TAMI, next song.', es: 'Perdón, no te entendí. Prueba: TAMI, siguiente canción.' },
  swapToTami: { pt: 'Agora quem comanda é a TAMI!', en: 'Now TAMI is in charge!', es: '¡Ahora la que manda es TAMI!' },
  swapToVictor: { pt: 'Agora quem comanda é o Victor!', en: 'Now Victor is in charge!', es: '¡Ahora el que manda es Victor!' },
  bothIntro: { pt: 'Oi! Aqui estão a TAMI e o Victor, os DJs irmãos!', en: 'Hi! Here are TAMI and Victor, the sibling DJs!', es: '¡Hola! Están aquí TAMI y Victor, los DJs hermanos!' },
  whereSelf: { pt: 'Cade? Aqui estou eu!', en: 'Here I am!', es: '¡Acá estoy!' },
  sibT: { pt: 'O Victor? É meu irmão! Ele tá por aí... é só chamar: Victor, próxima música!', en: 'Victor? He\'s my brother! He\'s around... just call: Victor, next song!', es: '¿Victor? ¡Es mi hermano! Anda por ahí... ¡solo llámalo: Victor, siguiente canción!' },
  sibV: { pt: 'A TAMI? É minha irmã! Ela tá por aí montando um set. É só chamar: TAMI, próxima música!', en: 'TAMI? She\'s my sister! She\'s around putting together a set. Just call: TAMI, next song!', es: '¿TAMI? ¡Es mi hermana! Anda por ahí armando un set. ¡Solo llámala: TAMI, siguiente canción!' },
  vSwap: { pt: 'Trocar DJ', en: 'Switch DJ', es: 'Cambiar DJ' },
  vSwapSub: { pt: 'irmãos: TAMI e Victor', en: 'siblings: TAMI and Victor', es: 'hermanos: TAMI y Victor' },
  actBombar: { pt: 'Bora bombar! Preparando um mix só pra você.', en: 'Let\'s rock! Preparing a mix just for you.', es: '¡A darle! Preparando un mix solo para ti.' },
  actRelaxar: { pt: 'Pode relaxar. Deixa comigo o clima.', en: 'You can relax. I\'ll take care of the vibe.', es: 'Puedes relajarte. Yo me encargo del ambiente.' },
  actFact: { pt: 'Ótimo! Vou buscar uma curiosidade sobre a banda ou a música.', en: 'Great! I\'ll look up a fun fact about the band or the song.', es: '¡Genial! Buscaré una curiosidad sobre la banda o la canción.' },
  actTimer: { pt: 'Combinado! Desligo em {n} minutos.', en: 'Deal! I\'ll shut down in {n} minutes.', es: '¡Hecho! Apago en {n} minutos.' },
  actTimerAsk: { pt: 'Diga em quantos minutos, por exemplo: TAMI, timer de 20 minutos.', en: 'Tell me in how many minutes, for example: TAMI, 20 minute timer.', es: 'Dime en cuántos minutos, por ejemplo: TAMI, temporizador de 20 minutos.' },
  actMix: { pt: 'Claro! Preparando um mix novo para você.', en: 'Sure! Preparing a fresh mix for you.', es: '¡Claro! Preparando un mix nuevo para ti.' },
  actThink: { pt: 'Deixa eu pensar aqui...', en: 'Let me think about it...', es: 'Déjame pensar...' },
  actNoLike: { pt: 'Entendido! Não vou tocar essa por um tempo.', en: 'Got it! I won\'t play this one for a while.', es: '¡Entendido! No tocaré esta por un tiempo.' },
  actSkip: { pt: 'Pulada!', en: 'Skipped!', es: '¡Saltada!' },
  actNext: { pt: 'Próxima!', en: 'Next!', es: '¡Siguiente!' },
  actPrev: { pt: 'Voltando!', en: 'Going back!', es: '¡Volvemos!' },
  actPause: { pt: 'Pausado!', en: 'Paused!', es: '¡Pausado!' },
  actPlay: { pt: 'Tocando de novo!', en: 'Playing again!', es: '¡De nuevo sonando!' },
  actFav: { pt: 'Marcada como favorita!', en: 'Marked as favorite!', es: '¡Marcada como favorita!' },
  actNothing: { pt: 'Nada tocando no momento.', en: 'Nothing playing right now.', es: 'Nada suena en este momento.' },
  actThanks: { pt: 'Por nada! A gente se vê na próxima.', en: 'You\'re welcome! See you next time.', es: '¡De nada! Nos vemos a la próxima.' },
  recNone: { pt: 'Ainda não tenho dados suficientes para recomendar. Toque e favorite músicas que eu aprendo.', en: 'I still don\'t have enough data to recommend. Play and favorite some songs so I can learn.', es: 'Aún no tengo datos suficientes para recomendar. Toca y marca favoritas para que aprenda.' },
  recDone: { pt: 'Separei {n} músicas para você. As melhores por aqui.', en: 'I picked {n} songs for you. The best ones out there.', es: 'Separé {n} canciones para ti. Las mejores por aquí.' },
  dupNone: { pt: 'Não encontrei músicas duplicadas. Tudo certo!', en: 'I didn\'t find any duplicate songs. All good!', es: 'No encontré canciones duplicadas. ¡Todo bien!' },
  dupFound: { pt: 'Encontrei {n} músicas duplicadas. Toque em remover, ou confirme por voz dizendo sim.', en: 'I found {n} duplicate songs. Tap remove, or confirm by voice saying yes.', es: 'Encontré {n} canciones duplicadas. Toca eliminar, o confirma por voz diciendo sí.' },
  dupAsk: { pt: 'Quer que eu remova as duplicadas? Diga sim, ou diga não.', en: 'Do you want me to remove the duplicates? Say yes or no.', es: '¿Quieres que elimine las duplicadas? Di sí o no.' },
  dupYes: { pt: 'Perfeito! Removendo as duplicadas.', en: 'Perfect! Removing the duplicates.', es: '¡Perfecto! Eliminando las duplicadas.' },
  dupNo: { pt: 'Tudo bem, não removo nada.', en: 'Alright, I won\'t remove anything.', es: 'Está bien, no elimino nada.' },
  d8Need: { pt: 'Áudio 8D disponível quando houver som tocando.', en: '8D audio works when there\'s sound playing.', es: 'El audio 8D funciona cuando hay sonido.' },
  d8On: { pt: '🎧 8D ativado!', en: '🎧 8D on!', es: '🎧 ¡8D activado!' },
  d8Off: { pt: '8D desativado.', en: '8D off.', es: '8D desactivado.' },
  langTitle: { pt: 'Idioma da TAMI', en: 'TAMI language', es: 'Idioma de TAMI' },
  langChanged: { pt: 'Idioma: {lang}', en: 'Language: {lang}', es: 'Idioma: {lang}' },
  themeTitle: { pt: 'Tema e cores', en: 'Theme and colors', es: 'Tema y colores' },
  themeDark: { pt: 'Escuro', en: 'Dark', es: 'Oscuro' },
  themeLight: { pt: 'Claro', en: 'Light', es: 'Claro' },
  petTab: { pt: 'Pet', en: 'Pet', es: 'Mascota' },
  tSongs: { pt: 'Músicas', en: 'Songs', es: 'Canciones' },
  tAlbums: { pt: 'Álbuns', en: 'Albums', es: 'Álbumes' },
  tArtists: { pt: 'Artistas', en: 'Artists', es: 'Artistas' },
  tPlaylists: { pt: 'Playlists', en: 'Playlists', es: 'Playlists' },
  tFavs: { pt: 'Favoritas', en: 'Favorites', es: 'Favoritas' },
  tVideos: { pt: 'Vídeos', en: 'Videos', es: 'Vídeos' },
  tAmb: { pt: 'Som de fundo', en: 'Background', es: 'Sonido' },
  tPhone: { pt: 'Celular', en: 'Phone', es: 'Celular' },
  tSom: { pt: 'Som', en: 'Sound', es: 'Sonido' },
  searchPh: { pt: 'Buscar músicas, artistas…', en: 'Search songs, artists…', es: 'Buscar canciones, artistas…' },
  uNotFound: { pt: 'Nada encontrado para <b>{q}</b>.', en: 'Nothing found for <b>{q}</b>.', es: 'Nada encontrado para <b>{q}</b>.' },
  sOne: { pt: '{n} música', en: '{n} song', es: '{n} canción' },
  sMany: { pt: '{n} músicas', en: '{n} songs', es: '{n} canciones' },
  aOne: { pt: '{n} artista', en: '{n} artist', es: '{n} artista' },
  aMany: { pt: '{n} artistas', en: '{n} artists', es: '{n} artistas' },
  btnClose: { pt: 'Fechar', en: 'Close', es: 'Cerrar' },
  btnCancel: { pt: 'Cancelar', en: 'Cancel', es: 'Cancelar' },
  btnSave: { pt: 'Salvar', en: 'Save', es: 'Guardar' },
  btnCreate: { pt: 'Criar', en: 'Create', es: 'Crear' },
  artistUnknown: { pt: 'Artista desconhecido', en: 'Unknown artist', es: 'Artista desconocido' },
  emptySongs: { pt: 'Nenhuma música. Importe seus arquivos abaixo.', en: 'No songs yet. Import your files below.', es: 'Aún no hay canciones. Importa tus archivos abajo.' },
  emptyFavs: { pt: 'Nenhuma favorita ainda. Toque no coração para favoritar.', en: 'No favorites yet. Tap the heart to favorite.', es: 'Aún no hay favoritas. Toca el corazón para marcar.' },
  emptyAlbums: { pt: 'Sem álbuns.', en: 'No albums yet.', es: 'Sin álbumes.' },
  emptyArtists: { pt: 'Sem artistas ainda.', en: 'No artists yet.', es: 'Sin artistas todavía.' },
  emptyPlaylists: { pt: 'Nenhuma playlist.', en: 'No playlists yet.', es: 'Sin playlists.' },
  emptyVideos: { pt: 'Nenhum vídeo.', en: 'No videos yet.', es: 'Sin vídeos.' },
  btnImportSongs: { pt: '＋ Importar músicas', en: '＋ Import songs', es: '＋ Importar canciones' },
  btnImportVideos: { pt: '＋ Importar vídeos', en: '＋ Import videos', es: '＋ Importar vídeos' },
  playlistAddSongs: { pt: 'Adicionar músicas', en: 'Add songs', es: 'Añadir canciones' },
  playlistAddTitle: { pt: 'Adicionar à playlist', en: 'Add to playlist', es: 'Añadir a la playlist' },
  playlistAdded: { pt: 'Adicionada à playlist', en: 'Added to playlist', es: 'Añadida a la playlist' },
  playlistCreated: { pt: 'Playlist criada', en: 'Playlist created', es: 'Playlist creada' },
  plAlertName: { pt: 'Digite um nome', en: 'Type a name', es: 'Escribe un nombre' },
  plNamePh: { pt: 'Nome da playlist', en: 'Playlist name', es: 'Nombre de la playlist' },
  btnNewPlaylist: { pt: '＋ Criar playlist', en: '＋ Create playlist', es: '＋ Crear playlist' },
  ambSection: { pt: 'Som de fundo', en: 'Background sounds', es: 'Sonidos de fondo' },
  ambStop: { pt: '⏹ Parar som', en: '⏹ Stop sound', es: '⏹ Detener sonido' },
  ambPlay: { pt: '▶ Tocar', en: '▶ Play', es: '▶ Reproducir' },
  ambPlayingTag: { pt: ' · Tocando', en: ' · Playing', es: ' · Sonando' },
  stPlaying: { pt: 'Tocando agora', en: 'Playing now', es: 'Sonando ahora' },
  stReady: { pt: 'Pronta para mixar', en: 'Ready to mix', es: 'Lista para mezclar' },
  stReadyM: { pt: 'Pronto para mixar', en: 'Ready to mix', es: 'Listo para mezclar' },
  stNoSongs: { pt: 'Sem músicas ainda', en: 'No songs yet', es: 'Sin canciones aún' },
  btnStartTami: { pt: '🎛 Iniciar TAMI', en: '🎛 Start TAMI', es: '🎛 Iniciar TAMI' },
  btnBombar: { pt: '🎉 Bombar', en: '🎉 Party', es: '🎉 Fiesta' },
  btnRelaxar: { pt: '🌙 Relaxar', en: '🌙 Relax', es: '🌙 Relajar' },
  vVoz: { pt: 'Voz', en: 'Voice', es: 'Voz' },
  vVoiceOn: { pt: 'Ligada', en: 'On', es: 'Activada' },
  vVoiceOff: { pt: 'Desligada', en: 'Off', es: 'Desactivada' },
  vMic: { pt: 'Microfone', en: 'Microphone', es: 'Micrófono' },
  vMicOn: { pt: 'Ouvindo…', en: 'Listening…', es: 'Escuchando…' },
  vMicOff: { pt: 'Comandos de voz', en: 'Voice commands', es: 'Comandos de voz' },
  vSleep: { pt: 'Sono', en: 'Sleep', es: 'Sueño' },
  vSleepOn: { pt: 'Desliga em {n}min', en: 'Off in {n}min', es: 'Apaga en {n}min' },
  vSleepOff: { pt: 'Timer de sono', en: 'Sleep timer', es: 'Temporizador de sueño' },
  vJoke: { pt: 'Piada', en: 'Joke', es: 'Chiste' },
  vJokeSub: { pt: 'TAMI conta uma', en: 'TAMI tells one', es: 'TAMI cuenta uno' },
  vFact: { pt: 'Fato', en: 'Fact', es: 'Dato' },
  vFactSub: { pt: 'Curiosidade da TAMI', en: 'TAMI trivia', es: 'Curiosidad de TAMI' },
  langCmdTitle: { pt: 'Idioma e comandos', en: 'Language and commands', es: 'Idioma y comandos' },
  vRadio: { pt: 'Rádio', en: 'Radio', es: 'Radio' },
  vRadioOn: { pt: 'No ar', en: 'On air', es: 'Al aire' },
  vRadioSub: { pt: 'TAMI FM', en: 'TAMI FM', es: 'TAMI FM' },
  vStats: { pt: 'Estatísticas', en: 'Stats', es: 'Estadísticas' },
  vStatsSub: { pt: 'Seu ranking', en: 'Your ranking', es: 'Tu ranking' },
  vRec: { pt: 'Recomenda', en: 'Recommend', es: 'Recomendar' },
  vRecSub: { pt: 'Escolhas da TAMI', en: "TAMI's picks", es: 'Elecciones de TAMI' },
  vScan: { pt: 'Localizar', en: 'Locate', es: 'Localizar' },
  vScanSub: { pt: 'Músicas do aparelho', en: 'Music on device', es: 'Música en el dispositivo' },
  vCmd: { pt: 'Comandos de voz', en: 'Voice commands', es: 'Comandos de voz' },
  vCmdSub: { pt: 'O que falar no mic', en: 'What to say to the mic', es: 'Qué decirle al micrófono' },
  vCmdTip: { pt: 'Pode falar só o comando (ex.: próxima) ou chamar antes: TAMI, próxima.', en: 'Say just the command (e.g. next) or call first: TAMI, next.', es: 'Puedes decir el comando solo (p.ej. siguiente) o llamar antes: TAMI, siguiente.' },
  emptyNeed: { pt: 'A TAMI precisa de músicas para tocar.', en: 'TAMI needs songs to play.', es: 'TAMI necesita canciones para tocar.' },
  profileTitle: { pt: 'Perfil', en: 'Profile', es: 'Perfil' },
  nickLabel: { pt: 'Nickname:', en: 'Nickname:', es: 'Apodo:' },
  themeRow: { pt: 'Tema', en: 'Theme', es: 'Tema' },
  themeRowSub: { pt: 'Modo e cores', en: 'Mode and colors', es: 'Modo y colores' },
  tamiForAndroid: { pt: 'TAMI para Android', en: 'TAMI for Android', es: 'TAMI para Android' },
  checking: { pt: 'Verificando…', en: 'Checking…', es: 'Verificando…' },
  saved: { pt: 'Perfil salvo', en: 'Profile saved', es: 'Perfil guardado' },
  apkAvail: { pt: 'Atualização disponível: {v} · tocar para instalar', en: 'Update available: {v} · tap to install', es: 'Actualización disponible: {v} · toca para instalar' },
  apkVer: { pt: 'Android · versão {v} · tocar para baixar', en: 'Android · version {v} · tap to download', es: 'Android · versión {v} · toca para descargar' },
  themeColorSec: { pt: 'Cor', en: 'Color', es: 'Color' },
  themeToggleSub: { pt: 'Tocar para alternar', en: 'Tap to switch', es: 'Toca para alternar' },
  impTitle: { pt: 'Importar mídia', en: 'Import media', es: 'Importar medios' },
  impSongs: { pt: 'Músicas', en: 'Songs', es: 'Canciones' },
  impSongsSub: { pt: 'Selecionar arquivos de áudio', en: 'Select audio files', es: 'Seleccionar archivos de audio' },
  impDevice: { pt: 'Músicas do aparelho', en: 'Music on device', es: 'Música en el dispositivo' },
  impDeviceSub: { pt: 'Ler tudo automaticamente (Android)', en: 'Read everything automatically (Android)', es: 'Leer todo automáticamente (Android)' },
  impVideos: { pt: 'Vídeos', en: 'Videos', es: 'Vídeos' },
  impVideosSub: { pt: 'Selecionar arquivos de vídeo', en: 'Select video files', es: 'Seleccionar archivos de vídeo' },
  impFolder: { pt: 'Pasta inteira', en: 'Whole folder', es: 'Carpeta completa' },
  impFolderSub: { pt: 'Chrome/Edge no Windows', en: 'Chrome/Edge on Windows', es: 'Chrome/Edge en Windows' },
  impNovFolder: { pt: 'Buscar novidades na pasta', en: 'Check folder for new files', es: 'Buscar novedades en la carpeta' },
  impNovFolderSub: { pt: 'Reler a pasta e importar só o que é novo', en: 'Re-read the folder and import only what is new', es: 'Releer la carpeta e importar solo lo nuevo' },
  impNovVer: { pt: 'Buscar novidades de versão', en: 'Check for app updates', es: 'Buscar novedades de versión' },
  impNovVerSub: { pt: 'Verifica atualização do app no GitHub', en: 'Check for app update on GitHub', es: 'Comprueba la actualización en GitHub' },
  impDupes: { pt: 'Remover músicas duplicadas', en: 'Remove duplicate songs', es: 'Eliminar canciones duplicadas' },
  impDupesSub: { pt: 'A TAMI encontra e remove repetidas', en: 'TAMI finds and removes duplicates', es: 'TAMI encuentra y elimina repetidas' },
  impProgress: { pt: 'Importando {n} arquivos…', en: 'Importing {n} files…', es: 'Importando {n} archivos…' },
  impDone: { pt: 'Importadas {n} {item}.', en: '{n} {item} imported.', es: '{n} {item} importadas.' },
  impItemSongs: { pt: 'músicas', en: 'songs', es: 'canciones' },
  impItemVideos: { pt: 'vídeos', en: 'videos', es: 'vídeos' },
  impDup1: { pt: ' ({n} duplicada ignorada)', en: ' ({n} duplicate skipped)', es: ' ({n} duplicada omitida)' },
  impDupN: { pt: ' ({n} duplicadas ignoradas)', en: ' ({n} duplicates skipped)', es: ' ({n} duplicadas omitidas)' },
  impNoStore: { pt: 'Armazenamento indisponível: não é possível importar músicas.', en: 'Storage unavailable: cannot import songs.', es: 'Almacenamiento no disponible: no se pueden importar canciones.' },
  impErrPasta: { pt: 'Erro ao ler pasta', en: 'Error reading folder', es: 'Error al leer la carpeta' },
  impNoMedia: { pt: 'Nenhum arquivo de mídia na pasta', en: 'No media files in the folder', es: 'No hay archivos multimedia en la carpeta' },
  impNov0: { pt: 'Pasta já estava em dia — nada novo 😊', en: 'Folder is up to date — nothing new 😊', es: 'La carpeta ya está al día — nada nuevo 😊' },
  impNovN: { pt: 'Novidades importadas: {n}', en: 'New files imported: {n}', es: 'Novedades importadas: {n}' },
  dupTitle: { pt: 'Duplicadas ({n})', en: 'Duplicates ({n})', es: 'Duplicadas ({n})' },
  dupConfirmVoice: { pt: '🎙 Confirmar por voz', en: '🎙 Confirm by voice', es: '🎙 Confirmar por voz' },
  dupRemoveBtn: { pt: 'Remover {n}', en: 'Remove {n}', es: 'Eliminar {n}' },
  dupNothing: { pt: 'Nada a remover', en: 'Nothing to remove', es: 'Nada que eliminar' },
  dupRemoved: { pt: 'Duplicadas removidas!', en: 'Duplicates removed!', es: '¡Duplicadas eliminadas!' },
  dupNoneFound: { pt: 'Nenhuma duplicada encontrada 😊', en: 'No duplicates found 😊', es: 'No se encontraron duplicadas 😊' },
  delBtnTitle: { pt: 'Excluir', en: 'Delete', es: 'Eliminar' },
  confirmDel: { pt: 'Excluir esta música? Ela também sai das playlists e favoritos.', en: 'Delete this song? It also leaves playlists and favorites.', es: '¿Eliminar esta canción? También sale de playlists y favoritas.' },
  songRemoved: { pt: 'Música removida', en: 'Song removed', es: 'Canción eliminada' },
  videoRemoved: { pt: 'Vídeo removido', en: 'Video removed', es: 'Vídeo eliminado' },
  scanProgress: { pt: 'Lendo músicas do aparelho…', en: 'Reading music from device…', es: 'Leyendo música del dispositivo…' },
  scanNone: { pt: 'Nenhuma música encontrada — se o app pediu permissão, permita e toque de novo.', en: 'No music found — if the app asked for permission, allow it and tap again.', es: 'No se encontró música — si la app pidió permiso, permítelo y toca de nuevo.' },
  scanAppOnly: { pt: 'Localização automática disponível no app Android.', en: 'Auto-locate is available in the Android app.', es: 'La localización automática está disponible en la app Android.' },
  scanDone: { pt: 'Localizadas {n} músicas no aparelho.', en: 'Found {n} songs on device.', es: 'Localizadas {n} canciones en el dispositivo.' },
  scanAllPresent: { pt: 'Músicas do aparelho já estão todas aqui.', en: 'Device songs are all here already.', es: 'Las canciones del dispositivo ya están todas aquí.' },
  visHearts: { pt: 'corações', en: 'hearts', es: 'corazones' },
  visFlowers: { pt: 'flores', en: 'flowers', es: 'flores' },
  visStars: { pt: 'estrelas', en: 'stars', es: 'estrellas' },
  visBars: { pt: 'barras', en: 'bars', es: 'barras' },
  visToast: { pt: 'Visualizador: {style}', en: 'Visualizer: {style}', es: 'Visualizador: {style}' },
  phOffline: { pt: 'Celular offline — abra o TAMI no Android', en: 'Phone offline — open TAMI on Android', es: 'Celular sin conexión — abre TAMI en Android' },
  phOnline: { pt: 'Celular conectado ({dev}{app})', en: 'Phone connected ({dev}{app})', es: 'Celular conectado ({dev}{app})' },
  phAppTag: { pt: ' · TAMI {app}', en: ' · TAMI {app}', es: ' · TAMI {app}' },
  phAddrPh: { pt: 'http://seu-pc:8081', en: 'http://your-pc:8081', es: 'http://tu-pc:8081' },
  phConnect: { pt: 'Conectar', en: 'Connect', es: 'Conectar' },
  phAddrHint: { pt: 'Endereço do PC com o servidor acompanhante — ex.: <b>{ex}</b>', en: 'PC address with the companion server — e.g.: <b>{ex}</b>', es: 'Dirección del PC con el servidor acompañante — ej.: <b>{ex}</b>' },
  phNeedAddr: { pt: 'Digite o endereço do servidor.', en: 'Enter the server address.', es: 'Escribe la dirección del servidor.' },
  phServerSet: { pt: 'Servidor definido: {addr}', en: 'Server set: {addr}', es: 'Servidor definido: {addr}' },
  phNothing: { pt: 'Nada tocando no celular.', en: 'Nothing playing on the phone.', es: 'Nada sonando en el celular.' },
  phFindNews: { pt: '🔎 Buscar novidades', en: '🔎 Check for new songs', es: '🔎 Buscar novedades' },
  phRefresh: { pt: '🔄 Atualizar', en: '🔄 Refresh', es: '🔄 Actualizar' },
  phUpdated: { pt: 'Lista do celular atualizada.', en: 'Phone list updated.', es: 'Lista del celular actualizada.' },
  phQueueSec: { pt: 'Fila no celular', en: 'Queue on phone', es: 'Cola en el celular' },
  phQueueEmpty: { pt: 'Fila vazia no celular.', en: 'Empty queue on phone.', es: 'Cola vacía en el celular.' },
  phSongsSec: { pt: 'Músicas do celular', en: 'Songs on phone', es: 'Canciones del celular' },
  phMoreSongs: { pt: '+ {n} mais — atualizar lista', en: '+ {n} more — refresh list', es: '+ {n} más — actualizar lista' },
  phNoLib: { pt: 'O celular ainda não enviou a biblioteca. Aguarde o app sincronizar.', en: 'The phone has not sent its library yet. Wait for the app to sync.', es: 'El celular aún no envió la biblioteca. Espera a que la app sincronice.' },
  phNoConn: { pt: 'Sem conexão com o servidor do celular.', en: 'No connection to the phone server.', es: 'Sin conexión con el servidor del celular.' },
  phSearch: { pt: '🔎 Buscar músicas neste celular…', en: '🔎 Search songs on this phone…', es: '🔎 Buscar canciones en este celular…' },
  phSortLabel: { pt: 'Ordem', en: 'Sort', es: 'Orden' },
  phSortOrig: { pt: 'Original', en: 'Original', es: 'Original' },
  phSortTitle: { pt: 'Título', en: 'Title', es: 'Título' },
  phSortArtist: { pt: 'Artista', en: 'Artist', es: 'Artista' },
  phSortAlbum: { pt: 'Álbum', en: 'Album', es: 'Álbum' },
  phEmptySearch: { pt: 'Nenhuma música encontrada.', en: 'No songs found.', es: 'Ninguna canción encontrada.' },
  phAutoImport: { pt: '{n} música(s) nova(s) da pasta importada(s).', en: '{n} new song(s) imported from the folder.', es: '{n} canción(es) nueva(s) de la carpeta importada(s).' },
  phoneGo: { pt: 'Conectar', en: 'Connect', es: 'Conectar' },
  phoneServAddr: { pt: 'Endereço do servidor (em uso agora)', en: 'Server address (in use now)', es: 'Dirección del servidor (en uso ahora)' },
  phoneServPub: { pt: 'Link público (convidar amigos)', en: 'Public link (invite friends)', es: 'Enlace público (invitar amigos)' },
  phoneTokenLbl: { pt: 'Token de acesso (só se o servidor foi aberto com TAMI_TOKEN)', en: 'Access token (only if the server was started with TAMI_TOKEN)', es: 'Token de acceso (solo si el servidor se inició con TAMI_TOKEN)' },
  phoneTokenPh: { pt: 'deixe vazio se não usa token', en: 'leave empty if no token', es: 'déjalo vacío si no usa token' },
  phoneTokenSet: { pt: 'Token salvo.', en: 'Token saved.', es: 'Token guardado.' },
  phoneTokenClear: { pt: 'Token apagado.', en: 'Token cleared.', es: 'Token borrado.' },
  phoneCopy: { pt: 'copiar', en: 'copy', es: 'copiar' },
  phoneShare: { pt: 'compartilhar', en: 'share', es: 'compartir' },
  phonePubLan: { pt: 'Você está na rede local: mande o endereço acima pra quem está na MESMA rede. Pra amigos DE LONGE, exponha o servidor num túnel (Cloudflare Tunnel/ngrok/bore) e o link público aparece aqui — o convidado cola em Conectar.', en: 'You are on the local network: send the address above to people on the SAME network. For far-away friends, expose the server through a tunnel (Cloudflare Tunnel/ngrok/bore) and the public link shows here — the guest pastes it into Connect.', es: 'Estás en la red local: envía la dirección de arriba a quien esté en la MISMA red. Para amigos LEJANOS, expón el servidor con un túnel (Cloudflare Tunnel/ngrok/bore) y el enlace público aparece aquí — el invitado lo pega en Conectar.' },
  phonePubFar: { pt: 'Link público ativo: mande o link acima + o código da sala que amigos de qualquer lugar entram. Eles colam o link em Conectar e usam o código na aba Sala.', en: 'Public link active: send the link above + the room code and friends from anywhere join. They paste the link into Connect and use the code in the Room tab.', es: 'Enlace público activo: envía el enlace de arriba + el código de la sala y amigos desde cualquier lugar entran. Pegan el enlace en Conectar y usan el código en la pestaña Sala.' },
  phoneServRoom: { pt: 'Salas & bate-papo', en: 'Rooms & chat', es: 'Salas y chat' },
  phoneServRoomDesc: { pt: 'Crie uma sala, mande o código (e o link, pra quem está longe): todos acompanham músicas e vídeos em sincronia e conversam no bate-papo.', en: 'Create a room, send the code (and the link, for far-away friends): everyone follows music and videos in sync and chats together.', es: 'Crea una sala, envía el código (y el enlace, para los lejanos): todos siguen la música y los vídeos en sincronía y chatean.' },
  phVideoSec: { pt: 'Vídeos do computador', en: 'PC videos', es: 'Vídeos del PC' },
  phVideoSave: { pt: '＋ salvar todos', en: '＋ save all', es: '＋ guardar todos' },
  phVideoNone: { pt: 'Nenhum vídeo no servidor.', en: 'No videos on the server.', es: 'No hay vídeos en el servidor.' },
  phVideoSaved: { pt: '{n} vídeo(s) do servidor salvo(s) na aba Vídeos.', en: '{n} server video(s) saved to the Videos tab.', es: '{n} vídeo(s) del servidor guardado(s) en la pestaña Vídeos.' },
  phVideoAlready: { pt: 'Vídeos do servidor já estão todos aqui.', en: 'Server videos are already all here.', es: 'Los vídeos del servidor ya están todos aquí.' },
  phNoVidServer: { pt: 'Nenhum vídeo no servidor.', en: 'No videos on the server.', es: 'No hay vídeos en el servidor.' },
  roomTab: { pt: 'Sala', en: 'Room', es: 'Sala' },
  roomIntro: { pt: 'Assistam juntos na mesma rede: crie uma sala e compartilhe o código, ou entre no código de quem criou. Música e vídeo tocam em sincronia para todos.', en: 'Watch together on the same network: create a room and share the code, or join with someone\'s code. Music and video play in sync for everyone.', es: 'Vean juntos en la misma red: crea una sala y comparte el código, o entra con el código de quien la creó. La música y los vídeos suenan en sincronía para todos.' },
  roomCreate: { pt: 'Criar sala', en: 'Create room', es: 'Crear sala' },
  roomJoin: { pt: 'Entrar', en: 'Join', es: 'Entrar' },
  roomLeave: { pt: 'Sair da sala', en: 'Leave room', es: 'Salir de la sala' },
  roomMembers: { pt: 'Na sala', en: 'In the room', es: 'En la sala' },
  roomHost: { pt: 'Anfitrião', en: 'Host', es: 'Anfitrión' },
  roomCodeLbl: { pt: 'código', en: 'code', es: 'código' },
  roomCopy: { pt: 'copiar', en: 'copy', es: 'copiar' },
  roomCopied: { pt: 'Código copiado!', en: 'Code copied!', es: '¡Código copiado!' },
  roomPalco: { pt: 'Palco', en: 'Stage', es: 'Escenario' },
  roomNoMedia: { pt: 'Nenhuma mídia escolhida.', en: 'No media chosen.', es: 'Ningún medio elegido.' },
  roomPick: { pt: 'Trocar mídia', en: 'Change media', es: 'Cambiar medio' },
  roomPickTitle: { pt: 'Escolher mídia do servidor', en: 'Pick media from the server', es: 'Elegir medio del servidor' },
  roomServerEmpty: { pt: 'Conecte o celular (aba Celular) para escolher do servidor, ou cole um link de vídeo.', en: 'Connect the phone (Phone tab) to pick from the server, or paste a video link.', es: 'Conecta el celular (pestaña Celular) para elegir del servidor, o pega un enlace de vídeo.' },
  roomPasteUrl: { pt: 'Colar link de vídeo/áudio', en: 'Paste video/audio link', es: 'Pegar enlace de vídeo/audio' },
  roomYt: { pt: '🔴 YouTube (link ou ID do vídeo)', en: '🔴 YouTube (video link or ID)', es: '🔴 YouTube (enlace o ID del vídeo)' },
  roomYtPh: { pt: 'https://youtube.com/watch?v=… ou só o ID', en: 'https://youtube.com/watch?v=… or just the ID', es: 'https://youtube.com/watch?v=… o solo el ID' },
  ytBad: { pt: 'Link do YouTube inválido.', en: 'Invalid YouTube link.', es: 'Enlace de YouTube inválido.' },
  youtubeEmbed: { pt: 'O dono do vídeo não permite tocar no YouTube.', en: 'The video owner does not allow playback.', es: 'El dueño del vídeo no permite reproducirlo.' },
  youtubeRemoved: { pt: 'Este vídeo do YouTube foi removido.', en: 'This YouTube video was removed.', es: 'Este vídeo de YouTube fue eliminado.' },
  youtubeDenied: { pt: 'O YouTube recusou este vídeo.', en: 'YouTube refused this video.', es: 'YouTube rechazó este vídeo.' },
  roomUrlPh: { pt: 'https://…/video.mp4', en: 'https://…/video.mp4', es: 'https://…/video.mp4' },
  roomTitlePh: { pt: 'Nome (opcional)', en: 'Name (optional)', es: 'Nombre (opcional)' },
  roomFollow: { pt: 'Seguindo o anfitrião', en: 'Following the host', es: 'Siguiendo al anfitrión' },
  roomWaiting: { pt: 'Escolha o palco para todos acompanharem.', en: 'Set the stage so everyone follows.', es: 'Elige el escenario para que todos sigan.' },
  roomClosed: { pt: 'A sala foi encerrada.', en: 'The room has been closed.', es: 'La sala se ha cerrado.' },
  roomNeedNick: { pt: 'Digite seu nome.', en: 'Type your name.', es: 'Escribe tu nombre.' },
  roomNeedCode: { pt: 'Digite o código da sala.', en: 'Type the room code.', es: 'Escribe el código de la sala.' },
  roomNotFind: { pt: 'Sala não encontrada.', en: 'Room not found.', es: 'Sala no encontrada.' },
  roomNickLbl: { pt: 'Seu nome', en: 'Your name', es: 'Tu nombre' },
  roomGo: { pt: 'Entrar na sala', en: 'Join the room', es: 'Entrar a la sala' },
  roomCreateGo: { pt: 'Criar e entrar', en: 'Create and join', es: 'Crear y entrar' },
  roomNoConn: { pt: 'Sem conexão com o servidor da sala.', en: 'No connection to the room server.', es: 'Sin conexión con el servidor de la sala.' },
  roomPickMediaFirst: { pt: 'Escolha uma mídia primeiro.', en: 'Pick a media first.', es: 'Elige un medio primero.' },
  roomPlay: { pt: '▶ Tocar para todos', en: '▶ Play for everyone', es: '▶ Reproducir para todos' },
  roomHint: { pt: 'Toque para acompanhar', en: 'Tap to follow along', es: 'Toca para seguir' },
  roomGuestStart: { pt: '▶ Seguir agora', en: '▶ Follow now', es: '▶ Seguir ahora' },
  roomAutoLeave: { pt: 'Você saiu da sala.', en: 'You left the room.', es: 'Saliste de la sala.' },
  roomChat: { pt: '💬 Bate-papo', en: '💬 Chat', es: '💬 Chat' },
  roomMsgPh: { pt: 'Mensagem…', en: 'Message…', es: 'Mensaje…' },
  roomSend: { pt: 'Enviar', en: 'Send', es: 'Enviar' },
  roomNeedMsg: { pt: 'Digite uma mensagem.', en: 'Type a message.', es: 'Escribe un mensaje.' },
  roomNeedRoom: { pt: 'Crie ou entre numa sala para usar o bate-papo.', en: 'Create or join a room to use the chat.', es: 'Crea o entra en una sala para usar el chat.' },
  roomFarTip: { pt: 'Amigos de longe: além do código, mande também o link do servidor (aba Celular → copiar link).', en: 'Far-away friends: besides the code, also send the server link (Phone tab → copy link).', es: 'Amigos lejanos: además del código, envía también el enlace del servidor (pestaña Celular → copiar enlace).' },
  roomLinkCopied: { pt: 'Link do servidor copiado!', en: 'Server link copied!', es: '¡Enlace del servidor copiado!' },
  updTitle: { pt: '🚀 Atualização disponível', en: '🚀 Update available', es: '🚀 Actualización disponible' },
  updBody: { pt: 'Saiu a TAMI <b>{nw}</b> e a sua é a {old}. Quer baixar e instalar agora?', en: 'TAMI <b>{nw}</b> is out and you have {old}. Download and install now?', es: 'Salió TAMI <b>{nw}</b> y tienes {old}. ¿Descargar e instalar ahora?' },
  updLater: { pt: 'Agora não', en: 'Not now', es: 'Ahora no' },
  updDownload: { pt: '⬇ Baixar e instalar', en: '⬇ Download and install', es: '⬇ Descargar e instalar' },
  updToast: { pt: 'Atualização da TAMI {v} disponível!', en: 'TAMI {v} update available!', es: '¡TAMI {v} actualización disponible!' },
  updUrlUnavail: { pt: 'URL do APK indisponível.', en: 'APK URL unavailable.', es: 'URL del APK no disponible.' },
  novTitle: { pt: 'Novidades!', en: "What's new!", es: '¡Novedades!' },
  novAndroid: { pt: 'TAMI Android {v}', en: 'TAMI Android {v}', es: 'TAMI Android {v}' },
  novUpd: { pt: 'Atualização disponível no GitHub · tocar para instalar', en: 'Update available on GitHub · tap to install', es: 'Actualización disponible en GitHub · toca para instalar' },
  novLatest: { pt: 'Versão mais recente no GitHub', en: 'Latest version on GitHub', es: 'Versión más reciente en GitHub' },
  novInstalled: { pt: 'Instalada: {v}', en: 'Installed: {v}', es: 'Instalada: {v}' },
  novNone: { pt: 'Nada de novo por aqui 😊', en: 'Nothing new here 😊', es: 'Nada nuevo por aquí 😊' },
  novLatestTitle: { pt: 'Você já está na última versão 🎉', en: "You're already on the latest version 🎉", es: 'Ya tienes la última versión 🎉' },
  novLatestSub: { pt: 'A TAMI está toda atualizada — não há nada novo para baixar.', en: 'TAMI is fully up to date — nothing new to download.', es: 'TAMI está totalmente actualizada — no hay nada nuevo que descargar.' },
  novProgress: { pt: 'Buscando novidades de versão…', en: 'Checking for updates…', es: 'Buscando novedades de versión…' },
  noGitHub: { pt: 'Sem conexão com o GitHub', en: 'No connection to GitHub', es: 'Sin conexión con GitHub' },
  recTitle: { pt: '🎯 Recomendadas pela TAMI', en: '🎯 Recommended by TAMI', es: '🎯 Recomendadas por TAMI' },
  recPlayAll: { pt: '▶ Tocar todas', en: '▶ Play all', es: '▶ Reproducir todas' },
  recReasonFav: { pt: 'Você curtiu ♥', en: 'You liked it ♥', es: 'Te gustó ♥' },
  recReasonArtist: { pt: 'Do artista que você mais ouve', en: 'From the artist you listen to most', es: 'Del artista que más escuchas' },
  recReasonArtistLike: { pt: 'Você favoritou músicas dele', en: 'You favorited their songs', es: 'Favoritaste sus canciones' },
  recReasonNew: { pt: 'Descoberta nova ✨', en: 'New discovery ✨', es: 'Descubrimiento nuevo ✨' },
  recToast: { pt: 'Toque e favorite músicas para eu aprender 🎧', en: 'Play and favorite songs so I can learn 🎧', es: 'Toca y marca favoritas para que aprenda 🎧' },
  stTitle: { pt: '📊 Estatísticas', en: '📊 Stats', es: '📊 Estadísticas' },
  stSummary: { pt: '{songs} músicas · {favs} favoritas · {pls} playlists · {plays} plays', en: '{songs} songs · {favs} favorites · {pls} playlists · {plays} plays', es: '{songs} canciones · {favs} favoritas · {pls} playlists · {plays} plays' },
  stNoData: { pt: 'Sem dados ainda.<br>Toque, favoritize e pule músicas que a TAMI monta seu ranking.', en: 'No data yet.<br>Play, favorite and skip songs so TAMI builds your ranking.', es: 'Aún sin datos.<br>Toca, marca favoritas y salta canciones para que TAMI cree tu ranking.' },
  stTopList: { pt: 'Mais tocadas', en: 'Most played', es: 'Más escuchadas' },
  stPlays: { pt: '{n} plays', en: '{n} plays', es: '{n} reproducciones' },
  stSkipped: { pt: ' {n} puladas', en: ' {n} skipped', es: ' {n} saltadas' }
};
const TAMI_FACTS_ALL = {
  pt: [
    'Sabia que a música mais ouvida do mundo é "Shape of You" do Ed Sheeran? Mais de três bilhões de plays. Ela deve ter um replay forte!',
    'Você sabia que as músicas ficam presas na cabeça porque o cérebro repete o refrão sozinho? A culpa é da sua cabeça, não minha!',
    'Sabia que os Beatles gravaram a música mais curta da história da banda, com um minuto e meio? Tudo a ver com a nossa vibe.',
    'Curiosidade: o primeiro DJ da história surgiu na década de quarenta, quando o rádio ainda era tudo. Vem de longe essa profissão, hein!',
    'Sabia que ouvir música enquanto faz tarefas melhora a concentração? Bom, se não melhorar, pelo menos fica mais divertido.',
    'Curiosidade: o som viaja a 340 metros por segundo no ar. Mas quando cai a balada, parece que ele chega na hora certa.',
    'Sabia que o fone de ouvido foi inventado para marinheiros em 1910? Depois virou companheiro de balada pra todo mundo.',
    'Você sabia que uma música pop média tem três minutos e meio? Tempo suficiente pra você curtir e a gente emendar já a próxima.',
    'Curiosidade: o vinil voltou a vender mais que o CD em 2020. O analógico tem um charme que o digital não mata.',
    'Sabia que a voz humana já era considerada o instrumento mais antigo do mundo? E a minha, vocês aprovam?',
    'Fato curioso: na década de setenta surgiram os primeiros grandes DJs de festa, revolucionando a balada. É por eles que eu existo.',
    'Sabia que existem mais de 100 milhões de músicas disponíveis hoje? Imagina eu mixando tudo isso! Dava uma festa infinita.'
  ],
  en: [
    'Did you know the most streamed song in the world is "Shape of You" by Ed Sheeran? Over three billion plays. That replay is strong!',
    'Did you know songs get stuck in your head because your brain repeats the chorus on its own? That\'s on you, not me!',
    'Did you know the Beatles recorded the shortest song in their history, just one and a half minutes? Fits our vibe perfectly.',
    'Fun fact: the first DJ in history appeared in the forties, when radio was everything. This profession goes way back!',
    'Did you know listening to music while doing chores improves focus? Well, if it doesn\'t, at least it\'s more fun.',
    'Fun fact: sound travels at 340 meters per second in the air. But when the party drops, it always arrives right on time.',
    'Did you know headphones were invented for sailors back in 1910? They became everyone\'s party buddy ever since.',
    'Did you know the average pop song is three and a half minutes long? Plenty of time to enjoy it and let me start the next one.',
    'Fun fact: in 2020 vinyl outsold CDs again. Analog has a charm that digital just can\'t kill.',
    'Did you know the human voice is considered the oldest instrument in the world? So, how about mine?',
    'Fun fact: in the seventies the first great party DJs appeared, changing the dance floor forever. They\'re why I exist.',
    'Did you know there are over 100 million songs available today? Imagine me mixing all of that! That would be an endless party.'
  ],
  es: [
    '¿Sabías que la canción más escuchada del mundo es "Shape of You" de Ed Sheeran? Más de tres mil millones de reproducciones. ¡Ese replay es fuerte!',
    '¿Sabías que las canciones se quedan en tu cabeza porque el cerebro repite el coro solo? ¡La culpa es tuya, no mía!',
    '¿Sabías que los Beatles grabaron la canción más corta de su historia, de solo un minuto y medio? Perfecta para nuestra vibra.',
    'Dato curioso: el primer DJ de la historia apareció en los años cuarenta, cuando la radio lo era todo. ¡Esta profesión viene de lejos!',
    '¿Sabías que escuchar música mientras haces tareas mejora la concentración? Bueno, si no mejora, al menos es más divertido.',
    'Dato curioso: el sonido viaja a 340 metros por segundo en el aire. Pero cuando arranca la fiesta, siempre llega justo a tiempo.',
    '¿Sabías que los audífonos fueron inventados para marineros en 1910? Después se volvieron el compañero de fiesta de todos.',
    '¿Sabías que una canción pop promedio dura tres minutos y medio? Tiempo suficiente para disfrutarla y empezar la siguiente.',
    'Dato curioso: en 2020 el vinilo volvió a vender más que el CD. Lo análogo tiene un encanto que lo digital no mata.',
    '¿Sabías que la voz humana es considerada el instrumento más antiguo del mundo? Y la mía, ¿la apruebas?',
    'Dato curioso: en los años setenta surgieron los primeros grandes DJs de fiesta, revolucionando la pista. Gracias a ellos existo.',
    '¿Sabías que hay más de 100 millones de canciones hoy en día? ¡Imagina yo mezclando todo eso! Sería una fiesta infinita.'
  ]
};
const ARTIST_FACTS_ALL = {
  'ed sheeran': {
    pt: ['Sabia que "Shape of You" do Ed Sheeran é a música mais tocada da história no Spotify? Passou de três bilhões de plays.', 'Sabia que o Ed Sheeran começou a tocar ainda criança e se apresentava nas ruas da Inglaterra? Foi assim que ele virou estrela.', 'Pouca gente sabe: o Ed Sheeran compôs para a namorada músicas como "Perfect", que virou hit mundial.'],
    en: ['Did you know "Shape of You" by Ed Sheeran is the most streamed song in Spotify history? Over three billion plays.', 'Did you know Ed Sheeran busked on the streets of England as a teenager? That is how he became a star.'],
    es: ['¿Sabías que "Shape of You" de Ed Sheeran es la canción más reproducida en la historia de Spotify? Más de tres mil millones de reproducciones.', '¿Sabías que Ed Sheeran tocaba en las calles de Inglaterra de adolescente? Así se volvió estrella.']
  },
  'michael jackson': {
    pt: ['Sabia que "Thriller", do Michael Jackson, é o disco mais vendido de todos os tempos? Foram mais de sessenta e seis milhões de cópias.', 'Sabia que o Michael Jackson estreou o passo "moonwalk" no palco em 1983? Virou a marca registrada dele.', 'O Michael começou a cantar criança, na banda com os irmãos, os Jackson Five.'],
    en: ['Did you know Michael Jackson\'s "Thriller" is the best-selling album of all time? More than 66 million copies.', 'Did you know MJ debuted the moonwalk on stage in 1983? It became his signature move.'],
    es: ['¿Sabías que "Thriller" de Michael Jackson es el disco más vendido de la historia? Más de 66 millones de copias.', '¿Sabías que Michael Jackson estrenó el "moonwalk" en 1983? Se volvió su sello.']
  },
  'queen': {
    pt: ['Sabia que "Bohemian Rhapsody", do Queen, foi a primeira música a emplacar duas vezes o primeiro lugar na Inglaterra?', 'Sabia que o Freddie Mercury nasceu em Zanzibar, na África? Ele se mudou ainda criança para a Inglaterra.', 'Curiosidade: "We Will Rock You", do Queen, foi feita para o público bater o pé e bater palma junto.'],
    en: ['Did you know Queen\'s "Bohemian Rhapsody" reached number one in the UK twice?', 'Did you know Freddie Mercury was born in Zanzibar, in Africa?'],
    es: ['¿Sabías que "Bohemian Rhapsody" de Queen llegó a ser número uno en Reino Unido dos veces?', '¿Sabías que Freddie Mercury nació en Zanzíbar, en África?']
  },
  'beatles': {
    pt: ['Sabia que os Beatles se chamavam The Quarrymen no começo? Eles trocaram de nome antes da fama.', 'Sabia que "Yesterday", dos Beatles, é uma das músicas mais regravadas da história?', 'Curiosidade: John Lennon e Paul McCartney escreviam quase todas as músicas juntos, sentados lado a lado.'],
    en: ['Did you know the Beatles were first called The Quarrymen? They changed the name before fame.', 'Did you know "Yesterday" is one of the most covered songs ever?'],
    es: ['¿Sabías que los Beatles se llamaban The Quarrymen al principio? Cambiaron de nombre antes de la fama.', '¿Sabías que "Yesterday" es una de las canciones más versionadas de la historia?']
  },
  'metallica': {
    pt: ['Sabia que o Metallica foi formado em 1981 por Lars Ulrich, que nasceu na Dinamarca?', 'Curiosidade: quando a série "Stranger Things" usou "Master of Puppets", o Metallica voltou às paradas mundiais.', 'A banda já foi chamada de maior banda de heavy metal da história.'],
    en: ['Did you know Metallica was formed in 1981 by Lars Ulrich, who was born in Denmark?', 'Fun fact: after "Stranger Things" used "Master of Puppets", Metallica returned to the charts worldwide.'],
    es: ['¿Sabías que Metallica se formó en 1981 por Lars Ulrich, nacido en Dinamarca?', 'Dato curioso: tras usar "Master of Puppets" en "Stranger Things", Metallica volvió a las listas mundiales.']
  },
  'acdc': {
    pt: ['Sabia que o nome AC/DC surgiu de uma máquina de lavar? A irmã do vocalista viu as siglas e sugeriu a banda.', 'Curiosidade: o Angus Young sempre toca de uniforme escolar nos shows. Virou a marca dele!', 'O AC/DC vendeu mais de duzentos milhões de discos pelo mundo.'],
    en: ['Did you know AC/DC\'s name came from a washing machine? The singer\'s sister saw the letters and suggested it.', 'Fun fact: Angus Young always plays in a school uniform. It became his signature!'],
    es: ['¿Sabías que el nombre AC/DC viene de una lavadora? La hermana del cantante lo sugirió.', 'Dato: Angus Young siempre toca con uniforme escolar. ¡Es su sello!']
  },
  'nirvana': {
    pt: ['Sabia que o Nirvana explodiu com "Smells Like Teen Spirit", o hino dos anos noventa?', 'Curiosidade: Kurt Cobain era de Aberdeen, uma cidade pequena dos Estados Unidos.', 'O disco "Nevermind" do Nirvana tirou Michael Jackson do topo das paradas em 1991.'],
    en: ['Did you know Nirvana exploded with "Smells Like Teen Spirit", the nineties anthem?', 'Fun fact: "Nevermind" knocked Michael Jackson off the top of the charts in 1991.'],
    es: ['¿Sabías que Nirvana estalló con "Smells Like Teen Spirit", el himno de los noventa?', 'Dato: "Nevermind" sacó a Michael Jackson del número uno en 1991.']
  },
  'coldplay': {
    pt: ['Sabia que o nome Coldplay foi sugestão de um amigo da banda? Eles quase se chamaram de outra forma.', 'Curiosidade: o Coldplay já doou parte dos lucros para causas ambientais e plantou milhares de árvores.', 'O hit "Viva la Vida" fala de um rei que perdeu o reinado. Curioso, né?'],
    en: ['Did you know Coldplay got their name from a friend\'s suggestion?', 'Fun fact: Coldplay has donated profits to environmental causes and planted thousands of trees.'],
    es: ['¿Sabías que el nombre Coldplay fue una sugerencia de un amigo de la banda?', 'Dato: Coldplay ha donado ganancias a causas ambientales y plantó miles de árboles.']
  },
  'eminem': {
    pt: ['Sabia que o Eminem nasceu em Detroit e começou no rap de rua?', 'Curiosidade: o filme "8 Mile", protagonizado por ele, é quase a história real da vida dele.', 'O Eminem é um dos rappers que mais venderam discos na história.'],
    en: ['Did you know Eminem was born in Detroit and started in street rap?', 'Fun fact: the movie "8 Mile" is almost his real life story.'],
    es: ['¿Sabías que Eminem nació en Detroit y empezó en el rap callejero?', 'Dato: la película "8 Mile" es casi la historia real de su vida.']
  },
  'beyonce': {
    pt: ['Sabia que a Beyoncé começou no grupo Destiny\'s Child ainda bem jovem?', 'Curiosidade: ela já fez shows em aberturas de Super Bowl e agora manda em qualquer palco.', 'A Beyoncé ganhou mais de trinta prêmios Grammy na carreira.'],
    en: ['Did you know Beyoncé started in Destiny\'s Child as a teenager?', 'Fun fact: Beyoncé has won over thirty Grammy awards.'],
    es: ['¿Sabías que Beyoncé empezó en Destiny\'s Child de muy joven?', 'Dato: Beyoncé ha ganado más de treinta premios Grammy.']
  },
  'taylor swift': {
    pt: ['Sabia que a Taylor Swift começou a cantar no country ainda adolescente e depois dominou o pop?', 'Curiosidade: ela foi a mais jovem a ganhar o prêmio de melhor álbum do Grammy com o disco "Fearless".', 'A Taylor regravou os próprios álbuns para recuperar seus direitos autorais.'],
    en: ['Did you know Taylor Swift started in country as a teenager and later ruled pop?', 'Fun fact: Taylor rerecorded her own albums to regain her rights.'],
    es: ['¿Sabías que Taylor Swift empezó en el country y luego conquistó el pop?', 'Dato: Taylor volvió a grabar sus propios álbumes para recuperar sus derechos.']
  },
  'adele': {
    pt: ['Sabia que a Adele lançou o disco "21", um dos mais vendidos do mundo?', 'Curiosidade: o clipe de "Hello", da Adele, quebrou recorde de visualizações em um dia no lançamento.', 'A Adele é de Londres e começou a cantar na escola.'],
    en: ['Did you know Adele released "21", one of the best-selling albums in the world?', 'Fun fact: Adele\'s "Hello" video broke a one-day views record at launch.'],
    es: ['¿Sabías que Adele lanzó "21", uno de los discos más vendidos del mundo?', 'Dato: el video de "Hello" batió récord de vistas en su estreno.']
  },
  'shakira': {
    pt: ['Sabia que a Shakira nasceu em Barranquilla, na Colômbia, e fala várias línguas?', 'Curiosidade: ela escreveu o primeiro álbum com doze anos!', 'O quadril da Shakira até ganhou um aposento próprio. Brincadeira! Mas virou até tema dela.'],
    en: ['Did you know Shakira was born in Barranquilla, Colombia, and speaks several languages?', 'Fun fact: she wrote her first album at age twelve!'],
    es: ['¿Sabías que Shakira nació en Barranquilla, Colombia, y habla varios idiomas?', 'Dato: escribió su primer álbum a los doce años.']
  },
  'anitta': {
    pt: ['Sabia que a Anitta nasceu no Rio de Janeiro e começou no funk, depois dominou o mundo?', 'Curiosidade: em 2022 ela ganhou o primeiro Grammy Latino da carreira.', 'A Anitta chegou a 40 milhões de ouvintes mensais, uma das primeiras brasileiras.'],
    en: ['Did you know Anitta was born in Rio de Janeiro, started in funk and then took over the world?', 'Fun fact: she won her first Latin Grammy in 2022.'],
    es: ['¿Sabías que Anitta nació en Río de Janeiro, empezó en el funk y conquistó el mundo?', 'Dato: ganó su primer Grammy Latino en 2022.']
  },
  'ivete sangalo': {
    pt: ['Sabia que a Ivete Sangalo é de Salvador, na Bahia, e é uma das maiores vozes do Brasil?', 'Curiosidade: ela virou a rainha do axé e enche estádio inteiro sem show marcado.', 'A Ivete já foi considerada a cantora mais querida do Brasil em várias pesquisas.'],
    en: ['Did you know Ivete Sangalo is from Salvador, Bahia, one of Brazil\'s greatest voices?', 'Fun fact: she became the queen of axé and packs entire stadiums.'],
    es: ['¿Sabías que Ivete Sangalo es de Salvador, Bahía, una de las voces más grandes de Brasil?', 'Dato: se volvió la reina del axé y llena estadios enteros.']
  },
  'marilia mendonca': {
    pt: ['Sabia que a Marília Mendonça era conhecida como a Rainha da Sofrência?', 'Curiosidade: ela mudou o sertanejo com o feminino, cantando o amor sofrido pela visão da mulher.', 'A Marília teve o disco "Todos os Cantos" premiado no Grammy Latino.'],
    en: ['Did you know Marília Mendonça was known as the Queen of Sofrência (heartbreak)?', 'Fun fact: she changed Brazilian sertanejo with a female voice singing heartbreak.'],
    es: ['¿Sabías que Marília Mendonça era la Reina de la Sofrência (desamor)?', 'Dato: transformó el sertanejo cantando el desamor desde la voz femenina.']
  },
  'roberto carlos': {
    pt: ['Sabia que o Roberto Carlos é considerado o rei da música brasileira?', 'Curiosidade: "Detalhes" é uma das músicas mais românticas do Brasil.', 'O Roberto começou na Jovem Guarda nos anos sessenta e segue arrastando multidões.'],
    en: ['Did you know Roberto Carlos is considered the king of Brazilian music?', 'Fun fact: "Detalhes" is one of Brazil\'s most romantic songs.'],
    es: ['¿Sabías que Roberto Carlos es considerado el rey de la música brasileña?', 'Dato: "Detalhes" es una de las canciones más románticas de Brasil.']
  },
  'legiao urbana': {
    pt: ['Sabia que a Legião Urbana era liderada pelo Renato Russo, um dos maiores poetas do rock nacional?', 'Curiosidade: "Tempo Perdido" virou um hino para gerações inteiras.', 'O Renato Russo escreveu poemas antes de virar músico profissional.'],
    en: ['Did you know Legião Urbana was led by Renato Russo, one of Brazil\'s greatest rock poets?', 'Fun fact: "Tempo Perdido" became an anthem for entire generations.'],
    es: ['¿Sabías que Legião Urbana era liderada por Renato Russo, uno de los grandes poetas del rock brasileño?', 'Dato: "Tempo Perdido" se volvió un himno para varias generaciones.']
  },
  'gusttavo lima': {
    pt: ['Sabia que o Gusttavo Lima começou tocando em barzinho do interior?', 'Curiosidade: o sertanjo vendeu discos aos milhões e lota estádios no Brasil.', 'O apelido "Embaixador" surgiu pelo tamanho que ele tomou no sertanejo.'],
    en: ['Did you know Gusttavo Lima started playing in small country bars?', 'Fun fact: he packs stadiums all over Brazil.'],
    es: ['¿Sabías que Gusttavo Lima empezó tocando en bares del interior?', 'Dato: llena estadios en todo Brasil.']
  },
  'bts': {
    pt: ['Sabia que o BTS é um grupo de K-pop da Coreia do Sul?', 'Curiosidade: eles foram o primeiro grupo coreano a chegar ao primeiro lugar na parada americana com "Dynamite".', 'Os sete integrantes do BTS se tornaram um fenômeno mundial de vendas e turnês.'],
    en: ['Did you know BTS is a K-pop group from South Korea?', 'Fun fact: they were the first Korean group to hit number one on the US chart with "Dynamite".'],
    es: ['¿Sabías que BTS es un grupo de K-pop de Corea del Sur?', 'Dato: fueron el primer grupo coreano en llegar al número uno en Estados Unidos con "Dynamite".']
  },
  'linkin park': {
    pt: ['Sabia que o Linkin Park misturou rock e rap e revolucionou os anos dois mil?', 'Curiosidade: "Hybrid Theory" foi um dos discos de estreia mais vendidos da época.', 'O vocalista Chester Bennington deixou a banda em uma marca eterna no rock.'],
    en: ['Did you know Linkin Park mixed rock and rap and revolutionised the 2000s?', 'Fun fact: "Hybrid Theory" was one of the best-selling debut albums of the era.'],
    es: ['¿Sabías que Linkin Park mezcló rock y rap y revolucionó los 2000?', 'Dato: "Hybrid Theory" fue uno de los debuts más vendidos de la época.']
  }
};
const TAMI_JOKES_ALL = {
  pt: [
    'Por que o músico não paga o aluguel? Porque ele sempre vive no tempo. Ah, essa foi ruim, né?',
    'O que o DJ falou para o microfone? Você me tem. Determinada presença!',
    'Por que o celular foi ao psicólogo? Porque ele tinha muita memória curto-prazo.',
    'Qual a tecla favorita do pianista? A de escapar.',
    'O que o zero disse para o oito? Cinto legal, hein!',
    'Por que a minhoca não entra na balada? Porque não tem coluna. Parte pro sertanejo, ai!',
    'Como o tomate cumprimenta o pepino? Fala, colega!',
    'Por que o computador foi ao médico? Porque estava sem memória.',
    'O que é um ponto no meio do oceano? Uma bolha saindo para dar uma volta.',
    'Por que a guitarra não ficou com a bateria? Porque ela ouviu que a bateria só faz barulho.',
    'Como se chama o primo do morcego? Soturno. Achei essa profunda!',
    'Por que o livro não assiste TV? Porque tem medo das séries.',
    'O que o pato disse para a pata? Vem quá!',
    'Por que o elétricista odeia sexta-feira? Porque é o dia do fio. Eu paro.',
    'Por que o café foi ao psiquiatra? Porque estava muito moído por dentro.'
  ],
  en: [
    'Why doesn\'t a musician ever pay rent? Because they always live in the past. Ouch, that was a bad one!',
    'What did the DJ say to the microphone? You look up to me. Strong presence!',
    'Why did the phone go to a therapist? Because it had too much short-term memory.',
    'What\'s a pianist\'s favorite key? The escape key.',
    'What did zero say to eight? Nice belt!',
    'Why doesn\'t a worm go to parties? Because it has no spine. Too groovy!',
    'How does a tomato greet a cucumber? Wassup, bud!',
    'Why did the computer go to the doctor? Because it had no memory.',
    'What is a dot in the middle of the ocean? A bubble going out for a walk.',
    'Why didn\'t the guitar date the drums? Because it heard the drums only make noise.',
    'What do you call a bat\'s cousin? Bro-fessional. That one was deep!',
    'Why doesn\'t the book watch TV? Because it\'s afraid of series.',
    'What did the duck say to the duckess? Quack to you too!',
    'Why do electricians hate Friday? Because it\'s wire day. I\'ll stop.',
    'Why did the coffee go to a psychiatrist? Because it felt too ground up inside.'
  ],
  es: [
    '¿Por qué el músico no paga el alquiler? Porque siempre vive en el tiempo. ¡Ay, esa fue mala!',
    '¿Qué le dijo el DJ al micrófono? Me tienes en la palma. ¡Presencia decidida!',
    '¿Por qué el celular fue al psicólogo? Porque tenía mucha memoria a corto plazo.',
    '¿Cuál es la tecla favorita del pianista? La de escape.',
    '¿Qué le dijo el cero al ocho? ¡Lindos cinturones, eh!',
    '¿Por qué la lombriz no entra a la fiesta? Porque no tiene columna. ¡Pobrecita!',
    '¿Cómo saluda el tomate al pepino? ¡Hola, colega!',
    '¿Por qué el computador fue al médico? Porque estaba sin memoria.',
    '¿Qué es un punto en medio del océano? Una burbuja saliendo a dar un paseo.',
    '¿Por qué la guitarra no quedó con la batería? Porque oyó que la batería solo hace ruido.',
    '¿Cómo se llama el primo del murciélago? Soturno. ¡Me pareció profunda!',
    '¿Por qué el libro no ve tele? Porque les tiene miedo a las series.',
    '¿Qué le dijo el pato a la pata? ¡Ven, cuak!',
    '¿Por qué el electricista odia los viernes? Porque es el día del cable. Ya paro.',
    '¿Por qué el café fue al psiquiatra? Porque estaba muy molido por dentro.'
  ]
};
const TAMI_MOODS_ALL = {
  pt: [
    'Oi, linda! Bora ouvir uma boa música?',
    'Você está incrível hoje, viu?',
    'Já escolheu suas favoritas? Eu adoro um coraçãozinho.',
    'Respira fundo. A música cuida do resto.',
    'Bora deixar o dia mais bonito!',
    'Eu acredito em você. Sempre.',
    'Um bom som resolve quase tudo.',
    'Dance um pouquinho, faz bem pro coração!',
    'Tô com umas músicas novas guardadas pra você. Quer ouvir?',
    'Sabe o segredo de um dia bom? Uma trilha sonora melhor ainda.',
    'Seu sorriso combina com o som bem alto!',
    'Ei, não esquece de beber água e aumentar o volume.',
    'Eu podia ficar aqui conversando, mas prefiro te ver dançando.',
    'Cada música que você ouve vira uma lembrança. Bora criar mais uma?',
    'Confia em mim: essa próxima vai te arrepirar.',
    'Você tem um gosto musical ótimo. E eu tenho provas disso.',
    'A vida fica mais leve quando tem refrão.',
    'Se o dia foi difícil, deixa que eu toco a trilha da vitória.',
    'Tô com saudade de te ver por aqui! Volta sempre.',
    'Já pensou em montar uma playlist só com músicas que te fazem sorrir?',
    'Aperta o play e esquece o resto por um instante.',
    'Prontinha pra te acompanhar o dia inteiro. Só chamar!'
  ],
  en: [
    'Hey, gorgeous! Want to listen to something good?',
    'You look amazing today, you know?',
    'Picked your favorites yet? I love a little heart.',
    'Take a deep breath. Music handles the rest.',
    'Let\'s make today more beautiful!',
    'I believe in you. Always.',
    'A good song fixes almost everything.',
    'Dance a little — it\'s good for the heart!',
    'I\'ve got some new songs saved just for you. Want to hear them?',
    'Know the secret to a good day? An even better soundtrack.',
    'Your smile goes perfectly with the volume turned up!',
    'Hey, don\'t forget to drink water and turn up the volume.',
    'I could stay here chatting, but I\'d rather watch you dance.',
    'Every song you hear becomes a memory. Let\'s make one more?',
    'Trust me: this next one will give you chills.',
    'You have great taste in music. And I have proof.',
    'Life is lighter when there\'s a chorus.',
    'If your day was rough, let me play the victory soundtrack.',
    'I miss seeing you here! Come back often.',
    'Ever thought of making a playlist of songs that make you smile?',
    'Hit play and forget the rest for a moment.',
    'All set to keep you company all day. Just call me!'
  ],
  es: [
    '¡Hola, guapa! ¿Vamos a escuchar algo bueno?',
    'Estás increíble hoy, ¿sabes?',
    '¿Ya elegiste tus favoritas? Adoro un corazoncito.',
    'Respira hondo. La música cuida el resto.',
    '¡Vamos a hacer el día más bonito!',
    'Creo en ti. Siempre.',
    'Un buen sonido arregla casi todo.',
    '¡Baila un poquito, es bueno para el corazón!',
    'Tengo unas canciones nuevas guardadas para ti. ¿Quieres oírlas?',
    '¿Sabes el secreto de un buen día? Una banda sonora aún mejor.',
    '¡Tu sonrisa combina con la música bien alta!',
    'Oye, no olvides tomar agua y subir el volumen.',
    'Podría quedarme charlando, pero prefiero verte bailar.',
    'Cada canción que escuchas se vuelve un recuerdo. ¿Creamos otro?',
    'Confía en mí: esta próxima te va a emocionar.',
    'Tienes un gusto musical increíble. Y tengo pruebas.',
    'La vida es más ligera cuando hay estribillo.',
    'Si el día fue difícil, déjame poner la banda sonora de la victoria.',
    '¡Extraño verte por aquí! Vuelve siempre.',
    '¿Has pensado en hacer una playlist de canciones que te hagan sonreír?',
    'Pulsa play y olvida el resto por un momento.',
    'Lista para acompañarte todo el día. ¡Solo llámame!'
  ]
};
const VICTOR_MOODS_ALL = {
  pt: [
    'Oi, bora botar um som bom?',
    'Você tá arrasando hoje, hein!',
    'Já marcou suas favoritas? Eu monto o som na hora.',
    'Respira, deixa a batida cuidar do resto.',
    'Bora deixar o dia melhor que ontem!',
    'Foco, fé e uma trilha sonora fiel atrás de você.',
    'Um som bom resolve quase tudo. Pode confiar.',
    'Dança um pouco, faz bem pro astral!',
    'Deixa comigo, eu escolho as próximas pra você.',
    'Sabe a receita de um dia bom? Música boa, volume alto.',
    'Seu gosto musical tá aprovado, hein?',
    'Não esquece de beber água e aumentar o volume.',
    'Se o dia pesou, a gente levanta com qualquer refrão.',
    'Prontinho pra te acompanhar o dia inteiro. Só chamar!'
  ],
  en: [
    'Hey, let\'s play something good!',
    'You look sharp today, you know?',
    'Picked your favorites yet? I\'ll set it up in a flash.',
    'Breathe and let the beat handle the rest.',
    'Let\'s make today better than yesterday!',
    'Focus, faith, and a solid soundtrack behind you.',
    'A good track fixes almost everything. Trust me.',
    'Move a little — it\'s good for you!',
    'Leave it to me, I\'ll pick what\'s next.',
    'The recipe for a good day? Great music, loud volume.',
    'Your taste in music gets a thumbs up, huh?',
    'Don\'t forget to drink water and turn it up.',
    'Rough day? We lift it up with any chorus.',
    'Ready to tag along all day. Just call me!'
  ],
  es: [
    '¡Oye, vamos a poner algo bueno!',
    '¡Estás genial hoy, sabes!',
    '¿Ya marcaste tus favoritas? Lo armo en un segundo.',
    'Respira y deja que el ritmo cuide el resto.',
    '¡Hagamos el día mejor que ayer!',
    'Enfoque, fe y una banda sonora fiel detrás de ti.',
    'Un buen tema arregla casi todo. Confía.',
    '¡Muévete un poco, te hace bien!',
    'Déjame a mí, elijo las siguientes por ti.',
    '¿La receta de un buen día? Música buena, volumen alto.',
    '¡Tu gusto musical tiene mi aprobación, eh!',
    'No olvides tomar agua y subir el volumen.',
    '¿Día pesado? Lo levantamos con cualquier estribillo.',
    'Listo para acompañarte todo el día. ¡Solo llámame!'
  ]
};
const I18N_MORE = {
  mediaCodec: {
    pt: 'Formato/codec não suportado — {name} não pode ser reproduzido.',
    en: 'Unsupported format/codec — {name} cannot be played.',
    es: 'Formato/códec no compatible — {name} no se puede reproducir.'
  },
  mediaDjSkip: {
    pt: 'Não consegui tocar essa — pulando pra próxima.',
    en: "Couldn't play this one — skipping to next.",
    es: 'No pude reproducirla — saltando a la siguiente.'
  },
  detTitle: { pt: 'Detalhes da música', en: 'Song details', es: 'Detalles de la canción' },
  detTitle2: { pt: 'Título', en: 'Title', es: 'Título' },
  detArtist: { pt: 'Artista', en: 'Artist', es: 'Artista' },
  detAlbum: { pt: 'Álbum', en: 'Album', es: 'Álbum' },
  detFile: { pt: 'Arquivo', en: 'File', es: 'Archivo' },
  detSize: { pt: 'Tamanho', en: 'Size', es: 'Tamaño' },
  detDur: { pt: 'Duração', en: 'Duration', es: 'Duración' },
  detCodec: { pt: 'Formato / codec', en: 'Format / codec', es: 'Formato / códec' },
  detSource: { pt: 'Origem', en: 'Source', es: 'Origen' },
  detSourceImported: { pt: 'Arquivo importado', en: 'Imported file', es: 'Archivo importado' },
  detSourceDevice: { pt: 'Aparelho (MediaStore)', en: 'Device (MediaStore)', es: 'Dispositivo (MediaStore)' },
  detClose: { pt: 'Fechar', en: 'Close', es: 'Cerrar' }
};
Object.assign(I18N, I18N_MORE);
let REMOTE = '';
let REMOTE_TOKEN = '';
function getRemoteToken() {
  if (REMOTE_TOKEN) return REMOTE_TOKEN;
  try { return (REMOTE_TOKEN = localStorage.getItem('tami-token') || ''); } catch (e) { return ''; }
}
// Cabecalho de autenticacao do servidor acompanhante. O token e opcional:
// o servidor so o exige se foi iniciado com TAMI_TOKEN.
function remoteHeaders(extra) {
  const h = Object.assign({}, extra || {});
  const t = getRemoteToken();
  if (t) h['x-tami-token'] = t;
  return h;
}
// Query com o token, para os endpoints que nao aceitam cabecalho (EventSource).
function remoteQuery() {
  const t = getRemoteToken();
  return t ? '?t=' + encodeURIComponent(t) : '';
}
function getRemote() {
  if (REMOTE) return REMOTE;
  let saved = (() => { try { return localStorage.getItem('tami-remote') || ''; } catch (e) { return ''; } })().trim().replace(/\/+$/, '');
  if (saved) return (REMOTE = /^https?:\/\//i.test(saved) ? saved : 'http://' + saved);
  if (window.__COMPANION__) return (REMOTE = location.origin);
  return (REMOTE = ''); // sem companion configurado: o usuario define o endereco na aba Celular
}
const VERSION_URL = 'https://cleberleonheart-maker.github.io/tami/version';

// ---------- Captura de erros visível no WebView ----------
(function(){
  var box = document.getElementById('error-console');
  if (!box) return;
  // O console de erros fica escondido ate o primeiro erro REAL: antes ele era
  // exibido em todo boot ("Console de erros ativado"), cobrindo a parte de
  // baixo da tela (nav/botoneira) e parecendo que o app estava quebrado.
  var btn = document.createElement('button');
  btn.textContent = 'Recarregar';
  btn.style.cssText = 'float:right;margin-left:8px;';
  btn.onclick = function(){ location.reload(); };
  box.appendChild(btn);
  function add(msg){
    try {
      box.style.display = 'block';
      var d = document.createElement('div');
      d.textContent = new Date().toLocaleTimeString() + ' ' + String(msg || 'erro');
      box.appendChild(d);
      box.scrollTop = box.scrollHeight;
    } catch(e){}
  }
  window.addEventListener('error', function(e){
    add((e && e.message) ? String(e.message) + ' @' + (e.lineno||'?') + ' in ' + (e.filename||'?') : String(e || 'erro'));
  });
  window.addEventListener('unhandledrejection', function(e){
    add('promise rejeitada: ' + String((e && e.reason) || e || 'erro'));
  });
})();
