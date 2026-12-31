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
  assert.equal(s.etapas[4]?.texto, 'Entregue')
})

test('mensagem repetida não gera segunda resposta', async () => {
  nova()
  await s.enviar('quero marcar')
  await s.repetir()
  assert.equal(doAgente().length, 1)
  assert.equal(s.etapas[2]?.texto, 'Já respondida, ignora')
})

test('canal fora do ar guarda a resposta e entrega quando volta', async () => {
  nova()
  s.alternar('canal')
  await s.enviar('quero marcar')
  assert.equal(doAgente().length, 0)
  assert.equal(s.esperando, 1)
  s.alternar('canal')
  await new Promise((r) => setImmediate(r))
  assert.equal(doAgente().length, 1)
  assert.equal(s.esperando, 0)
})

test('modelo que inventa horário não consegue marcar', async () => {
  nova()
  s.alternar('inventa')
  await s.enviar('me encaixa aí')
  assert.equal(s.meu, undefined)
  assert.match(doAgente()[0]!, /não está disponível/)
})

test('modelo fora do ar passa para a equipe, que devolve depois', async () => {
  nova()
  s.alternar('modelo')
  await s.enviar('quero marcar')
  assert.ok(s.comPessoa)
  s.alternar('modelo')
  s.devolver()
  await s.enviar('quero marcar')
  assert.match(doAgente().at(-1)!, /Tenho estes/)
})
