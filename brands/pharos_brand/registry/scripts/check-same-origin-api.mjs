#!/usr/bin/env node
/**
 * CI gate: el navegador habla SÓLO con su propio backend, en el mismo origen (RFC 0013).
 *
 * CANONICAL REGISTRY COPY — fuente de verdad de este portón. Se distribuye a las apps con
 * `scripts/sync-pharos-registry.sh` (copia todo `registry/scripts/check-*.mjs`). No edites la
 * copia de la app: edita esta y vuelve a sincronizar. No corre solo: cada app lo encadena en su
 * `lint-check` (ver README del registry, sección «Same-origin»).
 *
 * USO (desde la carpeta que contiene `app/` y `nuxt.config.*`):
 *   node scripts/check-same-origin-api.mjs [--api-key=<nombre>]… [--config=<ruta>] [--repo-root=<dir>]
 *
 * LA REGLA — el navegador sólo llama (1) a su propio backend, en el mismo origen vía el proxy
 * (`/<app>/api`), y (2) a la superficie de SSO de RFC 0002. Todo lo demás lo consume el backend.
 * Una regla que sólo vive en un documento no gobierna: este portón la hace visible al incumplirla.
 *
 * DISEÑO: cierra por el lado seguro. Si no puede ver un valor, falla y pide una excepción revisada.
 *
 * QUÉ REVISA
 *   1. `nuxt.config`, dentro de `runtimeConfig.public` (nunca las claves privadas: ésas son el
 *      salto del servidor y SÍ son absolutas). Se vigila toda clave que termine en `Url`/`URL`/
 *      `Base`/`BaseUrl`, las `apiKeys` configuradas y, por VALOR, cualquier clave pública que
 *      lleve una URL absoluta. De cada una se lee la expresión completa (y las constantes que
 *      use): falla con un literal absoluto, o con `process.env`/`import.meta.env` que no pase por
 *      un coercionador cerrado (`resolveClientApiBase`, `deriveApiBase`, o los de `coercers`).
 *   2. `app/`: falla CUALQUIER literal `http(s)://`, `ws(s)://` o `//host` fuera de comentarios
 *      (llamadas en varias líneas, constantes, WebSocket, sendBeacon, baseURL…). Se excluyen
 *      `*.spec.*`/`*.test.*`, el código generado (`app/lib/api/generated/`), los espacios de nombres `www.w3.org` y la superficie de SSO
 *      (host + prefijo de ruta, por URL parseada).
 *   3. El DESPLIEGUE: el valor que `docker-compose*.yml`, `.github/workflows/*.yml`,
 *      `Dockerfile*` y `.env.production` le ponen a `NUXT_PUBLIC_<CLAVE>` (de `.env.example`
 *      sólo cuentan los nombres; nunca se leen `.env` reales). Un literal absoluto falla siempre.
 *      Un valor que viene de una variable no se puede ver: falla, salvo que su valor visible por
 *      defecto sea relativo (`${X:-/app/api}`) o la clave esté en `externalKeys` con motivo.
 *
 * `.same-origin.json` (junto a `nuxt.config`, archivo REVISADO en el PR de la app):
 *   {
 *     "apiKeys":      ["backendApi"],            // claves públicas extra a vigilar
 *     "coercers":     ["miCoercionador"],        // se suman a los coercionadores cerrados
 *     "deployFiles":  ["docker-compose.deploy.yml", ".github/workflows/ci-cd.yml"], // monorepo
 *     "externalKeys": [{ "key": "webSocketUrl", "reason": "…≥15 caracteres…" }],
 *     "allow":        [{ "file": "app/x.ts", "match": "https://host.example/ruta", "reason": "…" }]
 *   }
 *   · `allow`: una entrada por URL; `match` debe ser una URL absoluta con host y estar en la línea.
 *   · `externalKeys` sólo exime «el valor viene de una variable», nunca un literal absoluto visible.
 *   · Toda excepción que ya no se use FALLA, para que las listas no se pudran.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const RAIZ = process.cwd()
const ARGS = process.argv.slice(2)
const argValor = n => ARGS.filter(a => a.startsWith(`--${n}=`)).map(a => a.slice(n.length + 3))
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const fallos = []

const CLAVES_COMUNES = ['apiBase', 'apiBaseUrl', 'apiBaseURL', 'apiUrl']
const COERCIONADORES = ['resolveClientApiBase', 'deriveApiBase']
const SSO_CLAVES = new Set(['ssoPortalUrl', 'ssoLoginUrl', 'ssoApiUrl'])
const SSO_HOSTS = new Set(['apps.hematologico.com', 'devapps.hematologico.com'])
const SSO_RUTAS = ['/auth', '/sso', '/login', '/logout', '/session']
const NO_RED = new Set(['www.w3.org'])
const EXT = new Set(['.ts', '.mjs', '.js', '.vue'])
const IGNORA = ['node_modules/', '.nuxt/', '.output/', 'app/lib/api/generated/']

// ── Un solo tokenizador (cadena / comentario de línea / de bloque) ───────────────────────
/** Devuelve el texto con los comentarios en blanco (conserva los saltos de línea, así los
 *  números de línea cuadran) y la lista de cadenas. Una cadena `'`/`"` termina en el salto de
 *  línea, así un apóstrofo suelto en una plantilla no devora el archivo. */
