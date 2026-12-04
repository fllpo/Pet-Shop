import { test } from '@japa/runner'
import Produto from '#models/produto'
import Categoria from '#models/categoria'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

/** Monta o formulário do painel no formato que o navegador envia */
function formularioProduto(
  dados: { nome: string; categoriaId?: number; opcoes?: string[] },
  variacoes: { valores?: string[]; preco: string; estoque: number; id?: string }[]
) {
  const campos: Record<string, string | number> = {
    nome: dados.nome,
    ativo: 1,
  }
  if (dados.categoriaId) campos.categoriaId = dados.categoriaId
  ;(dados.opcoes ?? []).forEach((o, i) => (campos[`opcoes[${i}]`] = o))
  variacoes.forEach((v, i) => {
    if (v.id) campos[`variacoes[${i}][id]`] = v.id
    campos[`variacoes[${i}][preco]`] = v.preco
    campos[`variacoes[${i}][estoque]`] = v.estoque
    campos[`variacoes[${i}][ativo]`] = 1
    ;(v.valores ?? []).forEach((valor, k) => (campos[`variacoes[${i}][valores][${k}]`] = valor))
  })
  return campos
}

test.group('Painel - produtos', (group) => {
  usarBancoDeTeste(group)

  test('lista e abre o formulário de novo produto', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    await criarProduto({ nome: 'Produto Listado Painel' })

    const lista = await client.get('/admin/produtos').loginAs(admin)
    lista.assertStatus(200)
    lista.assertTextIncludes('Produto Listado Painel')
    const pagina1 = await client.get('/admin/produtos/novo').loginAs(admin)
    pagina1.assertStatus(200)
  })

  test('cadastra produto com variações e preço no formato brasileiro', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const acessorios = await Categoria.findByOrFail('slug', 'acessorios')

    const resposta = await client
      .post('/admin/produtos')
      .fields(
        formularioProduto(
          { nome: 'Peitoral Teste Painel', categoriaId: acessorios.id, opcoes: ['Tamanho'] },
          [
            { valores: ['P'], preco: '1.129,90', estoque: 3 },
            { valores: ['G'], preco: '89,90', estoque: 0 },
          ]
        )
      )
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertFlashMessage('sucesso')

    const produto = await Produto.query()
      .where('nome', 'Peitoral Teste Painel')
      .preload('variacoes')
      .firstOrFail()
    assert.equal(produto.slug, 'peitoral-teste-painel')
    assert.equal(produto.categoriaId, acessorios.id)
    assert.sameMembers(
      produto.variacoes.map((v) => v.preco),
      [1129.9, 89.9]
    )
  })

  test('recusa variações repetidas ou preço inválido', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })

    const repetidas = await client
      .post('/admin/produtos')
      .fields(
        formularioProduto({ nome: 'Produto Repetido', opcoes: ['Cor'] }, [
          { valores: ['Azul'], preco: '10', estoque: 1 },
          { valores: ['azul'], preco: '12', estoque: 1 },
        ])
      )
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    repetidas.assertFlashMessage('erro')

    const precoRuim = await client
      .post('/admin/produtos')
      .fields(formularioProduto({ nome: 'Produto Preço Ruim' }, [{ preco: '12,345', estoque: 1 }]))
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    assert.include(Object.keys(precoRuim.flashMessages().inputErrorsBag), 'variacoes.0.preco')
  })

  test('edita: muda preço e remove variação', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Produto Para Editar', opcoes: ['Peso'] }, [
      { atributos: { Peso: '1 kg' }, preco: 20 },
      { atributos: { Peso: '3 kg' }, preco: 50 },
    ])
    const mantida = produto.variacoes.find((v) => v.atributos.Peso === '1 kg')!

    const pagina2 = await client.get(`/admin/produtos/${produto.id}`).loginAs(admin)
    pagina2.assertStatus(200)
    const resposta = await client
      .put(`/admin/produtos/${produto.id}`)
      .fields(
        formularioProduto({ nome: 'Produto Para Editar', opcoes: ['Peso'] }, [
          { id: mantida.id, valores: ['1 kg'], preco: '22,50', estoque: 9 },
        ])
      )
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')

    await produto.load('variacoes')
    assert.lengthOf(produto.variacoes, 1)
    assert.equal(produto.variacoes[0].preco, 22.5)
    assert.equal(produto.variacoes[0].estoque, 9)
  })

  test('exclui produto nunca vendido', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto()
    const resposta = await client
      .delete(`/admin/produtos/${produto.id}`)
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')
    assert.isNull(await Produto.find(produto.id))
  })
})
