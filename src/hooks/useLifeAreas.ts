import { useState, useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import * as Sentry from '@sentry/react-native'
import { STATUS_THRESHOLDS } from '../constants/statusThresholds'
import { useAuth } from './useAuth'
import TransitService from '../services/prokerala/TransitService'
import LocalAstrologyService, { type LocalTransitData, type CacheStatus } from '../services/astrology/LocalAstrologyService'
import UserService from '../services/firebase/UserService'
import GroupNotificationService from '../services/notifications/GroupNotificationService'
import GroupService from '../services/firebase/GroupService'
import { backendFetch } from '../services/backend/client'
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore'
import { db } from '../config/firebase'
import { publishAstrologyData } from '../context/AstrologyDataProvider'
import {
  lerComCache,
  guardarNoCache,
  invalidarCache,
  chaveStatusUsuario,
  TTL_STATUS_MS,
} from '../services/firebase/docCache'
import { escalaDaArea } from '../constants/escalaExibida'

const BACKEND_URL = (process.env.EXPO_PUBLIC_BACKEND_URL || 'https://tabulav0dev-backend.vercel.app').replace(/\/$/, '')
const ENABLE_LOCAL_ENGINE_FALLBACK = process.env.EXPO_PUBLIC_ENABLE_LOCAL_ENGINE_FALLBACK === '1'
const BACKEND_ONLY_STATUS = process.env.EXPO_PUBLIC_BACKEND_ONLY_STATUS !== '0'
const IS_PRODUCTION_BUILD = process.env.NODE_ENV === 'production'

export interface UseLifeAreasReturn {
  transitData: LocalTransitData | null
  cacheStatus: CacheStatus | null
  backendLifeAreas: Record<string, any> | null
  backendCurrentTransits: any | null
  backendStatusPersonal: { score?: number; level?: string } | null
  backendFresh: boolean
  /** Quando o backend calculou o status, em ms. `null` = veio só do motor local. */
  statusCalculadoEm: number | null
  loading: boolean
  error: string | null
  refreshData: (forceRefresh?: boolean) => Promise<void>
  sendCriticalAlerts: () => Promise<void>
  isUsingLocalEngine: boolean
  localOverrideActive: boolean
  loadStage: string
  /** Motor local falhou com o backend ok: a tela fica incompleta, não quebrada. */
  engineFailed: boolean
  /** Etapa e nome do erro da última falha. Diagnóstico, nunca dado sensível. */
  falhaDetalhe: string | null
}

export function useLifeAreas(): UseLifeAreasReturn {
  const { user } = useAuth()
  const [transitData, setTransitData] = useState<LocalTransitData | null>(null)
  const [cacheStatus, setCacheStatus] = useState<CacheStatus | null>(null)
  const [backendLifeAreas, setBackendLifeAreas] = useState<Record<string, any> | null>(null)
  const [backendCurrentTransits, setBackendCurrentTransits] = useState<any | null>(null)
  const [backendStatusPersonal, setBackendStatusPersonal] = useState<{ score?: number; level?: string } | null>(null)
  const [backendFreshState, setBackendFreshState] = useState(false)
  /**
   * QUANDO O STATUS FOI CALCULADO, em ms — ou null se veio só do motor local.
   *
   * ⚠️ O hook já lia `computedAt` para decidir frescor e não o devolvia a
   * ninguém. Sem essa hora na tela, quem reabre o app e vê o mesmo número não
   * tem como saber se o dado está velho ou se o dia é que não mudou — e a
   * diferença entre as duas coisas é a confiança no app inteiro.
   */
  const [statusCalculadoEm, setStatusCalculadoEm] = useState<number | null>(null)
  // Falha do motor LOCAL com backend respondendo bem. Não é erro fatal (o
  // snapshot do backend cobre parte da tela), mas também não pode sumir: era
  // justamente o que deixava a grade e as interpretações vazias SEM nada no
  // Sentry nem na tela, e o que fez a caça ao bug do Mapa durar quatro rodadas.
  const [engineFailed, setEngineFailed] = useState(false)
  // ⚠️ ONDE falhou, não só QUE falhou. `loadStage` sempre soube a etapa e
  // ia só para o Sentry; sem ela na tela, diagnosticar a falha de um
  // aparelho que não está aqui vira adivinhação.
  const [falhaDetalhe, setFalhaDetalhe] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isUsingLocalEngine, setIsUsingLocalEngine] = useState(true)
  const [loadStage, setLoadStage] = useState<string>('init') // DEBUG: onde o load trava no APK
  const [localOverrideActive, setLocalOverrideActive] = useState(false)
  const localOverrideActiveRef = useRef(false)
  const lastStatusKeyRef = useRef<string | null>(null)
  const statusUpdateTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const STATUS_UPDATE_DEBOUNCE_MS = 1200
  const lastHouseSystemRef = useRef<string | null>(null)
  const lastBackendComputedAtRef = useRef<number | null>(null)
  const localOverrideStartedAtRef = useRef<number | null>(null)
  const statusRefreshInFlightRef = useRef(false)

  useEffect(() => {
    if (!user) {
      setTransitData(null)
      setCacheStatus(null)
      setBackendLifeAreas(null)
      setBackendCurrentTransits(null)
      setBackendStatusPersonal(null)
      setLoading(false)
      setError(null)
      setIsUsingLocalEngine(false)
      setLocalOverrideActive(false)
      localOverrideActiveRef.current = false
      lastStatusKeyRef.current = null
      lastHouseSystemRef.current = null
      lastBackendComputedAtRef.current = null
      localOverrideStartedAtRef.current = null
      // Sem usuario, nada do que esta guardado vale — e o proximo login pode ser
      // de outra conta.
      invalidarCache()
      return
    }

    loadTransitData()
    return () => {
      if (statusUpdateTimeoutRef.current) {
        clearTimeout(statusUpdateTimeoutRef.current)
        statusUpdateTimeoutRef.current = null
      }
    }
  }, [user])

  const loadTransitData = async (forceRefresh: boolean = false) => {
    if (!user) return
    let backendLifeAreasValue: Record<string, any> | null = null
    let backendCurrentTransitsValue: any | null = null
    let backendStatusPersonalValue: { score?: number; level?: string } | null = null
    let statusRefreshStaleSession = false

    try {
      setLoading(true)
      setError(null)
      setLoadStage('profile')

      // Buscar dados de nascimento do usuario
      const userProfile = await UserService.getUserProfile(user.uid, { forcar: forceRefresh })
      setLoadStage('profileOK')

      if (!userProfile?.birthDate || !userProfile?.birthTime || !userProfile?.birthLocation) {
        setError('Dados de nascimento incompletos')
        return
      }

      // Criar objeto BirthData
      const birthData = {
        birthDate: userProfile.birthDate,
        birthTime: userProfile.birthTime,
        birthLocation: userProfile.birthLocation,
      }

      const activeHouseSystem =
        (globalThis as any).__userHouseSystem || userProfile?.preferences?.houseSystem || userProfile?.houseSystem
      const normalizedHouseSystem = String(activeHouseSystem || 'placidus')
      const houseSystemChanged =
        lastHouseSystemRef.current && lastHouseSystemRef.current !== normalizedHouseSystem
      lastHouseSystemRef.current = normalizedHouseSystem

      setEngineFailed(false)
      setFalhaDetalhe(null)
      let backendComputedAtMs: number | null = null
      let backendValidUntilMs: number | null = null
      let backendCalcVersion: string | null = null
      try {
        // Cache compartilhado entre as telas: sem ele, cada montagem deste hook
        // relia o mesmo snapshot — e ele e chamado em oito telas.
        const statusData = await lerComCache<Record<string, any> | null>(
          chaveStatusUsuario(user.uid),
          TTL_STATUS_MS,
          async () => {
            const statusSnap = await getDoc(doc(db, 'userStatus', user.uid))
            return statusSnap.exists() ? statusSnap.data() : null
          },
          { forcar: forceRefresh }
        )
        setLoadStage('statusRead')
        if (statusData) {
          backendLifeAreasValue = statusData?.lifeAreas || null
          backendCurrentTransitsValue = statusData?.currentTransits || null
          backendStatusPersonalValue = statusData?.statusPersonal || null
          backendCalcVersion = typeof statusData?.calcVersion === 'string' ? statusData.calcVersion : null
          backendComputedAtMs = statusData?.computedAt?.toDate
            ? statusData.computedAt.toDate().getTime()
            : (statusData?.computedAt instanceof Date ? statusData.computedAt.getTime() : null)
          backendValidUntilMs = statusData?.validUntil?.toDate
            ? statusData.validUntil.toDate().getTime()
            : (statusData?.validUntil instanceof Date ? statusData.validUntil.getTime() : null)
          setBackendLifeAreas(backendLifeAreasValue)
          setBackendCurrentTransits(backendCurrentTransitsValue)
          setBackendStatusPersonal(backendStatusPersonalValue)
        } else {
          setBackendLifeAreas(null)
          setBackendCurrentTransits(null)
          setBackendStatusPersonal(null)
        }
      } catch (statusError) {
        console.error('Erro ao carregar userStatus:', statusError)
      }

      let backendFresh =
        !!backendLifeAreasValue &&
        !!backendValidUntilMs &&
        backendValidUntilMs > Date.now() &&
        !!backendCalcVersion &&
        backendCalcVersion.startsWith('status-backend-')

      if (!backendFresh && BACKEND_URL && !statusRefreshInFlightRef.current) {
        statusRefreshInFlightRef.current = true
        setLoadStage('refresh')
        try {
          const refreshResponse = await backendFetch(`/api/status-refresh?userId=${encodeURIComponent(user.uid)}`, {
            method: 'POST',
            auth: true,
            // Timeout de 15s: se o backend pendurar (504/quota), aborta e cai no
            // fallback (snapshot stale já lido acima ou motor local) — nunca trava
            // a tela em "Mapa em processamento".
            timeoutMs: 15000,
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ userId: user.uid }),
          })
          if (!refreshResponse.ok) {
            if (refreshResponse.status === 401) {
              statusRefreshStaleSession = true
              throw new Error('stale_session')
            }
            let errorPayload: any = null
            try {
              errorPayload = await refreshResponse.clone().json()
            } catch {
              try {
                errorPayload = await refreshResponse.text()
              } catch {
                errorPayload = null
              }
            }
            const payloadObj =
              errorPayload && typeof errorPayload === 'object'
                ? errorPayload
                : {}
            const payloadText =
              typeof errorPayload === 'string'
                ? errorPayload.toLowerCase()
                : ''
            const reason = String(payloadObj?.reason || '').toLowerCase()
            const errorCode = String(payloadObj?.error || '').toLowerCase()
            if (
              refreshResponse.status === 401 &&
              (
                reason === 'stale_auth_time' ||
                errorCode === 'stale_session' ||
                payloadText.includes('stale_auth_time') ||
                payloadText.includes('stale_session')
              )
            ) {
              statusRefreshStaleSession = true
              throw new Error('stale_session')
            }
            throw new Error(`status_refresh_${refreshResponse.status}`)
          }
          // O backend devolve o snapshot na resposta — usa direto e evita reler
          // o doc userStatus (economiza 1 leitura Firestore por carga stale).
          const refreshPayload = await refreshResponse.json().catch(() => null)
          const refreshed = refreshPayload?.snapshot
          if (refreshed?.lifeAreas) {
            backendLifeAreasValue = refreshed.lifeAreas || null
            backendCurrentTransitsValue = refreshed.currentTransits || null
            backendStatusPersonalValue = refreshed.statusPersonal || null
            backendCalcVersion = typeof refreshed.calcVersion === 'string' ? refreshed.calcVersion : null
            backendComputedAtMs = refreshed.computedAt ? new Date(refreshed.computedAt).getTime() : null
            backendValidUntilMs = refreshPayload?.validUntil ? new Date(refreshPayload.validUntil).getTime() : null
            setBackendLifeAreas(backendLifeAreasValue)
            setBackendCurrentTransits(backendCurrentTransitsValue)
            setBackendStatusPersonal(backendStatusPersonalValue)
            // Guarda o snapshot recem-chegado para que a proxima tela nao releia
            // o doc. As datas entram como Date porque o backend manda string e o
            // leitor acima so entende Timestamp ou Date.
            guardarNoCache(
              chaveStatusUsuario(user.uid),
              {
                ...refreshed,
                computedAt: backendComputedAtMs ? new Date(backendComputedAtMs) : null,
                validUntil: backendValidUntilMs ? new Date(backendValidUntilMs) : null,
              },
              TTL_STATUS_MS
            )
          } else {
            // Fallback (backend antigo sem snapshot na resposta): relê o doc.
            const statusSnap = await getDoc(doc(db, 'userStatus', user.uid))
            if (statusSnap.exists()) {
              const statusData = statusSnap.data()
              guardarNoCache(chaveStatusUsuario(user.uid), statusData, TTL_STATUS_MS)
              backendLifeAreasValue = statusData?.lifeAreas || null
              backendCurrentTransitsValue = statusData?.currentTransits || null
              backendStatusPersonalValue = statusData?.statusPersonal || null
              backendCalcVersion = typeof statusData?.calcVersion === 'string' ? statusData.calcVersion : null
              backendComputedAtMs = statusData?.computedAt?.toDate
                ? statusData.computedAt.toDate().getTime()
                : (statusData?.computedAt instanceof Date ? statusData.computedAt.getTime() : null)
              backendValidUntilMs = statusData?.validUntil?.toDate
                ? statusData.validUntil.toDate().getTime()
                : (statusData?.validUntil instanceof Date ? statusData.validUntil.getTime() : null)
              setBackendLifeAreas(backendLifeAreasValue)
              setBackendCurrentTransits(backendCurrentTransitsValue)
              setBackendStatusPersonal(backendStatusPersonalValue)
            }
          }
        } catch (refreshError) {
          const refreshMessage =
            refreshError instanceof Error ? refreshError.message.toLowerCase() : String(refreshError || '').toLowerCase()
          if (
            refreshMessage.includes('stale_session') ||
            refreshMessage.includes('stale_auth_time') ||
            refreshMessage.includes('auth_required_missing_token')
          ) {
            statusRefreshStaleSession = true
          }
          console.warn('Falha ao atualizar status via backend:', refreshError)
        } finally {
          statusRefreshInFlightRef.current = false
        }
      }

      backendFresh =
        !!backendLifeAreasValue &&
        !!backendValidUntilMs &&
        backendValidUntilMs > Date.now() &&
        !!backendCalcVersion &&
        backendCalcVersion.startsWith('status-backend-')
      setBackendFreshState(backendFresh)
      setStatusCalculadoEm(backendComputedAtMs ?? null)

      if (houseSystemChanged) {
        localOverrideActiveRef.current = true
        setLocalOverrideActive(true)
        localOverrideStartedAtRef.current = Date.now()
      }

      if (localOverrideActiveRef.current && backendComputedAtMs && localOverrideStartedAtRef.current) {
        if (backendComputedAtMs > localOverrideStartedAtRef.current) {
          localOverrideActiveRef.current = false
          setLocalOverrideActive(false)
        }
      }

      if (backendComputedAtMs && backendComputedAtMs !== lastBackendComputedAtRef.current) {
        lastBackendComputedAtRef.current = backendComputedAtMs
      }

      const debugLocalOverride = Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.search?.includes?.('debug=1')
      const shouldRunLocal =
        forceRefresh ||
        houseSystemChanged ||
        !backendLifeAreasValue ||
        !backendFresh ||
        debugLocalOverride

      const isTransitDataComplete = (data: LocalTransitData | null) => {
        const transitsByArea = data?.currentTransits?.transits?.byArea
        const comparisons = data?.currentTransits?.planetComparisons
        const chartSummary = data?.currentTransits?.chartSummary
        const personalTransits = data?.currentTransits?.transits?.personal
        const personalWindows = data?.dailyOverview?.personalTodayRich
        return (
          !!transitsByArea &&
          typeof transitsByArea === 'object' &&
          Object.keys(transitsByArea).length > 0 &&
          Array.isArray(comparisons) &&
          comparisons.length > 0 &&
          !!chartSummary &&
          Array.isArray(personalTransits) &&
          Array.isArray(personalWindows)
        )
      }

      const canUseLocalEngineFallback =
        Platform.OS !== 'web' ||
        (!BACKEND_ONLY_STATUS && (!IS_PRODUCTION_BUILD || ENABLE_LOCAL_ENGINE_FALLBACK))
      const allowEmergencyLocalFallback = statusRefreshStaleSession

      if (shouldRunLocal && !canUseLocalEngineFallback && !allowEmergencyLocalFallback && !debugLocalOverride) {
        const hasBackendSnapshot =
          !!backendLifeAreasValue &&
          typeof backendLifeAreasValue === 'object' &&
          Object.keys(backendLifeAreasValue).length > 0
        setIsUsingLocalEngine(false)
        setLocalOverrideActive(false)
        localOverrideActiveRef.current = false
        if (!hasBackendSnapshot) {
          setError(
            statusRefreshStaleSession
              ? 'Sessao expirada por seguranca. Faca login novamente para atualizar seu status.'
              : 'Status do backend indisponivel no momento. Tente novamente em instantes.'
          )
        } else if (statusRefreshStaleSession) {
          // Mantem o snapshot ja salvo e evita tela de erro fatal.
          setError(null)
        }
        // ⚠️ Este return saia MUDO: sem `transitData`, sem `error`, e o
        // `finally` ainda punha `loading` em false. A Home caia em
        // `!loading && !transitData && !error` e mostrava "Mapa em
        // processamento" PARA SEMPRE — dizendo que estava calculando quando
        // nada mais ia acontecer.
        //
        // Acontece no NAVEGADOR: `canUseLocalEngineFallback` e sempre false na
        // web (BACKEND_ONLY_STATUS tem default true), entao basta o snapshot do
        // backend nao estar fresco para a tela travar.
        //
        // O motor nao rodou — e isso e exatamente o que `engineFailed` quer
        // dizer. Com o sinal, a tela pode falar a verdade.
        setEngineFailed(true)
        setFalhaDetalhe(`${loadStage} · sem motor local`)
        return
      }

      setLoadStage(`preEngine:${shouldRunLocal ? 'run' : 'skip'}`)
      if (shouldRunLocal && (canUseLocalEngineFallback || allowEmergencyLocalFallback || debugLocalOverride)) {
        if (__DEV__) console.log(' Usando calculos astrologicos LOCAIS (dados reais)...')
        setLoadStage('engine')
        const result = await LocalAstrologyService.getCurrentTransits(
          birthData,
          user.uid,
          forceRefresh || houseSystemChanged || debugLocalOverride
        )
        setLoadStage('engineOK')
        setTransitData(result.data)
        setCacheStatus(result.cacheStatus)
        setIsUsingLocalEngine(true)
        if (!backendFresh) {
          const lifeAreasSignature = buildLifeAreasSignature(result.data.lifeAreas)
          const statusKey = `${user.uid}:${normalizedHouseSystem}:${lifeAreasSignature}`
          if (lastStatusKeyRef.current !== statusKey) {
            lastStatusKeyRef.current = statusKey
            if (statusUpdateTimeoutRef.current) {
              clearTimeout(statusUpdateTimeoutRef.current)
            }
            // Debounce para evitar writes repetidas.
            statusUpdateTimeoutRef.current = setTimeout(() => {
              GroupService.updateUserStatusFromLifeAreas(
                user.uid,
                result.data,
                birthData,
                lifeAreasSignature
              )
            }, STATUS_UPDATE_DEBOUNCE_MS)
          }
        }

        if (__DEV__) console.log(' Dados astrologicos REAIS carregados:', {
          lifeAreas: Object.keys(result.data.lifeAreas).length,
          cacheSource: result.cacheStatus.cacheSource,
          hoursOld: result.cacheStatus.hoursOld,
          requestsToday: `${result.cacheStatus.requestsToday}/${result.cacheStatus.maxRequests}`,
          engine: 'LOCAL (dados reais)'
        })
      } else {
        // Backend fresco: usar cache local apenas se existir (sem recalcular).
        const cached = await LocalAstrologyService.getCachedTransits(user.uid)
        const cachedData = cached?.data || null
        const cachedComplete = isTransitDataComplete(cachedData)
        if (cachedData && cachedComplete) {
          setTransitData(cachedData)
          setCacheStatus(cached?.cacheStatus || null)
          if (cachedData.currentTransits) {
            publishAstrologyData(cachedData.currentTransits)
          }
        } else {
          // Sem cache local: calcular uma vez para recuperar comparativos.
          const result = await LocalAstrologyService.getCurrentTransits(
            birthData,
            user.uid,
            true
          )
          setTransitData(result.data)
          setCacheStatus(result.cacheStatus)
        }
        setIsUsingLocalEngine(false)
        if (__DEV__) console.log(' Usando status do backend (fresh).')
      }
    } catch (err) {
      console.error(' Erro ao carregar dados de transito:', err)
      const temSnapshotBackend = !!backendLifeAreasValue && Object.keys(backendLifeAreasValue).length > 0

      // O Sentry já era chamado aqui e mesmo assim não ajudou a achar o bug do
      // Mapa: o evento chegava sem contexto nenhum, indistinguível de uma queda de
      // rede qualquer. Agora vai com o estado que permite separar "o motor local
      // quebrou" de "a internet caiu" — que são investigações opostas.
      try {
        Sentry.captureException(err, {
          tags: {
            area: 'useLifeAreas.loadTransitData',
            // Este é o caso perigoso: a tela NÃO mostra erro (o backend cobre) e o
            // usuário só vê seções vazias. Permite filtrar exatamente por ele.
            silenciado: String(temSnapshotBackend),
          },
          extra: { loadStage, temSnapshotBackend },
        })
      } catch { }

      // Falhou o motor local, mas o backend respondeu: a tela não quebra, só fica
      // incompleta (sem grade, sem interpretações, sem tabela de trânsitos). Marca
      // para quem consome poder dizer isso a quem está olhando, em vez de exibir
      // uma seção muda que parece defeito aleatório.
      setEngineFailed(true)
      // ⚠️ SÓ O NOME DO ERRO. `err.message` carrega URL, parâmetro e às
      // vezes token — e isto vai para a tela, de onde sai em print.
      setFalhaDetalhe(`${loadStage} · ${(err as any)?.name || 'Erro'}`)
      if (!temSnapshotBackend) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar dados astrologicos')
      }
    } finally {
      setLoading(false)
    }
  }

  const refreshData = async (forceRefresh: boolean = false) => {
    await loadTransitData(forceRefresh)
  }

  const sendCriticalAlerts = async () => {
    if (!transitData || !user) return

    try {
      // ⚠️ REMAPEIA ANTES DE COMPARAR. `transitData.lifeAreas` traz o valor
      // CRU do motor, e os limiares vivem na escala exibida (onde 50 é o
      // típico em toda área). Comparar o cru contra eles era o que fazia
      // Carreira disparar alerta em 43,7% das leituras e Espiritualidade em
      // 14,7% — três vezes mais alerta numa área que na outra, por artefato de
      // escala. Remapeado, fica entre 7,9% e 10,0% em todas as oito.
      const naEscala = (nome: string, area: any) => {
        const bruto = typeof area?.percentage === 'number'
          ? area.percentage
          : (typeof area?.status === 'number' ? area.status : null)
        if (bruto === null) return null
        const exibido = escalaDaArea(nome, bruto)
        // Área sem âncora segue no cru: ficar de fora do alerta seria pior.
        return exibido !== null ? exibido : bruto
      }
      const criticalAreas = Object.entries(transitData.lifeAreas)
        .map(([name, area]) => ({ name, status: naEscala(name, area) }))
        .filter((a) => typeof a.status === 'number' && a.status < STATUS_THRESHOLDS.criticalBelow)

      if (criticalAreas.length === 0) {
        if (__DEV__) console.log(' Nenhuma area critica encontrada')
        return
      }

      // Buscar grupos do usuario
      const userGroups = await getUserGroups(user.uid)

      if (userGroups.length === 0) {
        if (__DEV__) console.log(' Usuario nao participa de nenhum grupo')
        return
      }

      // Buscar mensagens personalizadas do usuario
      const userProfile = await UserService.getUserProfile(user.uid)
      const alertMessages = userProfile?.alertMessages
      const userName = userProfile?.displayName || userProfile?.fullName || 'Usuario'

      // Enviar alertas para cada area critica
      for (const area of criticalAreas) {
        for (const groupId of userGroups) {
          try {
            const memberSettings = await GroupService.getMemberSettings(groupId, user.uid)
            if (memberSettings?.enabled === false) continue
            if (memberSettings?.shareStatus === false) continue
            if (memberSettings?.types?.criticalAlerts === false) continue
            if (memberSettings?.priority === 'none') continue
            if (memberSettings?.notifiedLifeAreas && !memberSettings.notifiedLifeAreas.includes(area.name)) {
              continue
            }

            const customMessage = memberSettings?.customAlertMessages?.[area.name]
            const message =
              customMessage ||
              (alertMessages as Record<string, string> | undefined)?.[area.name] ||
              getDefaultMessage(area.name)

            await GroupNotificationService.sendGroupNotification({
              groupId,
              senderId: user.uid,
              notificationType: 'critical_alert',
              customMessage: message,
              eventData: {
                area: area.name,
                percentage: area.status,
                senderName: userName,
              },
            })
          } catch (error) {
            console.error('Erro ao enviar alerta para grupo:', error)
          }
        }
      }

      if (__DEV__) console.log(` Alertas enviados para ${criticalAreas.length} areas criticas`)
    } catch (err) {
      console.error(' Erro ao enviar alertas crticos:', err)
    }
  }



  return {
    transitData,
    cacheStatus,
    backendLifeAreas,
    backendCurrentTransits,
    backendStatusPersonal,
    backendFresh: backendFreshState,
    statusCalculadoEm,
    loading,
    error,
    refreshData,
    sendCriticalAlerts,
    isUsingLocalEngine,
    localOverrideActive,
    loadStage,
    engineFailed,
    falhaDetalhe,
  }
}

