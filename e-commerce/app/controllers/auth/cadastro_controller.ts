import type { HttpContext } from '@adonisjs/core/http'
import { UsuarioService } from '#services/usuario_service'
import { EmailService } from '#services/email_service'
import { cadastroValidator } from '#validators/usuario'
import { limites, mensagemLimite, ThrottleException } from '#utils/limites'

export default class CadastroController {
  private usuarios = new UsuarioService()
  private emails = new EmailService()

  async create({ view }: HttpContext) {
    return view.render('pages/auth/cadastro')
  }

  async store({ request, auth, session, response }: HttpContext) {
    const dados = await request.validateUsing(cadastroValidator)
    try {
      await limites.cadastro(request.ip())
    } catch (erro) {
      if (!(erro instanceof ThrottleException)) throw erro
      session.flashExcept(['senha', 'senhaConfirmacao'])
      session.flash('erro', mensagemLimite(erro))
      return response.redirect().back()
    }

    if (await this.usuarios.buscarPorEmail(dados.email)) {
      session.flashExcept(['senha', 'senhaConfirmacao'])
      session.flash('erro', 'Já existe uma conta com este e-mail. Entre ou use outro e-mail.')
      return response.redirect().back()
    }

    const usuario = await this.usuarios.criar({
      nome: dados.nome,
      telefone: dados.telefone,
      email: dados.email,
      senha: dados.senha,
    })
    await auth.use('web').login(usuario)
    void this.emails.boasVindas(usuario)

    session.flash('sucesso', `Conta criada. Boas-vindas, ${usuario.primeiroNome}!`)
    return response.redirect().toRoute('home')
  }
}
