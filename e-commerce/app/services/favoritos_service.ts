import db from '@adonisjs/lucid/services/db'

/** Produtos salvos pelo cliente ("Favoritos", em Minha conta) */
export class FavoritosService {
  async ids(usuarioId: string): Promise<string[]> {
    const linhas = await db
      .from('favoritos')
      .where('usuario_id', usuarioId)
      .orderBy('created_at', 'desc')
      .select('produto_id')
    return linhas.map((l) => l.produto_id)
  }

  /** Marca ou desmarca. Devolve se o produto ficou nos favoritos */
  async alternar(usuarioId: string, produtoId: string) {
    const apagados = await db
      .from('favoritos')
      .where({ usuario_id: usuarioId, produto_id: produtoId })
      .delete()
    if (Number(apagados) > 0) return false
    await db
      .table('favoritos')
      .insert({ usuario_id: usuarioId, produto_id: produtoId })
      .onConflict(['usuario_id', 'produto_id'])
      .ignore()
    return true
  }
}
