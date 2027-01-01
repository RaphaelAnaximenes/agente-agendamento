import { useEffect, useRef, type ReactNode } from 'react'
import { Motor } from './motor.ts'
import { ETAPAS, type Falha, type Simulacao } from './simulacao.ts'

/** No celular o nome encolhe; a parte que some continua lida em voz alta. */
const CURTOS: readonly [string, string][] = [['Chegou', ''], ['Entende', ' o pedido'], ['Regras', ' decidem'], ['Guarda', ' na fila'], ['Entrega', '']]

const EFEITOS: Record<Falha, [string, string]> = {
  modelo: ['Derrubar o modelo', 'A conversa passa para uma pessoa da equipe.'],
  inventa: ['Fazer o modelo inventar', 'Ele pede 3 da manhã. As regras recusam.'],
  canal: ['Cortar a entrega', 'A resposta espera na fila e sai quando você religa.'],
}

/** O caminho da mensagem: sai da conversa, passa pelas cinco paradas e volta. Cada falha mora na peça que ela quebra. */
export function Circuito({ simulacao, letras }: { simulacao: Simulacao; letras: number }) {
  const tela = useRef<HTMLDivElement>(null)
  const rotulo = useRef<HTMLElement>(null)
  const motor = useRef<Motor>(undefined)
  const { etapas, gotas, falhas, espera, ocupada } = simulacao
  // Até onde o caminho foi percorrido sem buraco. A fila pode ter algo de antes, e isso não é caminho.
  const buraco = ETAPAS.findIndex((_, i) => !etapas[i])
  const ate = buraco < 0 ? 4 : buraco - 1
  const comporta = gotas.some((g) => g.tom === 'falsa' && (g.em === 2 || g.em === 'queda')) && etapas[3] === undefined
  const quebrada = (['canal', 'inventa', 'modelo'] as const).find((f) => falhas[f])
  const agora = etapas[3]?.tom === 'espera' && ate < 3 && !ocupada ? 3 : ate

  useEffect(() => {
    const m = (motor.current = new Motor(tela.current!, rotulo.current!))
    m.medir()
    m.abrir()
    // A fonte muda a altura das peças.
    void document.fonts.ready.then(() => m.medir())
    return () => m.sair()
  }, [])
  useEffect(() => motor.current?.receber(gotas, { valvula: falhas.canal, comporta, ate, letras, pronta: !ocupada }), [gotas, falhas.canal, comporta, ate, letras, ocupada])

  const peca = (i: 0 | 1 | 2 | 3 | 4, filhos?: ReactNode) => (
    <li className={`p${i}`} data-tom={etapas[i]?.tom} data-agora={i === agora || undefined}>
      <div className="peca">
        <span className="no" data-no={i}>{i === 3 && espera && falhas.canal && <i key={espera.ate} className="anel" style={{ animationDuration: `${espera.ms}ms` }} />}</span>
        <div>
          <h3 aria-label={ETAPAS[i]}>{CURTOS[i]![0]}<span>{CURTOS[i]![1]}</span></h3>
          <p>{etapas[i]?.texto}</p>
        </div>
      </div>
      {filhos && <div className="falhas">{filhos}</div>}
    </li>
  )
  const chave = (f: Falha) => (
    <label className={`falha ${f}`}>
      <input type="checkbox" role="switch" checked={falhas[f]} onChange={() => simulacao.alternar(f)} />
      <b>{EFEITOS[f][0]}</b><small>{EFEITOS[f][1]}</small>
    </label>
  )

  return (
    <section className="circuito" aria-label="Caminho da mensagem">
      <div className="tela" ref={tela} aria-hidden="true">
        <i className="placa valvula" data-fechada={falhas.canal || undefined} />
        <i className="placa comporta" data-fechada={comporta || undefined} />
        <b className="rotulo" ref={rotulo}>3h</b>
      </div>
      <h2 className="convite">Quebre uma peça e veja se a resposta ainda chega</h2>
      <ol>
        {peca(0, (
          <button className="falha repetir" disabled={!simulacao.podeRepetir || ocupada} onClick={() => simulacao.repetir()}>
            <i className="duas" /><b>Repetir a mensagem</b><small>{simulacao.podeRepetir ? 'O aviso chega duas vezes. Só a primeira conta.' : 'Envie uma mensagem primeiro.'}</small>
          </button>
        ))}
        {peca(1, <>{chave('modelo')}{chave('inventa')}</>)}
        {peca(2)}
        {peca(3)}
        {peca(4, chave('canal'))}
      </ol>
      <p className="agora" role="status" data-tom={etapas[agora]?.tom}>{quebrada && !ocupada && !gotas.some((g) => g.em === 3) ? <b>{EFEITOS[quebrada][1]}</b> : agora >= 0 ? <><b>{ETAPAS[agora]}.</b> {etapas[agora]?.texto}</> : 'Quebre uma peça e veja se a resposta ainda chega.'}</p>
    </section>
  )
}
