import type { HttpContext } from '@adonisjs/core/http'
import env from '#start/env'
import loja from '#config/loja'
import Produto from '#models/produto'
import { itensParaPosts } from '#services/posts_service'

/** Gerador de posts (feed e story) com os produtos do catálogo */
export default class PostsController {
  async index({ view }: HttpContext) {
    const produtos = await Produto.query().preload('variacoes').preload('categoria').orderBy('nome')
    const itens = itensParaPosts(produtos)
    const categorias = [...new Set(itens.map((i) => i.categoria).filter(Boolean))].sort()

    // Rodapé dos posts: dados da loja (dá para mudar na página)
    const site = env.get('LOJA_SITE') || new URL(env.get('APP_URL')).host
    return view.render('pages/admin/posts', {
      dados: {
        itens,
        loja: { wpp: loja.whatsappFormatado, site, end: loja.endereco },
      },
      categorias,
    })
  }
}
