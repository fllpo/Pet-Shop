import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import Produto from '#models/produto'
import type Usuario from '#models/usuario'
import { mensagemDeErro } from '#controllers/admin/produtos_controller'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const desescapar = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

/**
 * Lê o formulário de edição como um navegador sem JavaScript enviaria: todos
 * os campos que vêm no HTML, inclusive a tabela de variações.
 */
async function formularioDaPagina(client: ApiClient, admin: Usuario, produtoId: string) {
  const pagina = await client.get(`/admin/produtos/${produtoId}`).loginAs(admin)
  pagina.assertStatus(200)
  const html = pagina.text()
  const inicio = html.indexOf('id="form-produto"')
  const trecho = html.slice(inicio, html.indexOf('</form>', inicio))
  const form: Record<string, string> = {}
  for (const [, attrs] of trecho.matchAll(/<input([^>]*)>/g)) {
    const nome = attrs.match(/name="([^"]*)"/)?.[1]
    if (!nome || nome === '_csrf' || /type="file"/.test(attrs)) continue
    if (/type="(checkbox|radio)"/.test(attrs) && !/\bchecked\b/.test(attrs)) continue
    form[nome] = desescapar(attrs.match(/value="([^"]*)"/)?.[1] ?? '')
  }
  for (const [, nome, valor] of trecho.matchAll(
    /<textarea[^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/textarea>/g
  )) {
    form[nome] = desescapar(valor)
  }
  for (const [, nome, opcoes] of trecho.matchAll(
    /<select[^>]*name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/g
  )) {
    form[nome] = opcoes.match(/<option value="([^"]*)"[^>]*selected/)?.[1] ?? ''
  }
  for (const [chave, valor] of Object.entries(form)) if (valor === '') delete form[chave]
  return form
}

function salvar(client: ApiClient, admin: Usuario, id: string, form: Record<string, string>) {
  return client
    .post(`/admin/produtos/${id}`)
    .qs({ _method: 'PUT' })
    .form(form)
    .withCsrfToken()
    .loginAs(admin)
    .redirects(0)
}

