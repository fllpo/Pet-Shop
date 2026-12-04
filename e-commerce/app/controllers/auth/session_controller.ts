import type { HttpContext } from '@adonisjs/core/http'
import Usuario from '#models/usuario'
import { loginValidator } from '#validators/usuario'
import { UsuarioService } from '#services/usuario_service'

export default class SessionController {
  private usuarios = new UsuarioService()

  async create({ view }: HttpContext) {
    return view.render('pages/auth/entrar')
  }

  async store({ request, auth, session, response }: HttpContext) {
    const { email, senha } = await request.validateUsing(loginValidator)

    try {
      // verifyCredentials compara em tempo constante e não revela se o e-mail existe
      const existente = await this.usuarios.buscarPorEmail(email)
      const usuario = await Usuario.verifyCredentials(existente?.email ?? email, senha)
      await auth.use('web').login(usuario)
      session.regenerate()
    } catch {
      session.flashOnly(['email'])
      session.flash('erro', 'E-mail ou senha incorretos.')
      return response.redirect().toRoute('auth.entrar')
    }

    session.flash('sucesso', `Olá, ${auth.user!.primeiroNome}!`)
    return response.redirect().toPath(auth.user!.isAdmin ? '/admin/pedidos' : '/')
  }

  async destroy({ auth, session, response }: HttpContext) {
    await auth.use('web').logout()
    session.flash('info', 'Você saiu da sua conta.')
    return response.redirect().toRoute('home')
  }
}
