import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TRANSIT_APHORISMS_PTBR } from '../../data/transitAphorismsPtBR'
import { resolveTransitAphorism } from '../transitAphorism'

/**
 * A FRASE DE EFEITO DO TRÂNSITO — e por que ela não aparecia.
 *
 * ⚠️ O SLOT EXISTIA E ESTAVA VAZIO. `ReadingDetailModal` aceita `epigraph`
 * desde sempre, `resolveTransitAphorism` já resolvia a chave, e os modais de
 * área e de grupo já ligavam os dois. Só a leitura do dia não ligava — e é a
 * que mais gente abre.
 *
 * ⚠️ E A COBERTURA ESTAVA TORTA. Medido antes de escrever uma linha: o catálogo
 * tinha Sol 30, Lua 16, Vênus 15 como alvo, contra Meio do Céu 5, Ascendente 1
 * e ZERO no Fundo do Céu e no Descendente. Só que, em 60 contas reais, seis dos
 * quinze pares mais frequentes têm um ÂNGULO como alvo. Quem tinha o céu
 * mexendo nos ângulos via o slot vazio sempre.
 */
describe('o catálogo de aforismos', () => {
  const chaves = Object.keys(TRANSIT_APHORISMS_PTBR)

  /** ⚠️ Sonda: catálogo vazio faria todo teste abaixo passar sem medir nada. */
  it('tem conteúdo', () => {
    expect(chaves.length, 'o catálogo de aforismos ficou vazio').toBeGreaterThan(100)
  })

  /**
   * ⚠️ CHAVE REPETIDA SOBRESCREVE EM SILÊNCIO. Em object literal a segunda
   * vence e a primeira some sem erro — aconteceu neste arquivo ao escrever o
   * lote dos ângulos, e só uma contagem pegou.
   */
  it('não tem chave repetida', () => {
    const fonte = readFileSync(join(__dirname, '..', '..', 'data', 'transitAphorismsPtBR.ts'), 'utf8')
    const noArquivo = [...fonte.matchAll(/'(transit:[^']+)':/g)].map((m) => m[1])
    expect(noArquivo.length, 'a varredura do arquivo não achou chave alguma').toBeGreaterThan(100)

    const repetidas = noArquivo.filter((k, i) => noArquivo.indexOf(k) !== i)
    expect(
      [...new Set(repetidas)],
      'chave repetida: a segunda sobrescreve a primeira sem erro nenhum',
    ).toEqual([])
  })

  /** ⚠️ Toda chave no formato que `buildCatalogTransitKey` produz, ou nunca casa. */
  it('toda chave segue o formato planeta|aspecto|alvo', () => {
    const fora = chaves.filter((k) => !/^transit:[a-z_]+\|[a-z_]+\|[a-z_0-9]+$/.test(k))
    expect(fora, 'chave fora do formato nunca vai casar com nada').toEqual([])
  })

  /** ⚠️ Aforismo vazio é pior que ausente: abre o slot e não diz nada. */
  it('nenhum aforismo é vazio nem truncado', () => {
    const ruins = Object.entries(TRANSIT_APHORISMS_PTBR)
      .filter(([, frase]) => !frase || frase.trim().length < 12 || !/[.!?]$/.test(frase.trim()))
      .map(([k]) => k)
    expect(ruins, 'aforismo vazio, curto demais ou sem pontuação final').toEqual([])
  })

  /**
   * ⚠️ OS QUATRO ÂNGULOS PRECISAM EXISTIR. Era aqui que a cobertura doía: os
   * trânsitos mais frequentes caem sobre eles, e dois tinham zero frases.
   */
  it('os quatro ângulos têm frases', () => {
    const porAlvo: Record<string, number> = {}
    for (const k of chaves) {
      const alvo = k.split('|')[2]
      porAlvo[alvo] = (porAlvo[alvo] || 0) + 1
    }
    for (const angulo of ['ascendente', 'descendente', 'meio_do_ceu', 'fundo_do_ceu']) {
      expect(porAlvo[angulo] || 0, `${angulo} ficou sem nenhum aforismo`).toBeGreaterThan(0)
    }
  })
})

/**
 * ⚠️ A RESOLUÇÃO, NÃO SÓ A TABELA. Uma chave escrita certa na tabela e um
 * trânsito que gera outra normalização dão o mesmo resultado de não ter nada —
 * e esse é o defeito invisível que este projeto já pagou com os títulos de
 * Ascendente e Meio do Céu.
 */
describe('a resolução a partir do trânsito', () => {
  it('acha a frase dos pares frequentes medidos na base', () => {
    const casos = [
      { transitPlanet: 'Pluto', type: 'conjuncao', natalPlanet: 'MC' },
      { transitPlanet: 'Pluto', type: 'oposicao', natalPlanet: 'IC' },
      { transitPlanet: 'Neptune', type: 'quincuncio', natalPlanet: 'DSC' },
      { transitPlanet: 'Jupiter', type: 'trigono', natalPlanet: 'Mercury' },
      { transitPlanet: 'Uranus', type: 'trigono', natalPlanet: 'MC' },
      { transitPlanet: 'Pluto', type: 'sesquiquadratura', natalPlanet: 'Moon' },
    ]
    const semFrase = casos.filter((c) => !resolveTransitAphorism(c, 'pt-BR'))
    expect(
      semFrase.map((c) => `${c.transitPlanet}|${c.type}|${c.natalPlanet}`),
      'par frequente ficou sem frase: a epígrafe abre vazia para muita gente',
    ).toEqual([])
  })

  /** ⚠️ A sigla do ângulo tem de resolver igual ao nome por extenso. */
  it('MC e Meio do Céu levam à mesma frase', () => {
    const porSigla = resolveTransitAphorism({ transitPlanet: 'Pluto', type: 'conjuncao', natalPlanet: 'MC' }, 'pt-BR')
    const porNome = resolveTransitAphorism(
      { transitPlanet: 'Pluto', type: 'conjuncao', natalPlanet: 'Meio do Céu' },
      'pt-BR',
    )
    expect(porSigla, 'a sigla não resolveu').toBeTruthy()
    expect(porNome, 'o nome por extenso não resolveu como a sigla').toBe(porSigla)
  })

  /** ⚠️ Só pt-BR tem catálogo: os outros idiomas devolvem null, não português. */
  it('não devolve português para outro idioma', () => {
    const transito = { transitPlanet: 'Pluto', type: 'conjuncao', natalPlanet: 'MC' }
    for (const lang of ['en-US', 'es-ES', 'it-IT']) {
      expect(resolveTransitAphorism(transito, lang), `${lang} recebeu texto em português`).toBeNull()
    }
  })

  it('devolve null sem explodir para entrada inválida', () => {
    for (const ruim of [null, undefined, {}, { transitPlanet: 'Nibiru', type: 'x', natalPlanet: 'y' }]) {
      expect(resolveTransitAphorism(ruim, 'pt-BR')).toBeNull()
    }
  })
})
