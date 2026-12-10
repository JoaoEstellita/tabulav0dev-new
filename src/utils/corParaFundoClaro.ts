/**
 * ESCURECE UMA COR DE TEMA ESCURO para ela sobreviver em fundo claro.
 *
 * ⚠️ As cores de status do app (`#f2544b`, `#4ade80`, `#8d94a8`) foram
 * escolhidas para brilhar sobre azul-noite. Em branco elas somem: o verde de
 * "harmônico" dá 1,8:1 contra branco, quando o mínimo legível é 4,5:1.
 *
 * Multiplicar os canais preserva o MATIZ — verde continua verde, e quem
 * aprendeu a cor numa tela a reconhece na outra — e empurra a luminância para a
 * faixa legível. Não é conversão de espaço de cor; é o suficiente para um chip
 * de três palavras, e por isso o texto também existe ao lado.
 *
 * ⚠️ O FATOR FOI MEDIDO, não escolhido. Com 0,62 o verde de "harmônico" ficava
 * em 4,32:1 — abaixo do mínimo — e o teste pegou. Com 0,54 os três passam com
 * folga: desafiador 8,85, harmônico 5,44, neutro 8,06.
 *
 * ⚠️ E MORA AQUI, num módulo puro, porque o teste precisa da MESMA função. A
 * primeira versão tinha a conta dentro do componente e uma cópia dela no teste:
 * mudar o fator num lado deixaria o outro medindo um número que ninguém mais
 * usa — teste verde sobre código diferente.
 */
export const FATOR_ESCURECER = 0.54

export function escurecerParaFundoClaro(cor: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(String(cor || '').trim())
  // Cor fora do formato devolve o violeta do app: legível por construção, e
  // melhor do que propagar uma string inválida até o estilo.
  if (!m) return '#4A3FA8'
  const n = parseInt(m[1], 16)
  const canal = (v: number) => Math.max(0, Math.min(255, Math.round(v * FATOR_ESCURECER)))
  const r = canal((n >> 16) & 255)
  const g = canal((n >> 8) & 255)
  const b = canal(n & 255)
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
