import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chaveDoPar, janelaDoTransito, mesmaPassagem, fundirPorPassagem } from '../dedupeTransitos'

/**
 * O MESMO TRÂNSITO APARECENDO DUAS VEZES NA LISTA.
 *
 * ⚠️ ESTE ARQUIVO NASCEU DE UM RELATO COM PRINT: dois cartões idênticos de
 * "Marte (trânsito) Quadratura Júpiter (natal) • Casa 5" na aba de AMOR, com
 * dados que se contradiziam — um dizia "Em aproximação, até 17/01", o outro
 * "Afastando, até 22/12".
 *
 * A CAUSA. `transitItems` mescla DUAS fontes: o motor local do aparelho e o
 * `userStatus` do backend. O dedupe antigo usava uma chave que incluía o orbe
 * com três decimais, `isApplying`, `phase` e o início da janela — quatro
 * valores que mudam com o tempo e que cada motor calcula do seu jeito. Orbe a
 * 0,001° entre dois cálculos feitos em horários diferentes nunca bate, então a
 * chave sempre diferia e o trânsito passava duas vezes.
 *
 * ⚠️ MEDIDO NOS DADOS REAIS antes de escrever uma linha: o `userStatus` tinha
 * 22 trânsitos em AMOR, ZERO pares repetidos, e exatamente UM Marte × Júpiter.
 * A segunda entrada vinha do motor local — não do backend.
 *
 * ⚠️ POR QUE NÃO BASTA DEDUPLICAR POR PLANETA + ASPECTO + ALVO. Marte retrograda
 * e faz TRÊS quadraturas com o mesmo Júpiter natal: 11/12/2026, 08/02/2027 e
 * 28/05/2027 (calculado com astronomy-engine sobre o mapa real). São contatos
 * distintos e precisam aparecer separados — uma chave sem tempo apagaria dois
 * trânsitos legítimos para consertar uma duplicata.
 *
 * O critério é SOBREPOSIÇÃO DE JANELA: mesma passagem quando as janelas se
 * cruzam, passagens diferentes quando são disjuntas.
 */

/** Forma mínima comum às duas fontes, para o TypeScript não separar os fixtures. */
type Registro = {
  id?: string
  transitPlanet: string
  natalPlanet?: string
  target?: { natalPlanet?: string; angle?: string; house?: number }
  type: string
  orb?: number
  isApplying?: boolean
  phase?: string
  startAt?: string
  endAt?: string
  impact?: number
}

/** A entrada que o backend gravou, exatamente como medida em `userStatus`. */
const doBackend: Registro = {
  id: '6e3b81b2b22539518981e023',
  transitPlanet: 'Mars',
  natalPlanet: 'Jupiter',
  type: 'quadratura',
  orb: 0.13,
  isApplying: true,
  phase: 'applying',
  startAt: '2026-11-04T14:12:59.948Z',
  endAt: '2027-01-17T14:12:59.948Z',
  impact: 1.13,
}

/** A MESMA passagem como o motor local a calculou: janela mais curta, fase oposta. */
const doLocal: Registro = {
  transitPlanet: 'Mars',
  natalPlanet: 'Jupiter',
  type: 'quadratura',
  orb: 0.0841,
  isApplying: false,
  phase: 'separating',
  startAt: '2026-11-30T00:00:00.000Z',
  endAt: '2026-12-22T00:00:00.000Z',
  impact: 0.96,
}

/** A segunda passagem REAL, depois de Marte retrogradar. Janela disjunta. */
const segundaPassagem: Registro = {
  transitPlanet: 'Mars',
  natalPlanet: 'Jupiter',
  type: 'quadratura',
  orb: 2.1,
  startAt: '2027-01-24T00:00:00.000Z',
  endAt: '2027-02-19T00:00:00.000Z',
  impact: 0.9,
}

