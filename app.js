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

// ---------- IndexedDB ----------
function openDB() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open('tami-app', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => {
        const db = req.result;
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
async function ensureDB() {
  if (state.db) return state.db;
  for (let i = 0; i < 3; i++) {
    try {
      const db = await Promise.race([
        openDB(),
        new Promise((r) => setTimeout(() => r(null), 8000))
      ]);
      if (db) { state.db = db; return db; }
    } catch (e) {}
    await new Promise((r) => setTimeout(r, 1500));
  }
  return state.db;
}
function tx(store, mode) { return state.db.transaction(store, mode).objectStore(store); }
// O timeout antigo resolvia com [] (ou "sucesso" mudo) e a biblioteca
// sumia da tela sem erro nenhum. Agora a espera e longa e o erro propaga:
// quem chama decide o que fazer, em vez de fingir que a leitura deu vazio.
function getAll(store) {
  if (!state.db) return Promise.resolve([]);
  return new Promise((res, rej) => {
    let done = false;
    const t = setTimeout(() => {
      if (done) return;
      done = true;
      rej(new Error('getAll timeout: ' + store));
    }, 30000);
    try {
      const r = tx(store).getAll();
      r.onsuccess = () => { if (done) return; done = true; clearTimeout(t); res(r.result || []); };
      r.onerror = () => { if (done) return; done = true; clearTimeout(t); rej(r.error); };
    } catch (e) { if (done) return; done = true; clearTimeout(t); rej(e); }
  });
}
function putKV(k, v) {
  if (!state.db) return Promise.resolve(false);
  return new Promise((res) => {
    let done = false;
    const finish = (ok, err) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      if (!ok) console.warn('putKV falhou: ' + k, err);
      res(ok);
    };
    const t = setTimeout(() => finish(false, new Error('timeout')), 15000);
    try {
      const r = tx('kv', 'readwrite').put(v, k);
      r.onsuccess = () => finish(true);
      r.onerror = () => finish(false, r.error);
    } catch (e) { finish(false, e); }
  });
}
function getKV(k) {
  if (!state.db) return Promise.resolve(undefined);
  return new Promise((res) => {
    let done = false;
    const t = setTimeout(() => {
      if (done) return;
      done = true;
      res(undefined);
    }, 15000);
    try {
      const r = tx('kv').get(k);
      r.onsuccess = () => { if (done) return; done = true; clearTimeout(t); res(r.result); };
      r.onerror = () => { if (done) return; done = true; clearTimeout(t); res(undefined); };
    } catch (e) { if (done) return; done = true; clearTimeout(t); res(undefined); }
  });
}
function persistLastSong() {
  if (!state.db || !state.current) return Promise.resolve();
  let playing = false;
  if (state.codec) {
    try {
      const o = JSON.parse(String(window.TamiNative && window.TamiNative.codecInfo ? window.TamiNative.codecInfo() : '{}') || '{}');
      playing = !!o.playing;
    } catch (e) {}
  } else {
    const el = state.current.type === 'video' ? video : audio;
    playing = !el.paused && !el.ended && !!el.src;
  }
  return putKV('lastSong', { id: state.current.id, playing });
}
function clearStore(store) {
  if (!state.db) return Promise.resolve();
  return new Promise((res, rej) => {
    const t = setTimeout(() => res(), 3000);
    try {
      const r = tx(store, 'readwrite').clear();
      r.onsuccess = () => { clearTimeout(t); res(); };
      r.onerror = () => { clearTimeout(t); rej(r.error); };
    } catch (e) { clearTimeout(t); rej(e); }
  });
}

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

// ---------- Render ----------
const CUTE_ICONS = ['🌸', '💖', '⭐', '🌙', '🦋', '🎀', '🌷', '✨', '🌺', '💫', '🍓', '🌼'];
function seedHash(str) { let h = 0; for (const c of String(str || '?')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function cuteIcon(seed) { return CUTE_ICONS[seedHash(seed) % CUTE_ICONS.length]; }
function renderArt(art, s, size) {
  art.className = 'art ' + (size || '');
  art.textContent = '';
  if (s.coverUrl) {
    const img = document.createElement('img');
    img.src = s.coverUrl;
    art.appendChild(img);
  } else if (s.cover) {
    const img = document.createElement('img');
    img.src = coverUrl(s);
    art.appendChild(img);
  } else {
    const seed = s.album === UNKNOWN ? (s.title || s.artist) : s.album;
    art.textContent = cuteIcon(seed);
    art.classList.add(grad(seedHash(seed) % 5));
  }
}
function renderSongs(list, container, favOnly) {
  container.innerHTML = '';
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">♪</div>${
      favOnly ? 'Nenhuma favorita ainda. Toque no coração para favoritar.' : 'Nenhuma música. Importe seus arquivos abaixo.'
    }<br><button class="btn" onclick="$('fileSongs').click()">＋ Importar músicas</button></div>`;
    return;
  }
  for (const s of list) {
    const row = document.createElement('div');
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
      const cb = e.target.closest('[data-cb]');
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
    let pressTimer = null;
    let longPressed = false;
    function clearPress() { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } }
    function startPress() {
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
    const onBtn = (sel, fn) => {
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
function renderAlbums(container, list) {
  container.innerHTML = '';
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">▣</div>Sem álbuns.<br><button class="btn" onclick="importPrompt(false)">＋ Importar músicas</button></div>`;
    return;
  }
  for (const al of list) {
    const row = document.createElement('div');
    row.className = 'item';
    const any = al.songs[0];
    row.innerHTML = `<div class="art grad-c"></div>
      <div class="mid"><div class="it-title">${esc(al.name)}</div><div class="it-sub">${esc(al.artist)} · ${al.numSongs} ${al.numSongs === 1 ? 'música' : 'músicas'}</div></div>`;
    row.onclick = () => openDetail({ type: 'album', name: al.name, artist: al.artist, songs: al.songs });
    renderArt(row.childNodes[0], any);
    container.appendChild(row);
  }
}
function renderArtists(container) {
  container.innerHTML = '';
  const list = searchQ ? artists.filter((ar) => matched(ar.name)) : artists;
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">◎</div>Sem artistas ainda.</div>`;
    return;
  }
  for (const ar of list) {
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `<div class="art ${grad(ar.name.length)}">${esc(initials(ar.name))}</div>
      <div class="mid"><div class="it-title">${esc(ar.name)}</div><div class="it-sub">${ar.numSongs} ${ar.numSongs === 1 ? 'música' : 'músicas'}</div></div>`;
    row.onclick = () => openDetail({ type: 'artist', name: ar.name, songs: state.songs.filter((s) => s.artist === ar.name) });
    container.appendChild(row);
  }
}
function renderPlaylists(container) {
  container.innerHTML = '';
  const list = searchQ
    ? state.playlists.filter((pl) => {
        const s = state.songs.filter((x) => (pl.songIds || []).includes(x.id));
        return matched(pl.name) || s.some((x) => matched(x.title, x.artist));
      })
    : state.playlists.slice().sort((a, b) => (a.id === 'animes' ? -1 : 0) - (b.id === 'animes' ? -1 : 0));
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">☰</div>Nenhuma playlist.<br><button class="btn" onclick="addPlaylist()">＋ Criar playlist</button></div>`;
    return;
  }
  for (const pl of list) {
    const songs = state.songs.filter((s) => (pl.songIds || []).includes(s.id));
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `<div class="art grad-a">${songs.length}</div>
      <div class="mid"><div class="it-title">${esc(pl.name)}</div><div class="it-sub">${songs.length} ${songs.length === 1 ? 'música' : 'músicas'}</div></div>`;
    row.onclick = () => openDetail({ type: 'playlist', name: pl.name, id: pl.id, songs });
    container.appendChild(row);
  }
}
function renderVideos(container) {
  container.innerHTML = '';
  const list = searchQ ? state.videos.filter((v) => matched(v.title)) : state.videos;
  if (!list.length) {
    if (searchQ) { container.innerHTML = `<div class="empty"><div class="big">?</div>Nada encontrado para <b>${esc(searchQ)}</b>.</div>`; return; }
    container.innerHTML = `<div class="empty"><div class="big">▷</div>Nenhum vídeo.<br><button class="btn" onclick="$('fileVideos').click()">＋ Importar vídeos</button></div>`;
    return;
  }
  for (const v of list) {
    const row = document.createElement('div');
    row.className = 'item';
    const sizeTxt = v.sizeBytes ? (v.sizeBytes / 1048576).toFixed(1) + ' MB' : 'servidor';
    row.innerHTML = `<div class="art grad-c">▷</div>
      <div class="mid"><div class="it-title">${esc(v.title)}</div><div class="it-sub">${fmtTime(v.durationMs)} · ${sizeTxt}</div></div>
      <button class="like" onclick="delVideo('${v.id}')">🗑</button>`;
    row.onclick = () => playVideo(v);
    container.appendChild(row);
  }
}

