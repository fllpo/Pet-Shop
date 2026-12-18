import type { HttpContext } from '@adonisjs/core/http'
import Usuario from '#models/usuario'

/** Liga e desliga os e-mails de lembrete (carrinho abandonado, recompra) */
export default class LembretesController {
  /** Link de um clique no rodapé do e-mail: assinado, funciona sem login */
  async sair({ params, request, view, response }: HttpContext) {
    if (!request.hasValidSignature('lembretes')) {
      return response.status(404).send(await view.render('pages/errors/not_found'))
    }
    const usuario = await Usuario.find(params.id)
    if (usuario && usuario.receberLembretes) {
      usuario.receberLembretes = false
      await usuario.save()
    }
    return view.render('pages/loja/lembretes_desligados')
  }

  /** Opção em Minha conta */
  async atualizar({ auth, request, session, response }: HttpContext) {
    const usuario = auth.user!
    usuario.receberLembretes = Boolean(request.input('receberLembretes'))
    await usuario.save()
    session.flash(
      'sucesso',
      usuario.receberLembretes ? 'Lembretes ligados.' : 'Pronto, não enviaremos mais lembretes.'
    )
    return response.redirect().toRoute('conta.perfil')
  }
}
