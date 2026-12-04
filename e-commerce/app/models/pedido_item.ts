import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Pedido from '#models/pedido'
import Produto, { urlImagemProduto } from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'

const numero = { consume: (v: string | number) => Number(v) }

/**
 * Item de um pedido. Guarda uma cópia (snapshot) de nome, variação, imagem e
 * preço no momento da compra: o pedido não muda se o produto for editado.
 */
export default class PedidoItem extends BaseModel {
  static table = 'pedido_itens'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare pedidoId: string

  @column()
  declare produtoId: string | null

  @column()
  declare variacaoId: string | null

  @column()
  declare produtoNome: string

  @column()
  declare produtoMarca: string | null

  @column()
  declare variacaoDescricao: string | null

  @column()
  declare produtoImagem: string | null

  @column(numero)
  declare precoUnitario: number

  @column()
  declare quantidade: number

  @column(numero)
  declare subtotal: number

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Pedido)
  declare pedido: BelongsTo<typeof Pedido>

  @belongsTo(() => Produto)
  declare produto: BelongsTo<typeof Produto>

  @belongsTo(() => ProdutoVariacao, { foreignKey: 'variacaoId' })
  declare variacao: BelongsTo<typeof ProdutoVariacao>

  get imagemUrl() {
    return urlImagemProduto(this.produtoImagem)
  }
}
