import { DateTime } from 'luxon'
import { BaseModel, belongsTo, column, computed, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Categoria from '#models/categoria'
import ProdutoVariacao from '#models/produto_variacao'
import { PETS, type Pet } from '#constants/catalogo'

/**
 * Produto "pai": o que o cliente vê como um item do catálogo.
 * Preço e estoque ficam nas variações (mesmo um produto simples tem uma).
 *
 * `opcoes` lista as opções que diferenciam as variações, na ordem de exibição.
 *   Ração:   ["Fase", "Peso"]        -> variação { Fase: "Filhote", Peso: "15 kg" }
 *   Coleira: ["Tamanho", "Cor"]      -> variação { Tamanho: "M", Cor: "Azul" }
 *   Simples: []                      -> uma variação sem atributos
 *
 * `detalhes` guarda informações fixas mostradas na página: { Sabor: "Carne" }.
 */
export default class Produto extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare nome: string

  @column()
  declare slug: string

  @column()
  declare marca: string | null

  @column()
  declare categoriaId: number | null

  /** Pets atendidos: [] quando não é de um pet específico; ["caes","gatos"] aparece nos dois */
  @column({ prepare: (v: Pet[]) => JSON.stringify(v ?? []) })
  declare pets: Pet[]

  @column()
  declare descricao: string | null

  @column()
  declare imagem: string | null

  @column({ prepare: (v: string[]) => JSON.stringify(v ?? []) })
  declare opcoes: string[]

  @column({ prepare: (v: Record<string, string>) => JSON.stringify(v ?? {}) })
  declare detalhes: Record<string, string>

  @column()
  declare ativo: boolean

  @column()
  declare destaque: boolean

  @belongsTo(() => Categoria)
  declare categoria: BelongsTo<typeof Categoria>

  @hasMany(() => ProdutoVariacao, { onQuery: (q) => q.orderBy('ordem').orderBy('created_at') })
  declare variacoes: HasMany<typeof ProdutoVariacao>

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  /** "Cães e Gatos" (null se não for de um pet específico) */
  get petsNome() {
    const nomes = (this.pets ?? []).map((pet) => PETS[pet]?.nome).filter(Boolean)
    if (!nomes.length) return null
    return nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`
  }

  /** Variações visíveis na loja (requer `variacoes` carregado) */
  get variacoesAtivas() {
    return (this.variacoes ?? []).filter((v) => v.ativo)
  }

  /** Variação mais barata com estoque (ou a mais barata, se tudo esgotado) */
  @computed()
  get variacaoPrincipal(): ProdutoVariacao | null {
    const ativas = this.variacoesAtivas
    if (!ativas.length) return null
    const porPreco = [...ativas].sort((a, b) => a.preco - b.preco)
    return porPreco.find((v) => v.estoque > 0) ?? porPreco[0]
  }

  /** Há mais de um preço entre as variações? Usado para mostrar "a partir de" */
  get temFaixaDePreco() {
    return new Set(this.variacoesAtivas.map((v) => v.preco)).size > 1
  }

  get estoqueTotal() {
    return (this.variacoes ?? []).reduce((total, v) => total + v.estoque, 0)
  }

  get imagemUrl() {
    return urlImagemProduto(this.imagem)
  }

  /**
   * Uma entrada por foto diferente entre as variações visíveis, na ordem delas.
   * `variacaoId` é a variação que a foto abre (a primeira com estoque) e
   * `rotulo` são os valores, só das opções que mudam entre as variações, que
   * todas as variações da foto têm em comum ("Lavanda", não "120 ml · Lavanda"),
   * ou null se não houver.
   */
  get fotosDasVariacoes(): FotoDeVariacao[] {
    const ativas = this.variacoesAtivas
    const porFoto = new Map<string, ProdutoVariacao[]>()
    for (const v of ativas) {
      if (!v.imagemUrl) continue
      porFoto.set(v.imagemUrl, [...(porFoto.get(v.imagemUrl) ?? []), v])
    }
    const queMudam = this.opcoes.filter((o) => new Set(ativas.map((v) => v.atributos[o])).size > 1)
    return [...porFoto].map(([url, variacoes]) => ({
      url,
      variacaoId: (variacoes.find((v) => v.estoque > 0) ?? variacoes[0]).id,
      rotulo:
        queMudam
          .map((opcao) => variacoes[0].atributos[opcao])
          .filter((valor, i) => valor && variacoes.every((v) => v.atributos[queMudam[i]] === valor))
          .join(' · ') || null,
    }))
  }

  /** Carrossel do cartão: só com duas ou mais fotos de variação (senão, a foto de sempre) */
  get fotosDoCartao(): FotoDeVariacao[] {
    const fotos = this.fotosDasVariacoes
    return fotos.length > 1 ? fotos : []
  }

  /** Resumo das opções para o cartão: "2 fases, 3 pesos" ou o atributo único */
  get resumoOpcoes() {
    const ativas = this.variacoesAtivas
    if (!this.opcoes.length || ativas.length <= 1) {
      const unica = ativas[0]
      return unica
        ? this.opcoes
            .map((o) => unica.atributos[o])
            .filter(Boolean)
            .join(' · ') || null
        : null
    }
    return this.opcoes
      .map((opcao) => {
        const total = new Set(ativas.map((v) => v.atributos[opcao])).size
        return total > 1 ? `${total} opções de ${opcao.toLowerCase()}` : ativas[0].atributos[opcao]
      })
      .join(' · ')
  }
}

export type FotoDeVariacao = { url: string; variacaoId: string | null; rotulo: string | null }

export function urlImagemProduto(imagem: string | null | undefined) {
  if (!imagem) return '/images/mascote.svg'
  if (/^https?:\/\//.test(imagem)) return imagem
  return `/images/uploads/produtos/${imagem}`
}
