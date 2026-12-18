import { test } from '@japa/runner'
import Categoria from '#models/categoria'
import { SecoesService } from '#services/secoes_service'
import { criarProduto, definirPagamentos, usarBancoDeTeste } from '#tests/helpers'

test.group('Loja - páginas públicas', (group) => {
  usarBancoDeTeste(group)

  test('home abre com menu e seções', async ({ client }) => {
    const resposta = await client.get('/')
    resposta.assertStatus(200)
    resposta.assertTextIncludes('Compre por tipo de pet')
    resposta.assertTextIncludes('href="/carrinho"')
  })

  test('home já mostra os produtos, sem precisar pesquisar', async ({ client, assert }) => {
    const produto = await criarProduto({ nome: 'Ração Logo na Home' })
    // Destaques vêm primeiro na lista da home
    produto.destaque = true
    await produto.save()
    const resposta = await client.get('/')
    resposta.assertTextIncludes('Ração Logo na Home')
    resposta.assertTextIncludes(`/produtos/${produto.slug}`)
    // A lista vem antes dos atalhos por pet
    const html = resposta.text()
    assert.isBelow(html.indexOf('Ração Logo na Home'), html.indexOf('Compre por tipo de pet'))
  })

  test('catálogo lista, busca e filtra por pet', async ({ client, assert }) => {
    await criarProduto({ nome: 'Arranhador Teste Xyz', pets: ['gatos'] })
    await criarProduto({ nome: 'Osso Teste Xyz', pets: ['caes'] })

    const busca = await client.get('/produtos').qs({ q: 'teste xyz' })
    busca.assertStatus(200)
    busca.assertTextIncludes('Arranhador Teste Xyz')
    busca.assertTextIncludes('Osso Teste Xyz')

    const gatos = await client.get('/produtos').qs({ q: 'teste xyz', pet: 'gatos' })
    gatos.assertTextIncludes('Arranhador Teste Xyz')
    assert.notInclude(gatos.text(), 'Osso Teste Xyz')
  })

  test('produto de cães e gatos aparece nos dois filtros', async ({ client, assert }) => {
    await criarProduto({ nome: 'Comedouro Duplo Xyz', pets: ['caes', 'gatos'] })
    for (const pet of ['caes', 'gatos']) {
      const resposta = await client.get('/produtos').qs({ q: 'duplo xyz', pet })
      resposta.assertTextIncludes('Comedouro Duplo Xyz')
    }
    const aves = await client.get('/produtos').qs({ q: 'duplo xyz', pet: 'aves' })
    assert.notInclude(aves.text(), 'Comedouro Duplo Xyz')
  })

  test('filtro inválido mostra o catálogo sem filtros', async ({ client }) => {
    const resposta = await client.get('/produtos').qs({ pet: 'dinossauros', page: 'abc' })
    resposta.assertStatus(200)
  })

  test('categoria existe, inexistente volta para o catálogo', async ({ client }) => {
    const racao = await client.get('/categorias/racao')
    racao.assertStatus(200)

    const inexistente = await client.get('/categorias/nao-existe').redirects(0)
    inexistente.assertStatus(302)
    inexistente.assertHeader('location', '/produtos')
  })

  test('página do produto mostra preço e variações', async ({ client }) => {
    const produto = await criarProduto({ nome: 'Coleira Teste Página', opcoes: ['Tamanho'] }, [
      { atributos: { Tamanho: 'P' }, preco: 25 },
      { atributos: { Tamanho: 'G' }, preco: 35 },
    ])

    const resposta = await client.get(`/produtos/${produto.slug}`)
    resposta.assertStatus(200)
    resposta.assertTextIncludes('Coleira Teste Página')
    resposta.assertTextIncludes('R$ 25,00')
    resposta.assertTextIncludes('Tamanho')
  })

  test('produto escondido ou inexistente dá 404', async ({ client }) => {
    const oculto = await criarProduto({ ativo: false })
    const pagina1 = await client.get(`/produtos/${oculto.slug}`)
    pagina1.assertStatus(404)
    const pagina2 = await client.get('/produtos/nao-existe-mesmo')
    pagina2.assertStatus(404)
  })

  test('rota desconhecida responde 404', async ({ client }) => {
    // Fora de produção o Adonis mostra a página de erro de desenvolvimento;
    // em produção aparece pages/errors/not_found
    const resposta = await client.get('/pagina-que-nao-existe')
    resposta.assertStatus(404)
  })

  test('categoria escondida some do menu e dá redirect', async ({ client, assert }) => {
    const acessorios = await Categoria.findByOrFail('slug', 'acessorios')
    const todas = await Categoria.all()
    await new SecoesService().salvar(
      todas.filter((c) => c.id !== acessorios.id).map((c) => c.id),
      ['caes', 'gatos']
    )

    const home = await client.get('/')
    assert.notInclude(home.text(), '/categorias/acessorios')
    const categoria = await client.get('/categorias/acessorios').redirects(0)
    categoria.assertStatus(302)
  })

  test('cartão desligado: produto não mostra preço no cartão', async ({ client, assert }) => {
    await definirPagamentos(['pix', 'entrega', 'retirada'])
    const produto = await criarProduto({ nome: 'Produto Sem Cartão' }, [
      { preco: 50, precoCartao: 55 },
    ])
    const resposta = await client.get(`/produtos/${produto.slug}`)
    assert.notInclude(resposta.text(), 'no cartão')
    resposta.assertTextIncludes('Pagamento por Pix, na entrega ou na loja')
  })
})
