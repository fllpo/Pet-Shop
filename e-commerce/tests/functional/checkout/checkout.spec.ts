import { test } from '@japa/runner'
import Pedido from '#models/pedido'
import loja from '#config/loja'
import {
  ENDERECO_TESTE,
  criarProduto,
  criarUsuario,
  definirPagamentos,
  usarBancoDeTeste,
  assertErroNoCampo,
} from '#tests/helpers'

const dadosCliente = { nome: 'Cliente Checkout', telefone: '21999990000' }

test.group('Checkout', (group) => {
  usarBancoDeTeste(group)

  test('visitante precisa entrar antes de finalizar', async ({ client }) => {
    const resposta = await client.get('/checkout').redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/entrar')
  })

  test('carrinho vazio volta para o carrinho', async ({ client }) => {
    const usuario = await criarUsuario()
    const resposta = await client.get('/checkout').loginAs(usuario).redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/carrinho')
  })

  test('mostra só as formas de pagamento ligadas', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    const resposta = await client
      .get('/checkout')
      .withSession({ carrinho_v2: [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }] })
      .loginAs(usuario)
    resposta.assertStatus(200)
    resposta.assertTextIncludes('value="pix"')
    assert.notInclude(resposta.text(), 'value="cartao"')

    await definirPagamentos(['pix', 'cartao', 'retirada'])
    const comCartao = await client
      .get('/checkout')
      .withSession({ carrinho_v2: [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }] })
      .loginAs(usuario)
    comCartao.assertTextIncludes('value="cartao"')
  })

  test('fecha pedido com retirada, limpa o carrinho e envia e-mail', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({ nome: 'Ração Teste Checkout' }, [
      { preco: 40, estoque: 5 },
    ])
    const variacao = produto.variacoes[0]

    const resposta = await client
      .post('/checkout')
      .form({ ...dadosCliente, tipoEntrega: 'retirada', formaPagamento: 'pix' })
      .withSession({ carrinho_v2: [{ variacaoId: variacao.id, quantidade: 2 }] })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)

    resposta.assertStatus(302)
    const pedido = await Pedido.query()
      .where('usuario_id', usuario.id)
      .preload('itens')
      .firstOrFail()
    resposta.assertHeader('location', `/conta/pedidos/${pedido.id}/recebido`)
    assert.equal(pedido.total, 80)
    assert.equal(pedido.frete, 0)
    assert.equal(pedido.status, 'aguardando')
    assert.isEmpty(resposta.session().carrinho_v2 ?? [], 'carrinho esvaziado')

    await variacao.refresh()
    assert.equal(variacao.estoque, 3)

    await usuario.refresh()
    assert.equal(usuario.nome, dadosCliente.nome, 'atualiza o cadastro com o nome informado')

    const recebido = await client.get(`/conta/pedidos/${pedido.id}/recebido`).loginAs(usuario)
    recebido.assertStatus(200)
    recebido.assertTextIncludes(`#${pedido.numero}`)
  })

  test('entrega em casa exige endereço e cobra taxa abaixo do mínimo', async ({
    client,
    assert,
  }) => {
    const usuario = await criarUsuario()
    const barato = loja.freteGratisAPartirDe - 5
    const produto = await criarProduto({}, [{ preco: barato }])
    const carrinho = [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }]

    const semEndereco = await client
      .post('/checkout')
      .form({ ...dadosCliente, tipoEntrega: 'domicilio', formaPagamento: 'pix' })
      .withSession({ carrinho_v2: carrinho })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    semEndereco.assertStatus(302)
    assertErroNoCampo(semEndereco, 'endereco')
    assert.isNull(await Pedido.findBy('usuario_id', usuario.id))

    const comEndereco = await client
      .post('/checkout')
      .form({
        ...dadosCliente,
        tipoEntrega: 'domicilio',
        formaPagamento: 'retirada',
        ...Object.fromEntries(
          Object.entries(ENDERECO_TESTE).map(([k, v]) => [`endereco[${k}]`, v])
        ),
      })
      .withSession({ carrinho_v2: carrinho })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    comEndereco.assertStatus(302)

    const pedido = await Pedido.findByOrFail('usuario_id', usuario.id)
    assert.equal(pedido.frete, loja.taxaEntrega)
    assert.equal(pedido.total, barato + loja.taxaEntrega)
    assert.include(pedido.enderecoCompleto ?? '', 'Rua de Teste')
  })

  test('cartão desligado é recusado mesmo se enviado à força', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    const resposta = await client
      .post('/checkout')
      .form({ ...dadosCliente, tipoEntrega: 'retirada', formaPagamento: 'cartao' })
      .withSession({ carrinho_v2: [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }] })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    resposta.assertFlashMessage('erro', 'Esta forma de pagamento não está disponível no momento.')
    assert.isNull(await Pedido.findBy('usuario_id', usuario.id))
  })
})
