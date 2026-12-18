import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * "Excluir minha conta": quem já comprou tem os dados pessoais anonimizados (os
 * pedidos ficam pela obrigação legal de guarda) e a conta é marcada aqui, para
 * derrubar qualquer sessão que ainda esteja aberta em outro aparelho.
 */
export default class extends BaseSchema {
  protected tableName = 'usuarios'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.timestamp('excluido_em', { useTz: true }).nullable()
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('excluido_em')
    })
  }
}
