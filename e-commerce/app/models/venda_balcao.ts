import { DateTime } from 'luxon'
import { BaseModel, belongsTo, column, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Usuario from '#models/usuario'
import VendaBalcaoItem from '#models/venda_balcao_item'
import { FORMAS_BALCAO, type FormaBalcao } from '#constants/catalogo'

const numero = { consume: (v: string | number) => Number(v) }

/** Venda feita na loja física (/admin/balcao). Dá baixa no estoque do site. */
export default class VendaBalcao extends BaseModel {
  static table = 'vendas_balcao'

  @column({ isPrimary: true })
  declare id: string

  /** Número sequencial (B12) */
  @column()
  declare numero: number

  /** Quem registrou a venda */
  @column()
  declare usuarioId: string | null

  @column()
  declare formaPagamento: FormaBalcao

  @column(numero)
  declare total: number

  @column()
  declare observacao: string | null

  @column.dateTime()
  declare canceladaEm: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @hasMany(() => VendaBalcaoItem, { foreignKey: 'vendaId' })
  declare itens: HasMany<typeof VendaBalcaoItem>

  @belongsTo(() => Usuario)
  declare usuario: BelongsTo<typeof Usuario>

  get pagamentoNome() {
    return FORMAS_BALCAO[this.formaPagamento]?.nome ?? this.formaPagamento
  }

  get totalItens() {
    return (this.itens ?? []).reduce((total, item) => total + item.quantidade, 0)
  }
}
