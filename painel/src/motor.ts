import { Corrente, type Cena } from './corrente.ts'
import { pintorReserva } from './reserva.ts'
import type { Gota } from './simulacao.ts'
import { Trilha } from './trilha.ts'
import { pintorVidro, type Pintor } from './vidro.ts'

const centro = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

/** Liga a física ao desenho e à página. Acorda quando algo muda e dorme quando tudo para. */
export class Motor {
  readonly #tela: HTMLElement
  readonly #rotulo: HTMLElement
  readonly #corrente = new Corrente((g) => this.#achar(g))
  readonly #parado = matchMedia('(prefers-reduced-motion: reduce)')
  readonly #olho: ResizeObserver
  #pintor: Pintor
  #trilha: Trilha | undefined
  #gotas: readonly Gota[] = []
  #quadro = 0
  #antes = 0
  #molhado = 0
  #brilho = -200
  #convite: ReturnType<typeof setInterval> | undefined

  constructor(tela: HTMLElement, rotulo: HTMLElement) {
    this.#tela = tela
    this.#rotulo = rotulo
    this.#pintor = pintorVidro(tela, () => this.#trocar()) ?? pintorReserva(tela)
    this.#olho = new ResizeObserver(() => this.medir())
    this.#olho.observe(tela)
    for (const no of document.querySelectorAll('[data-no]')) this.#olho.observe(no.parentElement!)
    document.addEventListener('visibilitychange', this.#acordar)
    this.#parado.addEventListener('change', this.#acordar)
  }

  /** A placa de vídeo soltou o contexto: segue em SVG. */
  #trocar(): void {
    this.#pintor.sair()
    this.#pintor = pintorReserva(this.#tela)
    this.medir()
  }

  medir(): void {
    const area = this.#tela.getBoundingClientRect()
    const nos = [...document.querySelectorAll('[data-no]')].map((e) => e.getBoundingClientRect())
    if (nos.length < 5 || !area.width) return
    const c = nos.map((r) => { const p = centro(r); return { x: p.x - area.left, y: p.y - area.top } })
    const bulbo = nos[0]!.width / 2, tubo = bulbo * 0.58
    const reta = Math.abs(c[0]!.y - c[4]!.y) < 4
    const conversa = document.querySelector('[data-conversa]')!.getBoundingClientRect()
    this.#trilha = new Trilha({
      x0: reta ? 0 : conversa.right - area.left - 1, xR: reta ? area.width : c[2]!.x,
      y0: c[0]!.y, y1: reta ? c[0]!.y : c[4]!.y, raio: Math.min(76, (c[4]!.y - c[0]!.y) / 4 || 76), tubo, bulbo, nos: c,
    })
    this.#corrente.trilha = this.#trilha
    this.#pintor.medir(this.#trilha, area.width, area.height)
    for (const [nome, s] of [['valvula', this.#trilha.valvula], ['comporta', this.#trilha.comporta]] as const) {
      const p = this.#trilha.em(s)
      this.#tela.style.setProperty(`--${nome}`, `${p.x}px ${p.y}px`)
    }
    this.#tela.style.setProperty('--tubo', `${tubo}px`)
    this.#corrente.receber(this.#gotas, this.#corrente.cena)
    this.#acordar()
  }

  receber(gotas: readonly Gota[], cena: Cena): void {
    const nova = gotas.at(-1)?.em === 0 && gotas.at(-1)?.id !== this.#gotas.at(-1)?.id
    if (nova) { this.#molhado = 0; this.#brilho = -200 }
    this.#gotas = gotas
    this.#corrente.receber(gotas, cena)
    this.#acordar()
  }

  /** Um brilho percorre o tubo: mostra que há um caminho ali. Repete poucas vezes e dorme entre uma e outra. */
  abrir(): void {
    let vezes = 0
    const passar = () => {
      if (this.#gotas.length || ++vezes > 6) return clearInterval(this.#convite)
      if (this.#parado.matches || document.hidden) return
      this.#brilho = 0
      this.#corrente.cutucar()
      this.#acordar()
    }
    this.#convite = setInterval(passar, 6500)
    passar()
  }

  sair(): void {
    cancelAnimationFrame(this.#quadro)
    clearInterval(this.#convite)
    this.#olho.disconnect()
    document.removeEventListener('visibilitychange', this.#acordar)
    this.#parado.removeEventListener('change', this.#acordar)
    this.#pintor.sair()
  }

  #achar(g: Gota): { x: number; y: number } | undefined {
    const e = g.em === 'conversa' ? document.querySelector('.falas > :last-child') : document.querySelector(`[data-hora="${g.horario}"]`)
    if (!e) return
    const r = e.getBoundingClientRect(), area = this.#tela.getBoundingClientRect()
    const p = g.em === 'conversa' ? { x: r.left + Math.min(r.width, 120) / 2, y: r.bottom - 20 } : centro(r)
    // No celular a conversa fica embaixo: a resposta só cai.
    const t = this.#trilha
    return { x: g.em === 'conversa' && t && t.m.y0 === t.m.y1 ? t.em(t.paradas[4]!).x : p.x - area.left, y: p.y - area.top }
  }

  #acordar = (): void => {
    if (this.#quadro || document.hidden) return
    this.#antes = performance.now()
    this.#quadro = requestAnimationFrame(this.#andar)
  }

  #andar = (agora: number): void => {
    this.#quadro = 0
    const t = this.#trilha
    if (!t) return
    const dt = Math.min(Math.max(agora - this.#antes, 0) / 1000, 0.6) // Quadro atrasado anda o tempo todo que perdeu.
    this.#antes = agora
    const { ate } = this.#corrente.cena
    const meta = ate < 0 ? 0 : ate === 4 ? t.total : t.paradas[ate]!
    let mexe = false
    if (this.#parado.matches) { this.#corrente.saltar(); this.#molhado = meta; this.#brilho = -200 }
    else {
      mexe = this.#corrente.andar(dt)
      this.#molhado += (meta - this.#molhado) * (1 - Math.exp(-dt * 7))
      if (Math.abs(meta - this.#molhado) > 0.5) mexe = true
      if (this.#brilho > -200) { this.#brilho += dt * 1500; mexe = true; if (this.#brilho > t.total + 200) this.#brilho = -200 }
    }
    this.#pintor.pintar(this.#corrente.tracos(), this.#molhado, this.#brilho)
    const f = this.#corrente.falsa()
    this.#rotulo.style.opacity = f ? String(1 - f.some ** 3) : '0'
    if (f) this.#rotulo.style.translate = `${f.x}px ${f.y}px`
    if ((mexe || !dt) && !document.hidden) this.#quadro = requestAnimationFrame(this.#andar)
  }
}
