// Pruebas de los componentes de Organización en el registry: eventos (plan 2.4), «Registrar una PQR»
// y el bloque de acciones globales del sidebar (plan PQR, 4.1):
//   1. el registro NO usa «usted» ni «vos» (todo el español de la org es «tú»);
//   2. el componente y su README no filtran nada interno (el repo es PÚBLICO);
//   3. la mitad pura del cliente: la base solo puede ser una ruta relativa, y los errores
//      del BFF se traducen sin devolver nunca el texto escrito.
// Datos sintéticos únicamente. Node ≥ 23.6 (TypeScript sin transpilar):
//   node --test scripts/test_eventos_registry.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { register } from 'node:module'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), '..', 'brands', 'pharos_brand', 'registry')
const CARPETA = join(REGISTRY, 'app', 'components', 'ui', 'eventos')
const CARPETA_PQR = join(REGISTRY, 'app', 'components', 'ui', 'pqr')
const CARPETA_ACCIONES = join(REGISTRY, 'app', 'components', 'ui', 'acciones-globales')
const ARCHIVOS = [
  ...[CARPETA, CARPETA_PQR, CARPETA_ACCIONES].flatMap(c => readdirSync(c).map(n => join(c, n))),
  join(REGISTRY, 'app', 'lib', 'eventosApi.ts'),
  join(REGISTRY, 'app', 'lib', 'pqrApi.ts'),
]
const texto = Object.fromEntries(ARCHIVOS.map(p => [p, readFileSync(p, 'utf8')]))

// Formas de «usted» y de «vos» que no pueden aparecer. Lista corta y deliberada: palabras que no
// existen en «tú» (nada ambiguo como «su» o «más»).
// \b de JS es ASCII: con tildes no corta bien, así que se usan límites Unicode.
const palabra = lista => new RegExp(`(?<![\\p{L}])(?:${lista})(?![\\p{L}])`, 'iu')
// Formas que solo existen en «usted» (o con enclítico/tilde que el «tú» no usa)…
const USTED_SEGURO = palabra('usted(?:es)?|uds?\\.|ingrese|seleccione|asegúrese|déjelo|comuníquese|póngase')
// …y los imperativos que coinciden con el subjuntivo de tercera persona («para que lo revise» es «tú»
// correcto): solo se marcan al ARRANCAR una frase o una cadena, que es donde son una orden a «usted».
const USTED_AL_INICIO = new RegExp("(?:^|[.:;¿¡'\"`>])\\s*(?:escriba|revise|elija|indique|describa|confirme|quite|envíe|verifique|intente|espere|consulte|complete)(?![\\p{L}])", 'iu')
export const USTED = { test: t => USTED_SEGURO.test(t) || USTED_AL_INICIO.test(t) }
// Voseo: solo las formas CON tilde (sin ella son palabras del español de «tú»: «confirma», «revisa»).
export const VOS = palabra('vos|sos|tenés|podés|querés|escribí|poné|mirá|hacé|decime|intentá|revisá|elegí|confirmá|dejá|avisá')

test('el detector marca lo que debe (control positivo)', () => {
  for (const mala of ['Escriba su nombre', 'Usted debe revisar', 'Seleccione una sede', 'Podés enviarlo', 'Vos tenés que elegir', 'Escribí aquí']) {
    assert.ok(USTED.test(mala) || VOS.test(mala), `debía marcar: ${mala}`)
  }
  for (const buena of ['Escribe tu nombre', 'Elige un proceso', 'Revisa los campos marcados', 'Fecha en que te enteraste', 'Tu sesión terminó']) {
    assert.ok(!USTED.test(buena) && !VOS.test(buena), `no debía marcar: ${buena}`)
  }
})

test('ningún archivo del componente trata de «usted» ni de «vos»', () => {
  for (const [ruta, t] of Object.entries(texto)) {
    for (const [n, linea] of t.split('\n').entries()) {
      assert.ok(!USTED.test(linea), `${ruta}:${n + 1} usa «usted»: ${linea.trim()}`)
      assert.ok(!VOS.test(linea), `${ruta}:${n + 1} usa «vos»: ${linea.trim()}`)
    }
  }
})

