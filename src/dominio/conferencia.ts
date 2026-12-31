import { porExtenso, type Horario } from './agenda.ts'

/**
 * Última barreira antes do envio: o texto só pode citar horários que o sistema confirmou.
 * Vale para qualquer origem do texto, inclusive o modelo de linguagem.
 */
export function horariosInventados(texto: string, permitidos: readonly Horario[]): string[] {
  const ok = new Set(permitidos.map(porExtenso))
  return (texto.match(/\d{2}\/\d{2} às \d{1,2}h/g) ?? []).filter((h) => !ok.has(h))
}
