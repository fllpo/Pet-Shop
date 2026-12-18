import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { PedidoService } from '#services/pedido_service'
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
    // Pix: chave para copiar e WhatsApp com a mensagem do comprovante
    recebido.assertTextIncludes(`value="${loja.chavePix}"`)
    recebido.assertTextIncludes('data-copiar="#chave-pix"')
    const link = recebido
      .text()
      .match(/href="(https:\/\/wa\.me\/[^"]+)"[^>]*>[^<]*<svg[^>]*>.*?<\/svg> Enviar comprovante/s)
    assert.isNotNull(link, 'link do comprovante no WhatsApp')
    const mensagem = decodeURIComponent(link![1].split('?text=')[1].replace(/&amp;/g, '&'))
    assert.include(mensagem, 'acabei de fazer uma compra no site')
    assert.include(mensagem, `pedido #${pedido.numero}`)
    assert.include(mensagem, 'Segue o comprovante')

    // Na página do pedido também, até ser pago
    const detalhe = await client.get(`/conta/pedidos/${pedido.id}`).loginAs(usuario)
    detalhe.assertTextIncludes('Enviar comprovante no WhatsApp')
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
        formaPagamento: 'entrega',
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
    assert.equal(pedido.formaPagamento, 'entrega')
  })

  test('pagamento combina com a entrega: em casa é Pix ou na entrega; na loja, Pix ou na loja', async ({
    client,
    assert,
  }) => {
    await definirPagamentos(['pix', 'entrega', 'retirada'])
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    const carrinho = [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }]
    const endereco = Object.fromEntries(
      Object.entries(ENDERECO_TESTE).map(([k, v]) => [`endereco[${k}]`, v])
    )

    // A tela marca cada forma com o tipo de entrega em que ela aparece
    const pagina = await client
      .get('/checkout')
      .withSession({ carrinho_v2: carrinho })
      .loginAs(usuario)
    const html = pagina.text()
    assert.match(
      html,
      /<div data-so-domicilio>\s*<label[^>]*>\s*<input type="radio" name="formaPagamento" value="entrega"/
    )
    assert.match(
      html,
      /<div data-so-retirada>\s*<label[^>]*>\s*<input type="radio" name="formaPagamento" value="retirada"/
    )

    for (const [tipoEntrega, formaPagamento] of [
      ['domicilio', 'retirada'],
      ['retirada', 'entrega'],
    ]) {
      const resposta = await client
        .post('/checkout')
        .form({ ...dadosCliente, tipoEntrega, formaPagamento, ...endereco })
        .withSession({ carrinho_v2: carrinho })
        .withCsrfToken()
        .loginAs(usuario)
        .redirects(0)
      resposta.assertFlashMessage('erro')
      assert.include(resposta.flashMessage('erro'), 'não vale para')
    }
    assert.isNull(await Pedido.findBy('usuario_id', usuario.id))

    const naLoja = await client
      .post('/checkout')
      .form({ ...dadosCliente, tipoEntrega: 'retirada', formaPagamento: 'retirada' })
      .withSession({ carrinho_v2: carrinho })
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    naLoja.assertStatus(302)
    assert.isNotNull(await Pedido.findBy('usuario_id', usuario.id))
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

test.group('Checkout | horário das entregas', (group) => {
  usarBancoDeTeste(group)

  test('pedido com entrega depois das 17h30 é marcado para o dia seguinte', async ({
    client,
    assert,
  }) => {
    const usuario = await criarUsuario()
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto()
    const pedido = await new PedidoService().criar(
      usuario.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'domicilio', formaPagamento: 'pix', endereco: ENDERECO_TESTE }
    )
    const fuso = 'America/Sao_Paulo'
    pedido.createdAt = DateTime.fromObject({ hour: 18 }, { zone: fuso })
    await pedido.save()
    assert.isTrue(pedido.entregaNoDiaSeguinte)

    const recebido = await client.get(`/conta/pedidos/${pedido.id}/recebido`).loginAs(usuario)
    recebido.assertTextIncludes('será entregue no dia seguinte')
    const painel = await client.get(`/admin/pedidos/${pedido.id}`).loginAs(admin)
    painel.assertTextIncludes('Entregar no dia seguinte')

    pedido.createdAt = DateTime.fromObject({ hour: 11 }, { zone: fuso })
    await pedido.save()
    assert.isFalse(pedido.entregaNoDiaSeguinte)
    pedido.tipoEntrega = 'retirada'
    pedido.createdAt = DateTime.fromObject({ hour: 18 }, { zone: fuso })
    assert.isFalse(pedido.entregaNoDiaSeguinte, 'retirada não entra na regra')
  })
})
