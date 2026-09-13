import { DateTime } from 'luxon'
import { BaseModel, column } from '@adonisjs/lucid/orm'

export default class Endereco extends BaseModel {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare usuarioId: string

  @column()
  declare cep: string

  @column()
  declare logradouro: string

  @column()
  declare numero: string

  @column()
  declare bairro: string

  @column()
  declare cidade: string | null

  @column()
  declare estado: string | null

  @column()
  declare complemento: string | null

  @column()
  declare ativo: boolean

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime
}
