// Pruebas del portón same-origin (RFC 0013) con apps de juguete armadas en un directorio temporal.
// Datos sintéticos únicamente. Corre con:  node --test scripts/test_same_origin_gate.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const GATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'brands', 'pharos_brand', 'registry', 'scripts', 'check-same-origin-api.mjs')
const raiz = mkdtempSync(join(tmpdir(), 'same-origin-'))
after(() => rmSync(raiz, { recursive: true, force: true }))

/** Arma una app: `nuxt` es el cuerpo del nuxt.config, `archivos` = { 'app/x.ts': texto }. */
function app(nombre, nuxt, archivos = {}, extra = {}) {
  const dir = join(raiz, nombre)
  mkdirSync(join(dir, 'app'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), nuxt)
  for (const [ruta, txt] of Object.entries({ ...archivos, ...extra })) {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true })
    writeFileSync(join(dir, ruta), txt)
  }
  return dir
}
const correr = (dir, ...args) => {
  const r = spawnSync(process.execPath, [GATE, ...args], { cwd: dir, encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}
const cfg = base => `export default defineNuxtConfig({ runtimeConfig: { public: { apiBase: ${base} } } })`

test('base relativa y sin llamadas absolutas: pasa', () => {
  const d = app('ok', cfg("'/demo/api'"), { 'app/a.ts': "export const x = () => $fetch('/demo/api/x')\n" })
  assert.equal(correr(d).code, 0)
})

test('apiBase absoluto por defecto: falla', () => {
  const d = app('base-abs', cfg("'http://localhost:8000'"))
  const r = correr(d)
  assert.equal(r.code, 1)
  assert.match(r.out, /URL ABSOLUTA/)
})

test('base de protocolo relativo («//host») también falla', () => {
  const d = app('base-proto', cfg("'//otro.example'"))
  assert.equal(correr(d).code, 1)
})

test('otro nombre de clave: se detecta por la lista común y por --api-key / .same-origin.json', () => {
  const nuxt = "export default defineNuxtConfig({ runtimeConfig: { public: { backendApi: 'https://x.example' } } })"
  const d = app('clave', nuxt)
  assert.equal(correr(d).code, 0, 'sin configurar, un nombre desconocido no se vigila')
  assert.equal(correr(d, '--api-key=backendApi').code, 1)
  const d2 = app('clave2', nuxt, {}, { '.same-origin.json': JSON.stringify({ apiKeys: ['backendApi'] }) })
  assert.equal(correr(d2).code, 1)
  const d3 = app('clave3', "export default defineNuxtConfig({ runtimeConfig: { public: { apiUrl: 'https://x.example' } } })")
  assert.equal(correr(d3).code, 1, 'apiUrl está entre los nombres comunes')
})

test('process.env crudo alimentando la base: falla', () => {
  const d = app('env', "const apiBase = process.env.NUXT_PUBLIC_API_BASE ?? '/api'\nexport default defineNuxtConfig({ runtimeConfig: { public: { apiBase } } })")
  assert.equal(correr(d).code, 1)
})

test('código del navegador con URL absoluta: falla, con archivo y línea', () => {
  const d = app('abs-call', cfg("'/demo/api'"), { 'app/lib/x.ts': "const a = 1\nawait $fetch('https://otro.example/v1/y')\n" })
  const r = correr(d)
  assert.equal(r.code, 1)
  assert.match(r.out, /app\/lib\/x\.ts:2/)
})

test('baseURL absoluta en un cliente: falla', () => {
  const d = app('abs-base', cfg("'/demo/api'"), { 'app/c.ts': "export const c = $fetch.create({ baseURL: 'https://otro.example' })\n" })
  assert.equal(correr(d).code, 1)
})

test('la superficie de SSO y los comentarios no cuentan', () => {
  const d = app('sso', cfg("'/demo/api'"), {
    'app/a.ts': "// $fetch('https://otro.example/x')\nconst u = $fetch(`https://apps.hematologico.com/sso/session`)\n",
  })
  assert.equal(correr(d).code, 0)
})

test('excepción revisada en .same-origin.json: pasa', () => {
  const d = app('allow', cfg("'/demo/api'"),
    { 'app/lib/x.ts': "await $fetch('https://cdn.example/estatico.json')\n" },
    { '.same-origin.json': JSON.stringify({ allow: [{ file: 'app/lib/x.ts', match: 'https://cdn.example/estatico.json', reason: 'archivo estático público, sin datos de la persona' }] }) })
  assert.equal(correr(d).code, 0)
})

test('excepción sin motivo real, o que ya no coincide con nada: falla', () => {
  const sinMotivo = app('allow-sin', cfg("'/demo/api'"),
    { 'app/lib/x.ts': "await $fetch('https://cdn.example/a.json')\n" },
    { '.same-origin.json': JSON.stringify({ allow: [{ file: 'app/lib/x.ts', match: 'https://cdn.example/a.json', reason: 'ok' }] }) })
  assert.equal(correr(sinMotivo).code, 1)
  const huerfana = app('allow-huerfana', cfg("'/demo/api'"), { 'app/lib/x.ts': 'export const x = 1\n' },
    { '.same-origin.json': JSON.stringify({ allow: [{ file: 'app/lib/x.ts', match: 'https://cdn.example/a.json', reason: 'ya no se usa esta llamada externa' }] }) })
  const r = correr(huerfana)
  assert.equal(r.code, 1)
  assert.match(r.out, /ya no coincide/)
})

test('app sin base declarada: pasa; sin nuxt.config: falla', () => {
  assert.equal(correr(app('sin-base', 'export default defineNuxtConfig({})')).code, 0)
  const vacio = join(raiz, 'vacio'); mkdirSync(vacio)
  assert.equal(correr(vacio).code, 1)
})

// ── Claves públicas de URL y valores de despliegue ────────────────────────────────────────
const cfgUrl = "export default defineNuxtConfig({ runtimeConfig: { public: { apiBase: '/demo/api', schedulingApiUrl: '', ssoApiUrl: '' } } })"

test('compose con URL absoluta para una clave pública de URL: falla', () => {
  const d = app('dep-compose', cfgUrl, {}, {
    'docker-compose.deploy.yml': 'services:\n  web:\n    environment:\n      - NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/queue/api\n',
  })
  const r = correr(d)
  assert.equal(r.code, 1)
  assert.match(r.out, /schedulingApiUrl/)
})

test('workflow con ${{ vars.X }} sin lista de excepciones: falla (cierra por el lado seguro)', () => {
  const d = app('dep-vars', cfgUrl, {}, {
    '.github/workflows/deploy.yml': 'jobs:\n  d:\n    env:\n      NUXT_PUBLIC_SCHEDULING_API_URL: ${{ vars.NUXT_PUBLIC_SCHEDULING_API_URL }}\n',
  })
  const r = correr(d)
  assert.equal(r.code, 1)
  assert.match(r.out, /variable externa/)
})

test('workflow con ${{ vars.X }} y clave en externalKeys con motivo: pasa', () => {
  const d = app('dep-vars-ok', cfgUrl, {}, {
    '.github/workflows/deploy.yml': 'jobs:\n  d:\n    env:\n      NUXT_PUBLIC_SCHEDULING_API_URL: ${{ vars.NUXT_PUBLIC_SCHEDULING_API_URL }}\n',
    '.same-origin.json': JSON.stringify({ externalKeys: [{ key: 'schedulingApiUrl', reason: 'servicio compartido detrás del proxy, revisado en el PR de adopción' }] }),
  })
  assert.equal(correr(d).code, 0)
})

test('despliegue con valor relativo y clave SSO externa: pasa', () => {
  const d = app('dep-rel', cfgUrl, {}, {
    'docker-compose.yml': 'services:\n  web:\n    environment:\n      NUXT_PUBLIC_SCHEDULING_API_URL: /queue/api\n      NUXT_PUBLIC_SSO_API_URL: ${SSO}\n',
  })
  assert.equal(correr(d).code, 0)
})

test('clave pública de URL con defecto absoluto (no sólo apiBase): falla', () => {
  const d = app('def-abs', "export default defineNuxtConfig({ runtimeConfig: { public: { apiBase: '/x', usersApiUrl: 'https://u.example' } } })")
  assert.equal(correr(d).code, 1)
})

test('externalKeys huérfana: falla', () => {
  const d = app('ext-huerfana', cfgUrl, {}, { '.same-origin.json': JSON.stringify({ externalKeys: [{ key: 'noExiste', reason: 'ya no existe esta clave en la app' }] }) })
  assert.equal(correr(d).code, 1)
})
