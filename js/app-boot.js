// ---------- Boot ----------
window.__tamiBooted = true;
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
  window.__tamiBooted = true;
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
    const petModule = await import('../pet.js');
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
    if (!state.djVoice) return;
    // Durante o evento de fim de ano a DJ abre com a saudação festiva do dia.
    const greet = window.TamiEvent && TamiEvent.isActive() ? TamiEvent.greetingText() : '';
    djSpeak(greet ? greet + ' ' + L('welcome') : L('welcome'));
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
  renderPet();
  renderVirgin();
  // Garante que a aba atual fique ativa ao terminar o boot. Sem isto, se o
  // HTML servido chegou sem a classe 'active' (cache velho do service
  // worker) ou se um selectTab anterior lancou erro no meio, a tela ficava
  // sem nenhuma aba visivel ("nada carrega").
  try { selectTab(state.tab || 'pet'); } catch (e) { console.warn('selectTab boot', e); }
  window.__tamiInitDone = true;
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

// Anexa ao window todas as funcoes chamadas por onclick no HTML.
// Faz isso ANTES de probeCompanion() para garantir que as funcoes estejam
// disponiveis mesmo se algo depois lancar erro.
(function(){
  try { window.selectTab = selectTab; } catch(e) {}
  try { window.addPlaylist = addPlaylist; } catch(e) {}
  try { window.cancelMultiSelect = cancelMultiSelect; } catch(e) {}
  try { window.closeModal = closeModal; } catch(e) {}
  try { window.closePlayer = closePlayer; } catch(e) {}
  try { window.cycleSpeed = cycleSpeed; } catch(e) {}
  try { window.deleteSelectedSongs = deleteSelectedSongs; } catch(e) {}
  try { window.djMix = djMix; } catch(e) {}
  try { window.djVoiceToggle = djVoiceToggle; } catch(e) {}
  try { window.goBack = goBack; } catch(e) {}
  try { window.lyrOpenCurrent = lyrOpenCurrent; } catch(e) {}
  try { window.openPlayer = openPlayer; } catch(e) {}
  try { window.openUpNext = openUpNext; } catch(e) {}
  try { window.pjMicToggle = pjMicToggle; } catch(e) {}
  try { window.pjNext = pjNext; } catch(e) {}
  try { window.prev = prev; } catch(e) {}
  try { window.selectAllSongs = selectAllSongs; } catch(e) {}
  try { window.showProfile = showProfile; } catch(e) {}
  try { window.tami8d = tami8d; } catch(e) {}
  try { window.togglePlay = togglePlay; } catch(e) {}
  try { window.toggleRepeat = toggleRepeat; } catch(e) {}
  try { window.toggleShuffle = toggleShuffle; } catch(e) {}
  try { window.visCycle = visCycle; } catch(e) {}
  try { window.renderAll = renderAll; } catch(e) {}
  try { window.buildAlbums = buildAlbums; } catch(e) {}
})();

window.__companionProbe = probeCompanion();
init().then(function(){
  // Boot sem erro fatal: some com a caixa de diagnostico (se nenhuma funcao
  // ficou faltando por script nao carregado).
  try {
    var missing = window.__tamiMissingFns || [];
    if (!missing.length && typeof window.__tamiHideDiag === 'function') window.__tamiHideDiag();
  } catch (e) {}
}).catch(function(e){
  try{
    var box = document.getElementById('boot-diag');
    if (!box){
      box = document.createElement('div');
      box.id = 'boot-diag';
      box.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#7a0a0a;color:#fff;padding:10px 14px;font:12px monospace;white-space:pre-wrap;word-break:break-all;max-height:70vh;overflow:auto;border-bottom:3px solid #ff0000;';
      var btn = document.createElement('button');
      btn.textContent = 'Recarregar';
      btn.style.cssText = 'float:right;margin-left:8px;';
      btn.onclick = function(){ location.reload(); };
      box.appendChild(btn);
      (document.body||document.documentElement).appendChild(box);
    }
    box.style.display = 'block';
    var d = document.createElement('div');
    d.textContent = new Date().toLocaleTimeString() + ' ERRO FATAL no init(): ' + String(e && e.message ? e.message : e);
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  } catch (err) {
    alert('TAMI erro fatal: ' + String(e));
  }
});
