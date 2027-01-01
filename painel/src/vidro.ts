import type { Cor, Traco } from './corrente.ts'
import type { Trilha } from './trilha.ts'

/** Quem desenha. Há dois: este, em WebGL, e o de `reserva.ts`, em SVG. */
export type Pintor = {
  medir(t: Trilha, largura: number, altura: number): void
  pintar(tracos: readonly Traco[], molhado: number, brilho: number): void
  sair(): void
}

const MAX = 20
/** cor e quanto ela tinge: o horário inventado é oco, só a película */
const TINTAS: Record<Cor, readonly [number, number, number, number]> = {
  0: [1, 0.46, 0.52, 0.86], 1: [1, 0.72, 0.44, 0.9], 2: [0.86, 0.8, 1, 0.16], 3: [0.66, 0.47, 0.42, 0.97],
}

const VERTICE = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`

/** Tubo e gotas são distâncias. Somadas com cuidado elas se fundem, e a inclinação vira luz e refração. */
const FRAGMENTO = `#version 300 es
precision highp float;
uniform vec2 tela; uniform float dpr, raio, tubo, bulbo, molhado, brilho; uniform vec4 u; uniform bool reta;
uniform vec2 nos[5]; uniform vec4 a[${MAX}], b[${MAX}], tinta[${MAX}]; uniform int quantas;
out vec4 sai;
const vec2 LUZ = vec2(-.5, -.866);

