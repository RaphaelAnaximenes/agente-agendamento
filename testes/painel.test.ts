import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { Simulacao } from '../painel/src/simulacao.ts'

let s: Simulacao
const nova = () => (s = new Simulacao(0, () => new Date(2026, 2, 10, 8, 30))) // terça-feira cedo
const doAgente = () => s.falas.filter((f) => f.de === 'agente').map((f) => f.texto)
afterEach(() => s.encerrar())

test('marca de ponta a ponta e mostra cada etapa', async () => {
  nova()
  await s.enviar('quero marcar')
  await s.enviar('1')
  assert.match(doAgente()[1]!, /^Marcado para/)
  assert.ok(s.meu)
  assert.equal(s.etapas.length, 5)
  assert.equal(s.etapas[4]?.texto, 'Chegou na conversa')
  assert.equal(s.gotas.find((g) => g.em === 'agenda')?.horario, s.meu)
  assert.equal(s.estado(s.meu, s.agora()), 'seu')
})

test('mensagem repetida não gera segunda resposta', async () => {
  nova()
  await s.enviar('quero marcar')
  const lugares = new Set<unknown>()
  s.ouvir(() => { for (const g of s.gotas) if (g.id.startsWith('m1-')) lugares.add(g.em) })
  await s.repetir()
  assert.equal(doAgente().length, 1)
  assert.equal(s.etapas[0]?.texto, 'Repetida, descartada aqui')
  assert.equal(s.etapas.length, 1)
  assert.deepEqual([...lugares], [0, 'ralo']) // O desenho não pode mostrar a repetida passando pelo modelo.
})

test('canal fora do ar guarda a resposta e entrega quando volta', async () => {
  nova()
  s.alternar('canal')
  await s.enviar('quero marcar')
  assert.equal(doAgente().length, 0)
  assert.equal(s.esperando, 1)
  assert.equal(s.retidas, 1)
  assert.deepEqual(s.ofertas, []) // A pessoa ainda não viu os horários.
  assert.equal(s.gotas.at(-1)?.em, 3)
  s.alternar('canal')
  await new Promise((r) => setImmediate(r))
  assert.equal(doAgente().length, 1)
  assert.equal(s.esperando, 0)
  assert.equal(s.ofertas.length, 3)
  assert.equal(s.gotas.at(-1)?.em, 'conversa')
})

test('modelo que inventa horário não consegue marcar', async () => {
  nova()
  s.alternar('inventa')
  await s.enviar('me encaixa aí')
  assert.equal(s.meu, undefined)
  assert.match(doAgente()[0]!, /não está disponível/)
  assert.equal(s.gotas.find((g) => g.tom === 'falsa')?.em, 'queda')
  assert.equal(s.etapas[2]?.tom, 'barrado')
})

test('modelo fora do ar passa para a equipe, que devolve depois', async () => {
  nova()
  s.alternar('modelo')
  await s.enviar('quero marcar')
  assert.ok(s.comPessoa)
  assert.ok(s.gotas.some((g) => g.tom === 'equipe'))
  s.alternar('modelo')
  s.devolver()
  await s.enviar('quero marcar')
  assert.match(doAgente().at(-1)!, /Tenho estes/)
})
