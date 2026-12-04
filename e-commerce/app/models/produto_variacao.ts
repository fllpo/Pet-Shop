import { DateTime } from 'luxon'
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Produto, { urlImagemProduto } from '#models/produto'

const numero = {
  consume: (v: string | number | null) => (v === null || v === undefined ? null : Number(v)),
}

/**
 * Uma combinação vendável de um produto (ex.: Finotrato Gold, Filhote, 15 kg).
 * Tem preço e estoque próprios.
 */
export default class ProdutoVariacao extends BaseModel {
  static table = 'produto_variacoes'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare produtoId: string

  @column()
  declare sku: string | null

  @column({ prepare: (v: Record<string, string>) => JSON.stringify(v ?? {}) })
  declare atributos: Record<string, string>

  /** Preço à vista / Pix */
  @column(numero)
  declare preco: number

  /** Preço no cartão (vazio = mesmo preço) */
  @column(numero)
  declare precoCartao: number | null

  /** Preço "de", mostrado riscado quando há promoção */
  @column(numero)
  declare precoAntigo: number | null

  @column()
  declare estoque: number

  @column()
  declare imagem: string | null

  @column()
  declare ativo: boolean

  @column()
  declare ordem: number

  @belongsTo(() => Produto)
  declare produto: BelongsTo<typeof Produto>

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  /**
   * "Filhote / 15 kg". O jsonb não guarda a ordem das chaves, então segue a
   * ordem das opções do produto quando ele estiver carregado.
   */
  get descricao() {
    const atributos = this.atributos ?? {}
    const ordem: string[] = this.$preloaded.produto
      ? (this.$preloaded.produto as Produto).opcoes
      : Object.keys(atributos)
    return ordem
      .map((opcao) => atributos[opcao])
      .filter(Boolean)
      .join(' / ')
  }

  get precoNoCartao() {
    return this.precoCartao ?? this.preco
  }

  get descontoPercentual() {
    if (!this.precoAntigo || this.precoAntigo <= this.preco) return null
    return Math.round((1 - this.preco / this.precoAntigo) * 100)
  }

  get imagemUrl() {
    return this.imagem ? urlImagemProduto(this.imagem) : null
  }
}
