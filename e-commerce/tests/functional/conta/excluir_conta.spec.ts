import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import Usuario from '#models/usuario'
import Pedido from '#models/pedido'
import Endereco from '#models/endereco'
import { EnderecoService } from '#services/endereco_service'
import {
  ENDERECO_TESTE,
  SENHA_TESTE,
  assertErroNoCampo,
  criarProduto,
  criarUsuario,
  usarBancoDeTeste,
} from '#tests/helpers'

function excluir(client: ApiClient, usuario: Usuario, confirmacao = 'EXCLUIR') {
  return client.delete('/conta').form({ confirmacao }).withCsrfToken().loginAs(usuario).redirects(0)
}

/** Fecha um pedido pelo checkout e devolve com o status pedido */
async function pedidoCom(client: ApiClient, usuario: Usuario, status: Pedido['status']) {
  const produto = await criarProduto()
  await client
    .post('/checkout')
    .form({
      nome: 'Cliente',
      telefone: '21999990000',
      tipoEntrega: 'retirada',
      formaPagamento: 'pix',
    })
    .withSession({ carrinho_v2: [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }] })
    .withCsrfToken()
    .loginAs(usuario)
  const pedido = await Pedido.query().where('usuarioId', usuario.id).firstOrFail()
  pedido.status = status
  await pedido.save()
  return pedido
}

test.group('Conta | excluir minha conta', (group) => {
  usarBancoDeTeste(group)

  test('a opção aparece em Minha conta para clientes', async ({ client, assert }) => {
    const cliente = await criarUsuario()
    const pagina = await client.get('/conta').loginAs(cliente)
    pagina.assertTextIncludes('Excluir minha conta')

    const admin = await criarUsuario({ isAdmin: true })
    const doAdmin = await client.get('/conta').loginAs(admin)
    assert.notInclude(doAdmin.text(), 'Digite EXCLUIR')
  })

  test('sem pedidos, apaga a conta e o endereço de vez', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    await new EnderecoService().salvar(usuario.id, ENDERECO_TESTE)

    const resposta = await excluir(client, usuario, ' excluir ')
    resposta.assertHeader('location', '/')
    resposta.assertFlashMessage('sucesso')

    assert.isNull(await Usuario.find(usuario.id))
    assert.lengthOf(await Endereco.query().where('usuarioId', usuario.id), 0)
  })

  test('com pedidos encerrados, apaga os dados pessoais e mantém os pedidos', async ({
    client,
    assert,
  }) => {
    const usuario = await criarUsuario({ nome: 'Maria da Silva', email: 'maria.silva@example.com' })
    await new EnderecoService().salvar(usuario.id, ENDERECO_TESTE)
    const concluido = await pedidoCom(client, usuario, 'concluido')

    const resposta = await excluir(client, usuario)
    resposta.assertHeader('location', '/')

    await usuario.refresh()
    assert.equal(usuario.nome, 'Conta excluída')
    assert.notInclude(usuario.email, 'maria')
    assert.isNull(usuario.telefone)
    assert.isNull(usuario.googleId)
    assert.isNotNull(usuario.excluidoEm)
    assert.lengthOf(await Endereco.query().where('usuarioId', usuario.id), 0)

    // O pedido continua, para a loja e para a guarda legal
    await concluido.refresh()
    assert.equal(concluido.usuarioId, usuario.id)

    // O e-mail fica livre e a senha antiga não entra mais
    assert.isNull(await Usuario.findBy('email', 'maria.silva@example.com'))
    const login = await client
      .post('/entrar')
      .form({ email: 'maria.silva@example.com', senha: SENHA_TESTE })
      .withCsrfToken()
      .redirects(0)
    login.assertHeader('location', '/entrar')
  })

  test('sessão aberta em outro aparelho cai depois da exclusão', async ({ client }) => {
    const usuario = await criarUsuario()
    await pedidoCom(client, usuario, 'cancelado')
    await excluir(client, usuario)

    await usuario.refresh()
    const outroAparelho = await client.get('/conta/pedidos').loginAs(usuario).redirects(0)
    outroAparelho.assertHeader('location', '/entrar')
  })

  test('não exclui com pedido em andamento', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    await pedidoCom(client, usuario, 'separacao')

    const resposta = await excluir(client, usuario)
    resposta.assertHeader('location', '/conta')
    resposta.assertFlashMessage('erro')
    await usuario.refresh()
    assert.isNull(usuario.excluidoEm)
    assert.notEqual(usuario.nome, 'Conta excluída')
  })

  test('exige digitar EXCLUIR', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    for (const confirmacao of ['', 'sim', 'EXCLUI']) {
      const resposta = await excluir(client, usuario, confirmacao)
      assertErroNoCampo(resposta, 'confirmacao')
    }
    assert.isNotNull(await Usuario.find(usuario.id))
  })

  test('administrador não exclui a própria conta por aqui', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const resposta = await excluir(client, admin)
    resposta.assertFlashMessage('erro')
    assert.isNotNull(await Usuario.find(admin.id))
  })

  test('visitante e formulário sem CSRF não excluem nada', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const visitante = await client
      .delete('/conta')
      .form({ confirmacao: 'EXCLUIR' })
      .withCsrfToken()
      .redirects(0)
    visitante.assertHeader('location', '/entrar')

    const semCsrf = await client
      .delete('/conta')
      .form({ confirmacao: 'EXCLUIR' })
      .loginAs(usuario)
      .redirects(0)
    semCsrf.assertFlashMissing('sucesso')
    assert.isNotNull(await Usuario.find(usuario.id))
  })
})