describe('a chave do par', () => {
  /** ⚠️ Nenhum valor que muda com o tempo entra aqui. Era exatamente o defeito. */
  it('ignora orbe, fase e janela', () => {
    expect(chaveDoPar(doBackend)).toBe(chaveDoPar(doLocal))
    expect(chaveDoPar(doBackend)).toBe(chaveDoPar(segundaPassagem))
  })

  it('separa alvos diferentes', () => {
    expect(chaveDoPar({ ...doBackend, natalPlanet: 'Saturn' })).not.toBe(chaveDoPar(doBackend))
  })

  it('separa aspectos diferentes', () => {
    expect(chaveDoPar({ ...doBackend, type: 'trigono' })).not.toBe(chaveDoPar(doBackend))
  })

  /** ⚠️ Grafia e caixa não podem criar pares falsos entre as duas fontes. */
  it('não distingue por caixa nem por espaço em volta', () => {
    expect(chaveDoPar({ ...doBackend, transitPlanet: ' mars ', type: 'QUADRATURA' })).toBe(chaveDoPar(doBackend))
  })

  /** ⚠️ Alvo pode ser planeta, ângulo ou casa — os três têm de ser estáveis. */
  it('aceita ângulo e casa como alvo', () => {
    const porAngulo = { transitPlanet: 'Venus', target: { angle: 'DSC' }, type: 'conjuncao' }
    const mesmo = { transitPlanet: 'Venus', natalPlanet: 'DSC', type: 'conjuncao' }
    expect(chaveDoPar(porAngulo)).toBe(chaveDoPar(mesmo))
    const porCasa = { transitPlanet: 'Mars', target: { house: 5 }, type: 'house' }
    expect(chaveDoPar(porCasa)).not.toBe(chaveDoPar({ ...porCasa, target: { house: 7 } }))
  })
})

describe('a janela do trânsito', () => {
  it('lê startAt/endAt e também o formato window', () => {
    const a = janelaDoTransito(doBackend)
    const b = janelaDoTransito({ window: { start: doBackend.startAt, end: doBackend.endAt } })
    expect(a).toEqual(b)
    expect(a).not.toBeNull()
  })

  it('devolve null quando não há datas utilizáveis', () => {
    expect(janelaDoTransito({ transitPlanet: 'Mars' })).toBeNull()
    expect(janelaDoTransito({ startAt: 'nao-e-data', endAt: 'nem-isto' })).toBeNull()
  })

  /** ⚠️ Janela invertida aparece em dado real; tratar como intervalo, não como erro. */
  it('ordena os extremos quando vêm trocados', () => {
    const j = janelaDoTransito({ startAt: '2027-01-17T00:00:00Z', endAt: '2026-11-04T00:00:00Z' })
    expect(j && j[0] < j[1]).toBe(true)
  })
})

describe('mesma passagem', () => {
  /** ⚠️ O CASO RELATADO: janelas diferentes, mas que se cruzam. */
  it('reconhece as duas leituras da mesma passagem', () => {
    expect(mesmaPassagem(doBackend, doLocal)).toBe(true)
  })

  /** ⚠️ E O CASO QUE NÃO PODE SER FUNDIDO: Marte volta depois de retrogradar. */
  it('mantém separadas as passagens de janelas disjuntas', () => {
    expect(mesmaPassagem(doBackend, segundaPassagem)).toBe(false)
    expect(mesmaPassagem(doLocal, segundaPassagem)).toBe(false)
  })

  /**
   * ⚠️ SEM JANELA NÃO HÁ COMO PROVAR QUE SÃO DIFERENTES, e manter as duas
   * recria a duplicata que este módulo existe para consertar. Então funde — e
   * esta linha registra que é uma escolha, não um descuido.
   */
  it('funde quando falta janela para comparar', () => {
    const semJanela = { transitPlanet: 'Mars', natalPlanet: 'Jupiter', type: 'quadratura' }
    expect(mesmaPassagem(doBackend, semJanela)).toBe(true)
    expect(mesmaPassagem(semJanela, { ...semJanela })).toBe(true)
  })

  it('nunca funde pares diferentes, mesmo com a mesma janela', () => {
    expect(mesmaPassagem(doBackend, { ...doBackend, natalPlanet: 'Saturn' })).toBe(false)
  })

  /** ⚠️ Janelas que só se tocam na borda são a mesma passagem, não duas. */
  it('conta o encosto de bordas como sobreposição', () => {
    const a = { ...doBackend, startAt: '2026-11-04T00:00:00Z', endAt: '2026-12-01T00:00:00Z' }
    const b = { ...doLocal, startAt: '2026-12-01T00:00:00Z', endAt: '2026-12-22T00:00:00Z' }
    expect(mesmaPassagem(a, b)).toBe(true)
  })
})

