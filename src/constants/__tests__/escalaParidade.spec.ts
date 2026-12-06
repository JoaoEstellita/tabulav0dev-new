import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  DESTINO, ANCORAS_POR_AREA, ANCORAS_POR_ANEL, ANCORAS_NATAIS_POR_ANEL,
  ANCORAS_DO_DIA, ANCORAS_DA_MEDIA,
  escalaDaArea, escalaDoAnel, escalaDoAnelNatal, escalaDoDia, escalaDaMedia,
} from '../escalaExibida'

/**
 * PARIDADE DA ESCALA EXIBIDA com o gêmeo do backend.
 *
 * ⚠️ ESTE É O NÚMERO QUE A PESSOA LÊ, e ele já discordou de si mesmo: em
 * 03/11 o mesmo dia saiu AMOR 58% no modal e "neutro (40)" no cartão de
 * Momento, porque um caminho remapeava e o outro não. O conserto foi de um
 * lado; nada impedia os dois arquivos de voltarem a andar separados.
 *
 * ⚠️ O QUE SE COMPARA É A CURVA INTEIRA, não um ponto. Ela é linear por
 * trechos, e o erro mora nos JOELHOS entre âncoras — trocar uma âncora move
 * uma faixa estreita de brutos e deixa o resto igual. Por isso a referência
 * varre 0..100 de meio em meio ponto, nas 8 áreas, nos 8 anéis, nos 8 anéis
 * natais, no dia e na média.
 *
 * Gerada por `scripts/gerar-escala-esperada.js`, no backend.
 */
const ESPERADO = join(__dirname, '..', '..', '..', '..', 'backend', 'tests', 'fixtures', 'escala-esperada.json')
const temEsperado = existsSync(ESPERADO)
const ref = temEsperado ? JSON.parse(readFileSync(ESPERADO, 'utf8')) : null

describe('paridade da escala exibida com o backend', () => {
  /**
   * ⚠️ A SONDA. Um `skipIf` que para de achar o arquivo deixaria tudo abaixo
   * sem verificar, com a suíte VERDE — a forma como um assert morto já
   * sobreviveu meses aqui.
   */
  it('a referência do backend existe e não está vazia', () => {
    expect(temEsperado, `referência ausente em ${ESPERADO} — rode scripts/gerar-escala-esperada.js no backend`).toBe(true)
    expect(ref?.brutos?.length ?? 0, 'a referência veio sem brutos: nada seria comparado').toBeGreaterThan(100)
  })

  /** ⚠️ O DESTINO É O CONTRATO. Mudá-lo de um lado só reescala o app inteiro. */
  it.skipIf(!temEsperado)('o destino da curva é o mesmo', () => {
    expect(DESTINO, 'o destino da escala divergiu: a curva inteira mudou de um lado só').toEqual(ref.destino)
  })

  /**
   * ⚠️ AS TABELAS, CHAVE POR CHAVE. Uma área a mais num lado significa que o
   * outro cai no fallback para ela — sem erro, com número errado.
   */
  it.skipIf(!temEsperado)('as tabelas de âncoras têm as mesmas chaves e os mesmos valores', () => {
    const tabelas: Array<[string, Record<string, number[]>, Record<string, number[]>]> = [
      ['por área', ANCORAS_POR_AREA, ref.ancorasPorArea],
      ['por anel', ANCORAS_POR_ANEL, ref.ancorasPorAnel],
      ['natais por anel', ANCORAS_NATAIS_POR_ANEL, ref.ancorasNataisPorAnel],
    ]
    const problemas: string[] = []
    for (const [nome, meu, dele] of tabelas) {
      const minhas = Object.keys(meu).sort()
      const delas = Object.keys(dele).sort()
      if (minhas.join(',') !== delas.join(',')) {
        problemas.push(`${nome}: chaves divergem — app [${minhas}] vs backend [${delas}]`)
        continue
      }
      for (const k of minhas) {
        if (JSON.stringify(meu[k]) !== JSON.stringify(dele[k])) {
          problemas.push(`${nome} ${k}: app [${meu[k]}] ≠ backend [${dele[k]}]`)
        }
      }
    }
    if (JSON.stringify(ANCORAS_DO_DIA) !== JSON.stringify(ref.ancorasDoDia)) {
      problemas.push(`do dia: app [${ANCORAS_DO_DIA}] ≠ backend [${ref.ancorasDoDia}]`)
    }
    if (JSON.stringify(ANCORAS_DA_MEDIA) !== JSON.stringify(ref.ancorasDaMedia)) {
      problemas.push(`da média: app [${ANCORAS_DA_MEDIA}] ≠ backend [${ref.ancorasDaMedia}]`)
    }
    expect(problemas, problemas.join('\n  ')).toEqual([])
  })

  it.skipIf(!temEsperado)('a curva inteira bate, bruto por bruto', () => {
    const divergencias: string[] = []
    const comparar = (rotulo: string, fn: (b: number) => number | null, esperados: Array<number | null>) => {
      ref.brutos.forEach((bruto: number, i: number) => {
        const meu = fn(bruto)
        if (meu !== esperados[i]) divergencias.push(`${rotulo} bruto ${bruto}: app ${meu} ≠ backend ${esperados[i]}`)
      })
    }
    for (const area of Object.keys(ref.areas)) comparar(`área ${area}`, (b) => escalaDaArea(area, b), ref.areas[area])
    for (const anel of Object.keys(ref.aneis)) comparar(`anel ${anel}`, (b) => escalaDoAnel(anel, b), ref.aneis[anel])
    for (const anel of Object.keys(ref.aneisNatais)) comparar(`anel natal ${anel}`, (b) => escalaDoAnelNatal(anel, b), ref.aneisNatais[anel])
    comparar('dia', escalaDoDia, ref.dia)
    comparar('média', escalaDaMedia, ref.media)

    expect(
      divergencias,
      divergencias.length
        ? `a escala exibida discorda entre app e backend (${divergencias.length} pontos):\n  ` +
          divergencias.slice(0, 12).join('\n  ') +
          '\n\nCorrija nos DOIS lados e regenere (backend/scripts/gerar-escala-esperada.js).'
        : '',
    ).toEqual([])
  })

  /**
   * ⚠️ A CHAVE QUE NÃO EXISTE É O CASO PERIGOSO. Fallback diferente nos dois
   * lados não dá erro: dá número. Foi assim que um título curado nunca
   * apareceu, por meses, sem nada ficar vermelho.
   */
  it.skipIf(!temEsperado)('uma área desconhecida cai no mesmo fallback dos dois lados', () => {
    const meus = ref.brutos.map((b: number) => escalaDaArea('nao-existe-esta-area', b))
    expect(meus, 'o fallback de área desconhecida divergiu: mesmo dado, número diferente').toEqual(ref.areaInexistente)
  })

  /** ⚠️ E o que NÃO é número tem de ser recusado igual nos dois. */
  it.skipIf(!temEsperado)('as entradas inválidas são recusadas igual', () => {
    const invalidos = [null, undefined, NaN, -1, 101, '', 'abc']
    for (const area of Object.keys(ref.invalidos.areas)) {
      const meus = invalidos.map((b) => escalaDaArea(area, b))
      expect(meus, `área ${area}: entrada inválida tratada diferente do backend`).toEqual(ref.invalidos.areas[area])
    }
    expect(invalidos.map((b) => escalaDoDia(b)), 'dia: entrada inválida tratada diferente').toEqual(ref.invalidos.dia)
  })
})
