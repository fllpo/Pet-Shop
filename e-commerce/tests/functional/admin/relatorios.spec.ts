import { test } from '@japa/runner'
import { PedidoService } from '#services/pedido_service'
import { RelatorioService, variacao } from '#services/relatorio_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Painel | relatórios', (group) => {
  usarBancoDeTeste(group)

  test('variação percentual', ({ assert }) => {
    assert.equal(variacao(150, 100), 50)
    assert.equal(variacao(50, 100), -50)
    assert.isNull(variacao(10, 0))
  })

  test('soma vendas, ignora cancelados e lista os mais vendidos', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    const produto = await criarProduto({ nome: 'Ração Relatório Teste' }, [
      { preco: 100, estoque: 50 },
    ])
    const pedidos = new PedidoService()
    const antes = await new RelatorioService().gerar(7)

    await pedidos.criar(cliente.id, [{ variacaoId: produto.variacoes[0].id, quantidade: 2 }], {
      tipoEntrega: 'retirada',
      formaPagamento: 'pix',
    })
    const cancelado = await pedidos.criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    await pedidos.atualizarStatus(cancelado, 'cancelado')

    const depois = await new RelatorioService().gerar(7)
    assert.equal(depois.atual.pedidos - antes.atual.pedidos, 1)
    assert.closeTo(depois.atual.faturamento - antes.atual.faturamento, 200, 0.001)
    assert.equal(depois.cancelados.pedidos - antes.cancelados.pedidos, 1)
    assert.lengthOf(depois.serie, 7)
    const item = depois.maisVendidos.find((i) => i.nome === 'Ração Relatório Teste')
    assert.equal(item?.quantidade, 2)

    const pagina = await client.get('/admin/relatorios').qs({ dias: 7 }).loginAs(admin)
    pagina.assertStatus(200)
    pagina.assertTextIncludes('Ração Relatório Teste')
    pagina.assertTextIncludes('Ver em tabela')

    const anual = await client.get('/admin/relatorios').qs({ dias: 365 }).loginAs(admin)
    anual.assertStatus(200)
    const invalido = await client.get('/admin/relatorios').qs({ dias: 'abc' }).loginAs(admin)
    invalido.assertStatus(200)
  })

  test('cliente comum não vê relatórios', async ({ client }) => {
    const cliente = await criarUsuario()
    const resposta = await client.get('/admin/relatorios').loginAs(cliente)
    resposta.assertStatus(404)
  })

  test('menu do painel mostra os pedidos aguardando', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    const produto = await criarProduto()
    await new PedidoService().criar(
      cliente.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      { tipoEntrega: 'retirada', formaPagamento: 'pix' }
    )
    const resposta = await client.get('/admin/produtos').loginAs(admin)
    resposta.assertTextIncludes('pedidos aguardando')
  })
})
