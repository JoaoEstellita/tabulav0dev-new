/**
 * FUNDIR AS DUAS LEITURAS DO MESMO TRÂNSITO.
 *
 * ⚠️ O PROBLEMA QUE ISTO RESOLVE. A lista de trânsitos de uma área vem de DUAS
 * fontes — o motor local do aparelho e o `userStatus` do backend — e o mesmo
 * contato chega pelas duas, com números levemente diferentes. O dedupe anterior
 * comparava orbe (três decimais), `isApplying`, `phase` e o início da janela:
 * valores que mudam com o tempo e que cada motor calcula do seu jeito. Dois
 * cálculos feitos em horários diferentes nunca batem em 0,001°, então a chave
 * sempre diferia e o usuário via o mesmo trânsito duas vezes, com um cartão
 * dizendo "Em aproximação, até 17/01" e o outro "Afastando, até 22/12".
 *
 * ⚠️ POR QUE A CHAVE SEM TEMPO NÃO BASTA SOZINHA. Um planeta retrógrado faz o
 * MESMO aspecto com o MESMO ponto natal várias vezes: Marte repete a quadratura
 * com um Júpiter natal em 11/12/2026, 08/02/2027 e 28/05/2027. São três
 * trânsitos distintos. Deduplicar só por planeta + aspecto + alvo apagaria dois
 * deles para consertar uma duplicata — trocaria um defeito visível por um
 * silencioso, que é o pior negócio possível.
 *
 * O CRITÉRIO, ENTÃO, É A JANELA: mesmo par e janelas que se cruzam = uma
 * passagem vista por dois motores. Mesmo par e janelas disjuntas = dois
 * trânsitos de verdade.
 */

/** Um instante em milissegundos, ou `null` quando o valor não é data. */
const paraMs = (valor: unknown): number | null => {
  if (valor instanceof Date) {
    const t = valor.getTime()
    return Number.isFinite(t) ? t : null
  }
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor !== 'string' || !valor.trim()) return null
  const t = Date.parse(valor)
  return Number.isFinite(t) ? t : null
}

/** Normaliza nome para comparação: sem caixa, sem espaço em volta. */
const token = (valor: unknown): string => String(valor ?? '').trim().toLowerCase()

/**
 * O ALVO DO TRÂNSITO — planeta natal, ângulo (ASC/MC/DSC/IC) ou casa.
 *
 * ⚠️ As duas fontes escrevem o alvo em campos diferentes: o backend usa
 * `target.natalPlanet`, o motor local costuma pôr em `natalPlanet`. Ler os dois
 * é o que faz a mesma coisa receber a mesma chave.
 */
const alvoDoTransito = (transito: any): string => {
  const planeta = token(transito?.natalPlanet || transito?.target?.natalPlanet)
  if (planeta) return planeta
  const angulo = token(transito?.target?.angle)
  if (angulo) return angulo
  const casa = transito?.target?.house ?? transito?.natalHouseImpacted ?? transito?.natalHouse
  const numero = Number(casa)
  if (Number.isFinite(numero) && numero >= 1 && numero <= 12) return `casa_${numero}`
  return 'na'
}

/**
 * A IDENTIDADE DO CONTATO, sem nada que mude com o tempo.
 *
 * ⚠️ Orbe, fase e janela ficam DE FORA de propósito. Eles são a diferença
 * entre as duas leituras do mesmo trânsito, não entre trânsitos diferentes.
 */
export const chaveDoPar = (transito: any): string =>
  [
    token(transito?.transitPlanet) || 'na',
    alvoDoTransito(transito),
    token(transito?.type || transito?.aspectName || transito?.aspectType) || 'na',
  ].join('|')

/**
 * A janela [início, fim] em ms, ou `null` quando não dá para saber.
 *
 * ⚠️ Os extremos são ORDENADOS: dado real já veio com fim antes do início, e
 * uma janela invertida faria toda comparação de sobreposição falhar em silêncio.
 */
export const janelaDoTransito = (transito: any): [number, number] | null => {
  const inicio = paraMs(transito?.startAt ?? transito?.window?.start)
  const fim = paraMs(transito?.endAt ?? transito?.window?.end)
  if (inicio === null && fim === null) return null
  // ⚠️ Uma ponta só ainda situa o contato no tempo: vira um instante, que
  // sobrepõe qualquer janela que o contenha. Descartar seria perder a única
  // informação temporal que esse trânsito tem.
  if (inicio === null) return [fim as number, fim as number]
  if (fim === null) return [inicio, inicio]
  return inicio <= fim ? [inicio, fim] : [fim, inicio]
}

/**
 * Dois registros são a MESMA passagem?
 *
 * ⚠️ Quando falta janela nos dois lados, ou num deles, não há como PROVAR que
 * são passagens diferentes — e manter ambos recria a duplicata que este módulo
 * existe para consertar. Então funde. É uma escolha consciente: o risco é
 * esconder um segundo contato que chegou sem data, e esse risco é menor do que
 * mostrar o mesmo trânsito duas vezes com números que se contradizem.
 */
export const mesmaPassagem = (a: any, b: any): boolean => {
  if (chaveDoPar(a) !== chaveDoPar(b)) return false
  const ja = janelaDoTransito(a)
  const jb = janelaDoTransito(b)
  if (!ja || !jb) return true
  // Bordas que se encostam contam como sobreposição: o fim de uma leitura e o
  // começo da outra caindo no mesmo instante é a mesma passagem, não duas.
  return ja[0] <= jb[1] && jb[0] <= ja[1]
}

/**
 * ⚠️ O BACKEND GANHA O EMPATE. `userStatus` é a fonte única do status do dia —
 * é dele que saem push, digest, grupo e agente. Deixar o motor local vencer
 * faria a tela discordar de tudo o mais que o usuário recebe sobre o mesmo dia.
 *
 * O marcador é o `id`: o backend grava um por trânsito, o motor local não.
 */
const veioDoBackend = (transito: any): boolean => Boolean(transito?.id)

/**
 * Funde as leituras duplicadas, preservando a ordem de entrada.
 *
 * ⚠️ A ORDEM IMPORTA porque a lista já chega ordenada por relevância, e
 * reordenar aqui mudaria o que aparece primeiro na tela por efeito colateral de
 * uma correção de duplicata.
 */
export const fundirPorPassagem = <T,>(transitos: T[]): T[] => {
  const porPar = new Map<string, number[]>()
  const mantidos: Array<T | null> = []

  for (const transito of transitos) {
    if (!transito) continue
    const chave = chaveDoPar(transito)
    const candidatos = porPar.get(chave)
    let fundiu = false

    if (candidatos) {
      for (const indice of candidatos) {
        const existente = mantidos[indice]
        if (!existente || !mesmaPassagem(existente, transito)) continue
        // ⚠️ Só troca quando o novo vem do backend e o guardado não — assim o
        // resultado independe da ordem em que as duas fontes chegaram.
        if (veioDoBackend(transito) && !veioDoBackend(existente)) mantidos[indice] = transito
        fundiu = true
        break
      }
    }

    if (fundiu) continue
    mantidos.push(transito)
    const indice = mantidos.length - 1
    if (candidatos) candidatos.push(indice)
    else porPar.set(chave, [indice])
  }

  return mantidos.filter((t): t is T => Boolean(t))
}
