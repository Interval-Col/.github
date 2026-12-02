import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Privacidad de pantalla: tapa los datos que identifican a una persona tras un rato sin
 * actividad, y DE INMEDIATO cuando la ventana pierde el foco o la pestaña se oculta. Es
 * privacidad frente a quien pasa por detrás, no una barrera de acceso.
 *
 * Una instancia por pantalla: la página es la dueña. Las piezas de adentro la leen con
 * `provideRevelado` / `useRevelado` (`useRevelado.ts`) o por props.
 *
 *  - «Actividad» es interacción deliberada (clic, tecla, desplazamiento, toque), nunca
 *    mover el ratón.
 *  - `inicial`: `'revelado'` (por defecto) u `'oculto'`: cómo llega la pantalla.
 *  - `revelarConActividad` (por defecto `true`). Con `false` (modo estricto) la actividad
 *    sólo reinicia la cuenta de lo ya revelado; revelan `reveal()`, `toggle()` y el clic
 *    sobre el dueño del dato.
 *
 * Revelar uno por uno (sólo en modo estricto):
 *
 *  - Un clic (o Enter/Espacio) dentro de un elemento con `data-revelar="<token>"` revela a
 *    ESE dueño: `isRevealed(key)` pasa a true para él y los demás siguen tapados.
 *  - El token es OPACO (`tokenFor(key)`): la clave nunca queda en el DOM.
 *  - Un clic dentro de un modal sin `data-revelar` propio revela al ÚLTIMO dueño con el que
 *    se interactuó, que es quien abrió el modal. Un clic fuera de todo dueño y de todo modal
 *    lo olvida: el modal que abra no es de nadie.
 *  - Inactividad, `blur`, pestaña oculta y `maskNow()` tapan TODO y suben `maskEpoch`.
 *  - `data-no-revelar` excluye un control (el propio botón de ocultar).
 *  - `keepOnly(keys)` conserva a los revelados que sigan en pantalla tras una recarga.
 *  - `anyRevealed()` dice si hay alguien a la vista: para que el botón tape de un clic.
 */
export interface IdlePrivacyOptions {
  idleMs?: number
  inicial?: 'revelado' | 'oculto'
  revelarConActividad?: boolean
}

const REVELAR_ATTR = 'data-revelar'
const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]'

