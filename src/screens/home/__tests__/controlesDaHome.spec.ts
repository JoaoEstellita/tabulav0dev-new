import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * OS CONTROLES DA HOME — uma linha, e o astrólogo depois da dúvida.
 *
 * ⚠️ DOIS BOTÕES EM DUAS LINHAS comiam ~44px antes de qualquer conteúdo
 * aparecer, numa tela cuja primeira dobra é o que a pessoa abre o app para
 * ver. Eles não têm o mesmo escopo (um reordena os blocos, o outro troca a
 * visão do status), mas os dois são CONTROLE DA TELA e não conteúdo dela — e
 * é essa a distinção que o olho faz primeiro.
 */
const LF = String.fromCharCode(10)
const limpar = (p: string) => readFileSync(p, 'utf8')
  .split(LF).filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join(LF)

const HOME = limpar(join(__dirname, '..', 'HomeScreen.tsx'))
const FAB = limpar(join(__dirname, '..', '..', '..', 'components', 'AstrologerFab.tsx'))

describe('os controles da Home', () => {
  it('Organizar e a troca de visão dividem uma linha', () => {
    expect(HOME, 'a barra de controles sumiu').toMatch(/styles\.controlesLinha/)
    const i = HOME.indexOf('styles.controlesLinha')
    const bloco = HOME.slice(i, HOME.indexOf('<OrganizarHome', i))
    expect(bloco, 'o Organizar saiu da barra').toMatch(/setOrganizandoHome\(true\)/)
    expect(bloco, 'a troca de visão não está na mesma linha').toMatch(/onPress=\{alternarVisao\}/)
  })

  /** ⚠️ Ele controla o bloco de status: sem o bloco, não controlaria nada. */
  it('a troca de visão só aparece com o bloco de status na tela', () => {
    expect(HOME, 'o botão apareceria sem o bloco que ele controla')
      .toMatch(/ordemDaHome\.includes\('status'\) \?/)
  })

  /**
   * ⚠️ O VÃO ACIMA DA RODA ERA O CABEÇALHO VAZIO. A linha existia só para
   * segurar o botão que subiu; o que restava era margem empurrando o conteúdo
   * para baixo sem dizer nada.
   */
  it('o cabeçalho vazio do status não voltou', () => {
    expect(HOME, 'o cabeçalho vazio voltou a empurrar a roda para baixo')
      .not.toMatch(/styles\.statusCabecalho/)
  })
})

describe('o astrólogo', () => {
  it('a Home só o convida depois do primeiro toque', () => {
    expect(HOME, 'o FAB voltou a ser permanente').toMatch(/<AstrologerFab visivel=\{jaExplorou\} \/>/)
    expect(HOME, 'nada marca que a pessoa explorou').toMatch(/setJaExplorou\(true\)/)
  })

  /**
   * ⚠️ MENSAGEM NÃO-LIDA MANDA MAIS QUE A TELA. Esconder o botão com algo
   * esperando deixaria o badge invisível, e uma proativa que ninguém vê é pior
   * que proativa nenhuma: o envio foi gasto e a pessoa nunca soube.
   */
  it('mensagem não-lida mantém o botão visível de qualquer jeito', () => {
    expect(FAB, 'o botão sumiria com mensagem esperando')
      .toMatch(/if \(!visivel && unread === 0\) return null/)
  })

  /** ⚠️ Não persiste: guardar faria o botão voltar a ser permanente no 2º dia. */
  it('o convite não atravessa a sessão', () => {
    expect(HOME, 'o estado virou persistente e o botão voltaria a ser fixo')
      .not.toMatch(/jaExplorou[\s\S]{0,120}AsyncStorage/)
  })
})
