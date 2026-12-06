import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { LIFE_AREA_ORDER, LIFE_AREA_ATTRIBUTION, normalizeLifeArea } from '../lifeAreas'

/**
 * PARIDADE DAS ÁREAS DA VIDA com o backend.
 *
 * ⚠️ A ATRIBUIÇÃO ESTÁ ESCRITA TRÊS VEZES: aqui, em
 * `backend/lib/constants/lifeAreas.js` e em `backend/lib/status/status-engine.js`
 * (como `LIFE_AREAS`). As três concordavam quando este teste nasceu, em
 * auditoria — não por um bug, e é por isso que ele existe: ninguém saberia se
 * parassem de concordar.
 *
 * ⚠️ DIVERGIR AQUI NÃO DÁ ERRO, DÁ OUTRA ÁREA. Mudar a casa de "amor" de um
 * lado só faz o mesmo trânsito contar em "amor" no app e em "família" no
 * servidor, cada número coerente consigo mesmo.
 *
 * ⚠️ O NORMALIZADOR TAMBÉM ENTRA. Ele tira acento com `/[\u0300-\u036f]/`
 * porque o Hermes não tem `\p{...}`, e `normalize` pode ser no-op sem Intl —
 * é um trecho que já se provou sensível ao aparelho, e o teste compara a SAÍDA,
 * não o código.
 *
 * Gerada por `scripts/gerar-areas-esperadas.js`, no backend.
 */
const ESPERADO = join(__dirname, '..', '..', '..', '..', 'backend', 'tests', 'fixtures', 'areas-esperadas.json')
const temEsperado = existsSync(ESPERADO)
const ref = temEsperado ? JSON.parse(readFileSync(ESPERADO, 'utf8')) : null

describe('paridade das áreas da vida com o backend', () => {
  /** ⚠️ A SONDA: sem ela, um `skipIf` cego deixaria tudo abaixo sem verificar. */
  it('a referência do backend existe e tem as oito áreas', () => {
    expect(temEsperado, `referência ausente em ${ESPERADO} — rode scripts/gerar-areas-esperadas.js no backend`).toBe(true)
    expect(ref?.ordem?.length ?? 0, 'a referência veio sem áreas: nada seria comparado').toBe(8)
    expect(Object.keys(ref?.atribuicao ?? {}).length, 'a referência veio sem a tabela de atribuição').toBe(8)
  })

  /**
   * ⚠️ A ORDEM É O QUE A RODA DESENHA. Trocar duas áreas de lugar num lado só
   * gira os rótulos sem mexer nos números: cada setor fica com o valor do
   * vizinho, e a roda continua bonita.
   */
  it.skipIf(!temEsperado)('as áreas e a ordem delas são as mesmas', () => {
    expect(LIFE_AREA_ORDER, 'a ordem das áreas divergiu: a roda rotula um setor com o número de outro').toEqual(ref.ordem)
  })

  it.skipIf(!temEsperado)('a tabela de casa/planeta bate, área por área', () => {
    const problemas: string[] = []
    for (const area of ref.ordem as string[]) {
      const meu = (LIFE_AREA_ATTRIBUTION as Record<string, { houses: number[]; planets: string[]; weight: number }>)[area]
      const dele = ref.atribuicao[area]
      if (!meu) { problemas.push(`${area}: existe no backend e não no app`); continue }
      if (JSON.stringify(meu.houses) !== JSON.stringify(dele.houses)) {
        problemas.push(`${area} casas: app [${meu.houses}] ≠ backend [${dele.houses}]`)
      }
      if (JSON.stringify(meu.planets) !== JSON.stringify(dele.planets)) {
        problemas.push(`${area} planetas: app [${meu.planets}] ≠ backend [${dele.planets}]`)
      }
      if (meu.weight !== dele.weight) problemas.push(`${area} peso: app ${meu.weight} ≠ backend ${dele.weight}`)
    }
    const sobrando = Object.keys(LIFE_AREA_ATTRIBUTION).filter((a) => !ref.atribuicao[a])
    for (const a of sobrando) problemas.push(`${a}: existe no app e não no backend`)
    expect(
      problemas,
      problemas.length
        ? `a atribuição de áreas discorda:\n  ${problemas.join('\n  ')}\n\n` +
          'Corrija nos TRÊS lugares (app, lib/constants/lifeAreas.js, status-engine) e regenere.'
        : '',
    ).toEqual([])
  })

  /**
   * ⚠️ O NORMALIZADOR, PELA SAÍDA. Comparar o código não serviria: os dois são
   * iguais hoje e o que interessa é o que devolvem para acento, maiúscula,
   * sinônimo em inglês e chave que não existe.
   */
  it.skipIf(!temEsperado)('o normalizador responde igual, entrada por entrada', () => {
    const divergencias: string[] = []
    for (const { dado, saida } of ref.entradas as Array<{ dado: unknown; saida: string | null }>) {
      const entrada = dado === '__undefined__' ? undefined : dado
      const meu = normalizeLifeArea(entrada as string | null | undefined)
      if (meu !== saida) divergencias.push(`${JSON.stringify(entrada)}: app ${JSON.stringify(meu)} ≠ backend ${JSON.stringify(saida)}`)
    }
    expect(
      divergencias,
      divergencias.length ? `o normalizador discorda:\n  ${divergencias.join('\n  ')}` : '',
    ).toEqual([])
  })
})
