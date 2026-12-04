import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import ProdutoVariacao from '#models/produto_variacao'
import { ProdutoService } from '#services/produto_service'
import { criarProduto, criarUsuario } from '#tests/helpers'
import { PedidoService } from '#services/pedido_service'
import { SecoesService } from '#services/secoes_service'

test.group('Produtos com variações', (group) => {
  group.each.setup(async () => {
    SecoesService.limparCache()
    const rollback = await testUtils.db().withGlobalTransaction()
    // A transação é desfeita no fim do teste; o cache das seções também precisa ser
    return async () => {
      await rollback()
      SecoesService.limparCache()
    }
  })

  test('descrição segue a ordem das opções do produto', async ({ assert }) => {
    const produto = await criarProduto({ opcoes: ['Tamanho', 'Cor'] }, [
      { atributos: { Cor: 'Azul', Tamanho: 'M' } },
    ])
    const variacao = await ProdutoVariacao.query()
      .where('id', produto.variacoes[0].id)
      .preload('produto')
      .firstOrFail()
    assert.equal(variacao.descricao, 'M / Azul')
  })

  test('variação principal é a mais barata com estoque', async ({ assert }) => {
    const produto = await criarProduto({ opcoes: ['Peso'] }, [
      { atributos: { Peso: '1 kg' }, preco: 20, estoque: 0 },
      { atributos: { Peso: '3 kg' }, preco: 50, estoque: 4 },
      { atributos: { Peso: '15 kg' }, preco: 180, estoque: 4 },
    ])
    assert.equal(produto.variacaoPrincipal?.preco, 50)
    assert.isTrue(produto.temFaixaDePreco)
  })

  test('salvar sincroniza as variações (cria, atualiza e remove)', async ({ assert }) => {
    const servico = new ProdutoService()
    const produto = await servico.salvar(null, {
      nome: 'Coleira Teste',
      opcoes: ['Tamanho'],
      detalhes: { Material: 'Nylon' },
      ativo: true,
      destaque: false,
      variacoes: [
        { atributos: { Tamanho: 'P' }, preco: 20, estoque: 1, ativo: true },
        { atributos: { Tamanho: 'G' }, preco: 30, estoque: 1, ativo: true },
      ],
    })
    await produto.load('variacoes')
    const p = produto.variacoes.find((v) => v.atributos.Tamanho === 'P')!

    await servico.salvar(produto, {
      nome: 'Coleira Teste',
      opcoes: ['Tamanho'],
      detalhes: {},
      ativo: true,
      destaque: false,
      variacoes: [
        { id: p.id, atributos: { Tamanho: 'P' }, preco: 25, estoque: 7, ativo: true },
        { atributos: { Tamanho: 'M' }, preco: 27, estoque: 2, ativo: true },
      ],
    })

    await produto.load('variacoes')
    assert.deepEqual(
      produto.variacoes.map((v) => [v.atributos.Tamanho, v.preco, v.estoque]),
      [
        ['P', 25, 7],
        ['M', 27, 2],
      ]
    )
    assert.equal(produto.variacoes[0].id, p.id, 'mantém o id da variação editada')
    assert.equal(produto.slug, 'coleira-teste')
  })

  test('excluir produto já vendido apenas o esconde', async ({ assert }) => {
    const servico = new ProdutoService()
    const usuario = await criarUsuario()
    const produto = await criarProduto()
    await new PedidoService().criar(
      usuario.id,
      [{ variacaoId: produto.variacoes[0].id, quantidade: 1 }],
      {
        tipoEntrega: 'retirada',
        formaPagamento: 'pix',
      }
    )

    assert.equal(await servico.excluir(produto), 'ocultado')
    await produto.refresh()
    assert.isFalse(produto.ativo)

    const novo = await criarProduto()
    assert.equal(await servico.excluir(novo), 'excluido')
  })

  test('catálogo filtra por busca e esconde produtos ocultos', async ({ assert }) => {
    const servico = new ProdutoService()
    await criarProduto({ nome: 'Arranhador Zebra Teste' })
    await criarProduto({ nome: 'Arranhador Zebra Oculto', ativo: false })

    const pagina = await servico.catalogo({ q: 'zebra' })
    assert.deepEqual(
      pagina.all().map((p) => p.nome),
      ['Arranhador Zebra Teste']
    )
  })

  test('pets escondidos no painel somem do catálogo', async ({ assert }) => {
    const servico = new ProdutoService()
    await criarProduto({ nome: 'Aquário Teste Zebra', pet: 'peixes' })
    await criarProduto({ nome: 'Coleira Teste Zebra', pet: 'caes' })

    await new SecoesService().salvar([], ['caes'])

    const pagina = await servico.catalogo({ q: 'teste zebra' })
    assert.deepEqual(
      pagina.all().map((p) => p.nome),
      ['Coleira Teste Zebra']
    )
  })
})
