import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Produto from '#models/produto'
import Usuario from '#models/usuario'
import { CarrinhoService } from '#services/carrinho_service'
import { PedidoService } from '#services/pedido_service'

async function criarProduto(
  overrides: Partial<{
    nome: string
    tipo: string
    animal: string
    peso_saco: number
    quantidade: number
    preco_pix: number
    preco_cartao: number
    imagem: string
  }> = {}
) {
  return Produto.create({
    nome: 'Ração 10kg',
    tipo: 'racao',
    animal: 'cachorro',
    peso_saco: 10,
    quantidade: 50,
    preco_pix: 100,
    preco_cartao: 110,
    imagem: 'teste.jpg',
    ...overrides,
  })
}

async function criarUsuario() {
  return Usuario.create({
    nome: 'Teste',
    telefone: '00000000000',
    cep: '00000000',
    logradouro: 'Avenida Teste',
    numero: 10,
    cidade: 'Nova Iguaçu',
    bairro: 'Cacuia',
    estado: 'RJ',
    email: `teste-${Date.now()}@example.com`,
    senha: 'senha', // ajuste o campo se o seu model usar outro nome
  })
}

// carrinho é guardado na sessão do Adonis; nos testes de service (sem HTTP)
// simulamos esse objeto com get/put igual a sessão real
function fakeSession() {
  const data: Record<string, any> = {}
  return {
    get(key: string, def: any) {
      return data[key] ?? def
    },
    put(key: string, value: any) {
      data[key] = value
    },
  }
}

const endereco = {
  cep: '12345000',
  logradouro: 'Rua X',
  numero: '1',
  bairro: 'Centro',
  cidade: 'Nova Iguaçu',
  estado: 'RJ',
}

test.group('Pedidos - integridade de preço', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('total do pedido usa o preço atual do produto, ignorando o preço congelado no carrinho', async ({
    assert,
  }) => {
    const produto = await criarProduto({ preco_pix: 100 })
    const usuario = await criarUsuario()
    const carrinhoService = new CarrinhoService()
    const pedidoService = new PedidoService()
    const session = fakeSession()

    await carrinhoService.adicionar(session, produto.id, 2)

    // preço muda DEPOIS do item já estar no carrinho
    produto.preco_pix = 500
    await produto.save()

    const carrinho = carrinhoService.obterCarrinho(session)
    const pedido = await pedidoService.criarPedido(usuario.id, carrinho, endereco)

    assert.equal(pedido.subtotal, 1000) // 2 * 500 (preço atual), não 2 * 100
  })

  test('itens do pedido gravam o preço unitário atual, não o do carrinho', async ({ assert }) => {
    const produto = await criarProduto({ preco_pix: 50 })
    const usuario = await criarUsuario()
    const carrinhoService = new CarrinhoService()
    const pedidoService = new PedidoService()
    const session = fakeSession()

    await carrinhoService.adicionar(session, produto.id, 3)
    produto.preco_pix = 80
    await produto.save()

    const carrinho = carrinhoService.obterCarrinho(session)
    const pedido = await pedidoService.criarPedido(usuario.id, carrinho, endereco)
    await pedido.load('itens')

    assert.equal(pedido.itens[0].precoUnitario, 80)
    assert.equal(pedido.itens[0].subtotal, 240) // 3 * 80
  })

  test('rejeita pedido se estoque atual for menor que a quantidade no carrinho', async ({
    assert,
  }) => {
    const produto = await criarProduto({ quantidade: 5 })
    const usuario = await criarUsuario()
    const carrinhoService = new CarrinhoService()
    const pedidoService = new PedidoService()
    const session = fakeSession()

    await carrinhoService.adicionar(session, produto.id, 5)

    // estoque cai depois do item já estar no carrinho (outra compra, ajuste manual, etc)
    produto.quantidade = 2
    await produto.save()

    const carrinho = carrinhoService.obterCarrinho(session)

    await assert.rejects(
      () => pedidoService.criarPedido(usuario.id, carrinho, endereco),
      /Estoque insuficiente/
    )
  })

  test('rejeita pedido com carrinho vazio', async ({ assert }) => {
    const usuario = await criarUsuario()
    const pedidoService = new PedidoService()

    await assert.rejects(
      () => pedidoService.criarPedido(usuario.id, [], endereco),
      /Carrinho vazio/
    )
  })

  test('frete é calculado sobre o subtotal recalculado, não o do carrinho', async ({ assert }) => {
    const produto = await criarProduto({ preco_pix: 10 }) // abaixo de 30 -> frete 15
    const usuario = await criarUsuario()
    const carrinhoService = new CarrinhoService()
    const pedidoService = new PedidoService()
    const session = fakeSession()

    await carrinhoService.adicionar(session, produto.id, 1)
    produto.preco_pix = 40 // sobe pra acima de 30 -> frete deveria zerar
    await produto.save()

    const carrinho = carrinhoService.obterCarrinho(session)
    const pedido = await pedidoService.criarPedido(usuario.id, carrinho, endereco)

    assert.equal(pedido.subtotal, 40)
    assert.equal(pedido.frete, 0)
    assert.equal(pedido.total, 40)
  })
})
