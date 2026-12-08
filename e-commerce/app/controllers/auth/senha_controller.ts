import type { HttpContext } from '@adonisjs/core/http'
import { SenhaService, ErroSenha, VALIDADE_LINK_MINUTOS } from '#services/senha_service'
import { esqueciSenhaValidator, redefinirSenhaValidator } from '#validators/usuario'
import { limites, mensagemLimite, ThrottleException } from '#utils/limites'

/** Esqueci minha senha → e-mail com link → nova senha */
export default class SenhaController {
  private senhas = new SenhaService()

  async esqueci({ view }: HttpContext) {
    return view.render('pages/auth/esqueci_senha')
  }

  async enviar({ request, session, response }: HttpContext) {
    const { email } = await request.validateUsing(esqueciSenhaValidator)
    try {
      await limites.esqueciSenha(request.ip())
    } catch (erro) {
      if (!(erro instanceof ThrottleException)) throw erro
      session.flash('erro', mensagemLimite(erro))
      return response.redirect().toRoute('auth.esqueci')
    }
    await this.senhas.solicitar(email)
    // Mesma mensagem com ou sem conta: não revela quais e-mails estão cadastrados
    session.flash(
      'sucesso',
      `Se houver uma conta com ${email}, enviamos um link para criar uma nova senha. Ele vale por ${VALIDADE_LINK_MINUTOS} minutos.`
    )
    return response.redirect().toRoute('auth.entrar')
  }

  async redefinir({ params, view, session, response }: HttpContext) {
    const usuario = await this.senhas.validar(params.token)
    if (!usuario) {
      session.flash('erro', 'Este link expirou ou já foi usado. Peça um novo.')
      return response.redirect().toRoute('auth.esqueci')
    }
    return view.render('pages/auth/redefinir_senha', { token: params.token, email: usuario.email })
  }

  async atualizar({ params, request, session, response }: HttpContext) {
    const { senha } = await request.validateUsing(redefinirSenhaValidator)
    try {
      await this.senhas.redefinir(params.token, senha)
    } catch (erro) {
      if (!(erro instanceof ErroSenha)) throw erro
      session.flash('erro', erro.message)
      return response.redirect().toRoute('auth.esqueci')
    }
    session.flash('sucesso', 'Senha alterada. Entre com a nova senha.')
    return response.redirect().toRoute('auth.entrar')
  }
}
