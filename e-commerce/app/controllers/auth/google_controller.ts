import type { HttpContext } from '@adonisjs/core/http'
import { googleConfigurado } from '#config/ally'
import { ContaGoogleService, ErroContaGoogle } from '#services/conta_google_service'
import { EmailService } from '#services/email_service'

export default class GoogleController {
  private contas = new ContaGoogleService()
  private emails = new EmailService()

  /** Manda para a tela de escolha de conta do Google (o ally grava o `state` num cookie) */
  async redirecionar({ ally, session, response }: HttpContext) {
    if (!googleConfigurado()) {
      session.flash('erro', 'O login com Google não está disponível no momento.')
      return response.redirect().toRoute('auth.entrar')
    }
    return ally.use('google').redirect()
  }

  /** O Google volta aqui com ?code=...&state=... */
  async retorno({ ally, auth, session, response }: HttpContext) {
    const falhar = (mensagem: string) => {
      session.flash('erro', mensagem)
      return response.redirect().toRoute('auth.entrar')
    }
    if (!googleConfigurado()) return falhar('O login com Google não está disponível no momento.')

    const google = ally.use('google')
    if (google.accessDenied()) {
      session.flash('info', 'Login com Google cancelado.')
      return response.redirect().toRoute('auth.entrar')
    }
    // `state` diferente do cookie: link forjado ou aberto em outro navegador
    if (google.stateMisMatch()) return falhar('O login com Google expirou. Tente de novo.')
    if (google.hasError()) return falhar('O Google não autorizou o login. Tente de novo.')

    let perfil
    try {
      perfil = await google.user()
    } catch {
      return falhar('Não foi possível falar com o Google. Tente de novo.')
    }

    try {
      const { usuario, novo } = await this.contas.entrar({
        id: String(perfil.id ?? ''),
        email: perfil.email ?? null,
        nome: perfil.name ?? null,
        emailVerificado: perfil.emailVerificationState === 'verified',
      })
      await auth.use('web').login(usuario)
      session.regenerate()
      if (novo) void this.emails.boasVindas(usuario)

      session.flash(
        'sucesso',
        novo
          ? `Conta criada. Boas-vindas, ${usuario.primeiroNome}!`
          : `Olá, ${usuario.primeiroNome}!`
      )
      return response.redirect().toPath(usuario.isAdmin ? '/admin/pedidos' : '/')
    } catch (erro) {
      if (!(erro instanceof ErroContaGoogle)) throw erro
      return falhar(erro.message)
    }
  }
}
