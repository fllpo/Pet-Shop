import Endereco from '#models/endereco'

export type DadosEndereco = {
  cep: string
  logradouro: string
  numero: string
  bairro: string
  cidade: string
  estado: string
  complemento?: string | null
}

export class EnderecoService {
  /** Endereço ativo (o último salvo) do usuário */
  async obterAtivo(usuarioId: string) {
    return Endereco.query().where('usuario_id', usuarioId).where('ativo', true).first()
  }

  /** Salva um novo endereço e desativa os anteriores */
  async salvar(usuarioId: string, dados: DadosEndereco) {
    await Endereco.query().where('usuario_id', usuarioId).update({ ativo: false })
    return Endereco.create({ usuarioId, ativo: true, ...dados })
  }
}
