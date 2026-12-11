import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A ordem de leitura da Home.
 *
 * Escorregou três vezes seguidas durante o ajuste no aparelho, sempre do mesmo
 * jeito: um bloco novo entrava no meio e quebrava a sequência. A ordem não é
 * estética — é o roteiro da leitura:
 *
 *   "Seu dia"  → a resposta, para quem abre o app de manhã e não quer mais nada
 *   emoções    → que tom o dia tende a ter, em palavras que qualquer um entende
 *   status     → onde isso pega na vida, em roda OU em fichas (alternável)
 *   roda natal → o céu que produziu tudo isso
 *   grade      → o mesmo céu em tabela (sai dentro do componente da roda)
 *   filtro     → a porta para o detalhe planeta a planeta
 *   o resto    → card de trânsitos, céu coletivo
 *
 * Do MAIS IMEDIATO para o mais técnico. É o inverso do roteiro que esta Home
 * teve por meses (céu primeiro, do mecanismo para o significado): a ordem
 * antiga pedia que a pessoa atravessasse uma roda natal e uma grade de cem
 * símbolos antes de chegar na parte que ela entende de graça.
 *
 * ⚠️ RODA E GRADE SÃO CONTÍGUAS. O filtro morava entre as duas (no slot
 * `entreRodaEGrade`, porque a grade vive dentro do componente da roda) e saiu
 * a pedido: ali ele separava duas visões da mesma coisa. Agora fica depois das
 * emoções, onde a leitura já fechou.
 *
 * ⚠️ As duas visões do status dividem um bloco só. Antes a roda ficava em cima
 * e as fichas lá embaixo — os MESMOS oito números em dois pontos da tela, com
 * a pessoa rolando duas vezes pela mesma informação.
 *
 * ⚠️ O QUE ESTE ARQUIVO MEDE MUDOU, e vale ler antes de confiar nele.
 *
 * Três dos blocos — céu, status e emoções — não estão mais escritos em
 * sequência fixa: saem de `useOrdemDaHome` e a pessoa escolhe a ordem no app.
 * O que estas checagens garantem é a ordem PADRÃO, a que vale para quem nunca
 * mexeu, lendo a posição no fonte. A ordem de render de quem já escolheu outra
 * é problema do hook, e está coberta em `utils/__tests__/ordemDaHomePref`.
 *
 * Continua valendo a pena: o padrão é o que a esmagadora maioria vê, e foi
 * justamente ele que escorregou três vezes.
 *
 * Nada disso quebra se mudar de lugar: a tela continua montando, os testes de
 * render continuam passando, e só a leitura fica pior.
 */

const raiz = join(__dirname, '..', '..', '..')
const HOME = readFileSync(join(raiz, 'screens', 'home', 'HomeScreen.tsx'), 'utf-8')
const RODA = readFileSync(join(raiz, 'screens', 'cosmos', 'NatalChartWheelScreen.tsx'), 'utf-8')

const pos = (t: string) => HOME.indexOf(t)

