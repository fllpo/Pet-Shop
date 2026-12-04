import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Formas de pagamento passam a ser ligadas/desligadas no painel
 * (Configurações da loja). O cartão começa desligado.
 */
export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      await db.rawQuery(
        `INSERT INTO configuracoes (chave, valor) VALUES (?, ?::jsonb) ON CONFLICT (chave) DO NOTHING`,
        ['formas_pagamento_desativadas', JSON.stringify(['cartao'])]
      )
    })
  }

  async down() {
    this.defer(async (db) => {
      await db.from('configuracoes').where('chave', 'formas_pagamento_desativadas').delete()
    })
  }
}