function tokeniza(texto, html = false) {
  let limpio = ''
  const cadenas = []
  const blanco = s => s.replace(/[^\n]/g, ' ')
  let i = 0
  const n = texto.length
  while (i < n) {
    const c = texto[i]
    const d = texto[i + 1]
    if (c === '/' && d === '/') {
      let j = texto.indexOf('\n', i); if (j < 0) j = n
      limpio += blanco(texto.slice(i, j)); i = j; continue
    }
    if (c === '/' && d === '*') {
      let j = texto.indexOf('*/', i + 2); j = j < 0 ? n : j + 2
      limpio += blanco(texto.slice(i, j)); i = j; continue
    }
    if (html && texto.startsWith('<!--', i)) {
      let j = texto.indexOf('-->', i + 4); j = j < 0 ? n : j + 3
      limpio += blanco(texto.slice(i, j)); i = j; continue
    }
    if (c === "'" || c === '"' || c === '`') {
      const ini = i
      i++
      while (i < n) {
        const e = texto[i]
        if (e === '\\') { i += 2; continue }
        if (e === c) { i++; break }
        if (e === '\n' && c !== '`') break
        i++
      }
      i = Math.min(i, n)
      cadenas.push({ ini, fin: i, texto: texto.slice(ini, i) })
      limpio += texto.slice(ini, i); continue
    }
    limpio += c; i++
  }
  return { limpio, cadenas }
}
/** Igual que `limpio` pero con el interior de las cadenas en `_`: para leer ESTRUCTURA. */
function enmascara(limpio, cadenas) {
  const a = [...limpio]
  for (const { ini, fin } of cadenas) for (let k = ini + 1; k < fin - 1; k++) if (a[k] !== '\n') a[k] = '_'
  return a.join('')
}
const lineaDe = (texto, pos) => texto.slice(0, pos).split('\n').length

