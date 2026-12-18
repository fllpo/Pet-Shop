import type { HttpContext } from '@adonisjs/core/http'
import sharp from 'sharp'
import { BuscaImagensService, ErroBuscaImagens } from '#services/busca_imagens_service'
import { baixarDaWeb, ErroDownload } from '#utils/baixar_da_web'

/** Sugestão de fotos no formulário de produto (resources/js/sugestao_fotos.js) */
export default class ImagensController {
  private busca = new BuscaImagensService()

  async sugestoes({ request, response }: HttpContext) {
    const termo = String(request.input('q', '')).slice(0, 150)
    const googleImagens = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(termo)}`
    if (!this.busca.provedor) {
      return response.json({ configurado: false, fotos: [], googleImagens })
    }
    try {
      const fotos = await this.busca.buscar(termo)
      return response.json({
        configurado: true,
        googleImagens,
        // A miniatura passa pelo próprio site: o CSP só aceita imagens daqui
        fotos: fotos.map((f) => ({
          ...f,
          miniatura: `/admin/imagens/miniatura?url=${encodeURIComponent(f.miniatura)}`,
        })),
      })
    } catch (erro) {
      if (!(erro instanceof ErroBuscaImagens)) throw erro
      return response
        .status(502)
        .json({ configurado: true, erro: erro.message, fotos: [], googleImagens })
    }
  }

  /**
   * Miniatura de uma foto de outro site. Baixa com as proteções de
   * baixar_da_web (sem rede interna, tamanho e tempo limitados) e devolve
   * reconvertida em WebP: o navegador nunca recebe o arquivo original.
   */
  async miniatura({ request, response }: HttpContext) {
    const url = String(request.input('url', ''))
    try {
      const { conteudo } = await baixarDaWeb(url, {
        limiteBytes: 3 * 1024 * 1024,
        tipos: ['image/'],
        tempoMs: 8000,
      })
      const webp = await sharp(conteudo)
        .rotate()
        .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 75 })
        .toBuffer()
      response.header('Content-Type', 'image/webp')
      response.header('Cache-Control', 'private, max-age=86400')
      return response.send(webp)
    } catch (erro) {
      // Link bloqueado, fora do ar, grande demais ou que não é imagem (o sharp recusa)
      if (!(erro instanceof ErroDownload) && !(erro instanceof Error)) throw erro
      return response.notFound()
    }
  }
}
