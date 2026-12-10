import { useCallback, useEffect, useState } from 'react'
import { listConnections } from '../services/ConnectionsService'
import { contarConvitesAResponder } from '../services/connectionsModel'
import { useAuth } from './useAuth'

/**
 * QUANTOS CONVITES ESPERAM RESPOSTA — o número do selo na aba.
 *
 * ⚠️ POR QUE UM SELO E NÃO UM BLOCO NA TELA. Convite parado é notificação, e
 * notificação mora no ícone: é onde a pessoa já procura. Um cartão "5 convites
 * esperando" no meio do Perfil ocupa altura permanente para dizer algo que um
 * ponto vermelho diz sem custo nenhum — e some sozinho quando não há o que
 * dizer.
 *
 * ⚠️ SÓ CONTA O QUE ELA PODE ZERAR. `contarConvitesAResponder` descarta os que
 * a própria pessoa enviou; um selo que não some com nada que ela faça vira
 * ruído permanente e ensina a ignorar todos os outros selos do app.
 *
 * ⚠️ UMA LEITURA, COM INTERVALO. `listConnections` é chamada de rede, e este
 * hook roda na barra de abas — que está montada o tempo todo, em toda tela.
 * Sem o intervalo, cada volta ao Perfil pediria a lista de novo. O app já
 * derrubou o Firestore por quota uma vez, com um painel que recarregava a cada
 * 60s; o intervalo aqui é o aprendizado daquilo.
 */

/** Quanto tempo um número lido continua valendo. */
const VALIDADE_MS = 5 * 60 * 1000

// Estado em memória, compartilhado: a barra de abas monta uma vez, mas se outro
// ponto da tela quiser o mesmo número, lê daqui em vez de pedir de novo.
let ultimaContagem = 0
let lidoEm = 0
let emVoo: Promise<void> | null = null
const ouvintes = new Set<(n: number) => void>()

function publicar(n: number) {
  ultimaContagem = n
  lidoEm = Date.now()
  ouvintes.forEach((fn) => fn(n))
}

export function useConvitesPendentes() {
  const { user } = useAuth()
  const [quantos, setQuantos] = useState(ultimaContagem)

  const buscar = useCallback(
    async (forcar = false) => {
      if (!user?.uid) {
        publicar(0)
        return
      }
      if (!forcar && lidoEm && Date.now() - lidoEm < VALIDADE_MS) return
      if (emVoo) return emVoo

      emVoo = (async () => {
        try {
          const r = await listConnections()
          publicar(contarConvitesAResponder(r?.connections, user.uid))
        } catch {
          // ⚠️ Falha de rede não zera o selo: um número que some sozinho faria
          // a pessoa achar que respondeu algo. Mantém o último conhecido.
        } finally {
          emVoo = null
        }
      })()
      return emVoo
    },
    [user?.uid],
  )

  useEffect(() => {
    ouvintes.add(setQuantos)
    setQuantos(ultimaContagem)
    buscar()
    return () => {
      ouvintes.delete(setQuantos)
    }
  }, [buscar])

  // ⚠️ Sai do ar junto com a sessão: selo de outra conta é vazamento de dado.
  useEffect(() => {
    if (!user?.uid) publicar(0)
  }, [user?.uid])

  return { quantos, recarregar: () => buscar(true) }
}
