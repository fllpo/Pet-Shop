import type { HttpContext } from '@adonisjs/core/http'
import vine from '@vinejs/vine'
import { AvisoEstoqueService, ErroAviso } from '#services/aviso_estoque_service'
import { limites, mensagemLimite, ThrottleException } from '#utils/limites'

const aviseMeValidator = vine.compile(
  vine.object({
    variacaoId: vine.string().uuid(),
    email: vine.string().trim().email().maxLength(254),
  })
)

/** "Avise-me quando chegar" na página do produto esgotado */
export default class AvisosController {
  private avisos = new AvisoEstoqueService()

  async store({ request, response, session, auth }: HttpContext) {
    const dados = await request.validateUsing(aviseMeValidator)
    try {
      await limites.aviseMe(request.ip())
      await this.avisos.registrar(dados.variacaoId, dados.email, auth.user?.id ?? null)
      session.flash('sucesso', 'Combinado! Avisamos por e-mail assim que chegar.')
    } catch (error) {
      if (error instanceof ThrottleException) session.flash('erro', mensagemLimite(error))
      else if (error instanceof ErroAviso) session.flash('erro', error.message)
      else throw error
    }
    return response.redirect().back()
  }
}
