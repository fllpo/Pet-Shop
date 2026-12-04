import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * Tira a palavra "Comum" dos nomes (e slugs) das rações:
 * "Ração Tuko Comum" -> "Ração Tuko", racao-tuko-comum-caes -> racao-tuko-caes.
 *
 * O slug só muda quando o novo ainda não está em uso. Pedidos antigos
 * guardam o nome da época da compra e não são alterados.
 */
export default class extends BaseSchema {
  async up() {
    this.defer(async (db) => {
      const racoes = await db
        .from('produtos')
        .join('categorias', 'categorias.id', 'produtos.categoria_id')
        .where('categorias.slug', 'racao')
        .whereRaw(`produtos.nome ~* '\\mcomum\\M'`)
        .select('produtos.id', 'produtos.nome', 'produtos.slug')

      for (const racao of racoes) {
        const nome = racao.nome
          .replace(/\s*\bcomum\b/gi, '')
          .replace(/\s+/g, ' ')
          .trim()
        const slug = racao.slug.replace(/-?\bcomum\b/g, '').replace(/-+/g, '-')

        const slugEmUso = await db
          .from('produtos')
          .where('slug', slug)
          .whereNot('id', racao.id)
          .first()

        await db
          .from('produtos')
          .where('id', racao.id)
          .update({ nome, ...(slugEmUso ? {} : { slug }), updated_at: new Date() })
      }
    })
  }

  async down() {
    // Não há como saber quais produtos tinham "Comum" no nome
  }
}
