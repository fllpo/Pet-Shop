import { test } from '@japa/runner'
import VendaBalcao from '#models/venda_balcao'
import ProdutoVariacao from '#models/produto_variacao'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const venda = (variacaoId: string, quantidade = 1, preco: number | null = null) => ({
  balcao_v1: [{ variacaoId, quantidade, preco }],
})

test.group('Painel | venda no balcão', (group) => {
  usarBancoDeTeste(group)

  test('só a equipe entra', async ({ client }) => {
    const cliente = await criarUsuario()
    const resposta = await client.get('/admin/balcao').loginAs(cliente).redirects(0)
    // O painel se esconde de quem não é da equipe
    resposta.assertStatus(404)
  })

  test('busca, adiciona e mostra a venda', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Areia Balcão Qwz' }, [{ preco: 25, estoque: 7 }])

    const busca = await client.get('/admin/balcao').qs({ q: 'Balcão Qwz' }).loginAs(admin)
    busca.assertStatus(200)
    busca.assertTextIncludes('Areia Balcão Qwz')
    busca.assertTextIncludes('Estoque 7')

    const adicionar = await client
      .post('/admin/balcao/itens')
      .form({ variacaoId: produto.variacoes[0].id, quantidade: 2 })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    adicionar.assertStatus(302)
    adicionar.assertSession('balcao_v1', [
      { variacaoId: produto.variacoes[0].id, quantidade: 2, preco: null },
    ])
  })

  test('código exato (leitor de código de barras) entra direto na venda', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Petisco Código' })
    const variacao = produto.variacoes[0]
    variacao.sku = 'LS-BALCAO-789'
    await variacao.save()

    const resposta = await client
      .post('/admin/balcao/buscar')
      .form({ q: 'ls-balcao-789' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/admin/balcao')
    resposta.assertSession('balcao_v1', [{ variacaoId: variacao.id, quantidade: 1, preco: null }])
  })

  test('registrar dá baixa no estoque, guarda o preço mudado e limpa a venda', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Ração Balcão' }, [{ preco: 100, estoque: 10 }])
    const variacao = produto.variacoes[0]

    const resposta = await client
      .post('/admin/balcao/vendas')
      .form({ formaPagamento: 'dinheiro', observacao: 'cliente da rua' })
      .withSession(venda(variacao.id, 3, 90))
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertSessionMissing('balcao_v1')

    await variacao.refresh()
    assert.equal(variacao.estoque, 7)
    const registrada = await VendaBalcao.query()
      .where('usuario_id', admin.id)
      .preload('itens')
      .firstOrFail()
    assert.equal(registrada.total, 270)
    assert.equal(registrada.formaPagamento, 'dinheiro')
    assert.equal(registrada.itens[0].precoUnitario, 90)
    assert.equal(registrada.itens[0].produtoNome, 'Ração Balcão')
  })

  test('vendendo mais que o estoque do site, ele fica em 0 e a falta fica guardada', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({}, [{ estoque: 1 }])
    const variacao = produto.variacoes[0]

    const resposta = await client
      .post('/admin/balcao/vendas')
      .form({ formaPagamento: 'pix' })
      .withSession(venda(variacao.id, 3))
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('aviso')

    await variacao.refresh()
    assert.equal(variacao.estoque, 0)
    const registrada = await VendaBalcao.query()
      .where('usuario_id', admin.id)
      .preload('itens')
      .firstOrFail()
    assert.equal(registrada.itens[0].faltouNoEstoque, 2)
  })

  test('cancelar devolve o estoque uma vez só', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({}, [{ estoque: 5 }])
    const variacao = produto.variacoes[0]

    await client
      .post('/admin/balcao/vendas')
      .form({ formaPagamento: 'debito' })
      .withSession(venda(variacao.id, 2))
      .withCsrfToken()
      .loginAs(admin)
    const registrada = await VendaBalcao.query().where('usuario_id', admin.id).firstOrFail()
    const depoisDaVenda = await ProdutoVariacao.findOrFail(variacao.id)
    assert.equal(depoisDaVenda.estoque, 3)

    for (let vez = 0; vez < 2; vez++) {
      await client
        .post(`/admin/balcao/vendas/${registrada.id}/cancelar`)
        .withCsrfToken()
        .loginAs(admin)
    }
    await variacao.refresh()
    assert.equal(variacao.estoque, 5)
    await registrada.refresh()
    assert.isNotNull(registrada.canceladaEm)
  })

  test('venda sem forma de pagamento é recusada e não mexe no estoque', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({}, [{ estoque: 5 }])
    await client
      .post('/admin/balcao/vendas')
      .form({ formaPagamento: 'fiado' })
      .withSession(venda(produto.variacoes[0].id, 1))
      .withCsrfToken()
      .loginAs(admin)
    await produto.variacoes[0].refresh()
    assert.equal(produto.variacoes[0].estoque, 5)
  })
})
