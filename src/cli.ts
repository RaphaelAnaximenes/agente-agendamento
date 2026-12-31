import { Agente } from './aplicacao/agente.ts'
import { Fila } from './aplicacao/fila.ts'
import type { Canal } from './aplicacao/portas.ts'
import { Agenda } from './dominio/agenda.ts'
import { InterpreteRegras } from './infra/interprete-regras.ts'

let quedas = 1
const canal: Canal = {
  async entregar(t) {
    if (quedas-- > 0) throw new Error('canal fora do ar')
    const quem = { mensagem: 'Agente', aviso_equipe: '  [aviso à equipe]', sincronizar: '  [outro sistema]' }[t.tipo]
    console.log(`${quem}: ${t.conteudo}`)
  },
}

const fila = new Fila()
const agente = new Agente(new Agenda(), new InterpreteRegras(), fila)
const agora = '2026-03-10T15:30'
let relogio = 0

const conversa = ['Oi, quero marcar um horário', '2', 'Preciso desmarcar', 'Quero falar com uma pessoa']
for (const [i, texto] of conversa.entries()) {
  console.log(`\nPessoa: ${texto}`)
  await agente.receber({ id: `m${i}`, contato: 'pessoa-ficticia', texto }, agora)
  await fila.processar(canal, relogio)
  if (fila.em('pendente').length) {
    console.log('  [canal caiu: a resposta ficou na fila e sai na próxima tentativa]')
    await fila.processar(canal, (relogio += 5_000))
  }
}
