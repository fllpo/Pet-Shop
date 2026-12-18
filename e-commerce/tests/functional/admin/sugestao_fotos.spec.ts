import { test } from '@japa/runner'
import env from '#start/env'
import Produto from '#models/produto'
import { BuscaImagensService } from '#services/busca_imagens_service'
import { ImagemService } from '#services/imagem_service'
import { criarProduto, criarUsuario, formularioProduto, usarBancoDeTeste } from '#tests/helpers'

const json = (dados: unknown) =>
  new Response(JSON.stringify(dados), { headers: { 'Content-Type': 'application/json' } })

function semChaves() {
  env.set('BUSCA_IMAGENS_SERPER_KEY', '')
  env.set('BUSCA_IMAGENS_BRAVE_KEY', '')
  BuscaImagensService.limparCache()
}

test.group('Sugestão de fotos | serviço', (group) => {
  group.each.setup(() => {
    semChaves()
    return semChaves
  })

  test('Serper: lê o formato do Google Imagens e descarta fotos ruins', async ({ assert }) => {
    env.set('BUSCA_IMAGENS_SERPER_KEY', 'chave-serper')
    const chamadas: Array<{ url: string; init: RequestInit }> = []
    const servico = new BuscaImagensService(async (url, init) => {
      chamadas.push({ url, init })
      return json({
        images: [
          {
            title: 'Golden Mini Bits',
            imageUrl: 'https://loja.com/golden.jpg',
            thumbnailUrl: 'https://t.gstatic.com/1',
            imageWidth: 800,
            imageHeight: 800,
            domain: 'loja.com',
          },
          {
            title: 'Animada',
            imageUrl: 'https://x.com/a.gif',
            thumbnailUrl: 'https://t.gstatic.com/2',
            imageWidth: 800,
            imageHeight: 800,
          },
          {
            title: 'Pequena',
            imageUrl: 'https://x.com/p.jpg',
            thumbnailUrl: 'https://t.gstatic.com/3',
            imageWidth: 90,
            imageHeight: 90,
          },
          {
            title: 'Sem https',
            imageUrl: 'http://x.com/h.jpg',
            thumbnailUrl: 'https://t.gstatic.com/4',
            imageWidth: 800,
          },
          {
            title: 'Repetida',
            imageUrl: 'https://loja.com/golden.jpg',
            thumbnailUrl: 'https://t.gstatic.com/5',
            imageWidth: 800,
          },
        ],
      })
    })

    const fotos = await servico.buscar('Ração Golden Mini Bits')
    assert.deepEqual(
      fotos.map((f) => f.url),
      ['https://loja.com/golden.jpg']
    )
    assert.equal(chamadas[0].url, 'https://google.serper.dev/images')
    assert.equal((chamadas[0].init.headers as Record<string, string>)['X-API-KEY'], 'chave-serper')
    assert.include(String(chamadas[0].init.body), '"gl":"br"')

    // A mesma busca vem do cache, sem gastar outra consulta
    await servico.buscar('ração golden mini bits')
    assert.lengthOf(chamadas, 1)
  })

  test('Brave: lê o formato da busca de imagens', async ({ assert }) => {
    env.set('BUSCA_IMAGENS_BRAVE_KEY', 'chave-brave')
    let chamada = ''
    const servico = new BuscaImagensService(async (url) => {
      chamada = url
      return json({
        results: [
          {
            title: 'Areia Golcat',
            source: 'petz.com.br',
            thumbnail: { src: 'https://imgs.search.brave.com/1' },
            properties: { url: 'https://petz.com.br/areia.png', width: 600, height: 600 },
          },
        ],
      })
    })
    const [foto] = await servico.buscar('Areia Golcat 4 kg')
    assert.equal(foto.url, 'https://petz.com.br/areia.png')
    assert.equal(foto.miniatura, 'https://imgs.search.brave.com/1')
    assert.match(chamada, /^https:\/\/api\.search\.brave\.com\/res\/v1\/images\/search\?q=Areia/)
    assert.include(chamada, 'country=BR')
  })

  test('sem chave não consulta nada; erro do serviço vira mensagem', async ({ assert }) => {
    let chamou = false
    const semChave = new BuscaImagensService(async () => {
      chamou = true
      return json({})
    })
    assert.isNull(semChave.provedor)
    assert.deepEqual(await semChave.buscar('qualquer coisa'), [])
    assert.isFalse(chamou)

    env.set('BUSCA_IMAGENS_SERPER_KEY', 'chave')
    const comErro = new BuscaImagensService(async () => new Response('{}', { status: 403 }))
    await assert.rejects(() => comErro.buscar('teste de erro'), /não respondeu/)
  })
})

