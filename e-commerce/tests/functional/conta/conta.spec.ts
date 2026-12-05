import { test } from '@japa/runner'
import Endereco from '#models/endereco'
import { PedidoService } from '#services/pedido_service'
import {
  ENDERECO_TESTE,
  criarProduto,
  criarUsuario,
  usarBancoDeTeste,
  assertErroNoCampo,
} from '#tests/helpers'

const pedidos = new PedidoService()
const retirada = { tipoEntrega: 'retirada', formaPagamento: 'pix' } as const

async function pedidoDe(usuarioId: string) {
  const produto = await criarProduto({ nome: 'Produto da Conta' })
  return pedidos.criar(
    usuarioId,
    [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
    retirada
  )
}

test.group('Conta do cliente', (group) => {
  usarBancoDeTeste(group)

  test('páginas da conta exigem login', async ({ client }) => {
    for (const url of ['/conta', '/conta/pedidos']) {
      const resposta = await client.get(url).redirects(0)
      resposta.assertHeader('location', '/entrar')
    }
  })

  test('atualiza nome e telefone', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const pagina1 = await client.get('/conta').loginAs(usuario)
    pagina1.assertStatus(200)

    const resposta = await client
      .put('/conta')
      .form({ nome: 'Nome Novo', telefone: '21988887777' })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')
    await usuario.refresh()
    assert.equal(usuario.nome, 'Nome Novo')
  })

  test('salva o endereço e valida o CEP', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const invalido = await client
      .put('/conta/endereco')
      .form({ ...ENDERECO_TESTE, cep: '123' })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    assertErroNoCampo(invalido, 'cep')

    await client
      .put('/conta/endereco')
      .form(ENDERECO_TESTE)
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    const endereco = await Endereco.findByOrFail('usuario_id', usuario.id)
    assert.equal(endereco.bairro, 'Cacuia')
  })

  test('lista e mostra os próprios pedidos', async ({ client }) => {
    const usuario = await criarUsuario()
    const pedido = await pedidoDe(usuario.id)

    const lista = await client.get('/conta/pedidos').loginAs(usuario)
    lista.assertTextIncludes(`#${pedido.numero}`)
    const detalhe = await client.get(`/conta/pedidos/${pedido.id}`).loginAs(usuario)
    detalhe.assertStatus(200)
    detalhe.assertTextIncludes('Produto da Conta')
  })

  test('não vê pedido de outra pessoa', async ({ client }) => {
    const dono = await criarUsuario()
    const outro = await criarUsuario()
    const pedido = await pedidoDe(dono.id)

    const resposta = await client.get(`/conta/pedidos/${pedido.id}`).loginAs(outro)
    resposta.assertStatus(404)
    const cancelar = await client
      .post(`/conta/pedidos/${pedido.id}/cancelar`)
      .withCsrfToken()
      .loginAs(outro)
      .redirects(0)
    cancelar.assertStatus(404)
  })

  test('cancela o próprio pedido enquanto não foi separado', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const pedido = await pedidoDe(usuario.id)

    const resposta = await client
      .post(`/conta/pedidos/${pedido.id}/cancelar`)
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')
    await pedido.refresh()
    assert.equal(pedido.status, 'cancelado')
  })
})
