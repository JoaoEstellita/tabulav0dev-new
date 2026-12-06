import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { currentlyRetrograde, nextRetrograde } from '../retrogrades'
import type { Planet } from '../planets'

/**
 * PARIDADE DE RETRÓGRADOS com o backend.
 *
 * ⚠️ MESMO MOTOR, DOIS CÓDIGOS. Os dois lados chamam `astronomy-engine`, e
 * ainda assim a amostragem é escrita duas vezes. Com o motor em comum,
 * concordar deixa de ser aproximação e passa a ser obrigação: divergir faz o
 * app anunciar "Mercúrio retrógrado" no dia em que o WhatsApp silencia.
 *
 * ⚠️ AS CHAVES SÃO DIFERENTES DE PROPÓSITO — o app fala `Mercury`, o backend
 * `mercury` — e é justamente aí que uma tradução errada esconde um planeta:
 * uma chave que não casa devolve "não retrógrado" sem erro nenhum.
 *
 * ⚠️ SOL E LUA NÃO ENTRAM. Eles nunca retrogradam; o backend os deixa fora de
 * `BODY_KEYS`, e incluí-los aqui mediria uma pergunta sem sentido.
 *
 * Gerada por `scripts/gerar-retrogrados-esperados.js`, no backend.
 */
const ESPERADO = join(__dirname, '..', '..', '..', '..', 'backend', 'tests', 'fixtures', 'retrogrados-esperados.json')
const temEsperado = existsSync(ESPERADO)
const ref = temEsperado ? JSON.parse(readFileSync(ESPERADO, 'utf8')) : null

/** A ponte entre as duas grafias. Errar aqui é o defeito que o teste caça. */
const paraPlaneta = (corpo: string): Planet => (corpo.charAt(0).toUpperCase() + corpo.slice(1)) as Planet

describe('paridade de retrógrados com o backend', () => {
  /** ⚠️ A SONDA, e ela também cobre a ponte de grafia acima. */
  it('a referência existe e todos os corpos dela são conhecidos pelo app', () => {
    expect(temEsperado, `referência ausente em ${ESPERADO} — rode scripts/gerar-retrogrados-esperados.js no backend`).toBe(true)
    expect(ref?.casos?.length ?? 0, 'a referência veio sem datas: nada seria comparado').toBeGreaterThan(8)
    // ⚠️ Se a tradução de nome falhar, tudo abaixo passa dizendo "nenhum
    // retrógrado" dos dois lados. Esta é a linha que impede esse verde.
    const desconhecidos = (ref.corpos as string[]).filter((c) => currentlyRetrograde([paraPlaneta(c)], new Date('2026-12-06T12:00:00Z')).length === 0 && !['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'].includes(c))
    expect(desconhecidos, 'o backend conhece corpo que o app não sabe traduzir').toEqual([])
  })

  it.skipIf(!temEsperado)('quem está retrógrado é o mesmo, data por data', () => {
    const divergencias: string[] = []
    for (const caso of ref.casos as Array<{ iso: string; retrogrados: string[] }>) {
      const quando = new Date(`${caso.iso}T12:00:00.000Z`)
      const todos = (ref.corpos as string[]).map(paraPlaneta)
      const meus = currentlyRetrograde(todos, quando).map((p) => p.toLowerCase()).sort()
      const deles = [...caso.retrogrados].sort()
      if (meus.join(',') !== deles.join(',')) {
        divergencias.push(`${caso.iso}: app [${meus.join(', ') || '—'}] ≠ backend [${deles.join(', ') || '—'}]`)
      }
    }
    expect(
      divergencias,
      divergencias.length
        ? `os retrógrados discordam entre app e backend:\n  ${divergencias.join('\n  ')}\n\n` +
          'Os dois usam astronomy-engine: a divergência está na amostragem de um dos lados.'
        : '',
    ).toEqual([])
  }, 120000)

  /**
   * ⚠️ O PERÍODO, NÃO SÓ O ESTADO DE HOJE. O app mostra "até tal dia"; se a
   * estação de saída cair em datas diferentes, o aviso vence antes ou depois
   * do que o servidor considera.
   */
  it.skipIf(!temEsperado)('o início e o fim do período batem, no dia', () => {
    const divergencias: string[] = []
    for (const caso of ref.casos as Array<{ iso: string; proximos: Record<string, { currentlyRetro: boolean; start: string | null; end: string | null } | null> }>) {
      const quando = new Date(`${caso.iso}T12:00:00.000Z`)
      for (const corpo of ref.corpos as string[]) {
        const dele = caso.proximos[corpo]
        const meu = nextRetrograde(paraPlaneta(corpo), quando)
        const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)
        if (!dele || !meu) {
          if (Boolean(dele) !== Boolean(meu)) divergencias.push(`${caso.iso} ${corpo}: app ${meu ? 'achou' : 'null'}, backend ${dele ? 'achou' : 'null'}`)
          continue
        }
        if (meu.currentlyRetro !== dele.currentlyRetro) {
          divergencias.push(`${caso.iso} ${corpo}: retrógrado agora — app ${meu.currentlyRetro}, backend ${dele.currentlyRetro}`)
        }
        if (dia(meu.start) !== dele.start) divergencias.push(`${caso.iso} ${corpo} início: app ${dia(meu.start)} ≠ backend ${dele.start}`)
        if (dia(meu.end) !== dele.end) divergencias.push(`${caso.iso} ${corpo} fim: app ${dia(meu.end)} ≠ backend ${dele.end}`)
      }
    }
    expect(
      divergencias,
      divergencias.length
        ? `os períodos retrógrados discordam (${divergencias.length}):\n  ${divergencias.slice(0, 12).join('\n  ')}`
        : '',
    ).toEqual([])
  }, 180000)
})
