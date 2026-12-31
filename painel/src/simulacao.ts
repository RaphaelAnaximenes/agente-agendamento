import { Agente } from '../../src/aplicacao/agente.ts'
import { Fila, type Linha } from '../../src/aplicacao/fila.ts'
import type { Intencao, Tarefa } from '../../src/aplicacao/portas.ts'
import { Agenda, porExtenso, type Horario } from '../../src/dominio/agenda.ts'
import { InterpreteRegras } from '../../src/infra/interprete-regras.ts'

export type Falha = 'canal' | 'modelo' | 'inventa'
export type Fala = { chave: string; de: 'voce' | 'agente' | 'aviso'; texto: string }
/** Uma parada por etapa: chegou, modelo, regras, fila, entregue. */
export type Etapa = { texto: string; tom?: 'espera' | 'barrado' }

const VOCE = 'voce'
export const ETAPAS = ['Chegou', 'Modelo entende', 'Regras decidem', 'Fila guarda', 'Canal entrega'] as const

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
  ocupada = false
  comPessoa = false
  versao = 0
  readonly falhas: Record<Falha, boolean> = { canal: false, modelo: false, inventa: false }
  readonly agenda = new Agenda()
  readonly #fila = new Fila()
  readonly #agente: Agente
  readonly #ouvintes = new Set<() => void>()
  readonly #pausa: number
  readonly #relogio: () => Date
  #ultima: { id: string; texto: string } | undefined
  #novas: readonly Readonly<Linha>[] = []
  #vez: Promise<void> = Promise.resolve()
  #alarme: ReturnType<typeof setTimeout> | undefined
  #n = 0

  constructor(pausa = 520, relogio: () => Date = () => new Date()) {
    this.#pausa = pausa
    this.#relogio = relogio
    const regras = new InterpreteRegras()
    this.#agente = new Agente(this.agenda, {
      interpretar: async (texto, contexto) => {
        this.#parar(1, { texto: 'Lendo' })
        await this.#esperar()
        if (this.falhas.modelo) {
          this.#parar(1, { texto: 'Fora do ar', tom: 'barrado' })
          throw new Error('modelo fora do ar')
        }
        const i: Intencao = this.falhas.inventa ? { tipo: 'agendar', horario: `${this.dias()[0]}T03:00` } : await regras.interpretar(texto, contexto)
        this.#parar(1, { texto: i.tipo === 'agendar' ? `${INTENCOES.agendar} ${porExtenso(i.horario)}` : INTENCOES[i.tipo] })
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

  get meu(): Horario | undefined { return this.agenda.de(VOCE) }
  get podeRepetir(): boolean { return !!this.#ultima }
  get paradas(): Tarefa[] { return this.#fila.em('morta') }
  get esperando(): number { return this.#fila.em('pendente').length }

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
    if (f === 'canal' && !this.falhas.canal) void this.#processar()
  }

  devolver(): void {
    this.#agente.devolver(VOCE)
    this.comPessoa = false
    this.falas = [...this.falas, { chave: `d${++this.#n}`, de: 'aviso', texto: 'A equipe devolveu a conversa ao agente.' }]
    this.#avisar()
  }

  reabrir(): void {
    for (const t of this.paradas) this.#fila.reabrir(t.chave)
    void this.#processar()
  }

  #entrar(m: { id: string; texto: string }, repetida: boolean): Promise<void> {
    this.#avisar()
    this.#vez = this.#vez.then(async () => {
      this.ocupada = true
      this.etapas = []
      this.#novas = []
      this.#parar(0, { texto: repetida ? `De novo a ${m.id}` : `Mensagem ${m.id}` })
      await this.#esperar()
      const antes = this.#fila.linhas.length
      await this.#agente.receber({ id: m.id, contato: VOCE, texto: m.texto }, this.agora())
      this.#novas = this.#fila.linhas.slice(antes)
      await this.#esperar()
      if (!this.#novas.length) {
        this.etapas = this.etapas.slice(0, 1)
        this.#parar(2, { texto: repetida ? 'Já respondida, ignora' : this.comPessoa ? 'A equipe está cuidando' : 'A pessoa pediu para sair', tom: 'barrado' })
      } else {
        this.#parar(2, this.#decisao())
        await this.#esperar()
        this.#parar(3, { texto: this.#novas.length === 1 ? '1 tarefa' : `${this.#novas.length} tarefas` })
        await this.#esperar()
        await this.#processar()
      }
      this.ocupada = false
      this.#avisar()
    })
    return this.#vez
  }

  #decisao(): Etapa {
    const extra = this.#novas[1]?.tarefa
    const resposta = this.#novas[0]!.tarefa.conteudo
    if (extra?.tipo === 'aviso_equipe') { this.comPessoa = true; return { texto: 'Chama a equipe' } }
    if (extra?.tipo === 'sincronizar') return { texto: extra.conteudo.startsWith('marcado') ? `Reserva ${porExtenso(this.meu!)}` : 'Libera o horário' }
    if (resposta.startsWith('Esse horário não')) return { texto: 'Recusa e oferece outros', tom: 'barrado' }
    if (resposta.includes('Tenho estes')) return { texto: 'Oferece 3 horários livres' }
    return { texto: 'Só responde' }
  }

  async #processar(): Promise<void> {
    clearTimeout(this.#alarme)
    await this.#fila.processar({
      entregar: async (t) => {
        if (this.falhas.canal) throw new Error('canal fora do ar')
        const texto = { mensagem: t.conteudo, aviso_equipe: `Equipe avisada: ${t.conteudo}.`, sincronizar: 'Agenda da equipe atualizada.' }[t.tipo]
        this.falas = [...this.falas, { chave: t.chave, de: t.tipo === 'mensagem' ? 'agente' : 'aviso', texto }]
        this.#avisar()
      },
    }, this.falhas.canal ? Date.now() : Infinity) // Canal voltou: não espera o prazo da nova tentativa.

    if (this.#novas.length) {
      const pior = this.#novas.find((l) => l.estado === 'morta') ?? this.#novas.find((l) => l.estado === 'pendente')
      if (!pior) {
        if (this.#novas.some((l) => l.tentativas)) this.#parar(3, { texto: 'Esperou e saiu' })
        this.#parar(4, { texto: 'Entregue' })
      }
      else {
        this.etapas = this.etapas.slice(0, 3)
        this.#parar(3, { texto: pior.estado === 'morta' ? 'Parou, precisa de alguém' : `Guardada, tentativa ${pior.tentativas || 1}`, tom: 'espera' })
      }
    }
    const proxima = Math.min(...this.#fila.linhas.filter((l) => l.estado === 'pendente').map((l) => l.liberaEm || Date.now() + 500))
    if (Number.isFinite(proxima)) this.#alarme = setTimeout(() => void this.#processar(), Math.max(50, proxima - Date.now()))
    this.#avisar()
  }

  encerrar(): void { clearTimeout(this.#alarme) }

  #parar(i: number, e: Etapa): void {
    const copia = [...this.etapas]
    copia[i] = e
    this.etapas = copia
    this.#avisar()
  }

  #esperar(): Promise<void> { return this.#pausa ? new Promise((r) => setTimeout(r, this.#pausa)) : Promise.resolve() }
  #avisar(): void { this.versao++; for (const f of this.#ouvintes) f() }
}
