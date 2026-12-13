#!/usr/bin/env node
/**
 * CI gate: el navegador habla SÓLO con su propio backend, en el mismo origen.
 *
 * CANONICAL REGISTRY COPY — la fuente de verdad de este portón. Se distribuye a las apps con
 * `scripts/sync-pharos-registry.sh` (copia todo `registry/scripts/check-*.mjs`). **No editar la
 * copia de la app**: se edita aquí y se vuelve a sincronizar. Promovido desde
 * `pharos-lis/lab-qc/frontend/scripts/` (RFC 0013 §Enforcement, 2026-12-13).
 *
 * USO (desde el directorio que CONTIENE `app/` y `nuxt.config.ts`):
 *   node scripts/check-same-origin-api.mjs [--api-key=<nombre>]… [--config=<ruta>]
 *
 * CONFIGURACIÓN POR APP (opcional) — `.same-origin.json` junto a `nuxt.config.ts`; es un
 * archivo REVISADO (va en el PR de la app, con su CODEOWNERS):
 *   {
 *     "apiKeys": ["apiBase", "backendApi"],     // nombres de `runtimeConfig.public` a vigilar
 *     "allow": [
 *       { "file": "app/lib/foo.ts", "match": "https://servicio.example/x", "reason": "por qué" }
 *     ]
 *   }
 *   · `apiKeys` se SUMA a los nombres comunes (`apiBase`, `apiBaseUrl`, `apiUrl`, `apiBaseURL`).
 *     El destino del proxy del servidor (`backendBase`…) NO se vigila: ése sí es absoluto.
 *   · cada excepción de `allow` exige `file`, `match` (subcadena de la línea) y un `reason`
 *     real (≥ 15 caracteres). Una excepción que ya no coincide con nada FALLA, para que la
 *     lista no se pudra.
 *
 * LA REGLA — RFC 0013 §Proposal: «Browser code may call only: 1. Its own app
 * backend, same-origin via the proxy (`/<app>/api` standard), and 2. The SSO
 * login/session surface defined by RFC 0002.» El estándar de organización es
 * `operations#29` / `Interval-Col/.github#55`.
 *
 * POR QUÉ ESTE PORTÓN EXISTE, que es la parte que importa:
 *
 * La regla ya estaba escrita y aun así CUATRO repos tropezaron con ella:
 *   finance-lch 75a1ade  · migración a same-origin (/finance)
 *   admission-patient 61fb710b · proxy same-origin para dev
 *   admission-patient e97118d9 · «stop CORS/404 noise» en el beacon
 *   lab-qc dd65797f (2026-06-19) · same-origin… A MEDIAS
 *   lab-qc 5131113e (2026-09-19) · cerrando lo de junio
 *
 * El de junio es el que enseña la lección: su propio texto decía «la decisión
 * es same-origin, sin CORS», arregló el consumidor que se saltaba `useApi` y
 * el nombre de la variable del backend… y dejó `apiBase` apuntando a la URL
 * ABSOLUTA del backend. La decisión quedó escrita y la perilla central quedó
 * girada al otro lado, así que todo siguió cruzando origen en desarrollo.
 *
 * 🪤 Y RESURGIÓ SIN UN SOLO ERROR A LA VISTA. `CORS_ORIGINS` sólo admite
 * `http://localhost:3000` por defecto, y la README promete que el frontend
 * «falls back to :3001 if the port is taken». En cualquier otro puerto el
 * navegador bloquea la carga de capacidades, `can()` falla CERRADO y
 * DESAPARECE MEDIO MENÚ sin que salte nada: 4 grupos de 8, medido el
 * 2026-09-19. Se lee como un problema de permisos y se busca donde no es.
 *
 * ⇒ Una regla que vive sólo en un documento no gobierna. Esto la hace visible
 *   en el momento en que se incumple, que es lo único que evita la tercera vez.
 *
 * QUÉ MARCA:
 *   1. `apiBase` en `nuxt.config.ts` con un valor por defecto ABSOLUTO
 *      (`http://…` / `https://…`). El destino del proxy del servidor
 *      (`backendBase`) SÍ tiene que ser absoluto — es su salto — y no se marca.
 *   2. Llamadas del navegador a una URL absoluta desde `app/` (`$fetch`,
 *      `fetch`, `useFetch`, `useAsyncData`), que es saltarse el BFF.
 *
 * QUÉ NO MARCA (permitido a propósito):
 *   - `ssoPortalUrl` y demás: RFC 0002 permite la superficie de SSO.
 *   - `app/components/ui/`: primitivos de shadcn vendorizados.
 *   - Comentarios y documentación.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const RAIZ = process.cwd()
const ARGS = process.argv.slice(2)
const argValor = n => ARGS.filter(a => a.startsWith(`--${n}=`)).map(a => a.slice(n.length + 3))
const CLAVES_COMUNES = ['apiBase', 'apiBaseUrl', 'apiBaseURL', 'apiUrl']
const EXT = new Set(['.ts', '.mjs', '.js', '.vue'])
const IGNORA = ['app/components/ui/', 'node_modules/', '.nuxt/', '.output/']
/** La superficie de SSO es legítima (RFC 0002), y los esquemas que no son red. */
const PERMITIDAS = [/ssoPortalUrl/, /devapps\.hematologico\.com/, /apps\.hematologico\.com/]

