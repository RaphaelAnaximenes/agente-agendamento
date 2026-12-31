import type { Contexto, Intencao, Interprete } from '../aplicacao/portas.ts'

/** Interpreta por palavras. Serve para testes e para a demonstração, sem chave nem custo. */
export class InterpreteRegras implements Interprete {
  async interpretar(texto: string, { oferecidos }: Contexto): Promise<Intencao> {
    const t = texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    if (/\b(pessoa|atendente|humano)\b/.test(t)) return { tipo: 'pessoa' }
    if (/\b(cancelar|desmarcar)\b/.test(t)) return { tipo: 'cancelar' }
    const escolhido = oferecidos[Number(t.match(/^\s*(?:opcao\s*)?([1-9])\s*$/)?.[1] ?? 0) - 1]
    if (escolhido) return { tipo: 'agendar', horario: escolhido }
    if (/\b(marcar|agendar|horarios?|remarcar)\b/.test(t)) return { tipo: 'ver_horarios' }
    return { tipo: 'nao_entendi' }
  }
}