// Distância até o eixo do tubo. s é o caminho andado desde a boca.
float eixo(vec2 p, out float s) {
  if (reta) { s = p.x - u.x; return abs(p.y - u.z); }
  float c = (u.z + u.w) * .5, lado = (u.w - u.z) * .5 - raio, ida = u.y - raio - u.x, arco = raio * 1.5708;
  vec2 q = vec2(p.x - u.y + raio, abs(p.y - c) - lado);
  float d;
  if (q.x < 0.) { d = abs(q.y - raio); s = ida + q.x; }
  else if (q.y < 0.) { d = abs(q.x - raio); s = ida + arco - q.y; }
  else { d = abs(length(q) - raio); s = ida + raio * atan(q.x, q.y); }
  if (p.y > c) s = 2. * (ida + arco + lado) - s;
  return d;
}
float junta(float d, float e, float k) { float h = max(k - abs(d - e), 0.) / k; return min(d, e) - h * h * k * .25; }
float vidro(vec2 p, out float s) {
  float d = eixo(p, s) - tubo;
  for (int i = 0; i < 5; i++) d = junta(d, length(p - nos[i]) - bulbo, tubo * .5);
  return max(d, u.x - p.x);
}
float fio(vec2 p, vec2 i, vec2 f, float ri, float rf) {
  vec2 v = f - i; float h = clamp(dot(p - i, v) / max(dot(v, v), .001), 0., 1.);
  return length(p - i - v * h) - mix(ri, rf, h);
}
float liquido(vec2 p, out vec4 cor) {
  float d = 1e4, k = tubo * .95; cor = vec4(0.);
  for (int i = 0; i < quantas; i++) {
    float rm = mix(b[i].z, b[i].w, .5);
    float e = min(fio(p, a[i].xy, a[i].zw, b[i].z, rm), fio(p, a[i].zw, b[i].xy, rm, b[i].w));
    float h = clamp(.5 + .5 * (d - e) / k, 0., 1.);
    d = mix(d, e, h) - k * h * (1. - h); cor = mix(cor, tinta[i], h);
  }
  return d;
}
// As mesmas luzes do fundo da página, para a gota ter o que entortar.
vec3 fundo(vec2 p) {
  p = (p - tela / dpr * .5) / max(tela.x, tela.y) * dpr;
  vec3 c = vec3(.17, .06, .19);
  c = mix(c, vec3(.71, .18, .39), .8 * exp(-dot(p + vec2(.5, .3), p + vec2(.5, .3)) * 9.));
  c = mix(c, vec3(.85, .38, .25), .9 * exp(-dot(p - vec2(.5, .3), p - vec2(.5, .3)) * 9.));
  return mix(c, vec3(.42, .17, .53), .7 * exp(-dot(p - vec2(.2, -.36), p - vec2(.2, -.36)) * 9.));
}
vec4 sobre(vec4 f, vec3 c, float o) { o = clamp(o, 0., 1.); return vec4(c * o + f.rgb * (1. - o), o + f.a * (1. - o)); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, tela.y - gl_FragCoord.y) / dpr;
  float s, x; vec4 cor, nada;
  float t = vidro(p, s), l = liquido(p, cor);
  if (t > 8. && l > 16.) { sai = vec4(0.); return; }
  vec4 f = vec4(0.);
  vec2 gt = vec2(vidro(p + vec2(.7, 0.), x) - t, vidro(p + vec2(0., .7), x) - t) / .7;
  float fundura = clamp(-t / tubo, 0., 1.), dentro = smoothstep(.6, -.6, t);

  // Parede de trás do vidro: escura em cima, clara embaixo, tingida por onde o líquido já passou.
  f = sobre(f, vec3(.05, .0, .07), .26 * smoothstep(8., 0., t) * (1. - dentro));
  float altura = dot(gt, -LUZ) * (1. - fundura);
  f = sobre(f, vec3(.07, .0, .11), dentro * (.44 - .34 * altura));
  f = sobre(f, vec3(1., .8, .9), dentro * (.08 + .18 * pow(max(altura, 0.), 2.)));
  float passou = smoothstep(molhado + 10., molhado - 10., s);
  f = sobre(f, mix(vec3(.93, .2, .4), vec3(1., .58, .55), max(altura, 0.)), dentro * passou * (.3 + .3 * max(altura, 0.)));
  float luz = exp(-pow((s - brilho) / 70., 2.));
  f = sobre(f, vec3(1., .74, .7), dentro * luz * .34);

  // Líquido.
  if (l < 1.5) {
    vec2 g = vec2(liquido(p + vec2(.7, 0.), nada) - l, liquido(p + vec2(0., .7), nada) - l);
    g /= max(length(g), .001);
    float R = tubo * .92, fora = 1. - clamp(-l / R, 0., 1.), z = sqrt(max(0., 1. - fora * fora));
    vec3 n = vec3(g * fora, z);
    // A gota é uma lente: o que está atrás aparece virado.
    vec2 q = p - g * fora * fora * tubo * 1.7; float sq, e = eixo(q, sq);
    vec3 atras = fundo(q) * 1.5 + .5 * smoothstep(3., 0., abs(e - tubo * .62)) * smoothstep(tubo * 1.4, tubo, e);
    vec3 c = mix(atras, cor.rgb * (.56 + .5 * z), cor.a);
    c += mix(cor.rgb, vec3(1., .86, .66), .5) * .62 * pow(max(dot(g, -LUZ), 0.) * fora, 2.2) * (1. - .5 * pow(fora, 8.)); // luz que atravessa e junta do outro lado
    c *= mix(.68, 1., smoothstep(1., .72, fora));
    vec3 h = normalize(vec3(LUZ * .62, 1.25));
    c += pow(max(dot(n, h), 0.), 90.) * .95 + pow(max(dot(n, normalize(vec3(LUZ * .95, 1.))), 0.), 14.) * .2;
    c += (1. - cor.a) * pow(fora, 3.) * .55;
    f = sobre(f, c, smoothstep(.7, -.7, l) * mix(.5, 1., smoothstep(.1, .5, cor.a) + pow(fora, 4.) * .6));
  }

  // Parede da frente: fio de luz nas bordas e reflexo comprido.
  float borda = smoothstep(-2.6, -.9, t) * smoothstep(.7, -.5, t), dobra = smoothstep(2.2, 0., abs(t + 5.5));
  float lado = max(dot(gt, LUZ), 0.), baixo = max(dot(gt, -LUZ), 0.);
  f = sobre(f, vec3(1., .93, .95), borda * (.3 + .7 * lado + .4 * baixo) + dobra * (.05 + .13 * baixo));
  float faixa = dot(gt, LUZ) * (1. - fundura);
  f = sobre(f, vec3(1.), dentro * (smoothstep(.13, .02, abs(faixa - .56)) * (.42 + luz * .5) + smoothstep(.05, 0., abs(faixa + .68)) * .14));
  sai = f;
}`

/** Devolve nada quando o navegador não tem WebGL2 de verdade. */
export function pintorVidro(pai: HTMLElement, perdeu: () => void): Pintor | undefined {
  const tela = document.createElement('canvas')
  const gl = tela.getContext('webgl2', { alpha: true, antialias: false, failIfMajorPerformanceCaveat: true })
  if (!gl) return
  const prog = gl.createProgram()
  for (const [tipo, fonte] of [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, FRAGMENTO]] as const) {
    const s = gl.createShader(tipo)!
    gl.shaderSource(s, fonte); gl.compileShader(s); gl.attachShader(prog, s)
  }
  gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(prog)); return }
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(prog, 'p')
  gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  const nomes = ['tela', 'dpr', 'raio', 'tubo', 'bulbo', 'molhado', 'brilho', 'u', 'reta', 'nos', 'a', 'b', 'tinta', 'quantas'] as const
  const u = Object.fromEntries(nomes.map((n) => [n, gl.getUniformLocation(prog, n)])) as Record<(typeof nomes)[number], WebGLUniformLocation | null>
  const a = new Float32Array(MAX * 4), b = new Float32Array(MAX * 4), tinta = new Float32Array(MAX * 4)
  const caiu = (e: Event) => { e.preventDefault(); perdeu() }
  tela.addEventListener('webglcontextlost', caiu)
  pai.append(tela)

  return {
    medir({ m }, largura, altura) {
      const dpr = Math.min(Math.max(devicePixelRatio, 1), 1.5)
      tela.width = Math.round(largura * dpr); tela.height = Math.round(altura * dpr)
      gl.viewport(0, 0, tela.width, tela.height)
      gl.uniform2f(u.tela, tela.width, tela.height); gl.uniform1f(u.dpr, dpr)
      gl.uniform1f(u.raio, m.raio); gl.uniform1f(u.tubo, m.tubo); gl.uniform1f(u.bulbo, m.bulbo)
      gl.uniform4f(u.u, m.x0, m.xR, m.y0, m.y1); gl.uniform1i(u.reta, +(m.y0 === m.y1))
      gl.uniform2fv(u.nos, m.nos.flatMap((n) => [n.x, n.y]))
    },
    pintar(tracos, molhado, brilho) {
      const n = Math.min(tracos.length, MAX)
      for (let i = 0; i < n; i++) {
        const t = tracos[i]!
        a.set([t.cabeca.x, t.cabeca.y, t.meio.x, t.meio.y], i * 4)
        b.set([t.cauda.x, t.cauda.y, t.rc, t.rf], i * 4)
        tinta.set(TINTAS[t.cor], i * 4)
      }
      gl.uniform4fv(u.a, a); gl.uniform4fv(u.b, b); gl.uniform4fv(u.tinta, tinta); gl.uniform1i(u.quantas, n)
      gl.uniform1f(u.molhado, molhado); gl.uniform1f(u.brilho, brilho)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    sair() { tela.removeEventListener('webglcontextlost', caiu); gl.getExtension('WEBGL_lose_context')?.loseContext(); tela.remove() },
  }
}
