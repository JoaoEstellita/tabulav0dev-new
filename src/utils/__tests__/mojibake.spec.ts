import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * MOJIBAKE — texto que já foi lido no encoding errado e ficou gravado assim.
 *
 * ⚠️ ACHADO EM AUDITORIA, NÃO POR QUEIXA. `RealAstrologyEngine.ts` tinha 681
 * trechos onde um emoji e cada letra acentuada apareciam como três ou quatro
 * caracteres latinos. Veio de salvar conteúdo UTF-8 como cp1252 — duas vezes,
 * que é o que explica cada letra acentuada ocupar quatro caracteres.
 *
 * ⚠️ POR QUE NINGUÉM VIU. Os 17 trechos que eram texto de usuário iam para
 * `recommendations`, e nenhuma tela lê esse campo — `synastry.ts` consome só
 * `natalPlanets`, `natalHouses` e `natalAscendant`. Era lixo invisível à espera
 * de alguém expor o campo: não quebrava nada, e apareceria pronto no dia em que
 * a tela crescesse.
 *
 * ⚠️ ESTE ARQUIVO NÃO ESCREVE MOJIBAKE NENHUM. Todas as sequências nascem de
 * `fromCharCode`, porque gravá-las no texto faz o teste acusar a si mesmo —
 * aconteceu na primeira versão deste arquivo. A mesma precaução que o
 * `caractereDeControle.spec.ts` toma com os caracteres de controle.
 *
 * ⚠️ CATRACA, NÃO ZERO. O resíduo são emojis cujos bytes finais se perderam:
 * `decode` não tem o que reconstruir, e adivinhar qual emoji era seria inventar
 * conteúdo. O teto pode CAIR, nunca subir.
 *
 * ⚠️ UMA TENTATIVA MINHA DE LIMPAR O RESÍDUO PIOROU O ARQUIVO: a regex consumia
 * o range U+0080..U+00FF depois do prefixo, e as letras acentuadas moram nesse
 * range — comeu acento bom junto, e "cálculos" virou "clculos". A prova que eu
 * tinha checava só inserção de ASCII, não remoção de texto válido. Reparo de
 * encoding precisa provar as DUAS pontas.
 */

/** O A-tilde maiúsculo: prefixo de todo caractere UTF-8 relido como cp1252. */
const P = String.fromCharCode(0xc3)

/**
 * Os prefixos de mojibake, montados em runtime — letra acentuada
 * duplo-encodada, emoji de quatro bytes e o seletor de variação.
 */
const MOJIBAKE = new RegExp(
  [
    P + String.fromCharCode(0x83, 0xc2) + '.',
    P + String.fromCharCode(0xb0, 0xc5, 0xb8),
    P + String.fromCharCode(0xa2, 0xc5),
    P + String.fromCharCode(0xa2, 0xc2),
    P + String.fromCharCode(0x82, 0xc2),
    P + String.fromCharCode(0xaf, 0xc2, 0xb8, 0xc2),
  ].join('|'),
  'g',
)

/** Teto por arquivo. Só pode diminuir. Arquivo fora da lista tem de ter zero. */
const TETO: Record<string, number> = {
  'src/services/astrology/RealAstrologyEngine.ts': 41,
}

const arquivos = (dir: string, fora: string[] = []): string[] => {
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome)
    if (statSync(caminho).isDirectory()) arquivos(caminho, fora)
    else if (/\.(ts|tsx)$/.test(nome)) fora.push(caminho.replace(/\\/g, '/'))
  }
  return fora
}

describe('mojibake no código', () => {
  const todos = arquivos('src')

  /** ⚠️ A SONDA: varredura que para de achar arquivo passa dizendo "tudo limpo". */
  it('a varredura encontra os arquivos', () => {
    expect(todos.length, 'a varredura não achou arquivo: o teste abaixo não mediria nada').toBeGreaterThan(400)
    expect(todos.some((f) => f.includes('RealAstrologyEngine')), 'o arquivo com o teto saiu da varredura').toBe(true)
  })

  /**
   * ⚠️ E A SONDA DO PADRÃO. Um regex que não casa com nada também passa calado
   * — foi o defeito do byte 0x08 que sobreviveu meses neste repo.
   */
  it('o padrão reconhece mojibake e não acusa pt-BR correto', () => {
    const corrompido = P + String.fromCharCode(0x83, 0xc2, 0xa1) + 'lculos'
    expect(corrompido.match(MOJIBAKE), 'o padrão deixou de reconhecer mojibake conhecido').toBeTruthy()
    expect(
      'ação, coração, não, cálculos, área, informação — 🌟',
      'texto correto não pode casar',
    ).toBeTruthy()
    expect(
      'ação, coração, não, cálculos, área, informação — 🌟'.match(MOJIBAKE),
      'o padrão acusa pt-BR correto: ele reprovaria texto bom',
    ).toBeNull()
  })

  it('nenhum arquivo passa do seu teto', () => {
    const problemas: string[] = []
    for (const f of todos) {
      const achados = readFileSync(f, 'utf8').match(MOJIBAKE)
      const quantos = achados ? achados.length : 0
      const teto = TETO[f] ?? 0
      if (quantos > teto) {
        problemas.push(
          teto === 0
            ? `${f}: ${quantos} trecho(s) com encoding corrompido`
            : `${f}: ${quantos} trechos, teto é ${teto}`,
        )
      }
    }
    expect(
      problemas,
      problemas.length
        ? `texto gravado no encoding errado:\n  ${problemas.join('\n  ')}\n\n` +
          'Repare com encode("cp1252").decode("utf-8") e prove que só caracteres\n' +
          'não-ASCII mudaram: o esqueleto ASCII do arquivo tem de ficar idêntico.'
        : '',
    ).toEqual([])
  })

  /** ⚠️ A CATRACA ANDA: teto maior que o real é folga para piorar de novo. */
  it('o teto não tem folga sobrando', () => {
    const folga: string[] = []
    for (const [f, teto] of Object.entries(TETO)) {
      const achados = readFileSync(f, 'utf8').match(MOJIBAKE)
      const quantos = achados ? achados.length : 0
      if (quantos < teto) folga.push(`${f}: tem ${quantos}, teto ${teto} — baixe o teto para ${quantos}`)
    }
    expect(folga, folga.join('\n  ')).toEqual([])
  })
})
