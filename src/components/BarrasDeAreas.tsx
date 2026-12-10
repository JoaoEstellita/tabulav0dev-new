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
          <View style={estilos.linha}>
            <Text style={estilos.rotulo} numberOfLines={1}>
              {eixo.rotulo}
            </Text>
            <View style={estilos.trilho}>
              <View style={[estilos.preenche, { width: `${largura}%`, backgroundColor: cor }]} />
            </View>
            <Text style={[estilos.valor, { color: temValor ? cor : CORES_DO_STATUS.vazio }]}>
              {temValor ? String(Math.round(eixo.valor as number)) : '—'}
            </Text>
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
  // Duas colunas: oito áreas viram quatro linhas. Em uma coluna só seriam oito
  // linhas e a vista perderia a razão de existir, que é caber.
  grade: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 8,
    columnGap: 12,
  },
  // ⚠️ `calc` não existe aqui: a metade sai de uma fração com o columnGap
  // descontado, senão a segunda coluna estoura a linha e cai sozinha embaixo.
  celula: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 130,
  },
  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rotulo: {
    fontSize: 11,
    color: '#9BA3B8',
    width: 66,
    flexShrink: 0,
  },
  trilho: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#232B3D',
    overflow: 'hidden',
  },
  preenche: {
    height: '100%',
    borderRadius: 3,
  },
  valor: {
    fontSize: 12,
    fontWeight: '700',
    width: 22,
    textAlign: 'right',
    flexShrink: 0,
  },
})
