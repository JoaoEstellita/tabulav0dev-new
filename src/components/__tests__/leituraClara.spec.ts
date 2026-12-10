import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { escurecerParaFundoClaro as escurecer } from '../../utils/corParaFundoClaro'

/**
 * A LEITURA DE TRÂNSITO É CLARA, num app escuro — e isso é escolha.
 *
 * ⚠️ POR QUE INVERTER O TEMA SÓ AQUI. O resto do app é painel: números, roda,
 * barras, coisas que se MEDEM de relance, e fundo escuro serve bem a isso. Esta
 * tela é a única que se LÊ por minutos seguidos, e texto longo em claro é o que
 * livro, jornal e leitor de e-book fazem há muito tempo.
 *
 * ⚠️ E É POR ISSO QUE ELA PRECISA DE TRAVA. Um componente claro no meio de um
 * código inteiro escuro é o lugar onde alguém "corrige" a cor por engano, achando
 * que ficou fora do padrão. Ficou de propósito.
 */
const FONTE = readFileSync(join(__dirname, '..', 'ReadingDetailModal.tsx'), 'utf8')

/** Luminância relativa (WCAG 2.1) de um hex de seis dígitos. */
function luminancia(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) throw new Error(`hex inválido: ${hex}`)
  const n = parseInt(m[1], 16)
  const canais = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2]
}

/** Razão de contraste entre duas cores — 4,5:1 é o mínimo para texto. */
function contraste(a: string, b: string): number {
  const la = luminancia(a)
  const lb = luminancia(b)
  const claro = Math.max(la, lb)
  const escuro = Math.min(la, lb)
  return (claro + 0.05) / (escuro + 0.05)
}

const BRANCO = '#FFFFFF'

describe('o fundo da leitura', () => {
  /** ⚠️ Sonda: arquivo que não foi lido faria todo assert abaixo passar à toa. */
  it('o componente foi encontrado', () => {
    expect(FONTE.length, 'ReadingDetailModal.tsx não foi lido').toBeGreaterThan(5000)
    expect(FONTE).toContain('ReadingDetailModal')
  })

  it('o cartão e a rolagem são brancos', () => {
    const brancos = (FONTE.match(/backgroundColor: '#FFFFFF'/g) || []).length
    expect(brancos, 'o fundo da leitura deixou de ser claro').toBeGreaterThanOrEqual(2)
  })

  /**
   * ⚠️ AS CORES DO TEMA ESCURO NÃO PODEM VOLTAR. Elas eram legíveis sobre
   * azul-noite e somem no branco: `#F8FAFC` em fundo branco dá 1,07:1.
   */
  it('nenhuma cor de texto do tema escuro sobrou', () => {
    const proibidas = ['#F8FAFC', '#E2E8F0', '#94A3B8', '#C7D2FE', '#FDE047', '#A5B4FC', '#0E1A45', '#132457']
    const encontradas = proibidas.filter((c) => FONTE.includes(`'${c}'`))
    expect(
      encontradas,
      'cor de tema escuro voltou para a leitura clara — ela some no branco',
    ).toEqual([])
  })
})

describe('o contraste do que se lê', () => {
  /** ⚠️ O texto do corpo é o que a pessoa fica minutos olhando. */
  it('o corpo passa folgado do mínimo de 4,5:1', () => {
    const razao = contraste('#3D3A52', BRANCO)
    expect(razao, `corpo em branco deu ${razao.toFixed(2)}:1`).toBeGreaterThan(4.5)
  })

  it('o título e a epígrafe também passam', () => {
    expect(contraste('#221C4A', BRANCO)).toBeGreaterThan(4.5)
    expect(contraste('#4A3FA8', BRANCO)).toBeGreaterThan(4.5)
  })

  /**
   * ⚠️ O SECUNDÁRIO TAMBÉM É TEXTO. "Plutão em conjunção ao Meio do Céu" é a
   * origem técnica, miúda, e ainda assim é para ler.
   */
  it('o texto secundário passa', () => {
    const razao = contraste('#6E6A86', BRANCO)
    expect(razao, `secundário deu ${razao.toFixed(2)}:1`).toBeGreaterThan(4.5)
  })
})

describe('o chip de status', () => {
  /**
   * ⚠️ `statusColor` VEM DE FORA e foi escolhida para fundo ESCURO. O vermelho
   * de "desafiador" com texto branco dá ~3,3:1 no claro, e o verde de
   * "harmônico" dá 1,8:1 — os dois abaixo do legível. Por isso a cor vira
   * TEXTO escurecido sobre um véu dela mesma.
   */
  it('escurece as cores de status até o legível', () => {
    // As três cores que o app passa de verdade, de `FraseDoDia`.
    for (const [nome, cor] of [['desafiador', '#f2544b'], ['harmônico', '#4ade80'], ['neutro', '#8d94a8']] as const) {
      const antes = contraste(cor, BRANCO)
      const depois = contraste(escurecer(cor), BRANCO)
      expect(depois, `${nome}: escurecer piorou o contraste`).toBeGreaterThan(antes)
      expect(depois, `${nome} deu ${depois.toFixed(2)}:1 — abaixo do legível`).toBeGreaterThan(4.5)
    }
  })

  it('o componente usa a função de escurecer, e não a cor crua', () => {
    expect(FONTE, 'o chip voltou a pintar o fundo com a cor crua').toContain('escurecerParaFundoClaro(statusColor)')
  })
})
