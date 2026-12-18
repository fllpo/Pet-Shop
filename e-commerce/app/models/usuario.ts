import { DateTime } from 'luxon'
import { compose } from '@adonisjs/core/helpers'
import { BaseModel, column, hasMany } from '@adonisjs/lucid/orm'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import hash from '@adonisjs/core/services/hash'
import Endereco from '#models/endereco'
import Pedido from '#models/pedido'
import type { HasMany } from '@adonisjs/lucid/types/relations'

const AuthFinder = withAuthFinder(() => hash.use('scrypt'), {
  uids: ['email'],
  passwordColumnName: 'senha',
})

export default class Usuario extends compose(BaseModel, AuthFinder) {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare nome: string

  /** Pode faltar em contas criadas pelo Google; o checkout pede e grava */
  @column()
  declare telefone: string | null

  @column()
  declare email: string

  @column({ serializeAs: null })
  declare senha: string

  @hasMany(() => Endereco)
  declare enderecos: HasMany<typeof Endereco>

  @hasMany(() => Pedido)
  declare pedidos: HasMany<typeof Pedido>

  /** Id da conta Google vinculada (login com Google), ou null */
  @column({ serializeAs: null })
  declare googleId: string | null

  @column()
  declare isAdmin: boolean

  @column()
  declare fotoPerfil: string | null

  /** Preenchido quando o cliente exclui a conta e ela é anonimizada (conta_service) */
  @column.dateTime()
  declare excluidoEm: DateTime | null

  /** Carrinho abandonado e lembrete de recompra (desligável pelo cliente) */
  @column()
  declare receberLembretes: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  get primeiroNome() {
    return (this.nome ?? '').trim().split(' ')[0]
  }

  get fotoUrl() {
    return this.fotoPerfil ? `/images/uploads/usuarios/${this.fotoPerfil}` : null
  }
}
