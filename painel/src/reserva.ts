import type { Cor } from './corrente.ts'
import type { Pintor } from './vidro.ts'

const NS = 'http://www.w3.org/2000/svg'
const novo = (nome: string, attrs: Record<string, string | number>, pai: Element) => {
  const e = document.createElementNS(NS, nome)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
  pai.append(e)
  return e
}
const CORES: Record<Cor, string> = { 0: '#ff8a94', 1: '#ffc08a', 2: '#d8ccff', 3: '#a8776b' }

/** Sem WebGL: o mesmo tubo e as mesmas gotas em SVG. Um desfoque com corte junta o que se toca. */
export function pintorReserva(pai: HTMLElement): Pintor {
  const svg = novo('svg', { width: '100%', height: '100%' }, pai)
  svg.innerHTML = `<defs>
    <linearGradient id="parede" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".75"/><stop offset=".5" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>
    <filter id="junta" filterUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="5"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"/></filter></defs>`
  const vidro = novo('g', { fill: 'none', 'stroke-linecap': 'butt' }, svg)
  const liquido = novo('g', { filter: 'url(#junta)', 'stroke-linecap': 'round' }, svg)
  const luzes = novo('g', { fill: '#fff', opacity: 0.8 }, svg)
  let passado: Element | undefined

  return {
    medir({ m, contorno, total }) {
      vidro.replaceChildren(); liquido.replaceChildren()
      const camada = (cor: string, folga: number) => {
        novo('path', { d: contorno, stroke: cor, 'stroke-width': (m.tubo + folga) * 2 }, vidro)
        for (const n of m.nos) novo('circle', { cx: n.x, cy: n.y, r: m.bulbo + folga, fill: cor }, vidro)
      }
      camada('url(#parede)', 0)
      camada('#341039', -1.6)
      novo('path', { d: contorno, stroke: '#fff', 'stroke-opacity': 0.07, 'stroke-width': m.tubo * 0.9 }, vidro)
      passado = novo('path', { d: contorno, stroke: '#ff8a94', 'stroke-opacity': 0.3, 'stroke-width': (m.tubo - 1.6) * 2, 'stroke-dasharray': `0 ${total}` }, vidro)
    },
    pintar(tracos, molhado) {
      passado?.setAttribute('stroke-dasharray', `${Math.max(0, molhado)} 9999`)
      liquido.replaceChildren(); luzes.replaceChildren()
      for (const t of tracos) {
        const oca = t.cor === 2
        novo('path', { d: `M${t.cabeca.x} ${t.cabeca.y}L${t.cauda.x + 0.01} ${t.cauda.y}`, stroke: CORES[t.cor], 'stroke-width': t.rf * 2 }, liquido)
        novo('circle', { cx: t.cabeca.x, cy: t.cabeca.y, r: t.rc, fill: CORES[t.cor] }, liquido)
        if (oca) novo('circle', { cx: t.cabeca.x, cy: t.cabeca.y, r: t.rc - 3, fill: '#4b2456' }, luzes)
        if (t.rc > 7) novo('ellipse', { cx: -t.rc * 0.1, cy: -t.rc * 0.56, rx: t.rc * 0.34, ry: t.rc * 0.17, transform: `translate(${t.cabeca.x} ${t.cabeca.y}) rotate(-28)` }, luzes)
      }
    },
    sair() { svg.remove() },
  }
}
