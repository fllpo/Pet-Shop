import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { CarrinhoService, ErroCarrinho } from '#services/carrinho_service'
import { criarProduto, sessaoFalsa } from '#tests/helpers'

const carrinho = new CarrinhoService()

test.group('Carrinho', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('guarda só a referência e calcula com o preço do banco', async ({ assert }) => {
    const sessao = sessaoFalsa()
    const produto = await criarProduto({}, [{ preco: 50 }])
    const variacao = produto.variacoes[0]

    await carrinho.adicionar(sessao, variacao.id, 2)
    variacao.preco = 60
    await variacao.save()

    const atual = await carrinho.obter(sessao)
    assert.equal(atual.subtotal, 120)
    assert.equal(carrinho.contar(sessao), 2)
    assert.deepEqual(sessao.get('carrinho_v2'), [{ variacaoId: variacao.id, quantidade: 2 }])
  })

  test('soma ao item existente e respeita o estoque', async ({ assert }) => {
    const sessao = sessaoFalsa()
    const produto = await criarProduto({}, [{ estoque: 3 }])
    const variacao = produto.variacoes[0]

    await carrinho.adicionar(sessao, variacao.id, 2)
    await assert.rejects(() => carrinho.adicionar(sessao, variacao.id, 2), ErroCarrinho)
    assert.equal(carrinho.contar(sessao), 2)
  })

  test('não aceita variação escondida', async ({ assert }) => {
    const sessao = sessaoFalsa()
    const produto = await criarProduto({}, [{ ativo: false }])
    const variacao = produto.variacoes[0]
    await assert.rejects(() => carrinho.adicionar(sessao, variacao.id, 1), ErroCarrinho)
  })

  test('ajusta o carrinho quando o estoque baixa ou o produto some', async ({ assert }) => {
    const sessao = sessaoFalsa()
    const produto = await criarProduto({}, [
      { estoque: 5 },
      { estoque: 5, atributos: { Cor: 'Azul' } },
    ])
    const [a, b] = produto.variacoes

    await carrinho.adicionar(sessao, a.id, 4)
    await carrinho.adicionar(sessao, b.id, 1)
    a.estoque = 2
    await a.save()
    b.ativo = false
    await b.save()

    const atual = await carrinho.obter(sessao)
    assert.isTrue(atual.houveAjuste)
    assert.lengthOf(atual.itens, 1)
    assert.equal(atual.itens[0].quantidade, 2)
    assert.equal(carrinho.contar(sessao), 2)
  })

  test('ignora dados estranhos gravados na sessão', async ({ assert }) => {
    const sessao = sessaoFalsa()
    sessao.put('carrinho_v2', [
      { variacaoId: 1, quantidade: -3 },
      'lixo',
      { variacaoId: 'x', quantidade: 1.5 },
    ])
    assert.equal(carrinho.contar(sessao), 0)
  })
})
