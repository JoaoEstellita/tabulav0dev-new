import { progressoDaJanela, type Janela } from './progressoDaJanela'

/**
 * O PARÁGRAFO QUE O TEXTO FIXO NUNCA VAI TER.
 *
 * ⚠️ O catálogo descreve o trânsito; este parágrafo descreve a SUA passagem
 * dele. Os 724 textos curados dizem o que Plutão sobre o Meio do Céu significa
 * — e dizem igual para quem está no segundo mês e para quem está no décimo
 * terceiro de uma travessia de catorze meses, que é a mesma informação servindo
 * a duas situações opostas.
 *
 * ⚠️ POR QUE ISTO NÃO PODE SER PRÉ-ESCRITO. São 948 pares de trânsito distintos
 * medidos em 60 contas, e cada um deles tem janela diferente para cada pessoa,
 * mudando todo dia. Nenhuma quantidade de texto curado cobre isso: só composição
 * em runtime, a partir da janela que o motor já calculou.
 *
 * ⚠️ O QUE ELE NÃO FAZ: não interpreta, não aconselha, não promete. Diz onde a
 * pessoa está no tempo e quanto falta. Toda frase aqui é verificável contra as
 * datas — se o texto disser "o auge passou", é porque passou.
 */

export type IdiomaDoTempo = 'pt-BR' | 'en-US' | 'es-ES' | 'it-IT'

/**
 * ⚠️ A DURAÇÃO MUDA A REDAÇÃO, e não só o número. "Três dias" e "catorze meses"
 * pedem verbos diferentes: um passa, o outro se atravessa. Os cortes saem do
 * que a pessoa percebe como unidade de planejamento, não de uma escala redonda.
 */
function classeDeDuracao(dias: number): 'relampago' | 'semana' | 'estacao' | 'travessia' {
  if (dias <= 3) return 'relampago'
  if (dias <= 21) return 'semana'
  if (dias <= 120) return 'estacao'
  return 'travessia'
}

/** Mês por extenso — datas numéricas no meio de um parágrafo travam a leitura. */
const MESES: Record<IdiomaDoTempo, string[]> = {
  'pt-BR': ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  'en-US': ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  'es-ES': ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  'it-IT': ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'],
}

function mesEAno(valor: unknown, idioma: IdiomaDoTempo, incluirAno: boolean): string {
  const d = valor instanceof Date ? valor : new Date(String(valor))
  if (Number.isNaN(d.getTime())) return ''
  const mes = MESES[idioma][d.getUTCMonth()]
  return incluirAno ? `${mes} de ${d.getUTCFullYear()}` : mes
}

/**
 * ⚠️ O ANO SÓ APARECE QUANDO MUDA. "de novembro de 2025 a janeiro de 2027"
 * informa; "de março de 2026 a maio de 2026" é ruído — a pessoa está lendo isso
 * em 2026 e sabe em que ano vive.
 */
function periodoEmPalavras(inicio: unknown, fim: unknown, idioma: IdiomaDoTempo): string {
  const a = inicio instanceof Date ? inicio : new Date(String(inicio))
  const b = fim instanceof Date ? fim : new Date(String(fim))
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return ''
  const anosDiferentes = a.getUTCFullYear() !== b.getUTCFullYear()
  const de = mesEAno(a, idioma, anosDiferentes)
  const ate = mesEAno(b, idioma, anosDiferentes)
  if (!de || !ate) return ''
  if (idioma === 'en-US') return `from ${de} to ${ate}`
  if (idioma === 'es-ES') return `de ${de} a ${ate}`
  if (idioma === 'it-IT') return `da ${de} a ${ate}`
  return `de ${de} a ${ate}`
}

function plural(n: number, um: string, muitos: string): string {
  return n === 1 ? `${n} ${um}` : `${n} ${muitos}`
}

/**
 * Devolve o parágrafo, ou `''` quando não há janela utilizável.
 *
 * ⚠️ String vazia e não um texto genérico: "este trânsito tem uma duração"
 * ocuparia o espaço de um parágrafo para não dizer nada, e é assim que um texto
 * bom passa a parecer template.
 */
export function paragrafoDoTempo(
  janela: Janela | null | undefined,
  idioma: IdiomaDoTempo = 'pt-BR',
  agora: Date | number = Date.now(),
): string {
  const p = progressoDaJanela(janela, agora)
  if (!p) return ''

  const total = p.diasDecorridos + p.diasRestantes
  if (total <= 0) return ''
  const classe = classeDeDuracao(total)
  const periodo = periodoEmPalavras(janela?.inicio, janela?.fim, idioma)

  // Só pt-BR tem redação própria; os outros idiomas recebem a forma curta, que
  // é verdadeira e não finge fluência que ninguém revisou.
  if (idioma !== 'pt-BR') {
    const restante = p.diasRestantes > 0 ? `${p.diasRestantes} days left` : 'ending now'
    return periodo ? `${periodo} — ${restante}.` : ''
  }

  const partes: string[] = []

  if (classe === 'relampago') {
    partes.push(
      p.diasRestantes <= 1
        ? 'É uma passagem rápida, e hoje é o dia dela.'
        : `É uma passagem rápida: ${plural(p.diasRestantes, 'dia', 'dias')} e acaba.`,
    )
  } else if (classe === 'semana') {
    partes.push(`Dura cerca de ${plural(total, 'dia', 'dias')}, ${periodo}.`)
    partes.push(
      p.fase === 'descendo'
        ? `Você já passou do meio: ${plural(p.diasRestantes, 'dia', 'dias')} até o fim.`
        : p.fase === 'pico'
          ? 'O ponto mais forte é agora.'
          : `O ponto mais forte ainda vem.`,
    )
  } else if (classe === 'estacao') {
    const meses = Math.round(total / 30)
    partes.push(`São cerca de ${plural(meses, 'mês', 'meses')}, ${periodo}.`)
    partes.push(
      p.fase === 'descendo'
        ? `O auge ficou para trás; faltam ${plural(p.diasRestantes, 'dia', 'dias')}.`
        : p.fase === 'pico'
          ? 'O auge é por estes dias.'
          : `O auge chega mais para o meio do período.`,
    )
  } else {
    const meses = Math.round(total / 30)
    partes.push(`É uma travessia longa — cerca de ${plural(meses, 'mês', 'meses')}, ${periodo}.`)
    partes.push(
      p.fase === 'descendo'
        ? 'O trecho mais intenso já passou, e o que resta agora é firmar o que ficou de pé.'
        : p.fase === 'pico'
          ? 'Você está no trecho mais intenso dela.'
          : 'O trecho mais intenso ainda está por vir.',
    )
    // ⚠️ Só na travessia: num trânsito de dias, dizer "não se mede por semana"
    // seria explicar o óbvio com ar de sabedoria.
    partes.push('Mudanças assim não se medem por semana; o balanço se faz no fim.')
  }

  return partes.filter(Boolean).join(' ')
}
