import { describe, it, expect } from 'vitest'
import { paragrafoDoTempo } from '../paragrafoDoTempo'

/**
 * O PARÁGRAFO QUE O TEXTO FIXO NUNCA VAI TER.
 *
 * ⚠️ O catálogo descreve o trânsito; este parágrafo descreve a PASSAGEM dele
 * por aquela pessoa. Os 724 textos curados dizem igual para quem está no
 * segundo mês e para quem está no décimo terceiro de uma travessia de catorze
 * meses — duas situações opostas recebendo a mesma informação.
 *
 * ⚠️ E ELE NÃO PODE SER PRÉ-ESCRITO: são 948 pares distintos medidos em 60
 * contas, cada um com janela diferente por pessoa, mudando todo dia.
 *
 * ⚠️ TODA FRASE AQUI É VERIFICÁVEL contra as datas. Se o texto diz "o auge
 * passou", é porque passou — nada neste arquivo interpreta ou aconselha.
 */

/** Plutão sobre o Meio do Céu, janela real da base: 28/11/2025 a 15/01/2027. */
const TRAVESSIA = { inicio: '2025-11-28T06:35:36.006Z', fim: '2027-01-15T06:35:36.006Z' }

describe('a duração muda a redação, não só o número', () => {
  /** ⚠️ Três dias e catorze meses pedem verbos diferentes: um passa, o outro se atravessa. */
  it('trânsito de dias é "passagem rápida"', () => {
    const t = paragrafoDoTempo(
      { inicio: '2026-12-09T00:00:00Z', fim: '2026-12-11T00:00:00Z' },
      'pt-BR',
      new Date('2026-12-10T00:00:00Z'),
    )
    expect(t).toContain('passagem rápida')
    expect(t, 'trânsito de dias não deve falar em meses').not.toMatch(/mês|meses/)
  })

  it('trânsito de meses conta em meses, não em dias', () => {
    const t = paragrafoDoTempo(
      { inicio: '2026-10-01T00:00:00Z', fim: '2026-12-30T00:00:00Z' },
      'pt-BR',
      new Date('2026-12-10T00:00:00Z'),
    )
    expect(t).toMatch(/\d+ (mês|meses)/)
  })

  /**
   * ⚠️ A FRASE DO BALANÇO SÓ NA TRAVESSIA. Num trânsito de três dias, dizer
   * "não se mede por semana" seria explicar o óbvio com ar de sabedoria.
   */
  it('a frase sobre o balanço só aparece em travessia longa', () => {
    const longo = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-12-10T00:00:00Z'))
    expect(longo).toContain('não se medem por semana')

    const curto = paragrafoDoTempo(
      { inicio: '2026-12-09T00:00:00Z', fim: '2026-12-12T00:00:00Z' },
      'pt-BR',
      new Date('2026-12-10T00:00:00Z'),
    )
    expect(curto, 'a frase de travessia vazou para um trânsito de dias').not.toContain('não se medem por semana')
  })
})

describe('onde a pessoa está dentro da janela', () => {
  it('diz que o mais intenso passou quando passou', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-12-10T00:00:00Z'))
    expect(t).toContain('já passou')
  })

  it('diz que ainda vem quando ainda vem', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-01-15T00:00:00Z'))
    expect(t).toContain('ainda está por vir')
  })

  it('diz que é agora no centro da janela', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-06-22T12:00:00Z'))
    expect(t).toContain('trecho mais intenso dela')
  })

  /** ⚠️ As três leituras são EXCLUDENTES: duas juntas se contradizem na mesma tela. */
  it('nunca diz duas fases ao mesmo tempo', () => {
    for (const quando of ['2026-01-15', '2026-06-22', '2026-12-10']) {
      const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date(`${quando}T12:00:00Z`))
      const ditas = [/já passou/, /está por vir/, /intenso dela/].filter((r) => r.test(t)).length
      expect(ditas, `${quando}: o texto afirmou mais de uma fase`).toBe(1)
    }
  })
})

describe('o período em palavras', () => {
  /** ⚠️ O ano só aparece quando MUDA — repeti-lo é ruído para quem vive nele. */
  it('traz o ano quando a janela atravessa o ano', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-12-10T00:00:00Z'))
    expect(t).toContain('novembro de 2025')
    expect(t).toContain('janeiro de 2027')
  })

  it('omite o ano quando começa e termina no mesmo', () => {
    const t = paragrafoDoTempo(
      { inicio: '2026-03-01T00:00:00Z', fim: '2026-06-01T00:00:00Z' },
      'pt-BR',
      new Date('2026-04-01T00:00:00Z'),
    )
    expect(t).toContain('de março a junho')
    expect(t, 'repetiu o ano em que a pessoa já está').not.toContain('2026')
  })

  it('escreve o mês por extenso, não em número', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-12-10T00:00:00Z'))
    expect(t, 'data numérica no meio do parágrafo trava a leitura').not.toMatch(/\d{2}\/\d{2}/)
  })
})

describe('quando não há o que dizer', () => {
  /**
   * ⚠️ STRING VAZIA, nunca um texto genérico. "Este trânsito tem uma duração"
   * ocuparia o espaço de um parágrafo para não dizer nada — é assim que um
   * texto bom passa a parecer template.
   */
  it('devolve vazio sem janela utilizável', () => {
    expect(paragrafoDoTempo(null)).toBe('')
    expect(paragrafoDoTempo(undefined)).toBe('')
    expect(paragrafoDoTempo({})).toBe('')
    expect(paragrafoDoTempo({ inicio: TRAVESSIA.inicio })).toBe('')
    expect(paragrafoDoTempo({ inicio: 'ontem', fim: 'amanhã' })).toBe('')
  })

  it('nunca devolve só pontuação ou espaço', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'pt-BR', new Date('2026-12-10T00:00:00Z'))
    expect(t.trim().length, 'o parágrafo saiu vazio ou quase').toBeGreaterThan(40)
    expect(t.trim()).not.toMatch(/^[.\s—-]+$/)
  })
})

describe('os outros idiomas', () => {
  /**
   * ⚠️ FORMA CURTA E VERDADEIRA em vez de fluência que ninguém revisou. Só
   * pt-BR tem redação própria; inventar prosa nos outros três entregaria texto
   * com cara de tradução automática no lugar mais nobre da leitura.
   */
  it('não devolvem português', () => {
    for (const lang of ['en-US', 'es-ES', 'it-IT'] as const) {
      const t = paragrafoDoTempo(TRAVESSIA, lang, new Date('2026-12-10T00:00:00Z'))
      expect(t, `${lang} recebeu texto em português`).not.toMatch(/travessia|passagem|auge/)
    }
  })

  it('o inglês usa os meses em inglês', () => {
    const t = paragrafoDoTempo(TRAVESSIA, 'en-US', new Date('2026-12-10T00:00:00Z'))
    expect(t).toContain('November')
    expect(t).not.toContain('novembro')
  })
})
