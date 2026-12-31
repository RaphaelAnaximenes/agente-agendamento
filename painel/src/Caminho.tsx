import { motion, useReducedMotion } from 'motion/react'
import { ETAPAS, type Etapa } from './simulacao.ts'

const X = (i: number) => 10 + i * 20 // centro de cada coluna, em % da largura

/** A mensagem é uma gota. O filtro junta a gota com cada parada quando elas se tocam. */
export function Caminho({ etapas }: { etapas: readonly Etapa[] }) {
  const parado = useReducedMotion()
  const atual = etapas.length - 1
  return (
    <section className="caminho vidro" aria-label="Caminho da mensagem">
      <div className="tubo" aria-hidden="true">
        <svg width="0" height="0"><filter id="gota"><feGaussianBlur stdDeviation="9" /><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10" /></filter></svg>
        <div className="liquido">
          <motion.i className="rastro" animate={{ width: atual < 0 ? '0%' : `${X(atual) - X(0)}%` }} transition={parado ? { duration: 0 } : { type: 'spring', stiffness: 90, damping: 18 }} />
          {ETAPAS.map((e, i) => <i key={e} className={i <= atual ? 'parada cheia' : 'parada'} style={{ left: `${X(i)}%` }} />)}
          {atual >= 0 && <motion.i className="gota" initial={{ left: `${X(0)}%`, scale: 0 }} animate={{ left: `${X(atual)}%`, scale: 1 }} transition={parado ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 15 }} />}
        </div>
      </div>
      <ol aria-live="polite">
        {ETAPAS.map((nome, i) => (
          <li key={nome} className={etapas[i]?.tom} data-feita={!!etapas[i] || undefined}>
            <h3>{nome}</h3>
            <p>{etapas[i]?.texto ?? (i < atual ? 'Não precisou' : '')}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
