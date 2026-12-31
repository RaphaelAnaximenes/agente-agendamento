import type { Horario } from '../dominio/agenda.ts'

export type Entrada = { readonly id: string; readonly contato: string; readonly texto: string }

export type Intencao =
  | { tipo: 'agendar'; horario: Horario }
  | { tipo: 'ver_horarios' }
  | { tipo: 'cancelar' }
  | { tipo: 'pessoa' }
  | { tipo: 'nao_entendi' }

export type Contexto = { readonly agora: Horario; readonly oferecidos: readonly Horario[] }

/** O modelo só diz o que a pessoa quer. Quem decide e executa são as regras. */
export interface Interprete {
  interpretar(texto: string, contexto: Contexto): Promise<Intencao>
}

export type Tarefa = { readonly chave: string; readonly tipo: 'mensagem' | 'aviso_equipe' | 'sincronizar'; readonly contato: string; readonly conteudo: string }

/** O receptor usa a chave para ignorar repetição. */
export interface Canal {
  entregar(t: Tarefa): Promise<void>
}
