import { test } from '@japa/runner'
import ProdutoVariacao from '#models/produto_variacao'
import { PedidoService, ErroPedido } from '#services/pedido_service'
import loja from '#config/loja'
import { criarProduto, criarUsuario, usarBancoDeTeste, definirPagamentos } from '#tests/helpers'

const servico = new PedidoService()
const retirada = { tipoEntrega: 'retirada', formaPagamento: 'pix' } as const

test.group('Pedidos - criação', (group) => {
  usarBancoDeTeste(group)

  test('usa o preço atual do banco e grava a variação comprada', async ({ assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({ nome: 'Ração Gold', opcoes: ['Fase'] }, [
      { atributos: { Fase: 'Filhote' }, preco: 202 },
      { atributos: { Fase: 'Adulto' }, preco: 178 },
    ])
    const filhote = produto.variacoes.find((v) => v.atributos.Fase === 'Filhote')!

    // Preço muda depois que o item foi para o carrinho
    filhote.preco = 210
    await filhote.save()

    const pedido = await servico.criar(
      usuario.id,
      [{ variacaoId: filhote.id, quantidade: 2 }],
      retirada
    )

    assert.equal(pedido.subtotal, 420)
    assert.equal(pedido.frete, 0)
    assert.equal(pedido.itens[0].produtoNome, 'Ração Gold')
    assert.equal(pedido.itens[0].variacaoDescricao, 'Filhote')
    assert.equal(pedido.itens[0].variacaoId, filhote.id)
    assert.isAbove(pedido.numero, 1000)
  })

  test('baixa o estoque da variação', async ({ assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ estoque: 5 }])
    const variacao = produto.variacoes[0]

    await servico.criar(usuario.id, [{ variacaoId: variacao.id, quantidade: 3 }], retirada)

    await variacao.refresh()
    assert.equal(variacao.estoque, 2)
  })

  test('recusa quantidade acima do estoque sem gravar nada', async ({ assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ estoque: 1 }])
    const variacao = produto.variacoes[0]

    await assert.rejects(
      () => servico.criar(usuario.id, [{ variacaoId: variacao.id, quantidade: 2 }], retirada),
      ErroPedido
    )
    await variacao.refresh()
    assert.equal(variacao.estoque, 1)
  })

  test('recusa variação escondida ou de produto escondido', async ({ assert }) => {
    const usuario = await criarUsuario()
    const oculto = await criarProduto({ ativo: false })
    const comVariacaoOculta = await criarProduto({}, [{ ativo: false }])
    const variacaoOculta = comVariacaoOculta.variacoes[0]

    for (const variacaoId of [oculto.variacoes[0].id, variacaoOculta.id]) {
      await assert.rejects(
        () => servico.criar(usuario.id, [{ variacaoId, quantidade: 1 }], retirada),
        ErroPedido
      )
    }
  })

  test('recusa forma de pagamento desligada no painel', async ({ assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    await definirPagamentos(['pix', 'retirada'])

    await assert.rejects(
      () =>
        servico.criar(usuario.id, [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }], {
          tipoEntrega: 'retirada',
          formaPagamento: 'cartao',
        }),
      ErroPedido
    )
  })

  test('no cartão usa o preço de cartão', async ({ assert }) => {
    await definirPagamentos(['pix', 'cartao', 'retirada'])
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ preco: 100, precoCartao: 105 }])

    const pedido = await servico.criar(
      usuario.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'cartao' }
    )
    assert.equal(pedido.total, 105)
  })

  test('cobra entrega abaixo do valor mínimo e exige endereço', async ({ assert }) => {
    const usuario = await criarUsuario()
    const barato = loja.freteGratisAPartirDe - 1
    const produto = await criarProduto({}, [{ preco: barato }])
    const itens = [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }]

    await assert.rejects(
      () => servico.criar(usuario.id, itens, { tipoEntrega: 'domicilio', formaPagamento: 'pix' }),
      ErroPedido
    )

    const pedido = await servico.criar(usuario.id, itens, {
      tipoEntrega: 'domicilio',
      formaPagamento: 'pix',
      endereco: {
        cep: '26000-000',
        logradouro: 'Rua X',
        numero: '1',
        bairro: 'Centro',
        cidade: 'Nova Iguaçu',
        estado: 'RJ',
      },
    })
    assert.equal(pedido.frete, loja.taxaEntrega)
    assert.equal(pedido.total, barato + loja.taxaEntrega)
  })

  test('cancelar devolve o estoque uma única vez', async ({ assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({}, [{ estoque: 4 }])
    const variacao = produto.variacoes[0]
    const pedido = await servico.criar(
      usuario.id,
      [{ variacaoId: variacao.id, quantidade: 3 }],
      retirada
    )

    await servico.cancelarPeloCliente(pedido)
    await servico.atualizarStatus(pedido, 'cancelado')

    const atual = await ProdutoVariacao.findOrFail(variacao.id)
    assert.equal(atual.estoque, 4)
    await assert.rejects(() => servico.atualizarStatus(pedido, 'confirmado'), ErroPedido)
  })

  test('cliente não cancela pedido já em separação', async ({ assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    const pedido = await servico.criar(
      usuario.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      retirada
    )
    await servico.atualizarStatus(pedido, 'separacao')

    await assert.rejects(() => servico.cancelarPeloCliente(pedido), ErroPedido)
    assert.isTrue(pedido.pago, 'Pix confirmado conta como pago')
  })
})
