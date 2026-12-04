import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Deixa o administrador escolher quais seções aparecem na loja:
 *   categorias.visivel      cada categoria pode ser escondida (ex.: Farmácia)
 *   configuracoes           ajustes gerais da loja em chave/valor; aqui guarda
 *                           a lista de pets escondidos (ex.: ["peixes"])
 *
 * A loja não trabalha com Farmácia nem Peixes, então elas já começam escondidas.
 */
export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('categorias', (table) => {
      table.boolean('visivel').notNullable().defaultTo(true)
    })

    this.schema.createTable('configuracoes', (table) => {
      table.string('chave', 60).primary()
      table.jsonb('valor').notNullable()
      table.timestamp('updated_at', { useTz: true }).defaultTo(this.now())
    })

    this.defer(async (db) => {
      await db.from('categorias').where('slug', 'farmacia').update({ visivel: false })
      await db.table('configuracoes').insert({
        chave: 'pets_ocultos',
        valor: JSON.stringify(['peixes']),
      })
    })
  }

  async down() {
    this.schema.dropTable('configuracoes')
    this.schema.alterTable('categorias', (table) => {
      table.dropColumn('visivel')
    })
  }
}
