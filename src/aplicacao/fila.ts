import type { Canal, Tarefa } from './portas.ts'

export type Linha = { tarefa: Tarefa; tentativas: number; liberaEm: number; estado: 'pendente' | 'entregue' | 'morta'; erro?: string }

/**
 * Fila de saída: a decisão e o envio são separados, então uma queda do canal não perde a resposta.
 * Falhou, tenta de novo mais tarde. Falhou demais, para e fica visível para alguém olhar.
 */
export class Fila {
  readonly #linhas = new Map<string, Linha>()
  readonly #maximo: number
  constructor(maximo = 5) { this.#maximo = maximo }

  por(...tarefas: Tarefa[]): void {
    for (const t of tarefas) {
      if (!this.#linhas.has(t.chave)) this.#linhas.set(t.chave, { tarefa: t, tentativas: 0, liberaEm: 0, estado: 'pendente' })
    }
  }

  async processar(canal: Canal, agoraMs: number): Promise<void> {
    const travados = new Set<string>()
    for (const l of this.#linhas.values()) {
      if (l.estado !== 'pendente') continue
      const { contato } = l.tarefa
      // Mantém a ordem da conversa: se uma mensagem espera, as seguintes do mesmo contato esperam também.
      if (travados.has(contato) || l.liberaEm > agoraMs) { travados.add(contato); continue }
      try {
        await canal.entregar(l.tarefa)
        l.estado = 'entregue'
      } catch (e) {
        l.tentativas++
        l.erro = e instanceof Error ? e.message : String(e)
        if (l.tentativas >= this.#maximo) { l.estado = 'morta'; continue }
        l.liberaEm = agoraMs + 1000 * 2 ** l.tentativas
        travados.add(contato)
      }
    }
  }

  /** Alguém olhou e resolveu a causa: a tarefa parada volta para a fila. */
  reabrir(chave: string): void {
    const l = this.#linhas.get(chave)
    if (l?.estado === 'morta') Object.assign(l, { estado: 'pendente', tentativas: 0, liberaEm: 0 })
  }

  get linhas(): readonly Readonly<Linha>[] {
    return [...this.#linhas.values()]
  }

  em(estado: Linha['estado']): Tarefa[] {
    return [...this.#linhas.values()].filter((l) => l.estado === estado).map((l) => l.tarefa)
  }
}
