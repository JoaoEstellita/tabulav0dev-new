import { describe, it, expect } from 'vitest'
import { progressoDaJanela } from '../progressoDaJanela'

/**
 * ONDE A PESSOA ESTÁ DENTRO DO TRÂNSITO.
 *
 * ⚠️ A leitura já dizia as datas e nada respondia a pergunta seguinte, que é a
 * única que muda o que fazer: *e eu estou onde nisso?* Um trânsito de catorze
 * meses lido no segundo mês e no décimo terceiro pede coisas opostas — e as
 * mesmas duas datas descrevem os dois casos.
 *
 * Os números abaixo são de um trânsito REAL da base: Plutão em conjunção ao
 * Meio do Céu, de 28/11/2025 a 15/01/2027, com pico em 22/06/2026.
 */
const JANELA_REAL = {
  inicio: '2025-11-28T06:35:36.006Z',
  fim: '2027-01-15T06:35:36.006Z',
}

describe('o progresso dentro da janela', () => {
  it('situa a pessoa no trecho certo', () => {
    const p = progressoDaJanela(JANELA_REAL, new Date('2026-12-10T12:00:00Z'))
    expect(p).not.toBeNull()
    // Dezembro de 2026 está perto do fim de uma janela que acaba em janeiro.
    expect(p!.percorrido).toBeGreaterThan(0.85)
    expect(p!.percorrido).toBeLessThan(1)
  })

  /**
   * ⚠️ NÃO HÁ MARCA DE PICO, e isso foi MEDIDO. A primeira versão desenhava o
   * pico como ponto próprio, supondo que ele cai onde o orbe fecha e raramente
   * na metade. Medindo 2.722 janelas reais: o pico está a ±2% do centro em
   * **100% delas** — o motor monta a janela como pico ± X, simétrica.
   *
   * Um marcador que sempre cai no meio não informa nada que a barra já não
   * diga. Este teste existe para que a marca não volte sem nova medição.
   */
  it('a fase vem do centro da janela, sem marcador próprio', () => {
    const p = progressoDaJanela(JANELA_REAL, new Date('2026-06-22T12:00:00Z'))
    expect(p, 'o centro deixou de ser calculado').not.toBeNull()
    expect(p!.fase, 'o centro da janela real deixou de ser o pico').toBe('pico')
    expect('pico' in (p as object), 'voltou a existir posição de pico própria').toBe(false)
  })

  it('diz se ainda sobe, se é agora, ou se já desce', () => {
    expect(progressoDaJanela(JANELA_REAL, new Date('2026-01-10T12:00:00Z'))!.fase).toBe('subindo')
    expect(progressoDaJanela(JANELA_REAL, new Date('2026-06-22T18:00:00Z'))!.fase).toBe('pico')
    expect(progressoDaJanela(JANELA_REAL, new Date('2026-12-10T12:00:00Z'))!.fase).toBe('descendo')
  })

  it('conta os dias que faltam', () => {
    const p = progressoDaJanela(JANELA_REAL, new Date('2027-01-10T06:35:36.006Z'))
    expect(p!.diasRestantes).toBe(5)
  })

  /** ⚠️ Janela vencida não devolve dias negativos — zero é o piso. */
  it('não devolve dia negativo em janela vencida', () => {
    const p = progressoDaJanela(JANELA_REAL, new Date('2028-01-01T00:00:00Z'))
    expect(p!.diasRestantes).toBe(0)
    expect(p!.percorrido, 'passou de 1: a barra estouraria o trilho').toBe(1)
  })

  it('não devolve progresso negativo antes de começar', () => {
    const p = progressoDaJanela(JANELA_REAL, new Date('2020-01-01T00:00:00Z'))
    expect(p!.percorrido).toBe(0)
  })
})

describe('quando não dá para situar', () => {
  /**
   * ⚠️ `null` É A RESPOSTA CERTA, e quem chama tem de tratar como "não desenha".
   * Uma barra vazia diria "o trânsito nem começou", que é uma afirmação — e
   * errada.
   */
  it('devolve null sem início ou sem fim', () => {
    expect(progressoDaJanela({ fim: JANELA_REAL.fim })).toBeNull()
    expect(progressoDaJanela({ inicio: JANELA_REAL.inicio })).toBeNull()
    expect(progressoDaJanela({})).toBeNull()
    expect(progressoDaJanela(null)).toBeNull()
    expect(progressoDaJanela(undefined)).toBeNull()
  })

  it('devolve null com data que não é data', () => {
    expect(progressoDaJanela({ inicio: 'ontem', fim: 'amanhã' })).toBeNull()
    expect(progressoDaJanela({ inicio: '', fim: '' })).toBeNull()
  })

  /** ⚠️ Duração zero não tem "onde": o trânsito é um instante. */
  it('devolve null com início igual ao fim', () => {
    expect(progressoDaJanela({ inicio: JANELA_REAL.inicio, fim: JANELA_REAL.inicio })).toBeNull()
  })

  /** ⚠️ Extremos trocados existem em dado real: trata como intervalo. */
  it('aguenta início e fim invertidos', () => {
    const p = progressoDaJanela({ inicio: JANELA_REAL.fim, fim: JANELA_REAL.inicio }, new Date('2026-12-10T12:00:00Z'))
    expect(p, 'a janela invertida derrubou a conta').not.toBeNull()
    expect(p!.percorrido).toBeGreaterThan(0.85)
  })
})

describe('a fase sem dado de pico', () => {
  it('a fase sai da metade do caminho', () => {
    const janela = { inicio: '2026-01-01T00:00:00Z', fim: '2026-03-01T00:00:00Z' }
    expect(progressoDaJanela(janela, new Date('2026-01-10T00:00:00Z'))!.fase).toBe('subindo')
    expect(progressoDaJanela(janela, new Date('2026-02-20T00:00:00Z'))!.fase).toBe('descendo')
  })
})
