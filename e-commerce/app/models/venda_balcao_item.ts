import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import VendaBalcao from '#models/venda_balcao'
import ProdutoVariacao from '#models/produto_variacao'

const numero = { consume: (v: string | number) => Number(v) }

/** Item de uma venda no balcão, com nome e preço do momento da venda */
export default class VendaBalcaoItem extends BaseModel {
  static table = 'venda_balcao_itens'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare vendaId: string

  @column()
  declare variacaoId: string | null

  @column()
  declare produtoNome: string

  @column()
  declare variacaoDescricao: string | null

  @column(numero)
  declare precoUnitario: number

  @column()
  declare quantidade: number

  @column(numero)
  declare subtotal: number

  /** Quanto faltou no estoque do site na hora da venda (o estoque ficou em 0) */
  @column()
  declare faltouNoEstoque: number

  @belongsTo(() => VendaBalcao, { foreignKey: 'vendaId' })
  declare venda: BelongsTo<typeof VendaBalcao>

  @belongsTo(() => ProdutoVariacao, { foreignKey: 'variacaoId' })
  declare variacao: BelongsTo<typeof ProdutoVariacao>
}