const fallos = []

// ── Configuración por app + lista de excepciones revisada ───────────────────────────────
const rutaCfg = argValor('config')[0] ?? join(RAIZ, '.same-origin.json')
let usuario = {}
if (existsSync(rutaCfg)) {
  try { usuario = JSON.parse(readFileSync(rutaCfg, 'utf8')) } catch (e) {
    fallos.push(`${relative(RAIZ, rutaCfg)}  no es JSON válido (${e.message}).`)
  }
}
const CLAVES = [...new Set([...CLAVES_COMUNES, ...(usuario.apiKeys ?? []), ...argValor('api-key')])]
const EXCEPCIONES = []
for (const [i, e] of (usuario.allow ?? []).entries()) {
  if (!e || typeof e.file !== 'string' || typeof e.match !== 'string' || !e.file || !e.match
    || typeof e.reason !== 'string' || e.reason.trim().length < 15) {
    fallos.push(`.same-origin.json  allow[${i}] inválida: pide \`file\`, \`match\` y un \`reason\` de verdad (≥ 15 caracteres).`)
    continue
  }
  EXCEPCIONES.push({ ...e, usada: false })
}
/** ¿Esta línea es una excepción revisada? Marca la excepción como usada. */
function excepcion(rel, linea) {
  const e = EXCEPCIONES.find(x => x.file === rel && linea.includes(x.match))
  if (e) e.usada = true
  return Boolean(e)
}

/** Quita el comentario de línea SÓLO cuando el `//` no está dentro de una cadena.
 *
 *  🪤 POR QUÉ HACE FALTA (Codex, PR #514, 2026-09-25). `sinComentarios()` borra desde
 *  cualquier `//` hasta el fin de línea, así que convertía
 *      baseURL: '//api.example'
 *  en  baseURL: '
 *  y la comprobación de base absoluta corría sobre la línea ya recortada ⇒ VERDE sobre
 *  exactamente el valor que este portón dice prohibir. Una base de protocolo relativo sale
 *  del origen igual que una `https://`.
 *
 *  ⚠️ Y la ironía queda escrita: las pruebas de `useApi` ya usaban `//otro.host` como valor
 *  envenenado. Las pruebas lo atrapaban; el portón no. */
function sinComentarioDeLinea(linea) {
  let comilla = null
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]
    if (comilla) {
      if (c === '\\') { i++; continue }
      if (c === comilla) comilla = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') { comilla = c; continue }
    if (c === '/' && linea[i + 1] === '/') return linea.slice(0, i)
  }
  return linea
}

function sinComentarios(texto) {
  // Respeta las cadenas: `'//host'` es un valor, no un comentario.
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n').map(sinComentarioDeLinea).join('\n')
}

