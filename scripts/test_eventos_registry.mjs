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

test('tiposOfrecidos: sin lista (null) o con lista vacía, exactamente los de la v1 (falla cerrado)', () => {
  assert.deepEqual(ids(tiposOfrecidos(null)), ['no_conformidad', 'queja', 'oportunidad_mejora'])
  assert.deepEqual(ids(tiposOfrecidos(undefined)), ['no_conformidad', 'queja', 'oportunidad_mejora'])
  // una lista vacía se lee como «el servidor no contestó», no como «no hay tipos»
  assert.deepEqual(ids(tiposOfrecidos([])), ['no_conformidad', 'queja', 'oportunidad_mejora'])
})

test('tiposOfrecidos: con el vocabulario nuevo o con PQR en la app, la queja no se ofrece', () => {
  const nuevo = ['no_conformidad', 'queja', 'oportunidad_mejora', 'evento_seguridad_paciente']
  assert.deepEqual(ids(tiposOfrecidos(nuevo)), ['no_conformidad', 'oportunidad_mejora', 'evento_seguridad_paciente'])
  assert.deepEqual(ids(tiposOfrecidos(null, true)), ['no_conformidad', 'oportunidad_mejora'])
})

test('tiposOfrecidos: un tipo que el ambiente no acepta nunca se ofrece', () => {
  assert.deepEqual(ids(tiposOfrecidos(['no_conformidad', 'oportunidad_mejora'])), ['no_conformidad', 'oportunidad_mejora'])
  assert.deepEqual(ids(tiposOfrecidos(['no_conformidad', 'tipo_inventado'])), ['no_conformidad'])
})

test('EventoFormulario: si la lista nueva saca la queja, su contacto se borra con ella', () => {
  const f = texto[join(CARPETA, 'EventoFormulario.vue')]
  assert.match(f, /if \(f\.tipo === 'queja'\) Object\.assign\(f, \{ quejaNombre: '', quejaContacto: '', quejaAviso: false \}\)/)
})

// ── «Registrar una PQR» (plan PQR, 4.1) ──────────────────────────────────────────────────────
const formPqr = texto[join(CARPETA_PQR, 'PqrFormulario.vue')]
const plantillaPqr = formPqr.slice(formPqr.indexOf('<template>'))
const tiposPqr = texto[join(CARPETA_PQR, 'types.ts')]
const P = await import(join(CARPETA_PQR, 'types.ts'))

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
  assert.equal(P.formularioVacio().autoriza, false) // la casilla empieza sin marcar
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

const lleno = (cambios = {}) => ({
  ...P.formularioVacio(), descripcion: 'Texto sintético.', sede: 'oviedo', proceso: 'P1',
  nombre: 'Persona Ejemplo', contacto: 'correo@ejemplo.invalid', direccion: 'Calle Ejemplo', entidad: 'Entidad Ejemplo',
  orden: '123', representante: true, ...cambios,
})

test('construirCuerpo: sin autorización no viajan contacto ni autoriza_como, aunque se hayan escrito', () => {
  const c = P.construirCuerpo(lleno({ autoriza: false }), 'lch')
  assert.equal(c.autorizacion, 'no_autorizo')
  assert.ok(!('contacto' in c))
  assert.ok(!('autoriza_como' in c))
  assert.ok(!JSON.stringify(c).includes('Persona Ejemplo'))
})

test('construirCuerpo: con autorización, el contacto va completo y solo dentro de `contacto`', () => {
  const c = P.construirCuerpo(lleno({ autoriza: true }), 'lch')
  assert.equal(c.autorizacion, 'autorizo')
  assert.equal(c.autoriza_como, 'representante')
  assert.deepEqual(c.contacto, { nombre: 'Persona Ejemplo', medio: 'correo', contacto: 'correo@ejemplo.invalid', direccion: 'Calle Ejemplo', entidad: 'Entidad Ejemplo', orden_servicio: '123' })
  assert.equal(c.sede, 'oviedo')
  assert.equal(c.proceso_codigo, 'P1')
  assert.equal(c.aviso_version, 'lch-pendiente-v0')
})

