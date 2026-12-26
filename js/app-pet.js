// ---------- Tela TAMI ----------
export function renderVirgin() {
  export const list = $('virgin-list');
  if (!list) return;
  export const hasSongs = state.songs.length > 0;
  export const now = state.current;
  export const elNow = now && (now.type === 'video' ? video : audio);
  export const paused = !elNow || !elNow.src || elNow.paused;
  export const p = persona();
  export const other = PERSONAS[p.key === 'tami' ? 'victor' : 'tami'];
  export const status = state.djMode
    ? L('stPlaying')
    : (hasSongs ? (p.male ? L('stReadyM') : L('stReady')) : L('stNoSongs'));
  export let html = `<div class="v-hero">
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
export function tamiSpeakMood() {
  export const moods = langArr(persona().moods);
  export const p = moods[Math.floor(Math.random() * moods.length)];
  djSpeak(p); toast(p);
}
export function updateAvatarMood() {
  export const av = $('tami-avatar');
  if (!av) return;
  export const now = state.current;
  export const el = now && (now.type === 'video' ? video : audio);
  export const playing = !!(now && el && el.src && !el.paused);
  av.classList.toggle('playing', playing);
  av.classList.toggle('sleep', !!state.sleep && !playing);
}

// ---------- Modal ----------
export function closeModal() {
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
export function showProfile() {
  export const list = $('modal');
  list.innerHTML = `<h3>Perfil</h3>
    <div class="mrow">Nickname: <input type="text" id="nick-in" value="${esc(state.nick)}" style="width:auto"></div>
    <div class="mrow" onclick="openThemes()"><span class="art grad-c">◐</span><div class="mid"><div class="it-title">Tema</div><div class="it-sub">Modo e cores</div></div><span id="theme-ic" style="color:var(--primary);font-size:18px">${state.theme === 'light' ? '🌙' : '☀️'}</span></div>
    <div class="mrow" id="apk-row" onclick="downloadApk()" style="margin-top:6px"><span class="art grad-e">🤖</span><div class="mid"><div class="it-title">TAMI para Android</div><div class="it-sub" id="apk-ver">Verificando…</div></div><span style="color:var(--primary);font-size:20px">⤓</span></div>
    <div id="modal-actions"><button class="btn secondary" onclick="closeModal()">Fechar</button><button class="btn" onclick="saveNick()">Salvar</button></div>`;
  $('modal-wrap').classList.add('show');
  loadApkInfo().then(() => {
    export const v = $('apk-ver'); if (!v) return;
    export const inst = installedVersion();
    if (updateAvailable()) v.textContent = 'Atualização disponível: ' + APK_INFO.ver + ' · tocar para instalar';
    else if (APK_INFO.url) v.textContent = 'Android · versão ' + (inst || APK_INFO.ver) + ' · tocar para baixar';
  });
}
export let APK_INFO = { build: '', ver: '', url: '' };
export function installedVersion() {
  try { if (window.TamiNative && TamiNative.appVersion) return String(TamiNative.appVersion()); } catch (e) {}
  return '';
}
export function versionNewer(a, b) {
  export const pa = String(a || '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  export const pb = String(b || '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    export const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}
export async function loadApkInfo() {
  export const parse = (t) => {
    export const p = String(t).trim().split('|');
    return p.length >= 3 ? { build: p[0], ver: p[1], url: p[2] } : null;
  };
  try {
    export const t = await (await fetch(VERSION_URL, { cache: 'no-store' })).text();
    export const remote = parse(t);
    if (remote) { APK_INFO = remote; return APK_INFO; }
  } catch (e) {}
  try {
    export const t = await (await fetch('./version')).text();
    export const local = parse(t);
    if (local) APK_INFO = local;
  } catch (e) { APK_INFO.url = ''; }
  return APK_INFO;
}
export function updateAvailable() {
  export const inst = installedVersion();
  return !!(inst && APK_INFO && APK_INFO.ver && versionNewer(APK_INFO.ver, inst));
}
export function downloadApk() {
  if (!APK_INFO.url) { toast('URL do APK indisponível.'); return; }
  if (window.TamiNative && TamiNative.installUpdate) { TamiNative.installUpdate(APK_INFO.url); return; }
  window.location.href = APK_INFO.url;
}
export function dismissUpdate() {
  try { localStorage.setItem('tami-update-seen', APK_INFO.ver); } catch (e) {}
  closeModal();
}
export const CHANGELOG = {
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
export function changelogList(ver) {
  export let c = CHANGELOG[String(ver)];
  if (!c) {
    export let best = '';
    for (const k in CHANGELOG) {
      if (Object.prototype.hasOwnProperty.call(CHANGELOG, k) && versionNewer(k, best)) best = k;
    }
    c = CHANGELOG[best];
  }
  if (!c) return [];
  export const arr = c[state.lang] || c.pt;
  return Array.isArray(arr) ? arr : [];
}
export function changelogHtml(ver) {
  export const list = changelogList(ver);
  if (!list.length) return '';
  return `<div class="section">✨ Novidades</div>` +
    list.map((x) => `<div class="mrow" style="gap:10px;align-items:flex-start;padding:6px 0"><span style="color:var(--primary)">▶</span><div style="flex:1">${esc(x)}</div></div>`).join('');
}
export function openWhatsNew(ver) {
  export const list = changelogList(ver);
  $('modal').innerHTML = `<h3>✨ Novidades da TAMI ${esc(ver)}</h3>
    <div class="section">${list.length ? list.map((x) => `<div class="mrow" style="gap:10px;align-items:flex-start;padding:8px 0"><span style="color:var(--primary)">▶</span><div style="flex:1">${esc(x)}</div></div>`).join('') : 'Sem detalhes para esta versão.'}</div>
    <div id="modal-actions"><button class="btn" onclick="closeModal()">OK</button></div>`;
  $('modal-wrap').classList.add('show');
}
export async function maybeShowWhatsNew() {
  try {
    if (updateAvailable()) return;
    export const inst = installedVersion();
    if (!inst) return;
    export let seen = '';
    try { seen = (await getKV('lastSeenVer')) || ''; } catch (e) {}
    if (!versionNewer(inst, seen)) return;
    try { await putKV('lastSeenVer', inst); } catch (e) {}
    if (changelogList(inst).length) openWhatsNew(inst);
  } catch (e) {}
}
export function showUpdateDialog() {
  if (!APK_INFO || !APK_INFO.ver || !APK_INFO.url || !updateAvailable()) return;
  try { if (localStorage.getItem('tami-update-seen') === APK_INFO.ver) return; } catch (e) {}
  export const inst = installedVersion();
  $('modal').innerHTML = `<h3>🚀 Atualização disponível</h3>
    <div class="section">Saiu a TAMI <b>${esc(APK_INFO.ver)}</b> e a sua é a ${esc(inst || '?')}. Quer baixar e instalar agora?</div>
    ${changelogHtml(APK_INFO.ver)}
    <div id="modal-actions">
      <button class="btn secondary" onclick="dismissUpdate()">Agora não</button>
      <button class="btn" onclick="closeModal();downloadApk()">⬇ Baixar e instalar</button>
    </div>`;
  $('modal-wrap').classList.add('show');
}
export const ACCENTS = ['cyan', 'roxo', 'rosa', 'azul', 'verde', 'laranja'];
export const ACCENT_COLORS = { cyan: '#00E5FF', roxo: '#B388FF', rosa: '#FF6EC7', azul: '#54A0FF', verde: '#5CD859', laranja: '#FF9F43' };
export function applyTheme() {
  document.documentElement.classList.toggle('light', (state.theme || 'dark') === 'light');
  document.documentElement.setAttribute('data-accent', ACCENTS.includes(state.accent) ? state.accent : 'cyan');
  export const mt = document.querySelector('meta[name="theme-color"]');
  if (mt) mt.content = ACCENT_COLORS[state.accent] || '#B388FF';
}
export function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  applyTheme();
  putKV('theme', state.theme);
  export const i = $('theme-ic'); if (i) i.textContent = state.theme === 'light' ? '🌙' : '☀️';
  export const m = $('themes-modal-sub');
  if (m) m.textContent = L(state.theme === 'light' ? 'themeLight' : 'themeDark');
}
export function openThemes() {
  export const list = $('modal');
  export const clamp = (name, color) => `<span style="display:inline-block;width:20px;height:20px;border-radius:50%;background:${color};box-shadow:0 0 8px ${color}aa;border:2px solid ${state.accent === name ? '#fff' : 'transparent'}"></span>`;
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
export function setAccent(code) {
  if (!ACCENTS.includes(code)) return;
  state.accent = code;
  applyTheme();
  putKV('accent', state.accent);
  closeModal();
  openThemes();
}
export function cycleSpeed() {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  export const s = SPEEDS[speedIdx];
  audio.playbackRate = s; video.playbackRate = s;
  $('p-speed').textContent = s + 'x';
}
export async function saveNick() {
  state.nick = $('nick-in').value.trim();
  await putKV('nick', state.nick);
  $('profile-avatar').textContent = state.nick ? initials(state.nick) : 'P';
  closeModal();
  toast('Perfil salvo');
}
