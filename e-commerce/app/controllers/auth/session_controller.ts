import type { HttpContext } from '@adonisjs/core/http'
import { errors as authErrors } from '@adonisjs/auth'
import Usuario from '#models/usuario'
import { loginValidator } from '#validators/usuario'
import { UsuarioService } from '#services/usuario_service'
import { limites, mensagemLimite, type ThrottleException } from '#utils/limites'

export default class SessionController {
  private usuarios = new UsuarioService()

  async create({ view }: HttpContext) {
    return view.render('pages/auth/entrar')
  }

  async store({ request, auth, session, response }: HttpContext) {
    const { email, senha } = await request.validateUsing(loginValidator)

    // Só as tentativas que falham contam para o limite; passou dele, nem confere a senha.
    // O penalize conta a falha e relança o erro de credenciais, tratado aqui.
    let limite: InstanceType<typeof ThrottleException> | null = null
    let usuario: Usuario | null = null
    try {
      ;[limite, usuario] = await limites.login(request.ip(), email).penalize(async () => {
        // verifyCredentials compara em tempo constante e não revela se o e-mail existe
        const existente = await this.usuarios.buscarPorEmail(email)
        return Usuario.verifyCredentials(existente?.email ?? email, senha)
      })
    } catch (erro) {
      if (!(erro instanceof authErrors.E_INVALID_CREDENTIALS)) throw erro
    }
    if (!usuario) {
      session.flashOnly(['email'])
      session.flash('erro', limite ? mensagemLimite(limite) : 'E-mail ou senha incorretos.')
      return response.redirect().toRoute('auth.entrar')
    }
    await auth.use('web').login(usuario)
    session.regenerate()

    session.flash('sucesso', `Olá, ${auth.user!.primeiroNome}!`)
    return response.redirect().toPath(auth.user!.isAdmin ? '/admin/pedidos' : '/')
  }

  async destroy({ auth, session, response }: HttpContext) {
    await auth.use('web').logout()
    session.flash('info', 'Você saiu da sua conta.')
    return response.redirect().toRoute('home')
  }
}
