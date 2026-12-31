import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Venda no balcão (/admin/balcao): a venda feita na loja física dá baixa no
 * estoque do site, para os dois baterem.
 *   vendas_balcao        uma venda (forma de pagamento, total, quem vendeu)
 *   venda_balcao_itens   os itens, com nome e preço do momento da venda
 * Cancelar a venda devolve o estoque uma única vez (cancelada_em).
 */
export default class extends BaseSchema {
  async up() {
    this.schema.createTable('vendas_balcao', (table) => {
      table.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      table.increments('numero', { primaryKey: false })
      table.uuid('usuario_id').nullable().references('id').inTable('usuarios').onDelete('SET NULL')
      table.string('forma_pagamento', 20).notNullable()
      table.decimal('total', 10, 2).notNullable()
      table.string('observacao', 300).nullable()
      table.timestamp('cancelada_em', { useTz: true }).nullable()
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(this.now())
      table.index(['created_at'])
    })

    this.schema.createTable('venda_balcao_itens', (table) => {
      table.uuid('id').primary().defaultTo(this.raw('gen_random_uuid()'))
      table
        .uuid('venda_id')
        .notNullable()
        .references('id')
        .inTable('vendas_balcao')
        .onDelete('CASCADE')
      table
        .uuid('variacao_id')
        .nullable()
        .references('id')
        .inTable('produto_variacoes')
        .onDelete('SET NULL')
      table.string('produto_nome').notNullable()
      table.string('variacao_descricao').nullable()
      table.decimal('preco_unitario', 10, 2).notNullable()
      table.integer('quantidade').notNullable()
      table.decimal('subtotal', 10, 2).notNullable()
      /** Quanto faltou no estoque do site na hora da venda (o estoque ficou em 0) */
      table.integer('faltou_no_estoque').notNullable().defaultTo(0)
    })
  }

  async down() {
    this.schema.dropTable('venda_balcao_itens')
    this.schema.dropTable('vendas_balcao')
  }
}
