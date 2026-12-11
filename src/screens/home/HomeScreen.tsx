import React, { useEffect, useState, useRef } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  RefreshControl,
  Alert,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
  InteractionManager,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { Ionicons } from '@expo/vector-icons'
import { useNavigation } from '@react-navigation/native'
import { useAuth } from '../../hooks/useAuth'
import { useLifeAreas } from '../../hooks/useLifeAreas'
import AvisoConteudoIncompleto from '../../components/AvisoConteudoIncompleto'
import { useAppLanguage } from '../../hooks/useAppLanguage'
import LifeAreaCard from '../../components/LifeAreaCard'
import { STATUS_THRESHOLDS } from '../../constants/statusThresholds'
import { LIFE_AREA_ORDER, HOME_LIFE_AREA_ORDER, getLifeAreaLabelI18n } from '../../constants/lifeAreas'
import RodaDeStatus from '../../components/RodaDeStatus'
import { useVisaoDeStatus, proximaVisao } from '../../hooks/useVisaoDeStatus'
import BarrasDeAreas from '../../components/BarrasDeAreas'
import { T as TIPOGRAFIA_HOME } from '../../theme/tipografia'
import ClimaEmocional from '../../components/ClimaEmocional'
import type { EixoDaRoda } from '../../utils/geometriaDaRoda'
import FraseDoDia from '../../components/FraseDoDia'
import { useUserSettings } from '../../hooks/useUserSettings'
import { LifeAreaDetailModal } from '../../components/LifeAreaDetailModal'
import ReadingService from '../../services/firebase/ReadingService'
import PWADownloadButton from '../../components/PWADownloadButton'
import PWAInstallModal from '../../components/PWAInstallModal'
import TrialWelcomeModal from '../../components/TrialWelcomeModal'
import { AnimatedMount } from '../../ui/anim/adapter'
import StarLoader from '../../components/StarLoader'
import useAutoScheduleNotifications from '../../hooks/useAutoScheduleNotifications'
import type { HouseSystem } from '../../astro/houseSystem'
import { normalizeHouseSystem } from '../../astro/houseSystem'
import TransitComparisonCard from '../../components/TransitComparisonCard'
import { NatalChartWheelContent } from '../cosmos/NatalChartWheelScreen'
import { decodeUnicodeEscapes, translatePlanet } from '../../utils/astro/pt'
import HomeHeader from '../../components/HomeHeader'
import NotificationOptInBanner from '../../components/NotificationOptInBanner'
import MatchInviteCard from './MatchInviteCard'
import HomeCollectiveGrid from './HomeCollectiveGrid'
import PlanetQuickNav from '../../components/PlanetQuickNav'
import ScrollTopButton, { SCROLL_TOP_THRESHOLD } from '../../components/ScrollTopButton'
import AstrologerFab from '../../components/AstrologerFab'
import WhatsAppAgentBanner from '../../components/WhatsAppAgentBanner'
import SubscriptionIntroModal from '../../components/SubscriptionIntroModal'
import { useSubscription } from '../../hooks/useSubscription'
import { useSubscriptionCheck } from '../../hooks/useSubscriptionCheck'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTourAnchor, useTourScroller, useTabTour } from '../../tour/TourProvider'
import { getAreaTransitCount } from '../../utils/transitsByArea'
import { normalizeAxisScore } from '../../utils/statusAxes'
import { escalaDaArea } from '../../constants/escalaExibida'
// Web-only effects (no-op on native)
let mountStarfield: any = null
try { const mod = require('../../ui/motion/web/starfield'); mountStarfield = mod.mountStarfield } catch { }

const AREA_ITEM_STYLE = { width: '50%' as const }

const AreaCardItem = React.memo(function AreaCardItem({
  name,
  area,
  factors,
  transitCount,
  onPress,
}: {
  name: string
  area: any
  factors: string[] | undefined
  transitCount: number
  onPress: (name: string, area: any) => void
}) {
  const press = React.useCallback(() => onPress(name, area), [name, area, onPress])
  return (
    <View style={AREA_ITEM_STYLE}>
      <LifeAreaCard area={area} onPress={press} calculationFactors={factors} transitCount={transitCount} />
    </View>
  )
})

