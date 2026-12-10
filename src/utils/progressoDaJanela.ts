/**
 * ONDE VOCÊ ESTÁ DENTRO DO TRÂNSITO.
 *
 * ⚠️ O QUE FALTAVA. A leitura dizia as datas — "de 28/11/2025 a 15/01/2027" —
 * e nada respondia a pergunta seguinte, que é a única que muda o que fazer:
 * *e eu estou onde nisso?* Um trânsito de catorze meses lido no segundo mês e
 * no décimo terceiro pede coisas opostas, e as mesmas duas datas descrevem os
 * dois casos.
 *
 * ⚠️ NÃO HÁ MARCA DE PICO AQUI, e isso foi MEDIDO, não suposto. A primeira
 * versão desenhava o pico como um ponto próprio na régua, partindo da ideia de
 * que ele cai onde o orbe fecha e raramente na metade. Medindo 2.722 janelas
 * reais: o pico está a ±2% da metade em **100% delas** — o motor monta a janela
 * como pico ± X, simétrica por construção.
 *
 * Um marcador que sempre cai no meio da barra não informa nada que a barra já
 * não diga, e ainda sugere uma precisão que o dado não tem. Por isso a `fase`
 * sai da própria metade: é a mesma conta, sem o desenho redundante.
 */

export type Janela = {
  inicio?: string | number | Date | null
  fim?: string | number | Date | null
}

export type ProgressoDaJanela = {
  /** De 0 a 1: quanto da janela já passou. */
  percorrido: number
  /**
   * Antes da metade, em cima dela, ou depois.
   *
   * ⚠️ `pico` cobre os dois dias em volta do centro — e não um instante, porque
   * é isso que a pessoa percebe: o dia exato e os vizinhos são a mesma coisa
   * para quem está vivendo.
   */
  fase: 'subindo' | 'pico' | 'descendo'
  /** Dias até o fim. Nunca negativo: janela vencida dá 0. */
  diasRestantes: number
  /** Dias desde o começo. Nunca negativo. */
  diasDecorridos: number
}

const DIA_MS = 86400000

function paraMs(valor: unknown): number | null {
  if (valor instanceof Date) {
    const t = valor.getTime()
    return Number.isFinite(t) ? t : null
  }
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor !== 'string' || !valor.trim()) return null
  const t = Date.parse(valor)
  return Number.isFinite(t) ? t : null
}

/**
 * ⚠️ Devolve `null` quando NÃO DÁ para situar a pessoa — sem início ou sem fim,
 * qualquer barra seria um palpite com cara de medida. Quem chama trata como
 * "não desenha a régua", nunca como zero: barra vazia diria "nem começou".
 */
export function progressoDaJanela(
  janela: Janela | null | undefined,
  agora: Date | number = Date.now(),
): ProgressoDaJanela | null {
  if (!janela) return null
  const inicio = paraMs(janela.inicio)
  const fim = paraMs(janela.fim)
  if (inicio === null || fim === null) return null

  // Extremos trocados existem em dado real; ordenar evita que a conta inteira
  // saia negativa em silêncio.
  const a = Math.min(inicio, fim)
  const b = Math.max(inicio, fim)
  const duracao = b - a
  // Duração zero não tem "onde": o trânsito é um instante.
  if (duracao <= 0) return null

  const t = paraMs(agora) ?? Date.now()
  const percorrido = Math.max(0, Math.min(1, (t - a) / duracao))

  const centro = a + duracao / 2
  const distanciaDoCentro = t - centro
  const fase: ProgressoDaJanela['fase'] =
    Math.abs(distanciaDoCentro) <= DIA_MS ? 'pico' : distanciaDoCentro > 0 ? 'descendo' : 'subindo'

  return {
    percorrido,
    fase,
    diasRestantes: Math.max(0, Math.ceil((b - t) / DIA_MS)),
    diasDecorridos: Math.max(0, Math.floor((t - a) / DIA_MS)),
  }
}
