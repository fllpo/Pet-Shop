import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Variações que apontam para o mesmo arquivo da foto principal (herança da
 * reestruturação do catálogo) passam a não ter foto própria: continuam
 * mostrando a mesma imagem, mas agora trocar a foto principal tem efeito.
 * Só dados; sem `down` (o arquivo é o mesmo, nada se perde).
 */
export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      await db.rawQuery(
        `UPDATE produto_variacoes v SET imagem = NULL
         FROM produtos p
         WHERE v.produto_id = p.id AND v.imagem IS NOT NULL AND v.imagem = p.imagem`
      )
    })
  }

  async down() {}
}