export default function HomeScreen() {
  useAutoScheduleNotifications()
  const { language, t } = useAppLanguage()
  const tr = React.useCallback((key: string, fallback: string, vars?: Record<string, string | number>) => {
    const value = t(key, vars as any)
    return value === key ? fallback : value
  }, [t])
  const tl = React.useCallback((pt: string, en: string, es: string, it: string) => {
    if (language === 'en-US') return en
    if (language === 'es-ES') return es
    if (language === 'it-IT') return it
    return pt
  }, [language])
  const { user } = useAuth()
  const {
    transitData,
    loading,
    error,
    refreshData,
    backendLifeAreas,
    backendCurrentTransits,
    backendStatusPersonal,
    backendFresh,
    localOverrideActive,
    isUsingLocalEngine,
    // Motor local falhou mas o backend respondeu: a tela não quebra, só fica
    // incompleta. Sem dizer isso, a pessoa vê seções vazias e conclui que o
    // mapa dela não tem nada.
    engineFailed,
    falhaDetalhe,
    statusCalculadoEm,
  } = useLifeAreas()
  const { settings } = useUserSettings()
  const [houseSystem, setHouseSystem] = useState<HouseSystem>(normalizeHouseSystem(settings?.houseSystem))
  const previousHouseSystemRef = useRef<HouseSystem | null>(null)
  // Garantir que o motor use o sistema salvo ao entrar na Home
  useEffect(() => {
    const normalized = normalizeHouseSystem(settings?.houseSystem)
    setHouseSystem(normalized)
      ; (globalThis as any).__userHouseSystem = normalized
    if (previousHouseSystemRef.current && previousHouseSystemRef.current !== normalized) {
      refreshData(true)
    }
    previousHouseSystemRef.current = normalized
  }, [settings?.houseSystem, refreshData])

  const [refreshing, setRefreshing] = useState(false)
  const [selectedArea, setSelectedArea] = useState<any>(null)
  const [modalVisible, setModalVisible] = useState(false)

  /**
   * Já tocou em algo da tela nesta sessão.
   *
   * ⚠️ O ASTRÓLOGO ENTRA DEPOIS DA DÚVIDA, não antes dela. O rosto dele ficava
   * no canto desde o primeiro instante, sobre uma tela que a pessoa ainda não
   * leu — oferecendo resposta para uma pergunta que ela não fez. Quem abre um
   * detalhe já está perguntando algo; é aí que o convite passa a fazer sentido.
   *
   * ⚠️ NÃO PERSISTE entre aberturas do app, de propósito. Guardar isso faria o
   * botão voltar a ser permanente a partir do segundo dia, que é exatamente o
   * que se quis desfazer.
   */
  const [jaExplorou, setJaExplorou] = useState(false)
  // A roda (SVG pesado) monta logo após a Home abrir, pra não atrasar a 1ª pintura.
  // InteractionManager pode nunca resolver se algo fica animando na tela, então há
  // um fallback por tempo — garante que a roda aparece de qualquer forma.
  const [wheelReady, setWheelReady] = useState(false)
  useEffect(() => {
    let done = false
    const mark = () => { if (!done) { done = true; setWheelReady(true) } }
    const task = InteractionManager.runAfterInteractions(mark)
    const timer = setTimeout(mark, 600)
    return () => { done = true; task.cancel(); clearTimeout(timer) }
  }, [])
  const scrollRef = useRef<ScrollView>(null)
  // Grade da roda clicável → rola até a leitura do planeta no card de comparação
  // abaixo. measureLayout funciona no PWA e no APK (não usa getElementById).
  const wheelAnchorsRef = useRef<Record<string, any>>({})
  const registerWheelAnchor = React.useCallback((key: string, node: any) => {
    if (node) wheelAnchorsRef.current[key] = node
    else delete wheelAnchorsRef.current[key]
  }, [])
  const scrollToWheelAnchor = React.useCallback((key: string) => {
    const node = wheelAnchorsRef.current[key]
    const scroll = scrollRef.current as any
    if (!node || !scroll) return
    try {
      const scrollNode = scroll.getScrollableNode ? scroll.getScrollableNode() : scroll
      node.measureLayout(scrollNode, (_x: number, y: number) => scroll.scrollTo({ y: Math.max(0, y - 12), animated: true }), () => { })
    } catch { }
  }, [])
  const anchorNorm = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const PERSONAL_PLANETS_SET = React.useRef(new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'])).current
  const handleSelectNatalAspect = React.useCallback((a: { planet1: string; planet2: string; type: string }) => {
    if (!a) return
    const target = PERSONAL_PLANETS_SET.has(a.planet1) ? a.planet1 : PERSONAL_PLANETS_SET.has(a.planet2) ? a.planet2 : a.planet1
    scrollToWheelAnchor(`planet:${anchorNorm(target)}`)
  }, [scrollToWheelAnchor, PERSONAL_PLANETS_SET])
  const handleSelectTransitAspect = React.useCallback((cellId: string) => {
    // txr-<transito>-<tipo>-<natal>: rola até o planeta NATAL do par (última parte)
    const natal = (cellId || '').split('-').pop() || ''
    if (natal) scrollToWheelAnchor(`planet:${natal}`)
  }, [scrollToWheelAnchor])
  const [showTop, setShowTop] = useState(false)
  // Âncoras do tour guiado (holofote) — destacam os recursos reais.
  const aHeader = useTourAnchor('home.header')
  const aMoon = useTourAnchor('home.moon')
  // ⚠️ "O seu dia" nao tinha ancora. E o PRIMEIRO card da tela e o que mais
  // mudou — frases agrupadas por tempo, origem discreta, toque abrindo a
  // leitura curada —, e o tour passava direto dele: ia do cabecalho para a
  // Lua, para as areas, para a roda. A parte que mais mudou era a unica sem
  // explicacao.
  const aToday = useTourAnchor('home.today')
  const aAreas = useTourAnchor('home.areas')
  const aWheel = useTourAnchor('home.wheel')
  const aTransits = useTourAnchor('home.transits')
  const aNotif = useTourAnchor('home.notif')
  useTourScroller('Home', React.useCallback((y: number) => (scrollRef.current as any)?.scrollTo({ y, animated: true }), []))
  // TOUR DE PRIMEIRO ACESSO — escrito para quem NUNCA viu um mapa astral.
  //
  // A versão anterior era escrita por quem já sabe: no segundo passo despejava
  // "glifo do Kin", "Tzolkin", "selo, tom, Oráculo" e "Sincronário das 13 Luas"
  // de uma vez. Quem não é do ramo fecha o app ali. O Tzolkin não sumiu — saiu
  // da porta de entrada e virou descoberta de quem já se ambientou.
  //
  // Cada passo responde "o que é isso e por que me importa", nessa ordem, sem
  // nenhum termo que o próprio passo não explique.
  const buildHomeTour = React.useCallback(() => ([
    { id: 'home.header', title: tl('Você em três traços', 'You in three traits', 'Tu en tres rasgos', 'Tu in tre tratti'),
      body: tl('Sol é o que te move; Lua, como você sente; Ascendente (↑), a impressão que você passa ao chegar. Toque na foto para trocá-la.', 'Sun is what drives you; Moon, how you feel; Ascendant (↑), the impression you give on arrival. Tap the photo to change it.', 'El Sol es lo que te mueve; la Luna, como sientes; el Ascendente (↑), la impresion que das al llegar. Toca la foto para cambiarla.', 'Il Sole e cio che ti muove; la Luna, come senti; l Ascendente (↑), l impressione che dai quando arrivi. Tocca la foto per cambiarla.') },
    { id: 'home.moon', title: tl('A Lua de hoje', "Today's Moon", 'La Luna de hoy', 'La Luna di oggi'),
      body: tl('A Lua muda de signo a cada dois dias e e a parte do ceu que mexe mais rapido com o seu humor. Toque para ver a fase de hoje.', 'The Moon changes sign every couple of days and is the part of the sky that shifts your mood fastest. Tap to see today\'s phase.', 'La Luna cambia de signo cada dos dias y es la parte del cielo que mueve mas rapido tu animo. Toca para ver la fase de hoy.', 'La Luna cambia segno ogni due giorni ed e la parte del cielo che muove piu in fretta il tuo umore. Tocca per vedere la fase di oggi.') },
    { id: 'home.today', title: tl('O seu dia', 'Your day', 'Tu dia', 'La tua giornata'),
      body: tl('O que o céu de hoje mexe em você, em frases diretas. Elas vêm separadas por tempo: o que acontece agora, o que está chegando e os trânsitos longos, que duram meses. Toque em qualquer frase para a leitura completa.', 'What today\'s sky stirs in you, in plain sentences. They come split by time: what is happening now, what is coming, and the long transits that last months. Tap any sentence for the full reading.', 'Lo que el cielo de hoy mueve en ti, en frases directas. Vienen separadas por tiempo: lo que pasa ahora, lo que llega y los transitos largos, que duran meses. Toca cualquier frase para la lectura completa.', 'Cio che il cielo di oggi muove in te, in frasi dirette. Arrivano divise per tempo: cosa accade ora, cosa sta arrivando e i transiti lunghi, che durano mesi. Tocca una frase per la lettura completa.') },
    { id: 'home.wheel', title: tl('Seu mapa e o céu de agora', 'Your chart and the sky right now', 'Tu mapa y el cielo de ahora', 'Il tuo tema e il cielo di adesso'),
      body: tl('O círculo de dentro é o céu de quando você nasceu; o de fora, onde os planetas estão agora. Onde eles se encontram, algo é ativado. Logo abaixo, os botões filtram por planeta e a tabela mostra os mesmos encontros em forma de grade — toque em qualquer um para ler.', 'The inner circle is the sky when you were born; the outer one, where the planets are now. Where they meet, something gets activated. Just below, the buttons filter by planet and the table shows the same meetings as a grid — tap any of them to read.', 'El circulo interno es el cielo de cuando naciste; el externo, donde estan los planetas ahora. Donde se encuentran, algo se activa. Justo debajo, los botones filtran por planeta y la tabla muestra los mismos encuentros en forma de rejilla — toca cualquiera para leer.', 'Il cerchio interno e il cielo di quando sei nato; quello esterno, dove sono i pianeti adesso. Dove si incontrano, qualcosa si attiva. Subito sotto, i pulsanti filtrano per pianeta e la tabella mostra gli stessi incontri in griglia — tocca uno qualsiasi per leggere.') },
    { id: 'home.areas', title: tl('O que o dia mexe na sua vida', 'What today stirs in your life', 'Lo que el dia mueve en tu vida', 'Cosa il giorno muove nella tua vita'),
      body: tl('Oito partes da vida — amor, trabalho, dinheiro, saúde e outras. A barra mostra o quanto cada uma está em movimento hoje. Toque numa para entender o porquê.', 'Eight parts of life — love, work, money, health and others. The bar shows how much each one is in motion today. Tap one to understand why.', 'Ocho partes de la vida — amor, trabajo, dinero, salud y otras. La barra muestra cuanto se mueve cada una hoy. Toca una para entender el porque.', 'Otto parti della vita — amore, lavoro, denaro, salute e altre. La barra mostra quanto ognuna e in movimento oggi. Tocca una per capire il perche.') },
    // ⚠️ Este passo descrevia "a tabela de encontros, cada símbolo é uma
    // conversa" — que é a GRADE, e a grade mora junto da roda, não aqui. O
    // holofote caía nos cards de planeta enquanto o texto falava de outra
    // coisa. Agora descreve o que de fato ilumina.
    { id: 'home.transits', title: tl('Planeta por planeta', 'Planet by planet', 'Planeta por planeta', 'Pianeta per pianeta'),
      body: tl('Cada planeta em detalhe: onde ele está hoje, que parte da sua vida ele ativa e o que isso quer dizer. Toque num planeta para abrir a leitura.', 'Each planet in detail: where it is today, which part of your life it stirs and what that means. Tap a planet to open the reading.', 'Cada planeta en detalle: donde esta hoy, que parte de tu vida activa y que significa eso. Toca un planeta para abrir la lectura.', 'Ogni pianeta in dettaglio: dove si trova oggi, quale parte della tua vita muove e cosa significa. Tocca un pianeta per aprire la lettura.') },
    // ⚠️ POR ULTIMO DE PROPOSITO, fora da ordem da tela (onde o banner fica
    // depois dos cards de planeta).
    //
    // Ele e CONDICIONAL: so existe enquanto a permissao de push nao foi dada.
    // No meio do tour, um passo sem holofote quebraria a sequencia para quem
    // ja permitiu; no fim, ele apenas nao acontece.
    //
    // E vale ensina-lo: medido na base, so 12 de 65 pessoas tem token de push
    // — o gargalo nao e a entrega, e a permissao nunca pedida na hora certa.
    { id: 'home.notif', title: tl('Avisos no seu celular', 'Alerts on your phone', 'Avisos en tu celular', 'Avvisi sul telefono'),
      body: tl('Para saber dos dias importantes sem precisar abrir o app. Avisamos quando um trânsito chega ao ponto exato ou quando o dia pede atenção — não todo dia, só quando há o que dizer.', 'So you hear about the days that matter without opening the app. We let you know when a transit hits its exact point or when the day asks for care — not every day, only when there is something to say.', 'Para enterarte de los dias importantes sin abrir la app. Avisamos cuando un transito llega al punto exacto o cuando el dia pide atencion — no todos los dias, solo cuando hay algo que decir.', 'Per sapere dei giorni importanti senza aprire l app. Avvisiamo quando un transito arriva al punto esatto o quando il giorno chiede attenzione — non ogni giorno, solo quando c e qualcosa da dire.') },
  ]), [language]) // eslint-disable-line react-hooks/exhaustive-deps
  const { openTour: openHomeTour } = useTabTour('tour_seen_home_v4', 'Home', buildHomeTour)
  const { width } = useWindowDimensions()
  const { visao: visaoDeStatus, alternar: alternarVisao } = useVisaoDeStatus()

  /**
   * ⚠️ O BOTÃO ANUNCIA O DESTINO, não o estado atual. A primeira versão eram
   * dois ícones cinza e ninguém descobriria que há outra visão ali; desde então
   * ele leva a palavra de para onde vai. Com TRÊS vistas isso passa a depender
   * do ciclo, então o rótulo sai de `proximaVisao` e não de um ternário — assim
   * acrescentar uma quarta vista um dia não exige mexer aqui.
   */
  const proximaVistaDoStatus = React.useMemo(() => {
    const destino = proximaVisao('home', visaoDeStatus)
    const porVista = {
      barras: {
        rotulo: tl('Barras', 'Bars', 'Barras', 'Barre'),
        icone: 'stats-chart-outline' as const,
        rotuloFalado: tl('Ver em barras', 'See as bars', 'Ver en barras', 'Vedi a barre'),
      },
      roda: {
        rotulo: tl('Roda', 'Wheel', 'Rueda', 'Ruota'),
        icone: 'pie-chart-outline' as const,
        rotuloFalado: tl('Ver na roda', 'See as wheel', 'Ver en rueda', 'Vedi a ruota'),
      },
      fichas: {
        rotulo: tl('Fichas', 'Cards', 'Fichas', 'Schede'),
        icone: 'grid-outline' as const,
        rotuloFalado: tl('Ver em fichas', 'See as cards', 'Ver en fichas', 'Vedi a schede'),
      },
    }
    return porVista[destino]
  }, [visaoDeStatus, language])
  const showDesktopScrollbar = Platform.OS === 'web' && width >= 1024
  const uiText = React.useCallback((text: string) => decodeUnicodeEscapes(text), [])

  // Função para abrir modal de detalhes
  const handleAreaPress = React.useCallback((areaName: string, areaData: any) => {
    setSelectedArea({
      name: areaName,
      ...areaData
    })
    setModalVisible(true)
    setJaExplorou(true)
  }, [])


  const getLifeAreaFactors = React.useCallback((areaName: string): string[] => {
    const debugArea = transitData?.currentTransits?.debug?.lifeAreas?.[areaName]
    const planetDetails = debugArea?.planetDetails || []
    if (!planetDetails.length) return []
    const avg = (values: number[]) =>
      Math.round(values.reduce((sum, val) => sum + val, 0) / Math.max(1, values.length))
    const avgSign = avg(planetDetails.map((p: any) => Number(p.signScore || 0)))
    const avgHouse = avg(planetDetails.map((p: any) => Number(p.houseScore || 0)))
    const tags = Array.from(
      new Set(
        planetDetails
          .flatMap((p: any) => (p.conditions?.tags || []))
          .map((tag: string) => String(tag || '').trim())
          .filter((tag: string) => tag.length > 0)
      )
    )
    const aspectsCount = planetDetails.reduce((sum: number, p: any) => {
      const count = Array.isArray(p.aspects) ? p.aspects.length : 0
      return sum + count
    }, 0)
    return [
      tl(
        `Dignidade no signo: media ${avgSign} (forca essencial do planeta).`,
        `Sign dignity: average ${avgSign} (planet essential strength).`,
        `Dignidad en el signo: media ${avgSign} (fuerza esencial del planeta).`,
        `Dignità nel segno: media ${avgSign} (forza essenziale del pianeta).`
      ),
      tl(
        `Casa astrologica: media ${avgHouse} (relevancia da casa).`,
        `Astrological house: average ${avgHouse} (house relevance).`,
        `Casa astrológica: media ${avgHouse} (relevancia de la casa).`,
        `Casa astrologica: media ${avgHouse} (rilevanza della casa).`
      ),
      tl(
        `Condicoes acidentais: ${tags.length ? tags.join(', ') : 'nenhuma destacada'}.`,
        `Accidental conditions: ${tags.length ? tags.join(', ') : 'none highlighted'}.`,
        `Condiciones accidentales: ${tags.length ? tags.join(', ') : 'ninguna destacada'}.`,
        `Condizioni accidentali: ${tags.length ? tags.join(', ') : 'nessuna evidenziata'}.`
      ),
      tl(
        `Aspectos considerados: ${aspectsCount} (harmonicos e desafiadores).`,
        `Considered aspects: ${aspectsCount} (harmonic and challenging).`,
        `Aspectos considerados: ${aspectsCount} (armónicos y desafiantes).`,
        `Aspetti considerati: ${aspectsCount} (armonici e impegnativi).`
      ),
      tl(
        'Peso planetario: luminares/sociais/transpessoais ajustam a influencia.',
        'Planetary weighting: luminaries/social/transpersonal adjust influence.',
        'Peso planetario: luminares/sociales/transpersonales ajustan la influencia.',
        'Peso planetario: luminari/sociali/transpersonali regolano l influenza.'
      )
    ]
  }, [transitData?.currentTransits?.debug?.lifeAreas, tl])

  const allLifeAreaFactors = React.useMemo<Record<string, string[]>>(() => {
    const result: Record<string, string[]> = {}
    for (const name of LIFE_AREA_ORDER) {
      result[name] = getLifeAreaFactors(name)
    }
    return result
  }, [getLifeAreaFactors])

  useEffect(() => {
    if (user) initializeNotifications()
  }, [user])

  // Toast simples ao reprocessar casas natais
  useEffect(() => {
    const handler = () => {
      try {
        Alert.alert(
          tl('Sucesso', 'Success', 'Éxito', 'Successo'),
          tl('Casas recalculadas com sucesso!', 'Houses recalculated successfully!', '¡Casas recalculadas con éxito!', 'Case ricalcolate con successo!')
        )
        refreshData(true)
      } catch { }
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('natal-houses-reprocessed', handler as any)
      return () => window.removeEventListener('natal-houses-reprocessed', handler as any)
    }
  }, [])

  // Recalcular quando sistema de casas for alterado via toggle global
  useEffect(() => {
    const onSysChanged = () => {
      try { refreshData(true) } catch { }
    }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('house-system-changed', onSysChanged as any)
      return () => window.removeEventListener('house-system-changed', onSysChanged as any)
    }
  }, [])

  const initializeNotifications = async () => {
    if (!user) return

    try {
      console.log('?? Inicializando notifica\u00E7\u00F5es push...')
      // TODO: Implementar notifica\u00E7\u00F5es push quando o servi\u00E7o estiver dispon\u00EDvel
      console.log('? Notifica\u00E7\u00F5es push configuradas com sucesso')
    } catch (error) {
      console.error('? Erro ao inicializar notifica\u00E7\u00F5es:', error)
    }
  }

  const onRefresh = async () => {
    setRefreshing(true)
    await refreshData()
    setRefreshing(false)
  }

  const lifeAreasForDisplay = React.useMemo(() => {
    // Fonte única da verdade: snapshot do backend (mesmo engine que alimenta push,
    // digest e agente WhatsApp). Engine local/cache só como fallback quando o
    // backend não está fresco — evita divergência entre app e demais canais.
    if (backendFresh && backendLifeAreas && Object.keys(backendLifeAreas).length > 0) {
      return backendLifeAreas
    }
    if (transitData?.lifeAreas && Object.keys(transitData.lifeAreas).length > 0) return transitData.lifeAreas
    return backendLifeAreas || null
  }, [backendFresh, backendLifeAreas, transitData?.lifeAreas])

  // Trânsito mais intenso do dia para a frase explicativa do score
  const navigation = useNavigation<any>()

  // Upsell pós-cadastro (1×): mostra os benefícios da assinatura no pico de
  // interesse. Não mostra a quem já assina; "Agora não" fecha e não repete.
  const { subscription: _subForIntro, loading: _subLoading } = useSubscription()
  const [showSubIntro, setShowSubIntro] = useState(false)
  // Quem está no trial NÃO vê o convite de planos: acabou de entrar, já recebeu as
  // boas-vindas do trial, e dois avisos de assinatura seguidos no primeiro acesso
  // afastam em vez de converter. O convite volta quando o trial termina — que é
  // quando ele de fato tem o que dizer.
  const { trialActive: _trialParaIntro } = useSubscriptionCheck()
  useEffect(() => {
    if (_subLoading || _subForIntro?.isActive || _trialParaIntro) return
    let cancelled = false
    AsyncStorage.getItem('subIntroSeen_v1').then((v) => { if (!cancelled && !v) setShowSubIntro(true) }).catch(() => {})
    return () => { cancelled = true }
  }, [_subLoading, _subForIntro, _trialParaIntro])
  const dismissSubIntro = () => { setShowSubIntro(false); AsyncStorage.setItem('subIntroSeen_v1', '1').catch(() => {}) }

  // Headline = trânsito pessoal (trânsito→natal) de maior força. Mesma fonte da tela
  // PersonalTransits, então o texto do card bate com o 1º item da lista que ele abre.
  const topTransit = React.useMemo(() => {
    const rich = transitData?.dailyOverview?.personalTodayRich
    if (!Array.isArray(rich) || rich.length === 0) return null
    let best: { planet1: string; type: string; planet2: string; strength: number; house: number | null } | null = null
    for (const item of rich as any[]) {
      const strength = typeof item?.strength === 'number' ? item.strength : 0
      if (!best || strength > best.strength) {
        // planet1 = planeta em trânsito; planet2 = planeta natal ("com seu ...")
        best = { planet1: item.transitPlanet, type: item.type, planet2: item.natalPlanet, strength, house: typeof item.house === 'number' ? item.house : null }
      }
    }
    return best
  }, [transitData?.dailyOverview?.personalTodayRich])

  // Quantos trânsitos pessoais o dia tem — deduplicado com a MESMA chave da tela
  // PersonalTransits (natal|type|transit), para o "N hoje" bater com a lista aberta.
  const personalTransitCount = React.useMemo(() => {
    const rich = transitData?.dailyOverview?.personalTodayRich
    if (!Array.isArray(rich)) return 0
    const seen = new Set<string>()
    for (const it of rich as any[]) seen.add(`${it.natalPlanet}|${it.type}|${it.transitPlanet}`)
    return seen.size
  }, [transitData?.dailyOverview?.personalTodayRich])

  // Signos de Sol e Lua natais para o header (já vêm em pt-BR do engine).
  const natalSunSign = React.useMemo(() => {
    const comparisons = transitData?.currentTransits?.planetComparisons
    return Array.isArray(comparisons)
      ? (comparisons as any[]).find((c) => c?.name === 'Sun')?.natal?.sign
      : undefined
  }, [transitData?.currentTransits?.planetComparisons])

  const natalMoonSign = React.useMemo(() => {
    const comparisons = transitData?.currentTransits?.planetComparisons
    return Array.isArray(comparisons)
      ? (comparisons as any[]).find((c) => c?.name === 'Moon')?.natal?.sign
      : undefined
  }, [transitData?.currentTransits?.planetComparisons])

  const orderedLifeAreas = React.useMemo(() => {
    if (!lifeAreasForDisplay) return []
    return HOME_LIFE_AREA_ORDER
      .map((key) => [key, (lifeAreasForDisplay as any)[key]] as const)
      .filter(([_, area]) => !!area)
  }, [lifeAreasForDisplay])

  const normalizeDisplayArea = React.useCallback((name: string, area: any) => {
    const percentage = typeof area?.percentage === 'number'
      ? area.percentage
      : (typeof area?.status === 'number' ? area.status : null)
    const activeTransits = Array.isArray(area?.activeTransits) ? area.activeTransits : []
    const avgImpact = activeTransits.length
      ? activeTransits.reduce((sum: number, item: any) => {
        const raw = Number(item?.impact)
        return sum + (Number.isFinite(raw) ? Math.abs(raw) : 0)
      }, 0) / activeTransits.length
      : null
    const movementScore = (() => {
      const normalized = normalizeAxisScore((area as any)?.movementScore)
      if (normalized !== null) return normalized
      const densityScore = Math.min(100, activeTransits.length * 14)
      const impactScore = avgImpact !== null ? Math.min(100, Math.round(avgImpact * 100)) : null
      if (impactScore === null && densityScore === 0) return null
      const merged = impactScore === null
        ? densityScore
        : Math.round((densityScore * 0.55) + (impactScore * 0.45))
      return Math.max(0, Math.min(100, merged))
    })()
    // ⚠️ AQUI É ONDE A ESCALA EXIBIDA NASCE, e em um lugar só. O motor produz
    // um número cujo típico é 41 e cujo patamar muda de área para área
    // (Carreira 36, Comunicação 45). `escalaDaArea` remapeia para a escala em
    // que 50 é o típico EM TODA ÁREA — ver `constants/escalaExibida.ts`.
    //
    // ⚠️ O CRU FICA GUARDADO em `bruto`. Ele é o que o backend gravou e o que
    // os alertas leem; perder o original aqui esconderia a origem de qualquer
    // divergência futura.
    //
    // ⚠️ SE A ÁREA NÃO TIVER ÂNCORA, fica o cru — e isso é deliberado: área
    // nova apareceria com o número do motor em vez de sumir da tela.
    const exibido = escalaDaArea(name, percentage)
    const valorFinal = exibido !== null ? exibido : percentage
    return {
      name,
      ...area,
      bruto: percentage,
      status: typeof valorFinal === 'number' ? valorFinal : 0,
      percentage: typeof valorFinal === 'number' ? valorFinal : percentage,
      movementScore,
      // ⚠️ Sem reserva, ao contrário do movimento: a atenção o motor calcula ou
      // não calcula. Inventar um valor aqui encheria a roda de traços laranja
      // derivados de outra régua, e a atenção já é 84% o espelho da nota — um
      // palpite a mais ali seria barulho com cara de medida.
      attentionScore: normalizeAxisScore((area as any)?.attentionScore),
      criticalLevel: typeof percentage === 'number' ? percentage < STATUS_THRESHOLDS.criticalBelow : !!area?.criticalLevel,
    }
  }, [])

  const memoizedAreas = React.useMemo(() => {
    return orderedLifeAreas.map(([name, area]) => {
      const normalizedArea = normalizeDisplayArea(name, area)
      const byAreaCount = getAreaTransitCount(
        name,
        transitData?.currentTransits as any,
        backendCurrentTransits as any
      )
      const activeTransitsCount = Array.isArray((normalizedArea as any)?.activeTransits)
        ? (normalizedArea as any).activeTransits.length
        : 0
      const transitCount = Math.max(byAreaCount, activeTransitsCount)
      return { name, normalizedArea, transitCount }
    })
  }, [orderedLifeAreas, normalizeDisplayArea, transitData?.currentTransits, backendCurrentTransits])

  /**
   * Os eixos da roda de status.
   *
   * ⚠️ Derivados do MESMO `memoizedAreas` que alimenta os cards acima dela, e na
   * MESMA ordem. Montar uma lista própria aqui faria a roda e os cards
   * discordarem no dia em que um dos dois mudasse — e a ordem fixa é o que
   * permite comparar a silhueta de hoje com a de ontem.
   */
  const eixosDaRoda = React.useMemo<EixoDaRoda[]>(() => {
    return memoizedAreas.map(({ name, normalizedArea }) => ({
      chave: name,
      rotulo: getLifeAreaLabelI18n(name, language),
      // `percentage` ja vem 0-100 ou null. O null segue adiante COMO null: a
      // roda pinta "sem dado" em cinza em vez de fingir zero, que sairia
      // vermelho de critico.
      valor: typeof (normalizedArea as any)?.percentage === 'number' ? (normalizedArea as any).percentage : null,
      // ⚠️ O MOVIMENTO vem de `movementScore`, que o MOTOR já calcula por
      // área — não de uma conta local. Houve uma versão que derivava isto da
      // duração dos trânsitos aqui no app: reinvenção de algo que já existia,
      // e com regra diferente da do motor, então a mesma área podia ter dois
      // "movimentos" dependendo de onde se olhasse.
      //
      // `normalizeDisplayArea` já resolve o campo e tem a própria reserva
      // (densidade × impacto) para quando ele não vem.
      movimento: typeof (normalizedArea as any)?.movementScore === 'number'
        ? (normalizedArea as any).movementScore
        : null,
      // ⚠️ ATENÇÃO mede quase o oposto da nota (r=-0,84 em 60 pessoas), e por
      // isso ela vai para FORA do vértice no desenho: lá ela não disputa com a
      // silhueta e ainda usa o espaço entre o polígono e a borda, que nos
      // dados reais fica vazio em quase metade do raio.
      atencao: typeof (normalizedArea as any)?.attentionScore === 'number'
        ? (normalizedArea as any).attentionScore
        : null,
    }))
  }, [memoizedAreas, language, transitData?.currentTransits, backendCurrentTransits])

  const abrirAreaDaRoda = React.useCallback((chave: string) => {
    const alvo = memoizedAreas.find((a) => a.name === chave)
    if (alvo) handleAreaPress(alvo.name, alvo.normalizedArea)
  }, [memoizedAreas, handleAreaPress])

  if (loading && !transitData) {
    return (
      <LinearGradient colors={['#0F0F23', '#1A1A3A']} style={styles.container}>
        <View style={styles.loadingContainer}>
          <StarLoader size={36} color="#FFD700" />
          <Text style={styles.loadingText}>
            {tl('Carregando seus trânsitos...', 'Loading your transits...', 'Cargando tus tránsitos...', 'Caricamento dei tuoi transiti...')}
          </Text>
        </View>
      </LinearGradient>
    )
  }

  if (error && !transitData) {
    return (
      <LinearGradient colors={['#0F0F23', '#1A1A3A']} style={styles.container}>
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={64} color="#EF4444" />
          <Text style={styles.errorTitle}>{tl('Erro', 'Error', 'Error', 'Errore')}</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => refreshData()}>
            <Text style={styles.retryButtonText}>{tl('Tentar novamente', 'Try again', 'Intentar de nuevo', 'Riprova')}</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    )
  }

  // `transitData` vem EXCLUSIVAMENTE do motor local — que na web não roda
  // (`BACKEND_ONLY_STATUS`). Testar só ele fazia a tela desistir com o
  // snapshot do backend pronto logo atrás: `lifeAreasForDisplay` já cai em
  // `backendLifeAreas`, o card de trânsitos já recebe
  // `astrologyDataFallback={backendCurrentTransits}` e todo bloco que depende
  // do motor já está atrás de `transitData?.`. A Home sempre soube renderizar
  // sem o motor; era esta guarda que não deixava chegar lá.
  //
  // Trocar a mensagem de "em processamento" para "não foi possível" deixou a
  // tela honesta e igualmente inútil: o certo é não mostrar tela nenhuma
  // quando existe conteúdo. Vazio só se justifica quando não há NADA.
  const temSnapshotBackend = !!backendLifeAreas && Object.keys(backendLifeAreas).length > 0

  if (!loading && !transitData && !temSnapshotBackend && !error) {
    // "Em processamento" é VERDADE quando ainda vai acontecer algo, e MENTIRA
    // quando o cálculo já terminou sem resultado. `engineFailed` separa os dois
    // casos: sem ele, a tela prometia um cálculo que nunca viria e a pessoa
    // ficava puxando para atualizar à toa.
    const calculoFalhou = engineFailed
    return (
      <LinearGradient colors={['#0F0F23', '#1A1A3A']} style={styles.container}>
        <View style={styles.emptyStateContainer}>
          <Ionicons
            name={calculoFalhou ? 'cloud-offline-outline' : 'planet-outline'}
            size={56}
            color={calculoFalhou ? '#fbbf24' : '#FFD700'}
            style={{ opacity: calculoFalhou ? 0.8 : 0.4 }}
          />
          <Text style={styles.emptyStateTitle}>
            {calculoFalhou
              ? tl('Não foi possível montar seu mapa', 'Could not build your chart', 'No fue posible armar tu mapa', 'Non e stato possibile creare la tua mappa')
              : tl('Mapa em processamento', 'Chart processing', 'Mapa en proceso', 'Mappa in elaborazione')}
          </Text>
          <Text style={styles.emptyStateText}>
            {calculoFalhou
              ? tl(
                  'O cálculo não concluiu desta vez. Tente novamente — se insistir, abra pelo aplicativo, que calcula no próprio aparelho.',
                  'The calculation did not finish this time. Try again — if it persists, open the app, which calculates on your device.',
                  'El calculo no termino esta vez. Intenta de nuevo — si persiste, abre la aplicacion, que calcula en tu dispositivo.',
                  'Il calcolo non e terminato stavolta. Riprova — se persiste, apri l app, che calcola sul tuo dispositivo.',
                )
              : tl(
                  'Seus dados astrológicos estão sendo calculados. Puxe para baixo para atualizar.',
                  'Your astrological data is being calculated. Pull down to refresh.',
                  'Tus datos astrológicos están siendo calculados. Desliza hacia abajo para actualizar.',
                  'I tuoi dati astrologici sono in elaborazione. Trascina verso il basso per aggiornare.'
                )}
          </Text>
          <TouchableOpacity style={styles.emptyStateButton} onPress={() => refreshData()}>
            <Text style={styles.emptyStateButtonText}>
              {tl('Tentar novamente', 'Try again', 'Intentar de nuevo', 'Riprova')}
            </Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    )
  }

  return (
    <LinearGradient colors={['#0F0F23', '#1A1A3A']} style={styles.container}>
      {/* Starfield apenas no PWA/web */}
      {typeof document !== 'undefined' && ((globalThis as any).__effectsIntensity !== 'low') && (
        <View
          // @ts-ignore
          ref={(ref: any) => {
            try {
              if (ref && mountStarfield) mountStarfield(ref as unknown as HTMLElement, { count: 50 })
            } catch { }
          }}
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
      {localOverrideActive && (
        <View style={styles.statusToast}>
          <Text style={styles.statusToastText}>{tl('Recarregando status', 'Refreshing status', 'Recargando estado', 'Aggiornamento stato')}</Text>
        </View>
      )}
      <ScrollView
        ref={scrollRef}
        style={styles.scrollView}
        showsVerticalScrollIndicator={showDesktopScrollbar}
        scrollEventThrottle={16}
        onScroll={(e) => setShowTop(e.nativeEvent.contentOffset.y > SCROLL_TOP_THRESHOLD)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#FFD700"
            colors={['#FFD700']}
          />
        }
      >
        {/* Header */}
        <View {...aHeader}>
          <HomeHeader
            sunSign={natalSunSign}
            moonSign={natalMoonSign}
            moonAnchor={aMoon}
            onPressHelp={openHomeTour}
          />
        </View>

        {/* Aviso ANTES de tudo: se parte do conteúdo não vem, a pessoa
            precisa saber disso antes de interpretar as ausências. */}
        <AvisoConteudoIncompleto
          visivel={engineFailed}
          detalhe={falhaDetalhe}
          carregando={loading}
          onTentarNovamente={() => refreshData(true)}
        />

        {/* A ORDEM DE LEITURA da Home: "Seu dia" e, abaixo, os três blocos na
            sequência que a pessoa escolher. A frase vem primeiro e FORA da
            reordenação porque é a única parte que responde sozinha a quem abre
            o app de manhã — tirar do topo piora a tela para todo mundo. */}
        <View {...aToday}>
          <FraseDoDia
            transitos={transitData?.dailyOverview?.personalTodayRich}
            areas={orderedLifeAreas}
            // ⚠️ O nível vem PRONTO do motor; a tela não o recalcula. O balanço
            // tenso×fácil ao lado é outra conta (contagem, não ponderação), e
            // derivar o nível aqui faria a mesma linha dar duas respostas.
            nivelDoDia={backendStatusPersonal?.level ?? null}
          />
        </View>

        {/* ⚠️ UMA LINHA PARA OS DOIS CONTROLES, e não duas empilhadas.
            "Organizar" e "Roda/Fichas" viviam em alturas diferentes da tela,
            cada um na sua linha, e juntos comiam ~44px de altura antes de
            qualquer conteúdo aparecer — numa tela cuja primeira dobra é o que
            a pessoa abre o app para ver.

            Eles não têm o mesmo escopo (um reordena os blocos, o outro troca a
            visão do status) e por isso estavam separados. Mas os dois são
            CONTROLE DA TELA, não conteúdo dela, e é essa a distinção que o
            olho faz primeiro: uma barra de controles lida como uma coisa só.

            ⚠️ O de visão só aparece com o bloco de status visível — ele
            controla aquele bloco, e sem ele não controlaria nada. */}
        {/* ⚠️ O "ORGANIZAR" SAIU. Ele reordenava três blocos — status,
            emoções e céu — e dois deles agora dividem a mesma linha: lado a
            lado não existe "qual vem primeiro". O que sobrava para ordenar era
            um bloco só, e um controle que reordena uma lista de um item é
            ruído com cara de função. */}
        <View style={styles.controlesLinha}>
          {/* ⚠️ SEM CONDICIONAL: o botão comanda os DOIS painéis, e eles estão
              sempre na tela desde que a reordenação saiu. Antes ele dependia de
              `ordemDaHome.includes('status')` — um botão que controlava um bloco
              que podia não estar lá. */}
          <Pressable
            onPress={alternarVisao}
            accessibilityRole="button"
            accessibilityLabel={proximaVistaDoStatus.rotuloFalado}
            hitSlop={10}
            style={({ pressed }) => [
              styles.statusSeta,
              pressed && { backgroundColor: 'rgba(155,180,232,0.18)', borderColor: '#9BB4E8' },
            ]}
          >
            <Ionicons name={proximaVistaDoStatus.icone} size={14} color="#C7D2E8" />
            <Text style={styles.statusSetaTexto}>{proximaVistaDoStatus.rotulo}</Text>
          </Pressable>
        </View>

        {/* ⚠️ A ORDEM DA HOME É FIXA DE NOVO — e isso é uma reversão, não um
            esquecimento.
            
            Ela foi reordenável por um tempo, com um botão "Organizar": três
            blocos (status, emoções, céu) que a pessoa podia trocar de lugar. A
            razão era boa — quem estuda o mapa quer o céu primeiro, quem abre de
            manhã quer o significado — mas o painel de duas colunas tirou o chão
            dela: status e emoções passaram a dividir a mesma linha, e lado a
            lado não existe "qual vem primeiro". Sobrou um bloco para ordenar.
            
            O roteiro que a ordem protegia continua: do mais imediato ao mais
            técnico. "Seu dia" responde a quem não quer mais nada, o painel diz
            onde isso pega na vida e em que tom, e a roda natal com a grade
            explicam de onde tudo saiu. */}
        {/* ⚠️ ÁREAS E EMOCIONAL LADO A LADO, e não dois blocos empilhados.
            É o mesmo céu em duas perguntas — o status diz ONDE o dia pega na
            vida, os anéis dizem QUE TOM ele tende a ter — e vê-los juntos é o
            que permite ler "Amor 4" junto com "Afeto 20" como uma coisa só.

            ⚠️ A COLUNA DAS ÁREAS É MAIOR (1,5 contra 1), e isso saiu do
            desenho e não do gosto: com metade da largura a roda cabe mas os
            OITO RÓTULOS não — sobra um octógono de números sem nome, e o nome
            é metade do que a roda diz. O emocional aguenta a coluna estreita
            porque nunca teve mais do que rótulo e número.

            ⚠️ UM ALTERNADOR SÓ comanda os dois: a vista vale para a tela
            inteira. Dois seletores para a mesma pergunta — "como quero ver
            isto?" — seriam dois lugares para a mesma decisão.

            ⚠️ A ORDEM ENTRE ELES DEIXOU DE SER ESCOLHÍVEL, junto com o botão
            Organizar. Lado a lado não existe "qual vem primeiro": os dois vêm
            ao mesmo tempo, que era o ponto de juntá-los. */}
        <View style={styles.painelDuplo}>
          <View style={styles.colunaAreas}>
          {/* ⚠️ O STATUS vem DEPOIS da roda natal e da grade, e sem moldura,
              assentando direto no fundo do app.

              A ordem de leitura fica: a frase diz o que muda hoje, a roda e a
              grade mostram o céu que produziu isso, o status diz onde aquilo
              pega na vida e as emoções dizem que tom o dia tende a ter. Do que
              acontece para o que significa.

              ⚠️ São DUAS rodas na mesma tela, e isso é deliberado: esta é a sua
              VIDA em oito áreas; a de cima é o CÉU. Não são a mesma coisa em
              escalas diferentes — por isso esta não tem moldura e aquela tem.

              Só aparece com dado — um octógono vazio pareceria defeito. */}
          {eixosDaRoda.length >= 3 ? (
            <AnimatedMount>
              <View {...aAreas}>
                {/* ⚠️ UM ESPACO, DUAS VISOES. A roda e as fichas mostram os MESMOS
                    oito numeros e viviam em lugares diferentes da mesma tela — a
                    mesma informacao ocupando dois espacos e rolando duas vezes.

                    A seta nao e decoracao: sem um alvo visivel, ninguem descobre
                    que ha outra visao. Fica na linha do titulo, que e onde o olho
                    ja passa antes de ler o conteudo. */}
                {/* ⚠️ SEM CABEÇALHO. A linha existia só para segurar o botão de
                    alternar visão, que subiu para a barra de controles — o que
                    restava era um vão de 10px de margem acima da roda, que
                    empurrava o conteúdo para baixo sem dizer nada. */}

                {/* ⚠️ TRÊS VISTAS DO MESMO DADO, e as três saem de `eixosDaRoda`
                    ou de `memoizedAreas` — nenhuma faz conta própria. Duas vistas
                    que calculam o mesmo número por conta própria é como elas
                    passam a discordar sem erro em lugar nenhum.

                    Barras é o padrão de quem nunca escolheu: entrega os oito em
                    quatro linhas de 20px, contra os ~390px da roda. Quem já
                    trocou alguma vez tem a escolha gravada e não é surpreendido. */}
                {visaoDeStatus === 'barras' ? (
                  <BarrasDeAreas eixos={eixosDaRoda} aoTocarEixo={abrirAreaDaRoda} />
                ) : visaoDeStatus === 'roda' ? (
                  <RodaDeStatus eixos={eixosDaRoda} aoTocarEixo={abrirAreaDaRoda} />
                ) : lifeAreasForDisplay ? (
                  <View style={styles.lifeAreasGrid}>
                    {memoizedAreas.map(({ name, normalizedArea, transitCount }) => (
                      <AreaCardItem
                        key={name}
                        name={name}
                        area={normalizedArea}
                        factors={allLifeAreaFactors[name]}
                        transitCount={transitCount}
                        onPress={handleAreaPress}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            </AnimatedMount>
          ) : null}
          </View>
          <View style={styles.colunaEmocoes}>
          {/* ⚠️ AS EMOÇÕES vêm depois do status: é o MESMO céu em outra
              pergunta. O status diz onde o dia pega na vida; estes anéis dizem
              que tom ele tende a ter.

              ⚠️ Os números NÃO medem a emoção de ninguém — o app não tem dado
              nenhum sobre o estado emocional real da pessoa. São derivados dos
              trânsitos, e o componente carrega a linha que diz isso. Se um dia
              alguém remover aquela linha por achá-la ruído, os números passam a
              afirmar o que o dado não sustenta.

              `personalTodayRich` é a mesma fonte que alimenta "O seu dia", então
              a frase lá em cima e as emoções aqui nunca discordam. */}
          <AnimatedMount>
            {/* ⚠️ `valoresGravados` MANDA quando chega. O backend calcula as
                emoções junto do status (`currentTransits.emocoes`), e preferir
                o gravado é o que faz a pessoa ver o MESMO número aqui, no
                agente do WhatsApp e no grupo. O cálculo local segue como
                reserva para quando o status não chegou — o app funciona sem
                backend, com motor próprio. */}
            {/* ⚠️ `transitosDoBackend` MANDA, e é a correção de um bug real: o
                número vinha do valor gravado e a explicação do cálculo local,
                que roda sobre OUTRA lista. A tela mostrou "Sensível 54" junto
                de "Nenhum trânsito de hoje mexe nisso" — os 54 vinham de dois
                trânsitos de Netuno (ao ASC e ao IC) que só existiam na lista
                do backend.

                Recalculando de `transitosRicos` (a mesma lista que gerou o
                gravado), número e explicação saem da mesma fonte e batem por
                construção. `valoresGravados` fica como reserva para status
                antigo, sem a lista; o cálculo local, para quando não há
                backend. */}
            <ClimaEmocional
              transitos={transitData?.dailyOverview?.personalTodayRich as any}
              transitosDoBackend={((backendCurrentTransits as any)?.transitosRicos
                ?? (transitData?.currentTransits as any)?.transitosRicos
                ?? null) as any}
              valoresGravados={(backendCurrentTransits as any)?.emocoes?.valores
                ?? (transitData?.currentTransits as any)?.emocoes?.valores
                ?? null}
              historico={((backendCurrentTransits as any)?.emocoes?.historico
                ?? (transitData?.currentTransits as any)?.emocoes?.historico
                ?? null) as any}
              // ⚠️ Os PLANETAS, nao o gravado: o calculo roda na hora e nao
              // espera o cache de 6h. Sem isto, a aba Mapa mostrava o natal
              // certo enquanto a Home mostrava zero para o mesmo anel. O
              // gravado fica como reserva, para quando os planetas nao vierem
              // do motor local.
              aspectosNatais={((transitData?.currentTransits as any)?.aspectsNatalToNatal ?? null) as any}
              natal={((backendCurrentTransits as any)?.emocoesNatais?.valores
                ?? (transitData?.currentTransits as any)?.emocoesNatais?.valores
                ?? null) as any}
              idioma={language}
              /**
               * ⚠️ COMPACTO NA HOME. O anel cai de 66px para 46 e o bloco de
               * ~184px para ~140 — 44px a menos na primeira dobra.
               *
               * ⚠️ E NÃO DÁ PARA ECONOMIZAR MAIS SEM QUEBRAR COISA: pôr os oito
               * numa linha só desfaria o pareamento de opostos por coluna, e a
               * 6 colunas o anel vai a 36px, onde o número dentro dele deixa de
               * ser legível. Os 44px são o que havia para dar aqui — o grosso
               * da altura já veio da roda virar barras (~300px).
               */
              compacto
              /**
               * ⚠️ A VISTA VEM DE FORA, do mesmo alternador das áreas. Era o
               * pedido: um botão só muda os dois painéis.
               *
               * Só a vista `roda` desenha os anéis. Em `barras` e `fichas` o
               * emocional vira barra — oito fichas numa coluna de ~130px dariam
               * células de 60px, onde o nome não cabe e o número fica sozinho.
               */
              comoBarras={visaoDeStatus !== 'roda'}
            />
          </AnimatedMount>
          </View>
        </View>

          {/* Céu de hoje: roda natal + trânsitos (a grade vem dentro) */}
          {transitData && (
            <View {...aWheel}>
            <AnimatedMount>
              <View style={styles.section}>
                {wheelReady ? (
                  <NatalChartWheelContent
                    // ⚠️ SEM `entreRodaEGrade`: o filtro saiu de entre a roda e a
                    // grade e virou bloco próprio, lá embaixo. A roda e a grade
                    // voltam a ser contíguas, que é como se lê um mapa — o
                    // desenho e a mesma informação em tabela, sem nada no meio.
                    transitData={transitData}
                    loading={loading}
                    showLegend={false}
                    showTransits
                    onSelectTransitAspect={handleSelectTransitAspect}
                    onSelectNatalAspect={handleSelectNatalAspect}
                    onOpenTransits={() => navigation.navigate('PersonalTransits')}
                  />
                ) : (
                  // Skeleton de mesma altura: a roda (SVG pesado) só monta após as
                  // interações, pra não travar a abertura da Home. Não pula o layout.
                  <View style={styles.wheelSkeleton}><ActivityIndicator color="#FFD700" /></View>
                )}
              </View>
            </AnimatedMount>
            </View>
          )}


        {/* ⚠️ O FILTRO DE PLANETAS, agora como bloco próprio.
            Ele morava dentro do componente da roda, no slot `entreRodaEGrade`,
            porque a grade de aspectos mora lá dentro e era o único jeito de
            colocá-lo entre as duas. Saiu de lá a pedido: entre a roda e a
            grade ele separava duas visões da mesma coisa.

            Fica depois das emoções, onde a leitura já fechou e quem quiser
            descer para o detalhe planeta a planeta tem por onde entrar. */}
        {Array.isArray(transitData?.currentTransits?.planetComparisons) &&
        transitData!.currentTransits!.planetComparisons.length > 0 &&
        transitData?.currentTransits?.chartSummary ? (
          <AnimatedMount>
            <PlanetQuickNav showCosmosEntry={false} />
          </AnimatedMount>
        ) : null}

        {/* ⚠️ O status e a roda ficam FORA do bloco da roda natal.
            Uma versão anterior os inseriu DENTRO dele — compilava e renderizava,
            então passou despercebido — e isso os tornava filhos da seção da
            roda e, pior, os prendia ao `{transitData && (`: sem trânsito
            carregado, os cards de status sumiam mesmo havendo dado do backend.
            São seções irmãs, não conteúdo da roda. */}


        {/* ⚠️ O STATUS vem logo DEPOIS DA GRADE, não depois dos cards de
            planeta. A roda e a grade dizem o que o céu faz; o status diz
            onde isso pega na vida — é o fecho dessa leitura. Com os cards
            de planeta no meio, a pessoa saltava do céu para o detalhe de
            cada planeta e só então voltava para "e daí, na minha vida?". */}
        {/* ⚠️ As fichas NAO ficam mais aqui — subiram para o bloco alternavel,
            junto da roda. Repetir os mesmos oito numeros em dois pontos da
            mesma tela fazia a pessoa rolar duas vezes pela mesma informacao. */}

        {/* ⚠️ O filtro NÃO fica mais aqui: ele é passado para dentro da roda,
            em `entreRodaEGrade`. A grade de aspectos mora no mesmo componente
            da roda, então reordenar coisas AQUI nunca ia colocá-lo entre as
            duas — foi o que duas tentativas anteriores fizeram sem perceber,
            movendo o card de planetas em vez da grade. */}

        {/* ⚠️ A GRADE vem logo depois da roda e do filtro, antes do status.
            Ela é a mesma informação da roda em outra forma — e o filtro de
            planetas atua nas duas. Com o status no meio, o controle ficava
            separado de metade do que controla, e a leitura saltava de "o que
            o céu faz" para "onde isso pega na vida" e voltava. */}
        {Array.isArray(transitData?.currentTransits?.planetComparisons) &&
          transitData!.currentTransits!.planetComparisons.length > 0 &&
          transitData?.currentTransits?.chartSummary && (
            <View {...aTransits}>
            <AnimatedMount>
              <View style={styles.section}>
                <TransitComparisonCard
                  planetComparisons={transitData.currentTransits.planetComparisons}
                  chartSummary={transitData.currentTransits.chartSummary}
                  ascendant={transitData.currentTransits.ascendant}
                  midheaven={transitData.currentTransits.midheaven}
                  natalAscendant={transitData.currentTransits.natalAscendant}
                  natalMidheaven={transitData.currentTransits.natalMidheaven}
                  housesCusps={transitData.currentTransits.houses}
                  natalHousesCusps={transitData.currentTransits.natalHouses}
                  lifeAreas={lifeAreasForDisplay || transitData.lifeAreas}
                  lifeAreasDebug={transitData.currentTransits.debug?.lifeAreas || {}}
                  personalWindows={transitData.dailyOverview?.personalTodayRich || []}
                  showOverviewHeader={false}
                  housesApproximate={transitData.currentTransits.natalHousesApproximate ?? false}
                  registerAnchor={registerWheelAnchor}
                />
              </View>
            </AnimatedMount>
            </View>
          )}


        {/* Status das areas de vida — depois da grade.
            A grade mostra o que o ceu faz; o status diz onde isso pega na vida.
            Fecha a leitura em vez de interromper. */}

        {/* Ativar notificações (o passo saiu do onboarding; sem isso não recebe push) */}
        <View {...aNotif}><NotificationOptInBanner /></View>

        {/* Convite proativo pra completar o perfil do Match (só se incompleto) */}
        <MatchInviteCard />




        {loading && !transitData && (
          <View style={styles.chartLoadingContainer}>
            <ActivityIndicator size="large" color="#FFD700" />
            <Text style={styles.chartLoadingText}>
              {tl('Calculando seu mapa…', 'Calculating your chart…', 'Calculando tu mapa…', 'Calcolando la tua mappa…')}
            </Text>
          </View>
        )}


        {/* Tr\u00E2nsitos coletivos (o c\u00E9u de agora) \u2014 grade + livro pra lista completa */}
        <HomeCollectiveGrid />

        {/* Espa\u00E7amento final */}
        {/* ⚠️ A HORA DO CÁLCULO, que faltava. O status vale 6 horas; sem dizer
            quando foi feito, quem reabre o app e vê o mesmo número não sabe se
            o dado está velho ou se o dia é que não mudou — e essa dúvida mina a
            confiança em tudo o que a tela afirma.

            Discreto e no FIM: é metadado, não leitura. Quem nunca se perguntou
            isso não precisa tropeçar nele.

            Só aparece com hora do backend. Com o motor local não há carimbo a
            dar, e inventar um diria que o número veio de onde não veio. */}
        {statusCalculadoEm ? (
          <Pressable
            onPress={() => refreshData(true)}
            accessibilityRole="button"
            accessibilityLabel={tl('Atualizar o status', 'Refresh status', 'Actualizar el estado', 'Aggiorna lo stato')}
            style={styles.carimbo}
            hitSlop={8}
          >
            <Text style={styles.carimboTexto}>
              {tl('Calculado as', 'Calculated at', 'Calculado a las', 'Calcolato alle')}{' '}
              {new Date(statusCalculadoEm).toLocaleTimeString(language || 'pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
            <Ionicons name="refresh" size={11} color="#6b7694" />
          </Pressable>
        ) : null}

        <View style={styles.bottomSpacing} />
      </ScrollView>
      {/* Voltar ao topo fica ACIMA do botão da IA (que só existe aqui, na Home). */}
      <ScrollTopButton
        visible={showTop}
        bottom={Platform.OS === 'ios' ? 94 : 88}
        onPress={() => (scrollRef.current as any)?.scrollTo({ y: 0, animated: true })}
      />
      <AstrologerFab visivel={jaExplorou} />

      {/* ?? MODAL DE DETALHES DA \u00C1REA */}
      <SubscriptionIntroModal
        visible={showSubIntro}
        onClose={dismissSubIntro}
        onSeePlans={() => { dismissSubIntro(); navigation.navigate('Premium', { openTab: 'features' }) }}
      />

      <LifeAreaDetailModal
        visible={modalVisible}
        onClose={() => {
          if (user?.uid && selectedArea) {
            ReadingService.logReading(user.uid, {
              areaName: selectedArea.name,
              areaScore: selectedArea.status ?? 0,
              areaTrend: selectedArea.trend ?? 'stable',
              language,
              source: 'app',
            })
          }
          setModalVisible(false)
        }}
        areaData={selectedArea}
        astrologyData={transitData?.currentTransits}
        astrologyDataFallback={backendCurrentTransits}
      />

      {/* Banners flutuantes: descoberta do agente + instalação do PWA */}
      <WhatsAppAgentBanner />
      <PWADownloadButton />
      {/* Modal de 1º acesso pelo navegador: convite a instalar/adicionar à tela inicial */}
      <PWAInstallModal />
      {/* Boas-vindas do trial: explica o grátis × pago no 1º acesso (sem cadeado surpresa) */}
      {/* TrialWelcomeModal NAO entra aqui: já existe uma instância global no
          AppNavigator, que cobre todas as telas. Montar as duas fazia o mesmo
          modal abrir DUAS vezes na Home — cada cópia com seu próprio estado. */}

    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 16,
    marginTop: 16,
    textAlign: 'center',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  errorTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 8,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 16,
  },
  retryButton: {
    backgroundColor: '#FFD700',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  emptyStateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 16,
  },
  emptyStateTitle: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyStateText: {
    color: '#AAAAAA',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  emptyStateButton: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  emptyStateButtonText: {
    color: '#FFD700',
    fontSize: 14,
  },
  retryButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '600',
  },
  section: {
    marginBottom: 24,
  },
  wheelSkeleton: {
    height: 300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skyLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#161728',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 10,
  },
  skyLegendScore: { fontSize: 22, fontWeight: '800' },
  skyLegendMax: { fontSize: 14, color: '#6E6F8C', fontWeight: '600' },
  skyLegendLevel: { fontSize: 14, fontWeight: '700' },
  skyLegendTransit: { fontSize: 14, lineHeight: 20, color: '#9A9CB8', marginTop: 2 },
  skyLegendMore: { fontSize: 14, color: '#FFD700', fontWeight: '700' },
  dailyScoreCard: {
    flexDirection: 'column',
    alignItems: 'stretch',
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  dailyScoreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  dailyScoreLabel: {
    fontSize: 11, textTransform: 'uppercase',
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#8888AA',
  },
  dailyScoreHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dailyScoreCount: {
    fontSize: 14,
    color: '#8888AA',
    marginRight: 6,
  },
  dailyScoreBody: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dailyScoreCircle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginRight: 12,
  },
  dailyScoreNumber: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  dailyScoreMax: {
    fontSize: 14,
    color: '#888',
    marginLeft: 2,
  },
  dailyScoreInfo: {
    flex: 1,
  },
  dailyScoreLevel: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 1,
  },
  dailyScoreTransit: {
    fontSize: 14,
    color: '#B0B0C0',
    lineHeight: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 8,
  },
  overviewCard: {
    margin: 16,
    borderRadius: 16,
    padding: 20,
  },
  overviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  overviewTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 8,
  },
  overviewContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  overallScore: {
    alignItems: 'center',
    marginRight: 20,
  },
  scoreNumber: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  scoreLabel: {
    fontSize: 14,
    color: '#A0A0A0',
    marginTop: 4,
  },
  overviewDetails: {
    flex: 1,
  },
  overviewMessage: {
    fontSize: 14,
    color: '#FFFFFF',
    lineHeight: 20,
    marginBottom: 12,
  },
  areasSummary: {
    gap: 8,
  },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryText: {
    fontSize: 14, lineHeight: 20,
    color: '#A0A0A0',
    marginLeft: 6,
  },
  alertCard: {
    margin: 16,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  alertTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  alertDescription: {
    fontSize: 14,
    color: '#A0A0A0',
    lineHeight: 20,
    marginBottom: 16,
  },
  alertButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EF4444',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  alertButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  lifeAreasGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 4,
  },
  // A linha que dá título ao bloco de status e carrega a seta de alternância.
  // Sem o título a linha carrega só o botão, então ele vai para a direita —
  // mesma borda do "Organizar", que fica logo acima.
  // ⚠️ Borda e fundo para o botão PARECER botão. Sem eles era texto cinza
  // solto ao lado do título, indistinguível de rótulo. O hitSlop de 10 por
  // volta leva a área de toque acima dos 44pt mesmo com o chip sendo baixo.
  statusSeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2C3651',
    backgroundColor: 'rgba(18,22,44,0.72)',
  },
  // 14 e não 12: o piso de legibilidade do projeto (theme/tipografia) trata
  // 12px como texto miúdo, e o rótulo de um botão é para ser lido.
  statusSetaTexto: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C7D2E8',
  },
  // Alinhado à direita: é um controle discreto, não um título. À esquerda
  // competiria com o começo de cada bloco pela atenção.
  // ⚠️ `flex-end` com `gap`: os dois controles ficam à direita, juntos, e o
  // lado esquerdo vazio é o respiro que os separa do conteúdo.
  controlesLinha: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  organizarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2C3651',
    backgroundColor: 'rgba(18,22,44,0.72)',
  },
  organizarTexto: { fontSize: 14, fontWeight: '600', color: '#C7D2E8' },
  lifeAreaItem: {
    width: '50%',
  },
  warningCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#2A2A3E',
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 16,
    borderRadius: 12,
  },
  warningText: {
    color: '#FFFFFF',
    fontSize: 14,
    flex: 1,
    marginLeft: 12,
    lineHeight: 20,
  },
  // O carimbo do cálculo: metadado, e o estilo diz isso — miúdo, apagado e
  // centrado, para quem procura achar e quem não procura não tropeçar.
  /**
   * As duas colunas do painel de status.
   *
   * ⚠️ `alignItems: 'flex-start'` e NÃO `stretch`: sem isso a coluna curta
   * estica até a altura da outra e o conteúdo dela fica boiando no meio de um
   * vão — exatamente o defeito que a grade já teve neste app.
   */
  painelDuplo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
  },
  // 1,5 contra 1: é a largura que a roda precisa para caber com os nomes.
  colunaAreas: {
    flex: 1.5,
    minWidth: 0,
  },
  colunaEmocoes: {
    flex: 1,
    minWidth: 0,
  },
  carimbo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
  },
  // ⚠️ 14px, o PISO do projeto — e não os 11 que eu tinha posto. A trava de
  // legibilidade pegou: "metadado" não é licença para texto que não se lê.
  // Quem precisa desta linha costuma ser justamente quem está com dúvida, e
  // mandá-la apertar os olhos para tirar a dúvida é o pior momento possível.
  carimboTexto: {
    ...TIPOGRAFIA_HOME.corpoMenor,
    color: '#6b7694',
  },
  bottomSpacing: {
    height: 32,
  },
  chartLoadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 12,
  },
  chartLoadingText: {
    color: '#FFD700',
    fontSize: 14,
    opacity: 0.8,
  },
  statusToast: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    backgroundColor: 'rgba(15, 15, 35, 0.9)',
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    zIndex: 10,
  },
  statusToastText: {
    color: '#FFFFFF',
    fontSize: 14, lineHeight: 20,
    fontWeight: '600',
  },
  cardText: {
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 8,
  },
  errorTextContainer: {
    color: '#A0A0A0',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#1E1E2E',
    borderRadius: 12,
    padding: 16,
    width: '100%',
  },
  modalTitle: {
    color: '#FFD700',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  modalText: {
    color: '#FFFFFF',
    fontSize: 14,
    marginBottom: 16,
  },
  modalButton: {
    alignSelf: 'flex-end',
    backgroundColor: '#FFD700',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  modalButtonText: {
    color: '#000',
    fontWeight: '600',
  },
  buildTagWrap: {
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    marginBottom: 2,
  },
  buildTagText: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 0.2,
  },
})
































