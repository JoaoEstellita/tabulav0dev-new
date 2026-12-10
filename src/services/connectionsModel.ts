// Modelo PURO das conexões (sem dependências) — testável sem puxar firebase.
// Espelha o backend (lib/connections/model.js).

export type ConnectionStatus = 'pending' | 'accepted' | 'declined' | 'blocked'

export type Connection = {
  id: string
  other: string
  status: ConnectionStatus
  requestedBy: string
  originGroupId: string | null
  origin: 'match' | null // 'match' = veio do baralho; null = amizade/rede
  score: number | null // % de afinidade (só quando é match)
  otherName: string | null
  otherPhoto: string | null
  iShared: boolean
  otherWhatsapp: string | null
}

/** id determinístico da dupla — uids ordenados. null se for a mesma pessoa/vazio. */
export function connectionId(a: string, b: string): string | null {
  if (!a || !b || a === b) return null
  return [a, b].sort().join('_')
}

/**
 * QUANTOS CONVITES ESPERAM RESPOSTA SUA.
 *
 * ⚠️ SÓ OS RECEBIDOS. Um convite que VOCÊ mandou também fica `pending`, e
 * contá-lo faria o selo pedir uma ação que não é sua — o outro lado é que
 * responde. Um selo que não some com nada que você faça vira ruído permanente
 * e, pior, ensina a ignorar todos os outros.
 *
 * ⚠️ Daí `requestedBy !== meuUid` em vez de só `status === 'pending'`: a
 * diferença entre os dois é exatamente a diferença entre "você tem o que
 * fazer" e "alguém tem o que fazer".
 */
export function contarConvitesAResponder(
  conexoes: ReadonlyArray<Connection> | null | undefined,
  meuUid: string | null | undefined,
): number {
  if (!Array.isArray(conexoes) || !meuUid) return 0
  return conexoes.filter((c) => c && c.status === 'pending' && c.requestedBy && c.requestedBy !== meuUid).length
}