export function useIdlePrivacy(options?: IdlePrivacyOptions) {
  const idleMs = options?.idleMs ?? 90_000
  const revelarConActividad = options?.revelarConActividad ?? true
  const revealed = ref((options?.inicial ?? 'revelado') === 'revelado')
  /** Pacientes revelados uno por uno (modo estricto). Se reemplaza, nunca se muta. */
  const revealedKeys = ref<ReadonlySet<string>>(new Set())
  /** Sube cada vez que algo enmascara: inactividad, `blur`, pestaña oculta, `maskNow()`. */
  const maskEpoch = ref(0)
  let timer: ReturnType<typeof setTimeout> | null = null

  // Token opaco por paciente, para el atributo `data-revelar`.
  const tokenByKey = new Map<string, string>()
  const keyByToken = new Map<string, string>()
  let tokenSeq = 0
  /** El último paciente con el que se interactuó: el dueño del modal que esté abierto. */
  let lastToken: string | null = null

  function tokenFor(key: string): string {
    let token = tokenByKey.get(key)
    if (!token) {
      token = `r${++tokenSeq}`
      tokenByKey.set(key, token)
      keyByToken.set(token, key)
    }
    return token
  }

  function isRevealed(key: string | null | undefined): boolean {
    return revealed.value || (!!key && revealedKeys.value.has(key))
  }

  function anyRevealed() {
    return revealed.value || revealedKeys.value.size > 0
  }

  function clearTimer() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  function scheduleMask() {
    clearTimer()
    timer = setTimeout(maskNow, idleMs)
  }

  function reveal() {
    revealed.value = true
    scheduleMask()
  }

  function revealOne(key: string) {
    if (!revealedKeys.value.has(key)) revealedKeys.value = new Set([...revealedKeys.value, key])
    scheduleMask()
  }

  /** Tras recargar los MISMOS datos: conserva a los revelados que siguen en pantalla. */
  function keepOnly(keys: Iterable<string>) {
    const present = new Set(keys)
    const kept = [...revealedKeys.value].filter(k => present.has(k))
    if (kept.length !== revealedKeys.value.size) revealedKeys.value = new Set(kept)
  }

  function maskNow() {
    revealed.value = false
    if (revealedKeys.value.size) revealedKeys.value = new Set()
    maskEpoch.value++
    clearTimer()
  }

  function toggle() {
    if (revealed.value) maskNow()
    else reveal()
  }

  // A deliberate interaction both reveals (if masked) and resets the idle
  // countdown. Kept passive so it never blocks scrolling/typing.
  function onActivity() {
    if (revelarConActividad) reveal()
    // Estricto: la actividad sólo reinicia la cuenta de lo que YA está revelado.
    else if (anyRevealed()) scheduleMask()
  }

  /** Estricto: el clic o Enter/Espacio sobre un paciente lo revela a él solo. */
  function onRevealIntent(event: Event) {
    if (event.type === 'keydown') {
      const key = (event as KeyboardEvent).key
      if (key !== 'Enter' && key !== ' ') return
    }
    const target = event.target
    if (!(target instanceof Element)) return
    // El botón «Mostrar / Ocultar» vive dentro de la ficha: no debe revelar antes de su clic.
    if (target.closest('[data-no-revelar]')) return
    const owner = target.closest(`[${REVELAR_ATTR}]`)
    let token = owner?.getAttribute(REVELAR_ATTR) ?? null
    if (token) lastToken = token
    else if (target.closest(DIALOG_SELECTOR)) token = lastToken
    // Fuera de todo dueño y de todo modal: el modal que abra este clic no es de nadie.
    else lastToken = null
    const patientKey = token ? keyByToken.get(token) : undefined
    if (patientKey) revealOne(patientKey)
  }

  function onWindowBlur() {
    // Entrar a un frame incrustado (el visor de PDF) también dispara `blur` en
    // la ventana; ahí el documento SIGUE teniendo el foco. Sólo una pérdida
    // real enmascara. Se difiere un tick porque `document.hasFocus()` se
    // actualiza después del evento.
    setTimeout(() => {
      if (!document.hasFocus()) {
        maskNow()
      } else if (anyRevealed()) {
        // Foco a un frame = interacción deliberada: reinicia la cuenta, pero
        // NO desenmascara una pantalla ya enmascarada por inactividad.
        scheduleMask()
      }
    }, 0)
  }

  function onVisibilityChange() {
    if (document.hidden) maskNow()
  }

  // `scroll` no burbujea: va en captura para oír también los contenedores con `overflow`.
  // Los demás NO: un control con `@pointerdown.stop` no debe contar como actividad.
  const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const
  const REVEAL_EVENTS = ['pointerdown', 'keydown'] as const

  onMounted(() => {
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, onActivity, { passive: true })
    }
    window.addEventListener('scroll', onActivity, { capture: true, passive: true })
    if (!revelarConActividad) {
      // En captura: corre ANTES del clic que abre un modal, así el modal ya nace revelado.
      for (const event of REVEAL_EVENTS) {
        window.addEventListener(event, onRevealIntent, { capture: true, passive: true })
      }
    }
    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('visibilitychange', onVisibilityChange)
    // Montada en una pestaña ya oculta no hay transición que enmascare: se tapa aquí.
    if (document.hidden) maskNow()
    else scheduleMask()
  })

  onBeforeUnmount(() => {
    for (const event of ACTIVITY_EVENTS) {
      window.removeEventListener(event, onActivity)
    }
    window.removeEventListener('scroll', onActivity, { capture: true })
    for (const event of REVEAL_EVENTS) {
      window.removeEventListener(event, onRevealIntent, { capture: true })
    }
    window.removeEventListener('blur', onWindowBlur)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    clearTimer()
  })

  return { revealed, toggle, reveal, maskNow, isRevealed, revealOne, keepOnly, tokenFor, maskEpoch, anyRevealed }
}