describe('ordem dos blocos da Home', () => {
  it('é "Seu dia", emoções, status, roda, grade, filtro, resto', () => {
    const frase = pos('<FraseDoDia')
    const natal = pos('<NatalChartWheelContent')
    const status = pos('<RodaDeStatus')
    const fichas = pos('<AreaCardItem')
    const emocoes = pos('<ClimaEmocional')
    const filtro = pos('<PlanetQuickNav')
    const banners = pos('<NotificationOptInBanner')
    const coletiva = pos('<HomeCollectiveGrid />')

    for (const [nome, v] of Object.entries({ frase, natal, status, fichas, emocoes, filtro, banners, coletiva })) {
      expect(v, `bloco ${nome} não encontrado na Home`).toBeGreaterThan(-1)
    }

    expect(frase, '"Seu dia" vem ANTES de tudo').toBeLessThan(emocoes)
    /**
     * ⚠️ STATUS E EMOÇÕES DEIXARAM DE TER ORDEM ENTRE SI: eles dividem a mesma
     * linha, em duas colunas. A sequência "emoções depois status" era do tempo
     * em que um vinha abaixo do outro — lado a lado a pergunta não existe mais.
     *
     * O que a ordem ainda protege é o resto do roteiro, do imediato ao técnico.
     */
    expect(status, 'o painel de status saiu do topo').toBeLessThan(natal)
    expect(emocoes, 'o emocional saiu do topo').toBeLessThan(natal)
    expect(natal, 'a roda natal e a grade fecham a leitura').toBeGreaterThan(status)
    expect(filtro, 'o filtro vem depois do céu').toBeGreaterThan(natal)
    expect(filtro, 'e antes dos banners').toBeLessThan(banners)
    expect(banners, 'o céu coletivo fecha a página').toBeLessThan(coletiva)
  })

  /**
   * ⚠️ NADA ENTRE A RODA E A GRADE.
   *
   * O filtro morava ali — era o único jeito de colocá-lo entre as duas, já que
   * a grade vive dentro do componente da roda. Saiu a pedido: separava duas
   * visões da mesma coisa. Se o slot voltar a ser preenchido, isto reprova.
   */
  it('a roda e a grade ficam contíguas, sem o filtro no meio', () => {
    expect(HOME, 'o filtro voltou para dentro da roda').not.toMatch(/entreRodaEGrade=\{/)
  })

  /**
   * ⚠️ AS DUAS VISÕES DO STATUS TÊM DE DIVIDIR UM BLOCO SÓ.
   *
   * Elas mostram os mesmos oito números. Separadas, a pessoa rola duas vezes
   * pela mesma informação — foi o estado anterior. Se as fichas voltarem a
   * aparecer longe da roda, isto reprova.
   */
  it('roda e fichas moram no mesmo bloco, alternáveis', () => {
    const roda = pos('<RodaDeStatus')
    const fichas = pos('<AreaCardItem')
    expect(Math.abs(fichas - roda), 'roda e fichas se separaram na tela').toBeLessThan(1500)
    expect(HOME, 'sem o hook, não há como alternar').toContain('useVisaoDeStatus')
    expect(HOME).toContain("visaoDeStatus === 'roda'")
  })

  /**
   * ⚠️ OS BLOCOS TÊM DE SAIR DA ORDEM ESCOLHIDA, não de JSX em sequência.
   *
   * Se alguém reescrever os três de volta como blocos literais, a tela continua
   * funcionando perfeitamente e o botão "Organizar" passa a não fazer nada —
   * falha silenciosa clássica: o controle existe, responde ao toque, grava a
   * preferência e não muda coisa alguma.
   */
  /**
   * ⚠️ A REORDENAÇÃO SAIU, e este teste mudou de lado com ela.
   *
   * Ela existia para três blocos: status, emoções e céu. Dois deles agora
   * dividem uma linha — e lado a lado não há "qual vem primeiro". Sobrou um
   * bloco para ordenar, e um organizador de lista com um item é ruído com cara
   * de função.
   *
   * O que ele protegia continua protegido pelo teste de ordem acima: o roteiro
   * vai do imediato ao técnico, e nada entra no meio.
   */
  it('status e emocional dividem o mesmo painel', () => {
    expect(HOME, 'o painel de duas colunas sumiu').toContain('styles.painelDuplo')
    expect(HOME, 'a coluna das áreas sumiu').toContain('styles.colunaAreas')
    expect(HOME, 'a coluna do emocional sumiu').toContain('styles.colunaEmocoes')
    expect(HOME, 'o organizador voltou para uma lista de um item').not.toContain('<OrganizarHome')
  })

  /**
   * ⚠️ "O seu dia" FICA FORA da reordenação.
   *
   * É a única parte que responde sozinha a quem abre o app de manhã e não quer
   * mais nada. Tirar do topo é a única reordenação que piora a tela para todo
   * mundo, inclusive para quem pediu para reordenar.
   */
  it('"O seu dia" fica acima do painel, sozinho', () => {
    const frase = pos('<FraseDoDia')
    const painel = pos('styles.painelDuplo')
    expect(painel, 'o painel duplo não foi encontrado').toBeGreaterThan(-1)
    expect(frase, 'a frase caiu dentro do painel de duas colunas').toBeLessThan(painel)
  })

  it('a grade continua morando dentro da roda', () => {
    // Se for movida para fora, a ordem pedida deixa de ser garantida pela
    // checagem acima — ela depende de a grade sair junto com a roda.
    expect(RODA).toContain('{!mostrarGrade ? null :')
  })
})

describe('a Home mostra tudo — sem corte', () => {
  it('não há modo que esconda blocos da tela', () => {
    // O ambiente leve escondia grade, fita, card e céu coletivo, e cortava as
    // oito áreas em três. Saiu a pedido: o corte atrapalhava mais do que
    // aliviava, e o "Ver tudo" ficava justamente em cima dos status.
    expect(HOME, 'o modo leve voltou').not.toMatch(/\bleve\b/)
    expect(HOME).not.toContain('useAmbiente')
    expect(HOME).not.toMatch(/Ver tudo do meu c[ée]u/)
  })

  it('as oito áreas aparecem, sem recorte', () => {
    expect(HOME).toContain('memoizedAreas.map')
    expect(HOME, 'o recorte das 3 que mais pedem atenção saiu junto')
      .not.toContain('areasQuePedemAtencao')
  })

  it('a fita de planetas e o céu coletivo não ficam atrás de condição de modo', () => {
    expect(HOME).toContain('<HomeCollectiveGrid />')
    expect(HOME).not.toMatch(/\{!leve/)
  })
})
