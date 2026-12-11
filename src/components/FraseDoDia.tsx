import React, { useMemo, useState } from 'react'
import { LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { aspectSymbol, polaridadeDoAspecto, PLANET_SYM, PONTO_SYM } from '../astro/aspectSymbols'
import { translatePlanet } from '../utils/astro/pt'
import { useAppLanguage } from '../hooks/useAppLanguage'
import { buildUnifiedTransitNarrative } from '../utils/astroInterpretation'
import { areaLabelsForTransit } from '../utils/transitLifeAreas'
import { aspectNature } from '../utils/astro/pt'
import { buildTransitTitle } from '../utils/transitPresentation'
import TextoComGlossario from './TextoComGlossario'
import { sintetizarODia } from '../utils/sinteseDoDia'
import { janelaEmPalavras, primeiraFrase, type IdiomaLeitura } from '../utils/leituraDoDia'
import ReadingDetailModal from './ReadingDetailModal'
import { resolveTransitAphorism } from '../utils/transitAphorism'
import { paragrafoDoTempo } from '../utils/paragrafoDoTempo'
import { progressoDaJanela } from '../utils/progressoDaJanela'
import CartaoDeTransito from './CartaoDeTransito'

/**
 * A leitura do dia: um aviso curto, e o resto a um toque.
 *
 * Histórico curto das versões que não deram certo, porque cada uma marca um
 * limite: dizer o óbvio ("hoje o dinheiro pede cuidado"), nomear o aspecto
 * como se fosse conselho, tornar palavras tocáveis (duas tentativas — rolar a
 * tela e abrir modal; no aparelho os sublinhados leram como corretor
 * ortográfico), e por fim um resumo correto mas comprido demais, com template
 * genérico no fim.
 *
 * O formato agora é: UMA frase no topo e o detalhe dentro do "Ler mais". O
 * bloco mais nobre da Home não comporta cinco linhas — quem quer a passada
 * geral lê uma linha e segue; quem quer entender abre.
 *
 * No detalhe, cada trânsito traz o ASPECTO e o texto curado dele. Sem ação
 * prática: `buildActionHint` é um template de quatro variações e, repetido em
 * quatro cards, deixa claro que é molde — "observe sinais, registre decisões e
 * execute um próximo passo simples" não é conselho, é preenchimento.
 *
 * Fica em silêncio sem dado. Frase vaga ocupa o lugar mais nobre da tela sem
 * dizer nada que a pessoa não soubesse antes de abrir o app.
 */

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true)
}

type TransitoRico = {
  transitPlanet?: string
  natalPlanet?: string
  type?: string
  strength?: number
  house?: number | null
  window?: { start?: string; exact?: string; end?: string } | null
}

interface Props {
  transitos?: TransitoRico[] | null
  /**
   * O nível do dia que o motor calculou: `critico`, `desafiador`, `neutro` ou
   * `bom`.
   *
   * ⚠️ Vem do backend e NÃO é derivado do balanço tenso×fácil que já aparece ao
   * lado. São contas diferentes — o nível pondera força e orbe, o balanço só
   * conta — e recalcular aqui faria a mesma tela dar duas respostas para "como
   * está o dia".
   */
  nivelDoDia?: string | null
  /** Pares [chave, área] — mantido para compatibilidade; o status tem cards próprios. */
  areas?: ReadonlyArray<readonly [string, any]>
}

/** Quantos trânsitos o "Ler mais" detalha. Além disso vira lista, não leitura. */
const MAX_DETALHES = 4

const forca = (t: TransitoRico) => (typeof t.strength === 'number' ? t.strength : 0)

/**
 * A etiqueta do cartão: exato, em curso, ou últimos dias.
 *
 * ⚠️ Sai da JANELA e não do campo `phase` do motor. O que o cartão anuncia é
 * onde a pessoa está dentro da passagem, e quem sabe isso é
 * `progressoDaJanela` — o `phase` do backend diz outra coisa ("applying",
 * "active") e misturá-los daria duas etiquetas para o mesmo estado.
 *
 * ⚠️ Sem janela, "em curso" é o único honesto: dizer "exato" ou "últimos dias"
 * sem datas seria afirmar o que não se sabe.
 */
function faseDoCartao(janela: TransitoRico['window']): 'pico' | 'curso' | 'fim' {
  const p = progressoDaJanela(janela ? { inicio: janela.start, fim: janela.end } : null)
  if (!p) return 'curso'
  if (p.fase === 'pico') return 'pico'
  // Os últimos 15% da janela, ou uma semana — o que vier primeiro.
  if (p.percorrido >= 0.85 || p.diasRestantes <= 7) return 'fim'
  return 'curso'
}

