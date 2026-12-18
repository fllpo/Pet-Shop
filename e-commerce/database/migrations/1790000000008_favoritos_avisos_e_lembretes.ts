import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Recursos para vender mais:
 *   favoritos          produtos salvos pelo cliente
 *   avisos_estoque     "Avise-me quando chegar" (a linha é apagada depois do aviso)
 *   carrinhos          cópia do carrinho de quem está logado, para o lembrete de
 *                      carrinho abandonado e para recuperar o carrinho pelo e-mail
 *   pedidos.lembrete_recompra_em   quando o "sua ração deve estar acabando" saiu
 *   usuarios.receber_lembretes     o cliente pode desligar esses e-mails
 *
 * pg_trgm e unaccent deixam a busca tolerante a acentos e erros de digitação.
 * As duas extensões são "trusted" no Postgres 13+: o dono do banco pode criá-las.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm')
    this.schema.raw('CREATE EXTENSION IF NOT EXISTS unaccent')

    this.schema.createTable('favoritos', (table) => {
      table
        .uuid('usuario_id')
        .notNullable()
        .references('id')
        .inTable('usuarios')
        .onDelete('CASCADE')
      table
        .uuid('produto_id')
        .notNullable()
        .references('id')
        .inTable('produtos')
        .onDelete('CASCADE')
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.primary(['usuario_id', 'produto_id'])
    })

    this.schema.createTable('avisos_estoque', (table) => {
      table.increments('id')
      table
        .uuid('variacao_id')
        .notNullable()
        .references('id')
        .inTable('produto_variacoes')
        .onDelete('CASCADE')
      table.string('email', 254).notNullable()
      table.uuid('usuario_id').nullable().references('id').inTable('usuarios').onDelete('CASCADE')
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.unique(['variacao_id', 'email'])
    })

    this.schema.createTable('carrinhos', (table) => {
      table.uuid('usuario_id').primary().references('id').inTable('usuarios').onDelete('CASCADE')
      table.jsonb('itens').notNullable().defaultTo('[]')
      table.timestamp('atualizado_em', { useTz: true }).notNullable().defaultTo(this.now())
      table.timestamp('lembrete_enviado_em', { useTz: true }).nullable()
    })

    this.schema.alterTable('pedidos', (table) => {
      table.timestamp('lembrete_recompra_em', { useTz: true }).nullable()
    })
    this.schema.alterTable('usuarios', (table) => {
      table.boolean('receber_lembretes').notNullable().defaultTo(true)
    })
  }

  async down() {
    this.schema.alterTable('usuarios', (table) => table.dropColumn('receber_lembretes'))
    this.schema.alterTable('pedidos', (table) => table.dropColumn('lembrete_recompra_em'))
    this.schema.dropTable('carrinhos')
    this.schema.dropTable('avisos_estoque')
    this.schema.dropTable('favoritos')
  }
}
