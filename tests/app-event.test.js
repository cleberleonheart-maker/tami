// Garante que a versão do evento de fim de ano nos scripts clássicos do app
// (js/app-event.js, window.TamiEvent) e a do runtime do pet (pet-domain.js)
// nunca divirjam: mesma janela (26/12 até 1º/1) e mesma contagem regressiva.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { isYearEndActive, getYearEndDaysLeft } from '../pet-domain.js';

function loadTamiEvent() {
  const src = fs.readFileSync(new URL('../js/app-event.js', import.meta.url), 'utf8');
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'js/app-event.js' });
  return sandbox.window.TamiEvent;
}

const TAMI_EVENT = loadTamiEvent();

// Meia-noite e virada: os limites da janela nos dois lados.
const EDGE_TIMES = [
  new Date(2026, 11, 25, 23, 59, 59).getTime(),
  new Date(2026, 11, 26, 0, 0, 0).getTime(),
  new Date(2026, 11, 31, 23, 59, 59).getTime(),
  new Date(2027, 0, 1, 0, 0, 0).getTime(),
  new Date(2027, 0, 1, 23, 59, 59).getTime(),
  new Date(2027, 0, 2, 0, 0, 0).getTime()
];

const YEAR_TIMES = [];
for (const [year, month, day] of [
  [2026, 11, 20], [2026, 11, 25], [2026, 11, 26], [2026, 11, 27], [2026, 11, 31],
  [2027, 0, 1], [2027, 0, 2], [2027, 0, 5], [2027, 5, 15], [2027, 11, 26],
  [2028, 0, 1], [2028, 1, 29], [2028, 11, 31], [2029, 0, 1]
]) {
  YEAR_TIMES.push(new Date(year, month, day, 12, 0, 0).getTime());
}

test('window.TamiEvent existe com a API do evento', () => {
  assert.equal(typeof TAMI_EVENT.isActive, 'function');
  assert.equal(typeof TAMI_EVENT.daysLeft, 'function');
  assert.equal(typeof TAMI_EVENT.greetingText, 'function');
  assert.equal(typeof TAMI_EVENT.daysText, 'function');
  assert.equal(typeof TAMI_EVENT.mount, 'function');
});

test('API de confetes/fogos existe e comeca desligada', () => {
  assert.equal(typeof TAMI_EVENT.startFx, 'function');
  assert.equal(typeof TAMI_EVENT.stopFx, 'function');
  assert.equal(typeof TAMI_EVENT.fxActive, 'function');
  // Sem DOM/canvas no sandbox, startFx nao pode lancar: desliga em silencio.
  TAMI_EVENT.startFx();
  TAMI_EVENT.stopFx();
  assert.equal(TAMI_EVENT.fxActive(), false);
});

test('janela do evento coincide com pet-domain em todos os limites', () => {
  for (const ts of [...EDGE_TIMES, ...YEAR_TIMES]) {
    assert.equal(TAMI_EVENT.isActive(ts), isYearEndActive(ts), `isActive difere em ${new Date(ts).toString()}`);
    assert.equal(TAMI_EVENT.daysLeft(ts), getYearEndDaysLeft(ts), `daysLeft difere em ${new Date(ts).toString()}`);
  }
});

test('contagem regressiva nos dias do evento', () => {
  assert.equal(TAMI_EVENT.daysLeft(new Date(2026, 11, 26, 9).getTime()), 7);
  assert.equal(TAMI_EVENT.daysLeft(new Date(2026, 11, 30, 9).getTime()), 3);
  assert.equal(TAMI_EVENT.daysLeft(new Date(2026, 11, 31, 9).getTime()), 2);
  assert.equal(TAMI_EVENT.daysLeft(new Date(2027, 0, 1, 9).getTime()), 1);
});