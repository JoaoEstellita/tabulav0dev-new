import { describe, it, expect } from 'vitest'
import { contarConvitesAResponder, type Connection } from '../connectionsModel'

/**
 * O SELO NO ÍCONE DA ABA — e o que ele tem o direito de contar.
 *
 * ⚠️ A REGRA QUE DEFINE O SELO: ele só pode mostrar o que a pessoa consegue
 * zerar. Um convite que ELA mandou também fica `pending`, e contá-lo faria o
 * selo pedir uma ação que não é dela. Selo que não some com nada vira ruído
 * permanente — e ensina a ignorar todos os outros selos do app junto.
 */
const EU = 'uid-joao'

const conexao = (p: Partial<Connection>): Connection => ({
  id: 'x',
  other: 'outro',
  status: 'pending',
  requestedBy: 'outro',
  originGroupId: null,
  origin: null,
  score: null,
  otherName: null,
  otherPhoto: null,
  iShared: false,
  otherWhatsapp: null,
  ...p,
})

describe('os convites que esperam por mim', () => {
  it('conta os pendentes que o outro mandou', () => {
    const lista = [
      conexao({ id: '1', requestedBy: 'alguem' }),
      conexao({ id: '2', requestedBy: 'outra-pessoa' }),
    ]
    expect(contarConvitesAResponder(lista, EU)).toBe(2)
  })

  /** ⚠️ O caso que define a função: o que EU mandei não é ação minha. */
  it('NÃO conta o que eu mesmo enviei', () => {
    const lista = [
      conexao({ id: '1', requestedBy: EU }),
      conexao({ id: '2', requestedBy: EU }),
      conexao({ id: '3', requestedBy: 'alguem' }),
    ]
    expect(
      contarConvitesAResponder(lista, EU),
      'o selo contou convite que a pessoa não pode responder',
    ).toBe(1)
  })

  it('ignora os que já foram resolvidos', () => {
    const lista = [
      conexao({ id: '1', status: 'accepted', requestedBy: 'alguem' }),
      conexao({ id: '2', status: 'declined', requestedBy: 'alguem' }),
      conexao({ id: '3', status: 'blocked', requestedBy: 'alguem' }),
      conexao({ id: '4', status: 'pending', requestedBy: 'alguem' }),
    ]
    expect(contarConvitesAResponder(lista, EU)).toBe(1)
  })

  /** ⚠️ Sem uid não dá para saber quem pediu: contar seria chutar. */
  it('devolve zero sem uid', () => {
    const lista = [conexao({ requestedBy: 'alguem' })]
    expect(contarConvitesAResponder(lista, null)).toBe(0)
    expect(contarConvitesAResponder(lista, '')).toBe(0)
  })

  it('aguenta lista vazia, nula e com buracos', () => {
    expect(contarConvitesAResponder([], EU)).toBe(0)
    expect(contarConvitesAResponder(null, EU)).toBe(0)
    expect(contarConvitesAResponder(undefined, EU)).toBe(0)
    expect(contarConvitesAResponder([null as never, conexao({ requestedBy: 'alguem' })], EU)).toBe(1)
  })

  /** ⚠️ Sem `requestedBy` não dá para atribuir a ação a ninguém — não conta. */
  it('não conta pendente sem autor', () => {
    expect(contarConvitesAResponder([conexao({ requestedBy: '' })], EU)).toBe(0)
  })
})