test.group('Sugestão de fotos | painel', (group) => {
  usarBancoDeTeste(group)
  group.each.setup(() => {
    semChaves()
    return semChaves
  })

  test('sem chave: avisa e manda para o Google Imagens', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const resposta = await client
      .get('/admin/imagens/sugestoes')
      .qs({ q: 'Ração Golden' })
      .loginAs(admin)
    assert.deepEqual(resposta.body(), {
      configurado: false,
      fotos: [],
      googleImagens: 'https://www.google.com/search?tbm=isch&q=Ra%C3%A7%C3%A3o%20Golden',
    })

    const cliente = await criarUsuario()
    const negado = await client.get('/admin/imagens/sugestoes').qs({ q: 'x' }).loginAs(cliente)
    negado.assertStatus(404)
  })

  test('com chave: miniaturas passam pelo próprio site', async ({ client, assert, cleanup }) => {
    env.set('BUSCA_IMAGENS_SERPER_KEY', 'chave')
    const original = BuscaImagensService.prototype.buscar
    BuscaImagensService.prototype.buscar = async () => [
      {
        miniatura: 'https://t.gstatic.com/1',
        url: 'https://loja.com/a.jpg',
        titulo: 'A',
        origem: 'loja.com',
        largura: 800,
        altura: 800,
      },
    ]
    cleanup(() => {
      BuscaImagensService.prototype.buscar = original
    })
    const admin = await criarUsuario({ isAdmin: true })
    const resposta = await client.get('/admin/imagens/sugestoes').qs({ q: 'Ração' }).loginAs(admin)
    const [foto] = resposta.body().fotos
    assert.equal(foto.url, 'https://loja.com/a.jpg')
    assert.equal(foto.miniatura, '/admin/imagens/miniatura?url=https%3A%2F%2Ft.gstatic.com%2F1')
  })

  test('miniatura recusa rede interna e link inválido', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    for (const url of [
      'http://169.254.169.254/latest/meta-data',
      'http://localhost:3333/',
      'nada',
    ]) {
      const resposta = await client.get('/admin/imagens/miniatura').qs({ url }).loginAs(admin)
      resposta.assertStatus(404)
    }
  })

  test('foto escolhida (principal e variação) é baixada ao salvar', async ({
    client,
    assert,
    cleanup,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Ração Foto Sugerida' })
    const baixadas: Array<{ link: string; removerFundo?: boolean }> = []
    const original = ImagemService.prototype.salvarDeLink
    ImagemService.prototype.salvarDeLink = async function (link, _pasta, _deps, opcoes) {
      baixadas.push({ link, removerFundo: opcoes?.removerFundo })
      return `sugerida-${baixadas.length}.webp`
    }
    cleanup(() => {
      ImagemService.prototype.salvarDeLink = original
    })

    const campos = formularioProduto({ nome: 'Ração Foto Sugerida' }, [
      { id: produto.variacoes[0].id, preco: '50,00', estoque: 3 },
    ])
    const resposta = await client
      .post(`/admin/produtos/${produto.id}`)
      .qs({ _method: 'PUT' })
      .form({
        ...campos,
        'imagemLink': 'https://loja.com/principal.jpg',
        'variacoes[0][imagem_link]': 'https://loja.com/variacao.jpg',
        'opcaoFundo': '1',
      })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')

    assert.deepEqual(baixadas, [
      { link: 'https://loja.com/principal.jpg', removerFundo: false },
      { link: 'https://loja.com/variacao.jpg', removerFundo: false },
    ])
    const salvo = await Produto.query().where('id', produto.id).preload('variacoes').firstOrFail()
    assert.equal(salvo.imagem, 'sugerida-1.webp')
    assert.equal(salvo.variacoes[0].imagem, 'sugerida-2.webp')
  })

  test('link que não baixa: avisa e não salva nada', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Ração Link Ruim' })
    const campos = formularioProduto({ nome: 'Ração Link Ruim Mudado' }, [
      { id: produto.variacoes[0].id, preco: '50,00', estoque: 3 },
    ])
    const resposta = await client
      .post(`/admin/produtos/${produto.id}`)
      .qs({ _method: 'PUT' })
      .form({ ...campos, imagemLink: 'http://169.254.169.254/foto.jpg' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    assert.match(String(resposta.flashMessage('erro')), /^Não deu para baixar a foto escolhida/)
    await produto.refresh()
    assert.equal(produto.nome, 'Ração Link Ruim', 'nada foi gravado')
  })

  test('formulário tem o botão de sugerir e o painel de fotos', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const pagina = await client.get('/admin/produtos/novo').loginAs(admin)
    pagina.assertTextIncludes('Sugerir fotos')
    pagina.assertTextIncludes('data-dialogo-fotos')
    pagina.assertTextIncludes('name="imagemLink"')
  })
})
