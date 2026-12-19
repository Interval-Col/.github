// Pruebas del portón same-origin (RFC 0013) con apps de juguete en un directorio temporal.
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

/** Arma una app. `nuxt` = cuerpo del nuxt.config; `archivos` = { 'ruta': texto } (app/, compose, workflows…). */
function app(nombre, nuxt, archivos = {}) {
  const dir = join(raiz, nombre)
  mkdirSync(join(dir, 'app'), { recursive: true })
  writeFileSync(join(dir, 'nuxt.config.ts'), nuxt)
  for (const [ruta, txt] of Object.entries(archivos)) {
    mkdirSync(dirname(join(dir, ruta)), { recursive: true })
    writeFileSync(join(dir, ruta), typeof txt === 'string' ? txt : JSON.stringify(txt))
  }
  return dir
}
// `--repo-root` explícito: las pruebas no dependen de los ancestros del directorio temporal.
const correr = (dir, ...args) => {
  const r = spawnSync(process.execPath, [GATE, `--repo-root=${dir}`, ...args], { cwd: dir, encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}
const pub = cuerpo => `export default defineNuxtConfig({ runtimeConfig: { backendBase: 'http://backend.example:8000', public: { ${cuerpo} } } })`
const pasa = (d, ...a) => assert.equal(correr(d, ...a).code, 0, correr(d, ...a).out)
const falla = (d, re, ...a) => { const r = correr(d, ...a); assert.equal(r.code, 1, r.out); if (re) assert.match(r.out, re) }
const CFG_URL = pub("apiBase: '/demo/api', schedulingApiUrl: '', ssoApiUrl: ''")

// ── nuxt.config ───────────────────────────────────────────────────────────────────────────
test('base relativa y sin llamadas absolutas: pasa (el salto del servidor, privado, no cuenta)', () => {
  pasa(app('ok', pub("apiBase: '/demo/api'"), { 'app/a.ts': "export const x = () => $fetch('/demo/api/x')\n" }))
})
test('apiBase absoluto, de protocolo relativo o con comentario previo: falla', () => {
  falla(app('abs', pub("apiBase: 'http://localhost:8000'")), /ABSOLUTA|absoluta/)
  falla(app('proto', pub("apiBase: '//otro.example'")))
  falla(app('coment', pub("apiBase: '/ok' /* //x */, apiUrl: 'https://x.example'")))
})
test('#1/#10 expresión completa: ternario, ?? y || con literal absoluto, y process.env sin coercionar', () => {
  falla(app('tern', "const apiBase = process.env.DEV ? 'http://localhost:8000' : '/api'\n" + pub('apiBase')))
  falla(app('nullish', pub("apiBase: process.env.X ?? '/api'")), /process\.env/)
  falla(app('multi', "const base =\n  process.env.PROD\n    ? '/api'\n    : 'https://dev.example/api'\n" + pub('apiBase: base')))
  pasa(app('coerc', "const apiBase = resolveClientApiBase(process.env.X, '/api')\n" + pub('apiBase')))
})
test('un emoji (par sustituto UTF-16) antes de runtimeConfig.public no corre la máscara', () => {
  pasa(app('emoji', "export default defineNuxtConfig({ app: { head: { title: '\u{1F4CA}' } }, runtimeConfig: { public: { apiBase: '/ti/api' } } })"))
  falla(app('emoji-abs', "export default defineNuxtConfig({ app: { head: { title: '\u{1F4CA}' } }, runtimeConfig: { public: { apiBase: 'https://x.example' } } })"))
})
test('#3 se revisan TODAS las claves, no sólo la primera', () => {
  falla(app('todas', pub("apiBase: '/ok', usersApiUrl: 'https://u.example', otraUrl: 'https://o.example'")), /otraUrl|usersApiUrl/)
})
test('#9 por VALOR (nombre cualquiera) y objetos anidados', () => {
  falla(app('valor', pub("backendApi: 'https://x.example'")))
  falla(app('anidado', pub("servicios: { agenda: { baseUrl: 'https://x.example' } }")))
  falla(app('apikey', pub("miBackend: process.env.X ?? '/a'"), { '.same-origin.json': { apiKeys: ['miBackend'] } }), /process\.env/)
})
test('#12 homónimos privados y nombres parecidos no cuentan', () => {
  pasa(app('priv', "export default defineNuxtConfig({ runtimeConfig: { apiBase: 'http://srv:8000', public: { openapiUrl: '/docs', apiBase: '/ok' } } })"))
})
test('un metacarácter en apiKeys no rompe el RegExp', () => {
  pasa(app('esc', pub("apiBase: '/ok'"), { '.same-origin.json': { apiKeys: ['a.b', 'x(y'] } }))
})

// ── app/ ──────────────────────────────────────────────────────────────────────────────────
test('#7 URL absoluta en llamada de varias líneas, genérico, constante, WebSocket, sendBeacon, baseURL', () => {
  const casos = {
    multilinea: "await $fetch(\n  'https://otro.example/v1/y',\n)\n",
    generico: "const r = await useFetch<Foo>(\n  `https://otro.example/v1`)\n",
    constante: "const URL_X = 'https://otro.example/v1'\nawait $fetch(URL_X)\n",
    socket: "const ws = new WebSocket('wss://otro.example/ws')\n",
    beacon: "navigator.sendBeacon('//otro.example/b')\n",
    base: "const c = $fetch.create({ baseURL: 'https://otro.example' })\n",
  }
  for (const [n, txt] of Object.entries(casos)) falla(app(`call-${n}`, pub("apiBase: '/ok'"), { 'app/lib/x.ts': `const a = 1\n${txt}` }), /app\/lib\/x\.ts:\d+/)
})
test('#6 un «/**» en una cadena no ciega el portón; los comentarios y los *.spec.ts no cuentan', () => {
  falla(app('glob', pub("apiBase: '/ok'"), { 'app/x.ts': "const g = 'app/**/*.vue'\nawait $fetch('https://otro.example/x')\n" }), /x\.ts:2/)
  pasa(app('coment', pub("apiBase: '/ok'"), {
    'app/a.ts': "// $fetch('https://otro.example/x')\n/* https://otro.example */\n",
    'app/a.spec.ts': "await $fetch('https://otro.example/x')\n",
    'app/b.vue': '<svg xmlns="http://www.w3.org/2000/svg"></svg>\n<!-- https://otro.example -->\n',
  }))
})
test('#5 SSO por URL parseada: ruta real pasa; subdominio engañoso o ruta de API no', () => {
  pasa(app('sso', pub("apiBase: '/ok'"), { 'app/a.ts': "const u = `https://devapps.hematologico.com/auth/login`\nconst p = 'https://apps.hematologico.com/auth'\n" }))
  falla(app('sso-falso', pub("apiBase: '/ok'"), { 'app/a.ts': "$fetch('https://devapps.hematologico.com.evil.example/auth/x')\n" }))
  falla(app('sso-api', pub("apiBase: '/ok'"), { 'app/a.ts': "$fetch('https://apps.hematologico.com/finance/api/x')\n" }))
  falla(app('sso-raiz', pub("apiBase: '/ok'"), { 'app/a.ts': "const p = 'https://apps.hematologico.com/'\n" }))   // N5: la raíz ya no está exceptuada
  falla(app('sso-clave', pub("apiBase: '/ok', ssoEvil: 'https://otro.example'")))
})
test('#11 excepciones: una entrada por URL, con host real y motivo; las huérfanas fallan', () => {
  const f = { 'app/lib/x.ts': "await $fetch('https://cdn.example/a.json')\nawait $fetch('https://cdn.example/b.json')\n" }
  const e = (match, reason = 'archivo estático público, sin datos de la persona') => ({ allow: [{ file: 'app/lib/x.ts', match, reason }] })
  falla(app('allow-una', pub("apiBase: '/ok'"), { ...f, '.same-origin.json': e('https://cdn.example/a.json') }), /b\.json/)
  pasa(app('allow-dos', pub("apiBase: '/ok'"), { ...f, '.same-origin.json': { allow: [e('https://cdn.example/a.json').allow[0], e('https://cdn.example/b.json').allow[0]] } }))
  falla(app('allow-sin-host', pub("apiBase: '/ok'"), { ...f, '.same-origin.json': e('cdn.example') }), /inválida/)
  falla(app('allow-sin-motivo', pub("apiBase: '/ok'"), { ...f, '.same-origin.json': e('https://cdn.example/a.json', 'ok') }), /inválida/)
  falla(app('allow-huerfana', pub("apiBase: '/ok'"), { 'app/lib/x.ts': 'export const x = 1\n', '.same-origin.json': e('https://cdn.example/a.json') }), /ya no coincide/)
})

// ── despliegue ────────────────────────────────────────────────────────────────────────────
const compose = linea => `services:\n  web:\n    environment:\n      ${linea}\n`
const wf = linea => `jobs:\n  d:\n    steps:\n      - run: ${linea}\n`
test('#4 literal absoluto en compose falla, y externalKeys NO lo exime', () => {
  const d = app('dep-lit', CFG_URL, { 'docker-compose.deploy.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: https://api.example/queue/api') })
  falla(d, /ABSOLUTA/)
  falla(app('dep-lit-ext', CFG_URL, {
    'docker-compose.deploy.yml': compose('- NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/queue/api'),
    '.same-origin.json': { externalKeys: [{ key: 'schedulingApiUrl', reason: 'servicio compartido revisado en el PR de adopción' }] },
  }), /ABSOLUTA/)
})
test('variable externa: falla sin lista, pasa con externalKeys; defecto relativo visible pasa; vacío o absoluto no', () => {
  const g = { '.github/workflows/d.yml': 'jobs:\n  d:\n    env:\n      NUXT_PUBLIC_SCHEDULING_API_URL: ${{ vars.NUXT_PUBLIC_SCHEDULING_API_URL }}\n' }
  falla(app('var', CFG_URL, g), /variable externa/)
  pasa(app('var-ok', CFG_URL, { ...g, '.same-origin.json': { externalKeys: [{ key: 'schedulingApiUrl', reason: 'servicio compartido revisado en el PR de adopción' }] } }))
  pasa(app('var-rel', CFG_URL, { 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: ${NUXT_PUBLIC_SCHEDULING_API_URL:-/queue/api}') }))
  falla(app('var-vacio', CFG_URL, { 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: ${X:-}') }), /variable externa/)
  falla(app('var-abs', CFG_URL, { 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: ${X:-https://api.example/q}') }), /ABSOLUTA/)
})
test('#8 formas del despliegue: run/export, --build-arg, Dockerfile ARG, .env.production, clave anidada', () => {
  falla(app('run', CFG_URL, { '.github/workflows/d.yml': wf('export NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/q && build') }), /ABSOLUTA/)
  falla(app('barg', CFG_URL, { '.github/workflows/d.yml': wf('docker build --build-arg NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/q .') }), /ABSOLUTA/)
  falla(app('docker', CFG_URL, { Dockerfile: 'FROM x\nARG NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/q\n' }), /ABSOLUTA/)
  falla(app('envprod', CFG_URL, { '.env.production': 'NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/q\n' }), /ABSOLUTA/)
  falla(app('anid', pub("servicios: { agenda: { baseUrl: '' } }"), { 'docker-compose.yml': compose('NUXT_PUBLIC_SERVICIOS_AGENDA_BASE_URL: https://x.example') }), /ABSOLUTA/)
  pasa(app('env-ejemplo', CFG_URL, { '.env.example': 'NUXT_PUBLIC_SCHEDULING_API_URL=https://api.example/q\n' }))
})
test('SSO por nombre cerrado y valores relativos en el despliegue: pasa', () => {
  pasa(app('dep-ok', CFG_URL, { 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: /queue/api\n      NUXT_PUBLIC_SSO_API_URL: ${SSO}') }))
})
test('#13 monorepo: deployFiles limita los archivos revisados', () => {
  const malo = { 'docker-compose.otra.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: https://api.example/q') }
  falla(app('mono', CFG_URL, malo))
  pasa(app('mono-ok', CFG_URL, { ...malo, 'docker-compose.esta.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: /q'), '.same-origin.json': { deployFiles: ['docker-compose.esta.yml'] } }))
  // N8: una entrada de deployFiles que no coincide con ningún archivo es huérfana
  falla(app('mono-huerfana', CFG_URL, { ...malo, '.same-origin.json': { deployFiles: ['docker-compose.otra.yml', 'no-existe.yml'] } }), /no-existe\.yml/)
})
test('externalKeys huérfana o sin motivo: falla', () => {
  falla(app('ext-huerfana', CFG_URL, { '.same-origin.json': { externalKeys: [{ key: 'schedulingApiUrl', reason: 'servicio compartido revisado en el PR' }] } }), /ya no se fija/)
  falla(app('ext-sin', CFG_URL, { '.same-origin.json': { externalKeys: [{ key: 'schedulingApiUrl', reason: 'x' }] } }), /inválida/)
})

// ── rama ownBackend y casos sin base ──────────────────────────────────────────────────────
test('ownBackend: exige un useApi que derive la base', () => {
  const nuxt = 'export default defineNuxtConfig({ runtimeConfig: { public: { ownBackend: true } } })'
  falla(app('own-no', nuxt), /ownBackend/)
  pasa(app('own-si', nuxt, { 'app/composables/api/useApi.ts': 'export const f = () => $fetch.create({ baseURL: deriveApiBase(x) })\n' }))
  falla(app('own-comentado', nuxt, { 'app/composables/useApi.ts': '// baseURL: deriveApiBase(x)\n' }), /ownBackend/)
})
test('app sin base declarada pasa; sin nuxt.config o sin app/ falla', () => {
  pasa(app('sin-base', 'export default defineNuxtConfig({})'))
  const vacio = join(raiz, 'vacio'); mkdirSync(vacio)
  assert.equal(correr(vacio).code, 1)
})

// ── Segunda ronda de revisión (N1–N12) ────────────────────────────────────────────────────
test('N1 `public` no literal: spread, constante o importado', () => {
  falla(app('n1-spread', pub("apiBase: '/ok', ...extra")), /no puede leer|spread/)
  falla(app('n1-import', "export default defineNuxtConfig({ runtimeConfig: { public: publicCfg } })"), /no es un objeto literal/)
  falla(app('n1-const', "const pc = { apiBase: 'https://x.example' }\nexport default defineNuxtConfig({ runtimeConfig: { public: pc } })"))
  pasa(app('n1-const-ok', "const pc = { apiBase: '/ok' }\nexport default defineNuxtConfig({ runtimeConfig: { public: pc } })"))
})
test('N2 una clave vigilada sólo admite literales, constantes y coercionadores', () => {
  falla(app('n2-llamada', "import { f } from './x'\n" + pub('apiBase: f()')), /«f»/)
  falla(app('n2-ident', "import { base } from './x'\n" + pub('apiBase: base')), /«base»/)
  falla(app('n2-destruct', "const { b } = cfg()\n" + pub('apiBase: b')), /«b»|«cfg»/)
  falla(app('n2-plantilla', "const h = 'x'\n" + pub('apiBase: `/${h}/api`')), /plantilla/)
  pasa(app('n2-ok', "const base = '/a'\n" + pub('apiBase: base')))
})
test('N3 todo process.env debe quedar dentro de un coercionador', () => {
  falla(app('n3-fuera', "const apiBase = resolveClientApiBase('/api') + process.env.X\n" + pub('apiBase')), /SIN COERCIONAR/)
  falla(app('n3-meta', pub("apiBase: import.meta.env.X ?? '/a'")), /SIN COERCIONAR/)
  pasa(app('n3-dentro', "const apiBase = resolveClientApiBase(process.env.X ?? '/api')\n" + pub('apiBase')))
})
test('N4 cualquier NUXT_PUBLIC_* con URL absoluta falla, aunque la clave no esté en nuxt.config', () => {
  falla(app('n4', pub("apiBase: '/ok'"), { 'docker-compose.yml': compose('NUXT_PUBLIC_ALGO_RARO: https://x.example/q') }), /ABSOLUTA/)
})
test('N5 en el despliegue la excepción SSO es sólo por las claves cerradas, no por el valor', () => {
  pasa(app('n5-ok', pub("apiBase: '/ok', ssoPortalUrl: ''"), { 'docker-compose.yml': compose('NUXT_PUBLIC_SSO_PORTAL_URL: https://devapps.hematologico.com/') }))
  falla(app('n5-valor', pub("apiBase: '/ok', schedulingApiUrl: ''"), { 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: https://devapps.hematologico.com/auth') }), /ABSOLUTA/)
})
test('N6 cadenas que terminan en «://» o «//» (esquema + host concatenados)', () => {
  falla(app('n6-a', pub("apiBase: '/ok'"), { 'app/a.ts': "const u = 'https://' + host\n" }), /concatenación/)
  falla(app('n6-b', pub("apiBase: '/ok'"), { 'app/a.ts': "const u = '//' + host\n" }), /concatenación/)
  pasa(app('n6-guarda', pub("apiBase: '/ok'"), { 'app/a.ts': "export const ok = v => v.startsWith('/') && !v.startsWith('//')\n" }))
  falla(app('n6-c', pub("apiBase: '/ok'"), { 'app/a.ts': 'const u = `${proto}://${host}/x`\n' }))
})
test('N7 un esquema visible antes de una variable cuenta como absoluto, aun con externalKeys', () => {
  const ext = { '.same-origin.json': { externalKeys: [{ key: 'schedulingApiUrl', reason: 'servicio compartido revisado en el PR de adopción' }] } }
  falla(app('n7-a', CFG_URL, { ...ext, 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: https://${HOST}/q') }), /ABSOLUTA/)
  falla(app('n7-b', CFG_URL, { ...ext, '.github/workflows/d.yml': 'env:\n  NUXT_PUBLIC_SCHEDULING_API_URL: https://${{ vars.H }}/q\n' }), /ABSOLUTA/)
  falla(app('n7-c', CFG_URL, { ...ext, 'docker-compose.yml': compose('NUXT_PUBLIC_SCHEDULING_API_URL: ${SCHEME}://h/q') }), /ABSOLUTA/)
})
test('N9 `.invalid` y `pmtiles://`', () => {
  pasa(app('n9-invalid', pub("apiBase: '/ok'"), { 'app/a.ts': "const u = 'https://ejemplo.invalid/x'\n" }))
  falla(app('n9-pmtiles', pub("apiBase: '/ok'"), { 'app/a.ts': "const u = 'pmtiles://otro.example/x.pmtiles'\n" }))
})
test('N9 modo --solo-codigo (el CI del registry lo corre sobre registry/app/)', () => {
  const d = app('solo', pub("apiBase: '/ok'"), { 'app/a.ts': "await $fetch('https://otro.example/x')\n" })
  assert.equal(correr(d, '--solo-codigo=app').code, 1)
  const l = app('solo-ok', 'sin nuxt.config valido', { 'app/a.ts': 'export const a = 1\n' })
  assert.equal(correr(l, '--solo-codigo=app').code, 0)
})
test('N10 `//` en la plantilla de un .vue no es un comentario; en <script> sí', () => {
  falla(app('n10-plantilla', pub("apiBase: '/ok'"), { 'app/a.vue': "<template>\n  <p>Visita // y luego</p>\n  <img src=\"https://otro.example/x.png\">\n</template>\n" }), /a\.vue:3/)
  pasa(app('n10-script', pub("apiBase: '/ok'"), { 'app/a.vue': "<script setup>\n// https://otro.example/x\n</script>\n<template><p>hola</p></template>\n" }))
})
test('N11 `allow` compara host + prefijo de ruta, no texto', () => {
  const e = match => ({ '.same-origin.json': { allow: [{ file: 'app/a.ts', match, reason: 'archivo estático público, sin datos de la persona' }] } })
  const f = u => ({ 'app/a.ts': `await $fetch('${u}')\n` })
  falla(app('n11-host', pub("apiBase: '/ok'"), { ...f('https://cdn.example.evil/a.json'), ...e('https://cdn.example') }))
  falla(app('n11-seg', pub("apiBase: '/ok'"), { ...f('https://cdn.example/a.json.evil'), ...e('https://cdn.example/a') }))
  pasa(app('n11-ok', pub("apiBase: '/ok'"), { ...f('https://cdn.example/a/b.json'), ...e('https://cdn.example/a') }))
})
test('N12 lee .tsx/.mts/.cjs', () => {
  for (const ext of ['tsx', 'mts', 'cjs']) falla(app(`n12-${ext}`, pub("apiBase: '/ok'"), { [`app/a.${ext}`]: "fetch('https://otro.example/x')\n" }))
})

// ── Navegación vs llamadas (decisión de German, 2026-12-13) ──────────────────────────────
const vue = tpl => ({ 'app/a.vue': `<template>\n${tpl}\n</template>\n` })
test('navegación: <a href> y NuxtLink/RouterLink con literal estático pasan', () => {
  pasa(app('nav-a', pub("apiBase: '/ok'"), vue('  <a href="https://otro.example/doc">doc</a>')))
  pasa(app('nav-link', pub("apiBase: '/ok'"), vue('  <NuxtLink to="https://otro.example/x">x</NuxtLink>\n  <RouterLink href="https://otro.example/y">y</RouterLink>')))
  pasa(app('nav-bound', pub("apiBase: '/ok'"), vue('  <a :href="\'https://otro.example/doc\'">doc</a>')))
})
test('navegación: :href calculado con URL, src, action y srcset siguen marcados', () => {
  falla(app('nav-calc', pub("apiBase: '/ok'"), vue('  <a :href="ok ? \'https://otro.example/a\' : \'/b\'">x</a>')), /otro\.example/)
  falla(app('nav-calc2', pub("apiBase: '/ok'"), vue('  <a :href="base + \'https://otro.example/a\'">x</a>')))
  falla(app('nav-iframe', pub("apiBase: '/ok'"), vue('  <iframe src="https://otro.example/x"></iframe>')), /otro\.example/)
  falla(app('nav-form', pub("apiBase: '/ok'"), vue('  <form action="https://otro.example/x"></form>')))
  falla(app('nav-img', pub("apiBase: '/ok'"), vue('  <img src="https://otro.example/x.png">')))
  falla(app('nav-script-src', pub("apiBase: '/ok'"), vue('  <script src="https://otro.example/x.js"></script>')))
  falla(app('nav-div-href', pub("apiBase: '/ok'"), vue('  <div href="https://otro.example/x"></div>')))
})
test('navegación: dentro de <script> de un .vue, todo literal absoluto se marca', () => {
  falla(app('nav-script', pub("apiBase: '/ok'"), { 'app/a.vue': "<script setup>\nconst u = 'https://otro.example/x'\n</script>\n<template><a href=\"https://otro.example/doc\">d</a></template>\n" }), /a\.vue:2/)
})
test('linkFiles: datos de enlaces pasan; con fetch dentro falla; huérfana falla', () => {
  const lf = { linkFiles: [{ file: 'app/utils/refs.ts', reason: 'lista de referencias bibliográficas, sólo datos' }] }
  pasa(app('lf-ok', pub("apiBase: '/ok'"), { 'app/utils/refs.ts': "export const REFS = [{ url: 'https://doi.example/1' }, { url: 'https://doi.example/2' }]\n", '.same-origin.json': lf }))
  falla(app('lf-fetch', pub("apiBase: '/ok'"), { 'app/utils/refs.ts': "export const REFS = [{ url: 'https://doi.example/1' }]\nexport const f = () => $fetch(REFS[0].url)\n", '.same-origin.json': lf }), /linkFiles|\$fetch/)
  falla(app('lf-ws', pub("apiBase: '/ok'"), { 'app/utils/refs.ts': "export const r = 'https://doi.example/1'\nnew WebSocket('/x')\n", '.same-origin.json': lf }), /WebSocket/)
  falla(app('lf-huerfana', pub("apiBase: '/ok'"), { 'app/utils/refs.ts': 'export const REFS = []\n', '.same-origin.json': lf }), /linkFiles/)
  falla(app('lf-sin-motivo', pub("apiBase: '/ok'"), { 'app/utils/refs.ts': "export const r = 'https://doi.example/1'\n", '.same-origin.json': { linkFiles: [{ file: 'app/utils/refs.ts', reason: 'x' }] } }), /inválida/)
  falla(app('lf-no-listado', pub("apiBase: '/ok'"), { 'app/utils/refs.ts': "export const r = 'https://doi.example/1'\n" }))
})

// ── Costo de adopción (2026-12-13): pmtiles del registry, guardas y publicUrls ─────────────
test('mapa.ts del registry: la plantilla pmtiles://${o.url} está exenta, sólo ahí y sólo exacta', () => {
  const cuerpo = "export const f = (o) => ({ url: `pmtiles://${o.url}` })\n"
  pasa(app('mapa-ok', pub("apiBase: '/ok'"), { 'app/lib/mapa.ts': cuerpo }))
  falla(app('mapa-otro-archivo', pub("apiBase: '/ok'"), { 'app/lib/otro.ts': cuerpo }), /pmtiles/)
  falla(app('mapa-otra-plantilla', pub("apiBase: '/ok'"), { 'app/lib/mapa.ts': "export const f = (o) => `pmtiles://otro.example/${o.url}`\n" }), /otro\.example/)
})
test('cadenas que terminan en :// o //: guardas de replace/slice/comparación pasan; concatenar sigue fallando', () => {
  const ok = [
    "export const a = (u) => u.replace('https://', '')\n",
    "export const b = (u) => u.slice('//') && u.split('://')\n",
    "export const c = (u) => u === 'https://' || u !== '//' || 'http://' == u\n",
    "export const d = (u) => u.startsWith('https://') && u.endsWith('//') && u.includes('://') && u.indexOf('://') > 0\n",
  ]
  ok.forEach((txt, i) => pasa(app(`guarda-${i}`, pub("apiBase: '/ok'"), { 'app/a.ts': txt })))
  falla(app('concat', pub("apiBase: '/ok'"), { 'app/a.ts': "export const u = (h) => 'https://' + h\n" }), /termina en/)
  falla(app('concat-tpl', pub("apiBase: '/ok'"), { 'app/a.ts': "export const u = (h) => `https://${h}` + `//`\n" }))
})
test('publicUrls: valor visible exento por clave+valor exactos; cambia el valor, la clave o falta el motivo: falla', () => {
  const cfg = pub("apiBase: '/ok', siteUrl: 'https://sitio.example'")
  const pu = valor => ({ '.same-origin.json': { publicUrls: [{ key: 'siteUrl', value: valor, reason: 'URL canónica del sitio para metadatos, no es una llamada' }] } })
  pasa(app('pu-ok', cfg, pu('https://sitio.example')))
  falla(app('pu-valor', cfg, pu('https://otro.example')), /sitio\.example|publicUrls/)
  falla(app('pu-clave', cfg, { '.same-origin.json': { publicUrls: [{ key: 'otraUrl', value: 'https://sitio.example', reason: 'URL canónica del sitio para metadatos' }] } }), /sitio\.example/)
  falla(app('pu-motivo', cfg, { '.same-origin.json': { publicUrls: [{ key: 'siteUrl', value: 'https://sitio.example', reason: 'x' }] } }), /inválida/)
  falla(app('pu-huerfana', pub("apiBase: '/ok'"), pu('https://sitio.example')), /publicUrls/)
})
test('publicUrls: también exime el valor visible en el despliegue (NUXT_PUBLIC_SITE_URL)', () => {
  const cfg = pub("apiBase: '/ok', siteUrl: 'https://sitio.example'")
  const cj = { '.same-origin.json': { publicUrls: [{ key: 'siteUrl', value: 'https://sitio.example', reason: 'URL canónica del sitio para metadatos, no es una llamada' }] } }
  pasa(app('pu-dep-ok', cfg, { ...cj, 'docker-compose.yml': 'services:\n  w:\n    environment:\n      NUXT_PUBLIC_SITE_URL: https://sitio.example\n' }))
  falla(app('pu-dep-otro', cfg, { ...cj, 'docker-compose.yml': 'services:\n  w:\n    environment:\n      NUXT_PUBLIC_SITE_URL: https://malo.example\n' }), /malo\.example/)
})

// ── Hallazgos de revisión (2026-12-13): guardas concatenadas, comentarios y publicUrls ─────
test('guardas pegadas a una concatenación (+) siguen fallando', () => {
  const malos = [
    "export const a = (api, h) => api.replace('https://' + h)\n",
    "export const b = (h) => location.replace('https://' + h)\n",
    "export const c = (h) => router.replace('//' + h)\n",
    "export const d = (h) => $fetch(''.slice('https://') + h)\n",
    "export const e = (x, h) => x == 'https://' + h\n",
    "export const f = (x, h) => h + 'https://' == x\n",
  ]
  malos.forEach((txt, i) => falla(app(`guarda-mala-${i}`, pub("apiBase: '/ok'"), { 'app/a.ts': txt }), /termina en/))
})
test('un comentario no activa la guarda de comparación', () => {
  falla(app('guarda-coment', pub("apiBase: '/ok'"), { 'app/a.ts': "export const a = (h) => $fetch( // ==\n 'https://' + h)\n" }), /termina en/)
  falla(app('guarda-coment2', pub("apiBase: '/ok'"), { 'app/a.ts': "export const a = (h) => $fetch(/* == */ 'https://' + h)\n" }), /termina en/)
})
test('publicUrls no puede eximir una base de API, un valor no http(s) ni una URL leída en un archivo que llama', () => {
  const pu = (key, value = 'https://sitio.example') => ({ '.same-origin.json': { publicUrls: [{ key, value, reason: 'URL canónica del sitio para metadatos, no es una llamada' }] } })
  falla(app('pu-base', pub("apiBase: 'https://sitio.example'"), pu('apiBase')), /no puede eximirse/)
  falla(app('pu-sufijo', pub("apiBase: '/ok', otraBase: 'https://sitio.example'"), pu('otraBase')), /no puede eximirse/)
  falla(app('pu-wss', pub("apiBase: '/ok', siteUrl: 'wss://sitio.example'"), pu('siteUrl', 'wss://sitio.example')), /no puede eximirse|inválida/)
  const cfg = pub("apiBase: '/ok', siteUrl: 'https://sitio.example'")
  falla(app('pu-llamada', cfg, { ...pu('siteUrl'), 'app/a.ts': "export const f = () => { const c = useRuntimeConfig(); return $fetch(c.public.siteUrl + '/x') }\n" }), /public\.siteUrl/)
  pasa(app('pu-enlace', cfg, { ...pu('siteUrl'), 'app/a.vue': '<template><a :href="config.public.siteUrl">x</a></template>\n<script setup lang="ts">\nconst config = useRuntimeConfig()\n</script>\n' }))
})
test('publicUrls se compara por la ruta completa, no por la hoja', () => {
  const cfg = pub("apiBase: '/ok', sitio: { siteUrl: 'https://sitio.example' }")
  const cj = key => ({ '.same-origin.json': { publicUrls: [{ key, value: 'https://sitio.example', reason: 'URL canónica del sitio para metadatos, no es una llamada' }] } })
  pasa(app('pu-ruta', cfg, cj('sitio.siteUrl')))
  falla(app('pu-hoja', cfg, cj('siteUrl')), /sitio\.example/)
})
