import type { HttpContext } from '@adonisjs/core/http'
import { COOKIE_CONSENTIMENTO } from '#config/analytics'

/** Cookie que lembra que o visitante já respondeu o aviso (partials/aviso_cookies.edge) */
export const COOKIE_AVISO = 'aviso_cookies'

const OPCOES = { maxAge: '365 days', httpOnly: true, sameSite: 'lax' } as const

export default class CookiesController {
  /**
   * Resposta do aviso de cookies. Só com cookies essenciais é um "Entendi";
   * com Google Analytics ou Pixel ligados, o visitante escolhe "Aceitar" ou
   * "Recusar" (campo `escolha`). Sem JS o formulário volta para a mesma
   * página; com JS (resources/js/lgpd.js) a resposta é vazia.
   */
  async dispensar({ request, response }: HttpContext) {
    response.plainCookie(COOKIE_AVISO, '1', OPCOES)
    const escolha = request.input('escolha')
    if (escolha === 'aceito' || escolha === 'recusado') {
      response.plainCookie(COOKIE_CONSENTIMENTO, escolha, OPCOES)
    }
    if (request.ajax()) return response.noContent()
    return response.redirect().back()
  }

  /** "Preferências de cookies" no rodapé: esquece a escolha e mostra o aviso de novo */
  async redefinir({ response }: HttpContext) {
    response.clearCookie(COOKIE_AVISO)
    response.clearCookie(COOKIE_CONSENTIMENTO)
    return response.redirect().back()
  }
}
