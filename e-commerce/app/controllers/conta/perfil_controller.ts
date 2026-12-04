import type { HttpContext } from '@adonisjs/core/http'
import { EnderecoService } from '#services/endereco_service'
import { atualizarPerfilValidator } from '#validators/usuario'
import { enderecoValidator } from '#validators/endereco'

export default class PerfilController {
  private enderecos = new EnderecoService()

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
}