function renderAll() {
  const songs = searchQ ? state.songs.filter((s) => matched(s.title, s.artist, s.album)) : state.songs;
  renderSongs(songs, $('songs-list'), false);
  if (multiSelect) {
    const list = document.querySelector('.tab.active #songs-list');
    if (list) {
      list.querySelectorAll('.item').forEach((el) => {
        el.classList.add('select-mode');
        const id = el.dataset.songId;
        if (id && selectedIds.has(id)) {
          const cb = el.querySelector('.checkbox'); if (cb) cb.classList.add('checked');
        }
      });
    }
  }
  renderSongs(songs.filter((s) => state.favs.has(s.id)), $('favs-list'), true);
  if (multiSelect) {
    const listFav = document.querySelector('.tab.active #favs-list');
    if (listFav) {
      listFav.querySelectorAll('.item').forEach((el) => {
        el.classList.add('select-mode');
        const id = el.dataset.songId;
        if (id && selectedIds.has(id)) {
          const cb = el.querySelector('.checkbox'); if (cb) cb.classList.add('checked');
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
  if (multiSelect) exitMultiSelect();
  state.tab = tab;
  state.detail = null;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const navEl = $('nav');
  const activeBtn = navEl.querySelector('button.active');
  if (activeBtn) navEl.scrollLeft = Math.max(0, activeBtn.offsetLeft - (navEl.clientWidth - activeBtn.offsetWidth) / 2);
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  $('tab-' + tab).classList.add('active');
  $('search-wrap').classList.toggle('hidden', tab === 'pet');
  if (tab === 'pet') renderPet();
  $('addPlaylistBtn').classList.toggle('hidden', tab !== 'playlists');
  $('back').classList.remove('show');
  updateTitle();
}
let detailBackStack = null;
function openDetail(d) {
  state.detail = d;
  detailBackStack = state.tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
  $('tab-detail').classList.add('active');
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

// ---------- DJ TAMI ----------
const PERSONAS = {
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
function persona() { return PERSONAS[state.persona] || PERSONAS.tami; }
function setPersona(key, speakName) {
  if (!PERSONAS[key]) return;
  state.persona = key;
  try { localStorage.setItem('tami-persona', key); } catch (e) {}
  updateTitle();
  renderUILabels();
  renderVirgin();
  if (window.TamiNative && TamiNative.setPersona) { try { TamiNative.setPersona(key); } catch (e) {} }
  if (speakName && state.djVoice) djSpeak(L('swapTo' + (key === 'victor' ? 'Victor' : 'Tami')), true);
}
function switchPersona() { setPersona(state.persona === 'tami' ? 'victor' : 'tami', true); }
function djPersonaText(text) {
  const p = persona();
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
let djEntered = false, djLearnTimer = 0, djLastId = null, djAnnounced = new Set();
function djLearnGet(id) { return state.learn[id] || { plays: 0, skips: 0, liked: false }; }
function djLearnSet(id, patch) {
  state.learn[id] = Object.assign(djLearnGet(id), patch);
  clearTimeout(djLearnTimer);
  djLearnTimer = setTimeout(() => { if (state.db) putKV('learn', state.learn); }, 400);
}
function djMarkSkip() { if (!state.djMode || !state.current) return; djLearnSet(state.current.id, { skips: djLearnGet(state.current.id).skips + 1 }); }
function djMarkDislike() { if (!state.current) return; djLearnSet(state.current.id, { skips: djLearnGet(state.current.id).skips + 5, liked: false }); }
function pjNext() { if (state.djMode) djMarkSkip(); next(true); }
function djExit() {
  state.djMode = false;
  state.radio = false;
  stopRadioClock();
  if (state.djPrevRepeat !== undefined) { state.repeat = state.djPrevRepeat; state.djPrevRepeat = undefined; }
  $('p-dj').style.color = 'var(--text)';
  renderVirgin();
}

// ---------- Rádio: hora, clima e saudação ----------
let climaCache = null, climaAt = 0;
let radioClockTimer = 0, lastRadioHour = -1;
function periodOfDay() {
  const h = new Date().getHours();
  return h < 12 ? 'day' : h < 18 ? 'after' : 'night';
}
function clockSpeech() {
  const d = new Date();
  const h = d.getHours(), m = d.getMinutes();
  if (state.lang === 'en') return m ? `${h}:${String(m).padStart(2, '0')}` : `${h} o'clock`;
  if (state.lang === 'es') return m ? `${h} y ${m}` : `${h} en punto`;
  return m ? `${h} horas e ${m} minutos` : `${h} horas em ponto`;
}
function perLang(lang) { return state.lang === 'en' ? 'en' : state.lang === 'es' ? (lang === 'es' ? 'es' : 'pt-br') : 'pt-br'; }
async function fetchClima() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch('https://wttr.in/?format=j1&lang=' + perLang('pt-br'), { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    const cc = j && j.current_condition && j.current_condition[0];
    if (!cc) return null;
    const cand = state.lang === 'es' ? cc.lang_es : state.lang === 'en' ? cc.lang_en : cc.lang_pt;
    const desc = (cand && cand[0] && cand[0].value) || (cc.weatherDesc && cc.weatherDesc[0] && cc.weatherDesc[0].value) || '';
    const temp = String(cc.temp_C || '');
    climaCache = { desc, temp };
    climaAt = Date.now();
    return climaCache;
  } catch (e) { return null; }
}
function climaText() {
  if (!climaCache) return '';
  const clean = String(climaCache.desc || '').trim();
  const t = String(climaCache.temp || '').trim();
  if (state.lang === 'en') return [clean, t && `${t} degrees`].filter(Boolean).join(', ');
  if (state.lang === 'es') return [clean, t && `${t} grados`].filter(Boolean).join(', ');
  return [clean, t && `${t} graus`].filter(Boolean).join(', ');
}
async function radioWelcome(prefix) {
  try {
    if (!climaCache || Date.now() - climaAt > 30 * 60 * 1000) {
      await Promise.race([fetchClima(), new Promise((r) => setTimeout(r, 2600))]);
    }
  } catch (e) {}
  if (!state.radio || !state.djMode || !state.djVoice) return;
  const p = periodOfDay();
  const greet = L(p === 'day' ? 'dayGreet' : p === 'after' ? 'afterGreet' : 'nightGreet');
  const starter = L(p === 'day' ? 'dayStart' : p === 'after' ? 'afterStart' : 'nightStart');
  const s = state.current;
  const track = s ? ((s.artist ? s.artist + ', ' : '') + (s.title || '')) : '';
  const clima = climaText() ? ` ${L('weatherIntro', { w: climaText() })}` : '';
  const body = `${greet} ${L('clockIntro', { t: clockSpeech() })}${clima} ${starter} ${track}`.trim();
  djSpeak([prefix, body].filter(Boolean).join(' '));
}
function startRadioClock() {
  clearInterval(radioClockTimer);
  lastRadioHour = new Date().getHours();
  radioClockTimer = setInterval(() => {
    if (!state.radio || !state.djMode || !state.djVoice) return;
    const now = new Date();
    if (now.getMinutes() === 0 && now.getHours() !== lastRadioHour) {
      lastRadioHour = now.getHours();
      radioWelcome();
    }
  }, 30000);
}
function stopRadioClock() {
  clearInterval(radioClockTimer);
  radioClockTimer = 0;
  lastRadioHour = -1;
}
function pickDjVoice(u) {
  const vs = speechSynthesis.getVoices();
  if (!vs.length) return;
  const myLang = (LANG_LOCALES[state.lang] || 'pt-BR').toLowerCase().slice(0, 2);
  const langPref = [myLang, 'pt', 'pt-BR', 'en', 'es'];
  const genderRx = persona().male
    ? /male|masculin|hombre|Man$|\bBoy\b|\bMale\b|Daniel|David|George|Joao|Juan|Mark|Fred|Alex|Ricardo|Tiago|Diego|Carlos|Miguel|Lucas|Google UK English Male|Guy\b/i
    : /female|feminina|femenine|woman|mulher|Paula|Helena|Samantha|Google UK English Female|Karen|Zira/i;
  const pick =
    langPref.map(l => vs.filter(v => (v.lang || '').toLowerCase().startsWith(l.toLowerCase()))
      .find(v => genderRx.test(v.name)))
      .find(Boolean) ||
    langPref.map(l => vs.find(v => (v.lang || '').toLowerCase().startsWith(l.toLowerCase())))
      .find(Boolean) ||
    vs[0];
  if (pick) { u.voice = pick; u.lang = pick.lang; }
}
async function djSpeak(text, noPersona) {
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
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = 1.2; u.rate = 0.95;
    pickDjVoice(u);
    u.onend = () => micBack();
    speechSynthesis.speak(u);
  } catch (e) {}
}
function djWaitVoices() {
  if (!('speechSynthesis' in window) || (speechSynthesis.getVoices && speechSynthesis.getVoices().length)) return Promise.resolve();
  return new Promise((r) => {
    let done = false;
    const fin = () => { if (!done) { done = true; r(); } };
    speechSynthesis.addEventListener('voiceschanged', fin, { once: true });
    setTimeout(fin, 1000);
  });
}
function djVoiceToggle() {
  state.djVoice = !state.djVoice;
  $('p-djvoice').style.color = state.djVoice ? 'var(--primary)' : 'var(--text)';
  if (state.djVoice) djSpeak(L('hiIntro'));
  renderVirgin();
}
const CMDS = {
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
function tamiComandos() {
  const list = $('modal');
  const rows = (CMDS[state.lang] || CMDS.pt).map(([say, doWhat]) =>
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
function tamiLang() {
  const list = $('modal');
  const order = ['pt', 'en', 'es'];
  list.innerHTML = `<h3>🌐 ${djPersonaText(L('langTitle'))}</h3>
    <div class="list" style="padding:0">` +
    order.map((code, i) => `<div class="mrow" onclick="setLang('${code}')">
      <span class="art ${state.lang === code ? 'grad-a' : 'grad-' + 'abcde'[i]}">${LANG_FLAGS[code]}</span>
      <div class="mid"><div class="it-title">${LANG_LABELS[code]}</div><div class="it-sub">${state.lang === code ? '✓' : ''}</div></div>
    </div>`).join('') +
    `</div><div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${L('btnClose')}</button></div>`;
  $('modal-wrap').classList.add('show');
}
function setLang(code) {
  if (!LANG_LOCALES[code]) return;
  state.lang = code;
  try { localStorage.setItem('tami-lang', code); } catch (e) {}
  applyLang();
  const sr = state.sr;
  if (sr) { try { sr.lang = LANG_LOCALES[code]; } catch (e) {} }
  closeModal();
  renderAll();
  updateTitle();
  toast(L('langChanged', { lang: LANG_LABELS[code] }));
  if (state.djMode && state.djVoice) djSpeak(L('hello'));
}
function applyLang() {
  document.documentElement.lang = LANG_LOCALES[state.lang] || 'pt-BR';
  try { if (window.TamiNative && TamiNative.setLang) TamiNative.setLang(state.lang); } catch (e) {}
  renderUILabels();
}
function renderUILabels() {
  document.querySelectorAll('#nav button[data-label]').forEach((b) => {
    const ic = b.querySelector('.ic');
    const icHtml = ic ? ic.outerHTML : '';
    const lbl = b.dataset.label;
    b.innerHTML = icHtml + (lbl === 'TAMI' ? persona().name : L(lbl || ''));
  });
  const s = $('search');
  if (s) s.placeholder = L('searchPh');
  updateTitle();
}
function updateTitle() {
  if (state.detail) { $('title').textContent = state.detail.name || ''; return; }
  const key = { pet: 'petTab', virgin: 'TAMI', songs: 'tSongs', albums: 'tAlbums', artists: 'tArtists', playlists: 'tPlaylists', favs: 'tFavs', videos: 'tVideos', amb: 'tAmb', phone: 'tPhone', room: 'roomTab' }[state.tab];
  $('title').textContent = key === 'TAMI' ? persona().name : L(key);
}
function djAnnounceTrack(s) {
  if (!s) return;
  djSpeak(L('nowPlaying', { track: (s.artist ? s.artist + ', ' : '') + (s.title || '') }));
  const st = djLearnGet(s.id);
  if (state.djMode && Math.random() < 0.4) {
    const comments = [L('cGood'), L('cLike'), L('cMachine'), L('cParty')];
    const pick = state.favs.has(s.id) ? L('cFav') : comments[Math.floor(Math.random() * comments.length)];
    setTimeout(() => { if (state.djMode) djSpeak(pick); }, 2800);
  }
}
function announceNowPlaying(s) {
  if (!s || s.type === 'video' || !state.djVoice) return;
  djSpeak(L('nowPlaying', { track: (s.artist ? s.artist + ', ' : '') + (s.title || '') }));
}
function djEngine(pool) {
  const set = pool.slice();
  if (!set.length) return [];
  const favSet = new Set(Array.from(state.favs));
  const disliked = [];
  const dislikedSet = new Set();
  for (const s of set) if (djLearnGet(s.id).skips >= 3) { disliked.push(s); dislikedSet.add(s.id); }
  const candidatesPool = disliked.length === set.length ? set.slice() : set.filter(s => !dislikedSet.has(s.id));
  const remaining = candidatesPool.slice();
  const out = [];
  const recent = [];
  const cap = 4;
  let guard = 0;
  while (remaining.length && guard < 20000) {
    guard++;
    let pick = null;
    if (favSet.size && Math.random() < 0.45) {
      const fs = remaining.filter(s => favSet.has(s.id) && !recent.includes(s.artist));
      if (fs.length) pick = fs[Math.floor(Math.random() * fs.length)];
    }
    let tries = 0;
    while (!pick && tries++ < 40) {
      const c = remaining[Math.floor(Math.random() * remaining.length)];
      const st = djLearnGet(c.id);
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
function djMix(vibe) {
  let pool = state.songs.filter(s => !s.type || s.type !== 'video');
  if (!pool.length) { toast(L('mixNeed')); return; }
  let msg = L('mixIntro', { n: pool.length });
  if (vibe === 'bombar' || vibe === 'festa') {
    const fav = pool.filter(s => state.favs.has(s.id));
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
function artistFacts(banda) {
  if (!banda) return null;
  try {
    const key = banda.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim();
    for (const k in ARTIST_FACTS_ALL) {
      if (k === key || key.includes(k) || k.includes(key)) {
        const arr = langArr(ARTIST_FACTS_ALL[k]);
        if (arr && arr.length) return arr;
      }
    }
  } catch (e) {}
  return null;
}
async function wikiSummary(term) {
  const lang = lyrTrLang();
  if (!term) return '';
  try {
    const sr = await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=1&srsearch=${encodeURIComponent(term)}`);
    if (!sr.ok) return '';
    const sj = await sr.json();
    const hit = sj && sj.query && sj.query.search && sj.query.search[0];
    if (!hit || !hit.title) return '';
    const sm = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(String(hit.title).replace(/ /g, '_'))}`);
    if (!sm.ok) return '';
    const mj = await sm.json();
    if (!mj || mj.type === 'disambiguation') return '';
    let ex = String(mj.extract || '').replace(/\s+/g, ' ').trim();
    if (!ex) return '';
    if (ex.length > 320) {
      const cut = ex.slice(0, 320);
      const dot = cut.lastIndexOf('. ');
      ex = dot > 80 ? cut.slice(0, dot + 1) : cut + '…';
    }
    return ex;
  } catch (e) { return ''; }
}
async function tamiCuriosidade(opts) {
  const cur = state.current;
  const banda = cur && (cur.artist || cur.album || '').trim();
  const af = artistFacts(banda);
  if (af && af.length) {
    const msg = af[Math.floor(Math.random() * af.length)];
    djSpeak(L('factBand', { band: banda, fact: msg }));
    toast(L('factToast'));
    return true;
  }
  const song = cur && (cur.title || cur.name || '').trim();
  const term = banda || song;
  let wf = '';
  if (term) wf = await wikiSummary(term);
  if (!wf && song && song !== term) wf = await wikiSummary(song);
  if (wf) {
    djSpeak(banda ? L('factBand', { band: banda, fact: wf }) : L('factSong', { song: song || '', fact: wf }));
    toast(L('factToast'));
    return true;
  }
  if (opts && opts.generic) {
    const gf = langArr(TAMI_FACTS_ALL);
    djSpeak(L('factSolo', { fact: gf[Math.floor(Math.random() * gf.length)] }));
    toast(L('factToast'));
    return true;
  }
  return false;
}
function tamiLocutorToggle() {
  state.djLocutor = !state.djLocutor;
  renderVirgin();
  const c = $('p-djvoice');
  if (c) c.style.color = state.djLocutor ? 'var(--primary)' : 'var(--text)';
  djSpeak(state.djLocutor ? L('annOn') : L('annOff'));
  if (state.djLocutor) tamiFactTimerStart(); else tamiFactTimerStop();
}
let tamiFactTimer = null;
function tamiFactTimerStart() {
  tamiFactTimerStop();
  tamiFactTimer = setInterval(() => {
    if (state.djMode && state.djLocutor) tamiCuriosidade();
  }, 5 * 60 * 1000);
  setTimeout(() => { if (state.djLocutor && state.djMode) tamiCuriosidade(); }, 20000);
}
function tamiFactTimerStop() {
  if (tamiFactTimer) { clearInterval(tamiFactTimer); tamiFactTimer = null; }
}
function tamiPiada() {
  const jokes = langArr(TAMI_JOKES_ALL);
  const j = jokes[Math.floor(Math.random() * jokes.length)];
  djSpeak(L('jokeIntro', { joke: j }));
  toast(j);
}
function tamiFato() {
  const facts = langArr(TAMI_FACTS_ALL);
  const f = facts[Math.floor(Math.random() * facts.length)];
  djSpeak(L('factSolo', { fact: f }));
  toast(f);
}
function tamiSleep(min) {
  const cycle = [15, 30, 60, 0];
  const cur = state.sleep || 0;
  let next = 0;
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
function tamiStats() {
  const byId = new Map(state.songs.map((s) => [s.id, s]));
  const entries = Object.keys(state.learn)
    .map((id) => ({ id, ...state.learn[id] }))
    .filter((e) => byId.has(e.id) && ((e.plays || 0) + (e.skips || 0)) > 0);
  entries.sort((a, b) => ((b.plays || 0) + (b.skips || 0) * 2) - ((a.plays || 0) + (a.skips || 0) * 2));
  const totalPlays = entries.reduce((n, e) => n + (e.plays || 0), 0);
  const list = $('modal');
  let html = `<h3>📊 Estatísticas</h3>
    <div class="section">${state.songs.length} músicas · ${state.favs.size} favoritas · ${state.playlists.length} playlists · ${totalPlays} plays</div>`;
  if (!entries.length) {
    html += `<div class="empty"><div class="big">📈</div>Sem dados ainda.<br>Toque, favoritize e pule músicas que a TAMI monta seu ranking.</div>`;
  } else {
    html += `<div class="section">Mais tocadas</div>`;
    for (const e of entries.slice(0, 10)) {
      const s = byId.get(e.id);
      const fav = state.favs.has(e.id) ? '♥ ' : '';
      html += `<div class="item" onclick="closeModal()"><div class="art ${grad(seedHash(e.id) % 5)}">${cuteIcon(s.title)}</div><div class="mid"><div class="it-title">${fav}${esc(s.title)}</div><div class="it-sub">${esc(s.artist)} · ${e.plays || 0} plays${(e.skips || 0) ? ' · ' + (e.skips || 0) + ' puladas' : ''}</div></div></div>`;
    }
  }
  html += `<div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
  list.innerHTML = html;
  $('modal-wrap').classList.add('show');
}
function tamiRadio() {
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
  const q = state.songs.filter((s) => !s.type || s.type !== 'video').slice().sort(() => Math.random() - 0.5);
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
let micItems = [];
let micHoldUntil = 0;
let micLastIdx = -1;
function micHold(text) {
  if (!state.djMic) return;
  micItems.length = 0;
  micHoldUntil = Date.now() + 250 + 60 * String(text).length;
}
function micBack() { micHoldUntil = 0; }
function micStart() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || !state.djMic) return;
  const r = new SR();
  state.sr = r;
  r.lang = LANG_LOCALES[state.lang] || 'pt-BR';
  r.continuous = true;
  r.interimResults = false;
  r.maxAlternatives = 1;
  micItems.length = 0;
  micLastIdx = -1;
  let restarted = false;
  const doStart = () => { restarted = false; try { r.start(); } catch (e) {} };
  const recycle = (delay) => {
    if (restarted) return;
    restarted = true;
    setTimeout(() => { state.sr = null; micStart(); }, delay);
  };
  r.onresult = (ev) => {
    const now = Date.now();
    for (let i = Math.max(0, micLastIdx + 1); i < ev.results.length; i++) {
      const t = ((ev.results[i] && ev.results[i][0] && ev.results[i][0].transcript) || '').trim();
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
function pjMicToggle() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Reconhecimento de voz não suportado neste navegador.'); return; }
  if (state.djMic) { stopDjMic(); return; }
  state.djMic = true;
  $('p-djmic').style.color = 'var(--primary)';
  micItems.length = 0;
  renderVirgin();
  djSpeak(L('micListen'));
  micStart();
}
function stopDjMic() {
  state.djMic = false;
  $('p-djmic').style.color = 'var(--text)';
  micHoldUntil = 0;
  micItems.length = 0;
  if (state.sr) { try { state.sr.stop(); } catch (e) {} state.sr = null; }
  renderVirgin();
}
function djNorm(t) {
  return String(t).toLowerCase()
    .replace(/[áàâãä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[íìîï]/g, 'i')
    .replace(/[óòôõö]/g, 'o').replace(/[úùûü]/g, 'u').replace(/ç/g, 'c');
}
function djCommand(raw) {
  const norm = djNorm(raw);
  const hasTami = /tami|tammi|tammy|tamy|tani|tamni/.test(norm);
  const hasVictor = /\b(victor|vitor|viktor|victorr)\b/.test(norm);
  const hasBoth = /ambos|as duas|os dois\b|juntos?\b|a dupla|\bdupla\b|tami e (o )?victor|victor e (a )?tami|familia|irm[aã]os|voces\b|ustedes\b|los dos\b/.test(norm);
  const swap = /troca|trocar|muda|mudar|mude|alter|alterna|switch|chama o|chama a|chamar|chame|fala com|falar com|fale com/.test(norm);
  if (hasBoth || (hasTami && hasVictor)) {
    if (swap) {
      let lastV = -1;
      for (const v of ['victor', 'vitor', 'viktor', 'victorr']) lastV = Math.max(lastV, norm.lastIndexOf(v));
      const lastT = norm.lastIndexOf('tami');
      setPersona(lastT > lastV ? 'tami' : 'victor', true);
      return true;
    }
    djSpeak(L('bothIntro'), true);
    return true;
  }
  const whereQue = /cade\b|cadê|onde\b|aonde\b|donde\b|where\b|dónde\b|procur|localiz/.test(norm);
  if (whereQue && (hasTami || hasVictor)) {
    const active = persona();
    if (hasVictor && !hasTami) djSpeak(active.key === 'tami' ? L('sibT') : L('whereSelf'), true);
    else if (hasTami && !hasVictor) djSpeak(active.key === 'tami' ? L('whereSelf') : L('sibV'), true);
    else djSpeak(L('bothIntro'), true);
    return true;
  }
  const action = /bombar|festa|balada|anima|party|fiesta/.test(norm) ? 'bombar'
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
  const cur = state.current;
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
      const m = parseInt((norm.match(/(\d+)/) || [])[1], 10);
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
      const el2 = state.current && state.current.type === 'video' ? video : audio;
      if (el2.src && !el2.paused) { el2.pause(); djSpeak(L('actPause')); }
      else { djSpeak(L('actNothing')); }
      break;
    }
    case 'play': {
      const el2 = state.current && state.current.type === 'video' ? video : audio;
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
function learnArtistPref() {
  const pref = {};
  for (const s of state.songs) {
    const k = s.artist || UNKNOWN;
    if (!pref[k]) pref[k] = { artist: k, n: 0, plays: 0, likes: 0, skips: 0 };
    pref[k].n++;
    const l = djLearnGet(s.id);
    pref[k].plays += l.plays;
    pref[k].likes += l.liked ? 1 : 0;
    pref[k].skips += l.skips;
    if (state.favs.has(s.id)) pref[k].likes++;
  }
  return pref;
}
function songRecScore(s, pref) {
  const l = djLearnGet(s.id);
  if (l.skips >= 3) return -Infinity;
  const p = pref[s.artist] || { n: 0, plays: 0, likes: 0, skips: 0 };
  const known = p.plays > 0 || p.likes > 0;
  let score = 0;
  score += Math.min(p.plays * 0.6, 6);      // artistas que você mais ouve
  score += Math.min(p.likes * 2.2, 8);      // artistas com favoritas
  score += (l.liked ? 6 : 0) + (state.favs.has(s.id) ? 5 : 0);
  score += Math.min(l.plays, 3) * 0.4;      // músicas que você repete
  score -= l.skips * 1.5;                   // as que você pula
  score += known ? 2 : 0.5;                 // descoberta de artistas novos (leve)
  return score;
}
function recReason(s, pref) {
  const l = djLearnGet(s.id);
  if (state.favs.has(s.id) || l.liked) return 'Você curtiu ♥';
  const p = pref[s.artist];
  if (p && p.plays > 0) return 'Do artista que você mais ouve';
  if (p && p.likes > 0) return 'Você favoritou músicas dele';
  return 'Descoberta nova ✨';
}
function recommendTop(n) {
  const pref = learnArtistPref();
  return state.songs
    .filter(s => !s.type || s.type !== 'video')
    .map(s => ({ song: s, score: songRecScore(s, pref) }))
    .filter(x => x.score !== -Infinity)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(x => ({ song: x.song, reason: recReason(x.song, pref) }));
}
function tamiRecomenda() {
  const recs = recommendTop(10);
  if (!recs.length) {
    djSpeak(L('recNone'));
    toast('Toque e favorite músicas para eu aprender 🎧');
    return;
  }
  const list = $('modal');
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
      const r = recs[+row.dataset.rec];
      playList(recs.map(x => x.song), r.song);
      closeModal();
    };
  });
  $('rec-play-all').onclick = () => {
    const songs = recs.map(r => r.song);
    playList(songs, songs[0]);
    closeModal();
  };
  djSpeak(L('recDone', { n: recs.length }));
}

function playList(list, song) {
  if (!song || !list.length) return;
  djExit();
  state.queue = list;
  state.queueIndex = list.indexOf(song);
  if (state.queueIndex < 0) { state.queue.unshift(song); state.queueIndex = 0; }
  playCurrent();
  openPlayer();
}
function releaseVideoUrl() {
  if (state.videoUrl && state.videoUrl.startsWith('blob:')) {
    try { URL.revokeObjectURL(state.videoUrl); } catch (e) {}
  }
  state.videoUrl = null;
}
function playVideo(v) {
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
function showEl(id) {
  if (id === 'audio') { video.pause(); video.removeAttribute('src'); video.style.display = 'none'; ytHide(); audio.style.display = 'block'; }
  else { ytHide(); audio.pause(); audio.style.display = 'none'; video.style.display = 'block'; }
}
function playCurrent() {
  const s = state.queue[state.queueIndex];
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
function setAudioSource(s) {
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
function syncNativeQueue() {
  try {
    if (!window.TamiNative || !window.TamiNative.syncQueue) return;
    // Sem filtro: o índice enviado precisa bater com state.queue, senão o player
    // nativo pula a música errada. Quem não tem cópia ainda vai com url vazia.
    const q = state.queue.map((x) => ({
      id: String(x.id || ''),
      url: nativeHandoffUrl(x),
      title: x.title || x.name || '',
      artist: x.artist || x.album || ''
    }));
    window.TamiNative.syncQueue(JSON.stringify(q), state.queueIndex);
  } catch (e) {}
}
function updateMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const s = state.queue[state.queueIndex];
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
let visCtx = null, visAnalyser = null, visData = null;
const fx = { engine: null, src: null, master: null, panner: null, lfo: null, wet: null, dry: null, rev: null, on: false };
function ensureFx() {
  if (fx.engine) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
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
function ensureVis() {
  if (!ensureFx()) return false;
  try {
    if (!video._visAnalyser) {
      const vAnalyser = fx.engine.createAnalyser();
      vAnalyser.fftSize = 256;
      vAnalyser.smoothingTimeConstant = 0.82;
      const vsrc = fx.engine.createMediaElementSource(video);
      vsrc.connect(vAnalyser);
      vAnalyser.connect(fx.engine.destination);
      video._visAnalyser = vAnalyser;
    }
    $('vis-wrap').style.display = 'flex';
  } catch (e) { return false; }
  if (fx.engine.state === 'suspended') fx.engine.resume().catch(() => {});
  return true;
}
function update8dUI() {
  const b = $('p-8d');
  if (b) { b.style.color = fx.on ? 'var(--primary)' : 'var(--text2)'; b.style.textShadow = fx.on ? 'var(--glow-soft)' : 'none'; }
}
function makeImpulse(duration, decay) {
  const rate = fx.engine.sampleRate;
  const len = Math.floor(rate * duration);
  const buf = fx.engine.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
function tami8d() {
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
      const lfoGain = fx.engine.createGain();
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
function visAnalyserOf() {
  if (!visCtx) return null;
  return state.current && state.current.type === 'video' ? (video._visAnalyser || visAnalyser) : visAnalyser;
}
function visPlaying() {
  if (!state.current) return false;
  const el = state.current.type === 'video' ? video : audio;
  return !!(el.src && !el.paused);
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function visHeart(g, cx, cy, s, color) {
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
function visStar(g, cx, cy, s, color) {
  g.save(); g.translate(cx, cy); g.beginPath();
  for (let k = 0; k < 10; k++) {
    const rad = k % 2 ? s * 0.42 : s;
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (k) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.closePath(); g.fillStyle = color; g.fill(); g.restore();
}
function visFlower(g, cx, cy, s, hue) {
  g.save(); g.translate(cx, cy);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.arc(Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5, s * 0.42, 0, Math.PI * 2);
    g.fillStyle = 'hsl(' + hue + ',95%,72%)'; g.fill();
  }
  g.beginPath(); g.arc(0, 0, s * 0.3, 0, Math.PI * 2);
  g.fillStyle = 'hsl(50,100%,72%)'; g.fill();
  g.restore();
}
const VIS_STYLES = ['hearts', 'flowers', 'stars', 'bars'];
const VIS_ICONS = { hearts: '♥', flowers: '✿', stars: '★', bars: '▮' };
function visCycle() {
  const i = VIS_STYLES.indexOf(state.visStyle);
  state.visStyle = VIS_STYLES[(i + 1) % VIS_STYLES.length];
  const b = $('vis-style');
  if (b) b.textContent = VIS_ICONS[state.visStyle];
  if (state.db) putKV('visStyle', state.visStyle);
  toast('Visualizador: ' + ({ hearts: 'corações', flowers: 'flores', stars: 'estrelas', bars: 'barras' }[state.visStyle]));
}
function drawVis() {
  const cv = $('vis');
  if (cv && $('player').classList.contains('show') && visCtx && visAnalyser) {
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (W) {
      // Redimensionar o canvas a cada quadro realoca o back-buffer inteiro.
      // So refaz quando o tamanho realmente mudou.
      const wantW = Math.round(W * dpr), wantH = Math.round(H * dpr);
      if (cv.width !== wantW || cv.height !== wantH) { cv.width = wantW; cv.height = wantH; }
      const g = cv.getContext('2d');
      const analyser = visAnalyserOf();
      g.clearRect(0, 0, cv.width, cv.height);
      if (analyser) analyser.getByteFrequencyData(visData);
      const active = visPlaying();
      const mode = state.visStyle || 'hearts';
      if (mode === 'bars') {
        const n = 32, bw = cv.width / n, t = Date.now() / 600;
        for (let i = 0; i < n; i++) {
          const raw = visData[Math.floor((i / n) * visData.length)] / 255;
          const v = active ? raw : 0.06 + 0.04 * Math.sin(i * 0.5 + t);
          const bh = Math.max(3, v * (cv.height - 6));
          const x = i * bw + bw * 0.18, y = (cv.height - bh) / 2;
          g.fillStyle = 'hsla(' + (187 + (i / n) * 70) + ',100%,' + Math.round(50 + v * 30) + '%,.85)';
          rr(g, x, y, bw * 0.64, bh, Math.min(bw * 0.32, 5));
          g.fill();
        }
      } else {
        const n = 18, t = Date.now() / 1000;
        for (let i = 0; i < n; i++) {
          const raw = visData[Math.floor((i / n) * visData.length)] / 255;
          const v = active ? raw : 0.15 + 0.08 * Math.sin(i + t * 2);
          const x = (i + 0.5) * (cv.width / n);
          const size = cv.height * (0.22 + v * 0.62);
          const float = (t * 0.3 + i * 0.13) % 1;
          const y = cv.height - cv.height * 0.12 - float * (cv.height * 0.82);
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
let visRaf = 0;
function startVis() {
  const p = $('player');
  if (p && !p.classList.contains('show')) return;
  if (visRaf) return;
  visRaf = requestAnimationFrame(drawVis);
}
function stopVis() {
  if (visRaf) { cancelAnimationFrame(visRaf); visRaf = 0; }
}
audio.addEventListener('play', () => { if (visCtx && visCtx.state === 'suspended') visCtx.resume().catch(() => {}); });
video.addEventListener('play', () => { if (visCtx && visCtx.state === 'suspended') visCtx.resume().catch(() => {}); });

function togglePlay() {
  if (!state.current) return;
  if (state.codec) {
    try { window.TamiNative.codecToggle(); } catch (e) {}
    setTimeout(codecTickRender, 120);
    return;
  }
  if (isYtMedia(state.current)) {
    try {
      if (!ytPlayer) return;
      const st = ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : -1;
      if (st === 1) ytPlayer.pauseVideo(); else ytPlayer.playVideo();
    } catch (e) {}
    renderPlayer();
    syncNativeNow(true);
    return;
  }
  const el = state.current.type === 'video' ? video : audio;
  if (el.src) {
    if (el.paused) safePlay(el); else el.pause();
  }
  renderPlayer();
  syncNativeNow(true);
}
let interruptionPaused = false;
function pauseForInterruption() {
  if (state.codec) { interruptionPaused = true; try { window.TamiNative.codecPause(); } catch (e) {} return; }
  const el = state.current && state.current.type === 'video' ? video : audio;
  if (!state.current || !el.src || el.paused) return;
  interruptionPaused = true;
  try { el.pause(); renderPlayer(); syncNativeNow(true); } catch (e) {}
}
function resumeFromInterruption() {
  if (!interruptionPaused || !state.current) return;
  interruptionPaused = false;
  if (state.codec) { try { window.TamiNative.codecPlayResume(); } catch (e) {} return; }
  const el = state.current.type === 'video' ? video : audio;
  if (el.src && el.paused) { try { safePlay(el); } catch (e) {} }
}
let lastNativeSync = 0;
function nativeHandoffUrl(s) {
  if (!s) return '';
  const path = String(s.handoffPath || '');
  if (path) return path;
  const url = String(s.url || '');
  return /^(?:content|file|https?):/i.test(url) ? url : '';
}
function syncNativeNow(force) {
  try {
    if (!window.TamiNative || !window.TamiNative.updateNowPlaying) return;
    const s = state.current;
    if (!s) return;
    if (!force && Date.now() - lastNativeSync < 5000) return;
    lastNativeSync = Date.now();
    let pos = 0, dur = 0, playing = false;
    if (state.codec) {
      let o = null;
      try { o = JSON.parse(String(window.TamiNative.codecInfo() || '{}')); } catch (e) {}
      if (o) { pos = Math.floor((Number(o.pos) || 0)); dur = Math.floor((Number(o.dur) || 0)); playing = !!o.playing; }
    } else {
      const el = s.type === 'video' ? video : audio;
      try {
        pos = Math.floor((el.currentTime || 0) * 1000);
        dur = Math.floor((el.duration || 0) * 1000);
        playing = !el.paused && !el.ended && !!el.src;
      } catch (e) {}
    }
    const url = nativeHandoffUrl(s);
    window.TamiNative.updateNowPlaying(JSON.stringify({
      id: String(s.id || ''), title: s.title || s.name || '', artist: s.artist || s.album || '',
      url, pos, dur, playing
    }));
  } catch (e) {}
}
function remotePlayPause(wantPlay) {
  try {
    if (state.codec) {
      try { if (wantPlay) window.TamiNative.codecPlayResume(); else window.TamiNative.codecPause(); } catch (e) {}
      setTimeout(codecTickRender, 120);
      return;
    }
    if (!state.current) return;
    const el = state.current.type === 'video' ? video : audio;
    if (!el || !el.src) return;
    if (wantPlay) { if (el.paused) safePlay(el); }
    else if (!el.paused) el.pause();
    renderPlayer();
    syncNativeNow(true);
  } catch (e) {}
}
function tamiRemote(cmd) {
  if (cmd === 'next') { next(true); syncNativeNow(true); }
  else if (cmd === 'prev') { prev(); syncNativeNow(true); }
  else if (cmd === 'play') remotePlayPause(true);
  else if (cmd === 'pause') remotePlayPause(false);
  else if (cmd === 'playpause') togglePlay();
  else if (cmd === 'codecEnd') { codecEnded(); }
  else if (cmd === 'codecStopped') { if (state.codec) { state.codec = null; state.codecPlaying = false; stopCodecTick(); renderPlayer(); syncNativeNow(true); } }
  else if (cmd === 'handoffFailed') { pendingHandoff = false; remotePlayPause(true); }
}
function checkBackgroundHandoff() {
  try {
    if (!window.TamiNative || !window.TamiNative.finishBackground) return;
    if (state.codec) {
      try { if (!(window.TamiNative.codecActive && window.TamiNative.codecActive())) codecEnded(); } catch (e) {}
      return;
    }
    let active = false;
    try { active = !!(window.TamiNative.backgroundActive && window.TamiNative.backgroundActive()); } catch (e) {}
    if (!active) return;
    let h = '';
    try { h = window.TamiNative.finishBackground(); } catch (e) {}
    if (!h) return;
    let o = null;
    try { o = JSON.parse(h); } catch (e) {}
    if (!o || !o.id) return;
    const s = state.songs.find((x) => String(x.id) === String(o.id));
    const posS = Math.max(0, Math.floor((o.pos || 0) / 1000) - 1);
    if (!s) return;
    if (state.current && state.current.id === s.id) {
      try { audio.currentTime = posS; if (audio.paused) safePlay(audio); } catch (e) {}
      toast('Retomando onde parou.');
      return;
    }
    const i = state.queue.findIndex((x) => String(x.id) === String(s.id));
    if (i >= 0) state.queueIndex = i;
    else { state.queue = [s]; state.queueIndex = 0; }
    state.current = state.queue[state.queueIndex];
    playCurrent();
    const seekBack = () => {
      if (audio.readyState >= 1 && audio.duration > 0) {
        try { audio.currentTime = posS; safePlay(audio); toast('Retomando onde parou.'); } catch (e) {}
      } else {
        setTimeout(seekBack, 170);
      }
    };
    seekBack();
  } catch (e) {}
}
let pendingHandoff = false;
function maybeHandoffToNative() {
  try {
    if (state.codec) return;
    if (state.djMic) return;
    if (!window.TamiNative || !window.TamiNative.handoffNow) return;
    let active = false;
    try { active = !!(window.TamiNative.handoffActive && window.TamiNative.handoffActive()); } catch (e) {}
    if (active) return;
    const s = state.current;
    if (!s || s.type === 'video') return;
    const el = audio;
    if (!el || !el.src || el.paused || el.ended) return;
    const url = nativeHandoffUrl(s);
    if (!url) return;
    const pos = Math.floor((el.currentTime || 0) * 1000);
    syncNativeQueue();
    let ok = false;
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
      let active = false;
      try { active = !!(window.TamiNative.handoffActive && window.TamiNative.handoffActive()); } catch (e) {}
      if (!active) {
        const s = state.current;
        const el = s && s.type === 'video' ? video : audio;
        if (s && el && el.src && el.paused) { try { safePlay(el); } catch (e) {} }
      } else {
        // O servico nativo ainda esta encerrando: espera ele terminar antes de
        // devolver o som para a WebView (senao o app volta sem tocar).
        let tries = 12;
        const waitStop = () => {
          let on = false;
          try { on = !!(window.TamiNative.handoffActive && window.TamiNative.handoffActive()); } catch (e) {}
          if (on && tries-- > 0) { setTimeout(waitStop, 300); return; }
          const s = state.current;
          const el = s && s.type === 'video' ? video : audio;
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
function toggleShuffle() {
  state.shuffle = !state.shuffle;
  renderPlayer();
  if (state.shuffle && state.queue.length) {
    const i = Math.floor(Math.random() * state.queue.length);
    const cur = state.queue[state.queueIndex];
    state.queue[state.queueIndex] = state.queue[i];
    state.queue[i] = cur;
    state.queueIndex = i;
  }
}
function toggleRepeat() {
  state.repeat = (state.repeat + 1) % 3; // 0 off, 1 all, 2 one
  renderPlayer();
}
function next(user) {
  if (!state.queue.length) return;
  if (state.repeat === 2 && !user) {
    if (isYtMedia(state.current)) {
      try { if (ytPlayer && ytPlayer.seekTo) ytPlayer.seekTo(0, true); if (ytPlayer) ytPlayer.playVideo(); } catch (e) {}
      return;
    }
    const el = state.current && state.current.type === 'video' ? video : audio;
    try { el.currentTime = 0; safePlay(el); } catch (e) {}
    return;
  }
  if (state.upNext.length) { playUpNext(); return; }
  if (state.queue.length === 1 && user) {
    const el = state.current && state.current.type === 'video' ? video : audio;
    if (!state.codec && el && el.src) {
      try { el.currentTime = 0; if (el.paused) safePlay(el); return; } catch (e) {}
    }
    playCurrent();
    return;
  }
  state.queueIndex = (state.queueIndex + 1) % state.queue.length;
  playCurrent();
}
function addUpNext(s) {
  if (!s) return;
  if (state.current && state.current.id === s.id) { toast(L('upNextCur')); return; }
  state.upNext = state.upNext.filter((x) => x.id !== s.id);
  state.upNext.push(s);
  toast(L('upNextAdd', { t: s.title || s.name || '' }));
  syncUpNextBtn();
}
function addUpNextId(id) {
  const s = state.songs.find((x) => String(x.id) === String(id));
  if (s) addUpNext(s);
}
function playUpNext() {
  if (!state.upNext.length) return false;
  const s = state.upNext.shift();
  if (!s) return false;
  let curIdx = state.queue.indexOf(state.current);
  if (curIdx < 0) curIdx = state.queueIndex;
  const pos = state.queue.indexOf(s);
  if (pos >= 0) state.queue.splice(pos, 1);
  if (pos >= 0 && pos <= curIdx) curIdx--;
  if (curIdx < 0) curIdx = 0;
  state.queue.splice(curIdx + 1, 0, s);
  state.queueIndex = curIdx + 1;
  playCurrent();
  syncUpNextBtn();
  return true;
}
function syncUpNextBtn() {
  const b = $('p-upnext');
  if (b) b.style.color = state.upNext.length ? 'var(--primary)' : 'var(--text)';
  const c = $('p-upnext-count');
  if (c) c.textContent = state.upNext.length ? String(state.upNext.length) : '';
}
function openUpNext() {
  const modal = $('modal');
  const wrap = $('modal-wrap');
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
  const clr = $('upnext-clear');
  if (clr) clr.onclick = () => { state.upNext = []; syncUpNextBtn(); openUpNext(); };
  modal.querySelectorAll('[data-un]').forEach((btn) => {
    btn.onclick = () => { state.upNext.splice(+btn.dataset.un, 1); syncUpNextBtn(); openUpNext(); };
  });
}
function prev() {
  if (!state.queue.length) return;
  // A regra "se ja passou de 3s, volta ao comeco" precisa olhar o elemento que
  // esta tocando de verdade: com video ou YouTube no audio.currentTime era
  // sempre 0 e o botao pulava a faixa em vez de reiniciar.
  if (isYtMedia(state.current)) {
    try {
      const t = ytPlayer && ytPlayer.getCurrentTime ? (ytPlayer.getCurrentTime() || 0) : 0;
      if (t > 3) { if (ytPlayer && ytPlayer.seekTo) ytPlayer.seekTo(0, true); return; }
    } catch (e) {}
  } else {
    const el = state.current && state.current.type === 'video' ? video : audio;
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
function updateProgress() {
  if (state.codec) { codecTickRender(); return; }
  if (isYtMedia(state.current)) {
    let cur = 0, dur = 0, playing = false;
    try {
      cur = ytPlayer && ytPlayer.getCurrentTime ? (ytPlayer.getCurrentTime() || 0) : 0;
      dur = ytPlayer && ytPlayer.getDuration ? (ytPlayer.getDuration() || 0) : 0;
      playing = !!(ytPlayer && ytPlayer.getPlayerState && ytPlayer.getPlayerState() === 1);
    } catch (e) {}
    const seek = $('seek');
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
  const el = state.current && state.current.type === 'video' ? video : audio;
  const dur = el.duration || 0;
  const seek = $('seek');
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
  const el = state.current && state.current.type === 'video' ? video : audio;
  el.currentTime = $('seek').value;
  syncNativeNow(true);
});
function openPlayer() {
  if (!state.current) return;
  $('player').classList.add('show');
  renderPlayer();
  syncMini();
  try { startVis(); } catch (e) {}
}
function closePlayer() {
  $('player').classList.remove('show');
  stopVis();
}
function renderPlayer() {
  const s = state.current;
  if (!s) return;
  const isYt = isYtMedia(s);
  $('player-title').textContent = s.title || s.name || '';
  $('player-sub').textContent = (s.artist || s.album || 'TAMI') + (s.artist && s.album ? ' · ' + s.album : '');
  const art = $('player-art');
  if (isYt) {
    ytEnsureDom();
    const b = $('ytbox');
    if (b) {
      if (art.querySelector('#ytbox')) b.style.display = 'block';
      else { art.innerHTML = ''; art.appendChild(b); b.style.display = 'block'; }
    }
    const yPlaying = !!(ytPlayer && ytPlayer.getPlayerState && ytPlayer.getPlayerState() === 1);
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
  const isVideo = s.type === 'video';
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
    const vPlaying = !video.paused;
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
    const img = document.createElement('img');
    img.src = coverUrl(s);
    art.appendChild(img);
  } else {
    const seed = s.album === UNKNOWN ? s.title : s.album;
    art.innerHTML = `<div class="ph">${cuteIcon(seed)}</div>`;
  }
  const el = audio;
  const playing = state.codec ? !!state.codecPlaying : !el.paused;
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
function syncMini() {
  const s = state.current;
  if (!s) {
    $('mini').classList.remove('show');
    return;
  }
  $('mini').classList.add('show');
  $('mini-title').textContent = s.title || s.name || '';
  $('mini-sub').textContent = s.artist || s.album || '';
  const art = $('mini-art');
  art.innerHTML = '';
  art.className = 'art small';
  if (coverUrl(s)) {
    const img = document.createElement('img');
    img.src = coverUrl(s);
    art.appendChild(img);
  } else if (s.cover) {
    art.appendChild(Object.assign(document.createElement('img'), { src: coverUrl(s) }));
  } else {
    art.textContent = s.type === 'video' ? '▷' : '♪';
    art.classList.add(grad(1));
  }
  const playing = s.type === 'video' ? !video.paused : !audio.paused;
  $('mini-play').textContent = playing ? '⏸' : '▶';
}

function renderPet() {
  if (petRuntime) {
    petRuntime.render($('pet-list'));
    return;
  }
  const list = $('pet-list');
  if (list && !list.innerHTML) list.innerHTML = '<div class="empty"><div class="big">◉</div>Carregando o pet…</div>';
}

// ---------- Tela TAMI ----------
function renderVirgin() {
  const list = $('virgin-list');
  if (!list) return;
  const hasSongs = state.songs.length > 0;
  const now = state.current;
  const elNow = now && (now.type === 'video' ? video : audio);
  const paused = !elNow || !elNow.src || elNow.paused;
  const p = persona();
  const other = PERSONAS[p.key === 'tami' ? 'victor' : 'tami'];
  const status = state.djMode
    ? L('stPlaying')
    : (hasSongs ? (p.male ? L('stReadyM') : L('stReady')) : L('stNoSongs'));
  let html = `<div class="v-hero">
      <div class="v-avatar ${p.key === 'victor' ? 'victor' : ''}" id="tami-avatar" onclick="tamiSpeakMood()" title="Falar com ${p.name}">
        <span class="${p.hair.cls}">${p.hair.emoji}</span>
        <div class="face">
          <div class="eye l"></div><div class="eye r"></div>
          <div class="blush l"></div><div class="blush r"></div>
          <div class="mouth"></div>
        </div>
      </div>
      <div class="v-name ${p.key === 'victor' ? 'victor' : ''}">${p.name}</div>
      <div class="v-status ${state.djMode ? 'on' : ''}">${state.djMode ? '●' : '○'} ${esc(status)}</div>
    </div>`;
  if (now) {
    html += `<div class="item v-now" onclick="openPlayer()">
      <div class="art" id="vnow-art"></div>
      <div class="mid"><div class="it-title">${esc(now.title)}</div><div class="it-sub">${esc(now.artist)} · ${esc(now.album)}</div></div>
      <button class="mm primary" onclick="event.stopPropagation();togglePlay()">${paused ? '▶' : '⏸'}</button>
    </div>`;
  }
  if (!state.djMode) {
    html += `<div class="v-actions">
      <button class="btn" onclick="state.songs.length?djMix():$('fileSongs').click()" style="flex:1">${hasSongs ? djPersonaText(L('btnStartTami')) : L('btnImportSongs')}</button>
    </div>`;
    if (hasSongs) {
      html += `<div class="v-actions">
        <button class="btn secondary" onclick="djMix('bombar')" style="flex:1">${L('btnBombar')}</button>
        <button class="btn secondary" onclick="djMix('relaxar')" style="flex:1">${L('btnRelaxar')}</button>
      </div>`;
    }
  } else {
    html += `<div class="v-actions">
      <button class="btn" onclick="prev()" style="flex:1">⏮</button>
      <button class="btn" onclick="togglePlay()" style="flex:1">${paused ? '▶' : '⏸'}</button>
      <button class="btn" onclick="pjNext()" style="flex:1">⏭</button>
    </div>`;
  }
  html += `<div class="section">${L('langCmdTitle')}</div>
    <div class="v-grid">
      <div class="v-card" onclick="switchPersona()"><div class="v-ic">🎭</div><div class="v-l">${L('vSwap')}</div><div class="v-s">${p.name} ⇄ ${other.name}</div></div>
      <div class="v-card" onclick="tamiLang()"><div class="v-ic">🌐</div><div class="v-l">${djPersonaText(L('langTitle'))}</div><div class="v-s">${LANG_FLAGS[state.lang]} ${LANG_LABELS[state.lang]}</div></div>
      <div class="v-card ${state.djVoice ? 'on' : ''}" onclick="djVoiceToggle()"><div class="v-ic">🗣</div><div class="v-l">${L('vVoz')}</div><div class="v-s">${state.djVoice ? L('vVoiceOn') : L('vVoiceOff')}</div></div>
      <div class="v-card ${state.djMic ? 'on' : ''}" onclick="pjMicToggle()"><div class="v-ic">🎙</div><div class="v-l">${L('vMic')}</div><div class="v-s">${state.djMic ? L('vMicOn') : L('vMicOff')}</div></div>
      <div class="v-card ${state.sleep ? 'on' : ''}" onclick="tamiSleep()"><div class="v-ic">💤</div><div class="v-l">${L('vSleep')}</div><div class="v-s">${state.sleep ? L('vSleepOn', { n: state.sleep }) : L('vSleepOff')}</div></div>
      <div class="v-card" onclick="tamiPiada()"><div class="v-ic">😄</div><div class="v-l">${L('vJoke')}</div><div class="v-s">${djPersonaText(L('vJokeSub'))}</div></div>
      <div class="v-card" onclick="tamiFato()"><div class="v-ic">🤓</div><div class="v-l">${L('vFact')}</div><div class="v-s">${djPersonaText(L('vFactSub'))}</div></div>
      <div class="v-card ${state.radio ? 'on' : ''}" onclick="tamiRadio()"><div class="v-ic">📻</div><div class="v-l">${L('vRadio')}</div><div class="v-s">${state.radio ? L('vRadioOn') : djPersonaText(L('vRadioSub'))}</div></div>
      <div class="v-card" onclick="tamiStats()"><div class="v-ic">📊</div><div class="v-l">${L('vStats')}</div><div class="v-s">${L('vStatsSub')}</div></div>
      <div class="v-card" onclick="tamiRecomenda()"><div class="v-ic">🎯</div><div class="v-l">${L('vRec')}</div><div class="v-s">${djPersonaText(L('vRecSub'))}</div></div>
      <div class="v-card" onclick="scanDeviceMusic()"><div class="v-ic">📂</div><div class="v-l">${L('vScan')}</div><div class="v-s">${L('vScanSub')}</div></div>
      <div class="v-card" onclick="tamiComandos()"><div class="v-ic">🎙📜</div><div class="v-l">${L('vCmd')}</div><div class="v-s">${L('vCmdSub')}</div></div>
    </div>`;
  if (!hasSongs) {
    html += `<div class="empty"><div class="big">🎧</div>${djPersonaText(L('emptyNeed'))}<br><button class="btn" onclick="$('fileSongs').click()">${L('btnImportSongs')}</button></div>`;
  }
  list.innerHTML = html;
  if (now) renderArt($('vnow-art'), now, '');
  updateAvatarMood();
}

// ---------- Avatar da TAMI ----------
function tamiSpeakMood() {
  const moods = langArr(persona().moods);
  const p = moods[Math.floor(Math.random() * moods.length)];
  djSpeak(p); toast(p);
}
function updateAvatarMood() {
  const av = $('tami-avatar');
  if (!av) return;
  const now = state.current;
  const el = now && (now.type === 'video' ? video : audio);
  const playing = !!(now && el && el.src && !el.paused);
  av.classList.toggle('playing', playing);
  av.classList.toggle('sleep', !!state.sleep && !playing);
}

// ---------- Modal ----------
function closeModal() {
  $('modal-wrap').classList.remove('show');
  lyr.open = false;
  clearInterval(lyr.timer);
  lyr.timer = 0;
}
// Fecha o modal com Esc (antes so fechava tocando fora).
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('modal-wrap').classList.contains('show')) closeModal();
});

// ---------- Perfil ----------
function showProfile() {
  const list = $('modal');
  list.innerHTML = `<h3>Perfil</h3>
    <div class="mrow">Nickname: <input type="text" id="nick-in" value="${esc(state.nick)}" style="width:auto"></div>
    <div class="mrow" onclick="openThemes()"><span class="art grad-c">◐</span><div class="mid"><div class="it-title">Tema</div><div class="it-sub">Modo e cores</div></div><span id="theme-ic" style="color:var(--primary);font-size:18px">${state.theme === 'light' ? '🌙' : '☀️'}</span></div>
    <div class="mrow" id="apk-row" onclick="downloadApk()" style="margin-top:6px"><span class="art grad-e">🤖</span><div class="mid"><div class="it-title">TAMI para Android</div><div class="it-sub" id="apk-ver">Verificando…</div></div><span style="color:var(--primary);font-size:20px">⤓</span></div>
    <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn" onclick="saveNick()">Salvar</button></div>`;
  $('modal-wrap').classList.add('show');
  loadApkInfo().then(() => {
    const v = $('apk-ver'); if (!v) return;
    const inst = installedVersion();
    if (updateAvailable()) v.textContent = 'Atualização disponível: ' + APK_INFO.ver + ' · tocar para instalar';
    else if (APK_INFO.url) v.textContent = 'Android · versão ' + (inst || APK_INFO.ver) + ' · tocar para baixar';
  });
}
let APK_INFO = { build: '', ver: '', url: '' };
function installedVersion() {
  try { if (window.TamiNative && TamiNative.appVersion) return String(TamiNative.appVersion()); } catch (e) {}
  return '';
}
function versionNewer(a, b) {
  const pa = String(a || '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}
async function loadApkInfo() {
  const parse = (t) => {
    const p = String(t).trim().split('|');
    return p.length >= 3 ? { build: p[0], ver: p[1], url: p[2] } : null;
  };
  try {
    const t = await (await fetch(VERSION_URL, { cache: 'no-store' })).text();
    const remote = parse(t);
    if (remote) { APK_INFO = remote; return APK_INFO; }
  } catch (e) {}
  try {
    const t = await (await fetch('./version')).text();
    const local = parse(t);
    if (local) APK_INFO = local;
  } catch (e) { APK_INFO.url = ''; }
  return APK_INFO;
}
function updateAvailable() {
  const inst = installedVersion();
  return !!(inst && APK_INFO && APK_INFO.ver && versionNewer(APK_INFO.ver, inst));
}
function downloadApk() {
  if (!APK_INFO.url) { toast('URL do APK indisponível.'); return; }
  if (window.TamiNative && TamiNative.installUpdate) { TamiNative.installUpdate(APK_INFO.url); return; }
  window.location.href = APK_INFO.url;
}
function dismissUpdate() {
  try { localStorage.setItem('tami-update-seen', APK_INFO.ver); } catch (e) {}
  closeModal();
}
const CHANGELOG = {
  '1.59': {
    pt: ['Melhorias no Pet: a navegação agora fica em uma barra rolável no celular, e as fases jovem, adulta e lenda mantêm seus tamanhos durante a animação', 'Correção: o preço de 12 moedas do remédio aparece mesmo quando o pet está saudável ou ainda está em tempo de espera', 'O app agora avisa quando uma missão do dia é concluída ao usar um item ou vencer o desafio musical', 'Correção: saves adulterados não quebram mais o Pet, e a sequência de cuidados agora conta apenas cuidados reais'],
    en: ['Pet improvements: navigation now stays in a scrollable bar on phones, and the teen, adult and legend stages keep their sizes during the animation', 'Fix: the medicine price of 12 coins is now shown even when the pet is healthy or still on cooldown', 'The app now reports when a daily mission is completed by using an item or winning the music challenge', 'Fix: tampered saves no longer break the Pet, and the care streak now counts only actual care actions'],
    es: ['Mejoras en la mascota: la navegación ahora permanece en una barra desplazable en el móvil, y las fases joven, adulta y leyenda mantienen sus tamaños durante la animación', 'Corrección: el precio de 12 monedas del medicamento aparece incluso cuando la mascota está sana o aún está en tiempo de espera', 'La app ahora avisa cuando se completa una misión diaria al usar un objeto o ganar el desafío musical', 'Corrección: las partidas modificadas ya no rompen la mascota, y la racha de cuidados ahora cuenta solo cuidados reales']
  },
  '1.58': {
    pt: ['Correção: o Pet não some mais ao abrir o app; nível e fase agora são reconstruídos corretamente ao carregar o save', 'Correção: se o relógio do aparelho voltar, o Pet continua evoluindo e os tempos de espera dos cuidados e do desafio não ficam travados', 'Correção: o remédio agora debita as 12 moedas, e o preço aparece antes de confirmar o cuidado', 'A loja permite comprar vários lanchinhos e tônicos, com os botões de usar e comprar juntos; erros ao salvar e falhas no desafio musical agora são informados'],
    en: ['Fix: the pet no longer disappears when the app opens; level and stage are now rebuilt correctly when loading the save', 'Fix: if the device clock moves backwards, the pet can keep evolving and care or challenge cooldowns no longer stay locked', 'Fix: medicine now deducts its 12 coins, and the price is shown before confirming the care action', 'The shop now lets you buy multiple snacks and tonics, with use and buy buttons together; save errors and failed music challenges are now reported'],
    es: ['Corrección: la mascota ya no desaparece al abrir la app; el nivel y la fase se reconstruyen correctamente al cargar la partida', 'Corrección: si el reloj del dispositivo retrocede, la mascota puede seguir evolucionando y los tiempos de espera de cuidados y desafíos ya no quedan bloqueados', 'Corrección: el medicamento descuenta sus 12 monedas y el precio aparece antes de confirmar el cuidado', 'La tienda permite comprar varios tentempiés y tónicos, con los botones de usar y comprar juntos; ahora se informan los errores al guardar y los fallos del desafío musical']
  },
  '1.57': {
    pt: ['Correção: as músicas do servidor do PC agora continuam tocando no player nativo quando o app vai para segundo plano', 'O player nativo também aceita links HTTP/HTTPS e, se não conseguir abrir a música, devolve o som para o app automaticamente'],
    en: ['Fix: songs from the PC server now keep playing in the native player when the app moves to the background', 'The native player now also accepts HTTP/HTTPS links and automatically returns playback to the app if it cannot open the song'],
    es: ['Corrección: las canciones del servidor del PC ahora siguen sonando en el reproductor nativo cuando la app pasa a segundo plano', 'El reproductor nativo también acepta enlaces HTTP/HTTPS y, si no puede abrir la canción, devuelve el sonido a la app automáticamente']
  },
  '1.56': {
    pt: ['Novo Pet Tamagotchi na aba Pet: adote uma TAMI, Órbita ou Eco e cuide de fome, energia, higiene, felicidade e saúde', 'Cuidados, vínculo, XP, níveis e evolução por quatro fases, com progresso salvo no aparelho mesmo quando o app fica offline', 'Loja com consumíveis e acessórios, missões diárias, conquistas e sequência de cuidados', 'Desafio musical com três dificuldades, recompensas e opção de exportar ou importar o save do pet'],
    en: ['New Tamagotchi pet in the Pet tab: adopt a TAMI, Orbit or Echo and care for hunger, energy, hygiene, happiness and health', 'Care, bond, XP, levels and evolution through four stages, with progress saved on the device even while the app is offline', 'Shop with consumables and accessories, daily missions, achievements and a care streak', 'Music challenge with three difficulties, rewards and the option to export or import the pet save'],
    es: ['Nueva mascota Tamagotchi en la pestaña Pet: adopta una TAMI, Órbita o Eco y cuida del hambre, la energía, la higiene, la felicidad y la salud', 'Cuidados, vínculo, XP, niveles y evolución por cuatro fases, con el progreso guardado en el dispositivo incluso sin conexión', 'Tienda con consumibles y accesorios, misiones diarias, logros y racha de cuidados', 'Desafío musical con tres dificultades, recompensas y opción de exportar o importar la partida de la mascota']
  },
  '1.55': {
    pt: ['Segurança: o servidor do PC aceita um token de acesso (TAMI_TOKEN) — com ele ligado, só quem tem o segredo consegue mandar comandos, ler a biblioteca ou abrir salas', 'Novo campo de token na aba "Celular": cole o segredo uma vez e ele fica salvo no aparelho', 'O token também pode vir no próprio endereço (http://ip:8081?t=SEGREDO) — o app separa e usa sozinho', 'Correção: o token não é aceito por um túnel público (ngrok/Cloudflare) sem a senha, mesmo vindo do próprio PC'],
    en: ['Security: the PC server accepts an access token (TAMI_TOKEN) — with it on, only whoever has the secret can send commands, read the library or open rooms', 'New token field in the "Phone" tab: paste the secret once and it is saved on the device', 'The token can also come in the address itself (http://ip:8081?t=SECRET) — the app splits it and uses it on its own', 'Fix: the token is not accepted through a public tunnel (ngrok/Cloudflare) without the password, even coming from the PC itself'],
    es: ['Seguridad: el servidor del PC acepta un token de acceso (TAMI_TOKEN) — con él activado, solo quien tenga el secreto puede mandar comandos, leer la biblioteca o abrir salas', 'Nuevo campo de token en la pestaña "Celular": pega el secreto una vez y queda guardado en el móvil', 'El token también puede venir en la propia dirección (http://ip:8081?t=SECRETO) — la app lo separa y lo usa sola', 'Corrección: el token no se acepta por un túnel público (ngrok/Cloudflare) sin la contraseña, aunque venga del propio PC']
  },
  '1.54': {
    pt: ['Correção: as músicas do YouTube voltam a tocar até o fim e o botão de pause/continuar, o avance e a barra de progresso passam a funcionar nelas', 'Correção: o app não trava mais ao tocar uma música que veio do servidor do PC ou da sala compartilhada', 'Correção: a tela de detalhes da música não embaralha mais o aplicativo ao abrir', 'Correção: copiar e compartilhar links funciona também quando o app está na rede local (sem HTTPS)', 'O armazenamento das músicas ficou mais confiável: a biblioteca, as playlists e a fila não somem mais quando o app fica sem memória ou é reaberto', 'A busca não trava mais a rolagem enquanto você digita', 'A sala compartilhada reconecta sozinha quando a conexão cai', 'Tema claro com contraste correto e foco visível nos botões', 'Segurança: o servidor do PC não expõe mais os arquivos do projeto (nem a chave de assinatura do app) pela rede', 'Segurança: a chave das salas e os ids das músicas agora são gerados de forma segura e não mudam mais entre visitas', 'As músicas do PC agora tocam no navegador (o formato do arquivo estava sendo servido errado)', 'Segurança: o app só instala atualizações por HTTPS e só abre links confiáveis', 'A tela de bloqueio do celular mostra o nome da música e o tempo avançando'],
    en: ['Fix: YouTube songs now play to the end, and pause/resume, skip and the progress bar work on them', 'Fix: the app no longer crashes when playing a song coming from the PC server or the shared room', 'Fix: the song details screen no longer scrambles the app when opened', 'Fix: copying and sharing links now works on a local network too (without HTTPS)', 'Music storage got more reliable: the library, playlists and queue no longer vanish when the app runs out of memory or is reopened', 'Search no longer stutters while you type', 'The shared room reconnects on its own when the connection drops', 'Light theme with correct contrast and visible focus on buttons', 'Security: the PC server no longer exposes the project files (nor the app signing key) over the network', 'Security: room keys and song ids are now generated securely and no longer change between visits', 'PC songs now play in the browser (the file type was being served wrong)', 'Security: the app only installs updates over HTTPS and only opens trusted links', 'The lock screen now shows the song name and the time moving forward'],
    es: ['Corrección: las canciones de YouTube ahora suenan hasta el final y el botón de pausar/reanudar, el avanzar y la barra de progreso funcionan en ellas', 'Corrección: la app ya no se cuelga al reproducir una canción que vino del servidor del PC o de la sala compartida', 'Corrección: la pantalla de detalles de la canción ya no desordena la app al abrirla', 'Corrección: copiar y compartir enlaces funciona también cuando la app está en red local (sin HTTPS)', 'El almacenamiento de las canciones es más fiable: la biblioteca, las listas y la cola ya no desaparecen cuando la app se queda sin memoria o se reabre', 'La búsqueda ya no bloquea el desplazamiento mientras escribes', 'La sala compartida reconecta sola cuando se cae la conexión', 'Tema claro con contraste correcto y foco visible en los botones', 'Seguridad: el servidor del PC ya no expone los archivos del proyecto (ni la clave de firma de la app) por la red', 'Seguridad: las claves de las salas y los ids de las canciones ahora se generan de forma segura y ya no cambian entre visitas', 'Las canciones del PC ahora suenan en el navegador (el formato del archivo se servía mal)', 'Seguridad: la app solo instala actualizaciones por HTTPS y solo abre enlaces de confianza', 'La pantalla de bloqueo del móvil muestra el nombre de la canción y el tiempo avanzando']
  },
  '1.13': {
    pt: ['Playlist "Animes" criada sozinha com suas músicas de anime', 'Atualização baixa o APK novo e guarda uma cópia na pasta Downloads', 'Compartilhar o app (APK) direto pelo menu'],
    en: ['Auto "Anime" playlist from your anime songs', 'Update downloads the APK and saves a copy to Downloads', 'Share the app (APK) from the menu'],
    es: ['Lista "Animes" creada sola con tus canciones de anime', 'La actualización baja el APK y guarda una copia en Descargas', 'Compartir la app (APK) desde el menú']
  },
  '1.14': {
    pt: ['Notificação na barra avisando quando o APK novo foi salvo'],
    en: ['Notification when the new APK is ready'],
    es: ['Notificación cuando el nuevo APK está listo']
  },
  '1.15': {
    pt: ['Música pausa sozinha quando chega ligação ou áudio de WhatsApp', 'TAMI fala o nome da música que está tocando'],
    en: ['Music pauses on incoming calls/WhatsApp audio', 'TAMI speaks the name of the playing track'],
    es: ['La música pausa en llamadas/audio de WhatsApp', 'TAMI dice el nombre de la canción que suena']
  },
  '1.16': {
    pt: ['Curiosidades de verdade sobre as bandas/artistas na voz da TAMI', 'Card "Fato do momento" na aba da TAMI'],
    en: ['Real facts about bands/artists in TAMI\'s voice', '"Fact of the moment" card on the TAMI tab'],
    es: ['Datos reales de las bandas/artistas en la voz de TAMI', 'Tarjeta "Dato del momento" en la pestaña de TAMI']
  },
  '1.17': {
    pt: ['Corrige o "Armazenamento indisponível" — músicas voltam a carregar', 'Varredura mais confiável do celular'],
    en: ['Fixes "Storage unavailable" — songs load again', 'More reliable phone scanning'],
    es: ['Corrige "Almacenamiento no disponible" — las canciones vuelven a cargar', 'Escaneo del celular más fiable']
  },
  '1.18': {
    pt: ['Corrige a música que pausava sozinha depois de 3 segundos', 'Pausa em ligação agora via estado da chamada do telefone'],
    en: ['Fixes music that auto-paused after 3 seconds', 'Call pause now via phone call state'],
    es: ['Corrige la música que pausaba sola a los 3 segundos', 'Pausa en llamadas ahora por el estado de la llamada']
  },
  '1.19': {
    pt: ['🎧 A música continua tocando ao fechar o app (até tirando da lista de apps)', 'Controles de play/pausa/próxima na notificação e na tela bloqueada', 'Ao reabrir o app, ele retoma de onde parou', 'Músicas do registro de mídia que o Android não tocava'],
    en: ['🎧 Music keeps playing when you close the app (even from recents)', 'Play/pause/next controls on the notification and lock screen', 'Reopening resumes where it stopped'],
    es: ['🎧 La música sigue sonando al cerrar la app (incluso desde recientes)', 'Controles play/pausa/siguiente en la notificación y bloqueo', 'Al reabrir retoma donde paró']
  },
  '1.20': {
    pt: ['Janela "Novidades" ao abrir o app depois de atualizar — mostra só o que mudou nesta versão', 'O aviso de atualização agora lista o que muda na nova versão'],
    en: ['"What\'s new" dialog after updating — shows only this version\'s changes', 'The update notice now lists what changed in the new version'],
    es: ['Diálogo "Novedades" al abrir tras actualizar — muestra solo lo de esta versión', 'El aviso de actualización ahora lista qué cambió en la nueva versión']
  },
  '1.21': {
    pt: ['Corrige a janela de "Novidades", que não estava abrindo sozinha — agora ela aparece ao abrir o app'],
    en: ['Fixes the "What\'s new" dialog not showing on its own — it now appears when you open the app'],
    es: ['Corrige el diálogo de "Novedades" que no abría solo — ahora aparece al abrir la app']
  },
  '1.22': {
    pt: ['Rádio TAMI com hora e clima: ao ligar, ela diz bom dia/tarde/noite, que horas são e o clima do dia, e começa com o nome da música', 'A cada hora cheia, o rádio repete a hora e o clima e fala a música que começa', 'Toda música que toca tem o nome anunciado'],
    en: ['TAMI Radio with time and weather: when you turn it on, she greets by the time of day, tells the time and today\'s weather, then starts with the track name', 'Every hour on the hour the radio repeats time/weather and names the next song', 'Every playing track gets announced'],
    es: ['Radio TAMI con hora y clima: al encenderla saluda según el momento, dice la hora y el clima del día, y arranca diciendo la canción', 'Cada hora en punto repite hora/clima y anuncia la siguiente canción', 'Toda canción que suena se anuncia']
  },
  '1.23': {
    pt: ['Nova função "Fila / tocar a seguir": toque em ⏭ numa música e ela toca logo depois da atual', 'Botão ⤴ no player mostra a fila; dá para remover músicas ou limpar a fila inteira'],
    en: ['New "Queue / play next": tap ⏭ on a song and it plays right after the current one', 'The ⤴ button in the player shows the queue; you can remove songs or clear it all'],
    es: ['Nueva función "Fila / tocar a continuación": toca ⏭ en una canción y sonará justo después de la actual', 'El botón ⤴ en el reproductor muestra la fila; puedes quitar canciones o vaciarla por completo']
  },
  '1.24': {
    pt: ['Agora toca formatos que o app não abria: WMA, AMR, APE, WavPack e AC-3 (via player nativo do Android)', 'Novo botão 📜 Letras no player e no menu da música: mostra a letra, com karaokê destacando a linha sincronizada', 'Quando a música é de outro idioma, a tradução aparece logo abaixo de cada linha (em português, inglês ou espanhol)', 'Corrige a música que parava ao fechar o app: ao sair, ela passa na hora para o player nativo e continua em segundo plano', 'Os cards da tela da TAMI, os botões Bombar/Relaxar e o status agora trocam junto com o idioma do app'],
    en: ['Now plays formats the app could not open: WMA, AMR, APE, WavPack and AC-3 (via Android native player)', 'New 📜 Lyrics button in the player and song menu: shows the lyrics with karaoke-style highlighting of the synced line', 'When the song is in another language, the translation appears right below each line (in Portuguese, English or Spanish)', 'Fixes music stopping when you close the app: on exit it hands over to the native player instantly and keeps playing in the background', 'The TAMI screen cards, the Party/Relax buttons and the status now switch along with the app language'],
    es: ['Ahora reproduce formatos que la app no abría: WMA, AMR, APE, WavPack y AC-3 (con el reproductor nativo de Android)', 'Nuevo botón 📜 Letras en el reproductor y en el menú de la canción: muestra la letra con karaoke resaltando la línea sincronizada', 'Cuando la canción es de otro idioma, la traducción aparece justo debajo de cada línea (en portugués, inglés o español)', 'Corrige la música que se detenía al cerrar la app: al salir pasa al reproductor nativo al instante y sigue en segundo plano', 'Los cards de la pantalla de TAMI, los botones Fiesta/Relajar y el estado ahora cambian junto con el idioma de la app']
  },
  '1.25': {
    pt: ['No modo rádio, as curiosidades agora são sobre a banda ou a música, buscadas na Wikipédia no idioma do app', 'Os fatos genéricos ficam só no card "Fato"', 'A TAMI ganhou várias falas novas: toque no avatar para ouvir'],
    en: ['In radio mode, facts are now about the band or the song, pulled from Wikipedia in the app language', 'Generic facts now live only in the "Fact" card', 'TAMI got several new lines: tap the avatar to hear them'],
    es: ['En modo radio, las curiosidades ahora son sobre la banda o la canción, tomadas de Wikipedia en el idioma de la app', 'Los datos genéricos quedan solo en el card "Dato"', 'TAMI estrenó varias frases nuevas: toca el avatar para escucharlas']
  },
  '1.26': {
    pt: ['Corrige a tradução das letras que ficava ilegível sobre o destaque azul: agora o destaque é azul clarinho e a tradução aparece num tom mais claro'],
    en: ['Fixes lyric translation being unreadable over the blue highlight: the highlight is now light blue and the translation shows in a lighter tone'],
    es: ['Corrige la traducción de letras ilegible sobre el resaltado azul: ahora el resaltado es azul claro y la traducción aparece en un tono más claro']
  },
  '1.27': {
    pt: ['Tradução das letras agora num tom claro que sempre aparece, inclusive na linha destacada'],
    en: ['Lyric translation now uses a light tone that always shows, even on the highlighted line'],
    es: ['La traducción de letras ahora usa un tono claro que siempre se ve, incluso en la línea resaltada']
  },
  '1.28': {
    pt: ['Os botões do player ficavam grandes demais e o play (e outros) sumiam da tela: agora a fileira desliza pro lado com o dedo e todo botão aparece', 'Corrige a música que parava ao fechar o app quando tocava uma música importada: ela agora é copiada na hora e continua no player nativo; o app também recupera a música sozinho se for fechado com força', 'Músicas importadas antes dessa versão também continuam ao fechar: a cópia é criada sozinha na primeira vez que a música toca'],
    en: ['The player buttons were too big and the play (and others) hid off screen: now the row slides sideways with your finger and every button shows up', 'Fixes music stopping when closing the app while an imported song played: it is now copied to the native player and keeps playing; the app also recovers the song by itself if closed forcefully', 'Songs imported before this version also keep playing when closing: the copy is created automatically the first time the song plays'],
    es: ['Los botones del reproductor eran demasiado grandes y el play (y otros) quedaban ocultos: ahora la fila se desliza de lado con el dedo y se ve cada botón', 'Corrige la música que se detenía al cerrar la app con una canción importada: ahora se copia al reproductor nativo y sigue sonando; la app también recupera la canción sola si se cierra a la fuerza', 'Las canciones importadas antes de esta versión también siguen sonando al cerrar: la copia se crea sola la primera vez que suena']
  },
'1.34': {
    pt: ['Aba "Celular": busca e como ordenar as músicas do computador por título, artista ou álbum', 'O servidor acompanhante lê título/artista/álbum de verdade das músicas do PC (MP3/FLAC/WAV) e percebe sozinho quando entra música nova', 'O que estava tocando no PC pode ser restaurado no celular, e as músicas novas do PC entram na biblioteca sozinhas', 'Comandos de voz mais confiáveis: o microfone não reage mais a conversa sem chamar "TAMI", frases como "para de tocar", "dorme em 30 minutos" e "pon música" agora funcionam, e a TAMI segura o microfone enquanto fala'],
    en: ['"Phone" tab: search and sort the computer\'s songs by title, artist or album', 'The companion server reads real title/artist/album from the PC music (MP3/FLAC/WAV) and detects new songs on its own', 'What was playing on the PC can be restored on the phone, and new PC songs join the library automatically', 'More reliable voice commands: the mic no longer reacts to speech without saying "TAMI", phrases like "stop playing", "sleep in 30 minutes" and "pon música" now work, and TAMI holds the mic while she speaks'],
    es: ['Pestaña "Celular": búsqueda y cómo ordenar las canciones del PC por título, artista o álbum', 'El servidor acompañante lee título/artista/álbum reales de las canciones del PC (MP3/FLAC/WAV) y detecta solo cuando entra música nueva', 'Lo que sonaba en el PC se puede restaurar en el celular, y las canciones nuevas del PC entran solas a la biblioteca', 'Comandos de voz más fiables: el micrófono ya no reacciona a conversaciones sin decir "TAMI", frases como "deja de sonar", "duerme en 30 minutos" y "pon música" ahora funcionan, y TAMI sostiene el micrófono mientras habla']
  },
  '1.51': {
    pt: ['Corrige a música que não mudava ao apertar "próxima" na notificação (ou no botão do fone/Bluetooth) quando o app estava em segundo plano, principalmente com "repetir uma" ligado', 'A notificação agora mostra a música que está tocando na hora: título, artista e o botão de tocar/pausar mudam junto com a faixa', 'O botão de tocar/pausar da notificação não fica mais invertido: ele pausa quando está tocando e toca quando está pausado', 'Corrige as duas músicas tocando ao mesmo tempo quando a faixa seguinte ainda não tinha sido copiada para o player nativo', 'A fila não se perde mais: ao voltar para o app depois de trocar de música pela notificação, todas as músicas continuam na fila na ordem certa', 'Fechar a notificação durante uma música em formato especial (WMA/APE/WavPack…) agora volta o app para o estado normal, sem ficar travado no player'],
    en: ['Fixes the song not changing when pressing "next" on the notification (or the headset/Bluetooth button) with the app in the background, especially with "repeat one" on', 'The notification now shows the song that is playing right away: title, artist and the play/pause button follow the track', 'The notification play/pause button is no longer inverted: it pauses while playing and plays while paused', 'Fixes two songs playing at once when the next track had not been copied to the native player yet', 'The queue is no longer lost: coming back to the app after switching songs from the notification keeps every song, in the right order', 'Closing the notification during a song in a special format (WMA/APE/WavPack…) now returns the app to its normal state instead of sticking on the player'],
    es: ['Corrige la canción que no cambiaba al pulsar "siguiente" en la notificación (o el botón de los auriculares/Bluetooth) con la app en segundo plano, sobre todo con "repetir una" activado', 'La notificación ahora muestra la canción que suena en el momento: título, artista y el botón de reproducir/pausar cambian con la pista', 'El botón de reproducir/pausar de la notificación ya no está invertido: pausa cuando está sonando y reproduce cuando está pausado', 'Corrige las dos canciones sonando a la vez cuando la pista siguiente todavía no se había copiado al reproductor nativo', 'La lista ya no se pierde: al volver a la app después de cambiar de canción desde la notificación, todas las canciones siguen en la lista en el orden correcto', 'Cerrar la notificación durante una canción en formato especial (WMA/APE/WavPack…) ahora devuelve la app a su estado normal, sin quedarse enganchada en el reproductor']
  },
  '1.53': {
    pt: ['Novo: segure uma música com o dedo para marcar várias de uma vez — aparece o quadradinho em cada uma e uma barra em cima mostrando quantas estão selecionadas, com "Selecionar tudo" e "Excluir"', 'Excluir várias músicas de uma vez tira elas das playlists, dos favoritos e da fila, com confirmação antes de apagar', 'Voltar ou trocar de aba durante a seleção encerra a seleção em vez de mudar de tela, e a busca também limpa as marcações', 'Correção: a capa das músicas continua aparecendo no lugar certo durante a seleção múltipla', 'Correção: a atualização agora instala por cima do app antigo — a assinatura do APK foi corrigida e a versão/build do app voltaram a aparecer certas'],
    en: ['New: long-press a song to select several at once — a checkbox shows on each one and a bar on top counts them, with "Select all" and "Delete"', 'Deleting several songs at once also removes them from playlists, favorites and the queue, asking for confirmation first', 'Going back or switching tabs during the selection ends the selection instead of changing screen, and searching clears the marks too', 'Fix: song covers still render in the right spot during multi-select', 'Fix: the update now installs over the old app — the APK signature was corrected and the app version/build are accurate again'],
    es: ['Nuevo: mantén una canción pulsada para marcar varias a la vez — aparece el cuadradinho en cada una y una barra arriba con cuántas están seleccionadas, con "Seleccionar todo" y "Eliminar"', 'Eliminar varias canciones a la vez también las quita de las listas, de los favoritos y de la cola, pidiendo confirmación antes', 'Volver o cambiar de pestaña durante la selección termina la selección en vez de cambiar de pantalla, y la búsqueda también limpia las marcas', 'Corrección: las portadas de las canciones siguen apareciendo en su sitio durante la selección múltiple', 'Corrección: la actualización ahora se instala encima de la app vieja — se corrigió la firma del APK y la versión/build de la app vuelven a estar correctas']
  },
  '1.41': {
    pt: ['Novo: trocar de vídeo/música no palco do YouTube agora recria o player do zero na hora — quem entra depois continua assistindo, em sincronia com a sala', 'Correção: mudar de mídia durante o YouTube não deixa mais tela preta nem player travado — o palco destrói e remonta o player do YouTube do zero, mantendo a sala em sincronia'],
    en: ['New: switching video/song on the YouTube stage now rebuilds the player from scratch on the spot — anyone who joins later keeps watching, in sync with the room', 'Fix: switching media mid-YouTube no longer leaves a black screen or a stuck player — the stage destroys and rebuilds the YouTube player from scratch, keeping the room in sync'],
    es: ['Nuevo: cambiar de vídeo/canción en el escenario de YouTube ahora recrea el reproductor desde cero al instante — quien entra después sigue viendo, en sincronía con la sala', 'Corrección: cambiar de medio durante YouTube ya no deja pantalla negra ni reproductor trabado — el escenario destruye y remonta el reproductor de YouTube desde cero, manteniendo la sala en sincronía']
  },
  '1.36': {
    pt: ['O servidor do PC agora serve também vídeos: a aba "Celular" lista os vídeos da pasta e um toque salva ou assiste na hora', 'Nova aba "Sala" (watch party na LAN): crie uma sala e compartilhe o código, ou entre no código de quem criou', 'No palco da sala você escolhe o vídeo/música do servidor (ou cola um link) e todos veem em sincronia — play, pausa e avanço são espelhados na hora', 'A sala mostra quem está junto (lista de participantes) e encerra sozinha se todos saírem', 'A sala ganhou bate-papo (chat) ao vivo para combinar o próximo vídeo enquanto todos seguem o palco', 'O servidor agora expõe um link público para as salas: com um túnel (Cloudflare Tunnel/ngrok/bore) amigos de longe entram com o código', 'A sala virou um centro do servidor: mostra claramente o estado da conexão, o endereço em uso, o link público pra convidar amigos (com copiar/compartilhar) e o acesso às Salas', 'No palco dá pra escolher também vídeos do YouTube colando o link ou o ID: todos assistem na própria conta do YouTube, em sincronia com o resto da sala', 'A aba Celular ganhou "copiar link": um toque pega o endereço (público, se houver túnel) pra mandar pro amigo'],
    en: ['The PC server now serves videos too: the "Phone" tab lists the videos in the folder and one tap saves or watches them right away', 'New "Room" tab (LAN watch party): create a room and share the code, or join with someone\'s code', 'On the room\'s stage you pick the server video/song (or paste a link) and everyone watches in sync — play, pause and seeking mirror instantly', 'The room shows who\'s in (participant list) and closes itself once everyone leaves', 'The room now has a live chat to agree on the next video while everyone follows the stage', 'The server now exposes a public link for rooms: with a tunnel (Cloudflare Tunnel/ngrok/bore) far-away friends join with the code', 'The Phone tab became a server center: it clearly shows connection state, the address in use, the public link to invite friends (copy/share) and access to Rooms', 'On the stage you can also pick YouTube videos by pasting the link or the ID: everyone watches on their own YouTube account, in sync with the rest of the room', 'The Phone tab got "copy link": one tap grabs the address (public, if tunneled) to send to a friend'],
    es: ['El servidor del PC ahora sirve también vídeos: la pestaña "Celular" lista los vídeos de la carpeta y un toque los guarda o los reproduce al instante', 'Nueva pestaña "Sala" (watch party en la LAN): crea una sala y comparte el código, o entra con el código de quien la creó', 'En el escenario de la sala eliges el vídeo/canción del servidor (o pegas un enlace) y todos lo ven en sincronía — reproducir, pausar y avanzar se reflejan al momento', 'La sala muestra quiénes están (lista de participantes) y se cierra sola si todos se van', 'La sala ahora tiene bate-papo (chat) en vivo para combinar el siguiente vídeo mientras todos siguen el escenario', 'El servidor expone un link público para salas: con un túnel (Cloudflare Tunnel/ngrok/bore) los amigos de lejos entran con el código', 'La pestaña Celular se volvió un centro del servidor: muestra el estado de la conexión, la dirección en uso, el enlace público para invitar amigos (copiar/compartir) y el acceso a Salas', 'En el escenario también puedes elegir vídeos de YouTube pegando el enlace o el ID: todos ven en su propia cuenta de YouTube, en sincronía con el resto de la sala']
  },
};
function changelogList(ver) {
  let c = CHANGELOG[String(ver)];
  if (!c) {
    let best = '';
    for (const k in CHANGELOG) {
      if (Object.prototype.hasOwnProperty.call(CHANGELOG, k) && versionNewer(k, best)) best = k;
    }
    c = CHANGELOG[best];
  }
  if (!c) return [];
  const arr = c[state.lang] || c.pt;
  return Array.isArray(arr) ? arr : [];
}
function changelogHtml(ver) {
  const list = changelogList(ver);
  if (!list.length) return '';
  return `<div class="section">✨ Novidades</div>` +
    list.map((x) => `<div class="mrow" style="gap:10px;align-items:flex-start;padding:6px 0"><span style="color:var(--primary)">▶</span><div style="flex:1">${esc(x)}</div></div>`).join('');
}
function openWhatsNew(ver) {
  const list = changelogList(ver);
  $('modal').innerHTML = `<h3>✨ Novidades da TAMI ${esc(ver)}</h3>
    <div class="section">${list.length ? list.map((x) => `<div class="mrow" style="gap:10px;align-items:flex-start;padding:8px 0"><span style="color:var(--primary)">▶</span><div style="flex:1">${esc(x)}</div></div>`).join('') : 'Sem detalhes para esta versão.'}</div>
    <div id="modal-actions"><button class="btn" onclick="closeModal()">OK</button></div>`;
  $('modal-wrap').classList.add('show');
}
async function maybeShowWhatsNew() {
  try {
    if (updateAvailable()) return;
    const inst = installedVersion();
    if (!inst) return;
    let seen = '';
    try { seen = (await getKV('lastSeenVer')) || ''; } catch (e) {}
    if (!versionNewer(inst, seen)) return;
    try { await putKV('lastSeenVer', inst); } catch (e) {}
    if (changelogList(inst).length) openWhatsNew(inst);
  } catch (e) {}
}
function showUpdateDialog() {
  if (!APK_INFO || !APK_INFO.ver || !APK_INFO.url || !updateAvailable()) return;
  try { if (localStorage.getItem('tami-update-seen') === APK_INFO.ver) return; } catch (e) {}
  const inst = installedVersion();
  $('modal').innerHTML = `<h3>🚀 Atualização disponível</h3>
    <div class="section">Saiu a TAMI <b>${esc(APK_INFO.ver)}</b> e a sua é a ${esc(inst || '?')}. Quer baixar e instalar agora?</div>
    ${changelogHtml(APK_INFO.ver)}
    <div id="modal-actions">
      <button class="btn secondary" onclick="dismissUpdate()">Agora não</button>
      <button class="btn" onclick="closeModal();downloadApk()">⬇ Baixar e instalar</button>
    </div>`;
  $('modal-wrap').classList.add('show');
}
const ACCENTS = ['cyan', 'roxo', 'rosa', 'azul', 'verde', 'laranja'];
const ACCENT_COLORS = { cyan: '#00E5FF', roxo: '#B388FF', rosa: '#FF6EC7', azul: '#54A0FF', verde: '#5CD859', laranja: '#FF9F43' };
function applyTheme() {
  document.documentElement.classList.toggle('light', (state.theme || 'dark') === 'light');
  document.documentElement.setAttribute('data-accent', ACCENTS.includes(state.accent) ? state.accent : 'cyan');
  const mt = document.querySelector('meta[name="theme-color"]');
  if (mt) mt.content = ACCENT_COLORS[state.accent] || '#B388FF';
}
function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  applyTheme();
  putKV('theme', state.theme);
  const i = $('theme-ic'); if (i) i.textContent = state.theme === 'light' ? '🌙' : '☀️';
  const m = $('themes-modal-sub');
  if (m) m.textContent = L(state.theme === 'light' ? 'themeLight' : 'themeDark');
}
function openThemes() {
  const list = $('modal');
  const clamp = (name, color) => `<span style="display:inline-block;width:20px;height:20px;border-radius:50%;background:${color};box-shadow:0 0 8px ${color}aa;border:2px solid ${state.accent === name ? '#fff' : 'transparent'}"></span>`;
  list.innerHTML = `<h3>🎨 ${L('themeTitle')}</h3>
    <div class="section">${L('themeDark')} / ${L('themeLight')}</div>
    <div class="mrow" onclick="toggleTheme()"><span class="art ${state.theme === 'light' ? 'grad-b' : 'grad-a'}">${state.theme === 'light' ? '☀️' : '🌙'}</span><div class="mid"><div class="it-title">${state.theme === 'light' ? L('themeLight') : L('themeDark')}</div><div class="it-sub" id="themes-modal-sub">Tocar para alternar</div></div></div>
    <div class="section">Cor</div>
    <div class="v-grid" style="grid-template-columns:repeat(3,1fr)">` +
    ACCENTS.map((a) => `<div class="v-card ${state.accent === a ? 'on' : ''}" style="align-items:center;gap:6px;padding:12px 6px" onclick="setAccent('${a}')"><div class="v-ic" style="color:${ACCENT_COLORS[a]}">🎨</div><div class="v-l" style="font-size:12px">${a}</div></div>`).join('') +
    `</div>
    <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
  $('modal-wrap').classList.add('show');
}
function setAccent(code) {
  if (!ACCENTS.includes(code)) return;
  state.accent = code;
  applyTheme();
  putKV('accent', state.accent);
  closeModal();
  openThemes();
}
function cycleSpeed() {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  const s = SPEEDS[speedIdx];
  audio.playbackRate = s; video.playbackRate = s;
  $('p-speed').textContent = s + 'x';
}
async function saveNick() {
  state.nick = $('nick-in').value.trim();
  await putKV('nick', state.nick);
  $('profile-avatar').textContent = state.nick ? initials(state.nick) : 'P';
  closeModal();
  toast('Perfil salvo');
}

// ---------- Import UI ----------
async function pickMediaFolder() {
  if (!window.showDirectoryPicker) { toast('Pasta requer Chrome/Edge no Windows'); return null; }
  const dir = await window.showDirectoryPicker({ mode: 'read' });
  const files = [];
  async function walk(d) {
    for await (const [name, h] of d.entries()) {
      if (h.kind === 'file' && /\.(mp3|m4a|flac|ogg|wav|aac|opus|mp4|mkv|webm|mov|avi)$/i.test(name)) {
        const f = await h.getFile();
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
async function pickFolder() {
  try {
    const r = await pickMediaFolder();
    if (!r) return;
    if (!r.songs.length && !r.vids.length) { toast('Nenhum arquivo de mídia na pasta'); return; }
    if (r.songs.length) await importFiles(r.songs, 'song');
    if (r.vids.length) await importFiles(r.vids, 'video');
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Erro ao ler pasta');
  }
}
async function pickNovidades() {
  toast('Buscando novidades na pasta…');
  const wasSongs = state.songs.length, wasVids = state.videos.length;
  try {
    const r = await pickMediaFolder();
    if (!r) return;
    if (!r.songs.length && !r.vids.length) { toast('Nenhum arquivo de mídia na pasta'); return; }
    if (r.songs.length) await importFiles(r.songs, 'song');
    if (r.vids.length) await importFiles(r.vids, 'video');
    const novas = (state.songs.length - wasSongs) + (state.videos.length - wasVids);
    toast(novas ? 'Novidades importadas: ' + novas : 'Pasta já estava em dia — nada novo 😊');
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Erro ao ler pasta');
  }
}
async function checkNovidades() {
  toast('Buscando novidades de versão…');
  try {
    await loadApkInfo();
    const { build, ver, url } = APK_INFO;
    if (!ver || !url) throw new Error('sem versão');
    const last = await getKV('lastNotified');
    if (!last || last !== ver) {
      putKV('lastNotified', ver);
      const inst = installedVersion();
      const upd = updateAvailable() ? '<div class="it-sub">Atualização disponível no GitHub · tocar para instalar</div>' : '<div class="it-sub">Versão mais recente no GitHub</div>';
      const list = $('modal');
      list.innerHTML = `<h3>Novidades!</h3>
        <div class="mrow" onclick="closeModal();downloadApk()"><span class="art grad-e">🤖</span><div class="mid"><div class="it-title">TAMI Android ${esc(ver)}</div>${upd}</div><span style="color:var(--primary);font-size:20px">⤓</span></div>
        ${inst ? `<div class="section">Instalada: ${esc(inst)}</div>` : ''}
        <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
      $('modal-wrap').classList.add('show');
    } else {
      const inst = installedVersion() || APK_INFO.ver;
      const list = $('modal');
      list.innerHTML = `<h3>✅ ${L('novLatestTitle')}</h3>
        <div class="section">${L('novLatestSub')}</div>
        <div class="mrow"><span class="art grad-c">🎉</span><div class="mid"><div class="it-title">${esc(inst)}</div><div class="it-sub">${L('novLatest')}</div></div></div>
        <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">${L('btnClose')}</button></div>`;
      $('modal-wrap').classList.add('show');
    }
  } catch (e) { toast('Sem conexão com o GitHub'); }
}

// ---------- Duplicadas ----------
function dupKey(s) {
  const t = String(s.title || s.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const a = String(s.artist || '').trim().toLowerCase();
  return (t || '?') + '|' + a;
}
function findDuplicates() {
  const groups = new Map();
  for (const s of state.songs) {
    const k = dupKey(s);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
async function removeDuplicates() {
  const groups = findDuplicates();
  const extras = groups.reduce((acc, g) => acc.concat(g.slice(1)), []);
  if (!extras.length) {
    djSpeak(L('dupNone'));
    toast('Nenhuma duplicada encontrada 😊');
    return;
  }
  const list = $('modal');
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
function confirmByVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Voz não suportada — toque em "Remover".'); return; }
  const ids = [];
  for (const g of findDuplicates()) ids.push(...g.slice(1).map((s) => s.id));
  if (!ids.length) { toast('Nada a remover'); return; }
  djSpeak(L('dupAsk'));
  const r = new SR();
  r.lang = LANG_LOCALES[state.lang] || 'pt-BR'; r.continuous = false; r.interimResults = false; r.maxAlternatives = 3;
  let done = false;
  const finish = () => { done = true; try { r.stop(); } catch (e) {} r.onresult = r.onerror = r.onend = null; };
  r.onresult = (ev) => {
    const t = djNorm((ev.results[ev.results.length - 1][0] || {}).transcript || '');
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
function purgeSongsFromState(ids) {
  const set = new Set(ids.map((x) => String(x)));
  const curId = state.current ? String(state.current.id) : '';
  const before = state.queue.length;
  const removedBefore = state.queue.slice(0, Math.max(0, state.queueIndex)).filter((x) => set.has(String(x.id))).length;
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
async function deleteDupes(idsArg) {
  let ids = idsArg;
  if (!ids) {
    ids = [];
    for (const g of findDuplicates()) ids.push(...g.slice(1).map((s) => s.id));
  }
  if (!ids.length) return;
  closeModal();
  for (const id of ids) {
    const it = state.songs.find((x) => x.id === id);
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
let multiSelect = false;
let selectedIds = new Set();
let searchTimer = 0;

function enterMultiSelect() {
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

function exitMultiSelect() {
  multiSelect = false;
  selectedIds.clear();
  $('select-bar').classList.remove('show');
  $('search-wrap').style.display = '';
  $('back').style.display = '';
  $('title').style.display = '';
  $('addPlaylistBtn').style.display = '';
  document.querySelectorAll('.item.select-mode').forEach((el) => {
    el.classList.remove('select-mode');
    const cb = el.querySelector('.checkbox');
    if (cb) cb.classList.remove('checked');
  });
  updateSelectCount();
}

function cancelMultiSelect() {
  exitMultiSelect();
}

function updateSelectCount() {
  const c = selectedIds.size;
  const el = $('select-count');
  if (el) el.textContent = c === 1 ? '1 selecionada' : c + ' selecionadas';
  const btns = $('select-bar') ? $('select-bar').querySelectorAll('.btn') : [];
  // a barra tem 3 botões: 0 cancelar, 1 selecionar tudo, 2 excluir
  if (btns[2]) btns[2].disabled = c === 0;
}

function toggleSongSelect(id, cbEl) {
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

function selectAllSongs() {
  // qualquer lista da aba ativa (músicas ou favoritos), não só #songs-list
  const list = document.querySelector('.tab.active .list');
  if (!list) return;
  const all = Array.from(list.querySelectorAll('.item'));
  if (all.length === 0) return;
  const allSelected = selectedIds.size === all.length;
  if (allSelected) {
    selectedIds.clear();
    all.forEach((el) => { const cb = el.querySelector('.checkbox'); if (cb) cb.classList.remove('checked'); });
  } else {
    all.forEach((el) => {
      const id = el.dataset.songId;
      if (id) selectedIds.add(id);
      const cb = el.querySelector('.checkbox'); if (cb) cb.classList.add('checked');
    });
  }
  updateSelectCount();
}

async function deleteSelectedSongs() {
  if (selectedIds.size === 0) return;
  const n = selectedIds.size;
  const msg = n === 1 ? 'Excluir 1 música selecionada? Ela também sai das playlists e favoritos.' : `Excluir ${n} músicas selecionadas? Elas também saem das playlists e favoritos.`;
  if (!confirm(msg)) return;
  const ids = Array.from(selectedIds);
  // reutiliza lógica similar a deleteDupes
  for (const id of ids) {
    const it = state.songs.find((x) => x.id === id);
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

async function delVideo(id) {
  const v = state.videos.find((x) => x.id === id);
  if (!v) return;
  await delObj('videos', id);
  state.videos = state.videos.filter((x) => x.id !== id);
  renderVideos($('videos-list'));
  toast('Vídeo removido');
}
async function delSong(id) {
  if (!confirm('Excluir esta música? Ela também sai das playlists e favoritos.')) return;
  const wasCurrent = state.current && state.current.id === id;
  const old = state.songs.find((x) => x.id === id);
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

// ---------- Remote control (celular via telemetria) ----------
let phoneTimer = 0;
function fmtClock(ms) { return fmtTime(ms || 0); }
function phoneStatusLine() {
  const p = state.phone;
  const dev = (p.dev || '').slice(0, 8);
  const app = p.state && p.state.app ? ' · TAMI ' + p.state.app : '';
  if (p.online) return `<span class="dot on" style="display:inline-block"></span> Celular conectado (${esc(dev)}${app})`;
  return '<span class="dot" style="display:inline-block"></span> Celular offline — abra o TAMI no Android';
}
function phonePlaying() {
  const s = state.phone.state;
  return s && s.playing && s.current;
}
async function pollRemote() {
  if (!getRemote()) { state.phone.online = false; try { renderPhone(); } catch (e) {} return; }
  try {
    const r = await fetch(getRemote() + '/remote', { cache: 'no-store', headers: remoteHeaders() });
    if (!r.ok) throw new Error('!ok');
    const d = await r.json();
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
async function sendCmd(cmd, value) {
  try {
    await fetch(getRemote() + '/cmd', {
      method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ cmd, value })
    });
  } catch (e) { toast('Sem conexão com o servidor do celular.'); }
}
function companionExec(cmd, value) {
  try {
    switch (cmd) {
      case 'toggle': togglePlay(); break;
      case 'next': pjNext(); break;
      case 'prev': prev(); break;
      case 'seek': {
        const t = Math.max(0, (+value || 0) / 1000);
        if (state.current && state.current.type === 'video') video.currentTime = t;
        else audio.currentTime = t;
        break;
      }
      case 'volume': {
        const v = Math.min(100, Math.max(0, +value || 0)) / 100;
        audio.volume = v; video.volume = v;
        break;
      }
    }
  } catch (e) {}
}
function companionState() {
  const el = state.current && state.current.type === 'video' ? video : audio;
  const cur = state.current ? {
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
function publishState() {
  if (!state.db) return;
  // Precisa usar o mesmo endereco configurado na aba Celular: com '/api/state'
  // relativo o estado ia para o servidor da propria pagina, e nao para o PC.
  const base = getRemote();
  try { fetch(base + '/api/state', { method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ dev: state.nick || navigator.platform || 'PC', state: companionState() }) }).catch(() => {}); } catch (e) {}
}
let companionEvents = null;
let companionTimer = 0;
async function probeCompanion() {
  try {
    const base = getRemote();
    const r = await fetch(base + '/__companion__', { cache: 'no-store', headers: remoteHeaders() });
    if (!r.ok) return;
    await r.json();
    window.__COMPANION__ = true;
    toast('Modo acompanhante ativo — aba Celular conectada.');
    if (companionEvents) { try { companionEvents.close(); } catch (e) {} companionEvents = null; }
    if (companionTimer) { clearInterval(companionTimer); companionTimer = 0; }
    // EventSource nao aceita cabecalhos: o token vai na query (?t=).
    const es = new EventSource(base + '/api/events' + remoteQuery());
    es.onmessage = (ev) => {
      try {
        const m = JSON.parse(ev.data);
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
function stopCompanion() {
  if (companionEvents) { try { companionEvents.close(); } catch (e) {} companionEvents = null; }
  if (companionTimer) { clearInterval(companionTimer); companionTimer = 0; }
}
window.addEventListener('pagehide', () => { stopCompanion(); stopYtTicker(); });
function phoneSet() {
  let v = ($('phone-addr').value || '').trim().replace(/\/+$/, '');
  if (!v) { toast('Digite o endereço do servidor.'); return; }
  if (!/^https?:\/\//i.test(v)) v = 'http://' + v;
  // O token do servidor pode vir na query: http://ip:8081?t=SEGREDO.
  // Ele e guardado separado e vai no cabecalho das requisicoes.
  try {
    const u = new URL(v);
    const t = u.searchParams.get('t');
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
function phoneTokenSet() {
  const el = $('phone-token');
  const t = el ? String(el.value || '').trim() : '';
  REMOTE_TOKEN = t;
  try { t ? localStorage.setItem('tami-token', t) : localStorage.removeItem('tami-token'); } catch (e) {}
  toast(t ? L('phoneTokenSet') : L('phoneTokenClear'));
  pollRemote();
}
function phoneTokenClear() {
  REMOTE_TOKEN = '';
  try { localStorage.removeItem('tami-token'); } catch (e) {}
  const el = $('phone-token');
  if (el) el.value = '';
  toast(L('phoneTokenClear'));
  pollRemote();
}
// navigator.clipboard so existe em contexto seguro (https/localhost). Na LAN
// (http://192.168.x.x:8081) ele e undefined e a chamada estourava. O fallback
// usa um textarea temporario, que funciona em qualquer contexto.
function copyToClipboard(text) {
  const t = String(text || '');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(t).then(() => true).catch(() => fallbackCopy(t));
    }
  } catch (e) {}
  return Promise.resolve(fallbackCopy(t));
}
function fallbackCopy(t) {
  try {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}
function phoneCopyLink() {
  const pub = (state.phone.server && state.phone.server.publicUrl) || getRemote();
  copyToClipboard(pub).then((ok) => toast(ok ? L('roomLinkCopied') : pub));
}
function phoneShareLink() {
  const pub = (state.phone.server && (state.phone.server.publicUrl || state.phone.server.url)) || getRemote();
  try {
    if (navigator.share) {
      navigator.share({ title: 'Servidor TAMI', text: 'Servidor TAMI: ' + pub, url: pub }).catch(() => {});
    } else {
      copyToClipboard(pub).then((ok) => toast(ok ? L('roomLinkCopied') : pub));
    }
  } catch (e) {}
}
function roomInviteText() {
  const pub = state.phone.server && (state.phone.server.publicUrl || state.phone.server.url);
  if (!pub) return state.room.code;
  const host = pub.replace(/^https?:\/\//, '').split(/[:/?#]/)[0];
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/.test(host)) return state.room.code;
  return '🫂 Sala TAMI ' + state.room.code + ' · servidor: ' + pub;
}
function phonePlay() { sendCmd('toggle'); }
function phonePrev() { sendCmd('prev'); }
function phoneNext() { sendCmd('next'); }
function phoneSeekNow(v) { sendCmd('seek', Math.round(+v * 1000)); }
function phoneVolume(v) { sendCmd('volume', Math.round(+v * 100)); }
function phoneReload() {
  pollRemote().then(() => toast('Lista do celular atualizada.'));
}
async function companionRestore() {
  try {
    const r = await fetch(getRemote() + '/remote', { cache: 'no-store' });
    if (!r.ok) return;
    const d = await r.json();
    const st = d.state || {};
    const q = Array.isArray(st.queue) ? st.queue.filter((x) => x && x.id) : [];
    if (!q.length || !(state.songs || []).length) return;
    const pool = new Map(state.songs.map((s) => [s.id, s]));
    const list = [];
    for (const x of q) { const sm = pool.get(x.id); if (sm) list.push(sm); }
    if (!list.length) return;
    const curId = st.current && st.current.id;
    let idx = curId ? list.findIndex((s) => s.id === curId) : 0;
    if (idx < 0) idx = 0;
    state.queue = list;
    state.queueIndex = idx;
    playCurrent();
    const el = state.current && state.current.type === 'video' ? video : audio;
    if (el) {
      const pauseIfPaused = () => { if (st.playing === false) { try { el.pause(); } catch (e) {} } };
      const pos = (Number(st.positionMs) || 0) / 1000;
      const applyPos = () => {
        try { if (pos > 0) el.currentTime = pos; pauseIfPaused(); } catch (e) {}
      };
      if (el.readyState >= 1) applyPos();
      else el.addEventListener('loadedmetadata', applyPos, { once: true });
      pauseIfPaused();
    }
  } catch (e) {}
}
async function autoImportCompanion(v) {
  try {
    const r = await fetch(getRemote() + '/remote', { cache: 'no-store' });
    if (!r.ok) return;
    const d = await r.json();
    const list = (d.songs && d.songs.songs) || [];
    if (!list.length) return;
    const existing = new Set((state.songs || []).map((s) => s.url).filter(Boolean));
    let added = 0;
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
function renderPhone() {
  const cv = $('phone-view');
  if (!cv) return;
  const wasQ = document.activeElement && document.activeElement.id === 'phone-q';
  const addrEl = $('phone-addr');
  // O polling de 3s redesenha a aba inteira. Sem guardar o rascunho do
  // endereco, tudo que o usuario digitava era apagado a cada rodada.
  if (addrEl && document.activeElement !== addrEl) phoneAddrDraftValue = addrEl.value;
  const wasAddr = document.activeElement && document.activeElement.id === 'phone-addr';
  const wasToken = document.activeElement && document.activeElement.id === 'phone-token';
  const tokenEl = $('phone-token');
  // Mesmo problema do endereco: o token digitado sumia no redesenho.
  if (tokenEl && document.activeElement !== tokenEl) phoneTokenDraftValue = tokenEl.value;
  const p = state.phone;
  const s = p.state || {};
  const cur = s.current || null;
  const q = s.queue && s.queue.length ? s.queue : [];
  const songs = p.songs || [];
  const pub = (p.server && (p.server.publicUrl || p.server.url)) || getRemote();
  const pubHost = pub.replace(/^https?:\/\//, '').split(/[:/?#]/)[0];
  const isPubRemote = /^https:\/\//i.test(pub) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/.test(pubHost);
  let html = `<div class="phone-card">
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
    const playing = phonePlaying();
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
      const active = cur && cur.id === x.id;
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
    const filtered = phoneApply(songs);
    if (filtered.length) {
      const showAll = !!phoneSearch || filtered.length <= 50;
      const list = showAll ? filtered : filtered.slice(0, 50);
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

  const pvids = p.videos || [];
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
  const sk = $('phone-seek');
  if (sk) {
    sk.oninput = () => { phoneSeekNow(sk.value); };
    sk.ontouchstart = (e) => e.stopPropagation();
  }
  const vl = $('phone-vol');
  if (vl) {
    let t = 0;
    vl.oninput = () => { clearTimeout(t); t = setTimeout(() => phoneVolume(vl.value), 250); };
  }
  const qe = $('phone-q');
  if (qe) {
    qe.value = phoneSearch;
    qe.oninput = () => { phoneSearch = qe.value; renderPhone(); };
    qe.onpointerup = (e) => e.stopPropagation();
    if (wasQ) qe.focus();
  }
  const ae = $('phone-addr');
  if (ae) {
    ae.onpointerup = (e) => e.stopPropagation();
    ae.oninput = () => { phoneAddrDraftValue = ae.value; };
    if (wasAddr) { try { ae.focus(); ae.setSelectionRange(ae.value.length, ae.value.length); } catch (e) {} }
  }
  const te = $('phone-token');
  if (te) {
    te.onpointerup = (e) => e.stopPropagation();
    te.oninput = () => { phoneTokenDraftValue = te.value; };
    if (wasToken) { try { te.focus(); te.setSelectionRange(te.value.length, te.value.length); } catch (e) {} }
  }
  const so = $('phone-sort');
  if (so) {
    so.onchange = () => { phoneSort = so.value; renderPhone(); };
    so.onpointerup = (e) => { e.stopPropagation(); };
  }
  cv.querySelectorAll('[data-pvi]').forEach((row) => {
    row.onclick = () => {
      const x = pvids[+row.dataset.pvi];
      if (x && x.url) playRemoteItem({ url: x.url, title: x.title, artist: x.artist || '', durationMs: x.durationMs || 0, video: true });
    };
  });
}
let phoneSearch = '';
let phoneSort = 'orig';
let phoneAddrDraftValue = '';
let phoneTokenDraftValue = '';
function phoneAddrDraft() {
  return phoneAddrDraftValue || getRemote();
}
function phoneApply(list) {
  let l = list;
  if (phoneSearch) {
    const q = phoneSearch.trim().toLowerCase();
    l = l.filter((x) =>
      (x.title || '').toLowerCase().includes(q) ||
      (x.artist || '').toLowerCase().includes(q) ||
      (x.album || '').toLowerCase().includes(q));
  }
  if (phoneSort !== 'orig') {
    const key = phoneSort;
    l = l.slice().sort((a, b) => String(a[key] || '').localeCompare(String(b[key] || ''), 'pt'));
  }
  return l;
}
function startPhonePoll() {
  clearInterval(phoneTimer);
  phoneTimer = setInterval(pollRemote, 3000);
  pollRemote();
}

// ---------- Vídeos do computador (servidor) ----------
function playRemoteItem(item) {
  if (!item || !item.url) return;
  try { djExit(); } catch (e) {}
  audio.pause(); video.pause();
  releaseVideoUrl();
  const it = {
    id: 'rem-' + Math.random().toString(36).slice(2, 10),
    title: item.title || 'Mídia', artist: item.artist || '',
    album: item.album || UNKNOWN, durationMs: item.durationMs || 0,
    type: item.video ? 'video' : 'song', url: item.url, blob: null
  };
  state.current = it;
  openPlayer();
  renderPlayer();
  const el = it.type === 'video' ? video : audio;
  showEl(it.type === 'video' ? 'video' : 'audio');
  el.src = item.url;
  el.play().catch(() => {});
}
async function autoImportCompanionVideos(list) {
  try {
    const r = await fetch(getRemote() + '/remote', { cache: 'no-store' });
    if (!r.ok) return;
    const d = await r.json();
    const vids = list || (d.songs && d.songs.videos) || [];
    if (!vids.length) { toast(L('phNoVidServer')); return; }
    const existing = new Set((state.videos || []).map((v) => v.url).filter(Boolean));
    let added = 0;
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

// ---------- Salas (watch party na LAN) ----------
function roomEl() { return state.current && state.current.type === 'video' ? video : audio; }
async function roomCmd(payload) {
  try {
    const r = await fetch(getRemote() + '/api/room/' + state.room.code + '/cmd', {
      method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ key: state.room.key, evt: payload })
    });
    return r.ok;
  } catch (e) { toast(L('roomNoConn')); return false; }
}
function roomReset(closed) {
  roomStopStream();
  ytStop();
  state.room = { role: 'off', code: '', key: '', nick: '', media: null, playing: false, positionMs: 0, members: [], messages: [], sse: null, timer: 0, poll: 0, retry: 0 };
  if ($('room-view')) roomRender();
  if (closed) toast(L('roomClosed'));
}
// Desliga so o SSE. Os timers (host tick e poll) tem vida propria: se o
// roomSub limpasse tudo, uma queda de Wi-Fi parava a transmissao da sala.
function roomStopSse() {
  if (state.room.sse) { try { state.room.sse.close(); } catch (e) {} state.room.sse = null; }
  if (state.room.retry) { clearTimeout(state.room.retry); state.room.retry = 0; }
}
function roomStopStream() {
  roomStopSse();
  if (state.room.timer) { clearInterval(state.room.timer); state.room.timer = 0; }
  if (state.room.poll) { clearInterval(state.room.poll); state.room.poll = 0; }
  state.room._sentPlaying = undefined; state.room._sentPos = 0;
}
function roomSub() {
  roomStopSse();
  try {
    const es = new EventSource(getRemote() + '/api/room/' + state.room.code + '/events' + remoteQuery());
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
async function roomPoll() {
  const r = state.room;
  if (r.role === 'off' || !r.code) return;
  try {
    const res = await fetch(getRemote() + '/api/room/' + r.code, { cache: 'no-store', headers: remoteHeaders() });
    if (!res.ok) { if (res.status === 404) roomReset(true); return; }
    const snap = await res.json();
    r.members = snap.members || [];
    if (Array.isArray(snap.messages)) {
      const has = new Set(snap.messages.map((m) => m.nick + '|' + m.text));
      const extra = (r.messages || []).filter((m) => !has.has(m.nick + '|' + m.text));
      r.messages = extra.concat(snap.messages).slice(-150);
    }
    if (snap.media) r.media = snap.media;
    r.playing = !!snap.playing;
    r.positionMs = Number(snap.positionMs) || 0;
    if (r.role === 'guest' && r.media && (r.media.url || r.media.videoId)) {
      const cur = state.current;
      const yout = isYtMedia(r.media);
      const needLoad = !cur || (yout ? cur.videoId !== (r.media.videoId || ytParseId(r.media.url)) || cur.url !== r.media.url : cur.url !== r.media.url);
      if (needLoad) {
        loadRoomMedia(r.media, false);
      } else if (yout) {
        if (r.playing !== r._lastSyncPlay || r.positionMs !== r._lastSyncPos) {
          r._lastSyncPlay = r.playing; r._lastSyncPos = r.positionMs;
          applyRoomSync(r.playing, r.positionMs);
        }
      } else {
        const el = roomEl();
        if (el && el.src && state.current && state.current.url === r.media.url) {
          applyRoomSync(r.playing, r.positionMs);
        }
      }
    }
    roomRender();
  } catch (e) {}
}
function roomGuestBackend(evt) {
  if (!evt || !evt.cmd) return;
  if (evt.cmd === 'msg') { roomAddMsg(evt); return; }
  if (state.room.role === 'host' || state.room.role === 'off') return;
  const r = state.room;
  if (evt.cmd === 'media') {
    const m = evt.media || {};
    if (!m.url && !m.videoId) return;
    const yt = isYtMedia(m);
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
function applyRoomSync(playing, pos) {
  const r = state.room;
  if (isYtMedia(r.media)) {
    const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) { r.playing = !!playing; r.positionMs = pos; return; }
    const t = pos / 1000;
    try {
      const cur = p.getCurrentTime() || 0;
      const drift = Math.abs(cur - t);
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
  const el = roomEl();
  if (!el || !el.src) return;
  const t = pos / 1000;
  const drift = Math.abs((el.currentTime || 0) - t);
  if (playing) {
    if (el.paused) {
      try { el.currentTime = t; } catch (e) {}
      const p = el.play();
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
function loadRoomMedia(m, autoplay) {
  audio.pause(); video.pause();
  releaseVideoUrl();
  const it = {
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
    const t = (Number(m.positionMs) || 0) / 1000;
    ytMount(it.videoId, t, autoplay);
    return;
  }
  const el = it.type === 'video' ? video : audio;
  showEl(it.type === 'video' ? 'video' : 'audio');
  const t = (Number(m.positionMs) || 0) / 1000;
  el.src = m.url;
  try { el.currentTime = t; } catch (e) {}
  if (autoplay) el.play().catch(() => {}); else el.pause();
}
function roomCreateApply(nick) {
  (async () => {
    try {
      const res = await fetch(getRemote() + '/api/room', {
        method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ nick })
      });
      if (!res.ok) { toast(L('roomNoConn')); return; }
      const d = await res.json();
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
function roomJoinApply(code, nick) {
  (async () => {
    try {
      const res = await fetch(getRemote() + '/api/room/' + encodeURIComponent(code) + '/join', {
        method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ nick })
      });
      if (!res.ok) { toast(L('roomNotFind')); return; }
      const snap = await res.json();
      state.room = { role: 'guest', code, key: '', nick, media: snap.media || null, playing: snap.playing, positionMs: snap.positionMs || 0, members: snap.members || [], messages: snap.messages || [], sse: null, timer: 0, poll: 0, retry: 0 };
      if (snap.media && (snap.media.url || snap.media.videoId)) loadRoomMedia(snap.media, false);
      roomSub();
      state.room.poll = setInterval(roomPoll, 2500);
      selectTab('room');
      roomRender();
    } catch (e) { toast(L('roomNoConn')); }
  })();
}
function roomCreate() {
  const modal = $('modal');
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
    const nick = ($('r-nick').value || '').trim().slice(0, 32);
    if (!nick) { toast(L('roomNeedNick')); return; }
    closeModal();
    roomCreateApply(nick);
  };
  setTimeout(() => { const n = $('r-nick'); if (n) n.focus(); }, 60);
}
function roomJoin() {
  const modal = $('modal');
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
    const code = ($('r-code').value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const nick = ($('r-nick').value || '').trim().slice(0, 32);
    if (!code) { toast(L('roomNeedCode')); return; }
    if (!nick) { toast(L('roomNeedNick')); return; }
    closeModal();
    roomJoinApply(code, nick);
  };
  setTimeout(() => { const c = $('r-code'); if (c) c.focus(); }, 60);
}
function roomLeave() {
  const r = state.room;
  if (r.role === 'guest' && r.code) {
    try { fetch(getRemote() + '/api/room/' + r.code + '/leave', { method: 'POST', headers: remoteHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ nick: r.nick }) }).catch(() => {}); } catch (e) {}
  } else if (r.role === 'host' && r.code) {
    roomCmd({ cmd: 'close' });
  }
  roomReset(false);
  toast(L('roomAutoLeave'));
}
function roomCopyCode() {
  const pub = state.phone.server && (state.phone.server.publicUrl || state.phone.server.url);
  const invite = roomInviteText();
  const share = () => copyToClipboard(invite).then((ok) => toast(ok ? L('roomCopied') : invite));
  try {
    if (navigator.share && invite !== state.room.code) {
      navigator.share({ title: 'Sala TAMI ' + state.room.code, text: invite, url: pub || '' }).catch(share);
    } else {
      share();
    }
  } catch (e) { share(); }
}
async function roomSendMedia(item) {
  if (state.room.role !== 'host') return;
  const yt = !!(item.videoId || isYtMedia(item));
  const media = {
    url: item.url || (item.videoId ? 'https://www.youtube.com/watch?v=' + item.videoId : ''),
    title: item.title || item.name || 'Mídia',
    artist: item.artist || '', durationMs: item.durationMs || 0,
    video: !!(item.video || item.type === 'video') || yt,
    youtube: yt,
    videoId: item.videoId || ytParseId(item.url || '')
  };
  const ok = await roomCmd({ cmd: 'media', media, positionMs: 0 });
  if (!ok) return;
  state.room.media = media;
  state.room.playing = false;
  state.room.positionMs = 0;
  loadRoomMedia(media, false);
  const el = roomEl();
  if (el && el.src) { try { el.pause(); } catch (e) {} }
  closeModal();
  if (state.tab !== 'room') selectTab('room');
  roomRender();
}
function roomPickMedia() {
  if (state.room.role !== 'host') return;
  const songs = state.phone.songs || [];
  const vids = state.phone.videos || [];
  const modal = $('modal');
  let html = `<h3>🎬 ${esc(L('roomPickTitle'))}</h3><div class="list" style="max-height:52vh;overflow-y:auto;padding:0">`;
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
      const t = row.dataset.pvm;
      const i = +t.slice(1);
      const item = t[0] === 'v' ? vids[i] : songs[i];
      if (item && item.url) roomSendMedia(item);
    };
  });
  $('r-urlbtn').onclick = () => { const b = $('r-urlbox'); b.style.display = 'grid'; };
  $('r-ytbtn').onclick = () => { const b = $('r-ytbox'); b.style.display = 'grid'; };
  $('r-ytgo').onclick = () => {
    const v = ($('r-yturl').value || '').trim();
    const id = ytParseId(v);
    if (!id) { toast(L('ytBad')); return; }
    const title = ($('r-yttitle').value || '').trim();
    closeModal();
    roomSendMedia({ videoId: id, url: 'https://www.youtube.com/watch?v=' + id, title: title || '', video: true });
  };
  $('r-urlgo').onclick = () => {
    const url = ($('r-urlin').value || '').trim();
    if (!url) { toast(L('roomNeedCode')); return; }
    const title = ($('r-title').value || '').trim();
    const video = /\.(mp4|mkv|webm|m4v|mov|avi)(\?|#|$)/i.test(url);
    closeModal();
    roomSendMedia({ url, title: title || url.split('/').pop() || 'Mídia', video });
  };
}
function roomHostTick() {
  const r = state.room;
  if (r.role !== 'host' || !r.media) return;
  let playing, pos;
  if (isYtMedia(r.media)) {
    const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) return;
    try { playing = p.getPlayerState() === 1; pos = Math.round((p.getCurrentTime() || 0) * 1000); } catch (e) { return; }
    try { const d = p.getDuration && p.getDuration(); if (d && !r.media.durationMs) r.media.durationMs = Math.round(d * 1000); } catch (e) {}
  } else {
    const el = roomEl();
    if (!el || !el.src) return;
    playing = !el.paused && !el.ended && !!el.src;
    pos = Math.round((el.currentTime || 0) * 1000);
  }
  r.playing = playing; r.positionMs = pos;
  const bar = $('room-bar');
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
async function roomToggle() {
  const r = state.room;
  if (!r.media) { toast(L('roomPickMediaFirst')); return; }
  if (isYtMedia(r.media)) {
    const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) { toast(L('roomPickMediaFirst')); return; }
    let playing;
    try {
      const playingNow = p.getPlayerState() === 1;
      if (playingNow) p.pauseVideo(); else p.playVideo();
      playing = !playingNow;
      r.playing = playing;
      r.positionMs = Math.round((p.getCurrentTime() || 0) * 1000);
    } catch (e) { return; }
    await roomCmd({ cmd: 'sync', playing, positionMs: r.positionMs, durationMs: r.media.durationMs || 0 });
    roomRender();
    return;
  }
  const el = roomEl();
  if (!el || !el.src) { toast(L('roomPickMediaFirst')); return; }
  if (el.paused || el.ended) safePlay(el); else el.pause();
  state.room.playing = !el.paused && !el.ended && !!el.src;
  state.room.positionMs = Math.round((el.currentTime || 0) * 1000);
  await roomCmd({ cmd: 'sync', playing: state.room.playing, positionMs: state.room.positionMs });
  roomRender();
}
function roomGuestTap() {
  const r = state.room;
  if (isYtMedia(r.media)) {
    const p = ytPlayer;
    if (!p || !p.getPlayerState || !p.getCurrentTime) return;
    const playingNow = p.getPlayerState() === 1;
    try { if (playingNow) p.pauseVideo(); else p.playVideo(); } catch (e) {}
    roomRender();
    return;
  }
  const el = roomEl();
  if (!el || !el.src) return;
  if (el.paused) safePlay(el); else el.pause();
  roomRender();
}
function roomAddMsg(m) {
  if (!m || !m.text) return;
  const r = state.room;
  if (r.role === 'off') return;
  const dup = (r.messages || []).some((x) => x.nick === m.nick && x.text === m.text);
  if (!dup) r.messages = (r.messages || []).concat([{ t: m.t, nick: m.nick, text: m.text }]).slice(-150);
  renderChat();
}
function roomClock(t) {
  if (!t) return '';
  const d = new Date(t);
  return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}
function renderChat() {
  const bx = $('rt-msgs');
  if (!bx) return;
  const near = bx.scrollHeight - bx.scrollTop - bx.clientHeight < 40;
  bx.innerHTML = (state.room.messages || []).map((m) => `<div class="rt-msg"><b>${esc(m.nick || '?')}</b> ${esc(m.text)}<span class="rt-time">${roomClock(m.t)}</span></div>`).join('') || '';
  if (near) bx.scrollTop = bx.scrollHeight;
}
async function roomSendMsg() {
  const r = state.room;
  if (!r.code || r.role === 'off') { toast(L('roomNeedRoom')); return; }
  const inp = $('rt-input');
  if (!inp) return;
  const text = (inp.value || '').trim().slice(0, 500);
  if (!text) { toast(L('roomNeedMsg')); return; }
  inp.value = '';
  roomAddMsg({ t: Date.now(), nick: r.nick || '?', text, local: true });
  let res;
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
  const echo = await res.json().catch(() => null);
  if (echo && echo.msg && echo.msg.t) {
    const dup = (r.messages || []).some((x) => x.nick === echo.msg.nick && x.text === echo.msg.text);
    if (dup) r.messages = (r.messages || []).map((x) => (x.nick === echo.msg.nick && x.text === echo.msg.text ? { t: echo.msg.t, nick: x.nick, text: x.text } : x));
    renderChat();
  }
}
function roomRender() {
  const cv = $('room-view');
  if (!cv) return;
  const r = state.room;
  // O roomRender roda ~1x/s. Recriar o input de chat a cada passada fechava o
  // teclado no meio da digitacao; agora o input so e reconstruido quando a
  // estrutura muda de verdade.
  const prevInput = $('rt-input');
  const prevVal = prevInput ? prevInput.value : '';
  const keepFocus = document.activeElement && document.activeElement.id === 'rt-input';
  let html = '';
  if (r.role === 'off') {
    html = `<div class="section">🫂 ${esc(L('roomTab'))}</div>
      <div class="empty" style="padding:18px 8px"><div class="big">🫂</div>${esc(L('roomIntro'))}</div>
      <div style="display:flex;gap:8px;padding:0 2px 10px">
        <button class="btn" style="flex:1" onclick="roomCreate()">＋ ${esc(L('roomCreate'))}</button>
        <button class="btn secondary" style="flex:1" onclick="roomJoin()">${esc(L('roomJoin'))}</button>
      </div>`;
  } else {
    const host = r.role === 'host';
    const media = r.media;
    html = `<div class="section" style="display:flex;align-items:center;justify-content:space-between">🫂 ${esc(L('roomMembers'))}${host ? ' · <b>' + esc(r.code) + '</b>' : ''}
        <span class="elink" style="font-size:12px" onclick="${host ? 'roomCopyCode()' : 'roomLeave()'}">${esc(host ? L('roomCopy') : L('roomLeave'))}</span></div>`;
    const members = r.members && r.members.length ? r.members : [{ nick: host ? r.nick : '…' }];
    html += `<div style="display:flex;flex-wrap:wrap;gap:6px;padding:2px 2px 8px">` +
      members.map((m) => `<span class="member-chip">${esc(m.nick)}</span>`).join('') +
      `</div>`;
    html += `<div class="section">🎬 ${esc(L('roomPalco'))}</div>`;
    if (media) {
      const yout = isYtMedia(media);
      const playingNow = host
        ? (yout
          ? (() => { const p = ytPlayer; return !!(p && p.getPlayerState && p.getPlayerState() === 1); })()
          : (() => { const el = roomEl(); return !!(el && el.src && !el.paused && state.current && state.current.url === media.url); })())
        : r.playing;
      const srcIcon = yout ? '<span style="color:#FF0000;font-weight:800">▶</span>' : (media.video ? '▷' : '♪');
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
  const oldInput = $('rt-input');
  if (oldInput && oldInput.parentElement) oldInput.parentElement.removeChild(oldInput);
  cv.innerHTML = html;
  renderChat();
  const ri = $('rt-input');
  const row = $('rt-row');
  if (ri && row && oldInput) {
    row.insertBefore(oldInput, row.firstChild);
    ri.value = prevVal;
    if (keepFocus) { try { ri.focus(); } catch (e) {} }
  } else if (ri) {
    ri.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) roomSendMsg(); });
    ri.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  }
}

// ---------- Boot ----------
async function reloadAll() {
  // Se a leitura falhar, mantem o que ja estava na tela: zerar aqui
  // apagava a biblioteca inteira da visao do usuario sem aviso.
  try { state.songs = await getAll('songs'); } catch (e) { console.warn('getAll songs', e); }
  try { state.videos = await getAll('videos'); } catch (e) { console.warn('getAll videos', e); }
  try { state.playlists = await getAll('playlists'); } catch (e) { console.warn('getAll playlists', e); }
  await syncAnimesPlaylist();
  buildAlbums();
  renderAll();
}
async function init() {
  try { registerTabs(); } catch (e) { console.warn('tabs', e); }
  applyLang();
  state.db = await ensureDB();
  if (!state.db) {
    toast('Armazenamento indisponível — vou tentar de novo em instantes.');
    (async () => {
      for (let i = 0; i < 6 && !state.db; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        state.db = await ensureDB();
        if (state.db) { await reloadAll(); toast('Armazenamento restabelecido.'); }
      }
    })();
  }
  await reloadAll();
  try {
    const petModule = await import('./pet.js');
    petRuntime = petModule.createPetRuntime({
      load: () => getKV('petSave'),
      save: (value) => putKV('petSave', value),
      lang: () => state.lang,
      notify: (message) => toast(message),
      speak: (message) => djSpeak(message),
      now: () => Date.now()
    });
    await petRuntime.init($('pet-list'));
  } catch (e) {
    console.warn('pet init', e);
    const petList = $('pet-list');
    if (petList) petList.innerHTML = '<div class="empty"><div class="big">◉</div>Não foi possível abrir o pet agora.</div>';
  }
  try {
    const favs = await getKV('favs');
    if (favs) state.favs = new Set(favs);
    const learn = await getKV('learn');
    if (learn) state.learn = learn;
    const nick = await getKV('nick');
    if (nick) { state.nick = nick; $('profile-avatar').textContent = initials(nick); }
    const theme = await getKV('theme');
    if (theme) { state.theme = theme; applyTheme(); }
    const accent = await getKV('accent');
    if (accent && ACCENTS.includes(accent)) { state.accent = accent; applyTheme(); }
    const visStyle = await getKV('visStyle');
    if (visStyle && VIS_STYLES.includes(visStyle)) {
      state.visStyle = visStyle;
      const vb = $('vis-style'); if (vb) vb.textContent = VIS_ICONS[visStyle];
    }
    const pers = (() => { try { return localStorage.getItem('tami-persona') || ''; } catch (e) { return ''; } })();
    if (PERSONAS[pers]) state.persona = pers;
    const amb = await getKV('amb');
    if (amb) { state.amb = Object.assign(state.amb, amb); state.amb.playing = false; }
    const idx = await getKV('lastSong');
    if (idx && state.songs.length) {
      const i = state.songs.findIndex((s) => s.id === idx.id);
      if (i >= 0 && idx.playing !== false) {
        state.queue = state.songs.slice(i).concat(state.songs.slice(0, i));
        state.queueIndex = 0;
        playCurrent(); syncMini();
      }
    }
  } catch (e) { console.warn('restore', e); }
  try {
    await Promise.race([Promise.resolve(window.__companionProbe), new Promise((r) => setTimeout(r, 2500))]);
    if (window.__COMPANION__) await companionRestore();
  } catch (e) { console.warn('companion restore', e); }
  try { renderAll(); } catch (e) { console.warn('render', e); }
  // Navegacao por hash: permite atalhos do PWA e links diretos para uma aba
  // (ex.: index.html#songs). so troca se o hash for uma aba valida e diferente.
  try {
    const VALID_TABS = ['pet', 'virgin', 'songs', 'albums', 'artists', 'playlists', 'favs', 'videos', 'amb', 'phone', 'room'];
    const h = (location.hash || '').replace(/^#/, '');
    if (h && VALID_TABS.includes(h) && h !== state.tab) selectTab(h);
  } catch (e) { console.warn('hash nav', e); }
  try { startPhonePoll(); } catch (e) {}
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.register) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  } catch (e) {}
  document.addEventListener('pointerdown', function djWelcome() {
    if (state.djVoice) djSpeak(L('welcome'));
  }, { once: true, passive: true });
  document.addEventListener('pointerdown', () => { ensureVis(); }, { passive: true });
  let idleLastUse = Date.now(), idleLastNotif = 0;
  function noteUse() { idleLastUse = Date.now(); idleLastNotif = 0; }
  document.addEventListener('pointerdown', noteUse, { passive: true });
  document.addEventListener('keydown', noteUse, { passive: true });
  document.addEventListener('touchstart', noteUse, { passive: true });
  setInterval(() => {
    if (window.TamiNative) return;
    const now = Date.now();
    if (now - idleLastUse >= 30 * 60000 && (!idleLastNotif || now - idleLastNotif >= 30 * 60000)) {
      idleLastNotif = now;
      const msg = L('idleSleep');
      toast(persona().name + ': ' + msg);
      if (state.djVoice) djSpeak(msg);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification(persona().name, { body: msg, tag: 'tami-idle' }); } catch (e) {}
      }
    }
  }, 15000);
  try { startVis(); } catch (e) {}
  try { checkBackgroundHandoff(); } catch (e) {}
  try { maybeShowWhatsNew(); } catch (e) {}
  if (window.TamiNative) {
    loadApkInfo().then(() => {
      if (updateAvailable()) {
        toast('Atualização da TAMI ' + APK_INFO.ver + ' disponível!');
        setTimeout(showUpdateDialog, 1500);
      }
    }).catch(() => {});
  }
  window.__tamiBooted = true;
  renderPet();
  renderVirgin();
}
function registerTabs() {
  $('fileSongs').onchange = (e) => { if (e.target.files.length) importFiles([...e.target.files], 'song'); e.target.value = ''; };
  $('fileVideos').onchange = (e) => { if (e.target.files.length) importFiles([...e.target.files], 'video'); e.target.value = ''; };
  $('search').oninput = () => {
    if (multiSelect) exitMultiSelect();
    // Sem debounce cada tecla redesenha a tela inteira (listas, albuns,
    // playlists, videos, ambiente) e o app trava em biblioteca grande.
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQ = $('search').value.trim().toLowerCase();
      renderAll();
      if (state.detail) { state.detail = null; selectTab(state.tab); }
    }, 180);
  };
  $('vol').oninput = () => { const v = +$('vol').value; audio.volume = v; video.volume = v; };
  $('p-speed').onclick = cycleSpeed;
  let dragDepth = 0;
  document.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop-overlay').classList.add('show'); });
  document.addEventListener('dragleave', (e) => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; $('drop-overlay').classList.remove('show'); } });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', async (e) => {
    e.preventDefault(); dragDepth = 0; $('drop-overlay').classList.remove('show');
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (!files.length) return;
    const songs = files.filter((f) => /\.(mp3|m4a|flac|ogg|wav|aac|opus)$/i.test(f.name));
    const vids = files.filter((f) => /\.(mp4|mkv|webm|mov|avi)$/i.test(f.name));
    if (songs.length) await importFiles(songs, 'song');
    if (vids.length) await importFiles(vids, 'video');
    if (!songs.length && !vids.length) toast('Arraste arquivos de áudio/vídeo');
  });
  // Bus topology: um único botão de importação flutuante
  createFab();
}
async function scanDeviceMusic() {
  if (!(window.TamiNative && window.TamiNative.scanMusic)) { toast('Localização automática disponível no app Android.'); return; }
  if (!(await ensureDB())) { toast('Armazenamento indisponível.'); return; }
  toast('Lendo músicas do aparelho…');
  let list;
  try { list = JSON.parse(window.TamiNative.scanMusic()) || []; } catch (e) { list = []; }
  if (!list.length) { toast('Nenhuma música encontrada — se o app pediu permissão, permita e toque de novo.'); return; }
  const existing = new Set(state.songs.map((s) => s.url).filter(Boolean));
  let added = 0;
  for (const m of list) {
    if (existing.has(m.u)) continue;
    existing.add(m.u);
    try {
      await putSong({
        id: 'l' + seedHash(m.u).toString(36) + '-' + Math.random().toString(36).slice(2, 8),
        title: m.n || 'Música', artist: m.a || 'Artista desconhecido',
        album: m.b || UNKNOWN, year: new Date().getFullYear(),
        durationMs: m.d || 0, type: 'song', url: m.u,
        name: (m.n || 'Música') + '.mp3', createdAt: Date.now()
      });
      added++;
    } catch (e) { console.warn('scan', e); }
  }
  await reloadAll();
  if (added) buildAlbums();
  toast(added ? `Localizadas ${added} músicas no aparelho.` : 'Músicas do aparelho já estão todas aqui.');
}
function shareApp() {
  if (!(window.TamiNative && window.TamiNative.shareApk)) { toast('Disponível no app instalado (Android).'); return; }
  try {
    if (window.TamiNative.shareApk() !== 'ok') toast('Não foi possível compartilhar o APK.');
  } catch (e) { toast('Não foi possível compartilhar o APK.'); }
}
function createFab() {
  const fab = document.createElement('button');
  fab.id = 'fab';
  fab.style.cssText = `position:fixed;z-index:10;right:18px;bottom:132px;width:58px;height:58px;border-radius:50%;border:none;background-color:var(--primary-dark);background-image:linear-gradient(rgba(0,0,0,.28),rgba(0,0,0,.28));color:#fff;font-size:28px;box-shadow:0 8px 24px rgba(124,77,255,.4);cursor:pointer;`;
  fab.textContent = '＋';
  fab.onclick = () => {
    const list = $('modal');
    list.innerHTML = `<h3>Importar mídia</h3>
      <div class="mrow" onclick="importPrompt()"><span class="art grad-e">♪</span><div class="mid"><div class="it-title">Músicas</div><div class="it-sub">Selecionar arquivos de áudio</div></div></div>
      <div class="mrow" onclick="scanDeviceMusic()"><span class="art grad-d">📂</span><div class="mid"><div class="it-title">Músicas do aparelho</div><div class="it-sub">Ler tudo automaticamente (Android)</div></div></div>
      <div class="mrow" onclick="$('fileVideos').click()"><span class="art grad-c">▷</span><div class="mid"><div class="it-title">Vídeos</div><div class="it-sub">Selecionar arquivos de vídeo</div></div></div>
      <div class="mrow" onclick="autoImportCompanionVideos()"><span class="art grad-c">🖥</span><div class="mid"><div class="it-title">Vídeos do computador</div><div class="it-sub">Salvar os vídeos do servidor na aba Vídeos</div></div></div>
      <div class="mrow" onclick="pickFolder()"><span class="art grad-b">📁</span><div class="mid"><div class="it-title">Pasta inteira</div><div class="it-sub">Chrome/Edge no Windows</div></div></div>
      <div class="mrow" onclick="pickNovidades()"><span class="art grad-b">🔎</span><div class="mid"><div class="it-title">Buscar novidades na pasta</div><div class="it-sub">Reler a pasta e importar só o que é novo</div></div></div>
      <div class="mrow" onclick="checkNovidades()"><span class="art grad-e">✨</span><div class="mid"><div class="it-title">Buscar novidades de versão</div><div class="it-sub">Verifica atualização do app no GitHub</div></div></div>
      <div class="mrow" onclick="removeDuplicates()"><span class="art grad-a">♻</span><div class="mid"><div class="it-title">Remover músicas duplicadas</div><div class="it-sub">A TAMI encontra e remove repetidas</div></div></div>
      <div class="mrow" onclick="shareApp()"><span class="art grad-b">📤</span><div class="mid"><div class="it-title">Compartilhar app (APK)</div><div class="it-sub">Envia uma cópia do TAMI salva em Downloads</div></div></div>
      <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button></div>`;
    $('modal-wrap').classList.add('show');
  };
  document.body.appendChild(fab);
}
window.__companionProbe = probeCompanion();
init();