// ── URLs ─────────────────────────────────────────────────────────────────────────────────
const URL_ABS = /(?<![A-Za-z0-9+.\-})\]])(?:(?:https?|wss?):)?\/\/(?=[A-Za-z0-9[$])[^\s'"`<>)]*/gi
const absoluta = v => /^(?:(?:https?|wss?):)?\/\/\S/i.test(v)
const relativa = v => v.startsWith('/') && !v.startsWith('//')
function parsea(u) {
  try { return new URL(u.startsWith('//') ? `https:${u}` : u) } catch { return null }
}
/** Superficie de SSO (RFC 0002) por URL PARSEADA: host conocido + prefijo de ruta. */
function esUrlSso(u) {
  const p = parsea(u)
  if (!p || !SSO_HOSTS.has(p.hostname)) return false
  return p.pathname === '/' || SSO_RUTAS.some(r => p.pathname === r || p.pathname.startsWith(`${r}/`))
}
const noEsRed = u => { const p = parsea(u); return Boolean(p && NO_RED.has(p.hostname)) }

// ── Configuración por app ────────────────────────────────────────────────────────────────
const rutaCfg = argValor('config')[0] ?? join(RAIZ, '.same-origin.json')
let usuario = {}
if (existsSync(rutaCfg)) {
  try { usuario = JSON.parse(readFileSync(rutaCfg, 'utf8')) } catch (e) {
    fallos.push(`.same-origin.json  no es JSON válido (${e.message}).`)
  }
}
const ident = x => typeof x === 'string' && /^[A-Za-z_$][\w$]*$/.test(x)
const CLAVES = [...new Set([...CLAVES_COMUNES, ...(usuario.apiKeys ?? []), ...argValor('api-key')].filter(ident))]
const COERC = [...COERCIONADORES, ...(usuario.coercers ?? []).filter(ident)]
const motivoOk = r => typeof r === 'string' && r.trim().length >= 15

const ALLOW = []
for (const [i, e] of (usuario.allow ?? []).entries()) {
  if (!e || typeof e.file !== 'string' || !e.file || !motivoOk(e.reason)
    || typeof e.match !== 'string' || !absoluta(e.match) || !parsea(e.match)?.hostname) {
    fallos.push(`.same-origin.json  allow[${i}] inválida: pide \`file\`, un \`match\` que sea una URL absoluta con host y un \`reason\` de verdad (≥ 15 caracteres).`)
    continue
  }
  ALLOW.push({ ...e, usada: false })
}
/** ¿Está esta URL exceptuada en este archivo? (una entrada = una URL) */
function permitida(rel, url) {
  const e = ALLOW.find(x => x.file === rel && url.startsWith(x.match))
  if (e) e.usada = true
  return Boolean(e)
}
const EXTERNAS = new Map()
for (const [i, e] of (usuario.externalKeys ?? []).entries()) {
  if (!e || typeof e.key !== 'string' || !motivoOk(e.reason)) {
    fallos.push(`.same-origin.json  externalKeys[${i}] inválida: pide \`key\` y un \`reason\` de verdad (≥ 15 caracteres).`)
    continue
  }
  EXTERNAS.set(e.key, { ...e, usada: false })
}

/** Reporta cada URL absoluta de un conjunto de cadenas, salvo SSO / no-red / excepción revisada.
 *  `linea(c, m)` da el número de línea del hallazgo. */
function revisaUrls(rel, cadenas, linea, clave = '') {
  for (const c of cadenas) {
    for (const m of c.texto.matchAll(URL_ABS)) {
      const url = m[0].replace(/[.,;]+$/, '')
      if (esUrlSso(url) || noEsRed(url) || permitida(rel, url)) continue
      fallos.push(`${rel}:${linea(c, m)}  ${clave ? `\`${clave}\`: ` : ''}URL absoluta «${url}» — el navegador saldría de su origen y se saltaría su propio BFF (RFC 0013). Si es legítima, decláralo en \`allow\` de .same-origin.json.`)
    }
  }
}

// ── (1) nuxt.config ──────────────────────────────────────────────────────────────────────
const rutaNuxt = ['nuxt.config.ts', 'nuxt.config.mts', 'nuxt.config.js', 'nuxt.config.mjs'].map(n => join(RAIZ, n)).find(existsSync)
if (!rutaNuxt) {
  console.error('✖ same-origin: no hay `nuxt.config.*` en este directorio. Corre el portón desde la carpeta que contiene `app/`.')
  process.exit(1)
}
const nombreCfg = rutaNuxt.slice(RAIZ.length + 1)
const cfgCrudo = readFileSync(rutaNuxt, 'utf8')
const { limpio: cfg, cadenas: cadCfg } = tokeniza(cfgCrudo)
const cfgMask = enmascara(cfg, cadCfg)

/** Corta `[ini, fin)` de `mask` en entradas separadas por comas de primer nivel. */
function partes(mask, ini, fin) {
  const out = []
  let prof = 0, desde = ini
  for (let i = ini; i < fin; i++) {
    const c = mask[i]
    if ('([{'.includes(c)) prof++
    else if (')]}'.includes(c)) prof--
    else if (c === ',' && prof === 0) { out.push([desde, i]); desde = i + 1 }
  }
  out.push([desde, fin])
  return out
}
function cierre(mask, abre) {
  let prof = 0
  for (let i = abre; i < mask.length; i++) {
    if (mask[i] === '{') prof++
    else if (mask[i] === '}' && --prof === 0) return i
  }
  return mask.length
}
/** Entradas (`ruta`, `clave`, `expr`) de un objeto, bajando por los objetos anidados. */
function entradas(ini, fin, prefijo, out) {
  for (const [a, b] of partes(cfgMask, ini, fin)) {
    const trozo = cfg.slice(a, b)
    const m = trozo.match(/^\s*['"]?([A-Za-z0-9_$]+)['"]?\s*(?::([\s\S]*))?$/)
    if (!m) continue
    const clave = m[1]
    const ruta = prefijo ? `${prefijo}.${clave}` : clave
    const expr = m[2] === undefined ? clave : m[2].trim()
    if (expr.startsWith('{')) {
      const abre = cfgMask.indexOf('{', a)
      entradas(abre + 1, cierre(cfgMask, abre), ruta, out)
    } else out.push({ ruta, clave, expr, pos: a })
  }
  return out
}
/** Expresión de `const X = …` (hasta `;` o fin de sentencia de primer nivel). */
function declaracion(id) {
  const m = new RegExp(`\\b(?:const|let|var)\\s+${esc(id)}\\b[^=\\n]*=\\s*`).exec(cfgMask)
  if (!m) return null
  const ini = m.index + m[0].length
  let prof = 0, i = ini
  for (; i < cfgMask.length; i++) {
    const c = cfgMask[i]
    if ('([{'.includes(c)) prof++
    else if (')]}'.includes(c)) prof--
    else if (prof === 0 && c === ';') break
    else if (prof === 0 && c === '\n') {
      const antes = cfgMask.slice(ini, i).trimEnd().slice(-1)
      const despues = cfgMask.slice(i).trimStart()[0] ?? ''
      if (!'?:|&+(,='.includes(antes) && !'?:|&+.'.includes(despues)) break
    }
  }
  return cfg.slice(ini, i)
}
/** La expresión más las constantes que usa (dos niveles), todo lo que alimenta la clave. */
function resuelve(expr, nivel = 2) {
  let todo = expr
  if (nivel === 0) return todo
  for (const m of new Set(expr.match(/(?<![.\w$])[A-Za-z_$][\w$]*/g) ?? [])) {
    const d = declaracion(m)
    if (d && d !== expr) todo += `\n${resuelve(d, nivel - 1)}`
  }
  return todo
}

const claveRe = k => new RegExp(`^${esc(k)}$`)
const publicas = []
for (const m of cfgMask.matchAll(/\bpublic\s*:\s*\{/g)) {
  const abre = m.index + m[0].length - 1
  entradas(abre + 1, cierre(cfgMask, abre), '', publicas)
}
const aEnv = ruta => `NUXT_PUBLIC_${ruta.split('.').map(p => p.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()).join('_')}`
const vigiladas = new Map() // ruta → entrada
let hayClaveBase = false

for (const e of publicas) {
  if (SSO_CLAVES.has(e.clave)) continue
  const total = resuelve(e.expr)
  const { cadenas } = tokeniza(total)
  const porNombre = /(?:Url|URL|Base)$/.test(e.clave) || CLAVES.some(k => claveRe(k).test(e.clave))
  const abs = cadenas.some(c => [...c.texto.matchAll(URL_ABS)].some(u => !esUrlSso(u[0]) && !noEsRed(u[0])))
  if (CLAVES.includes(e.clave)) hayClaveBase = true
  if (!porNombre && !abs) continue
  vigiladas.set(e.ruta, e)
  revisaUrls(nombreCfg, cadenas, (c, m) => lineaDe(cfg, e.pos) + lineaDe(total, c.ini + m.index) - 1, e.ruta)
  if (/\bprocess\.env\b|\bimport\.meta\.env\b/.test(total) && !new RegExp(`\\b(?:${COERC.map(esc).join('|')})\\s*\\(`).test(total)) {
    fallos.push(`${nombreCfg}:${lineaDe(cfg, e.pos)}  \`${e.ruta}\` sale de \`process.env\` SIN COERCIONAR. Aunque el defecto sea relativo, la variable puesta en el despliegue puede traer una URL absoluta y nadie puede verificarlo. Pásala por un coercionador (${COERC.join(', ')}) o usa un literal.`)
  }
}
if (!hayClaveBase) {
  // Sin clave de base hay DOS casos: (a) la app no tiene backend propio ⇒ nada que revisar;
  // (b) la base se DERIVA de `app.baseURL` (`ownBackend: true`) ⇒ hay que comprobar que de
  // verdad se derive, o el portón se quedaría ciego justo donde vive el arreglo.
  if (/\bownBackend\s*:\s*true\b/.test(cfg)) {
    const candidatos = []
    ;(function busca(dir) {
      if (!existsSync(dir)) return
      for (const n of readdirSync(dir)) {
        const r = join(dir, n)
        if (statSync(r).isDirectory()) busca(r)
        else if (/^useApi\.(?:ts|js|mjs)$/.test(n)) candidatos.push(r)
      }
    })(join(RAIZ, 'app'))
    const usaDerivacion = candidatos.some(r => /baseURL\s*:\s*deriveApiBase\s*\(/.test(tokeniza(readFileSync(r, 'utf8')).limpio))
    if (!usaDerivacion) {
      fallos.push(`${nombreCfg} declara \`ownBackend\` pero ningún \`useApi\` de \`app/\` alimenta su \`baseURL\` con \`deriveApiBase()\`: la base se estaría sacando de otro lado.`)
    }
    console.log('ℹ same-origin: la base se DERIVA de `app.baseURL` — no hay clave que envenenar.')
  } else {
    console.log('ℹ same-origin: esta app no declara una base (`apiBase`/`apiUrl`…) — no habla con un backend propio.')
  }
}

// ── (2) app/ ─────────────────────────────────────────────────────────────────────────────
function recorre(dir) {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre)
    const rel = relative(RAIZ, ruta).replace(/\\/g, '/')
    if (IGNORA.some(i => rel.startsWith(i) || rel.includes(`/${i}`))) continue
    if (statSync(ruta).isDirectory()) { recorre(ruta); continue }
    const ext = ruta.slice(ruta.lastIndexOf('.'))
    if (!EXT.has(ext) || /\.(?:spec|test)\.[a-z]+$/.test(nombre)) continue
    const crudo = readFileSync(ruta, 'utf8')
    const { cadenas } = tokeniza(crudo, ext === '.vue')
    revisaUrls(rel, cadenas, (c, m) => lineaDe(crudo, c.ini + m.index))
  }
}
if (existsSync(join(RAIZ, 'app'))) recorre(join(RAIZ, 'app'))
else fallos.push('no hay carpeta `app/` en este directorio — corre el portón desde la carpeta que contiene `app/`.')

// ── (3) el valor que le pone el despliegue ───────────────────────────────────────────────
function raizRepo() {
  const dado = argValor('repo-root')[0]
  if (dado) return dado
  let d = RAIZ
  for (;;) {
    if (existsSync(join(d, '.git'))) return d
    const up = dirname(d)
    if (up === d) break
    d = up
  }
  console.error('⚠ same-origin: no hay `.git` sobre este directorio ni `--repo-root`; sólo se revisa el despliegue dentro de la carpeta de la app.')
  return RAIZ
}
const REPO = raizRepo()
const PATRONES = [
  /(^|\/)(?:docker-)?compose[^/]*\.ya?ml$/,
  /^\.github\/workflows\/[^/]+\.ya?ml$/, /(^|\/)Dockerfile[^/]*$/, /(^|\/)\.env\.(?:production|example)$/,
]
function archivosDespliegue() {
  let lista = []
  if (existsSync(join(REPO, '.git'))) {
    try { lista = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean) } catch { /* cae al listado */ }
  }
  if (!lista.length) {
    for (const base of new Set([REPO, RAIZ])) {
      for (const n of readdirSync(base)) lista.push(relative(REPO, join(base, n)))
      const wf = join(base, '.github', 'workflows')
      if (existsSync(wf)) for (const n of readdirSync(wf)) lista.push(relative(REPO, join(wf, n)))
    }
  }
  let f = lista.filter(p => PATRONES.some(r => r.test(p)))
  if (Array.isArray(usuario.deployFiles) && usuario.deployFiles.length) {
    f = f.filter(p => usuario.deployFiles.some(x => p === x || p.startsWith(x)))
  }
  return [...new Set(f)]
}
function valorToken(resto) {
  resto = resto.trim()
  if (resto.startsWith('${{')) { const j = resto.indexOf('}}'); return j < 0 ? [resto, ''] : [resto.slice(0, j + 2), resto.slice(j + 2)] }
  const q = resto[0]
  if (q === '"' || q === "'") { const j = resto.indexOf(q, 1); return j < 0 ? [resto.slice(1), ''] : [resto.slice(0, j + 1), resto.slice(j + 1)] }
  const m = resto.match(/^\S*/)[0]
  return [m, resto.slice(m.length)]
}
function clasifica(token) {
  const v = token.replace(/^(['"])([\s\S]*)\1$/, '$2')
  const gh = v.match(/^\$\{\{([\s\S]*)\}\}$/)
  if (gh) { const por = gh[1].match(/\|\|\s*['"]([^'"]*)['"]\s*$/); return { tipo: 'var', defecto: por ? por[1] : null } }
  const sh = v.match(/^\$\{[A-Za-z_][A-Za-z0-9_]*:?-([^}]*)\}$/)
  if (sh) return { tipo: 'var', defecto: sh[1] }
  if (/\$\{?[A-Za-z_]/.test(v)) return { tipo: 'var', defecto: null }
  return { tipo: 'lit', valor: v }
}
const porEnv = new Map([...vigiladas.values()].map(e => [aEnv(e.ruta), e]))
for (const rel of archivosDespliegue()) {
  const abs = join(REPO, rel)
  if (!existsSync(abs) || !statSync(abs).isFile()) continue
  const soloNombres = /\.env\.example$/.test(rel)
  readFileSync(abs, 'utf8').split('\n').forEach((linea, i) => {
    if (/^\s*#/.test(linea) || soloNombres) return
    const re = /\bNUXT_PUBLIC_([A-Z0-9_]+)\s*[=:]\s*/g
    let m
    while ((m = re.exec(linea))) {
      const e = porEnv.get(`NUXT_PUBLIC_${m[1]}`)
      const [token, resto] = valorToken(linea.slice(m.index + m[0].length))
      re.lastIndex = linea.length - resto.length
      if (!e) continue
      const donde = `${rel}:${i + 1}`
      const c = clasifica(token)
      if (c.tipo === 'lit') {
        if (absoluta(c.valor) && !esUrlSso(c.valor)) {
          fallos.push(`${donde}  \`${e.ruta}\` (NUXT_PUBLIC_${m[1]}) se despliega con la URL ABSOLUTA «${c.valor}». El navegador saldría del origen (RFC 0013).`)
        }
        continue
      }
      if (c.defecto !== null && absoluta(c.defecto)) {
        fallos.push(`${donde}  \`${e.ruta}\` (NUXT_PUBLIC_${m[1]}) tiene por defecto visible la URL ABSOLUTA «${c.defecto}» (RFC 0013).`)
      } else if (c.defecto !== null && relativa(c.defecto)) {
        // Defecto relativo visible: se acepta (el valor puesto por el entorno es del despliegue).
      } else if (EXTERNAS.has(e.ruta) || EXTERNAS.has(e.clave)) {
        (EXTERNAS.get(e.ruta) ?? EXTERNAS.get(e.clave)).usada = true
      } else {
        fallos.push(`${donde}  \`${e.ruta}\` (NUXT_PUBLIC_${m[1]}) se fija desde una variable externa: el portón no puede ver su valor y, si es absoluto, el navegador cruza de origen. Si es legítimo, decláralo en \`externalKeys\` de .same-origin.json con el motivo revisado.`)
      }
    }
  })
}

for (const e of ALLOW.filter(x => !x.usada)) fallos.push(`.same-origin.json  la excepción «${e.file}» / «${e.match}» ya no coincide con nada — bórrala.`)
for (const [k, e] of EXTERNAS) if (!e.usada) fallos.push(`.same-origin.json  \`externalKeys\` «${k}» ya no se fija desde una variable en el despliegue — bórrala.`)

if (fallos.length) {
  console.error('\n✖ same-origin (RFC 0013): el navegador debe hablar SÓLO con su propio backend.\n')
  for (const f of fallos) console.error(`  ${f}`)
  console.error('\n  Contexto: RFC 0013 y la sección «Same-origin» del README del registry.\n')
  process.exit(1)
}
console.log('✔ same-origin: el navegador habla con su propio BFF')
