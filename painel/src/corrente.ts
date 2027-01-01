import type { Gota } from './simulacao.ts'
import type { Ponto, Trilha } from './trilha.ts'

/** 0 pedido, 1 equipe ou espera, 2 horário inventado, 3 parada de vez. */
export type Cor = 0 | 1 | 2 | 3
/** Uma gota desenhável: cabeça, meio e cauda. Esticada vira fio, parada vira bola. */
export type Traco = { cabeca: Ponto; meio: Ponto; cauda: Ponto; rc: number; rf: number; cor: Cor }
export type Cena = { valvula: boolean; comporta: boolean; /** até que parada o caminho foi percorrido */ ate: number; letras: number; pronta: boolean }

type Corpo = {
  gota: Gota
  s: number; v: number; sm: number; vm: number; sf: number; vf: number
  /** inchaço: o líquido treme quando freia ou bate */
  b: number; vb: number
  solta?: { x: number; y: number; vx: number; vy: number; alvo: Ponto | undefined; vida: number; dura: number; de: Ponto }
  /** quanto falta para o ralo engolir */
  resta: number
  fim?: true | undefined
}
type Destino = (g: Gota) => Ponto | undefined

const CORES: Record<NonNullable<Gota['tom']>, Cor> = { equipe: 1, falsa: 2, presa: 3 }
const PASSO = 1 / 120
const mola = (x: number, v: number, alvo: number, w: number, z: number) => v + (w * w * (alvo - x) - 2 * z * w * v) * PASSO

/** A física. Não conhece React nem WebGL: recebe as gotas da simulação e diz onde cada uma está. */
export class Corrente {
  trilha: Trilha | undefined
  cena: Cena = { valvula: false, comporta: false, ate: -1, letras: 0, pronta: true }
  readonly #corpos = new Map<string, Corpo>()
  readonly #residuo = [0, 0, 0, 0, 0]
  readonly #destino: Destino
  #boca = 0
  #gotas: readonly Gota[] = []
  #sobra = 0

