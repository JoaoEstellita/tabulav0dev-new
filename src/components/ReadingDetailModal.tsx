import React from 'react'
import { Image, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { getPlanetImageUri, type PlanetKey } from '../config/planetImageSource'
import { progressoDaJanela } from '../utils/progressoDaJanela'
import { escurecerParaFundoClaro } from '../utils/corParaFundoClaro'
import { useAppLanguage } from '../hooks/useAppLanguage'
import { translatePlanet } from '../utils/astro/pt'
type ReadingDetailModalProps = {
  visible: boolean
  onClose: () => void
  statusLabel?: string
  statusColor?: string
  title: string
  timingLabel?: string | null
  /**
   * A janela do trânsito, para a régua de progresso.
   *
   * ⚠️ Opcional de propósito: nem todo call site tem as datas — o modal serve
   * leitura natal e de sinastria, que não têm janela nenhuma. Sem isto a régua
   * simplesmente não aparece.
   */
  janela?: { inicio?: string | number | Date | null; fim?: string | number | Date | null } | null
  subtitle?: string | null
  directText: string
  fullText: string
  actionText?: string | null
  metaText?: string | null
  keywords?: string[]
  /**
   * Frase de efeito exibida como epígrafe acima da leitura. Cobertura parcial
   * (87 de 724 trânsitos): sem frase, nada é renderizado — nunca espaço vazio.
   */
  epigraph?: string | null
  closeLabel?: string
  secondaryActionLabel?: string | null
  onSecondaryAction?: (() => void) | null
}

const PLANET_KEYS: PlanetKey[] = [
  'Sun',
  'Moon',
  'Mercury',
  'Venus',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
  'Pluto',
]

const PLANET_LABELS_PT: Record<PlanetKey, string> = {
  Sun: 'Sol',
  Moon: 'Lua',
  Mercury: 'Mercúrio',
  Venus: 'Vênus',
  Mars: 'Marte',
  Jupiter: 'Júpiter',
  Saturn: 'Saturno',
  Uranus: 'Urano',
  Neptune: 'Netuno',
  Pluto: 'Plutão',
}

const PLANET_FALLBACK_ICON: Record<PlanetKey, string> = {
  Sun: 'sunny',
  Moon: 'moon',
  Mercury: 'swap-horizontal',
  Venus: 'heart',
  Mars: 'flame',
  Jupiter: 'planet',
  Saturn: 'timer',
  Uranus: 'flash',
  Neptune: 'water',
  Pluto: 'radio-button-on',
}

const normalizeToken = (value: unknown): string =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

const resolvePlanetFromText = (value: string): PlanetKey | null => {
  const normalized = normalizeToken(value)
  for (const key of PLANET_KEYS) {
    const label = normalizeToken(PLANET_LABELS_PT[key])
    if (normalized.includes(label) || normalized.includes(normalizeToken(key))) {
      return key
    }
  }
  return null
}

const extractPlanetsFromText = (value: string): PlanetKey[] => {
  const normalized = normalizeToken(value)
  const hits: Array<{ key: PlanetKey; index: number }> = []
  for (const key of PLANET_KEYS) {
    const labels = [normalizeToken(PLANET_LABELS_PT[key]), normalizeToken(key)]
    let best = -1
    for (const label of labels) {
      const idx = normalized.indexOf(label)
      if (idx >= 0 && (best < 0 || idx < best)) best = idx
    }
    if (best >= 0) hits.push({ key, index: best })
  }
  return hits.sort((a, b) => a.index - b.index).map((item) => item.key)
}

const extractAspectSymbol = (value: string): string | null => {
  const symbols = ['△', '□', '☍', '✶', '☌', '⚻', '⚺', '⚼', '∠']
  for (const symbol of symbols) {
    if (String(value || '').includes(symbol)) return symbol
  }
  return null
}

const buildDefaultKeywords = (
  title: string,
  subtitle: string | null | undefined,
  statusLabel: string,
  timingLabel: string | null | undefined
): string[] => {
  const out: string[] = []
  const normalizedTitle = normalizeToken(title)
  const add = (token?: string | null) => {
    const value = String(token || '').trim()
    if (!value) return
    if (!out.some((item) => normalizeToken(item) === normalizeToken(value))) out.push(value)
  }

  if (normalizedTitle.includes('quadratura') || normalizedTitle.includes('oposicao') || normalizedTitle.includes('quincuncio')) {
    add('ajuste')
    add('tensão')
  }
  if (normalizedTitle.includes('trigono') || normalizedTitle.includes('sextil')) {
    add('fluidez')
    add('integração')
  }
  if (normalizedTitle.includes('casa')) add('casa ativada')
  if (normalizedTitle.includes('transito')) add('trânsito')
  if (subtitle) add(subtitle)
  if (timingLabel) add(timingLabel.split('•')[0])
  if (statusLabel) add(statusLabel)

  return out.slice(0, 4)
}

export default function ReadingDetailModal({
  visible,
  onClose,
  statusLabel,
  statusColor = '#64748B',
  title,
  timingLabel,
  janela,
  subtitle,
  directText,
  fullText,
  actionText,
  metaText,
  keywords,
  closeLabel,
  secondaryActionLabel,
  onSecondaryAction,
  epigraph,
}: ReadingDetailModalProps) {
  const { t, language } = useAppLanguage()
  const tr = (key: string, fallback: string) => {
    const value = t(key)
    return value === key ? fallback : value
  }
  const resolvedStatusLabel = statusLabel || tr('common.neutral', 'Neutral')
  const resolvedCloseLabel = closeLabel || tr('common.close', 'Close')
  const localizeAstroText = React.useCallback((input: string): string => {
    let text = String(input || '')
    if (!text) return text

    const aspectMap: Record<string, Record<string, string>> = {
      'en-US': {
        conjuncao: 'conjunction',
        trigono: 'trine',
        sextil: 'sextile',
        quadratura: 'square',
        oposicao: 'opposition',
        quincuncio: 'quincunx',
        semissextil: 'semisextile',
        semiquadratura: 'semisquare',
        sesquiquadratura: 'sesquiquadrate',
        harmonico: 'harmonic',
        desafiador: 'challenging',
        neutro: 'neutral',
      },
      'es-ES': {
        conjuncao: 'conjuncion',
        trigono: 'trigono',
        sextil: 'sextil',
        quadratura: 'cuadratura',
        oposicao: 'oposicion',
        quincuncio: 'quincuncio',
        semissextil: 'semisextil',
        semiquadratura: 'semicuadratura',
        sesquiquadratura: 'sesquicuadratura',
        harmonico: 'armonico',
        desafiador: 'desafiante',
        neutro: 'neutro',
      },
      'it-IT': {
        conjuncao: 'congiunzione',
        trigono: 'trigono',
        sextil: 'sestile',
        quadratura: 'quadratura',
        oposicao: 'opposizione',
        quincuncio: 'quinconce',
        semissextil: 'semisestile',
        semiquadratura: 'semiquadratura',
        sesquiquadratura: 'sesquiquadratura',
        harmonico: 'armonico',
        desafiador: 'impegnativo',
        neutro: 'neutro',
      },
      'pt-BR': {},
    }

    const map = aspectMap[language] || {}
    Object.entries(map).forEach(([from, to]) => {
      const re = new RegExp(`\\b${from}\\b`, 'gi')
      text = text.replace(re, to)
    })

    text = text.replace(/\bCasa\s+(\d{1,2})\b/gi, (_m, n) => {
      if (language === 'en-US') return `House ${n}`
      if (language === 'es-ES') return `Casa ${n}`
      if (language === 'it-IT') return `Casa ${n}`
      return `Casa ${n}`
    })

    text = text.replace(/\bPico\b/gi, language === 'en-US' ? 'Peak' : language === 'es-ES' ? 'Pico' : language === 'it-IT' ? 'Picco' : 'Pico')
    text = text.replace(/\bAfastando\b/gi, language === 'en-US' ? 'Moving away' : language === 'es-ES' ? 'Alejandose' : language === 'it-IT' ? 'In allontanamento' : 'Afastando')
    text = text.replace(/\bEm aprox\b/gi, language === 'en-US' ? 'Approaching' : language === 'es-ES' ? 'En aproximacion' : language === 'it-IT' ? 'In avvicinamento' : 'Em aprox')

    text = text.replace(/\bate\b/gi, language === 'en-US' ? 'until' : language === 'es-ES' ? 'hasta' : language === 'it-IT' ? 'fino al' : 'ate')
    text = text.replace(/\btermina hoje\b/gi, language === 'en-US' ? 'ends today' : language === 'es-ES' ? 'termina hoy' : language === 'it-IT' ? 'termina oggi' : 'termina hoje')

    PLANET_KEYS.forEach((planet) => {
      const pt = PLANET_LABELS_PT[planet]
      const translated = translatePlanet(pt, language)
      const rePt = new RegExp(`\\b${pt}\\b`, 'gi')
      const reEn = new RegExp(`\\b${planet}\\b`, 'gi')
      text = text.replace(rePt, translated).replace(reEn, translatePlanet(planet, language))
    })

    return text
  }, [language])

  const localizedTitle = React.useMemo(() => localizeAstroText(title), [title, localizeAstroText])
  const localizedSubtitle = React.useMemo(() => (subtitle ? localizeAstroText(subtitle) : subtitle), [subtitle, localizeAstroText])
  const localizedTimingLabel = React.useMemo(() => (timingLabel ? localizeAstroText(timingLabel) : timingLabel), [timingLabel, localizeAstroText])
  const localizedDirectText = React.useMemo(() => localizeAstroText(directText), [directText, localizeAstroText])
  const localizedFullText = React.useMemo(() => localizeAstroText(fullText), [fullText, localizeAstroText])
  const localizedActionText = React.useMemo(() => (actionText ? localizeAstroText(actionText) : actionText), [actionText, localizeAstroText])
  const localizedMetaText = React.useMemo(() => (metaText ? localizeAstroText(metaText) : metaText), [metaText, localizeAstroText])
  // ⚠️ `null` quando não dá para situar a pessoa: sem início ou sem fim, uma
  // barra desenhada seria palpite com cara de medida. Ver `progressoDaJanela`.
  const progresso = React.useMemo(() => progressoDaJanela(janela), [janela])
  const { width } = useWindowDimensions()
  const isNarrow = width <= 430
  const planetKeys = React.useMemo(() => extractPlanetsFromText(`${localizedTitle} ${localizedDirectText}`), [localizedTitle, localizedDirectText])
  const planetKey = planetKeys[0] || resolvePlanetFromText(`${localizedTitle} ${localizedDirectText}`)
  const secondaryPlanetKey = planetKeys.length > 1 ? planetKeys[1] : null
  const imageUri = planetKey ? getPlanetImageUri(planetKey) : null
  const secondaryImageUri = secondaryPlanetKey ? getPlanetImageUri(secondaryPlanetKey) : null
  const aspectSymbol = React.useMemo(() => extractAspectSymbol(localizedTitle), [localizedTitle])
  // DORMENTE: os chips de palavra-chave e o bloco "Contexto técnico" saíram do
  // render — os chips repetiam o que o título já diz e o técnico mostrava orbe e
  // impacto, que é dado de motor, não leitura. As props `keywords`/`metaText`
  // seguem aceitas para nenhum dos 5 call sites precisar mudar.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const keywordChips = React.useMemo(
    () => (Array.isArray(keywords) && keywords.length ? keywords.map((k) => localizeAstroText(k)) : buildDefaultKeywords(localizedTitle, localizedSubtitle, resolvedStatusLabel, localizedTimingLabel)),
    [keywords, localizedTitle, localizedSubtitle, resolvedStatusLabel, localizedTimingLabel, localizeAstroText]
  )
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <LinearGradient colors={['#FFFFFF', '#F4F2FC']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
            <View style={styles.heroLeft}>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.heroImage} resizeMode="cover" />
              ) : planetKey ? (
                <View style={styles.heroFallback}>
                  <Ionicons name={PLANET_FALLBACK_ICON[planetKey] as any} size={18} color="#4A3FA8" />
                </View>
              ) : (
                <View style={styles.heroFallback}>
                  <Ionicons name="sparkles" size={18} color="#4A3FA8" />
                </View>
              )}
            </View>
            {secondaryPlanetKey ? (
              <View style={styles.secondaryPlanetWrap}>
                {aspectSymbol ? <Text style={styles.aspectSymbol}>{aspectSymbol}</Text> : null}
                {secondaryImageUri ? (
                  <Image source={{ uri: secondaryImageUri }} style={styles.secondaryPlanetImage} resizeMode="cover" />
                ) : (
                  <View style={styles.secondaryPlanetFallback}>
                    <Ionicons name={PLANET_FALLBACK_ICON[secondaryPlanetKey] as any} size={13} color="#F8FAFC" />
                  </View>
                )}
              </View>
            ) : null}
            <View style={styles.heroBody}>
              <Text style={[styles.title, isNarrow ? styles.titleNarrow : null]}>{localizedTitle}</Text>
              {localizedSubtitle ? (
                <Text style={[styles.subtitle, isNarrow ? styles.subtitleNarrow : null]}>{localizedSubtitle}</Text>
              ) : (
                <Text style={[styles.subtitle, isNarrow ? styles.subtitleNarrow : null]}>{tr('reading.modal.subtitle', 'Applied reading for the current context')}</Text>
              )}
              <View style={styles.heroMetaRow}>
                {/* ⚠️ CHIP CLARO, não pastilha sólida. `statusColor` vem de
                    fora e foi escolhida para fundo ESCURO — o vermelho de
                    "desafiador" com texto branco por cima dá ~3,3:1 em fundo
                    claro, abaixo do mínimo legível. Aqui a cor vira o TEXTO,
                    sobre um véu dela mesma: o mesmo significado, com contraste
                    que sobrevive à troca de tema. */}
                <View style={[styles.statusBadge, { backgroundColor: `${statusColor}1F` }]}>
                  <Text style={[styles.statusText, { color: escurecerParaFundoClaro(statusColor) }]}>{resolvedStatusLabel}</Text>
                </View>
                {localizedTimingLabel ? <Text style={[styles.timing, isNarrow ? styles.timingNarrow : null]}>{localizedTimingLabel}</Text> : null}
                {/* ⚠️ A RÉGUA RESPONDE "E EU ESTOU ONDE NISSO?". As datas sozinhas
                    descrevem igual quem está no segundo mês e quem está no
                    décimo terceiro de um trânsito de catorze meses — e os dois
                    pedem coisas opostas.

                    ⚠️ SEM MARCA DE PICO, e isso foi medido: em 2.722 janelas
                    reais o pico está a ±2% do centro em 100% delas, porque o
                    motor monta a janela como pico ± X. Um marcador sempre no
                    meio não informa nada que a barra já não diga. */}
                {progresso ? (
                  <View style={styles.reguaCaixa}>
                    <View style={styles.reguaTrilho}>
                      <View style={[styles.reguaFeito, { width: `${Math.round(progresso.percorrido * 100)}%` }]} />
                    </View>
                    <Text style={styles.reguaTexto}>
                      {progresso.diasRestantes > 0
                        ? `${progresso.diasRestantes} ${progresso.diasRestantes === 1 ? 'dia' : 'dias'}`
                        : 'no fim'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
            <TouchableOpacity style={styles.closeIcon} onPress={onClose}>
              <Ionicons name="close" size={18} color="#4A4668" />
            </TouchableOpacity>
          </LinearGradient>

          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
            {epigraph ? (
              <View style={styles.epigraphWrap}>
                <Text style={styles.epigraph}>{epigraph}</Text>
              </View>
            ) : null}

            {(localizedFullText || localizedDirectText) ? (
              <View style={styles.sectionCard}>
                <Text style={[styles.body, isNarrow ? styles.bodyNarrow : null]}>{localizedFullText || localizedDirectText}</Text>
              </View>
            ) : null}

          </ScrollView>

          {secondaryActionLabel && onSecondaryAction ? (
            <TouchableOpacity style={styles.secondaryButton} onPress={onSecondaryAction}>
              <Text style={[styles.secondaryButtonText, isNarrow ? styles.secondaryButtonTextNarrow : null]}>
                {secondaryActionLabel}
              </Text>
              <Ionicons name="arrow-down" size={16} color="#4A3FA8" />
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity style={styles.doneButtonOuter} onPress={onClose} activeOpacity={0.85}>
            <LinearGradient
              colors={['#5B4BC4', '#4A3FA8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.doneButton}
            >
              <Text style={[styles.doneButtonText, isNarrow ? styles.doneButtonTextNarrow : null]}>{resolvedCloseLabel}</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 20, 48, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
    ...Platform.select({ web: { backdropFilter: 'blur(8px)' } as any }),
  },
  card: {
    width: '100%',
    maxWidth: 920,
    maxHeight: '90%',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E4E0F2',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  hero: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroLeft: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 1,
    borderColor: '#E4E0F2',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F2FC',
  },
  heroImage: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  heroFallback: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F2FC',
  },
  heroBody: {
    flex: 1,
    minWidth: 0,
  },
  secondaryPlanetWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aspectSymbol: {
    color: '#4A3FA8',
    fontSize: 17,
    fontWeight: '800',
  },
  secondaryPlanetImage: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#E4E0F2',
  },
  secondaryPlanetFallback: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F2FC',
    borderWidth: 1,
    borderColor: '#E4E0F2',
  },
  title: {
    color: '#221C4A',
    fontSize: 30,
    fontWeight: '800',
  },
  titleNarrow: {
    fontSize: 24,
  },
  subtitle: {
    color: '#6E6A86',
    fontSize: 13,
    fontWeight: '400',
    marginTop: 2,
  },
  subtitleNarrow: {
    fontSize: 12,
  },
  heroMetaRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    // A cor vem do call site, escurecida — ver `escurecer`.
    color: '#4A3FA8',
    fontSize: 12,
    fontWeight: '800',
  },
  // A régua: fina e logo abaixo das datas, porque é a mesma informação vista
  // de outro jeito — não um bloco novo.
  reguaCaixa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  reguaTrilho: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#E4E0F2',
    overflow: 'hidden',
  },
  reguaFeito: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#5B4BC4',
  },
  reguaTexto: {
    fontSize: 11,
    color: '#6E6A86',
  },
  timing: {
    color: '#5B4BC4',
    fontSize: 12,
    fontWeight: '700',
  },
  timingNarrow: {
    fontSize: 11,
  },
  closeIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0EDF9',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  scroll: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.25)',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  // Epígrafe: entrou no lugar dos chips e do bloco técnico, que só repetiam o
  // título e mostravam orbe/impacto — dado de motor, não leitura.
  epigraphWrap: {
    borderLeftWidth: 3,
    borderLeftColor: '#FBBF24',
    paddingLeft: 12,
    paddingVertical: 2,
    marginBottom: 14,
  },
  epigraph: {
    color: '#4A3FA8',
    fontSize: 17,
    lineHeight: 22,
    fontStyle: 'italic',
    fontWeight: '600',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  tag: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#EAB308',
    backgroundColor: '#F3F0FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagHouse: {
    borderColor: '#6366F1',
    backgroundColor: '#EEF2FF',
  },
  tagText: {
    color: '#4A3FA8',
    fontSize: 12,
    fontWeight: '700',
  },
  tagTextHouse: {
    color: '#4F56C4',
  },
  sectionCard: {
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  tldrHeading: {
    color: '#221C4A',
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 26,
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  tldrHeadingNarrow: {
    fontSize: 15,
    lineHeight: 23,
  },
  contentDivider: {
    height: 1,
    backgroundColor: 'rgba(148,163,184,0.18)',
    marginBottom: 16,
  },
  sectionLabel: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionLabelGreen: {
    color: '#4ADE80',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionLabelAmber: {
    color: '#F97316',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionLabelBlue: {
    color: '#60A5FA',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionLabelMuted: {
    color: '#6E6A86',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionLabelNarrow: {
    fontSize: 11,
  },
  confidenceToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 2,
    marginBottom: 4,
  },
  body: {
    // ⚠️ TEXTO DE LEITURA LONGA, e os números dizem isso: 17px com entrelinha
    // de 27 (1,6) é o que separa "parágrafo que se lê" de "parágrafo que se
    // olha". O piso do projeto é 14, mas piso é mínimo — aqui a tela existe
    // para ler, e o aperto só economizaria rolagem num modal que já rola.
    color: '#3D3A52',
    fontSize: 17,
    lineHeight: 27,
  },
  bodyNarrow: {
    fontSize: 14,
    lineHeight: 21,
  },
  meta: {
    color: '#6E6A86',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 3,
  },
  metaNarrow: {
    fontSize: 12,
    lineHeight: 18,
  },
  doneButtonOuter: {
    marginHorizontal: 12,
    marginTop: 2,
    marginBottom: 12,
    borderRadius: 10,
    overflow: 'hidden',
  },
  doneButton: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  doneButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  doneButtonTextNarrow: {
    fontSize: 15,
  },
  secondaryButton: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 8,
    height: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(148,163,184,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(148,163,184,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButtonText: {
    color: '#4A3FA8',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryButtonTextNarrow: {
    fontSize: 13,
  },
})
