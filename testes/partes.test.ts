import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Fila } from '../src/aplicacao/fila.ts'
import type { Canal, Tarefa } from '../src/aplicacao/portas.ts'
import { Agenda } from '../src/dominio/agenda.ts'
import { horariosInventados } from '../src/dominio/conferencia.ts'
import { conferir, InterpreteLlm } from '../src/infra/interprete-llm.ts'

test('agenda respeita dia útil, expediente, antecedência e data real', () => {
  const a = new Agenda(); const agora = '2026-03-13T15:30' // sexta-feira
  assert.deepEqual(a.proximos(agora, 2), ['2026-03-16T09:00', '2026-03-16T10:00'])
  assert.equal(a.livre('2026-03-13T17:00', agora), false, 'faltam menos de 2 horas')
  assert.equal(a.livre('2026-03-16T18:00', agora), false)
  assert.equal(a.livre('2026-04-31T10:00', agora), false)
})

test('remarcar libera o horário anterior e repetir é seguro', () => {
  const a = new Agenda(); const agora = '2026-03-10T08:00'
  assert.ok(a.reservar('2026-03-11T09:00', 'ana', agora))
  assert.ok(a.reservar('2026-03-11T09:00', 'ana', agora))
  assert.ok(a.reservar('2026-03-11T10:00', 'ana', agora))
  assert.ok(a.livre('2026-03-11T09:00', agora))
})

test('conferência acha horário que não foi confirmado', () => {
  assert.deepEqual(horariosInventados('Pode 11/03 às 9h ou 12/03 às 10h?', ['2026-03-11T09:00']), ['12/03 às 10h'])
})

const t = (chave: string, contato = 'ana'): Tarefa => ({ chave, contato, tipo: 'mensagem', conteudo: chave })

test('fila tenta de novo, mantém a ordem de cada contato e não trava os outros', async () => {
  const entregues: string[] = []; let caiu = true
  const canal: Canal = { entregar: async (x) => { if (caiu && x.contato === 'ana') throw new Error('queda'); entregues.push(x.chave) } }
  const f = new Fila()
  f.por(t('a1'), t('a2'), t('b1', 'bia'), t('a1'))
  await f.processar(canal, 0)
  assert.deepEqual(entregues, ['b1'])
  caiu = false
  await f.processar(canal, 1_999)
  assert.deepEqual(entregues, ['b1'], 'ainda não deu o tempo de espera')
  await f.processar(canal, 2_000)
  assert.deepEqual(entregues, ['b1', 'a1', 'a2'])
})

test('depois do limite a tarefa para e fica visível', async () => {
  const f = new Fila(3); f.por(t('a1'))
  const canal: Canal = { entregar: async () => { throw new Error('queda') } }
  for (const agora of [0, 1e6, 2e6, 3e6]) await f.processar(canal, agora)
  assert.deepEqual(f.em('morta').map((x) => x.chave), ['a1'])
})

test('saída do modelo fora do combinado vira uma intenção segura', () => {
  assert.deepEqual(conferir('{"tipo":"agendar","horario":"2026-03-11T09:00"}'), { tipo: 'agendar', horario: '2026-03-11T09:00' })
  assert.deepEqual(conferir('{"tipo":"agendar"}'), { tipo: 'ver_horarios' })
  for (const ruim of ['texto solto', '{"tipo":"apagar_tudo"}', 'null', '[]', undefined]) assert.deepEqual(conferir(ruim), { tipo: 'nao_entendi' })
})

test('adaptador do modelo envia o contexto e acusa erro da API', async () => {
  let corpo = ''
  const criar = (status: number) => new InterpreteLlm({
    url: 'https://modelo.exemplo.test', chave: 'k', modelo: 'm',
    buscar: (async (_u: unknown, o?: RequestInit) => {
      corpo = String(o?.body)
      return Response.json({ choices: [{ message: { content: '{"tipo":"cancelar"}' } }] }, { status })
    }) as typeof fetch,
  })
  const ctx = { agora: '2026-03-10T15:30', oferecidos: ['2026-03-11T09:00'] }
  assert.deepEqual(await criar(200).interpretar('desmarca', ctx), { tipo: 'cancelar' })
  assert.match(corpo, /2026-03-11T09:00/)
  await assert.rejects(criar(500).interpretar('x', ctx), /500/)
})
