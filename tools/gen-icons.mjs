// Gera os PNGs do manifest PWA a partir do icon.svg.
// Uso: node tools/gen-icons.mjs
// Saidas (na raiz do repo): icon-192.png, icon-512.png, icon-maskable-512.png
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const svg = readFileSync(path.join(root, 'icon.svg'), 'utf8');

// Variante maskable: fundo full-bleed (sem cantos arredondados transparentes),
// pois o launcher recorta o icone em circulo/squircle e as bordas sao cortadas.
// O conteudo (circulo + simbolo + texto) ja fica dentro da zona de seguranca.
const maskableSvg = svg.replace(' rx="112"', '');

async function render(buffer, size, out) {
  await sharp(buffer, { density: 300 }).resize(size, size).png().toFile(path.join(root, out));
  console.log('gerado', out, `(${size}x${size})`);
}

await render(Buffer.from(svg), 192, 'icon-192.png');
await render(Buffer.from(svg), 512, 'icon-512.png');
await render(Buffer.from(maskableSvg), 512, 'icon-maskable-512.png');
console.log('ok');