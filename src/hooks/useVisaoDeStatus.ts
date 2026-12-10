import { useCallback, useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

/**
 * BARRAS, RODA ou FICHAS: como o status das oito áreas aparece na tela.
 *
 * As duas visões mostram exatamente os mesmos oito números e viviam em lugares
 * diferentes da mesma tela — a roda em cima, as fichas bem abaixo. Era a mesma
 * informação ocupando dois espaços e rolando duas vezes.
 *
 * Agora dividem um espaço só, com uma seta para trocar. Cada uma responde a uma
 * pergunta diferente e nenhuma substitui a outra: a roda dá o CONJUNTO de uma
 * olhada (onde a silhueta afunda é o que pede atenção) e as fichas dão o
 * DETALHE de cada área, com contagem de trânsitos e texto.
 *
 * O padrão depende de ONDE: fichas na Home, roda no grupo. O porquê de cada
 * um está em `PADRAO`, logo abaixo. Quem prefere o contrário troca uma vez,
 * em cada tela, e as duas escolhas ficam guardadas separadas.
 *
 * Guardado só no aparelho (AsyncStorage): é preferência de leitura, não dado de
 * conta — não justifica uma escrita no Firestore a cada toque.
 */

export type VisaoDeStatus = 'barras' | 'roda' | 'fichas'

/**
 * ⚠️ A PREFERÊNCIA É POR ESCOPO, e os padrões são DIFERENTES de propósito.
 *
 * Na Home as fichas vêm primeiro: a pessoa abre o app para saber do próprio
 * dia, e a ficha diz nome, nota e contagem sem pedir que ela aprenda a ler uma
 * figura.
 *
 * No grupo a RODA vem primeiro, e pelo motivo oposto: ali são várias pessoas
 * na mesma tela, e o que se quer é comparar silhuetas de relance. Oito fichas
 * por membro viram uma parede de números.
 *
 * Um estado só para os dois escopos faria trocar no grupo mudar a Home — duas
 * telas com necessidades contrárias brigando pela mesma chave.
 */
export type EscopoDaVisao = 'home' | 'grupo'

const CHAVE: Record<EscopoDaVisao, string> = {
  home: '@tabula_estelar:visao_status',
  grupo: '@tabula_estelar:visao_status_grupo',
}

/**
 * ⚠️ QUAIS VISTAS CADA ESCOPO OFERECE — e não são as mesmas.
 *
 * As BARRAS entram só na Home. Elas entregam os oito números em quatro linhas
 * de 20px, usando a largura que a roda desperdiça em volta do octógono; é a
 * vista mais densa das três e por isso virou o padrão daqui.
 *
 * No grupo elas ficariam de fora pelo mesmo motivo que as fichas ficam em
 * segundo lugar lá: são VÁRIAS pessoas na mesma tela, e oito barras por membro
 * viram a parede de números que a roda existe para evitar.
 */
export const VISTAS_POR_ESCOPO: Record<EscopoDaVisao, readonly VisaoDeStatus[]> = {
  home: ['barras', 'roda', 'fichas'],
  grupo: ['roda', 'fichas'],
}

/**
 * ⚠️ O PADRÃO DA HOME MUDOU de `fichas` para `barras`, e só vale para quem
 * NUNCA escolheu — quem já trocou alguma vez tem a escolha gravada e não é
 * surpreendido por esta linha.
 *
 * O motivo de `fichas` continuar válido segue o mesmo (a ficha diz nome, nota e
 * contagem sem pedir que ninguém aprenda a ler uma figura), mas as barras dizem
 * tudo isso em um quarto da altura — e altura, na primeira dobra, é o recurso
 * mais escasso da tela.
 */
const PADRAO: Record<EscopoDaVisao, VisaoDeStatus> = {
  home: 'barras',
  grupo: 'roda',
}

/** A vista é oferecida neste escopo? Barras no grupo, por exemplo, não é. */
export function ehVisaoValida(escopo: EscopoDaVisao, valor: unknown): valor is VisaoDeStatus {
  return VISTAS_POR_ESCOPO[escopo].includes(valor as VisaoDeStatus)
}

/**
 * A próxima vista do ciclo. Um botão só, girando entre as opções do escopo —
 * e não um seletor de três posições, que custaria o dobro da largura numa
 * barra de controles onde já moram dois botões.
 *
 * ⚠️ Vista desconhecida (chave antiga, escopo que perdeu uma opção) volta para
 * a primeira do escopo em vez de travar o botão.
 */
export function proximaVisao(escopo: EscopoDaVisao, atual: VisaoDeStatus): VisaoDeStatus {
  const vistas = VISTAS_POR_ESCOPO[escopo]
  const i = vistas.indexOf(atual)
  if (i < 0) return vistas[0]
  return vistas[(i + 1) % vistas.length]
}

// Estado compartilhado em memória POR ESCOPO, igual ao de `useGradeRetraida`:
// mais de um ponto da tela pode ler isto e todos têm de reagir juntos sem
// reler o disco.
const visaoAtual: Record<EscopoDaVisao, VisaoDeStatus> = { ...PADRAO }
const carregado: Record<EscopoDaVisao, boolean> = { home: false, grupo: false }
const ouvintes: Record<EscopoDaVisao, Set<(v: VisaoDeStatus) => void>> = {
  home: new Set(),
  grupo: new Set(),
}

function publicar(escopo: EscopoDaVisao, nova: VisaoDeStatus) {
  visaoAtual[escopo] = nova
  ouvintes[escopo].forEach((fn) => fn(nova))
}

export function useVisaoDeStatus(escopo: EscopoDaVisao = 'home') {
  const [visao, setVisao] = useState<VisaoDeStatus>(visaoAtual[escopo])

  useEffect(() => {
    ouvintes[escopo].add(setVisao)
    setVisao(visaoAtual[escopo])
    if (!carregado[escopo]) {
      AsyncStorage.getItem(CHAVE[escopo])
        .then((v) => {
          carregado[escopo] = true
          // ⚠️ Só aceita vista que ESTE escopo oferece. Uma chave corrompida, de
          // uma versão futura, ou gravada quando o escopo tinha outra opção não
          // pode deixar a tela sem nenhuma das visões.
          if (ehVisaoValida(escopo, v)) publicar(escopo, v)
        })
        .catch(() => { carregado[escopo] = true })
    }
    return () => { ouvintes[escopo].delete(setVisao) }
  }, [escopo])

  const alternar = useCallback(() => {
    const nova = proximaVisao(escopo, visaoAtual[escopo])
    publicar(escopo, nova)
    AsyncStorage.setItem(CHAVE[escopo], nova).catch(() => {})
  }, [escopo])

  return { visao, alternar, vistas: VISTAS_POR_ESCOPO[escopo] }
}
