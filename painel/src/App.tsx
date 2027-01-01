import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { porExtenso, REGRAS_PADRAO } from '../../src/dominio/agenda.ts'
import { Circuito } from './Circuito.tsx'
import { Simulacao } from './simulacao.ts'

const simulacao = new Simulacao()
const HORAS = Array.from({ length: REGRAS_PADRAO.fim - REGRAS_PADRAO.inicio }, (_, i) => REGRAS_PADRAO.inicio + i)
const LIDOS = { livre: 'livre', ocupado: 'ocupado', passou: 'não dá mais tempo', seu: 'seu horário' }
const dia = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit' })

export function App() {
  useSyncExternalStore(simulacao.ouvir, simulacao.foto)
  const [texto, setTexto] = useState('')
  const enviar = (t: string) => { if (t.trim()) { void simulacao.enviar(t.trim().slice(0, 300)); setTexto('') } }
  return (
    <MotionConfig reducedMotion="user">
      <main>
        <Conversa texto={texto} escrever={setTexto} enviar={enviar} />
        <Circuito simulacao={simulacao} letras={texto.length} />
        <Semana enviar={enviar} />
      </main>
    </MotionConfig>
  )
}

function Conversa({ texto, escrever, enviar }: { texto: string; escrever: (t: string) => void; enviar: (t: string) => void }) {
  const fim = useRef<HTMLDivElement>(null)
  const parado = useReducedMotion()
  const { falas, comPessoa, meu, ocupada, respondendo, paradas, retidas, ofertas, falhas } = simulacao
  const parou = paradas.some((t) => t.tipo === 'mensagem')
  useEffect(() => { fim.current?.scrollTo({ top: fim.current.scrollHeight, behavior: parado ? 'auto' : 'smooth' }) }, [falas.length, ocupada, retidas, parou, comPessoa, parado])
  const inicio = !falas.length
  const sugestoes = inicio ? ['Quero marcar um horário', 'Falar com uma pessoa'] : ofertas.length ? ofertas.map((_, i) => String(i + 1)) : meu ? ['Remarcar', 'Cancelar', 'Falar com uma pessoa'] : ['Quero marcar um horário', 'Falar com uma pessoa']

  return (
    <section className="conversa vidro" aria-label="Conversa" data-conversa>
      <h1>Marque um horário por mensagem</h1>
      <div className="falas" ref={fim} role="log" tabIndex={0} aria-label="Mensagens">
        {inicio && <p className="vazio">Mande uma mensagem e acompanhe o caminho dela até virar resposta.</p>}
        <AnimatePresence initial={false}>
          {falas.map((f) => (
            <motion.p key={f.chave} className={f.de} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 24, delay: f.de === 'voce' ? 0 : 0.2 }}>{f.texto}</motion.p>
          ))}
        </AnimatePresence>
        {retidas > 0 ? (
          <div className="retida">
            <p>{falhas.canal ? 'A resposta está guardada. Religue a entrega para ela sair.' : 'Entrega religada. A resposta está saindo.'}</p>
            {falhas.canal && <button onClick={() => simulacao.alternar('canal')}>Religar a entrega</button>}
          </div>
        ) : parou ? (
          <div className="retida">
            <p>A resposta parou depois de 5 tentativas. Ela não se perdeu.</p>
            <button onClick={() => { if (falhas.canal) simulacao.alternar('canal'); simulacao.reabrir() }}>{falhas.canal ? 'Religar e tentar de novo' : 'Tentar de novo'}</button>
          </div>
        ) : respondendo && <p className="agente digitando" aria-label="O agente está respondendo"><i /><i /><i /></p>}
      </div>
      {comPessoa && <div className="faixa"><span>A equipe assumiu a conversa.</span><button onClick={() => simulacao.devolver()}>Devolver ao agente</button></div>}
      <div className={`sugestoes${inicio ? ' inicio' : ''}`}>{sugestoes.map((s, i) => <button key={s} aria-label={ofertas[i] && `Escolher ${porExtenso(ofertas[i])}`} onClick={() => enviar(s)}>{s}</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); enviar(texto) }}>
        <input value={texto} onChange={(e) => escrever(e.target.value)} placeholder="Mensagem" aria-label="Mensagem" maxLength={300} enterKeyHint="send" autoComplete="off" />
        <button aria-label="Enviar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg></button>
      </form>
    </section>
  )
}

function Semana({ enviar }: { enviar: (t: string) => void }) {
  const { ofertas, ocupada } = simulacao
  const agora = simulacao.agora()
  return (
    <section className="semana" aria-label="Agenda">
      <table>
        <thead><tr><td />{HORAS.map((h) => <th key={h} scope="col">{h}h</th>)}</tr></thead>
        <tbody>
          {simulacao.dias().map((d) => {
            const estados = HORAS.map((h) => simulacao.estado(`${d}T${String(h).padStart(2, '0')}:00`, agora))
            return (
              <tr key={d}>
                <th scope="row">{dia.format(new Date(`${d}T12:00`)).replace('.', '').replace(',', '')}</th>
                {estados.map((e, i) => {
                  const quando = `${d}T${String(HORAS[i]).padStart(2, '0')}:00`
                  const n = e === 'livre' ? ofertas.indexOf(quando) + 1 : 0
                  // Horas seguidas no mesmo estado viram uma faixa só.
                  const pontas = `${estados[i - 1] === e ? '' : ' abre'}${estados[i + 1] === e ? '' : ' fecha'}`
                  return (
                    <td key={quando} data-hora={quando} className={e + pontas}>
                      {n ? <button disabled={ocupada} aria-label={`Escolher ${porExtenso(quando)}`} onClick={() => enviar(String(n))}>{n}</button> : <><span aria-hidden="true">{e === 'seu' ? 'Você' : ''}</span><em>{LIDOS[e]}</em></>}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="legenda"><i className="livre" />Livre<i className="ocupado" />Ocupado{ofertas.length > 0 && <><i className="oferta" />Oferecido, toque para escolher</>}</p>
    </section>
  )
}
