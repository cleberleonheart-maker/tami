// ---------- Evento de fim de ano (app principal) ----------
// Janela do evento: 26/12 até 1º/1 (inclusive), repetindo todo ano.
// A mesma regra de datas vive em pet-domain.js (YEAR_END_EVENT) para o
// runtime do pet; o teste tests/app-event.test.js garante que as duas
// implementações nunca divirjam.
//
// Este arquivo e um script classico (sem import/export): define window.TamiEvent
// com a logica de datas, os textos localizados (via L()) e o mount() do banner
// global, que fica no topo de #main e e visivel em todas as abas.
(function(){
  const START = { month: 11, day: 26 }; // dezembro (mes 0 = janeiro)
  const END = { month: 0, day: 1 }; // 1º de janeiro

  function parts(now) {
    const date = new Date(now === undefined ? Date.now() : now);
    return { date, month: date.getMonth(), day: date.getDate() };
  }

  function isActive(now) {
    const { month, day } = parts(now);
    if (month === START.month && day >= START.day) return true;
    if (month === END.month && day <= END.day) return true;
    return false;
  }

  // Dias restantes incluindo o dia atual: 26/12 -> 7, 31/12 -> 2, 1º/1 -> 1.
  function daysLeft(now) {
    const timestamp = now === undefined ? Date.now() : now;
    if (!isActive(timestamp)) return 0;
    const { date, month, day } = parts(timestamp);
    if (month === START.month) {
      const daysInMonth = new Date(date.getFullYear(), month + 1, 0).getDate();
      return daysInMonth - day + 1 + 1; // dias de dezembro restantes + o dia 1º
    }
    return Math.max(1, END.day - day + 1);
  }

  // Saudacao muda com o dia: geral (26-30/12), véspera (31/12) e Ano Novo (1º/1).
  function greetingText(now) {
    const { date, month, day } = parts(now);
    if (month === END.month && day === END.day) return L('eventGreetingNewYear', { year: date.getFullYear() });
    if (month === 11 && day === 31) return L('eventGreetingNYE');
    return L('eventGreeting');
  }

  function daysText(now) {
    const days = daysLeft(now);
    if (days <= 1) return L('eventLastDay');
    return L('eventDaysLeft', { days });
  }

  function lang() {
    try { return typeof state !== 'undefined' && state ? state.lang : 'pt'; } catch (e) { return 'pt'; }
  }

  // Cria/atualiza o banner no topo de #main (antes das secoes .tab, para
  // aparecer em qualquer aba) ou o remove quando o evento acaba. Idempotente:
  // pode ser chamada de novo a cada troca de idioma sem duplicar nada.
  // Tambem liga/desliga os confetes e fogos do evento.
  function mount() {
    try {
      const main = document.getElementById('main');
      if (main) {
        let banner = document.getElementById('tami-event-banner');
        if (!isActive()) {
          if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
        } else {
          if (!banner) {
            banner = document.createElement('div');
            banner.id = 'tami-event-banner';
            banner.className = 'tami-event-banner';
            banner.setAttribute('role', 'status');
            const anchor = main.querySelector('.tab');
            if (anchor && anchor.parentNode === main) main.insertBefore(banner, anchor);
            else main.appendChild(banner);
          }
          const safe = typeof esc === 'function' ? esc : (s) => String(s == null ? '' : s);
          banner.innerHTML = '<span class="tami-event-icon">🎆</span>'
            + '<div class="tami-event-copy"><strong>' + safe(greetingText()) + '</strong>'
            + '<small>' + safe(daysText()) + '</small></div>';
        }
      }
      if (isActive()) startFx(); else stopFx();
    } catch (e) {}
  }

  // ---------- Confetes e fogos de artifício (canvas) ----------
  // Durante o evento, um canvas fixo por cima do conteúdo (pointer-events:
  // none, então não bloqueia nenhum toque) mostra confetes caindo e fogos
  // explodindo em todas as abas. Respeita prefers-reduced-motion, pausa com
  // a página oculta e se desliga sozinho quando o evento termina (app que
  // fica aberto até a virada).

  const FX_COLORS = ['#ffd166', '#ff5d8f', '#7c4dff', '#4dd0e1', '#69f0ae', '#ff9e40', '#ffffff'];
  let fxCanvas = null;
  let fxCtx = null;
  let fxRaf = 0;
  let fxRunning = false;
  let fxConfetti = [];
  let fxBursts = [];
  let fxNextBurst = 0;
  let fxFrame = 0;
  let fxResizeBound = false;
  let fxVisBound = false;

  function fxNow() {
    try {
      return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    } catch (e) {
      return Date.now();
    }
  }

  function fxReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function fxSize() {
    if (!fxCanvas || !fxCtx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth || 360;
    const h = window.innerHeight || 640;
    fxCanvas.width = Math.round(w * dpr);
    fxCanvas.height = Math.round(h * dpr);
    fxCanvas.style.width = w + 'px';
    fxCanvas.style.height = h + 'px';
    if (fxCtx.setTransform) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function fxSeedConfetti() {
    const w = window.innerWidth || 360;
    const h = window.innerHeight || 640;
    const count = Math.max(24, Math.min(56, Math.round(w / 9)));
    fxConfetti = [];
    for (let i = 0; i < count; i++) {
      fxConfetti.push({
        x: Math.random() * w,
        y: Math.random() * h,
        w: 4 + Math.random() * 5,
        h: 7 + Math.random() * 7,
        vy: 0.6 + Math.random() * 1.4,
        sway: 0.4 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.12,
        color: FX_COLORS[i % FX_COLORS.length]
      });
    }
  }

  function fxLaunchBurst(w, h) {
    const x = w * (0.12 + Math.random() * 0.76);
    const y = h * (0.1 + Math.random() * 0.35);
    const color = FX_COLORS[Math.floor(Math.random() * FX_COLORS.length)];
    const parts = 30 + Math.floor(Math.random() * 16);
    const speed = 2.2 + Math.random() * 2.4;
    const items = [];
    for (let i = 0; i < parts; i++) {
      const angle = (Math.PI * 2 * i) / parts + Math.random() * 0.2;
      const v = speed * (0.55 + Math.random() * 0.65);
      items.push({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life: 1, decay: 0.012 + Math.random() * 0.014, color });
    }
    fxBursts.push(items);
    if (fxBursts.length > 3) fxBursts.shift();
  }

  function fxStep() {
    if (!fxRunning) return;
    // A cada ~5s confere se o evento ainda está no ar; se acabou (meia-noite
    // do dia 1º), desliga tudo e limpa o banner/título que ficaram.
    if (++fxFrame % 300 === 0 && !isActive()) {
      stopFx();
      try {
        const banner = document.getElementById('tami-event-banner');
        if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
        if (typeof updateTitle === 'function') updateTitle();
      } catch (e) {}
      return;
    }
    const w = window.innerWidth || 360;
    const h = window.innerHeight || 640;
    fxCtx.clearRect(0, 0, w, h);
    for (const p of fxConfetti) {
      p.phase += 0.02;
      p.y += p.vy;
      p.x += Math.sin(p.phase) * p.sway * 0.6;
      p.rot += p.vrot;
      if (p.y > h + 12) { p.y = -12; p.x = Math.random() * w; }
      fxCtx.save();
      fxCtx.translate(p.x, p.y);
      fxCtx.rotate(p.rot);
      fxCtx.globalAlpha = 0.9;
      fxCtx.fillStyle = p.color;
      fxCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      fxCtx.restore();
    }
    const now = fxNow();
    if (now >= fxNextBurst) {
      fxLaunchBurst(w, h);
      fxNextBurst = now + 1800 + Math.random() * 2600;
    }
    for (let b = fxBursts.length - 1; b >= 0; b--) {
      const items = fxBursts[b];
      let alive = false;
      for (const q of items) {
        q.x += q.vx;
        q.y += q.vy;
        q.vy += 0.045;
        q.vx *= 0.985;
        q.vy *= 0.99;
        q.life -= q.decay;
        if (q.life <= 0) continue;
        alive = true;
        fxCtx.globalAlpha = Math.max(0, q.life);
        fxCtx.fillStyle = q.color;
        fxCtx.beginPath();
        fxCtx.arc(q.x, q.y, 2.1, 0, Math.PI * 2);
        fxCtx.fill();
      }
      if (!alive) fxBursts.splice(b, 1);
    }
    fxCtx.globalAlpha = 1;
    fxRaf = window.requestAnimationFrame(fxStep);
  }

  function fxVisibility() {
    if (document.hidden) {
      if (fxRaf) { window.cancelAnimationFrame(fxRaf); fxRaf = 0; }
    } else if (fxRunning && !fxRaf) {
      fxRaf = window.requestAnimationFrame(fxStep);
    }
  }

  function startFx() {
    if (fxRunning) return;
    if (!isActive() || fxReducedMotion()) return;
    try {
      if (!fxCanvas) {
        fxCanvas = document.createElement('canvas');
        fxCanvas.id = 'tami-event-fx';
        fxCanvas.setAttribute('aria-hidden', 'true');
        document.body.appendChild(fxCanvas);
        fxCtx = fxCanvas.getContext ? fxCanvas.getContext('2d') : null;
      }
      if (!fxCtx) return;
      fxSize();
      if (!fxResizeBound) { window.addEventListener('resize', fxSize); fxResizeBound = true; }
      if (!fxVisBound) { document.addEventListener('visibilitychange', fxVisibility); fxVisBound = true; }
      fxSeedConfetti();
      fxBursts = [];
      fxFrame = 0;
      fxNextBurst = fxNow() + 600;
      fxRunning = true;
      fxRaf = window.requestAnimationFrame(fxStep);
    } catch (e) {
      fxRunning = false;
    }
  }

  function stopFx() {
    fxRunning = false;
    if (fxRaf) { window.cancelAnimationFrame(fxRaf); fxRaf = 0; }
    if (fxCanvas && fxCanvas.parentNode) fxCanvas.parentNode.removeChild(fxCanvas);
    fxCanvas = null;
    fxCtx = null;
    fxConfetti = [];
    fxBursts = [];
  }

  function fxActive() {
    return fxRunning;
  }

  window.TamiEvent = { isActive, daysLeft, greetingText, daysText, mount, startFx, stopFx, fxActive };
})();