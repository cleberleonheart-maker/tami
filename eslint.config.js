// ESLint flat config (ESLint 10). Cobre os modulos JS do projeto.
// O index.html (JS inline) fica de fora por enquanto: sera coberto na
// refatoracao que o fatia em modulos (ver plano). Companion e CommonJS;
// o resto do repo e ESM (root package.json "type": "module").
import js from '@eslint/js';
import globals from 'globals';

// no-unused-vars: parametros de catch nao usados sao comuns no estilo defensivo
// do projeto (catch (e) { /* best-effort */ }). args com _ sao intencionalmente
// ignorados.
const recommended = {
  rules: {
    ...js.configs.recommended.rules,
    'no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_', varsIgnorePattern: '^_' }]
  }
};

export default [
  { ignores: ['node_modules/**', 'android/**', 'companion/dist/**'] },

  // PWA (browser): pet.js, pet-domain.js
  {
    files: ['pet.js', 'pet-domain.js'],
    ...recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser }
    }
  },

  // Service worker (classic script)
  {
    files: ['sw.js'],
    ...recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.serviceworker }
    }
  },

  // Companion server (Node, CommonJS)
  {
    files: ['companion/server.js'],
    ...recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node }
    }
  },

  // Tests + tooling (Node, ESM)
  {
    files: ['tests/**/*.js', 'tools/**/*.mjs', 'eslint.config.js'],
    ...recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.node }
    }
  }
];
