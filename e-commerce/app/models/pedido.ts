import { DateTime } from 'luxon'
import { BaseModel, belongsTo, column, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import PedidoItem from '#models/pedido_item'
import Usuario from '#models/usuario'
import { entregaNoDiaSeguinte } from '#utils/horario_entrega'
import {
  FORMAS_PAGAMENTO,
  STATUS_PEDIDO,
  TIPOS_ENTREGA,
  type FormaPagamento,
  type StatusPedido,
  type TipoEntrega,
} from '#constants/catalogo'

const numero = { consume: (v: string | number) => Number(v) }

export default class Pedido extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  /** Número amigável mostrado ao cliente (#1001) */
  @column()
  declare numero: number

  @column()
  declare usuarioId: string

  @column(numero)
  declare subtotal: number

  @column(numero)
  declare frete: number

  @column(numero)
  declare total: number

  @column()
  declare status: StatusPedido

  @column()
  declare tipoEntrega: TipoEntrega

  @column()
  declare formaPagamento: FormaPagamento

  @column()
  declare pago: boolean

  @column()
  declare enderecoCep: string | null

  @column()
  declare enderecoLogradouro: string | null

  @column()
  declare enderecoNumero: string | null

  @column()
  declare enderecoBairro: string | null

  @column()
  declare enderecoCidade: string | null

  @column()
  declare enderecoEstado: string | null

  @column()
  declare enderecoComplemento: string | null

  /** Observação do cliente */
  @column()
  declare observacoes: string | null

  /** Nota da equipe, visível só no painel */
  @column()
  declare observacaoInterna: string | null

  /** Quando o lembrete de recompra deste pedido foi tratado (enviado ou dispensado) */
  @column.dateTime()
  declare lembreteRecompraEm: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @hasMany(() => PedidoItem)
  declare itens: HasMany<typeof PedidoItem>

  @belongsTo(() => Usuario)
  declare usuario: BelongsTo<typeof Usuario>

  get statusNome() {
    return STATUS_PEDIDO[this.status]?.nome ?? this.status
  }

  get statusIcone() {
    return STATUS_PEDIDO[this.status]?.icone ?? 'i-info'
  }

  get entregaNome() {
    return TIPOS_ENTREGA[this.tipoEntrega]?.nome ?? this.tipoEntrega
  }

  get pagamentoNome() {
    return FORMAS_PAGAMENTO[this.formaPagamento]?.nome ?? this.formaPagamento
  }

  get enderecoCompleto() {
    if (this.tipoEntrega !== 'domicilio' || !this.enderecoLogradouro) return null
    const complemento = this.enderecoComplemento ? `, ${this.enderecoComplemento}` : ''
    return `${this.enderecoLogradouro}, ${this.enderecoNumero}${complemento} - ${this.enderecoBairro}, ${this.enderecoCidade}/${this.enderecoEstado}. CEP ${this.enderecoCep}`
  }

  get totalItens() {
    return (this.itens ?? []).reduce((total, item) => total + item.quantidade, 0)
  }

  /** Entrega pedida depois do limite do dia: sai no dia seguinte */
  get entregaNoDiaSeguinte() {
    return (
      this.tipoEntrega === 'domicilio' && !!this.createdAt && entregaNoDiaSeguinte(this.createdAt)
    )
  }

  get podeSerCancelado() {
    return ['aguardando', 'confirmado'].includes(this.status)
  }
}