  constructor(destino: Destino) { this.#destino = destino }

  receber(gotas: readonly Gota[], cena: Cena): void {
    const t = this.trilha
    this.#gotas = gotas
    this.cena = cena
    if (!t) return
    for (const g of gotas) {
      const c = this.#corpos.get(g.id)
      if (!c) this.#nascer(g, t)
      else if (c.gota !== g) {
        const antes = c.gota
        c.gota = g
        if (antes.em !== g.em && typeof g.em === 'string') this.#soltar(c, t)
      }
    }
    const vivas = new Set(gotas.map((g) => g.id))
    for (const id of this.#corpos.keys()) if (!vivas.has(id)) this.#corpos.delete(id)
  }

  #nascer(g: Gota, t: Trilha): void {
    const mae = g.de ? this.#corpos.get(g.de) : undefined
    const irmas = [...this.#corpos.values()].filter((c) => g.de && c.gota.de === g.de).length
    const s = mae ? mae.s - irmas * t.m.tubo * 0.5 : typeof g.em === 'number' && g.em > 0 ? t.paradas[g.em]! : this.#inicio(t)
    const c: Corpo = { gota: g, s, v: mae?.v ?? 0, sm: s, vm: 0, sf: mae ? mae.sf : s, vf: 0, b: mae ? 0.5 : 0, vb: 0, resta: 1 }
    if (typeof g.em === 'string') {
      c.s = c.sm = c.sf = t.paradas[2]! // Só as regras mexem na agenda.
      this.#soltar(c, t)
    } else if (g.em === 0) this.#boca = 0 // A gota que pendia na boca virou esta mensagem.
    this.#corpos.set(g.id, c)
  }

  #inicio(t: Trilha) { return t.m.tubo * 0.45 }

  #soltar(c: Corpo, t: Trilha): void {
    const { em } = c.gota
    if (em === 'ralo') return // Some onde está, sem sair do tubo.
    // Num computador lento a gota pode estar atrasada. Ela cai de onde o fato aconteceu, não de onde o desenho parou.
    if (em === 'queda') c.s = t.comporta - t.m.tubo
    if (em === 'conversa') c.s = t.paradas[4]!
    const casa = this.#destino(c.gota)
    const p = em === 'devolve' ? casa : t.em(c.s)
    const alvo = em === 'devolve' ? t.em(t.paradas[2]!) : em === 'queda' ? undefined : casa
    if (!p || (!alvo && em !== 'queda')) { c.fim = true; return }
    c.solta = { ...p, de: p, alvo, vida: 0, dura: em === 'queda' ? 1.3 : 0.48, vx: em === 'queda' ? -130 : 0, vy: em === 'queda' ? -170 : 0 }
  }

  /** Anda o tempo. Devolve falso quando tudo parou e a tela pode dormir. */
  andar(dt: number): boolean {
    const t = this.trilha
    if (!t) return false
    this.#sobra = this.#sobra + dt
    let mexe = false
    if (this.#sobra < PASSO) return true // Quadro curto demais para saber.
    while (this.#sobra >= PASSO) { this.#sobra -= PASSO; mexe = this.#passo(t) || mexe }
    return mexe
  }

  #alvo(g: Gota, t: Trilha): number {
    if (g.em !== 3) return t.paradas[g.em as number]!
    // Quem espera faz fila de verdade, uma atrás da outra.
    const lugar = this.#gotas.filter((x) => x.em === 3 || x.em === 4).findIndex((x) => x.id === g.id)
    return Math.max(t.paradas[3]! - lugar * t.m.tubo * 1.75, t.paradas[2]! + t.m.bulbo * 2)
  }

  #passo(t: Trilha): boolean {
    let mexe = false
    const { cena } = this
    const raio = t.m.tubo * 0.84
    for (const c of this.#corpos.values()) {
      if (c.fim) continue
      const antes = [c.s, c.sm, c.sf, c.b]
      if (c.solta) {
        const l = c.solta
        l.vida += PASSO
        mexe = true
        if (l.vida >= l.dura) { c.fim = true; continue }
        if (l.alvo) {
          const k = l.vida / l.dura, e = k * k * (3 - 2 * k)
          const arco = Math.sin(k * Math.PI) * -26
          l.vx = l.de.x + (l.alvo.x - l.de.x) * e - l.x; l.vy = l.de.y + (l.alvo.y - l.de.y) * e + arco - l.y
          l.x += l.vx; l.y += l.vy
        } else { l.vy += 560 * PASSO; l.x += l.vx * PASSO; l.y += l.vy * PASSO }
        continue
      }
      if (c.gota.em === 'ralo') {
        c.sm = c.sf = c.s += (t.paradas[0]! - c.s) * 0.1
        c.resta -= PASSO * 2.2
        c.fim = c.resta <= 0 || undefined
        mexe = true
        continue
      }
      const alvo = this.#alvo(c.gota, t)
      const v0 = c.v
      c.v = mola(c.s, c.v, alvo, 10.5, 0.82)
      c.s += c.v * PASSO
      // Bater: a cabeça para na placa, o resto do corpo ainda vem.
      for (const [fechada, lugar] of [[cena.valvula, t.valvula], [cena.comporta && c.gota.tom === 'falsa', t.comporta]] as const) {
        const limite = lugar - raio - 5
        if (fechada && c.s > limite && c.s < lugar + raio && c.v > 0) {
          c.s = limite
          if (c.v > 120) c.vb += Math.min(c.v / 60, 16)
          c.v *= -0.46
        }
      }
      c.vb += (Math.abs(v0) - Math.abs(c.v)) * 0.012 // Freou: incha. Arrancou: afina.
      c.vb = mola(c.b, c.vb, 0, 17, 0.24); c.b += c.vb * PASSO
      c.vm = mola(c.sm, c.vm, c.s, 34, 0.9); c.sm += c.vm * PASSO
      c.vf = mola(c.sf, c.vf, c.s, 19, 0.86); c.sf += c.vf * PASSO
      const max = t.m.tubo * 4.2
      c.sf = Math.max(c.s - max, Math.min(c.s + max, c.sf))
      c.sm = (c.sm + (c.s + c.sf) / 2) / 2
      if (Math.abs(c.s - antes[0]!) + Math.abs(c.sf - antes[2]!) > 0.004 || Math.abs(c.b - antes[3]!) > 0.0006) mexe = true
    }
    for (let i = 0; i < 5; i++) {
      const alvo = i <= cena.ate ? 1 : 0, d = alvo - this.#residuo[i]!
      if (Math.abs(d) > 0.005) { this.#residuo[i]! += d * 0.06; mexe = true }
    }
    const incha = cena.pronta ? 0.72 + Math.min(cena.letras, 30) / 30 * 0.5 : 0, d = incha - this.#boca
    if (Math.abs(d) > 0.004) { this.#boca += d * 0.05; mexe = true }
    return mexe
  }

  /** A gota que espera na boca estremece, para chamar a pessoa. */
  cutucar(): void { this.#boca *= 1.4 }

  /** Movimento reduzido: tudo já no lugar final. */
  saltar(): void {
    const t = this.trilha
    if (!t) return
    for (const c of this.#corpos.values()) {
      if (typeof c.gota.em === 'string') { c.fim = true; continue }
      const barrada = c.gota.em === 2 && c.gota.tom === 'falsa' ? t.comporta : c.gota.em === 4 && this.cena.valvula ? t.valvula : undefined
      c.s = c.sm = c.sf = barrada === undefined ? this.#alvo(c.gota, t) : barrada - t.m.tubo
      c.v = c.vm = c.vf = c.b = c.vb = 0
    }
    this.#residuo.forEach((_, i) => { this.#residuo[i] = i <= this.cena.ate ? 1 : 0 })
    this.#boca = this.cena.pronta ? 0.72 : 0
  }

  /** Onde está o horário inventado, para o texto andar junto. */
  falsa(): { x: number; y: number; some: number } | undefined {
    const c = [...this.#corpos.values()].find((x) => x.gota.tom === 'falsa' && !x.fim)
    if (!c || !this.trilha) return
    return c.solta ? { x: c.solta.x, y: c.solta.y, some: c.solta.vida / c.solta.dura } : { ...this.trilha.em(c.s), some: 0 }
  }

  tracos(): Traco[] {
    const t = this.trilha
    if (!t) return []
    const { tubo, bulbo } = t.m
    const lista: Traco[] = []
    const bola = (p: Ponto, r: number, cor: Cor) => { if (r > 0.6) lista.push({ cabeca: p, meio: p, cauda: p, rc: r, rf: r, cor }) }
    // Um resto fica em cada parada por onde passou: mostra o caminho e puxa o fio quando a gota sai.
    this.#residuo.forEach((v, i) => bola(t.em(t.paradas[i]!), tubo * 0.36 * v, 0))
    for (const c of this.#corpos.values()) {
      if (c.fim) continue
      const cor = c.gota.tom ? CORES[c.gota.tom] : 0
      if (c.solta) {
        const k = c.solta.vida / c.solta.dura
        const r = tubo * (c.gota.em === 'agenda' || c.gota.em === 'devolve' ? 0.5 : 0.9) * (c.solta.alvo ? 1 - k * 0.35 : 1 - k * k)
        const rastro = c.solta.alvo ? 3 : PASSO * 4
        const p = { x: c.solta.x, y: c.solta.y }, f = { x: p.x - c.solta.vx * rastro, y: p.y - c.solta.vy * rastro }
        lista.push({ cabeca: p, meio: { x: (p.x + f.x) / 2, y: (p.y + f.y) / 2 }, cauda: f, rc: r, rf: r * 0.5, cor })
        continue
      }
      if (c.gota.em === 'ralo') { bola(t.em(c.s), bulbo * 0.8 * c.resta, cor); continue }
      const estica = Math.min(1, Math.abs(c.s - c.sf) / (tubo * 4.2))
      const cheio = tubo * 0.84 + (bulbo * 0.8 - tubo * 0.84) * t.folga(c.s)
      const incha = 1 + Math.max(-0.22, Math.min(0.24, c.b * 0.3))
      const rc = Math.min(cheio * (1 - estica * 0.16) * incha, tubo * 0.9 + (bulbo - tubo) * t.folga(c.s) * 0.96)
      lista.push({ cabeca: t.em(c.s), meio: t.em(c.sm), cauda: t.em(c.sf), rc, rf: rc * (1 - estica * 0.62), cor })
    }
    bola(t.em(this.#inicio(t)), tubo * this.#boca, 0)
    return lista
  }
}
