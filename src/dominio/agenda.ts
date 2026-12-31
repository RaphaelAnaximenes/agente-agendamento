export type Horario = string // "2026-03-10T14:00", sempre no fuso da agenda

export type Regras = {
  readonly inicio: number
  readonly fim: number
  /** 0 = domingo, 6 = sábado */
  readonly dias: readonly number[]
  readonly antecedenciaMin: number
}

export const REGRAS_PADRAO: Regras = { inicio: 9, fim: 18, dias: [1, 2, 3, 4, 5], antecedenciaMin: 120 }

const ms = (h: Horario) => Date.parse(`${h}:00Z`)
const deMs = (n: number): Horario => new Date(n).toISOString().slice(0, 16)

export class Agenda {
  readonly #ocupados = new Map<Horario, string>()
  readonly #regras: Regras
  constructor(regras: Regras = REGRAS_PADRAO) { this.#regras = regras }

  livre(h: Horario, agora: Horario): boolean {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(h) || Number.isNaN(ms(h)) || deMs(ms(h)) !== h) return false
    const d = new Date(ms(h))
    const { inicio, fim, dias, antecedenciaMin } = this.#regras
    return dias.includes(d.getUTCDay()) && d.getUTCHours() >= inicio && d.getUTCHours() < fim
      && ms(h) - ms(agora) >= antecedenciaMin * 60_000 && !this.#ocupados.has(h)
  }

  proximos(agora: Horario, quantos = 3): Horario[] {
    const achados: Horario[] = []
    let t = Math.ceil(ms(agora) / 3_600_000) * 3_600_000
    for (let i = 0; i < 24 * 30 && achados.length < quantos; i++, t += 3_600_000) {
      if (this.livre(deMs(t), agora)) achados.push(deMs(t))
    }
    return achados
  }

  /** Cada contato tem um horário só: remarcar libera o anterior. */
  reservar(h: Horario, contato: string, agora: Horario): boolean {
    if (this.de(contato) === h) return true
    if (!this.livre(h, agora)) return false
    this.cancelar(contato)
    this.#ocupados.set(h, contato)
    return true
  }

  cancelar(contato: string): Horario | undefined {
    const h = this.de(contato)
    if (h) this.#ocupados.delete(h)
    return h
  }

  de(contato: string): Horario | undefined {
    return [...this.#ocupados].find(([, c]) => c === contato)?.[0]
  }
}

export const porExtenso = (h: Horario) => `${h.slice(8, 10)}/${h.slice(5, 7)} às ${Number(h.slice(11, 13))}h`
