import Usuario from '#models/usuario'

export class EnderecoService {
  async obterEndereco(id: string) {
    const usuario = await Usuario.findOrFail(id)
    const endereco = await usuario.related('enderecos').query().where('ativo', true).first()
    return endereco
  }

  async salvarEndereco(
    id: string,
    dados: {
      cep: string
      logradouro: string
      numero: string
      bairro: string
      cidade: string
      estado: string
      complemento?: string
    }
  ) {
    const usuario = await Usuario.findOrFail(id)

    await usuario.related('enderecos').query().update({ ativo: false })

    const novoEndereco = await usuario.related('enderecos').create({ ativo: true, ...dados })

    return novoEndereco
  }
}
