import { PETS } from '#constants/catalogo'
import type Produto from '#models/produto'

/** Uma informação do produto mostrada como etiqueta no post (ex.: Fase: Adulto) */
export type InfoPost = { nome: string; valor: string }

/**
 * Dados de um post de rede social montados a partir de uma variação do
 * catálogo (página /admin/posts, resources/js/gerador_posts.js).
 *
 * As informações vêm separadas por importância:
 *   medida   peso, tamanho ou volume: vai num selo grande ao lado do preço
 *   infos    fase, sabor, tipo, cor e o resto, nessa ordem: viram etiquetas
 *   para     os pets ("cães e gatos")
 */
export type ItemPost = {
  id: string
  produtoId: string
  nome: string
  marca: string
  medida: string
  infos: InfoPost[]
  para: string
  preco: string
  antigo: string
  selo: string
  imagem: string | null
  categoria: string
  estoque: number
  oferta: boolean
  visivel: boolean
}

/** Opções que dizem "quanto vem": a mais importante vira o selo do preço */
export const MEDIDAS = ['Peso', 'Tamanho', 'Volume', 'Quantidade', 'Unidades']

/** Ordem das etiquetas: o que mais decide a compra primeiro */
export const PRIORIDADE_INFOS = ['Fase', 'Idade', 'Sabor', 'Tipo', 'Linha', 'Cor', 'Modelo']

/** 170 -> "170,00" (o gerador formata com R$) */
const emReais = (n: number | null | undefined) =>
  n === null || n === undefined ? '' : n.toFixed(2).replace('.', ',')

/** "15 kg" fica como está; "P" vira "Tamanho P" para não ficar solto no post */
export function textoMedida(nome: string, valor: string) {
  return /^\d/.test(valor.trim()) ? valor.trim() : `${nome} ${valor.trim()}`
}

const posicao = (nome: string) => {
  const i = PRIORIDADE_INFOS.indexOf(nome)
  return i === -1 ? PRIORIDADE_INFOS.length : i
}

export function itensParaPosts(produtos: Produto[]): ItemPost[] {
  const itens: ItemPost[] = []
  for (const produto of produtos) {
    // "Ração Golden" já diz Golden: a marca não se repete no post
    const marca =
      produto.marca && !produto.nome.toLowerCase().includes(produto.marca.toLowerCase())
        ? produto.marca
        : ''
    const para = produto.pets
      .map((pet) => PETS[pet]?.nome.toLowerCase())
      .filter(Boolean)
      .join(' e ')

    for (const variacao of produto.variacoes) {
      // Opções da variação e informações fixas do produto, sem repetir
      const campos = new Map<string, string>()
      for (const opcao of produto.opcoes) {
        const v = variacao.atributos[opcao]
        if (v && v !== '-') campos.set(opcao, v)
      }
      for (const [nome, v] of Object.entries(produto.detalhes ?? {})) {
        if (v && !campos.has(nome)) campos.set(nome, v)
      }

      const nomeMedida = MEDIDAS.find((m) => campos.has(m))
      const medida = nomeMedida ? textoMedida(nomeMedida, campos.get(nomeMedida)!) : ''
      const infos = [...campos.entries()]
        .filter(([nome]) => nome !== nomeMedida)
        .sort(([a], [b]) => posicao(a) - posicao(b))
        .map(([nome, v]) => ({ nome, valor: v }))

      const oferta = !!variacao.precoAntigo && variacao.precoAntigo > variacao.preco
      // Só fotos do próprio site: imagem de outro domínio "suja" o canvas e o PNG não sai
      const foto = variacao.imagem ?? produto.imagem
      const imagem =
        foto && !/^https?:\/\//.test(foto)
          ? variacao.imagem
            ? variacao.imagemUrl
            : produto.imagemUrl
          : null

      itens.push({
        id: variacao.id,
        produtoId: produto.id,
        nome: produto.nome,
        marca,
        medida,
        infos,
        para,
        preco: emReais(variacao.preco),
        antigo: oferta ? emReais(variacao.precoAntigo) : '',
        selo: oferta ? 'PROMOÇÃO' : 'DESTAQUE DA LOJA',
        imagem,
        categoria: produto.categoria?.nome ?? '',
        estoque: variacao.estoque,
        oferta,
        visivel: produto.ativo && variacao.ativo,
      })
    }
  }
  return itens
}
