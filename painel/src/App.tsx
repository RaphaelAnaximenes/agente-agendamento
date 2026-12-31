import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { REGRAS_PADRAO } from '../../src/dominio/agenda.ts'
import { Caminho } from './Caminho.tsx'
import { Simulacao, type Falha } from './simulacao.ts'

const simulacao = new Simulacao()
const HORAS = Array.from({ length: REGRAS_PADRAO.fim - REGRAS_PADRAO.inicio }, (_, i) => REGRAS_PADRAO.inicio + i)
const FALHAS: [Falha, string, string][] = [
  ['canal', 'Derrubar o canal', 'A resposta espera na fila e sai quando ele volta.'],
  ['modelo', 'Derrubar o modelo', 'A conversa passa para uma pessoa da equipe.'],
  ['inventa', 'Fazer o modelo inventar', 'Ele pede 3 da manhã. As regras recusam.'],
]
const dia = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit' })

export function App() {
  useSyncExternalStore(simulacao.ouvir, simulacao.foto)
  return (
    <main>
      <Conversa />
      <div className="lado">
        <Caminho etapas={simulacao.etapas} />
        <Semana />
        <section className="falhas" aria-label="Provocar problemas">
          {FALHAS.map(([f, nome, efeito]) => (
            <label key={f} className="vidro">
              <input type="checkbox" role="switch" checked={simulacao.falhas[f]} onChange={() => simulacao.alternar(f)} />
              <span><b>{nome}</b>{efeito}</span>
            </label>
          ))}
          <button className="vidro" disabled={!simulacao.podeRepetir || simulacao.ocupada} onClick={() => simulacao.repetir()}>
            <span><b>Repetir a última mensagem</b>O aviso chega duas vezes. Só a primeira conta.</span>
          </button>
        </section>
      </div>
    </main>
  )
}

function Conversa() {
  const [texto, setTexto] = useState('')
  const fim = useRef<HTMLDivElement>(null)
  const { falas, comPessoa, meu, ocupada, paradas } = simulacao
  useEffect(() => { fim.current?.scrollTo({ top: fim.current.scrollHeight, behavior: 'smooth' }) }, [falas.length, ocupada])
  const enviar = (t: string) => { if (t.trim()) { void simulacao.enviar(t.trim().slice(0, 300)); setTexto('') } }
  const oferecidos = falas.findLast((f) => f.de !== 'aviso')?.texto.includes('1)')
  const sugestoes = oferecidos ? ['1', '2', '3'] : meu ? ['Remarcar', 'Cancelar', 'Falar com uma pessoa'] : ['Quero marcar um horário', 'Falar com uma pessoa']

  return (
    <section className="conversa vidro" aria-label="Conversa">
      <h1>Marque um horário por mensagem</h1>
      <div className="falas" ref={fim} role="log">
        {!falas.length && <p className="vazio">Escreva como escreveria no celular ou toque numa sugestão. Ao lado, você vê por onde a mensagem passa.</p>}
        <AnimatePresence initial={false}>
          {falas.map((f) => (
            <motion.p key={f.chave} className={f.de} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 26 }}>{f.texto}</motion.p>
          ))}
        </AnimatePresence>
        {ocupada && <p className="agente digitando" aria-label="O agente está respondendo"><i /><i /><i /></p>}
      </div>
      {paradas.length > 0 && <div className="faixa"><span>{paradas.length === 1 ? '1 resposta parou' : `${paradas.length} respostas pararam`} depois de 5 tentativas.</span><button onClick={() => simulacao.reabrir()}>Tentar de novo</button></div>}
      {comPessoa && <div className="faixa"><span>A equipe assumiu a conversa.</span><button onClick={() => simulacao.devolver()}>Devolver ao agente</button></div>}
      <div className="sugestoes">{sugestoes.map((s) => <button key={s} onClick={() => enviar(s)}>{s}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); enviar(texto) }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Mensagem" aria-label="Mensagem" maxLength={300} enterKeyHint="send" />
        <button aria-label="Enviar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg></button>
      </form>
    </section>
  )
}

function Semana() {
  const { agenda, meu } = simulacao
  const agora = simulacao.agora()
  return (
    <section className="semana vidro">
      <h2>Agenda</h2>
      <div className="tabela">
        <table>
          <thead><tr><td />{HORAS.map((h) => <th key={h} scope="col">{h}h</th>)}</tr></thead>
          <tbody>
            {simulacao.dias().map((d) => (
              <tr key={d}>
                <th scope="row">{dia.format(new Date(`${d}T12:00`)).replace('.', '')}</th>
                {HORAS.map((h) => {
                  const quando = `${d}T${String(h).padStart(2, '0')}:00`
                  const estado = quando === meu ? 'seu' : agenda.livre(quando, agora) ? 'livre' : 'ocupado'
                  return <td key={h} className={estado}><span>{estado === 'seu' ? 'Você' : ''}</span><em>{estado}</em></td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="legenda"><i className="livre" /> livre <i className="ocupado" /> ocupado ou já passou <i className="seu" /> seu horário</p>
    </section>
  )
}
