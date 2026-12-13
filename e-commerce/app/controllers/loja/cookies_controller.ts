import type { HttpContext } from '@adonisjs/core/http'

/** Cookie que lembra que o visitante já viu o aviso (partials/aviso_cookies.edge) */
export const COOKIE_AVISO = 'aviso_cookies'

export default class CookiesController {
  /**
   * "Entendi" no aviso de cookies. Sem JS o formulário volta para a mesma
   * página; com JS (resources/js/aviso_cookies.js) a resposta é vazia e o aviso
   * só some da tela.
   */
  async dispensar({ request, response }: HttpContext) {
    response.plainCookie(COOKIE_AVISO, '1', { maxAge: '365 days', httpOnly: true, sameSite: 'lax' })
    if (request.ajax()) return response.noContent()
    return response.redirect().back()
  }
}
