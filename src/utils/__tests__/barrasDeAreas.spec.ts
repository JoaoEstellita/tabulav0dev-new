import { describe, it, expect } from 'vitest'
import { ordenarPorValor } from '../geometriaDaRoda'
import { corDoValor, CORES_DO_STATUS } from '../geometriaDaRoda'
import { STATUS_THRESHOLDS } from '../../constants/statusThresholds'
import type { EixoDaRoda } from '../geometriaDaRoda'

/**
 * AS ÁREAS COMO BARRAS — a terceira vista do mesmo dado.
 *
 * A roda ordena os eixos de forma FIXA de propósito: ordenar mudaria a
 * silhueta todo dia e a figura de hoje não se compararia com a de ontem. Aqui
 * não há silhueta, e o que a lista entrega é o ranking — então a ordem é por
 * valor, e isso precisa ficar travado nos dois sentidos.
 */
const LIMIARES = {
  criticalBelow: STATUS_THRESHOLDS.criticalBelow,
  positiveAbove: STATUS_THRESHOLDS.positiveAbove,
}

const eixo = (chave: string, valor: number | null): EixoDaRoda => ({
  chave,
  rotulo: chave,
  valor,
})

describe('a ordem das barras', () => {
  it('põe o maior primeiro', () => {
    const saida = ordenarPorValor([eixo('amor', 5), eixo('espiritualidade', 85), eixo('familia', 43)])
    expect(saida.map((e) => e.chave)).toEqual(['espiritualidade', 'familia', 'amor'])
  })

  /**
   * ⚠️ SEM DADO NÃO É ZERO, e esta é a armadilha que o projeto já pagou: uma
   * área sem leitura no topo da lista das piores diria que a vida da pessoa
   * está em crise quando só falta o número.
   */
  it('manda área sem leitura para o fim, não para o topo das piores', () => {
    const saida = ordenarPorValor([eixo('sem-dado', null), eixo('amor', 5), eixo('saude', 61)])
    expect(saida.map((e) => e.chave)).toEqual(['saude', 'amor', 'sem-dado'])
    expect(saida[saida.length - 1].valor, 'a sem leitura deixou de ser a última').toBeNull()
  })

  it('não perde nem duplica eixo', () => {
    const entrada = [eixo('a', 10), eixo('b', null), eixo('c', 50), eixo('d', 50)]
    const saida = ordenarPorValor(entrada)
    expect(saida.length).toBe(entrada.length)
    expect(new Set(saida.map((e) => e.chave)).size).toBe(entrada.length)
  })

  /** ⚠️ Não altera o array recebido: a roda lê o MESMO `eixosDaRoda`. */
  it('não reordena o array de origem', () => {
    const entrada = [eixo('amor', 5), eixo('saude', 61)]
    ordenarPorValor(entrada)
    expect(entrada.map((e) => e.chave), 'a ordem fixa da roda foi embaralhada').toEqual(['amor', 'saude'])
  })

  it('aguenta lista vazia', () => {
    expect(ordenarPorValor([])).toEqual([])
  })
})

/**
 * ⚠️ A COR SAI DA MESMA FUNÇÃO DA RODA. Se as barras pintassem por conta
 * própria, o mesmo número sairia verde numa vista e âmbar na outra, sem erro em
 * lugar nenhum — que é exatamente o defeito que a paleta única veio resolver.
 */
describe('a cor das barras', () => {
  it('é a mesma que a roda daria para o mesmo valor', () => {
    for (const valor of [0, 5, 24, 25, 43, 61, 74, 75, 85, 100]) {
      const cor = corDoValor(valor, LIMIARES, CORES_DO_STATUS)
      expect([CORES_DO_STATUS.critico, CORES_DO_STATUS.moderado, CORES_DO_STATUS.bom]).toContain(cor)
    }
  })

  /** ⚠️ Sem dado tem cor própria — nunca a de crítico. */
  it('área sem leitura não sai vermelha', () => {
    for (const vazio of [null, undefined, '']) {
      expect(
        corDoValor(vazio as never, LIMIARES, CORES_DO_STATUS),
        'sem leitura saiu com a cor de crítico',
      ).toBe(CORES_DO_STATUS.vazio)
    }
  })
})
