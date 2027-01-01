import { Agente } from '../../src/aplicacao/agente.ts'
import { Fila, type Linha } from '../../src/aplicacao/fila.ts'
import type { Intencao, Tarefa } from '../../src/aplicacao/portas.ts'
import { Agenda, porExtenso, REGRAS_PADRAO, type Horario } from '../../src/dominio/agenda.ts'
import { InterpreteRegras } from '../../src/infra/interprete-regras.ts'

export type Falha = 'canal' | 'modelo' | 'inventa'
export type Fala = { chave: string; de: 'voce' | 'agente' | 'aviso'; texto: string }
/** Uma parada por etapa: chegou, modelo, regras, fila, entrega. */
export type Etapa = { texto: string; tom?: 'espera' | 'barrado' }
/** De 0 a 4, a parada do circuito. Os outros são saídas: a gota vai até lá e some. */
export type Lugar = 0 | 1 | 2 | 3 | 4 | 'conversa' | 'agenda' | 'devolve' | 'queda' | 'ralo'
/** O desenho só mostra isto. Cada gota existe porque algo aconteceu de verdade no agente ou na fila. */
export type Gota = { id: string; em: Lugar; tom?: 'falsa' | 'equipe' | 'presa'; /** nasce onde esta outra está */ de?: string; horario?: Horario }
export type EstadoHora = 'livre' | 'ocupado' | 'passou' | 'seu'

const VOCE = 'voce'
export const ETAPAS = ['Chegou', 'Entende o pedido', 'Regras decidem', 'Guarda na fila', 'Entrega'] as const

const INTENCOES: Record<Intencao['tipo'], string> = {
  agendar: 'Quer marcar', ver_horarios: 'Quer ver horários', cancelar: 'Quer cancelar', pessoa: 'Quer uma pessoa', nao_entendi: 'Não entendeu',
}