// Funcoes auxiliares
function buildLifeAreasSignature(lifeAreas: Record<string, any> | undefined): string {
  if (!lifeAreas) return 'none'
  const entries = Object.entries(lifeAreas)
    .map(([key, value]) => {
      const raw = typeof value?.status === 'number'
        ? value.status
        : (typeof value?.percentage === 'number' ? value.percentage : null)
      const normalized = typeof raw === 'number' ? Math.round(raw) : 'null'
      return `${key}:${normalized}`
    })
    .sort((a, b) => a.localeCompare(b))
  return entries.join('|')
}

async function getUserGroups(userId: string): Promise<string[]> {
  try {
    // Buscar grupos onde o usuario e membro
    const groupsQuery = query(
      collection(db, 'groups'),
      where('members', 'array-contains', userId)
    )

    const snapshot = await getDocs(groupsQuery)
    const groups: string[] = []

    snapshot.forEach(doc => {
      groups.push(doc.id)
    })

    if (__DEV__) console.log(` Usuario participa de ${groups.length} grupo(s)`)
    return groups
  } catch (error) {
    console.error('Erro ao buscar grupos do usuario:', error)
    return []
  }
}

function getDefaultMessage(area: string): string {
  const defaultMessages: Record<string, string> = {
    amor: "Meus transitos amorosos estao em fase critica. Preciso de apoio!",
    carreira: "Minha carreira passa por um momento desafiador. Pedindo energias positivas!",
    saude: "Minha saude precisa de atencao especial agora. Enviando amor e luz!",
    familia: "Questoes familiares requerem minha atencao. Gratidao pelo suporte!",
    espiritualidade: "Meu crescimento espiritual esta intenso. Compartilhando essa energia!",
    comunicacao: "Minha comunicacao pede atencao agora. Conto com seu apoio!",
    transformacao: "Estou em fase de transformacao intensa. Energia positiva e bem-vinda!",
    financas: "Minhas financas pedem cautela agora. Agradeco o suporte!",
  }

  return defaultMessages[area as keyof typeof defaultMessages] || `Estou passando por um momento delicado em ${area}. Pedindo energias positivas!`
}