function recorre(dir) {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre)
    const rel = relative(RAIZ, ruta).replace(/\\/g, '/')
    if (IGNORA.some(i => rel.startsWith(i) || rel.includes(`/${i}`))) continue
    const st = statSync(ruta)
    if (st.isDirectory()) recorre(ruta)
    else if (EXT.has(ruta.slice(ruta.lastIndexOf('.')))) revisa(ruta, rel)
  }
}

function revisa(ruta, rel) {
  const crudo = readFileSync(ruta, 'utf8')
  // Los comentarios de BLOQUE sí se quitan del texto completo; el de línea se quita por
  // línea y respetando las cadenas (ver `sinComentarioDeLinea`).
  const texto = crudo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '')
  texto.split('\n').forEach((crudaLinea, i) => {
    const linea = sinComentarioDeLinea(crudaLinea)
    if (PERMITIDAS.some(p => p.test(linea))) return
    const n = i + 1
    const flagged = (msg) => { if (!excepcion(rel, linea)) fallos.push(`${rel}:${n}  ${msg}`) }
    // (2) el navegador saltándose el BFF
    if (/\b(?:\$fetch|fetch|useFetch|useAsyncData)\s*(?:<[^>]*>)?\s*\(\s*['"`]https?:\/\//.test(linea)) {
      flagged('llamada del navegador a una URL absoluta — tiene que ir por su propio BFF (RFC 0013)')
    }
    // (2b) una base absoluta puesta en un cliente, que es como se cuela sin llamar a `fetch`.
    if (/baseURL\s*:\s*['"`](?:[a-z][a-z0-9+.-]*:)?\/\//i.test(linea)) {
      flagged('`baseURL` absoluta — el navegador saldría del origen (RFC 0013)')
    }
  })
}

// (1) el valor por defecto de `apiBase`
const rutaNuxt = ['nuxt.config.ts', 'nuxt.config.mts', 'nuxt.config.js', 'nuxt.config.mjs']
  .map(n => join(RAIZ, n)).find(existsSync)
if (!rutaNuxt) {
  console.error('✖ same-origin: no hay `nuxt.config.*` en este directorio. Corre el portón desde la carpeta que contiene `app/`.')
  process.exit(1)
}
const sinCom = sinComentarios(readFileSync(rutaNuxt, 'utf8'))
const nombreCfg = rutaNuxt.slice(RAIZ.length + 1)
const claveRe = new RegExp(`(${CLAVES.join('|')})\\s*:\\s*([A-Za-z0-9_$]+|['"\`][^'"\`]*['"\`])`)
// Forma abreviada `{ apiBase }`: la clave y la constante se llaman igual.
const abreviada = new RegExp(`[{,]\\s*(${CLAVES.join('|')})\\s*(?=[,}])`)
const mClave = sinCom.match(claveRe) ?? (sinCom.match(abreviada) && [null, sinCom.match(abreviada)[1], sinCom.match(abreviada)[1]])
const mApi = mClave && [mClave[0], mClave[2]]
const claveUsada = mClave?.[1] ?? 'apiBase'
if (!mApi) {
  // 🪤 NO es un fallo, y la primera versión lo trataba como tal. Una app puede no tener
  // backend propio —`design-studio` es un banco de diseño y no declara `apiBase`— y ahí
  // exigirlo es un falso positivo que enseña al equipo a ignorar el portón. Se descubrió al
  // promover este script al registry y correrlo en la segunda app (2026-09-19).
  // La comprobación 2 (llamadas absolutas desde `app/`) SÍ sigue corriendo, que es la que
  // importa cuando no hay base declarada.
  // 🔴 2026-09-25 — sin clave de base hay DOS casos y este portón los confundía en uno.
  //   (a) la app no tiene backend propio (design-studio) ⇒ correcto, nada que revisar.
  //   (b) la app DERIVA su base de `app.baseURL` ⇒ es el arreglo de fondo del defecto que
  //       este portón existe para atrapar, y salir en verde «porque no declara la clave»
  //       sería quedarse ciego justo donde el arreglo vive.
  // Se distinguen por si el `nuxt.config` declara `ownBackend`.
  const derivada = /ownBackend\s*:\s*true/.test(sinCom)
  if (derivada) {
    // La app dice que tiene backend: entonces alguien tiene que derivar la base, y NINGUNA
    // clave pública puede volver a alimentarla. Las dos cosas se comprueban.
    // 🪤 Cuatro burlas medidas el 2026-09-25 sobre la primera versión de esta comprobación,
    // y las cuatro salían VERDE:
    //   · `deriveApiBase(` sólo en un COMENTARIO, con la clave leída de vuelta abajo.
    //   · `useApi.ts` movido a un subdirectorio ⇒ rojo falso, que enseña a ignorar el portón.
    //   · otro composable con `$fetch.create({ baseURL: 'http://…' })`.
    //   · la clave de vuelta con otro nombre.
    // Se cierran mirando el archivo CONCRETO que entrega la base, sin comentarios, y
    // buscando cualquier base absoluta en todo `app/`.
    const rutaUseApi = join(RAIZ, 'app', 'composables', 'useApi.ts')
    const fuenteUseApi = existsSync(rutaUseApi)
      ? sinComentarios(readFileSync(rutaUseApi, 'utf8'))
      : ''
    if (!fuenteUseApi) {
      fallos.push(`${nombreCfg} declara \`ownBackend\` pero no existe \`app/composables/useApi.ts\`.`)
    }
    // La derivación tiene que alimentar el `baseURL`, no sólo aparecer en el archivo.
    const usaDerivacion = /baseURL\s*:\s*deriveApiBase\s*\(/.test(fuenteUseApi)
    if (!usaDerivacion) {
      fallos.push(
        '`useApi.ts` no alimenta su `baseURL` con `deriveApiBase()`. O la app no tiene '
        + 'backend propio, o la base se está sacando de otro lado — y ese otro lado es por '
        + 'donde volvió el defecto las tres veces anteriores.',
      )
    }
    console.log('ℹ same-origin: la base se DERIVA de `app.baseURL` — no hay clave que envenenar.')
  } else {
    console.log('ℹ same-origin: esta app no declara una base (`apiBase`/`apiUrl`…) — no habla con un backend propio.')
  }
} else {
  const valor = mApi[1]
  const literal = /^['"`]/.test(valor)
  const resuelto = literal
    ? valor.slice(1, -1)
    : (sinCom.match(new RegExp(`const\\s+${valor}\\s*=\\s*[^\\n]*\\?\\?\\s*['"\`]([^'"\`]*)['"\`]`)) ?? [])[1]
  if (resuelto && /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(resuelto)) {
    fallos.push(
      `${nombreCfg}  \`${claveUsada}\` cae por defecto en la URL ABSOLUTA «${resuelto}». `
      + 'El navegador saldría cruzando origen y volvería a depender de CORS_ORIGINS. '
      + 'Tiene que ser relativa (p. ej. \'/api\'); el destino ABSOLUTO es el del proxy del servidor.',
    )
  }

  // (1b) 🔴 EL HUECO QUE ESTE PORTÓN TENÍA, y por el que la regla se incumplió por TERCERA vez.
  //
  // La comprobación de arriba mira sólo el valor POR DEFECTO — el lado derecho del `??`. Pero
  // el defecto real del 2026-09-19 no estaba ahí: estaba en que la constante del navegador y
  // la del proxy leían **la misma variable de entorno**.
  //
  //     const backendBase   = process.env.NUXT_PUBLIC_API_BASE ?? 'http://localhost:8000'
  //     const clientApiBase = process.env.NUXT_PUBLIC_API_BASE ?? '/api'   // ⚠️ la misma
  //
  // El portón salía VERDE —el defecto es '/api', relativo— y aun así, con la variable puesta,
  // el navegador salía cruzando origen. Medido en vivo el 2026-09-20: la carga de capacidades
  // la bloquea el navegador, `can()` falla CERRADO y la página **renderiza vacía sin un solo
  // error a la vista**.
  //
  // ⇒ Un valor de entorno crudo NO puede alimentar la base del navegador, porque nadie sabe
  //   —ni puede verificar, si es un secreto de despliegue— si trae una URL absoluta. Tiene que
  //   pasar por una función que COERCIONE a relativa.
  if (!literal) {
    const mConst = sinCom.match(new RegExp(`const\\s+${valor}\\s*=\\s*([^\\n]*)`))
    const asignacion = mConst?.[1] ?? ''
    // Cruda = menciona `process.env` sin pasar por una llamada de función.
    const usaEnvCrudo = /process\.env\./.test(asignacion)
    const pasaPorFuncion = /[A-Za-z0-9_$]+\s*\(/.test(asignacion)
    if (usaEnvCrudo && !pasaPorFuncion) {
      const compartida = (asignacion.match(/process\.env\.([A-Z0-9_]+)/) ?? [])[1] ?? '?'
      fallos.push(
        `${nombreCfg}  \`${claveUsada}\` sale de \`process.env.${compartida}\` SIN COERCIONAR. `
        + 'El valor por defecto puede ser relativo y aun así, con la variable puesta —todo '
        + 'despliegue—, el navegador saldría cruzando origen. Y si es un secreto, nadie puede '
        + 'verificar que no lo haga. Pásalo por una función que fuerce una ruta relativa '
        + '(p. ej. `resolveClientApiBase()`), o usa un literal.',
      )
    }
  }
}

// ── (3) Claves públicas de URL y lo que valen EN EL DESPLIEGUE ─────────────────────────────
// 🔴 El defecto de `nuxt.config` no es el valor que corre. `schedulingApiUrl: ''` pasa cualquier
// revisión del config y, aun así, el despliegue la pone en `https://…/queue/api`: el navegador
// cruza de origen y el portón de arriba no se entera. Por eso se vigila TODA clave pública que
// parezca una URL o una base, y se mira dónde el despliegue la fija.
//
// Cierra por el lado seguro: si el valor viene de una variable (`${{ vars.X }}`, `secrets.X`,
// `${X}`), el portón no puede verlo ⇒ falla a menos que la clave esté en `externalKeys` de
// `.same-origin.json` con un motivo revisado. La superficie de SSO (`sso*`) queda exceptuada.
const esSso = k => /^sso/i.test(k)
const NOMBRE_URL = /^[A-Za-z0-9_$]+(?:Url|URL|Base|BaseUrl)$/

/** Cuerpo del bloque `public: { … }` con llaves balanceadas (respeta cadenas). */
function bloquePublico(texto) {
  const m = texto.match(/\bpublic\s*:\s*\{/)
  if (!m) return ''
  let prof = 0, comilla = null
  for (let i = m.index + m[0].length - 1; i < texto.length; i++) {
    const c = texto[i]
    if (comilla) { if (c === '\\') i++; else if (c === comilla) comilla = null; continue }
    if (c === "'" || c === '"' || c === '`') { comilla = c; continue }
    if (c === '{') prof++
    else if (c === '}' && --prof === 0) return texto.slice(m.index + m[0].length, i)
  }
  return ''
}
/** Sólo el primer nivel del bloque: quita los `{…}` anidados. */
const primerNivel = b => { let o = '', p = 0; for (const c of b) { if (c === '{') p++; else if (c === '}') p--; else if (p === 0) o += c } return o }

const clavesPublicas = new Map() // nombre → valor por defecto (texto crudo) o null
for (const m of primerNivel(bloquePublico(sinCom)).matchAll(/(?:^|[,\s])([A-Za-z0-9_$]+)\s*(?::\s*([^,\n]*))?(?=,|\n|$)/g)) {
  const k = m[1]
  if (NOMBRE_URL.test(k) || CLAVES.includes(k)) clavesPublicas.set(k, (m[2] ?? '').trim())
}
for (const k of usuario.apiKeys ?? []) if (!clavesPublicas.has(k)) clavesPublicas.set(k, '')

const EXTERNAS = new Map()
for (const [i, e] of (usuario.externalKeys ?? []).entries()) {
  if (!e || typeof e.key !== 'string' || typeof e.reason !== 'string' || e.reason.trim().length < 15) {
    fallos.push(`.same-origin.json  externalKeys[${i}] inválida: pide \`key\` y un \`reason\` de verdad (≥ 15 caracteres).`)
    continue
  }
  EXTERNAS.set(e.key, { ...e, usada: false })
}
const aEnv = k => 'NUXT_PUBLIC_' + k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()
const absoluta = v => /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(v)

// (3a) defecto absoluto en cualquier clave pública de URL (no sólo `apiBase`)
for (const [k, crudo] of clavesPublicas) {
  const lit = (crudo.match(/^['"`]([^'"`]*)['"`]/) ?? [])[1]
  if (lit && absoluta(lit) && !esSso(k) && !EXTERNAS.has(k)) {
    if (!CLAVES.includes(k)) {   // las de CLAVES ya se avisaron arriba
      fallos.push(`${nombreCfg}  \`${k}\` cae por defecto en una URL absoluta «${lit}». Si el navegador la llama, sale de su origen (RFC 0013).`)
    }
  }
  if (EXTERNAS.has(k)) EXTERNAS.get(k).usada = true
}

// (3b) el valor que le pone el despliegue
function raizRepo() {
  let d = RAIZ
  for (;;) {
    if (existsSync(join(d, '.git'))) return d
    const up = dirname(d)
    if (up === d) return RAIZ
    d = up
  }
}
const DESPLIEGUE = new Set()
for (const base of new Set([RAIZ, raizRepo()])) {
  if (!existsSync(base)) continue
  for (const n of readdirSync(base)) if (/^docker-compose.*\.ya?ml$/.test(n) || /^compose.*\.ya?ml$/.test(n)) DESPLIEGUE.add(join(base, n))
  const wf = join(base, '.github', 'workflows')
  if (existsSync(wf)) for (const n of readdirSync(wf)) if (/\.ya?ml$/.test(n)) DESPLIEGUE.add(join(wf, n))
}
const porEnv = new Map([...clavesPublicas.keys()].filter(k => !esSso(k)).map(k => [aEnv(k), k]))
const vistas = new Set()
for (const ruta of DESPLIEGUE) {
  const rel = relative(RAIZ, ruta).replace(/\\/g, '/')
  readFileSync(ruta, 'utf8').split('\n').forEach((linea, i) => {
    const m = linea.match(/^\s*(?:-\s*)?(NUXT_PUBLIC_[A-Z0-9_]+)\s*(?::|=)\s*(.*?)\s*$/)
    if (!m || !porEnv.has(m[1])) return
    const clave = porEnv.get(m[1])
    const valor = m[2].replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '')
    if (EXTERNAS.has(clave)) { EXTERNAS.get(clave).usada = true; return }
    if (/\$\{\{|\$\{?[A-Za-z_]/.test(valor)) {
      fallos.push(`${rel}:${i + 1}  \`${clave}\` (${m[1]}) se fija desde una variable externa: el portón no puede ver su valor y, si es absoluto, el navegador cruza de origen. Si es legítimo, decláralo en \`externalKeys\` de .same-origin.json con el motivo revisado.`)
    } else if (absoluta(valor)) {
      fallos.push(`${rel}:${i + 1}  \`${clave}\` (${m[1]}) se despliega con la URL ABSOLUTA «${valor}». El navegador saldría del origen (RFC 0013).`)
    }
    vistas.add(clave)
  })
}
for (const [k, e] of EXTERNAS) {
  if (!e.usada) fallos.push(`.same-origin.json  \`externalKeys\` «${k}» ya no coincide con ninguna clave pública ni con el despliegue — bórrala.`)
}

if (existsSync(join(RAIZ, 'app'))) recorre(join(RAIZ, 'app'))
else fallos.push('no hay carpeta `app/` en este directorio — corre el portón desde la carpeta que contiene `app/`.')

for (const e of EXCEPCIONES.filter(x => !x.usada)) {
  fallos.push(`.same-origin.json  la excepción «${e.file}» / «${e.match}» ya no coincide con nada — bórrala.`)
}

if (fallos.length) {
  console.error('\n✖ same-origin (RFC 0013): el navegador debe hablar SÓLO con su propio backend.\n')
  for (const f of fallos) console.error(`  ${f}`)
  console.error('\n  Contexto: operations/guides/same-origin-y-el-bff.md\n')
  process.exit(1)
}
console.log('✔ same-origin: el navegador habla con su propio BFF')
