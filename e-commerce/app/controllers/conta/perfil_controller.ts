import type { HttpContext } from '@adonisjs/core/http'
import { EnderecoService } from '#services/endereco_service'
import { atualizarPerfilValidator, excluirContaValidator } from '#validators/usuario'
import { ContaService, ErroConta } from '#services/conta_service'
import { enderecoValidator } from '#validators/endereco'

export default class PerfilController {
  private enderecos = new EnderecoService()
  private contas = new ContaService()

  async show({ auth, view }: HttpContext) {
    const endereco = await this.enderecos.obterAtivo(auth.user!.id)
    return view.render('pages/conta/perfil', { endereco })
  }

  /** E-mail não muda por aqui (evita troca de conta sem verificação) */
  async update({ auth, request, session, response }: HttpContext) {
    const dados = await request.validateUsing(atualizarPerfilValidator)
    auth.user!.merge(dados)
    await auth.user!.save()
    session.flash('sucesso', 'Dados atualizados.')
    return response.redirect().toRoute('conta.perfil')
  }

  async endereco({ auth, request, session, response }: HttpContext) {
    const dados = await request.validateUsing(enderecoValidator)
    await this.enderecos.salvar(auth.user!.id, dados)
    session.flash('sucesso', 'Endereço salvo.')
    return response.redirect().toRoute('conta.perfil')
  }

  /** "Excluir minha conta" (LGPD). Regras em ContaService.excluir */
  async excluir({ auth, request, session, response }: HttpContext) {
    await request.validateUsing(excluirContaValidator)
    try {
      await this.contas.excluir(auth.user!)
    } catch (erro) {
      if (!(erro instanceof ErroConta)) throw erro
      session.flash('erro', erro.message)
      return response.redirect().toRoute('conta.perfil')
    }

    await auth.use('web').logout()
    // Sessão nova e vazia: nada da conta (nem o carrinho) fica no navegador
    session.clear()
    session.regenerate()
    session.flash('sucesso', 'Sua conta foi excluída. Obrigado por ter comprado com a gente!')
    return response.redirect().toRoute('home')
  }
}
