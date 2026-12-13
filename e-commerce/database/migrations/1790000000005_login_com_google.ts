import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Login com Google: guarda o id da conta Google (o "sub", que nunca muda) e
 * deixa o telefone opcional, porque o Google não informa telefone. O checkout
 * continua pedindo o WhatsApp e grava no perfil.
 */
export default class extends BaseSchema {
  protected tableName = 'usuarios'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('google_id', 255).nullable().unique()
      table.string('telefone', 15).nullable().alter()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('google_id')
    })
    // Só volta a ser obrigatório se nenhuma conta ficou sem telefone
    this.defer(async (db) => {
      await db.from(this.tableName).whereNull('telefone').update({ telefone: '' })
    })
    this.schema.alterTable(this.tableName, (table) => {
      table.string('telefone', 15).notNullable().alter()
    })
  }
}