describe('fundir por passagem', () => {
  /** ⚠️ O DEFEITO RELATADO, EM FORMA DE TESTE. */
  it('as duas leituras de Marte × Júpiter viram uma', () => {
    const saida = fundirPorPassagem([doLocal, doBackend])
    expect(saida.length, 'a duplicata sobreviveu').toBe(1)
  })

  /** ⚠️ A FONTE ÚNICA DO STATUS É O BACKEND: ele ganha o empate, venha em que ordem vier. */
  it('o backend vence o motor local', () => {
    expect(fundirPorPassagem([doLocal, doBackend])[0].id).toBe(doBackend.id)
    expect(fundirPorPassagem([doBackend, doLocal])[0].id, 'a ordem da entrada mudou o resultado').toBe(doBackend.id)
  })

  /** ⚠️ E AS TRÊS PASSAGENS DE MARTE CONTINUAM TRÊS. */
  it('não engole as passagens de um planeta retrógrado', () => {
    const terceira = {
      transitPlanet: 'Mars',
      natalPlanet: 'Jupiter',
      type: 'quadratura',
      startAt: '2027-05-14T00:00:00Z',
      endAt: '2027-06-10T00:00:00Z',
      impact: 0.8,
    }
    const saida = fundirPorPassagem([doLocal, doBackend, segundaPassagem, terceira])
    expect(saida.length, 'uma passagem legítima foi apagada').toBe(3)
  })

  it('preserva a ordem de entrada dos que ficam', () => {
    const outro = {
      transitPlanet: 'Venus',
      natalPlanet: 'Moon',
      type: 'sextil',
      startAt: '2026-12-01T00:00:00Z',
      endAt: '2026-12-05T00:00:00Z',
    }
    const saida = fundirPorPassagem([outro, doLocal, doBackend])
    expect(saida.map((t) => t.transitPlanet)).toEqual(['Venus', 'Mars'])
  })

  it('não mexe numa lista que já está limpa', () => {
    const lista = [doBackend, segundaPassagem]
    expect(fundirPorPassagem(lista)).toEqual(lista)
  })

  it('aguenta lista vazia e entradas nulas', () => {
    expect(fundirPorPassagem([])).toEqual([])
    expect(fundirPorPassagem([null, undefined, doBackend] as any).length).toBe(1)
  })
})

/**
 * A LIGAÇÃO NO COMPONENTE.
 *
 * ⚠️ O módulo acima pode estar perfeito e a tela continuar duplicando, se
 * `LifeAreaDetailModal` voltar a mesclar as duas fontes com uma chave própria.
 * Foi exatamente assim que o defeito existiu: a lógica de identidade morava
 * dentro do componente, longe de qualquer teste.
 */
describe('a ligação com a tela', () => {
  const fonte = readFileSync(join(__dirname, '..', '..', 'components', 'LifeAreaDetailModal.tsx'), 'utf8')

  /** ⚠️ Sonda: se o arquivo mudar de lugar, isto falha em vez de passar vazio. */
  it('o componente foi encontrado', () => {
    expect(fonte.length, 'LifeAreaDetailModal.tsx não foi lido: nada abaixo seria verificado').toBeGreaterThan(1000)
    expect(fonte.includes('transitItems'), 'o merge das duas fontes mudou de nome').toBe(true)
  })

  /**
   * ⚠️ PROCURA A CHAMADA, NÃO A PALAVRA. A primeira versão deste teste conferia
   * `includes('fundirPorPassagem')` — e passou verdinha com a fusão arrancada do
   * merge, porque o import e o comentário ainda citavam o nome. Mutação pegou.
   */
  it('a tela chama a fusão sobre as duas fontes', () => {
    const chamada = fonte.includes('fundirPorPassagem([...activeTransits, ...fromBackend])')
    expect(chamada, 'o merge voltou a juntar as duas fontes sem fundir as leituras repetidas').toBe(true)
  })

  /**
   * ⚠️ A CHAVE ANTIGA NÃO PODE VOLTAR. Ela comparava orbe com três decimais e
   * a fase — e é o que fazia o mesmo trânsito passar duas vezes.
   */
  it('não voltou a existir chave de identidade com orbe ou fase', () => {
    expect(fonte.includes('buildTransitIdentityKey'), 'a chave instável voltou ao componente').toBe(false)
  })

  /**
   * ⚠️ E O DEDUPE DE EXIBIÇÃO TAMBÉM NÃO PODE DECIDIR POR TEMPO. `transitStableKey`
   * ainda usa as datas, e tudo bem: ele roda DEPOIS da fusão, sobre uma lista já
   * sem as duas leituras do mesmo contato. Se um dia ele voltar a ser o único
   * dedupe, a duplicata volta junto — por isso a fusão precisa vir antes dele.
   */
  it('a fusão acontece antes do dedupe de exibição', () => {
    const posFusao = fonte.indexOf('fundirPorPassagem')
    const posStable = fonte.indexOf('const transitStableKey')
    expect(posFusao, 'a fusão sumiu do componente').toBeGreaterThan(0)
    if (posStable > 0) {
      expect(posFusao, 'o dedupe de exibição passou a rodar antes da fusão').toBeLessThan(posStable)
    }
  })
})
