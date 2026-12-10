import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { corDoValor, CORES_DO_STATUS, ordenarPorValor, type EixoDaRoda } from '../utils/geometriaDaRoda'
import { STATUS_THRESHOLDS } from '../constants/statusThresholds'

/**
 * AS OITO ÁREAS COMO BARRAS — a terceira vista do mesmo dado.
 *
 * ⚠️ POR QUE ELA EXISTE, dito pela própria roda. O cabeçalho de `RodaDeStatus`
 * reconhece: "para comparar magnitudes uma barra lê melhor — num radar a área
 * cresce com o QUADRADO do valor e o ângulo distorce a comparação". O que o
 * radar dá em troca é identidade, uma figura que a pessoa reconhece como "eu
 * hoje". São perguntas diferentes, e agora cada uma tem a sua vista.
 *
 * ⚠️ E ELA EXISTE PELO ESPAÇO. A roda ocupa ~390px de altura para oito números,
 * porque cada rótulo precisa de uma caixa fora do octógono. Em barras os mesmos
 * oito cabem em quatro linhas de 20px, usando a largura que o desenho redondo
 * desperdiça nos cantos — e altura, na primeira dobra, é o recurso mais escasso
 * da tela.
 *
 * ⚠️ MESMO DADO, MESMA COR, MESMOS LIMIARES. Recebe os `EixoDaRoda` que a roda
 * recebe e pinta com `corDoValor` e `CORES_DO_STATUS`. Nenhuma conta própria
 * aqui: duas vistas do mesmo número que calculam por conta própria é como elas
 * passam a discordar sem ninguém perceber.
 *
 * ⚠️ ORDENADA POR VALOR, ao contrário da roda. Lá a ordem é fixa de propósito
 * — ordenar mudaria a silhueta todo dia e a figura de hoje não se compararia
 * com a de ontem. Aqui não há silhueta: o que a lista entrega é o ranking, e
 * ler "o que está pior" exige que o pior esteja em algum lugar previsível.
 */

type Props = {
  eixos: EixoDaRoda[]
  /** Abre a leitura daquela área. Sem isto, as barras são só enfeite. */
  aoTocarEixo?: (chave: string) => void
}

const LIMIARES = {
  criticalBelow: STATUS_THRESHOLDS.criticalBelow,
  positiveAbove: STATUS_THRESHOLDS.positiveAbove,
}

export default function BarrasDeAreas({ eixos, aoTocarEixo }: Props) {
  const ordenados = React.useMemo(() => ordenarPorValor(eixos), [eixos])

  return (
    <View style={estilos.grade}>
      {ordenados.map((eixo) => {
        const temValor = typeof eixo.valor === 'number' && Number.isFinite(eixo.valor)
        const cor = corDoValor(eixo.valor, LIMIARES, CORES_DO_STATUS)
        // Largura só com valor: 0% de uma área sem dado seria indistinguível
        // de uma área que de fato zerou.
        const largura = temValor ? Math.max(2, Math.min(100, eixo.valor as number)) : 0

        const conteudo = (
          <View>
            <View style={estilos.cabeca}>
              <Text style={estilos.rotulo} numberOfLines={1}>
                {eixo.rotulo}
              </Text>
              <Text style={[estilos.valor, { color: temValor ? cor : CORES_DO_STATUS.vazio }]}>
                {temValor ? String(Math.round(eixo.valor as number)) : '—'}
              </Text>
            </View>
            <View style={estilos.trilho}>
              <View style={[estilos.preenche, { width: `${largura}%`, backgroundColor: cor }]} />
            </View>
          </View>
        )

        if (!aoTocarEixo) {
          return (
            <View key={eixo.chave} style={estilos.celula}>
              {conteudo}
            </View>
          )
        }

        return (
          <TouchableOpacity
            key={eixo.chave}
            style={estilos.celula}
            activeOpacity={0.7}
            onPress={() => aoTocarEixo(eixo.chave)}
            accessibilityRole="button"
            // ⚠️ O rótulo falado diz o NÚMERO, não só o nome: quem usa leitor de
            // tela não vê a barra, e sem o valor a linha não informa nada.
            accessibilityLabel={
              temValor
                ? `${eixo.rotulo}: ${Math.round(eixo.valor as number)} de 100`
                : `${eixo.rotulo}: sem leitura hoje`
            }
          >
            {conteudo}
          </TouchableOpacity>
        )
      })}
    </View>
  )
}

const estilos = StyleSheet.create({
  // Duas colunas: oito áreas viram quatro blocos. Em uma coluna só seriam oito
  // e a vista perderia a razão de existir, que é caber.
  grade: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 12,
    columnGap: 14,
  },
  /**
   * ⚠️ SEM `flexGrow`, e com a conta da metade DESCONTANDO o gap.
   *
   * A primeira versão tinha `flexBasis: 47%` com `flexGrow: 1` e `minWidth`:
   * os itens cresciam para preencher a linha e, com o gap somado, estouravam a
   * largura — no aparelho o número da coluna da direita saía cortado pela
   * borda ("6" no lugar de 60). Largura fixa em 48% sem crescer não estoura.
   */
  celula: {
    flexBasis: '48%',
    maxWidth: '48%',
  },
  /**
   * ⚠️ O NOME FICA ACIMA DA BARRA, não ao lado.
   *
   * Ao lado ele tinha largura fixa de 66px e "Espiritualidade" virava
   * "Espiritualid…" — truncar o nome da área é perder justamente o que a linha
   * identifica. Acima, ele tem a célula inteira e cabe inteiro.
   */
  cabeca: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 5,
  },
  rotulo: {
    // ⚠️ 14px, o piso do projeto. A primeira versão saiu com 11 e este arquivo
    // não estava sob a trava — componente novo nasce fora da lista, e foi assim
    // que o texto miúdo passou.
    fontSize: 14,
    color: '#9BA3B8',
    flex: 1,
    minWidth: 0,
  },
  trilho: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#232B3D',
    overflow: 'hidden',
  },
  preenche: {
    height: '100%',
    borderRadius: 3,
  },
  valor: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 0,
  },
})
