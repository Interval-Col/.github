import { inject, provide, type InjectionKey } from 'vue'

/**
 * El contexto de «quién está a la vista» de una pantalla. La página lo da UNA vez, con lo que
 * devuelve `useIdlePrivacy`, y cualquier pieza de adentro (filas, fichas, modales: `inject`
 * cruza `Teleport`) lo lee sin cablear props. Sin contexto, `useRevelado()` da `null` y la
 * pieza se comporta como antes.
 */
export interface Revelado {
  /** ¿Se ve este dueño? (por el botón de todos o por su propio clic). */
  isRevealed: (key: string | null | undefined) => boolean
  /** El token opaco de `data-revelar`; nunca la clave. */
  tokenFor: (key: string) => string
}

const CLAVE: InjectionKey<Revelado> = Symbol('pharos-revelado')

export function provideRevelado(revelado: Revelado): void {
  provide(CLAVE, { isRevealed: revelado.isRevealed, tokenFor: revelado.tokenFor })
}

export function useRevelado(): Revelado | null {
  return inject(CLAVE, null)
}