const horario = (d: Date): Horario => {
  const n = (v: number) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}:${n(d.getMinutes())}`
}

/** Liga o agente de verdade a um canal e a um modelo que a pessoa pode derrubar. Nenhuma regra mora aqui. */
export class Simulacao {
  falas: Fala[] = []
  etapas: Etapa[] = []
  gotas: Gota[] = []
  /** Horários da última resposta entregue, na ordem em que foram numerados. */
  ofertas: Horario[] = []
  /** Intervalo até a próxima tentativa de entrega. */
  espera: { ms: number; ate: number } | undefined
  /** Horário da pessoa como a tela mostra: muda quando a decisão aparece, não antes. */
  meu: Horario | undefined
  ocupada = false
  /** O agente está preparando uma resposta. Repetida ou com a equipe, não está. */
  respondendo = false
  comPessoa = false
  versao = 0
  readonly falhas: Record<Falha, boolean> = { canal: false, modelo: false, inventa: false }
  readonly agenda = new Agenda()
  readonly #fila = new Fila()
  readonly #agente: Agente
  readonly #ouvintes = new Set<() => void>()
  readonly #pausa: number
  readonly #relogio: () => Date
  readonly #listas = new Map<string, Horario[]>()
  #ultima: { id: string; texto: string } | undefined
  #novas: readonly Readonly<Linha>[] = []
  #vez: Promise<void> = Promise.resolve()
  #saida: Promise<void> = Promise.resolve()
  #alarme: ReturnType<typeof setTimeout> | undefined
  #gota = ''
  #n = 0

  constructor(pausa = 620, relogio: () => Date = () => new Date()) {
    this.#pausa = pausa
    this.#relogio = relogio
    const regras = new InterpreteRegras()
    this.#agente = new Agente(this.agenda, {
      interpretar: async (texto, contexto) => {
        this.#mover(this.#gota, 1)
        this.#parar(1, { texto: 'Lendo' })
        await this.#esperar()
        if (this.falhas.modelo) {
          this.#mover(this.#gota, 1, 'equipe')
          this.#parar(1, { texto: 'Fora do ar', tom: 'barrado' })
          throw new Error('modelo fora do ar')
        }
        const inventou = this.falhas.inventa
        const i: Intencao = inventou ? { tipo: 'agendar', horario: `${this.dias()[0]}T03:00` } : await regras.interpretar(texto, contexto)
        if (inventou) this.#mover(this.#gota, 1, 'falsa')
        this.#parar(1, { texto: i.tipo === 'agendar' ? `${INTENCOES.agendar} ${porExtenso(i.horario)}` : INTENCOES[i.tipo], ...(inventou && { tom: 'barrado' }) })
        return i
      },
    }, this.#fila)
    const agora = this.agora()
    // Alguns horários já tomados, para a semana não nascer vazia.
    for (const [i, h] of this.agenda.proximos(agora, 40).entries()) if (i % 5 === 1 || i % 7 === 3) this.agenda.reservar(h, `outra-${i}`, agora)
  }

  agora(): Horario { return horario(this.#relogio()) }

  /** Os próximos cinco dias de atendimento. */
  dias(): string[] {
    const lista: string[] = []
    for (const d = this.#relogio(); lista.length < 5; d.setDate(d.getDate() + 1)) if (d.getDay() % 6) lista.push(horario(d).slice(0, 10))
    return lista
  }

  estado(h: Horario, agora: Horario): EstadoHora {
    if (h === this.meu) return 'seu'
    if (h === this.agenda.de(VOCE) || this.agenda.livre(h, agora)) return 'livre'
    return Date.parse(h) - Date.parse(agora) < REGRAS_PADRAO.antecedenciaMin * 60_000 ? 'passou' : 'ocupado'
  }

  get podeRepetir(): boolean { return !!this.#ultima }
  get paradas(): Tarefa[] { return this.#fila.em('morta') }
  get esperando(): number { return this.#fila.em('pendente').length }
  /** Respostas que a pessoa ainda não recebeu porque a entrega falhou. */
  get retidas(): number { return this.#fila.linhas.filter((l) => l.estado === 'pendente' && l.tentativas && l.tarefa.tipo === 'mensagem').length }

  ouvir = (f: () => void): (() => void) => { this.#ouvintes.add(f); return () => this.#ouvintes.delete(f) }
  foto = (): number => this.versao

  enviar(texto: string): Promise<void> {
    const m = { id: `m${++this.#n}`, texto }
    this.#ultima = m
    this.falas = [...this.falas, { chave: m.id, de: 'voce', texto }]
    return this.#entrar(m, false)
  }

  /** O mesmo aviso chegando duas vezes, como acontece com webhook. */
  repetir(): Promise<void> {
    return this.#ultima ? this.#entrar(this.#ultima, true) : Promise.resolve()
  }

  alternar(f: Falha): void {
    this.falhas[f] = !this.falhas[f]
    if (f === 'modelo') this.falhas.inventa = false
    if (f === 'inventa') this.falhas.modelo = false
    this.#avisar()
    // Espera a mensagem em andamento, para a resposta não sair antes de a decisão aparecer.
    if (f === 'canal' && !this.falhas.canal) void this.#vez.then(() => this.#processar())
  }

  devolver(): void {
    this.#agente.devolver(VOCE)
    this.comPessoa = false
    this.falas = [...this.falas, { chave: `d${++this.#n}`, de: 'aviso', texto: 'A equipe devolveu a conversa ao agente.' }]
    this.#avisar()
  }

  reabrir(): void {
    for (const t of this.paradas) {
      this.#fila.reabrir(t.chave)
      this.#mover(t.chave, 3)
    }
    void this.#processar()
  }

  #entrar(m: { id: string; texto: string }, repetida: boolean): Promise<void> {
    this.ocupada = true
    this.#avisar()
    this.#vez = this.#vez.then(async () => {
      this.ocupada = true
      this.etapas = []
      this.#novas = []
      this.respondendo = !repetida && !this.comPessoa
      this.#gota = repetida ? `${m.id}-${++this.#n}` : m.id
      this.gotas = [...this.gotas.filter((g) => typeof g.em === 'number'), { id: this.#gota, em: 0 }]
      this.#lerFila()
      this.#parar(0, { texto: 'Mensagem recebida' })
      await this.#esperar()
      const antes = this.#fila.linhas.length
      await this.#agente.receber({ id: m.id, contato: VOCE, texto: m.texto }, this.agora())
      this.#novas = this.#fila.linhas.slice(antes)
      if (this.#novas.length) await this.#seguir()
      else {
        // O agente parou na entrada: nem o modelo nem as regras viram esta mensagem.
        this.#mover(this.#gota, 'ralo')
        this.#parar(0, { texto: repetida ? 'Repetida, descartada aqui' : this.comPessoa ? 'A equipe está cuidando' : 'A pessoa pediu para sair', tom: 'barrado' })
        await this.#esperar()
      }
      this.ocupada = this.respondendo = false
      this.#avisar()
    })
    return this.#vez
  }

  async #seguir(): Promise<void> {
    if (!this.etapas[1]) this.#parar(1, { texto: 'Não precisou' })
    this.#mover(this.#gota, 2)
    this.#parar(2, { texto: 'Conferindo' })
    await this.#esperar()
    this.#parar(2, this.#decisao())
    await this.#esperar()
    const origem = this.#gota
    this.gotas = [...this.gotas.filter((g) => g.id !== origem), ...this.#novas.map(({ tarefa: t }): Gota => ({ id: t.chave, em: 3, de: origem, ...(t.tipo === 'aviso_equipe' && { tom: 'equipe' }) }))]
    const junto = { mensagem: '', sincronizar: ' e agenda', aviso_equipe: ' e aviso à equipe' }[this.#novas[1]?.tarefa.tipo ?? 'mensagem']
    this.#parar(3, { texto: `Resposta${junto}` })
    await this.#esperar()
    await this.#processar()
  }

  #decisao(): Etapa {
    const extra = this.#novas[1]?.tarefa
    const { chave, conteudo: resposta } = this.#novas[0]!.tarefa
    const antes = this.meu
    this.meu = this.agenda.de(VOCE)
    this.ofertas = []
    if (resposta.includes('Tenho estes')) this.#listas.set(chave, this.agenda.proximos(this.agora()))
    if (extra?.tipo === 'aviso_equipe') {
      this.comPessoa = true
      this.#mover(this.#gota, 2, 'equipe')
      return { texto: 'Chama a equipe' }
    }
    if (extra?.tipo === 'sincronizar') {
      const marcou = extra.conteudo.startsWith('marcado')
      this.gotas = [...this.gotas, { id: `${this.#gota}-vaga`, em: marcou ? 'agenda' : 'devolve', horario: (marcou ? this.meu : antes)! }]
      return { texto: marcou ? `Reserva ${porExtenso(this.meu!)}` : 'Libera o horário' }
    }
    if (resposta.startsWith('Esse horário não')) {
      // O pedido recusado cai. O que segue dali é outra coisa: a resposta das regras.
      this.#mover(this.#gota, 'queda')
      this.gotas = [...this.gotas, { id: (this.#gota += '-regras'), em: 2 }]
      return { texto: 'Recusa e oferece outros', tom: 'barrado' }
    }
    return { texto: resposta.includes('Tenho estes') ? 'Oferece 3 horários livres' : 'Só responde' }
  }

  /** Uma saída por vez: a entrega demora, e duas juntas mandariam a mesma resposta duas vezes. */
  #processar(): Promise<void> { return (this.#saida = this.#saida.then(() => this.#esvaziar())) }

  async #esvaziar(): Promise<void> {
    clearTimeout(this.#alarme)
    this.espera = undefined
    await this.#fila.processar({
      entregar: async (t) => {
        this.#mover(t.chave, 4)
        await this.#esperar(0.55)
        if (this.falhas.canal) {
          this.#mover(t.chave, 3)
          throw new Error('canal fora do ar')
        }
        await this.#esperar(0.45)
        const texto = { mensagem: t.conteudo, aviso_equipe: 'Equipe avisada.', sincronizar: 'Agenda da equipe atualizada.' }[t.tipo]
        this.falas = [...this.falas, { chave: t.chave, de: t.tipo === 'mensagem' ? 'agente' : 'aviso', texto }]
        if (t.tipo === 'mensagem') this.ofertas = this.#listas.get(t.chave) ?? []
        this.#mover(t.chave, 'conversa')
      },
    }, Date.now() + (this.falhas.canal ? 0 : 20_000)) // Canal voltou: não espera o prazo da nova tentativa, que é de 16 s no máximo.

    this.#lerFila()
    const pendentes = this.#fila.linhas.filter((l) => l.estado === 'pendente')
    if (pendentes.length) {
      const ate = Math.max(Date.now() + 50, Math.min(...pendentes.map((l) => l.liberaEm || Date.now() + 500)))
      this.espera = { ms: ate - Date.now(), ate }
      this.#alarme = setTimeout(() => void this.#processar(), this.espera.ms)
    }
    this.#avisar()
  }

  /** O texto da fila e da entrega vem do estado real das tarefas. */
  #lerFila(): void {
    const linhas = this.#fila.linhas
    for (const t of this.paradas) this.#mover(t.chave, 3, 'presa')
    const copia = this.etapas.slice(0, 4)
    const primeira = linhas.find((l) => l.estado === 'pendente')
    if (this.paradas.length) copia[3] = { texto: 'Parou na 5ª tentativa', tom: 'espera' }
    else if (primeira) {
      const falta = Math.ceil((primeira.liberaEm - Date.now()) / 1000)
      copia[3] = { texto: falta > 0 ? `Nova tentativa em ${falta} s` : 'Guardada', tom: 'espera' }
    } else if (this.#novas.length) {
      if (this.#novas.some((l) => l.tentativas)) copia[3] = { texto: 'Esperou e saiu' }
      copia[4] = { texto: 'Chegou na conversa' }
    }
    this.etapas = copia
  }

  encerrar(): void { clearTimeout(this.#alarme) }

  #parar(i: number, e: Etapa): void {
    const copia = [...this.etapas]
    copia[i] = e
    this.etapas = copia
    this.#avisar()
  }

  #mover(id: string, em: Lugar, tom?: Gota['tom']): void {
    // Sem tom novo, a gota fica como estava. Só a presa se solta ao voltar para a fila.
    this.gotas = this.gotas.map((g) => {
      if (g.id !== id) return g
      const { tom: antigo, ...resto } = g
      const fica = tom ?? (antigo === 'presa' ? undefined : antigo)
      return { ...resto, em, ...(fica && { tom: fica }) }
    })
    this.#avisar()
  }

  #esperar(parte = 1): Promise<void> { return this.#pausa ? new Promise((r) => setTimeout(r, this.#pausa * parte)) : Promise.resolve() }
  #avisar(): void { this.versao++; for (const f of this.#ouvintes) f() }
}