test('construirCuerpo: Biuman no lleva sede, proceso ni orden; usa su propio aviso', () => {
  const c = P.construirCuerpo(lleno({ autoriza: true }), 'biuman')
  assert.ok(!('sede' in c))
  assert.ok(!('proceso_codigo' in c))
  assert.ok(!('orden_servicio' in c.contacto))
  assert.equal(c.aviso_version, 'biuman-pendiente-v0')
})

test('construirCuerpo: la marca nunca viaja, con ninguna marca ni autorización', () => {
  for (const marca of ['lch', 'biuman']) {
    for (const autoriza of [true, false]) {
      const c = P.construirCuerpo(lleno({ autoriza }), marca)
      assert.ok(!('marca' in c), `${marca}/${autoriza}`)
      assert.ok(!JSON.stringify(c).includes('"marca"'))
    }
  }
})

test('construirCuerpo: clase de petición y copias solo cuando aplican', () => {
  assert.equal(P.construirCuerpo(lleno({ tipo: 'sugerencia' }), 'lch').peticion_clase, undefined)
  const copias = P.construirCuerpo(lleno({ tipo: 'peticion', peticion_clase: 'copias', copias_urgencia: 'si' }), 'lch')
  assert.equal(copias.copias_para_consulta_o_urgencia, true)
  assert.equal(P.faltaDelRegistro(lleno({ tipo: 'peticion', peticion_clase: 'copias', copias_urgencia: '' })), P.TEXTOS_PQR.faltaCopias)
  assert.equal(P.faltaDelRegistro({ ...P.formularioVacio() }), P.TEXTOS_PQR.faltaDescripcion)
  assert.equal(P.faltaDelRegistro(lleno({ autoriza: true, contacto: '' })), P.TEXTOS_PQR.faltaTrio)
})

test('formularioSucio: vacío no, con algo escrito o con la casilla marcada sí', () => {
  assert.equal(P.formularioSucio(P.formularioVacio('oviedo'), 'oviedo'), false)
  assert.equal(P.formularioSucio({ ...P.formularioVacio(), descripcion: 'x' }), true)
  assert.equal(P.formularioSucio({ ...P.formularioVacio(), autoriza: true }), true)
})

test('camposDelCliente: los campos del servidor se traducen a controles; los desconocidos se ignoran', () => {
  assert.deepEqual(P.camposDelCliente(['orden_servicio', 'proceso_codigo', 'algo_raro']), ['orden', 'proceso'])
  assert.deepEqual(P.camposDelCliente(undefined), [])
})

test('PQR: la entrada de la orden solo acepta dígitos y no delata el formato (repo público)', () => {
  const orden = plantillaPqr.match(/<input id="pg-pqr-orden"[^>]*>/)[0]
  assert.match(orden, /inputmode="numeric"/)
  assert.doesNotMatch(orden, /maxlength|minlength|size=/) // el largo de la orden es del servidor
  assert.match(formPqr, /f\.orden = d/) // lo que no es dígito se quita al escribir
})

test('RegistrarPqr: con datos o con el resultado en pantalla, un clic fuera o Esc no cierran', () => {
  const r = texto[join(CARPETA_PQR, 'RegistrarPqr.vue')]
  assert.match(r, /@interact-outside="retener" @escape-key-down="retener"/)
  assert.match(r, /if \(ocupado\.value\) ev\.preventDefault\(\)/)
  assert.match(r, /@ocupado="ocupado = \$event"/)
  assert.match(formPqr, /resultado\.value !== null \|\| formularioSucio/)
})

