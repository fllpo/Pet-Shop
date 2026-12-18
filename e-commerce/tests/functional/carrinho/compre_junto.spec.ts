import { test } from '@japa/runner'
import { PedidoService } from '#services/pedido_service'
import { ProdutoService } from '#services/produto_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Carrinho | compre junto e comprar de novo', (group) => {
  usarBancoDeTeste(group)

  test('sugere o que outros clientes levaram junto', async ({ client, assert }) => {
    const racao = await criarProduto({ nome: 'Ração Combo Teste', pets: ['caes'] })
    const petisco = await criarProduto({ nome: 'Petisco Combo Teste', pets: ['caes'] })
    const cliente = await criarUsuario()
    await new PedidoService().criar(
      cliente.id,
      [
        { variacaoId: racao.variacoes[0].id, quantidade: 1 },
        { variacaoId: petisco.variacoes[0].id, quantidade: 1 },
      ],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )

    const sugestoes = await new ProdutoService().compreJunto([racao.id])
    assert.equal(sugestoes[0]?.nome, 'Petisco Combo Teste')

    const carrinho = await client
      .get('/carrinho')
      .withSession({ carrinho_v2: [{ variacaoId: racao.variacoes[0].id, quantidade: 1 }] })
    carrinho.assertTextIncludes('Aproveite e leve também')
    carrinho.assertTextIncludes('Petisco Combo Teste')
  })

  test('não sugere o que já está no carrinho nem o que está esgotado', async ({ assert }) => {
    const racao = await criarProduto({ nome: 'Ração Solo Teste', pets: ['gatos'] })
    await criarProduto({ nome: 'Areia Esgotada Combo', pets: ['gatos'] }, [{ estoque: 0 }])
    const sugestoes = await new ProdutoService().compreJunto([racao.id], 20)
    const nomes = sugestoes.map((p) => p.nome)
    assert.notInclude(nomes, 'Ração Solo Teste')
    assert.notInclude(nomes, 'Areia Esgotada Combo')
  })

  test('"Comprar de novo" põe os itens do pedido no carrinho', async ({ client, assert }) => {
    const cliente = await criarUsuario()
    const produto = await criarProduto({ nome: 'Ração Repetida Teste' }, [{ estoque: 10 }])
    const pedido = await new PedidoService().criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 2 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )

    const resposta = await client
      .post(`/conta/pedidos/${pedido.id}/repetir`)
      .withCsrfToken()
      .loginAs(cliente)
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/carrinho')
    assert.deepEqual(resposta.session('carrinho_v2'), [
      { variacaoId: produto.variacoes[0].id, quantidade: 2 },
    ])

    // Pedido de outro cliente: 404
    const outro = await criarUsuario()
    const alheio = await client
      .post(`/conta/pedidos/${pedido.id}/repetir`)
      .withCsrfToken()
      .loginAs(outro)
    alheio.assertStatus(404)
  })
})
