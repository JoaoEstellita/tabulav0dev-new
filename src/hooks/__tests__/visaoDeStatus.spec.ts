import { describe, it, expect } from 'vitest'
import {
  VISTAS_POR_ESCOPO,
  ehVisaoValida,
  proximaVisao,
  type EscopoDaVisao,
  type VisaoDeStatus,
} from '../useVisaoDeStatus'

/**
 * COMO O STATUS DAS OITO ÁREAS APARECE, e por que não é a mesma coisa em todo
 * lugar.
 *
 * A Home ganhou uma terceira vista — BARRAS — que entrega os oito números em
 * quatro linhas de 20px, usando a largura que a roda desperdiça em volta do
 * octógono. No grupo ela fica de fora de propósito: lá são várias pessoas na
 * mesma tela, e oito barras por membro viram a parede de números que a roda
 * existe para evitar.
 *
 * ⚠️ O BOTÃO É UM SÓ e gira entre as opções. Um seletor de três posições
 * custaria o dobro da largura numa barra de controles onde já moram dois
 * botões — foi essa a razão de juntar "Organizar" e "Roda" numa linha.
 */
const ESCOPOS: EscopoDaVisao[] = ['home', 'grupo']

describe('as vistas de cada escopo', () => {
  it('a Home oferece as três, o grupo só duas', () => {
    expect(VISTAS_POR_ESCOPO.home).toEqual(['barras', 'roda', 'fichas'])
    expect(VISTAS_POR_ESCOPO.grupo, 'barras no grupo vira parede de números').toEqual(['roda', 'fichas'])
  })

  /** ⚠️ Nenhum escopo pode ficar sem opção: um botão que não gira é um botão morto. */
  it('todo escopo tem pelo menos duas vistas', () => {
    for (const escopo of ESCOPOS) {
      expect(VISTAS_POR_ESCOPO[escopo].length, `${escopo} ficou sem para onde alternar`).toBeGreaterThan(1)
    }
  })

  it('não repete vista dentro do mesmo escopo', () => {
    for (const escopo of ESCOPOS) {
      const vistas = VISTAS_POR_ESCOPO[escopo]
      expect(new Set(vistas).size, `${escopo} repete vista e o ciclo ficaria preso`).toBe(vistas.length)
    }
  })
})

describe('a validação da vista guardada', () => {
  it('aceita o que o escopo oferece', () => {
    expect(ehVisaoValida('home', 'barras')).toBe(true)
    expect(ehVisaoValida('home', 'roda')).toBe(true)
    expect(ehVisaoValida('home', 'fichas')).toBe(true)
    expect(ehVisaoValida('grupo', 'roda')).toBe(true)
    expect(ehVisaoValida('grupo', 'fichas')).toBe(true)
  })

  /**
   * ⚠️ O CASO QUE MOTIVOU A FUNÇÃO. A chave do grupo foi gravada por uma versão
   * que não conhecia `barras`; se alguém copiar o valor da Home para lá, ou se
   * um escopo perder uma opção, a tela não pode acordar numa vista que ele não
   * sabe desenhar.
   */
  it('recusa vista que o escopo não oferece', () => {
    expect(ehVisaoValida('grupo', 'barras'), 'o grupo não desenha barras').toBe(false)
  })

  it('recusa lixo, nulo e chave de versão futura', () => {
    for (const valor of [null, undefined, '', 'roda ', 'RODA', 'grade', 0, {}, []]) {
      expect(ehVisaoValida('home', valor), `aceitou ${JSON.stringify(valor)}`).toBe(false)
    }
  })
})

describe('o ciclo do botão', () => {
  /** ⚠️ A ordem é a da lista: barras, roda, fichas — e volta ao começo. */
  it('gira pelas três na Home e fecha o ciclo', () => {
    expect(proximaVisao('home', 'barras')).toBe('roda')
    expect(proximaVisao('home', 'roda')).toBe('fichas')
    expect(proximaVisao('home', 'fichas')).toBe('barras')
  })

  it('no grupo alterna entre as duas', () => {
    expect(proximaVisao('grupo', 'roda')).toBe('fichas')
    expect(proximaVisao('grupo', 'fichas')).toBe('roda')
  })

  /**
   * ⚠️ TODA VISTA TEM DE SER ALCANÇÁVEL. Um ciclo que pula uma opção a torna
   * invisível para sempre — e ninguém reporta o que nunca viu.
   */
  it('girando a partir de qualquer ponto, passa por todas', () => {
    for (const escopo of ESCOPOS) {
      const vistas = VISTAS_POR_ESCOPO[escopo]
      for (const inicio of vistas) {
        const vistos = new Set<VisaoDeStatus>([inicio])
        let atual = inicio
        for (let i = 0; i < vistas.length; i++) {
          atual = proximaVisao(escopo, atual)
          vistos.add(atual)
        }
        expect(vistos.size, `${escopo}: partindo de ${inicio} não se alcança toda vista`).toBe(vistas.length)
        expect(atual, `${escopo}: o ciclo não volta ao início`).toBe(inicio)
      }
    }
  })

  /**
   * ⚠️ VISTA DESCONHECIDA NÃO PODE TRAVAR O BOTÃO. Se a chave guardada ficou
   * de uma versão anterior, o primeiro toque tem de levar a algum lugar.
   */
  it('vista de fora do escopo cai na primeira', () => {
    expect(proximaVisao('grupo', 'barras' as VisaoDeStatus)).toBe('roda')
    expect(proximaVisao('home', 'grade' as unknown as VisaoDeStatus)).toBe('barras')
  })
})
