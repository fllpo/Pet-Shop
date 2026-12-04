import { test } from '@japa/runner'
import { criarProduto, usarBancoDeTeste } from '#tests/helpers'

test.group('Carrinho - pelo site', (group) => {
  usarBancoDeTeste(group)

  test('carrinho vazio abre normalmente', async ({ client }) => {
    const resposta = await client.get('/carrinho')
    resposta.assertStatus(200)
  })

  test('adiciona, muda a quantidade e remove um item', async ({ client, assert }) => {
    const produto = await criarProduto({ nome: 'Petisco Teste Carrinho' }, [
      { preco: 12, estoque: 10 },
    ])
    const variacao = produto.variacoes[0]

    const adicionar = await client
      .post('/carrinho')
      .form({ variacaoId: variacao.id, quantidade: 2 })
      .withCsrfToken()
      .redirects(0)
    adicionar.assertStatus(302)
    adicionar.assertFlashMessage('sucesso')
    adicionar.assertSession('carrinho_v2', [{ variacaoId: variacao.id, quantidade: 2 }])

    const pagina = await client
      .get('/carrinho')
      .withSession({ carrinho_v2: [{ variacaoId: variacao.id, quantidade: 2 }] })
    pagina.assertTextIncludes('Petisco Teste Carrinho')
    pagina.assertTextIncludes('R$ 24,00')

    const atualizar = await client
      .put(`/carrinho/${variacao.id}`)
      .form({ quantidade: 5 })
      .withSession({ carrinho_v2: [{ variacaoId: variacao.id, quantidade: 2 }] })
      .withCsrfToken()
      .redirects(0)
    atualizar.assertSession('carrinho_v2', [{ variacaoId: variacao.id, quantidade: 5 }])

    const remover = await client
      .delete(`/carrinho/${variacao.id}`)
      .withSession({ carrinho_v2: [{ variacaoId: variacao.id, quantidade: 5 }] })
      .withCsrfToken()
      .redirects(0)
    assert.deepEqual(remover.session().carrinho_v2, [])
  })

  test('não deixa passar do estoque', async ({ client }) => {
    const produto = await criarProduto({}, [{ estoque: 1 }])
    const resposta = await client
      .post('/carrinho')
      .form({ variacaoId: produto.variacoes[0].id, quantidade: 3 })
      .withCsrfToken()
      .redirects(0)
    resposta.assertFlashMessage('erro')
  })

  test('formulário sem token CSRF é recusado', async ({ client, assert }) => {
    const produto = await criarProduto()
    const resposta = await client
      .post('/carrinho')
      .form({ variacaoId: produto.variacoes[0].id })
      .redirects(0)
    // O Shield devolve o visitante para a página anterior sem executar a ação
    resposta.assertStatus(302)
    assert.isUndefined(resposta.session().carrinho_v2)
  })
})
