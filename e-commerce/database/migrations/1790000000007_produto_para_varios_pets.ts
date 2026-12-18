import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Um produto pode servir para mais de um pet (comedouro, caixa de transporte,
 * antipulgas de cães e gatos). A coluna `pet` vira a lista `pets` (jsonb):
 *   []                  não é de um pet específico (ex.: isca raticida)
 *   ["caes"]            só cães
 *   ["caes", "gatos"]   aparece em Cães e em Gatos
 */
export default class extends BaseSchema {
  protected tableName = 'produtos'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.jsonb('pets').notNullable().defaultTo('[]')
    })
    this.defer(async (db) => {
      await db.rawQuery(
        `UPDATE produtos SET pets = jsonb_build_array(pet) WHERE pet IS NOT NULL AND pet <> ''`
      )
    })
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('pet')
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('pet', 20).nullable()
    })
    this.defer(async (db) => {
      await db.rawQuery(`UPDATE produtos SET pet = pets->>0`)
    })
    this.schema.alterTable(this.tableName, (table) => {
      table.dropColumn('pets')
    })
  }
}
