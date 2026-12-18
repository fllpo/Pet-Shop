import type { HttpContext } from '@adonisjs/core/http'
import { VitrineService } from '#services/vitrine_service'

export default class VitrineController {
  private vitrine = new VitrineService()

  /** /feeds/produtos.xml: Google Merchant Center e catálogo da Meta */
  async feed({ response }: HttpContext) {
    response.header('Content-Type', 'application/xml; charset=utf-8')
    response.header('Cache-Control', 'public, max-age=900')
    return this.vitrine.feedProdutos()
  }

  /** /og/<foto>.jpg: foto da prévia ao compartilhar o link */
  async foto({ params, response }: HttpContext) {
    const caminho = await this.vitrine.fotoCompartilhar(String(params.arquivo))
    if (!caminho) return response.notFound()
    response.header('Cache-Control', 'public, max-age=604800')
    return response.download(caminho)
  }
}
