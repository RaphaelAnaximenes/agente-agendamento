import { porExtenso, type Agenda, type Horario } from '../dominio/agenda.ts'
import { horariosInventados } from '../dominio/conferencia.ts'
import type { Fila } from './fila.ts'
import type { Entrada, Interprete, Intencao, Tarefa } from './portas.ts'

type Conversa = { oferecidos: Horario[]; comPessoa: boolean; saiu: boolean; confusoes: number }
type Resposta = { texto: string; extras?: Pick<Tarefa, 'tipo' | 'conteudo'>[] }

const SAIR = /^\s*(sair|parar|pare|descadastrar)\s*[.!]*\s*$/i
const VOLTAR = /^\s*voltar\s*[.!]*\s*$/i

export class Agente {
  readonly #vistas = new Set<string>()
  readonly #conversas = new Map<string, Conversa>()
  readonly #agenda: Agenda
  readonly #interprete: Interprete
  readonly #fila: Fila

  constructor(agenda: Agenda, interprete: Interprete, fila: Fila) {
    this.#agenda = agenda
    this.#interprete = interprete
    this.#fila = fila
  }

  async receber(e: Entrada, agora: Horario): Promise<void> {
    // Webhooks repetem a mesma mensagem. Só a primeira conta.
    if (this.#vistas.has(e.id)) return
    this.#vistas.add(e.id)

    const c = this.#conversa(e.contato)
    // Sair e voltar são regra fixa: não dependem do modelo entender.
    if (SAIR.test(e.texto)) {
      if (!c.saiu) this.#responder(e, c, { texto: 'Pronto, não envio mais mensagens. Para retomar, escreva VOLTAR.' })
      c.saiu = true
      return
    }
    if (c.saiu) {
      if (!VOLTAR.test(e.texto)) return
      c.saiu = false
      return this.#responder(e, c, this.#oferecer(c, agora, 'Que bom ter você de volta.'))
    }
    if (c.comPessoa) return

    this.#responder(e, c, this.#decidir(await this.#entender(e.texto, c, agora), e.contato, c, agora))
  }

  /** A equipe devolve a conversa ao agente quando termina. */
  devolver(contato: string): void {
    Object.assign(this.#conversa(contato), { comPessoa: false, confusoes: 0 })
  }

  async #entender(texto: string, c: Conversa, agora: Horario): Promise<Intencao> {
    try {
      return await this.#interprete.interpretar(texto, { agora, oferecidos: c.oferecidos })
    } catch {
      return { tipo: 'pessoa' } // Modelo fora do ar não deixa ninguém sem resposta.
    }
  }

  #decidir(i: Intencao, contato: string, c: Conversa, agora: Horario): Resposta {
    if (i.tipo !== 'nao_entendi') c.confusoes = 0
    switch (i.tipo) {
      case 'agendar':
        if (!this.#agenda.reservar(i.horario, contato, agora)) return this.#oferecer(c, agora, 'Esse horário não está disponível.')
        return { texto: `Marcado para ${porExtenso(i.horario)}.`, extras: [{ tipo: 'sincronizar', conteudo: `marcado ${i.horario}` }] }
      case 'ver_horarios':
        return this.#oferecer(c, agora)
      case 'cancelar': {
        const h = this.#agenda.cancelar(contato)
        return h
          ? { texto: 'Cancelado. Se quiser outro horário, é só pedir.', extras: [{ tipo: 'sincronizar', conteudo: `cancelado ${h}` }] }
          : { texto: 'Você não tem horário marcado.' }
      }
      case 'pessoa':
        return this.#passar(c, 'pediu uma pessoa ou o agente falhou')
      case 'nao_entendi':
        return ++c.confusoes >= 2 ? this.#passar(c, 'o agente não entendeu duas vezes') : { texto: 'Não entendi. Você quer marcar, cancelar ou falar com uma pessoa?' }
    }
  }

  #oferecer(c: Conversa, agora: Horario, antes = ''): Resposta {
    c.oferecidos = this.#agenda.proximos(agora)
    const lista = c.oferecidos.map((h, n) => `${n + 1}) ${porExtenso(h)}`).join('\n')
    return { texto: `${antes} Tenho estes horários:\n${lista}`.trim() }
  }

  #passar(c: Conversa, motivo: string): Resposta {
    c.comPessoa = true
    return { texto: 'Vou chamar alguém da equipe para continuar com você.', extras: [{ tipo: 'aviso_equipe', conteudo: motivo }] }
  }

  #responder(e: Entrada, c: Conversa, r: Resposta): void {
    const marcado = this.#agenda.de(e.contato)
    if (horariosInventados(r.texto, marcado ? [...c.oferecidos, marcado] : c.oferecidos).length) {
      r = this.#passar(c, 'a resposta citou um horário que não existe')
    }
    this.#fila.por(
      { chave: `${e.id}:resposta`, tipo: 'mensagem', contato: e.contato, conteudo: r.texto },
      ...(r.extras ?? []).map((x) => ({ ...x, chave: `${e.id}:${x.tipo}`, contato: e.contato })),
    )
  }

  #conversa(contato: string): Conversa {
    let c = this.#conversas.get(contato)
    if (!c) this.#conversas.set(contato, (c = { oferecidos: [], comPessoa: false, saiu: false, confusoes: 0 }))
    return c
  }
}
