import { test } from '@japa/runner'
import Categoria from '#models/categoria'
import Produto from '#models/produto'
import { itensParaPosts, textoMedida } from '#services/posts_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Painel | gerador de posts', (group) => {
  usarBancoDeTeste(group)

  test('cada variação vira um post com os dados do cadastro', async ({ assert }) => {
    const categoria = await Categoria.firstOrCreate(
      { slug: 'racao' },
      { nome: 'Ração', ordem: 1, visivel: true }
    )
    const criado = await criarProduto(
      {
        nome: 'Ração Golden Post',
        opcoes: ['Peso', 'Fase'],
        pets: ['caes', 'gatos'],
        categoriaId: categoria.id,
      },
      [
        { atributos: { Fase: 'Adulto', Peso: '15 kg' }, preco: 170, estoque: 4 },
        {
          atributos: { Fase: 'Filhote', Peso: '3 kg' },
          preco: 49.9,
          precoAntigo: 59.9,
          estoque: 0,
        },
      ]
    )
    criado.marca = 'Golden'
    criado.detalhes = { Material: 'Grão', Sabor: 'Frango e arroz' }
    criado.imagem = 'foto-principal.webp'
    await criado.save()
    criado.variacoes[1].imagem = 'https://outro-site.com/foto.jpg'
    await criado.variacoes[1].save()

    const produto = await Produto.query()
      .where('id', criado.id)
      .preload('variacoes')
      .preload('categoria')
      .firstOrFail()
    const [adulto, filhote] = itensParaPosts([produto])

    assert.equal(adulto.nome, 'Ração Golden Post')
    assert.equal(adulto.marca, '', 'a marca já está no nome')
    // Peso vai para o selo do preço; o resto vira etiqueta, fase e sabor primeiro
    assert.equal(adulto.medida, '15 kg')
    assert.deepEqual(adulto.infos, [
      { nome: 'Fase', valor: 'Adulto' },
      { nome: 'Sabor', valor: 'Frango e arroz' },
      { nome: 'Material', valor: 'Grão' },
    ])
    assert.equal(adulto.para, 'cães e gatos')
    assert.equal(adulto.preco, '170,00')
    assert.equal(adulto.antigo, '')
    assert.equal(adulto.selo, 'DESTAQUE DA LOJA')
    assert.equal(adulto.imagem, '/images/uploads/produtos/foto-principal.webp')
    assert.equal(adulto.categoria, 'Ração')

    assert.equal(filhote.antigo, '59,90')
    assert.equal(filhote.selo, 'PROMOÇÃO')
    assert.isTrue(filhote.oferta)
    assert.isNull(filhote.imagem, 'foto de outro site estragaria o PNG')
  })

  test('tamanho em letra ganha o nome; sem medida, fica vazio', async ({ assert }) => {
    assert.equal(textoMedida('Tamanho', 'G'), 'Tamanho G')
    assert.equal(textoMedida('Tamanho', '60 cm x 60 cm'), '60 cm x 60 cm')

    const criado = await criarProduto({ nome: 'Coleira Sem Medida', opcoes: ['Cor'] }, [
      { atributos: { Cor: 'Azul' } },
    ])
    const produto = await Produto.query()
      .where('id', criado.id)
      .preload('variacoes')
      .preload('categoria')
      .firstOrFail()
    const [item] = itensParaPosts([produto])
    assert.equal(item.medida, '')
    assert.deepEqual(item.infos, [{ nome: 'Cor', valor: 'Azul' }])
  })

  test('página do painel traz os produtos e é só para administradores', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    await criarProduto({ nome: 'Arranhador Post Teste' }, [{ preco: 29.9 }])

    const pagina = await client.get('/admin/posts').loginAs(admin)
    pagina.assertStatus(200)
    pagina.assertTextIncludes('data-gerador-posts')
    pagina.assertTextIncludes('"nome":"Arranhador Post Teste"')
    pagina.assertTextIncludes('"preco":"29,90"')
    pagina.assertTextIncludes('"wpp":')

    const negado = await client.get('/admin/posts').loginAs(cliente)
    negado.assertStatus(404)
  })
})