export default function FraseDoDia({ transitos, nivelDoDia }: Props) {
  const { language } = useAppLanguage()
  const [aberto, setAberto] = useState(false)
  // Qual frase está com a leitura completa aberta (índice), ou null.
  const [fraseAberta, setFraseAberta] = useState<number | null>(null)
  // Destaques (as frases da síntese) ou a lista crua de todos os trânsitos.
  const [vendoTodos, setVendoTodos] = useState(false)
  // Qual trânsito da lista crua está aberto (chave), ou null. É um estado
  // SEPARADO de `fraseAberta`: nem todo trânsito da lista virou frase da
  // síntese, então o índice de frase não serviria para achá-lo.
  const [transitoAberto, setTransitoAberto] = useState<string | null>(null)
  /**
   * O FORMATO da lista: leitura (cartão claro com prévia), cartão (claro, só
   * título) ou lista (linha escura e densa).
   *
   * ⚠️ É outro eixo do `vendoTodos`: um escolhe QUANTOS trânsitos, este
   * escolhe COMO. Juntar os dois num seletor só daria seis combinações numa
   * barra de controle que tem espaço para duas.
   */
  const [formato, setFormato] = useState<'leitura' | 'cartao' | 'lista'>('leitura')
  const tl = (pt: string, en: string, es: string, it: string) =>
    language === 'en-US' ? en : language === 'es-ES' ? es : language === 'it-IT' ? it : pt

  const leitura = useMemo(() => {
    // ⚠️ O filtro entra ANTES da síntese, não na renderização: os trânsitos
    // menores influenciariam o agrupamento por ponto, o balanço tenso×fácil e
    // a escolha da frase. Escondê-los só na tela deixaria o texto descrevendo
    // um céu que a pessoa não está vendo.
    const lista = (transitos || [])
      .filter((t) => t?.transitPlanet && t?.natalPlanet && t?.type)
      // ⚠️ Os menores entram SEMPRE: eles são reais e o motor os trata como
      // tensos. Havia um filtro aqui ligado ao controle da grade; o controle
      // saiu e o filtro foi junto.
    if (!lista.length) return null

    const ordenados = [...lista].sort((a, b) => forca(b) - forca(a))
    const principal = ordenados[0]
    const idioma = (language as IdiomaLeitura) || 'pt-BR'

    const areasDe = (t: TransitoRico) => areaLabelsForTransit(t.transitPlanet, t.natalPlanet, t.house)

    /**
     * A narrativa do catálogo, com a ÁREA REAL.
     *
     * Passar null aqui fazia o catálogo cair no ramo genérico e escrever
     * literalmente "em área de vida".
     */
    const narrar = (t: TransitoRico) =>
      buildUnifiedTransitNarrative(t as any, areasDe(t)[0] || null, language)

    // ── A SÍNTESE: todos os trânsitos ativos, em camadas ───────────────────
    //
    // Antes isto usava UM trânsito — o de maior força — e ignorava os outros
    // seis, misturando escalas de tempo: "Urano sobre Júpiter" é tema de meses
    // e "Lua em trígono a Netuno" dura horas, mas os dois entravam como "hoje".
    // Era o que fazia o texto soar solto por mais correto que estivesse.
    //
    // `sintetizarODia` separa período de dia, acha convergência (mesma casa,
    // mesmo ponto focal), lê a fase pela janela e fecha com o balanço ponderado.
    const sintese = sintetizarODia(ordenados, language as any)
    const aviso = sintese?.resumo || ''
    if (!aviso) return null

    // As leituras do dia: EFEITO em destaque, origem astrologica discreta.
    // A primeira fica visivel; as outras entram no "Ver mais".
    const frases = sintese?.frases || []

    // ── A LEITURA COMPLETA, atrás de um toque ──────────────────────────────
    //
    // Antes isto era uma LISTA na tela, abaixo das frases: cada trânsito com
    // quatro a cinco linhas do catálogo. Era o que fazia o card crescer — e
    // repetia, porque a frase logo acima já tinha dito o que aquele trânsito
    // faz.
    //
    // O texto curado é o ativo mais caro do projeto e não podia sumir. Então
    // ele saiu da tela e foi para o toque: cada frase abre a leitura completa
    // do trânsito que a originou. A tela fica limpa, o catálogo continua a um
    // toque, e nada aparece duas vezes.
    //
    // Indexado por chave para a frase achar o seu: a frase sabe quais
    // trânsitos citou (`f.chaves`), e é por aí que o modal é montado.
    const porChaveDoTransito = new Map<string, TransitoRico>()
    for (const t of ordenados) porChaveDoTransito.set(`${t.transitPlanet}|${t.type}|${t.natalPlanet}`, t)

    const detalhes = ordenados
      .slice(0, MAX_DETALHES)
      .map((t) => {
      const n = narrar(t)
      const corpo = String(n?.modalBody || n?.shortText || '').trim()
      return {
        chave: `${t.transitPlanet}|${t.type}|${t.natalPlanet}`,
        // O ASPECTO em si — é o que identifica o trânsito sem rodeio.
        aspecto: buildTransitTitle(
          { transitPlanet: t.transitPlanet, aspectLabel: t.type, targetLabel: t.natalPlanet },
          language as any,
        ),
        quando: janelaEmPalavras(t.window, idioma),
        casa: typeof t.house === 'number' && t.house > 0 ? t.house : null,
        corpo,
        natureza: aspectNature(String(t.type)),
      }
    }).filter((d) => d.corpo)

    // O bloco "hoje" ja esta no topo: repeti-lo logo abaixo faria o expandido
    // parecer que nao acrescenta nada.
    // A leitura completa de cada frase, pronta para o modal.
    /**
     * A leitura completa de CADA aspecto que originou a frase.
     *
     * ⚠️ Antes isto pegava só o primeiro (`.find(Boolean)`), e a frase cita
     * até dois: "Mercúrio em conjunção e a Lua em conjunção com o seu Plutão"
     * abria o modal de Mercúrio e o da Lua não existia em lugar nenhum. A
     * linha prometia dois trânsitos e o toque entregava um.
     *
     * Os dois num modal só, em sequência, em vez de uma lista intermediária:
     * a frase acima já disse o que eles fazem juntos, e obrigar a escolher
     * entre dois nomes antes de ler seria um passo a mais para a mesma coisa.
     */
    const leiturasDasFrases = frases.map((f) => {
      const partes = f.chaves
        .map((c) => porChaveDoTransito.get(c))
        .filter(Boolean)
        .map((t: any) => {
          const n = narrar(t)
          const corpo = String(n?.modalBody || n?.shortText || '').trim()
          if (!corpo) return null
          return {
            titulo: buildTransitTitle(
              { transitPlanet: t.transitPlanet, aspectLabel: t.type, targetLabel: t.natalPlanet },
              language as any,
            ),
            quando: janelaEmPalavras(t.window, idioma),
            casa: typeof t.house === 'number' && t.house > 0 ? t.house : null,
            corpo,
          }
        })
        .filter(Boolean) as Array<{ titulo: string; quando: string; casa: number | null; corpo: string }>

      if (!partes.length) return null
      const primeiro = f.chaves.map((c) => porChaveDoTransito.get(c)).find(Boolean)
      return {
        titulo: partes[0].titulo,
        quando: partes[0].quando,
        casa: partes[0].casa,
        /**
         * ⚠️ O AFORISMO EXISTIA E NÃO CHEGAVA À TELA. `resolveTransitAphorism`
         * e o slot `epigraph` do modal já estavam prontos — o modal das áreas e
         * o dos grupos já os usavam — e só este caminho não ligava os dois.
         *
         * ⚠️ `null` é o caso COMUM, não a exceção: a cobertura é de 87 das 724
         * chaves, e nos trânsitos mais frequentes ela é bem menor. O modal tem
         * de tratar ausência como "não mostra nada", nunca como espaço vazio.
         *
         * ⚠️ Só com UM aspecto. Com dois, a frase de efeito de um deles seria
         * apresentada como se resumisse os dois.
         */
        epigrafe: partes.length === 1 ? resolveTransitAphorism(primeiro, language) : null,
        /**
         * A janela CRUA, para a régua de progresso do modal.
         *
         * ⚠️ `quando` acima é a janela em PALAVRAS ("até 15/01") e não serve
         * para desenhar — a régua precisa dos instantes. São usos diferentes do
         * mesmo dado, e derivar um do outro por parsing de texto seria inventar
         * um caminho frágil para algo que já está aqui em forma de data.
         */
        janela: (primeiro as any)?.window
          ? {
              inicio: (primeiro as any).window.start ?? null,
              fim: (primeiro as any).window.end ?? null,
            }
          : null,
        /**
         * A origem técnica — "Plutão em conjunção ao Meio do Céu".
         *
         * Vai no subtítulo e não no título porque o título é o que a pessoa
         * tocou; e é ela que leva o nome do planeta de que o modal extrai a
         * imagem, quando o título for um curado como "Prova de maturidade".
         */
        tecnico: partes.length === 1 ? partes[0].titulo : null,
        // Um corpo só, com o título de cada aspecto separando os textos quando
        // há mais de um — senão os dois viram um parágrafo sem dono.
        /**
         * ⚠️ O PARÁGRAFO DO TEMPO ENTRA AQUI, depois do texto do catálogo.
         *
         * O catálogo descreve o TRÂNSITO; este parágrafo descreve a passagem
         * dele POR ESTA PESSOA — quanto dura, onde ela está, quanto falta. Os
         * 724 textos curados dizem igual para quem está no segundo mês e para
         * quem está no décimo terceiro de uma travessia de catorze meses, que é
         * a mesma informação servindo a duas situações opostas.
         *
         * ⚠️ DEPOIS, e não antes: a pessoa veio da frase de efeito e quer saber
         * o que aquilo é. O tempo responde a pergunta seguinte, não a primeira.
         *
         * ⚠️ Só com UM aspecto. Com dois, as janelas diferem, e um parágrafo de
         * tempo no singular falaria pelos dois sem ser verdade para nenhum.
         */
        corpo: (() => {
          const base = partes.length === 1
            ? partes[0].corpo
            : partes.map((p) => `${p.titulo}\n${p.corpo}`).join('\n\n')
          if (partes.length !== 1) return base
          const janelaDoPrimeiro = (primeiro as any)?.window
          const tempo = paragrafoDoTempo(
            janelaDoPrimeiro
              ? { inicio: janelaDoPrimeiro.start, fim: janelaDoPrimeiro.end }
              : null,
            idioma as any,
          )
          return tempo ? `${base}\n\n${tempo}` : base
        })(),
        natureza: aspectNature(String((primeiro as any)?.type || '')),
        // Com dois, o título do modal não pode ser o do primeiro: ele diria
        // menos do que a linha que a pessoa tocou.
        varios: partes.length > 1,
      }
    })

    /**
     * O PANORAMA do dia — o que o box mostra fechado.
     *
     * ⚠️ Fechado, o card mostrava a primeira frase e mais nada. Era leitura
     * pela metade: a pessoa lia uma de doze sem saber que havia outras onze,
     * nem de que tipo.
     *
     * O panorama responde antes de abrir: quantos trânsitos, quantos pedem
     * atenção, quantos favorecem. Dá a forma do dia numa olhada, e quem quiser
     * o detalhe abre.
     */
    const contagem = ordenados.reduce(
      (acc, t) => {
        const n = aspectNature(String(t.type))
        if (n === 'desafiador') acc.tensos += 1
        else if (n === 'harmonico') acc.faceis += 1
        else acc.neutros += 1
        return acc
      },
      { tensos: 0, faceis: 0, neutros: 0 },
    )

    /**
     * TODOS OS TRÂNSITOS, sem interpretação — a vista de consulta.
     *
     * ⚠️ Não é "os destaques com mais itens": as frases vêm da SÍNTESE, que lê
     * o céu em camadas e junta trânsitos convergentes. Esta lista é o material
     * bruto, para quem quer conferir se algo que sabe estar ativo aparece. Um
     * uso não substitui o outro.
     *
     * ⚠️ Sem corpo de texto aqui: seria repetir, em lista, o que o toque na
     * frase já abre — e foi essa duplicação que tirou a lista da tela antes.
     */
    /**
     * ⚠️ CADA LINHA DA LISTA ABRE A SUA LEITURA, e a primeira versão não abria.
     * Uma lista de 46 itens onde nada responde ao toque ensina que ali não há
     * nada — e o catálogo inteiro fica atrás de uma porta que ninguém vê.
     *
     * A leitura é montada AQUI, junto da lista, e não no clique: `narrar` vive
     * dentro deste memo, e expô-lo para fora exigiria duplicar a resolução de
     * área que ele faz. O custo é um lookup de catálogo por trânsito, só quando
     * a lista de trânsitos ou o idioma mudam.
     */
    const todos = ordenados.map((t) => {
      const natureza = aspectNature(String(t.type))
      const n = narrar(t)
      const titulo = buildTransitTitle(
        { transitPlanet: t.transitPlanet, aspectLabel: t.type, targetLabel: t.natalPlanet },
        language as any,
      )
      const corpoBase = String(n?.modalBody || n?.shortText || '').trim()
      const tempo = paragrafoDoTempo(
        t.window ? { inicio: t.window.start, fim: t.window.end } : null,
        idioma as any,
      )
      return {
        chave: `${t.transitPlanet}|${t.type}|${t.natalPlanet}`,
        aspecto: titulo,
        quando: janelaEmPalavras(t.window, idioma),
        cor: natureza === 'desafiador' ? '#f2544b' : natureza === 'harmonico' ? '#4ade80' : '#8d94a8',
        // A leitura completa daquele trânsito, pronta para o modal.
        leitura: {
          titulo,
          quando: janelaEmPalavras(t.window, idioma),
          casa: typeof t.house === 'number' && t.house > 0 ? t.house : null,
          corpo: tempo && corpoBase ? `${corpoBase}\n\n${tempo}` : corpoBase || tempo,
          natureza,
          epigrafe: resolveTransitAphorism(t, language),
          tecnico: titulo,
          janela: t.window ? { inicio: t.window.start ?? null, fim: t.window.end ?? null } : null,
          // ⚠️ Sempre um só: a lista crua é um trânsito por linha, ao contrário
          // da frase da síntese, que pode citar dois.
          varios: false,
        },
        /**
         * O MESMO TRÂNSITO, pronto para o cartão de leitura.
         *
         * ⚠️ A PRÉVIA É A PRIMEIRA FRASE do texto curado, e não um resumo novo:
         * escrever um segundo texto curto para 948 pares seria criar um
         * catálogo paralelo para divergir do primeiro. `primeiraFrase` já
         * existia e era usada no resumo.
         *
         * ⚠️ A FASE sai da JANELA, não do campo `phase` do motor: o que o
         * cartão anuncia é "exato / em curso / últimos dias", que é uma leitura
         * de onde a pessoa está, e é `progressoDaJanela` quem sabe isso.
         */
        cartao: {
          chave: `${t.transitPlanet}|${t.type}|${t.natalPlanet}`,
          titulo,
          previa: primeiraFrase(corpoBase),
          tecnico: titulo,
          quando: janelaEmPalavras(t.window, idioma),
          planeta: (PLANET_SYM[String(t.transitPlanet)] ? (t.transitPlanet as any) : null),
          alvo: PONTO_SYM[String(t.natalPlanet)]
            || (typeof t.house === 'number' && t.house > 0 ? String(t.house) : null),
          fase: faseDoCartao(t.window),
          tenso: natureza === 'desafiador',
        },
      }
    })

    return { aviso, detalhes, frases, leiturasDasFrases, contagem, todos, total: ordenados.length }
  }, [transitos, language])

  if (!leitura) return null

  const alternar = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    setAberto((v) => !v)
  }

  /**
   * ⚠️ DUAS PORTAS PARA A MESMA LEITURA. A frase da síntese e a linha da lista
   * crua abrem o mesmo modal, e por isso a leitura ativa é resolvida aqui, uma
   * vez: montar dois modais daria duas versões do mesmo desenho para divergir.
   */
  const leituraDoTransitoCru = transitoAberto
    ? (leitura.todos.find((t) => t.chave === transitoAberto)?.leitura ?? null)
    : null
  const leituraDaFrase = (fraseAberta != null ? leitura.leiturasDasFrases[fraseAberta] : null) || leituraDoTransitoCru

  /**
   * A cor do toque diz de que lado a frase pende, antes de lê-la.
   *
   * Mesmas cores da roda, para o olho reconhecer sem aprender outra legenda:
   * vermelho onde pesa, verde onde favorece. O azul fica para o DIVIDIDO —
   * quando o ponto recebe os dois lados e não pende para nenhum.
   */
  const CORES = {
    tenso: '#f2544b',
    facil: '#4ade80',
    misto: '#7f9ac4',
  } as const

  /**
   * "chega ao ponto exato em 3 dias"
   *
   * ⚠️ Sobrou só a JANELA. A casa saiu primeiro, as áreas depois: com efeito,
   * origem, casa, áreas e janela, cada frase virava cinco informações — e
   * multiplicado por doze, a tela deixava de ser leitura.
   *
   * O que ficou é o que a frase não diz sozinha. O ponto atingido já está na
   * linha da origem ("o seu Netuno"); a casa e as áreas continuam no modal,
   * junto da leitura completa.
   */
  const contextoDaFrase = (f: typeof leitura.frases[number]) => f.quando || ''

  /**
   * DUAS listas: o que está acontecendo, e o pano de fundo.
   *
   * ⚠️ Eram quatro — "Acontecendo agora", "Chegando", "Trânsitos lentos" e "Já
   * passou do pico". Quatro títulos sobre dez frases dão em média duas frases
   * por título: o cabeçalho ocupava quase tanto quanto o conteúdo, e a
   * diferença entre "chegando" e "acontecendo" não muda o que a pessoa faz —
   * os três estão na janela, todos valem hoje.
   *
   * O que continua separado é a ESCALA DE TEMPO, que é a distinção que importa:
   * um trânsito de Plutão é tema de meses e um aspecto da Lua dura horas. Lado
   * a lado sob o mesmo título, os dois soam igual e o de meses vira notícia do
   * dia. (Era o que o antigo bloco "O fundo" protegia.)
   */
  const GRUPOS = [
    { chave: 'ativos', titulo: tl('Acontecendo agora', 'Happening now', 'Sucediendo ahora', 'Sta accadendo ora') },
    { chave: 'lentos', titulo: tl('Trânsitos lentos', 'Slow transits', 'Transitos lentos', 'Transiti lenti') },
  ] as const

  /**
   * Mais recente no topo.
   *
   * ⚠️ Pela data de INÍCIO (`inicio`, ISO), não pelo texto do período: "03/10 a
   * 23/10" e "13/04/26 a 13/04/27" não se comparam como string, e dentro de um
   * mesmo ano a comparação até daria certo por acidente — o pior tipo de bug,
   * porque só quebra na virada.
   *
   * Sem data conhecida a frase vai para o fim: ordem instável é pior que ordem
   * previsível, e uma frase sem janela não tem como disputar o topo.
   */
  const maisRecentePrimeiro = (a: { f: typeof leitura.frases[number] }, b: { f: typeof leitura.frases[number] }) => {
    const ms = (v: string | null) => {
      if (!v) return Number.NEGATIVE_INFINITY
      const t = new Date(v).getTime()
      return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY
    }
    return ms(b.f.inicio) - ms(a.f.inicio)
  }

  /**
   * As frases de cada grupo, na ordem em que a lista aberta as mostra.
   *
   * ⚠️ Já existiu uma "capa" aqui — a frase que o card mostrava fechado — e ela
   * tinha de ser a MESMA que abre a lista, senão abrir o card trocava a frase
   * do topo e a leitura parecia saltar. A capa saiu: fechado virou uma tarja
   * de uma linha, sem frase nenhuma.
   */
  const frasesDoGrupo = (chave: typeof GRUPOS[number]['chave']) => {
    const doGrupo = leitura.frases
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => (chave === 'lentos' ? f.lento : !f.lento))
    // Só a lista de ativos reordena: nos lentos, "mais recente" não quer dizer
    // nada útil — todos começaram há meses e a ordem por peso serve melhor.
    return chave === 'ativos' ? doGrupo.sort(maisRecentePrimeiro) : doGrupo
  }

  /**
   * Uma leitura do dia: efeito em destaque, origem discreta, e a leitura
   * completa a um toque.
   *
   * Tocável só quando HÁ texto curado por trás — um bloco que parece clicável
   * e não abre nada é pior que um bloco que não parece.
   */
  const renderFrase = (f: typeof leitura.frases[number], i: number, ultima: boolean) => {
    const conteudo = (
      <>
        <View style={s.fraseTopo}>
          <TextoComGlossario style={[s.texto, s.fraseTexto]}>{f.efeito}</TextoComGlossario>
          {/* ⚠️ Em TODAS. Antes o chevron só aparecia quando havia texto
              curado por trás, e a lista ficava visualmente irregular — umas
              tocáveis, outras não, sem nada na tela explicando a diferença.
              Sem catálogo o modal mostra o aspecto e a janela, que é menos,
              mas é coerente. */}
          {/* ⚠️ LIVRINHO e não seta. A seta diz "tem mais adiante", que é o
              que uma navegação faz; aqui o toque abre uma LEITURA, e o livro é
              o ícone que o app já usa para isso — o mesmo da grade de
              aspectos. Um ícone que significa a mesma coisa em dois lugares
              ensina; dois ícones para a mesma coisa confundem.

              ⚠️ E ELE É NEUTRO. Levava a cor da natureza da frase, e aí o mesmo
              ícone dizia duas coisas: "tem leitura aqui" e "o dia é difícil".
              Sendo o elemento colorido mais saliente da linha, ele sequestrava
              a leitura — e como a maioria das frases é tensa, quase todo livro
              saía vermelho e a sensação era de um dia só ruim, mesmo com doze
              trânsitos a favor. A direção agora mora no chip do aspecto, que é
              onde a informação de fato está. */}
          <View style={s.livro}>
            <Ionicons name="book-outline" size={15} color="#7f8aa3" />
          </View>
        </View>
        {/* ⚠️ A SEGUNDA LINHA — o que a manchete acima NÃO diz.
            "A mudança abre tanto quanto desorganiza" informa que há uma tensão
            e para ali: a pessoa não fica sabendo como aquilo aparece no dia
            dela nem o que fazer com isso. Esta linha é o que separa uma frase
            de efeito de uma leitura.

            ⚠️ FORA do `fraseTopo` de propósito: ali dentro ela dividiria a
            largura com o livrinho e quebraria mais cedo, e o ícone deve alinhar
            com a PRIMEIRA linha, que é onde o olho está.

            ⚠️ 15px e não 12: o arquivo está com catraca ZERO no piso de
            legibilidade (`theme/__tests__/pisoDeLegibilidade.spec.ts`). Texto de
            apoio aqui continua sendo texto para ler, não etiqueta — e já houve
            a queixa de rótulo ilegível nesta mesma tela.

            ⚠️ Some sozinha quando o ponto não tem detalhe: a manchete vale
            sozinha, e sumir com a frase inteira por falta do complemento é o
            erro que `efeitoNoPonto` já cometeu com os ângulos. */}
        {f.detalhe ? (
          <TextoComGlossario style={[s.texto, s.fraseDetalhe]}>{f.detalhe}</TextoComGlossario>
        ) : null}
        {/* ⚠️ O ASPECTO VIRA GLIFO e a linha é COMPOSTA, não extraída.
            Ela dizia "Marte em quincúncio com o seu Saturno" — vinte e tantos
            caracteres para uma relação que cabe num símbolo. Com oito grupos na
            tela, isso era metade do texto.

            A linha é montada das PARTES (`f.chaves[k]`), não recortada de
            `o.texto`: tentar tirar "em quincúncio com o seu" da prosa pronta
            exigiria casar texto em quatro idiomas, com artigo variável e
            concordância de gênero — e erraria calado no primeiro caso novo.

            Os PLANETAS seguem por nome: o glifo deles é consagrado entre quem
            estuda, não entre quem está começando, e trocar os três de uma vez
            viraria criptograma. O glifo do aspecto é o que mais encurta e o que
            menos custa — ele já aparece na grade, com legenda, então é símbolo
            que o app ensina em outro lugar.

            Sem chave, a prosa original continua valendo: a linha some de
            formato, não de conteúdo.

            ⚠️ Uma linha por trânsito, cada uma com a SUA janela.
            A frase cita até dois, e a janela era uma só — a do mais forte.
            "Mercúrio em conjunção e a Lua em conjunção com o seu Plutão ·
            10/10 a 16/10" não diz de quem é o período, e os dois têm janelas
            diferentes: a Lua passa em dois dias, Mercúrio leva uma semana.
            Um período solto embaixo de dois trânsitos parece valer para os
            dois — pior que não ter. */}
        {f.origens.length ? f.origens.map((o, k) => {
            // ⚠️ `origens` e `chaves` saem ambos de `citados` na síntese, então
            // têm o MESMO índice. É disso que o glifo depende.
            const partes = String(f.chaves?.[k] || '').split('|')
            const temPartes = partes.length === 3 && partes.every(Boolean)
            const glifo = temPartes ? aspectSymbol(partes[1]) : ''
            const pol = temPartes ? polaridadeDoAspecto(partes[1], partes[0]) : 'neutro'
            if (!glifo) {
              return (
                <Text key={`o-${k}`} style={s.fonte} numberOfLines={2}>
                  {o.texto}
                  {o.quando ? <Text style={s.contexto}>{`  ·  ${o.quando}`}</Text> : null}
                </Text>
              )
            }
            return (
              <View key={`o-${k}`} style={s.origemLinha}>
                {/* ⚠️ O CHIP é o que diz a DIREÇÃO do aspecto.
                    Antes a polaridade vivia na cor do glifo, num símbolo de
                    16px — e quem não estuda astrologia não lê △ como "bom" nem
                    □ como "difícil", então a única pista era um matiz sutil
                    num caractere pequeno. Fundo cheio resolve de longe.

                    O glifo FICA: ele diz QUAL aspecto é, que o chip não diz. Um
                    carrega a identidade, o outro a direção. */}
                <View style={[s.chipAspecto, pol === 'bom' ? s.chipBom : pol === 'dificil' ? s.chipDificil : s.chipNeutro]}>
                  <Text style={[s.glifo, pol === 'bom' ? s.glifoBom : pol === 'dificil' ? s.glifoDificil : s.glifoNeutro]}>
                    {glifo}
                  </Text>
                </View>
                <Text style={[s.fonte, s.origemTexto]} numberOfLines={2}>
                  {`${translatePlanet(partes[0], language as any)} `}
                  <Text style={s.alvo}>{translatePlanet(partes[2], language as any)}</Text>
                  {o.quando ? <Text style={s.contexto}>{`  ·  ${o.quando}`}</Text> : null}
                </Text>
              </View>
            )
          }) : (f.fonte ? <Text style={s.fonte}>{f.fonte}</Text> : null)}
      </>
    )
    return (
      <Pressable
        key={`frase-${i}`}
        style={[i > 0 ? s.fraseExtra : null, ultima ? s.fraseUltima : null]}
        onPress={() => setFraseAberta(i)}
        accessibilityRole="button"
        accessibilityLabel={f.efeito}
      >
        {conteudo}
      </Pressable>
    )
  }

  const { tensos, faceis } = leitura.contagem
  const resumoDoDia = [
    tl(`${leitura.total} trânsitos ativos`, `${leitura.total} active transits`,
       `${leitura.total} transitos activos`, `${leitura.total} transiti attivi`),
    tensos ? tl(`${tensos} pedem atenção`, `${tensos} ask for care`, `${tensos} piden cuidado`, `${tensos} chiedono cura`) : '',
    faceis ? tl(`${faceis} favorecem`, `${faceis} favour you`, `${faceis} favorecen`, `${faceis} favoriscono`) : '',
  ].filter(Boolean)

  /**
   * ⚠️ OS QUATRO NÍVEIS QUE O MOTOR PRODUZ, medidos em 60 contas: desafiador
   * 26, crítico 18, neutro 10, bom 6. Nível desconhecido não vira pílula — um
   * rótulo inventado para um valor que o motor não emitiu afirmaria algo que
   * ninguém calculou.
   */
  const pilulaDoNivel = (() => {
    const n = String(nivelDoDia || '').trim().toLowerCase()
    if (n === 'critico') return { rotulo: tl('Crítico', 'Critical', 'Critico', 'Critico'), cor: '#ff8a93', fundo: 'rgba(242,84,75,0.16)' }
    if (n === 'desafiador') return { rotulo: tl('Desafiador', 'Challenging', 'Desafiante', 'Impegnativo'), cor: '#f5c66b', fundo: 'rgba(245,158,11,0.16)' }
    if (n === 'bom') return { rotulo: tl('Bom', 'Good', 'Bueno', 'Buono'), cor: '#6ee7b7', fundo: 'rgba(16,185,129,0.16)' }
    if (n === 'neutro') return { rotulo: tl('Neutro', 'Neutral', 'Neutro', 'Neutro'), cor: '#b9c0d4', fundo: 'rgba(255,255,255,0.08)' }
    return null
  })()

  return (
    <View style={[s.caixa, !aberto && s.caixaFechada]}>
      {/* A contagem ao LADO do rótulo, não numa linha própria: ela é a
          legenda do dia, não um parágrafo. Assim o box fechado fecha em três
          ou quatro linhas.

          ⚠️ ABERTO, o cabeçalho vira o controle de fechar. Com a lista inteira
          na tela, quem está no topo não deve precisar rolar até o fim para
          sair dela — e quem terminou de ler lá embaixo tem o botão de baixo.
          O "Ver mais" de abrir fica no rodapé do box fechado, junto do que ele
          revela. */}
      {/* ⚠️ FECHADO É UMA TARJA, não uma leitura pela metade.
          Antes o box fechado trazia a primeira frase, as origens dela e o
          período — quatro a cinco linhas de astrologia antes de qualquer
          decisão de ler ou não. Agora fecha em UMA linha: o rótulo, o balanço
          do dia e a porta.

          ⚠️ O número leva COR, mas a palavra fica. Cor sozinha não é canal de
          informação acessível — sob protanopia o vermelho e o verde encostam —
          e "25 · 11" sem rótulo exige que a pessoa adivinhe qual é qual. Duas
          palavras curtas resolvem, e a cor dá a leitura rápida por cima. */}
      <Pressable
        onPress={alternar}
        style={[s.cabecalho, aberto && s.cabecalhoAberto]}
        accessibilityRole="button"
        accessibilityLabel={aberto
          ? tl('Fechar o seu dia', 'Close your day', 'Cerrar tu dia', 'Chiudi la tua giornata')
          : tl('Abrir o seu dia', 'Open your day', 'Abrir tu dia', 'Apri la tua giornata')}
      >
        <Text style={s.rotulo}>{tl('O seu dia', 'Your day', 'Tu dia', 'La tua giornata')}</Text>

        {/* ⚠️ O NÍVEL DO DIA, em palavra. O balanço ao lado conta trânsitos
            ("23 atenção, 17 a favor") e isso NÃO é a mesma coisa: o nível vem
            do motor e pondera força e orbe, então um dia com muitos tensos
            fracos não é igual a um com poucos fortes. Contar não responde
            "como está o dia" — a palavra responde.

            ⚠️ Vem pronto do backend. Derivar daqui faria a mesma tela dar duas
            respostas para a mesma pergunta, que é como a roda e o cartão já
            discordaram antes neste app. */}
        {pilulaDoNivel ? (
          <View style={[s.pilula, { backgroundColor: pilulaDoNivel.fundo }]}>
            <Text style={[s.pilulaTexto, { color: pilulaDoNivel.cor }]}>{pilulaDoNivel.rotulo}</Text>
          </View>
        ) : null}

        {tensos || faceis ? (
          <View style={s.balanco}>
            {tensos ? (
              <Text style={s.balancoItem} numberOfLines={1}>
                <Text style={s.balancoTenso}>{tensos}</Text>
                {` ${tl('atenção', 'to watch', 'atencion', 'attenzione')}`}
              </Text>
            ) : null}
            {faceis ? (
              <Text style={s.balancoItem} numberOfLines={1}>
                <Text style={s.balancoFacil}>{faceis}</Text>
                {` ${tl('a favor', 'in favour', 'a favor', 'a favore')}`}
              </Text>
            ) : null}
          </View>
        ) : null}

        <Text style={s.verMais}>
          {aberto
            ? `${tl('Menos', 'Less', 'Menos', 'Meno')} ▴`
            : `${tl('Ver mais', 'See more', 'Ver mas', 'Vedi altro')} ▾`}
        </Text>
      </Pressable>

      {aberto ? (
        <View style={s.detalhe}>
          {/* ⚠️ DESTAQUES OU TODOS, e o alternador fica AQUI dentro — não no
              cabeçalho fechado. Fechado o box é uma tarja de uma linha, por
              decisão medida: a versão anterior trazia quatro a cinco linhas de
              astrologia antes de qualquer decisão de ler. Um alternador lá em
              cima controlaria algo que não está na tela.

              ⚠️ "Destaques" são as frases da síntese — o céu lido em camadas,
              não os trânsitos de maior força. "Todos" lista o que sobrou, sem
              interpretação: é consulta, não leitura. São usos diferentes, e por
              isso um não substitui o outro. */}
          {leitura.total > leitura.frases.length ? (
            <View style={s.alternador} accessibilityRole="radiogroup">
              <Pressable
                onPress={() => setVendoTodos(false)}
                accessibilityRole="radio"
                accessibilityState={{ selected: !vendoTodos }}
                style={[s.alternadorBtn, !vendoTodos && s.alternadorBtnAtivo]}
                hitSlop={6}
              >
                <Text style={[s.alternadorTexto, !vendoTodos && s.alternadorTextoAtivo]}>
                  {tl('Destaques', 'Highlights', 'Destacados', 'In evidenza')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setVendoTodos(true)}
                accessibilityRole="radio"
                accessibilityState={{ selected: vendoTodos }}
                style={[s.alternadorBtn, vendoTodos && s.alternadorBtnAtivo]}
                hitSlop={6}
              >
                <Text style={[s.alternadorTexto, vendoTodos && s.alternadorTextoAtivo]}>
                  {tl('Todos', 'All', 'Todos', 'Tutti')} {leitura.total}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* ⚠️ O SEGUNDO ALTERNADOR: o de cima escolhe QUANTOS trânsitos, este
              escolhe COMO eles aparecem. São eixos independentes — juntá-los num
              seletor só daria nove combinações numa barra com espaço para duas.

              ⚠️ Só aparece na lista, não nos destaques: as frases da síntese
              têm forma própria (efeito + origem), e aplicar "cartão" ou "lista"
              a elas mudaria o que elas são, não como se mostram. */}
          {vendoTodos ? (
            <View style={s.formatoBarra}>
              {([
                ['leitura', tl('Leitura', 'Reading', 'Lectura', 'Lettura')],
                ['cartao', tl('Cartão', 'Card', 'Tarjeta', 'Scheda')],
                ['lista', tl('Lista', 'List', 'Lista', 'Elenco')],
              ] as const).map(([chave, rotulo]) => (
                <Pressable
                  key={chave}
                  onPress={() => setFormato(chave)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: formato === chave }}
                  style={[s.formatoBtn, formato === chave && s.formatoBtnAtivo]}
                  hitSlop={6}
                >
                  <Text style={[s.formatoTexto, formato === chave && s.formatoTextoAtivo]}>{rotulo}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {vendoTodos && formato !== 'lista' ? (
            <View style={s.cartoes}>
              {leitura.todos.map((t) => (
                <CartaoDeTransito
                  key={t.chave}
                  dados={t.cartao}
                  aoTocar={setTransitoAberto}
                  curto={formato === 'cartao'}
                />
              ))}
            </View>
          ) : null}

          {vendoTodos && formato === 'lista' ? (
            <View style={s.listaCrua}>
              {leitura.todos.map((t) => (
                <Pressable
                  key={t.chave}
                  onPress={() => setTransitoAberto(t.chave)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.aspecto}. ${t.quando || ''}`}
                  style={({ pressed }) => [s.linhaCrua, pressed && s.linhaCruaTocada]}
                >
                  <View style={[s.pontoCru, { backgroundColor: t.cor }]} />
                  <Text style={s.linhaCruaNome} numberOfLines={1}>{t.aspecto}</Text>
                  {t.quando ? <Text style={s.linhaCruaQuando} numberOfLines={1}>{t.quando}</Text> : null}
                  {/* ⚠️ O LIVRO, e não uma seta: o toque abre uma LEITURA, e é o
                      ícone que o app já usa para isso na grade e nas frases. */}
                  <Ionicons name="book-outline" size={15} color="#7f8aa3" />
                </Pressable>
              ))}
            </View>
          ) : null}

          {vendoTodos ? null : GRUPOS.map((g) => {
            const doGrupo = frasesDoGrupo(g.chave)
            if (!doGrupo.length) return null
            return (
              <View key={g.chave} style={s.grupo}>
                <Text style={s.grupoTitulo}>{g.titulo}</Text>
                {doGrupo.map(({ f, i }, pos) =>
                  renderFrase(f, i, pos === doGrupo.length - 1),
                )}
              </View>
            )
          })}

          {/* ⚠️ Fechar também daqui. Com doze frases abertas, o único controle
              ficava no topo — a pessoa terminava de ler lá embaixo e tinha que
              rolar a tela inteira de volta para fechar. */}
          <Pressable onPress={alternar} style={s.fechar} accessibilityRole="button">
            <Text style={s.verMais}>
              {tl('Mostrar menos', 'Show less', 'Mostrar menos', 'Mostra meno')} ▴
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* A leitura completa do trânsito que originou a frase — o texto curado
          do catálogo, que saiu da tela para caber atrás de um toque. */}
      <ReadingDetailModal
        visible={fraseAberta != null || transitoAberto != null}
        onClose={() => { setFraseAberta(null); setTransitoAberto(null) }}
        // Sem catálogo, o título é a própria origem — "o Sol em quadratura ao
        // seu Netuno" já identifica o trânsito sem depender de texto curado.
        title={
          (leituraDaFrase?.varios || !leituraDaFrase?.titulo)
            // Com mais de um aspecto, o título é a linha de origem inteira —
            // é ela que a pessoa tocou, e nomear só o primeiro esconderia o
            // segundo antes mesmo de abrir.
            ? ((fraseAberta != null ? leitura.frases[fraseAberta]?.fonte : '') || '')
            : leituraDaFrase.titulo
        }
        // ⚠️ A ORIGEM TÉCNICA, que faltava. Quando o título é um curado
        // ("Prova de maturidade"), nada na tela dizia de que trânsito ele veio
        // — e é desta linha que o modal extrai o planeta para a imagem.
        subtitle={leituraDaFrase?.tecnico && leituraDaFrase.tecnico !== leituraDaFrase.titulo
          ? leituraDaFrase.tecnico
          : null}
        // A frase de efeito do catálogo. Ausente na maioria das chaves — o
        // modal já trata `null` como "não mostra nada".
        epigraph={leituraDaFrase?.epigrafe || null}
        janela={leituraDaFrase?.janela || null}
        timingLabel={[
          leituraDaFrase?.quando || (fraseAberta != null ? leitura.frases[fraseAberta]?.quando : ''),
          leituraDaFrase?.casa ? `${tl('Casa', 'House', 'Casa', 'Casa')} ${leituraDaFrase.casa}` : '',
        ].filter(Boolean).join('  ·  ')}
        // O efeito da frase vira a abertura do modal: quem tocou veio dali, e
        // reencontrar a mesma frase no topo confirma que abriu o que queria.
        // ⚠️ Vindo da LISTA CRUA não há frase de efeito para reencontrar no
        // topo: a pessoa tocou o nome do aspecto, não uma leitura. Mandar
        // string vazia deixa o modal abrir direto no texto, que é o certo.
        directText={fraseAberta != null ? (leitura.frases[fraseAberta]?.efeito || '') : ''}
        // Sem leitura curada o modal não fica vazio: mostra a janela, que é
        // a informação que a tela não cabia.
        fullText={leituraDaFrase?.corpo
          || (fraseAberta != null ? leitura.frases[fraseAberta]?.quando : '')
          || ''}
        statusColor={
          leituraDaFrase?.natureza === 'desafiador' ? '#f2544b'
            : leituraDaFrase?.natureza === 'harmonico' ? '#4ade80'
              : '#8d94a8'
        }
      />
    </View>
  )
}

const s = StyleSheet.create({
  caixa: {
    marginHorizontal: 16,
    marginTop: 2,
    marginBottom: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255,215,0,0.05)',
    borderRadius: 14,
    borderLeftWidth: 3,
    borderLeftColor: '#FFD700',
  },
  // ⚠️ FECHADA, a caixa aperta: os 14 de padding foram calculados para um card
  // com frase, origens e período dentro. Com uma linha só, eles viram vão — e a
  // altura da tarja passava a ser mais respiro do que conteúdo.
  //
  // `marginBottom: 0` no cabeçalho pelo mesmo motivo: ele separava a tarja do
  // que vinha abaixo, e fechado não vem nada abaixo.
  caixaFechada: {
    paddingVertical: 9,
    marginBottom: 10,
  },
  // A origem é referência, não leitura — mas precisa se distinguir de DUAS
  // coisas ao mesmo tempo: do texto do efeito (quase branco) e dos rótulos de
  // seção.
  //
  // ⚠️ Ela nasceu #8b93a7 enquanto os rótulos são #8d94a8 — a mesma cor, na
  // prática. Na tela, "O FUNDO" e "Lua em oposição ao Ascendente" ficavam
  // indistinguíveis, e a fronteira entre SEÇÃO e CONTEÚDO sumia.
  //
  // A saída é mudar a origem, não os rótulos: eles são uma FAMÍLIA ("O SEU
  // DIA", "O FUNDO", "VEM AÍ", "NO SALDO") e só funcionam sendo iguais entre
  // si. Destacar alguns quebraria a hierarquia para resolver um detalhe.
  //
  // O azul frio separa por MATIZ, não por brilho: continua discreto ao lado do
  // efeito e deixa de competir com o cinza neutro do rótulo. Segue em 14px,
  // que é o piso de legibilidade do app — o recuo vem da cor, não do tamanho.
  // 14 é o PISO de legibilidade do projeto (ver theme/tipografia) — não dá
  // para descer mais, e nem é preciso: a diferença para os 17 do efeito já
  // estabelece a hierarquia.
  fonte: {
    color: '#7f9ac4',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  fraseExtra: {
    marginTop: 14,
  },
  // O efeito e o chevron na mesma linha: a seta precisa ficar ao lado do
  // texto, nao abaixo dele, senao deixa de parecer um controle.
  fraseTopo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  fraseTexto: { flex: 1 },
  // Secundaria pela COR e pelo tamanho, nao por ser miuda: 15px contra os 17
  // da manchete marca a hierarquia sem cair no piso de legibilidade (14px).
  // O `lineHeight` folgado e o que faz duas linhas corridas se lerem como
  // paragrafo, e nao como bloco apertado.
  fraseDetalhe: {
    color: '#b9c2d6',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 6,
  },
  // Discreto de proposito: sinaliza que ha leitura por tras, sem disputar
  // atencao com o texto. Quem nao quiser aprofundar nao precisa notar.
  // O `paddingTop` alinha o livro com a PRIMEIRA linha do texto, que e onde o
  // olho esta — sem ele o icone flutua no topo da caixa.
  livro: {
    marginLeft: 8,
    paddingTop: 2,
  },
  fraseUltima: {
    marginBottom: 20,
  },
  // A casa, as áreas e a janela: o contexto, abaixo da origem. Mesmo tom da
  // origem, um pouco mais apagado — é a camada menos urgente das três.
  // O ALVO em tom mais claro: a linha é "quem chega → quem recebe", e marcar o
  // segundo evita que os dois nomes virem uma lista de dois planetas soltos.
  alvo: { color: '#aebbd4' },
  contexto: {
    color: '#6d7589',
    fontSize: 14,
    lineHeight: 19,
    marginTop: 2,
  },
  // A tarja fechada: rótulo à esquerda, balanço no meio, porta à direita.
  // `gap` para o balanço não encostar nas pontas quando um dos lados está
  // vazio (dia só tenso ou só fácil).
  cabecalho: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  // Só quando há conteúdo abaixo. Ver `caixaFechada`.
  cabecalhoAberto: { marginBottom: 10 },
  balanco: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  // ⚠️ A PALAVRA FICA junto do número. Cor sozinha não é canal acessível — sob
  // protanopia o vermelho e o verde encostam — e "25 · 11" sem rótulo exige
  // adivinhar qual é qual. A cor dá a leitura rápida; a palavra garante a
  // leitura certa.
  balancoItem: { color: '#9aa3b8', fontSize: 14 },
  balancoTenso: { color: '#F87171', fontSize: 17, fontWeight: '800' },
  balancoFacil: { color: '#34D399', fontSize: 17, fontWeight: '800' },
  // O glifo um pouco maior que o texto: ele é o começo da linha e o que o olho
  // pega primeiro ao varrer a lista.
  glifo: { fontSize: 15, fontWeight: '700', lineHeight: 18 },
  origemLinha: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 4 },
  origemTexto: { flex: 1, marginTop: 0 },
  // ⚠️ Chip, e não só cor no glifo: fundo cheio lê de longe, matiz num
  // caractere de 15px não. Quadrado com canto arredondado — círculo brigaria
  // com os anéis das tendências logo acima.
  chipAspecto: {
    width: 24,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
    borderWidth: 1,
  },
  // Fundo translúcido e borda viva: sobre o fundo dourado-escuro do card, um
  // fundo opaco viraria um bloco; a borda é o que define a forma.
  chipBom: { backgroundColor: 'rgba(74,222,128,0.16)', borderColor: 'rgba(74,222,128,0.55)' },
  chipDificil: { backgroundColor: 'rgba(242,84,75,0.16)', borderColor: 'rgba(242,84,75,0.55)' },
  chipNeutro: { backgroundColor: 'rgba(127,154,196,0.14)', borderColor: 'rgba(127,154,196,0.45)' },
  glifoBom: { color: '#4ade80' },
  glifoDificil: { color: '#f2544b' },
  glifoNeutro: { color: '#9bb4e8' },
  // Discreto: é um controle, não uma chamada. O dourado do card já é usado
  // pelo que importa (o título do aspecto no modal).
  verMais: { color: '#8d94a8', fontSize: 14, fontWeight: '600' },
  // A contagem divide a linha do rótulo: mesma altura, mesmo tom.
  fechar: { alignItems: 'center', paddingVertical: 10, marginTop: 2 },
  grupo: {
    marginBottom: 6,
  },
  // Subdivisão de "O seu dia", não seção irmã de "O FUNDO": por isso sem
  // caixa alta e sem o espaçamento de letra dos rótulos de seção.
  grupoTitulo: {
    color: '#9aa3b8',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
    marginTop: 4,
  },
  // ⚠️ Sem `marginBottom`: ele existia de quando o rótulo era título de um
  // bloco com texto embaixo. Na tarja, o rótulo divide a linha com o balanço e
  // o botão, e a margem só desalinhava os três verticalmente.
  // A pílula do nível: encostada no rótulo, porque qualifica o rótulo.
  pilula: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    marginLeft: 6,
  },
  pilulaTexto: {
    // ⚠️ 14px, o piso. "Desafiador" é para LER — o degrau `etiqueta` de 11px
    // vale só para CAPS que se localiza sem ler, e esta palavra é o veredito
    // do dia, não um marcador de seção.
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  rotulo: {
    color: '#8d94a8',
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  // ⚠️ HIERARQUIA: o EFEITO é 17 e a origem astrológica é 14 (o piso de
  // legibilidade do projeto). A frase é o que a pessoa veio ler; o aspecto é a
  // nota de rodapé que prova de onde ela saiu. Com os dois no mesmo tamanho, a
  // lista virava oito parágrafos iguais e nada se destacava.
  texto: { color: '#edf0f6', fontSize: 17, lineHeight: 26 },

  // O alternador: mesmo gesto do botão de vistas das áreas, para o app ter um
  // jeito só de dizer "a mesma coisa, de outro jeito".
  alternador: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 2,
    padding: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
    marginBottom: 12,
  },
  alternadorBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  alternadorBtnAtivo: {
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  alternadorTexto: {
    // ⚠️ 14px: rótulo de botão é para ler antes de tocar.
    fontSize: 14,
    fontWeight: '600',
    color: '#8d94a8',
  },
  alternadorTextoAtivo: {
    color: '#e6e9f2',
  },
  // O seletor de formato: mesmo gesto do alternador acima, um degrau abaixo na
  // hierarquia — ele controla a forma, não o conteúdo.
  formatoBarra: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 2,
    padding: 2,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    marginBottom: 10,
  },
  formatoBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  formatoBtnAtivo: {
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  formatoTexto: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8d94a8',
  },
  formatoTextoAtivo: {
    color: '#e6e9f2',
  },
  cartoes: {
    gap: 8,
  },
  listaCrua: {
    gap: 6,
  },
  linhaCruaTocada: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 8,
  },
  linhaCrua: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  pontoCru: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  linhaCruaNome: {
    flex: 1,
    fontSize: 14,
    color: '#c8cde0',
  },
  linhaCruaQuando: {
    fontSize: 14,
    color: '#7f8aa3',
  },
  detalhe: { marginTop: 14 },
  bloco: { marginBottom: 14 },
  blocoRotulo: {
    color: '#8d94a8',
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    fontWeight: '700',
    marginBottom: 4,
  },
  blocoTexto: { color: '#e4e8f2', fontSize: 15.5, lineHeight: 23 },
  item: {
    marginBottom: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  itemTopo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 3 },
  // Um ponto colorido diz a natureza sem gastar uma palavra com isso.
  pino: { width: 8, height: 8, borderRadius: 4 },
  pinoTenso: { backgroundColor: '#f87171' },
  pinoBom: { backgroundColor: '#4ade80' },
  pinoNeutro: { backgroundColor: '#fbbf24' },
  itemTitulo: { color: '#FFD700', fontSize: 15.5, fontWeight: '700', flex: 1 },
  itemMeta: { color: '#8d94a8', fontSize: 14, marginBottom: 7 },
  itemTexto: { color: '#dde2ee', fontSize: 15, lineHeight: 23 },

  botao: { marginTop: 4, paddingVertical: 10, alignItems: 'center' },
  botaoTexto: { color: '#FFD700', fontSize: 14.5, fontWeight: '700' },
})
