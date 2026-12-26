import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test('o boot importa o módulo do pet pelo caminho correto', async () => {
  const bootPath = resolve('js/app-boot.js');
  const boot = await readFile(bootPath, 'utf8');
  assert.match(boot, /import\(['"]\.\.\/pet\.js['"]\)/);
});