test.group('Painel | editar produtos já cadastrados', (group) => {
  usarBancoDeTeste(group)

  test('todo produto salva de novo sem mudanças, mesmo sem JavaScript', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    // Um produto como os da planilha: opções, detalhes e preço no cartão
    await criarProduto({ nome: 'Ração Importada Edição', opcoes: ['Fase', 'Peso'] }, [
      { atributos: { Fase: 'Adulto', Peso: '15 kg' }, preco: 1189.9, precoCartao: 1199.9 },
      { atributos: { Fase: 'Filhote', Peso: '3 kg' }, preco: 49.9, estoque: 0, ativo: false },
    ])

    const falhas: string[] = []
    for (const produto of await Produto.query().orderBy('nome')) {
      const form = await formularioDaPagina(client, admin, produto.id)
      const resposta = await salvar(client, admin, produto.id, form)
      const erro = resposta.flashMessage('erro') ?? resposta.flashMessage('inputErrorsBag')
      if (erro) falhas.push(`${produto.nome}: ${JSON.stringify(erro)}`)
    }
    assert.deepEqual(falhas, [])
  })

  test('preço com "R$" e espaços é aceito', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Coleira Preço Livre' })
    const form = await formularioDaPagina(client, admin, produto.id)
    form['variacoes[0][preco]'] = 'R$ 1.234,50 '
    const resposta = await salvar(client, admin, produto.id, form)
    resposta.assertFlashMessage('sucesso')
    await produto.load('variacoes')
    assert.equal(produto.variacoes[0].preco, 1234.5)
  })

  test('erro numa variação diz qual é e destaca o campo', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Areia Erro Teste', opcoes: ['Peso'] }, [
      { atributos: { Peso: '4 kg' } },
      { atributos: { Peso: '12 kg' } },
    ])
    const form = await formularioDaPagina(client, admin, produto.id)
    form['variacoes[1][preco]'] = 'cento e dez'

    const resposta = await salvar(client, admin, produto.id, form)
    resposta.assertFlashMessage(
      'erro',
      'Variação 2: o preço Pix está num formato inválido (use 189,90).'
    )

    const depois = await client
      .get(`/admin/produtos/${produto.id}`)
      .withFlashMessages({
        inputErrorsBag: { 'variacoes.1.preco': ['inválido'] },
        variacoes: [
          { preco: '50', estoque: 1, valores: ['4 kg'] },
          { preco: 'cento e dez', estoque: 1, valores: ['12 kg'] },
        ],
        opcoes: ['Peso'],
      })
      .loginAs(admin)
    const html = depois.text()
    assert.match(html, /input-erro" name="variacoes\[1\]\[preco\]" value="cento e dez"/)
    assert.include(html, '"erros":{"variacoes.1.preco"')
  })

  test('variações iguais: diz quais são, marca as linhas e outra opção resolve', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Ração Comum Repetida', opcoes: ['Tipo'] }, [
      { atributos: { Tipo: 'Comum' }, preco: 70 },
    ])
    const base = {
      'nome': 'Ração Comum Repetida',
      'ativo': '1',
      'variacoes[0][id]': produto.variacoes[0].id,
      'variacoes[0][preco]': '70,00',
      'variacoes[0][estoque]': '1',
      'variacoes[0][ativo]': '1',
      'variacoes[0][valores][0]': 'Comum',
      'variacoes[1][preco]': '92,00',
      'variacoes[1][estoque]': '1',
      'variacoes[1][ativo]': '1',
      'variacoes[1][valores][0]': ' comum ',
    }

    const iguais = await salvar(client, admin, produto.id, { ...base, 'opcoes[0]': 'Tipo' })
    assert.match(
      String(iguais.flashMessage('erro')),
      /^As variações 1 e 2 estão iguais \(Tipo: Comum\)/
    )
    assert.deepEqual(Object.keys(iguais.flashMessage('inputErrorsBag')).sort(), [
      'variacoes.0.valores.0',
      'variacoes.1.valores.0',
    ])

    // Com o peso como segunda opção, as duas viram variações diferentes
    const comPeso = await salvar(client, admin, produto.id, {
      ...base,
      'opcoes[0]': 'Tipo',
      'opcoes[1]': 'Peso',
      'variacoes[0][valores][1]': '10 kg',
      'variacoes[1][valores][1]': '15 kg',
    })
    comPeso.assertFlashMessage('sucesso')
    await produto.load('variacoes')
    assert.deepEqual(
      produto.variacoes.map((v) => [v.atributos.Peso, v.preco]),
      [
        ['10 kg', 70],
        ['15 kg', 92],
      ]
    )
  })

  test('mensagens por campo', ({ assert }) => {
    assert.equal(
      mensagemDeErro('variacoes.0.estoque'),
      'Variação 1: o estoque precisa ser um número inteiro (ex.: 10).'
    )
    assert.equal(mensagemDeErro('nome'), 'Confira os campos destacados.')
  })
})

test.group('Loja | atalho de edição para a equipe', (group) => {
  usarBancoDeTeste(group)

  test('administrador vê "Editar" no catálogo e no produto; cliente não', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    const produto = await criarProduto({ nome: 'Brinquedo Atalho Edição' })
    const link = `href="/admin/produtos/${produto.id}"`

    const catalogo = await client.get('/produtos').qs({ q: 'atalho edição' }).loginAs(admin)
    catalogo.assertTextIncludes(link)
    const pagina = await client.get(`/produtos/${produto.slug}`).loginAs(admin)
    pagina.assertTextIncludes(link)

    for (const resposta of [
      await client.get('/produtos').qs({ q: 'atalho edição' }).loginAs(cliente),
      await client.get(`/produtos/${produto.slug}`),
    ]) {
      assert.notInclude(resposta.text(), link)
    }
  })
})
