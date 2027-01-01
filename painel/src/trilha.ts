/** O desenho do tubo: um U deitado que sai da conversa e volta, ou uma reta quando a tela é estreita. */
export type Medidas = {
  /** boca do tubo, fundo do U, altura da ida e da volta */
  x0: number; xR: number; y0: number; y1: number; raio: number
  tubo: number; bulbo: number
  /** centro de cada parada */
  nos: readonly { x: number; y: number }[]
}
export type Ponto = { x: number; y: number }

export class Trilha {
  readonly m: Medidas
  readonly total: number
  /** Distância de cada parada desde a boca. */
  readonly paradas: readonly number[]
  readonly valvula: number
  readonly comporta: number
  readonly #reta: boolean
  readonly #ida: number
  readonly #arco: number
  readonly #lado: number

  constructor(m: Medidas) {
    this.m = m
    this.#reta = m.y0 === m.y1
    this.#ida = m.xR - m.raio - m.x0
    this.#arco = (Math.PI / 2) * m.raio
    this.#lado = (m.y1 - m.y0) / 2 - m.raio
    this.total = this.#reta ? m.xR - m.x0 : 2 * (this.#ida + this.#arco + this.#lado)
    this.paradas = m.nos.map((n, i) => this.#reta || i < 2 ? n.x - m.x0 : i === 2 ? this.#ida + this.#arco + n.y - m.y0 - m.raio : this.total - (n.x - m.x0))
    const antes = m.bulbo + m.tubo * 0.9
    this.valvula = this.paradas[4]! - antes
    this.comporta = this.paradas[2]! - antes
  }

  em(s: number): Ponto {
    const { m } = this
    if (this.#reta) return { x: m.x0 + s, y: m.y0 }
    const volta = s > this.total / 2
    const d = volta ? this.total - s : s // A volta é o espelho da ida.
    let x: number, y: number
    if (d <= this.#ida) { x = m.x0 + d; y = 0 }
    else if (d < this.#ida + this.#arco) {
      const a = (d - this.#ida) / m.raio
      x = m.xR - m.raio + Math.sin(a) * m.raio
      y = m.raio - Math.cos(a) * m.raio
    } else { x = m.xR; y = m.raio + d - this.#ida - this.#arco }
    return { x, y: volta ? m.y1 - y : m.y0 + y }
  }

  /** 1 dentro de uma parada, 0 no meio do tubo. */
  folga(s: number): number {
    const perto = Math.min(...this.paradas.map((p) => Math.abs(p - s)))
    const t = Math.max(0, 1 - perto / (this.m.bulbo * 1.35))
    return t * t * (3 - 2 * t)
  }

  /** Contorno em SVG, para quando não há WebGL. */
  get contorno(): string {
    const { x0, xR, y0, y1, raio: r } = this.m
    return this.#reta ? `M${x0} ${y0}H${xR}` : `M${x0} ${y0}H${xR - r}A${r} ${r} 0 0 1 ${xR} ${y0 + r}V${y1 - r}A${r} ${r} 0 0 1 ${xR - r} ${y1}H${x0}`
  }
}