test('PQR: una sede que llega tarde no ensucia un formulario intacto', () => {
  assert.match(formPqr, /watch\(\(\) => props\.sedeInicial, \(nueva, vieja\) => \{\n\s+if \(!formularioSucio\(f, vieja \?\? null\)\) f\.sede = nueva \?\? ''/)
  // lo mismo, con la función pura: limpio con la sede nueva, sucio si la persona eligió otra
  assert.equal(P.formularioSucio({ ...P.formularioVacio(null), sede: 'oviedo' }, 'oviedo'), false)
  assert.equal(P.formularioSucio({ ...P.formularioVacio('oviedo'), sede: 'sabaneta' }, 'oviedo'), true)
})

test('PQR: «Ir a reportar un evento» con algo escrito pregunta antes de borrar', () => {
  assert.match(formPqr, /if \(formularioSucio\(f, props\.sedeInicial\) && !confirmarEvento\.value\) \{\n\s+confirmarEvento\.value = true\n\s+return/)
  assert.match(plantillaPqr, /data-pg-pqr-ir-evento @click="irAEvento"/)
  assert.match(plantillaPqr, /data-pg-pqr-confirmar-evento/)
})

test('los botones nunca quedan vacíos en modo ícono (ícono por omisión, por el <Icon> único)', () => {
  assert.match(texto[join(CARPETA_PQR, 'RegistrarPqr.vue')], /<slot name="icono"><Icon name="registrarPqr" \/><\/slot>/)
  assert.match(texto[join(CARPETA, 'ReportarEvento.vue')], /<slot name="icono"><Icon name="reportarEvento" \/><\/slot>/)
})

test('RFC 0008: ningún archivo de estos componentes importa Lucide directo; todo ícono va por <Icon>', () => {
  for (const [ruta, t] of Object.entries(texto)) {
    if (!/\.(vue|ts)$/.test(ruta)) continue
    assert.doesNotMatch(t, /from ['"](lucide-vue-next|@lucide\/vue)['"]/, ruta)
  }
})

test('los íconos del bloque están en la lista curada y en el safelist de Tailwind', () => {
  const iconos = readFileSync(join(REGISTRY, 'app', 'components', 'ui', 'icon', 'icons.ts'), 'utf8')
  const safelist = readFileSync(join(REGISTRY, 'app', 'assets', 'css', 'pharos-icons.css'), 'utf8')
  for (const [clave, id] of [['reportarEvento', 'message-square-warning'], ['registrarPqr', 'messages-square']]) {
    assert.match(iconos, new RegExp(`${clave}: 'lucide--${id}'`))
    assert.match(safelist, new RegExp(`[{,]${id}[,}]`))
  }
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

test('interpretarErrorPqr: el portón da reglas filtradas, nunca texto', () => {
  const phi = interpretarErrorPqr(422, { detail: { mensaje: 'x', reglas: ['regla_a', '<b>inyectada</b>', 'x'.repeat(65), 7] } })
  assert.equal(phi.causa, 'phi')
  assert.deepEqual(phi.reglas, ['regla_a'])
  assert.match(phi.mensaje, /No escribas números de documento ni resultados aquí/)
})

test('interpretarErrorPqr: 401, 403, 404, 503 y 500 dan el texto de la PQR, nunca el detail crudo', () => {
  const crudos = ['Not Found', 'Missing capability: pqr.registrar', 'Not authenticated', 'Texto corto del servidor.']
  for (const [status, causa] of [[401, 'sesion'], [403, 'permiso'], [404, 'apagado'], [503, 'reglas'], [500, 'otro']]) {
    for (const detail of crudos) {
      const e = interpretarErrorPqr(status, { detail })
      assert.equal(e.causa, causa)
      assert.equal(e.mensaje, P.ERRORES_PQR[causa], `${status} ${detail}`)
    }
  }
  assert.match(interpretarErrorPqr(403, null).mensaje, /registrar una PQR/)
})

test('interpretarErrorPqr: el 422 de negocio sí pinta su mensaje y marca su campo', () => {
  const v = interpretarErrorPqr(422, { detail: { errores: [{ codigo: 'X', campo: 'aviso_version', mensaje: 'Esa versión no es de esta marca.' }] } })
  assert.equal(v.mensaje, 'Esa versión no es de esta marca.')
  assert.deepEqual(v.campos, ['aviso_version'])
  assert.equal(interpretarErrorPqr(422, { detail: { errores: [{ campo: 'x', mensaje: '<html>' }] } }).mensaje, P.ERRORES_PQR.validacion)
})

test('interpretarErrorPqr: el 422 de esquema toma el ÚLTIMO segmento de loc y nunca msg ni lo escrito', () => {
  const v = interpretarErrorPqr(422, { detail: [{ loc: ['body', 'contacto', 'orden_servicio'], msg: 'dato escrito', input: 'dato' }] })
  assert.deepEqual(v.campos, ['orden_servicio'])
  assert.deepEqual(P.camposDelCliente(v.campos), ['orden'])
  assert.equal(v.mensaje, P.ERRORES_PQR.validacion)
  assert.ok(!JSON.stringify(v).includes('dato'))
})

test('crearPqrApi: un fallo de red dice que pudo quedar registrada, no «intenta de nuevo»', async () => {
  const api = crearPqrApi({ apiBase: '/mi-app/api', fetch: async () => { throw new TypeError('x') } })
  await assert.rejects(api.registrar({}), (e) => e instanceof ErrorPqrApi && e.detalle.causa === 'red' && /pregunta a Comunicaciones/.test(e.detalle.mensaje))
})

const respondeCon = (mapa, rutas = []) => async (url, init) => {
  rutas.push({ url, init })
  const r = mapa[url]
  if (r === 'red') throw new TypeError('x')
  if (!r) return new Response('', { status: 404 })
  return new Response(r.crudo ?? JSON.stringify(r.cuerpo), { status: r.status ?? 200, headers: { 'Content-Type': r.crudo ? 'text/html' : 'application/json' } })
}
const SI = { cuerpo: { disponible: true } }

test('sondearAcciones: con { disponible: true } y mapa, las dos encendidas; solo pregunta al BFF y sin seguir redirecciones', async () => {
  const rutas = []
  const todo = await sondearAcciones({ apiBase: '/mi-app/api', fetch: respondeCon({
    '/mi-app/api/eventos/disponible': SI,
    '/mi-app/api/pqr/disponible': SI,
    '/mi-app/api/eventos/procesos': { cuerpo: [{ codigo: 'P1', nombre: 'Proceso Ejemplo', extra: 'x' }] },
  }, rutas) })
  assert.deepEqual(todo, { eventos: true, pqr: true, procesos: [{ codigo: 'P1', nombre: 'Proceso Ejemplo' }] })
  assert.ok(rutas.every(r => r.url.startsWith('/mi-app/api/') && r.init.redirect === 'error'))
})

test('sondearAcciones: un HTML con 200 (p. ej. la página de entrada) es apagado', async () => {
  const r = await sondearAcciones({ apiBase: '/mi-app/api', fetch: respondeCon({
    '/mi-app/api/eventos/disponible': { crudo: '<!doctype html><title>Entrar</title>' },
    '/mi-app/api/pqr/disponible': { crudo: '<!doctype html><title>Entrar</title>' },
  }) })
  assert.deepEqual(r, { eventos: false, pqr: false, procesos: [] })
})

test('sondearAcciones: disponible false, la llave ausente, null o un arreglo son apagado', async () => {
  for (const cuerpo of [{ disponible: false }, {}, null, [true], { disponible: 'true' }]) {
    const r = await sondearAcciones({ apiBase: '/mi-app/api', fetch: respondeCon({ '/mi-app/api/pqr/disponible': { cuerpo } }) })
    assert.equal(r.pqr, false, JSON.stringify(cuerpo))
  }
})

test('sondearAcciones: red caída, 404 y eventos sin mapa de procesos dejan apagado', async () => {
  const nada = await sondearAcciones({ apiBase: '/mi-app/api', fetch: respondeCon({ '/mi-app/api/pqr/disponible': 'red' }) })
  assert.deepEqual(nada, { eventos: false, pqr: false, procesos: [] })
  const sinMapa = await sondearAcciones({ apiBase: '/mi-app/api', fetch: respondeCon({ '/mi-app/api/eventos/disponible': SI, '/mi-app/api/eventos/procesos': { cuerpo: { no: 'es un arreglo' } } }) })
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
    'components/ui/icon/Icon.vue', 'components/ui/icon/icons.ts', 'components/ui/icon/index.ts',
    'assets/css/pharos-icons.css', 'assets/css/iconify-tw-plugin.cjs',
  ])
  necesita('components/ui/eventos/ReportarEvento.vue', ['components/ui/icon/Icon.vue', 'components/ui/icon/icons.ts', 'components/ui/icon/index.ts', 'assets/css/pharos-icons.css'])
  necesita('components/ui/pqr/RegistrarPqr.vue', ['components/ui/pqr/PqrFormulario.vue', 'lib/pqrApi.ts', 'lib/eventosApi.ts', 'components/ui/eventos/types.ts'])
})
