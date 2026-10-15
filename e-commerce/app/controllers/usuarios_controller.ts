import type { HttpContext } from '@adonisjs/core/http'
import { UsuarioService } from '#services/usuario_service'
import { EnderecoService } from '#services/endereco_service'
import { criarUsuarioValidator } from '#validators/usuario'
import app from '@adonisjs/core/services/app'
import { cuid } from '@adonisjs/core/helpers'
//import Endereco from '#models/endereco'
import { criarEnderecoValidator } from '#validators/endereco'
export default class UsuariosController {
  private usuarioService = new UsuarioService()
  private enderecoService = new EnderecoService()

  async signin({ view }: HttpContext) {
    return view.render('pages/usuario/cadastrar')
  }

  async store({ request, response }: HttpContext) {
    try {
      const dados = await request.validateUsing(criarUsuarioValidator)

      const imagem = request.file('imagem', {
        size: '2mb',
        extnames: ['jpg', 'jpeg', 'png', 'webp'],
      })

      if (imagem && !imagem.isValid)
        return response.status(422).json({
          status: 'error',
          message: 'Arquivo inválido',
          erros: imagem.errors,
        })

      let nomeImagem
      try {
        nomeImagem = await this.usuarioService.salvarImagem(imagem)
      } catch (error) {
        return response.status(500).json({
          status: 'error',
          message: 'Erro ao fazer upload da imagem',
        })
      }

      const usuarioExistente = await this.usuarioService.buscarPorEmail(dados.email)

      if (usuarioExistente) {
        return response.badRequest('Usuário já cadastrado.')
      }

      await this.usuarioService.criar({
        nome: dados.nome,
        telefone: dados.telefone,
        //cep: dados.cep,
        //logradouro: dados.logradouro,
        //numero: dados.numero,
        //cidade: dados.cidade,
        //estado: dados.estado,
        email: dados.email,
        senha: dados.senha,
        //bairro: dados.bairro,
        fotoPerfil: nomeImagem || undefined,
      })
      return response.redirect().toRoute('usuario.login')
    } catch (error) {
      console.error(error)
      return response.badRequest('Erro ao criar usuário.')
    }
  }

  public async show({ auth, view }: HttpContext) {
    const usuario = auth.user!
    const endereco = await this.enderecoService.obterEndereco(usuario.id)

    return view.render('pages/usuario/show', { usuario, endereco })
  }

  public async update({ auth, request, response, session }: HttpContext) {
    const usuario = auth.user!

    const dadosUsuario = request.only(['nome', 'email', 'telefone'])
    usuario.merge(dadosUsuario)

    const foto = request.file('foto_perfil', {
      size: '2mb',
      extnames: ['jpg', 'png', 'jpeg', 'webp'],
    })

    if (foto && !foto.isValid) {
      session.flash('error', `Erro no upload: ${foto.errors[0].message}`)
      return response.redirect().back()
    }

    if (foto && foto.isValid) {
      const novoNome = `${cuid()}.${foto.extname}`

      await foto.move(app.makePath('public/images/uploads/usuarios'), {
        name: novoNome,
      })

      usuario.fotoPerfil = novoNome
    }

    const dadosEndereco = await request.validateUsing(criarEnderecoValidator)

    const preencheuEndereco = Object.values(dadosEndereco).some((v) => v)

    try {
      await usuario.save()

      if (preencheuEndereco) {
        await this.enderecoService.salvarEndereco(usuario.id, dadosEndereco)
      }

      session.flash('success', 'Perfil atualizado com sucesso!')
      return response.redirect().toRoute('profile.show')
    } catch (error) {
      console.error(error)
      session.flash('error', 'Ocorreu um erro ao atualizar o perfil.')
      return response.redirect().back()
    }
  }
}