test('superficie pública (S5): nada interno en el componente ni en su README', () => {
  const prohibido = [
    [/hematologico/i, 'dominio interno'],
    [/SECRET/, 'nombre de secreto'],
    [/_KEY/, 'nombre de llave'],
    [/X-Pharos-/i, 'encabezado de servicio'],
    // Sin formato de identificadores: ni cuantificadores sobre dígitos ni cadenas hechas solo de dígitos.
    [/\[0-9\]\{|\\d\{/, 'patrón de dígitos con longitud'],
    [/(?<![=\w-])(['"`])\d+\1/, 'cadena de solo dígitos', true],
    [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, 'dirección IP'],
    [/https?:\/\//i, 'URL absoluta'],
  ]
  for (const [ruta, t] of Object.entries(texto)) {
    for (const [re, que, soloCodigo] of prohibido) {
      if (soloCodigo && ruta.endsWith('.md')) continue // en el README los códigos HTTP van entre comillas invertidas
      assert.ok(!re.test(t), `${ruta}: ${que} (${re})`)
    }
  }
})

test('el componente no manda la orden sin confirmar (el cuerpo solo la lleva tras la casilla)', () => {
  const f = texto[join(CARPETA, 'EventoFormulario.vue')]
  assert.match(f, /hayOrden\.value && f\.confirmaOrden/)
  assert.equal((f.match(/cuerpo\.orden_servicio/g) ?? []).length, 1) // una sola vía de entrada
  assert.match(f, /watch\(\(\) => props\.ordenSugerida, \(\) => \{ f\.confirmaOrden = false \}\)/) // otra orden, otra confirmación
  assert.match(f, /refrescarMaximo\(\)\n  intentado/) // el tope de fechas se recalcula al enviar
})

// ── Mitad pura del cliente ───────────────────────────────────────────────────────────────────
register('data:text/javascript,' + encodeURIComponent(
  'export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==="ERR_MODULE_NOT_FOUND"&&s.startsWith("."))return n(s+".ts",c);throw e}}',
))
const { normalizarBase, interpretarError, crearEventosApi, ErrorEventosApi } = await import(join(REGISTRY, 'app', 'lib', 'eventosApi.ts'))

test('normalizarBase: solo rutas relativas de la propia app', () => {
  assert.equal(normalizarBase('/mi-app/api'), '/mi-app/api')
  assert.equal(normalizarBase('/mi-app/api/'), '/mi-app/api')
  for (const mala of ['https://otro.example/api', '//otro.example/api', 'mi-app/api', '/a/../b', '', '/a b']) {
    assert.throws(() => normalizarBase(mala), /ruta relativa/, mala)
  }
})

test('interpretarError: el portón de datos devuelve reglas, nunca texto', () => {
  const e = interpretarError(422, { detail: { mensaje: 'x', reglas: ['regla_a', 'regla_b'] } })
  assert.equal(e.causa, 'phi')
  assert.deepEqual(e.reglas, ['regla_a', 'regla_b'])
  assert.ok(!('texto' in e))
})

test('interpretarError: el 422 de FastAPI (loc) marca el campo y nunca pinta msg ni lo escrito', () => {
  const e = interpretarError(422, { detail: [{ loc: ['body', 'orden_servicio'], msg: 'texto escrito por la persona', type: 'x', input: 'dato' }] })
  assert.equal(e.causa, 'validacion')
  assert.deepEqual(e.campos, ['orden_servicio'])
  assert.ok(!JSON.stringify(e).includes('texto escrito'))
  assert.ok(!JSON.stringify(e).includes('dato'))
})

test('interpretarError: validación, 503, sesión, permiso y apagado', () => {
  const v = interpretarError(422, { detail: { errores: [{ codigo: 'X', campo: 'proceso_codigo', mensaje: 'Ese proceso no está en el mapa.' }] } })
  assert.equal(v.causa, 'validacion')
  assert.deepEqual(v.campos, ['proceso_codigo'])
  assert.equal(v.mensaje, 'Ese proceso no está en el mapa.')
  assert.equal(interpretarError(503, { detail: 'texto del servidor' }).causa, 'reglas')
  assert.notEqual(interpretarError(503, { detail: 'texto del servidor' }).mensaje, 'texto del servidor') // un 5xx no se pinta
  assert.equal(interpretarError(401, null).causa, 'sesion')
  assert.equal(interpretarError(403, { detail: 'No tienes la capacidad.' }).mensaje, 'No tienes la capacidad.') // 4xx: gana el servidor
  assert.equal(interpretarError(404, null).causa, 'apagado')
  assert.notEqual(interpretarError(403, { detail: '<html>' }).mensaje, '<html>')
})

test('crearEventosApi: solo llama a ${apiBase}/eventos…, con la sesión y sin PUT de contacto', async () => {
  const llamadas = []
  const fetch = async (url, init) => {
    llamadas.push({ url, init })
    if (init.method === 'POST') return new Response(JSON.stringify({ id: 'a', consecutivo: 'EV-0', pendiente_de_revision: false }), { status: 201 })
    return new Response('[]', { status: 200 })
  }
  const api = crearEventosApi({ apiBase: '/mi-app/api', fetch, headers: () => ({ 'X-Csrf': 't' }) })
  await api.listar()
  await api.reportar({ tipo: 'queja', contacto: { nombre: 'n', medio: 'correo', contacto: 'c@ejemplo.invalid', aviso_aceptado: true } })
  assert.deepEqual(llamadas.map(l => `${l.init.method} ${l.url}`), [
    'GET /mi-app/api/eventos?vista=mis_procesos',
    'POST /mi-app/api/eventos',
  ])
  assert.equal(api.guardarContacto, undefined)
  assert.ok(llamadas.every(l => l.init.credentials === 'same-origin' && l.init.headers['X-Csrf'] === 't'))
})

test('crearEventosApi: un fallo de red es un error en «tú», no una excepción cruda', async () => {
  const api = crearEventosApi({ apiBase: '/mi-app/api', fetch: async () => { throw new TypeError('x') } })
  await assert.rejects(api.listar(), (e) => e instanceof ErrorEventosApi && e.detalle.causa === 'red')
})

// ── Vocabulario de eventos (plan PQR, 1.2) ───────────────────────────────────────────────────
const { tiposOfrecidos } = await import(join(CARPETA, 'types.ts'))
const ids = l => l.map(t => t.id)

test('tiposOfrecidos: sin lista del servidor, exactamente los de la v1 (falla cerrado)', () => {
  assert.deepEqual(ids(tiposOfrecidos(null)), ['no_conformidad', 'queja', 'oportunidad_mejora'])
  assert.deepEqual(ids(tiposOfrecidos([])), ['no_conformidad', 'queja', 'oportunidad_mejora'])
})

test('tiposOfrecidos: con el vocabulario nuevo o con PQR en la app, la queja no se ofrece', () => {
  const nuevo = ['no_conformidad', 'queja', 'oportunidad_mejora', 'evento_seguridad_paciente']
  assert.deepEqual(ids(tiposOfrecidos(nuevo)), ['no_conformidad', 'oportunidad_mejora', 'evento_seguridad_paciente'])
  assert.deepEqual(ids(tiposOfrecidos(null, true)), ['no_conformidad', 'oportunidad_mejora'])
  // un tipo que el ambiente no acepta nunca se ofrece
  assert.deepEqual(ids(tiposOfrecidos(['no_conformidad', 'queja', 'oportunidad_mejora'])), ['no_conformidad', 'queja', 'oportunidad_mejora'])
})

// ── «Registrar una PQR» (plan PQR, 4.1) ──────────────────────────────────────────────────────
const formPqr = texto[join(CARPETA_PQR, 'PqrFormulario.vue')]
const plantillaPqr = formPqr.slice(formPqr.indexOf('<template>'))
const tiposPqr = texto[join(CARPETA_PQR, 'types.ts')]

test('PQR: el aviso de «repórtalo como evento» va antes del primer campo', () => {
  assert.match(tiposPqr, /Si eres del laboratorio y quieres reportar algo de otro proceso, repórtalo como evento\./)
  const aviso = plantillaPqr.indexOf('data-pg-pqr-aviso-evento')
  assert.ok(aviso > 0 && aviso < plantillaPqr.indexOf('data-pg-campo='), 'el aviso va antes del primer campo')
})

test('PQR: la regla de datos, el aviso antes del contacto y la casilla sin marcar', () => {
  assert.match(tiposPqr, /No escribas números de documento ni resultados aquí\./)
  assert.match(tiposPqr, /\[Aviso de datos de LCH — pendiente: lo escribe Cumplimiento\]/)
  assert.match(tiposPqr, /lch: 'lch-pendiente-v0'/)
  assert.match(tiposPqr, /PROVISIONAL/) // la versión del aviso está marcada como provisional
  assert.match(tiposPqr, /autoriza: 'Le leí el aviso y autorizó'/)
  assert.match(formPqr, /autoriza: false,/) // la casilla empieza sin marcar
  const aviso = plantillaPqr.indexOf('data-pg-pqr-aviso>')
  const contacto = plantillaPqr.indexOf('data-pg-pqr-contacto')
  assert.ok(aviso > 0 && contacto > aviso, 'el aviso va antes del contacto')
  assert.match(plantillaPqr, /<fieldset v-if="f\.autoriza"[^>]*data-pg-pqr-contacto/) // el contacto solo si autorizó
})

test('PQR: los campos de contacto no se autocompletan', () => {
  const bloque = plantillaPqr.slice(plantillaPqr.indexOf('data-pg-pqr-contacto'), plantillaPqr.indexOf('</fieldset>'))
  const entradas = bloque.match(/<input[^>]*>/g) ?? []
  assert.ok(entradas.length >= 5)
  for (const e of entradas) assert.match(e, /autocomplete="off"/, e)
})

test('PQR: sin autorización no viaja contacto, y la marca nunca viaja en el cuerpo', () => {
  assert.equal((formPqr.match(/cuerpo\.contacto = /g) ?? []).length, 1) // una sola vía de entrada…
  const rama = formPqr.slice(formPqr.indexOf('if (f.autoriza) {\n    cuerpo.autoriza_como'))
  assert.ok(rama.indexOf('cuerpo.contacto = ') > 0 && rama.indexOf('cuerpo.contacto = ') < rama.indexOf('return cuerpo')) // …dentro de la rama autorizada
  assert.doesNotMatch(formPqr, /cuerpo\.marca|marca: props\.marca/)
  assert.doesNotMatch(tiposPqr, /^\s+marca\??:/m) // el cuerpo no tiene llave de marca
})

test('PQR: tras registrar se muestran solo el consecutivo y el recibo, y el formulario se vacía', () => {
  assert.match(formPqr, /resultado\.value = \{ consecutivo: r\.consecutivo, recibo: r\.recibo \}\n\s+\/\/[^\n]*\n\s+Object\.assign\(f, vacio\(\)\)/)
})

const { crearPqrApi, interpretarErrorPqr, sondearAcciones, ErrorPqrApi } = await import(join(REGISTRY, 'app', 'lib', 'pqrApi.ts'))

test('crearPqrApi: una sola llamada, POST ${apiBase}/pqr, con la sesión', async () => {
  const llamadas = []
  const fetch = async (url, init) => {
    llamadas.push({ url, init })
    return new Response(JSON.stringify({ consecutivo: 'PQR-X', recibo: 'R-X' }), { status: 201 })
  }
  const api = crearPqrApi({ apiBase: '/mi-app/api/', fetch, headers: () => ({ 'X-Csrf': 't' }) })
  const r = await api.registrar({ tipo: 'sugerencia', via: 'presencial', descripcion: 'texto sintético', autorizacion: 'no_autorizo', aviso_version: 'lch-pendiente-v0' })
  assert.equal(r.consecutivo, 'PQR-X')
  assert.deepEqual(llamadas.map(l => `${l.init.method} ${l.url}`), ['POST /mi-app/api/pqr'])
  assert.deepEqual(Object.keys(api), ['registrar']) // quien registra no lee PQR
  assert.ok(llamadas.every(l => l.init.credentials === 'same-origin' && l.init.headers['X-Csrf'] === 't'))
  assert.throws(() => crearPqrApi({ apiBase: '//otro.example/api' }), /ruta relativa/)
})

test('interpretarErrorPqr: reglas sin texto, mensajes de la PQR y el del servidor cuando lo hay', async () => {
  const phi = interpretarErrorPqr(422, { detail: { mensaje: 'x', reglas: ['regla_a'] } })
  assert.equal(phi.causa, 'phi')
  assert.deepEqual(phi.reglas, ['regla_a'])
  assert.match(phi.mensaje, /No escribas números de documento ni resultados aquí/)
  assert.match(interpretarErrorPqr(403, null).mensaje, /registrar una PQR/)
  assert.equal(interpretarErrorPqr(403, { detail: 'Texto corto del servidor.' }).mensaje, 'Texto corto del servidor.')
  assert.equal(interpretarErrorPqr(422, { detail: { errores: [{ codigo: 'X', campo: 'aviso_version', mensaje: 'Esa versión no es de esta marca.' }] } }).mensaje, 'Esa versión no es de esta marca.')
  const v = interpretarErrorPqr(422, { detail: [{ loc: ['body', 'contacto', 'orden_servicio'], msg: 'dato escrito', input: 'dato' }] })
  assert.deepEqual(v.campos, ['contacto'])
  assert.ok(!JSON.stringify(v).includes('dato'))
  const api = crearPqrApi({ apiBase: '/mi-app/api', fetch: async () => { throw new TypeError('x') } })
  await assert.rejects(api.registrar({}), (e) => e instanceof ErrorPqrApi && e.detalle.causa === 'red')
})

test('sondearAcciones: falla cerrado y solo pregunta al BFF de la app', async () => {
  const rutas = []
  const responde = mapa => async (url) => {
    rutas.push(url)
    const r = mapa[url]
    if (r === 'red') throw new TypeError('x')
    return r ? new Response(JSON.stringify(r.cuerpo ?? {}), { status: r.status }) : new Response('', { status: 404 })
  }
  const todo = await sondearAcciones({ apiBase: '/mi-app/api', fetch: responde({
    '/mi-app/api/eventos/disponible': { status: 200 },
    '/mi-app/api/pqr/disponible': { status: 200 },
    '/mi-app/api/eventos/procesos': { status: 200, cuerpo: [{ codigo: 'P1', nombre: 'Proceso Ejemplo', extra: 'x' }] },
  }) })
  assert.deepEqual(todo, { eventos: true, pqr: true, procesos: [{ codigo: 'P1', nombre: 'Proceso Ejemplo' }] })
  assert.ok(rutas.every(r => r.startsWith('/mi-app/api/')))
  const nada = await sondearAcciones({ apiBase: '/mi-app/api', fetch: responde({ '/mi-app/api/pqr/disponible': 'red' }) })
  assert.deepEqual(nada, { eventos: false, pqr: false, procesos: [] })
  // eventos encendido pero sin mapa de procesos: la acción no se ofrece
  const sinMapa = await sondearAcciones({ apiBase: '/mi-app/api', fetch: responde({ '/mi-app/api/eventos/disponible': { status: 200 } }) })
  assert.equal(sinMapa.eventos, false)
})

// ── Acciones globales del sidebar ────────────────────────────────────────────────────────────
test('AccionesGlobales: monta las dos acciones, cada una con su bandera, y la PQR saca la queja', () => {
  const a = texto[join(CARPETA_ACCIONES, 'AccionesGlobales.vue')]
  assert.match(a, /<ReportarEvento\s+v-if="verEventos"/)
  assert.match(a, /<RegistrarPqr\s+v-if="verPqr"/)
  assert.ok(a.indexOf('<ReportarEvento') < a.indexOf('<RegistrarPqr'), 'primero el evento, después la PQR')
  assert.match(a, /const verEventos = computed\(\(\) => props\.eventos && props\.procesos\.length > 0\)/)
  assert.match(a, /eventos: false,\n\s+pqr: false,/) // las dos banderas empiezan apagadas
  assert.match(a, /:hay-pqr="verPqr"/)
  assert.match(a, /:marca="marca"/)
})

test('el sync trae el árbol completo de AccionesGlobales y de RegistrarPqr', () => {
  const sync = readFileSync(join(REGISTRY, '..', '..', '..', 'scripts', 'sync-pharos-registry.sh'), 'utf8')
  const necesita = (importador, archivos) => {
    for (const f of archivos) assert.ok(sync.includes(`"${importador}:${f}"`), `${importador} → ${f}`)
  }
  necesita('components/ui/acciones-globales/AccionesGlobales.vue', [
    'components/ui/acciones-globales/index.ts', 'components/ui/sidebar/utils.ts',
    'components/ui/eventos/ReportarEvento.vue', 'components/ui/eventos/EventoFormulario.vue', 'components/ui/eventos/types.ts',
    'components/ui/pqr/RegistrarPqr.vue', 'components/ui/pqr/PqrFormulario.vue', 'components/ui/pqr/types.ts',
    'lib/pqrApi.ts', 'lib/eventosApi.ts', 'lib/utils.ts', 'components/ui/sheet/SheetContent.vue',
  ])
  necesita('components/ui/pqr/RegistrarPqr.vue', ['components/ui/pqr/PqrFormulario.vue', 'lib/pqrApi.ts', 'lib/eventosApi.ts', 'components/ui/eventos/types.ts'])
})
