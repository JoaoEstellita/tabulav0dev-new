import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { placidusCuspides, ehLatitudePolar } from '../placidus'

/**
 * PARIDADE com o gêmeo do backend (`backend/lib/astro/placidus.js`).
 *
 * ⚠️ NASCEU DE UMA AUDITORIA, NÃO DE UM BUG — e é essa a diferença. Os dois
 * arquivos são o mesmo cálculo escrito duas vezes, com 13 identificadores em
 * comum, e nada media se continuavam concordando. Nenhum dos dois lados erra
 * sozinho: eles passam a discordar, e aí o mesmo mapa põe um planeta na casa 6
 * no app e na 7 no WhatsApp, sem erro em lugar nenhum.
 *
 * ⚠️ `ramc` NÃO É O MC ECLÍPTICO. Confundir os dois já custou 2,29° neste
 * repo, e é o tipo de troca que uma reescrita de um lado só refaz.
 *
 * A referência sai de `scripts/gerar-placidus-esperado.js`, no backend.
 */
const ESPERADO = join(__dirname, '..', '..', '..', '..', 'backend', 'tests', 'fixtures', 'placidus-esperado.json')
const temEsperado = existsSync(ESPERADO)

describe('paridade de Placidus com o backend', () => {
  /**
   * ⚠️ A SONDA. Sem ela, um `skipIf` que para de achar o arquivo deixa a
   * paridade de ser verificada e a suíte segue VERDE — foi assim que um assert
   * morto sobreviveu meses neste repo. Aqui, checkout sem backend avisa alto.
   */
  it('a referência do backend existe', () => {
    expect(temEsperado, `referência ausente em ${ESPERADO} — rode scripts/gerar-placidus-esperado.js no backend`).toBe(true)
  })

  it.skipIf(!temEsperado)('as 12 cúspides batem, caso por caso', () => {
    const { casos } = JSON.parse(readFileSync(ESPERADO, 'utf8'))
    expect(casos.length, 'a referência veio vazia: o gerador não produziu caso algum').toBeGreaterThan(50)

    const divergencias: string[] = []
    for (const caso of casos) {
      const meu = placidusCuspides(caso.entrada)
      const dele = caso.cuspides
      const onde = `lat ${caso.entrada.latitude} ramc ${caso.entrada.ramc}`

      if (dele === null || meu === null) {
        if (dele !== meu) divergencias.push(`${onde}: app ${meu === null ? 'null' : 'calculou'}, backend ${dele === null ? 'null' : 'calculou'}`)
        continue
      }
      for (let i = 0; i < 12; i++) {
        // ⚠️ 1e-9 e não igualdade exata: a mesma fórmula em ordem diferente de
        // operações difere no último bit. 1e-9 grau são ~0,1 micrômetro no céu.
        if (Math.abs(meu[i] - dele[i]) > 1e-9) {
          divergencias.push(`${onde} casa ${i + 1}: app ${meu[i].toFixed(6)} ≠ backend ${dele[i].toFixed(6)}`)
        }
      }
    }
    expect(
      divergencias,
      divergencias.length
        ? `os gêmeos de Placidus discordam:\n  ${divergencias.slice(0, 12).join('\n  ')}\n\n` +
          'Corrija nos DOIS lados e regenere a referência (backend/scripts/gerar-placidus-esperado.js).'
        : '',
    ).toEqual([])
  })

  /** ⚠️ A latitude polar é a saída `null` — e os dois lados têm de recusar junto. */
  it.skipIf(!temEsperado)('os dois lados recusam as mesmas latitudes', () => {
    const { casos } = JSON.parse(readFileSync(ESPERADO, 'utf8'))
    const polares = casos.filter((c: { polar: boolean }) => c.polar)
    expect(polares.length, 'a grade perdeu os casos polares: o limite deixou de ser testado').toBeGreaterThan(0)
    for (const caso of polares) {
      expect(ehLatitudePolar(caso.entrada.latitude), `latitude ${caso.entrada.latitude}: o app aceita o que o backend recusa`).toBe(true)
    }
  })
})
