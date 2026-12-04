import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Links de "esqueci minha senha". Guardamos só o hash SHA-256 do token: quem
 * tiver acesso ao banco não consegue montar um link válido.
 */
export default class extends BaseSchema {
  protected tableName = 'tokens_senha'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id')
      table
        .uuid('usuario_id')
        .notNullable()
        .references('id')
        .inTable('usuarios')
        .onDelete('CASCADE')
      table.string('token_hash', 64).notNullable().unique()
      table.timestamp('expira_em', { useTz: true }).notNullable()
      table.timestamp('usado_em', { useTz: true }).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.index(['usuario_id'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
