import React from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { getPlanetImageUri, type PlanetKey } from '../config/planetImageSource'
import { T } from '../theme/tipografia'

/**
 * O TRÂNSITO COMO CARTÃO DE LEITURA — claro, num app escuro.
 *
 * ⚠️ O CONTRASTE É O ANÚNCIO. Todo o resto da Home é painel: números, roda,
 * barras, coisas que se MEDEM de relance, e escuro serve bem a isso. Estes
 * cartões são a única coisa da tela feita para LER, e o fundo claro diz isso
 * sem precisar de um título escrito "leituras".
 *
 * ⚠️ A PRÉVIA EXISTE PARA NÃO EXIGIR O TOQUE. Antes, o texto curado — o ativo
 * mais caro do projeto — só aparecia depois de abrir o modal, e a lista era de
 * nomes técnicos. Duas linhas na própria tela fazem quem abre o app de manhã
 * ler alguma coisa sem tocar em nada.
 *
 * ⚠️ A IMAGEM DO PLANETA JÁ EXISTIA e nunca aparecia em lista: dez planetas em
 * 512px, usados só dentro do modal e no Estudo. Com `onError` caindo para o
 * disco desenhado, porque elas são remotas e a tela não pode ficar com um
 * buraco quando a rede falha.
 */

export type DadosDoCartao = {
  chave: string
  /** O título curado, ou o composto quando não há curado para esta chave. */
  titulo: string
  /** A primeira frase do texto — a prévia. */
  previa: string
  /** "Plutão em conjunção ao Meio do Céu". */
  tecnico: string
  /** "Até 15/01/2027", já em palavras. */
  quando: string
  /** O planeta em trânsito, para a imagem. */
  planeta: PlanetKey | null
  /** Símbolo ou número do alvo, para o selo sobre o planeta. */
  alvo: string | null
  /** 'pico' | 'curso' | 'fim' — muda só a etiqueta e a cor dela. */
  fase: 'pico' | 'curso' | 'fim'
  /** `true` quando o aspecto é tenso: o selo do alvo fica vermelho. */
  tenso: boolean
}

type Props = {
  dados: DadosDoCartao
  aoTocar?: (chave: string) => void
  /** Sem prévia e com o planeta menor — a vista "Cartão". */
  curto?: boolean
}

const ETIQUETA: Record<DadosDoCartao['fase'], { fundo: string; cor: string }> = {
  // ⚠️ Cores de fundo CLARO. As do app foram escolhidas para azul-noite e
  // perdem contraste aqui — ver `corParaFundoClaro`, que resolve o mesmo
  // problema no modal.
  pico: { fundo: '#FDF0D8', cor: '#8A6410' },
  curso: { fundo: '#EDE9FD', cor: '#4A3FA8' },
  fim: { fundo: '#F1EFF7', cor: '#6E6A86' },
}

export default function CartaoDeTransito({ dados, aoTocar, curto }: Props) {
  const [imagemFalhou, setImagemFalhou] = React.useState(false)
  const uri = dados.planeta && !imagemFalhou ? getPlanetImageUri(dados.planeta) : null
  const etiqueta = ETIQUETA[dados.fase]
  const tamanho = curto ? 34 : 46

  const conteudo = (
    <View style={estilos.linha}>
      <View style={[estilos.planeta, { width: tamanho, height: tamanho }]}>
        {uri ? (
          <Image
            source={{ uri }}
            style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2 }}
            resizeMode="cover"
            onError={() => setImagemFalhou(true)}
          />
        ) : (
          // ⚠️ O disco desenhado não é enfeite: a imagem é remota, e sem este
          // caminho a linha fica com um buraco quando a rede falha.
          <View style={[estilos.disco, { width: tamanho, height: tamanho, borderRadius: tamanho / 2 }]} />
        )}
        {dados.alvo ? (
          <View style={[estilos.selo, dados.tenso && estilos.seloTenso]}>
            <Text style={estilos.seloTexto} numberOfLines={1}>{dados.alvo}</Text>
          </View>
        ) : null}
      </View>

      <View style={estilos.corpo}>
        <Text style={curto ? estilos.tituloCurto : estilos.titulo} numberOfLines={curto ? 1 : 2}>
          {dados.titulo}
        </Text>

        {curto ? (
          <Text style={estilos.metaCurta} numberOfLines={1}>
            {[dados.tecnico, dados.quando].filter(Boolean).join(' · ')}
          </Text>
        ) : (
          <>
            {dados.previa ? (
              <Text style={estilos.previa} numberOfLines={3}>
                {dados.previa}
              </Text>
            ) : null}
            <View style={estilos.rodape}>
              <Text style={estilos.tecnico} numberOfLines={1}>{dados.tecnico}</Text>
              {dados.quando ? <Text style={estilos.quando} numberOfLines={1}>{dados.quando}</Text> : null}
              <View style={[estilos.etiqueta, { backgroundColor: etiqueta.fundo }]}>
                <Text style={[estilos.etiquetaTexto, { color: etiqueta.cor }]}>
                  {dados.fase === 'pico' ? 'Exato' : dados.fase === 'fim' ? 'Último dias' : 'Em curso'}
                </Text>
              </View>
            </View>
          </>
        )}
      </View>
    </View>
  )

  if (!aoTocar) return <View style={estilos.cartao}>{conteudo}</View>

  return (
    <TouchableOpacity
      style={estilos.cartao}
      activeOpacity={0.85}
      onPress={() => aoTocar(dados.chave)}
      accessibilityRole="button"
      accessibilityLabel={`${dados.titulo}. ${dados.tecnico}. ${dados.quando}`}
    >
      {conteudo}
    </TouchableOpacity>
  )
}

const estilos = StyleSheet.create({
  cartao: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
  },
  linha: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'flex-start',
  },
  planeta: {
    flexShrink: 0,
    position: 'relative',
  },
  disco: {
    backgroundColor: '#E8E4F5',
  },
  selo: {
    position: 'absolute',
    bottom: -3,
    right: -4,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 3,
    borderRadius: 10,
    backgroundColor: '#5B4BC4',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  seloTenso: {
    backgroundColor: '#C0392B',
  },
  seloTexto: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 13,
  },
  corpo: {
    flex: 1,
    minWidth: 0,
  },
  titulo: {
    // ⚠️ 17px: é o título de uma leitura, não um rótulo de lista.
    fontSize: 17,
    fontWeight: '700',
    color: '#221C4A',
    lineHeight: 22,
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  tituloCurto: {
    fontSize: 15,
    fontWeight: '700',
    color: '#221C4A',
    lineHeight: 20,
  },
  previa: {
    ...T.corpoMenor,
    color: '#4A4763',
    lineHeight: 21,
    marginBottom: 9,
  },
  rodape: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#EDEAF7',
  },
  tecnico: {
    fontSize: 14,
    color: '#55527A',
    fontWeight: '500',
    flexShrink: 1,
  },
  quando: {
    fontSize: 14,
    color: '#6E6A86',
  },
  metaCurta: {
    fontSize: 14,
    color: '#6E6A86',
    marginTop: 2,
  },
  etiqueta: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  etiquetaTexto: {
    // ⚠️ 14px também aqui: o piso vale para etiqueta que se lê, e "Em curso"
    // é informação, não marcador de categoria.
    fontSize: 14,
    fontWeight: '700',
  },
})
