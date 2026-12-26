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
  function mount() {
    try {
      const main = document.getElementById('main');
      if (!main) return;
      let banner = document.getElementById('tami-event-banner');
      if (!isActive()) {
        if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
        return;
      }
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
    } catch (e) {}
  }

  window.TamiEvent = { isActive, daysLeft, greetingText, daysText, mount };
})();