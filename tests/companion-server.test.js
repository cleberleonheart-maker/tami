import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Configura porta 0 (efemera) e token antes de carregar o servidor.
process.env.TAMI_PORT = '0';
delete process.env.TAMI_TOKEN;
delete process.env.TAMI_CORS;

const { server, startServer } = await import('../companion/server.js');

function base() {
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

async function req(path, opts = {}) {
  const res = await fetch(base() + path, opts);
  const ct = res.headers.get('content-type') || '';
  let body;
  if (ct.includes('application/json')) body = await res.json();
  else body = await res.text();
  return { res, body };
}

// fetch() (undici) sobrescreve Host; para simular tunel com Host externo usamos http.request.
function reqRaw(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const port = server.address().port;
    const r = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let parsed = data;
        try { if ((res.headers['content-type'] || '').includes('application/json')) parsed = JSON.parse(data); } catch { /* keep text */ }
        resolve({ res, body: parsed, status: res.statusCode });
      });
    });
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

before(() => new Promise((resolve) => {
  if (server.listening) return resolve();
  server.once('listening', resolve);
  startServer(0);
}));

after(() => new Promise((resolve) => {
  if (!server.listening) return resolve();
  server.close(() => resolve());
}));

test('__companion__ retorna info do companion', async () => {
  const { res, body } = await req('/__companion__');
  assert.equal(res.status, 200);
  assert.equal(body.name, 'tami-companion');
  assert.ok(typeof body.url === 'string' && body.url.startsWith('http'));
  assert.ok(typeof body.publicUrl === 'string');
});

test('serveStatic entrega apenas whitelist e bloqueia path traversal', async () => {
  const ok = await req('/index.html');
  assert.equal(ok.res.status, 200);
  assert.match(String(ok.body), /<!doctype html>/i);

  // arquivo fora da whitelist
  const bad = await req('/server.js');
  assert.equal(bad.res.status, 404);

  // tentativa de traversal
  const trav = await req('/../.git/config');
  assert.equal(trav.res.status, 404);

  const trav2 = await req('/%2e%2e/%2e%2e/.bashrc');
  assert.equal(trav2.res.status, 404);
});

test('CORS usa * por padrao e respeita TAMI_CORS', async () => {
  const { res } = await req('/__companion__');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.match(res.headers.get('access-control-allow-headers') || '', /x-tami-token/);

  process.env.TAMI_CORS = 'https://example.test';
  const r2 = await req('/__companion__');
  assert.equal(r2.res.headers.get('access-control-allow-origin'), 'https://example.test');
  delete process.env.TAMI_CORS;
});

test('token protege rotas quando TAMI_TOKEN esta definido (tunnel/host externo)', async () => {
  process.env.TAMI_TOKEN = 'segredo-test';
  // Simula acesso via tunel: socket e loopback, mas Host e um dominio publico.
  // O servidor so libera localhost quando Host TAMBEM e localhost.
  const ext = { Host: 'publico.exemplo.test' };
  try {
    const noTok = await reqRaw('/remote', { headers: ext });
    assert.equal(noTok.status, 401);

    const badTok = await reqRaw('/remote', { headers: { ...ext, 'x-tami-token': 'errado' } });
    assert.equal(badTok.status, 401);

    const okTok = await reqRaw('/remote', { headers: { ...ext, 'x-tami-token': 'segredo-test' } });
    assert.equal(okTok.status, 200);
    assert.ok(okTok.body && okTok.body.server);

    // token por query (EventSource)
    const okQuery = await reqRaw('/remote?t=segredo-test', { headers: ext });
    assert.equal(okQuery.status, 200);

    // cmd sem token bloqueia
    const cmdNo = await reqRaw('/cmd', { method: 'POST', headers: { ...ext, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(cmdNo.status, 401);

    const cmdOk = await reqRaw('/cmd', {
      method: 'POST',
      headers: { ...ext, 'content-type': 'application/json', 'x-tami-token': 'segredo-test' },
      body: JSON.stringify({ cmd: 'ping' })
    });
    assert.equal(cmdOk.status, 200);
  } finally {
    delete process.env.TAMI_TOKEN;
  }
});

test('token NAO bloqueia app local em localhost mesmo com TAMI_TOKEN', async () => {
  process.env.TAMI_TOKEN = 'segredo-test';
  try {
    // Host localhost + socket loopback = app local liberado
    const r = await req('/remote', { headers: { Host: 'localhost' } });
    assert.equal(r.res.status, 200);
  } finally {
    delete process.env.TAMI_TOKEN;
  }
});

test('fluxo de sala: criar, join, msg, cmd exige key, ping exige key', async () => {
  const created = await req('/api/room', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nick: 'Host' })
  });
  assert.equal(created.res.status, 200);
  assert.equal(created.body.ok, true);
  assert.match(created.body.code, /^[A-Z0-9]{4}$/);
  assert.ok(typeof created.body.key === 'string' && created.body.key.length >= 20);
  const { code, key } = created.body;

  const snap = await req(`/api/room/${code}`);
  assert.equal(snap.res.status, 200);
  assert.equal(snap.body.code, code);
  assert.equal(snap.body.members.length, 1);

  const joined = await req(`/api/room/${code}/join`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nick: 'Guest' })
  });
  assert.equal(joined.res.status, 200);
  assert.equal(joined.body.members.length, 2);

  const msg = await req(`/api/room/${code}/msg`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nick: 'Guest', text: 'ola' })
  });
  assert.equal(msg.res.status, 200);
  assert.equal(msg.body.ok, true);
  assert.equal(msg.body.msg.text, 'ola');

  // cmd sem key falha
  const badCmd = await req(`/api/room/${code}/cmd`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ evt: { cmd: 'sync', playing: true, positionMs: 0 } })
  });
  assert.equal(badCmd.res.status, 403);

  // cmd com key ok
  const okCmd = await req(`/api/room/${code}/cmd`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key, evt: { cmd: 'sync', playing: true, positionMs: 123 } })
  });
  assert.equal(okCmd.res.status, 200);
  assert.equal(okCmd.body.ok, true);

  // ping exige key
  const badPing = await req(`/api/room/${code}/ping`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({})
  });
  assert.equal(badPing.res.status, 403);
  const okPing = await req(`/api/room/${code}/ping`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key })
  });
  assert.equal(okPing.res.status, 200);

  // sala inexistente
  const nope = await req('/api/room/ZZZZ');
  assert.equal(nope.res.status, 404);
});

test('rate limit em /join retorna 429 apos rajada', async () => {
  // cria sala fresca
  const created = await req('/api/room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nick: 'H' }) });
  const code = created.body.code;
  let lastStatus = 200;
  for (let i = 0; i < 25; i++) {
    const r = await req(`/api/room/${code}/join`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nick: 'G' + i })
    });
    lastStatus = r.res.status;
    if (lastStatus === 429) break;
  }
  assert.equal(lastStatus, 429);
});
