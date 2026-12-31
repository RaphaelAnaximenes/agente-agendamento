import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Agente } from '../src/aplicacao/agente.ts'
import { Fila } from '../src/aplicacao/fila.ts'
import type { Intencao, Interprete } from '../src/aplicacao/portas.ts'
import { Agenda } from '../src/dominio/agenda.ts'
import { InterpreteRegras } from '../src/infra/interprete-regras.ts'

const AGORA = '2026-03-10T15:30' // terça-feira
const montar = (interprete: Interprete = new InterpreteRegras()) => {
  const agenda = new Agenda()
  const fila = new Fila()
  const agente = new Agente(agenda, interprete, fila)
  let n = 0
  const dizer = async (texto: string, contato = 'ana', id = `m${++n}`) => {
    const antes = fila.em('pendente').length
    await agente.receber({ id, contato, texto }, AGORA)
    return fila.em('pendente').slice(antes)
  }
  return { agenda, agente, dizer }
}

test('oferece horários, marca o escolhido e avisa o outro sistema', async () => {
  const { agenda, dizer } = montar()
  assert.match((await dizer('quero marcar'))[0]!.conteudo, /1\) 11\/03 às 9h/)
  const r = await dizer('1')
  assert.deepEqual(r.map((t) => [t.tipo, t.conteudo]), [['mensagem', 'Marcado para 11/03 às 9h.'], ['sincronizar', 'marcado 2026-03-11T09:00']])
  assert.equal(agenda.de('ana'), '2026-03-11T09:00')
})

test('duas pessoas não ficam com o mesmo horário', async () => {
  const { agenda, dizer } = montar()
  await dizer('marcar', 'ana'); await dizer('marcar', 'bia')
  await dizer('1', 'ana')
  assert.match((await dizer('1', 'bia'))[0]!.conteudo, /não está disponível/)
  assert.equal(agenda.de('bia'), undefined)
})

test('mensagem repetida pelo webhook não gera segunda resposta', async () => {
  const { dizer } = montar()
  assert.equal((await dizer('marcar', 'ana', 'x')).length, 1)
  assert.equal((await dizer('marcar', 'ana', 'x')).length, 0)
})

test('quem saiu não recebe nada até pedir para voltar', async () => {
  const { dizer } = montar()
  assert.match((await dizer('PARAR'))[0]!.conteudo, /não envio mais/)
  assert.equal((await dizer('quero marcar')).length, 0)
  assert.equal((await dizer('sair')).length, 0)
  assert.match((await dizer('voltar'))[0]!.conteudo, /de volta/)
})

test('passa para uma pessoa quando pedem, quando não entende duas vezes e quando o modelo cai', async () => {
  const a = montar()
  assert.deepEqual((await a.dizer('quero um atendente')).map((t) => t.tipo), ['mensagem', 'aviso_equipe'])
  assert.equal((await a.dizer('marcar')).length, 0, 'o agente fica quieto enquanto a equipe atende')
  a.agente.devolver('ana')
  assert.equal((await a.dizer('marcar')).length, 1)

  const b = montar()
  assert.equal((await b.dizer('blá')).length, 1)
  assert.equal((await b.dizer('blá')).at(-1)!.tipo, 'aviso_equipe')

  const c = montar({ interpretar: async () => { throw new Error('fora do ar') } })
  assert.equal((await c.dizer('oi')).at(-1)!.tipo, 'aviso_equipe')
})

test('horário inventado pelo modelo não é marcado', async () => {
  for (const horario of ['2026-03-15T10:00', '2026-03-11T03:00', '2020-01-01T10:00', 'amanhã']) {
    const falso: Intencao = { tipo: 'agendar', horario }
    const { agenda, dizer } = montar({ interpretar: async () => falso })
    assert.match((await dizer('oi'))[0]!.conteudo, /não está disponível/)
    assert.equal(agenda.de('ana'), undefined)
  }
})

test('cancelar libera o horário', async () => {
  const { agenda, dizer } = montar()
  assert.match((await dizer('cancelar'))[0]!.conteudo, /não tem horário/)
  await dizer('marcar'); await dizer('1')
  assert.equal((await dizer('quero desmarcar'))[1]!.conteudo, 'cancelado 2026-03-11T09:00')
  assert.ok(agenda.livre('2026-03-11T09:00', AGORA))
})
