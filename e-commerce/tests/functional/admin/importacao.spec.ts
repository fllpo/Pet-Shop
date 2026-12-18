import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import fs from 'node:fs/promises'
import sharp from 'sharp'
import Categoria from '#models/categoria'
import Produto from '#models/produto'
import ProdutoVariacao from '#models/produto_variacao'
import type Usuario from '#models/usuario'
import { ImagemService } from '#services/imagem_service'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

const planilhaReal = () =>
  fs.readFile(new URL('../../fixtures/planilha_racoes.csv', import.meta.url), 'utf8')

async function categoriaRacao() {
  return Categoria.firstOrCreate({ slug: 'racao' }, { nome: 'Ração', ordem: 1, visivel: true })
}

function importar(
  client: ApiClient,
  admin: Usuario,
  csv: string,
  extras: Record<string, unknown> = {}
) {
  return client
    .post('/admin/produtos/importar')
    .form({ csv, ...extras })
    .withCsrfToken()
    .loginAs(admin)
    .redirects(0)
}

test.group('Admin | importar planilha', (group) => {
  usarBancoDeTeste(group)

  test('só administradores acessam', async ({ client }) => {
    const cliente = await criarUsuario()
    for (const url of ['/admin/produtos/importar', '/admin/produtos/fotos']) {
      const resposta = await client.get(url).loginAs(cliente)
      resposta.assertStatus(404)
    }
    const importacao = await importar(client, cliente, 'Marca,Pix\nX,"R$ 1,00"')
    importacao.assertStatus(404)
  })

  test('tela de importação abre e a lista de produtos leva até ela', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const tela = await client.get('/admin/produtos/importar').loginAs(admin)
    tela.assertStatus(200)
    tela.assertTextIncludes('Link da planilha do Google')
    const lista = await client.get('/admin/produtos').loginAs(admin)
    lista.assertTextIncludes('href="/admin/produtos/importar"')
    lista.assertTextIncludes('href="/admin/produtos/fotos"')
  })

  test('prévia de um CSV enviado não grava nada', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const categoria = await categoriaRacao()
    const antes = await Produto.query().count('* as total')

    const resposta = await client
      .post('/admin/produtos/importar/previa')
      .file('arquivo', Buffer.from(await planilhaReal()), { filename: 'racoes.csv' })
      .field('categoriaId', String(categoria.id))
      .withCsrfToken()
      .loginAs(admin)
    resposta.assertStatus(200)
    resposta.assertTextIncludes('Prévia da importação')
    resposta.assertTextIncludes('Ração Golden Mini Bits')
    resposta.assertTextIncludes('Filhote')

    const depois = await Produto.query().count('* as total')
    assert.equal(depois[0].$extras.total, antes[0].$extras.total)
  })

  test('link que não é do Google Sheets é recusado com explicação', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const resposta = await client
      .post('/admin/produtos/importar/previa')
      .form({ link: 'https://exemplo.com/planilha' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertHeader('location', '/admin/produtos/importar')
    resposta.assertFlashMessage('erro')
  })

  test('importa a planilha real e reimportar não duplica', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const categoria = await categoriaRacao()
    const csv = await planilhaReal()
    // Nomes únicos para não colidir com o catálogo do banco de desenvolvimento
    const unico = csv.replace(/^(Foster|Golden),/gm, 'Teste$1,')

    const primeira = await importar(client, admin, unico, { categoriaId: categoria.id })
    primeira.assertHeader('location', '/admin/produtos/fotos')
    primeira.assertFlashMessage('sucesso')

    const miniBits = await Produto.query()
      .where('slug', 'racao-testegolden-mini-bits')
      .preload('variacoes')
      .firstOrFail()
    assert.deepEqual(miniBits.opcoes, ['Fase'])
    assert.equal(miniBits.categoriaId, categoria.id)
    assert.deepEqual(miniBits.pets, ['caes'])
    const filhote = miniBits.variacoes.find((v) => v.atributos.Fase === 'Filhote')!
    assert.equal(Number(filhote.preco), 140)
    assert.equal(Number(filhote.precoCartao), 142)
    assert.equal(filhote.estoque, 1)
    assert.equal(filhote.sku, 'racao-testegolden-mini-bits-filhote')

    // Preço mudou na planilha e o estoque foi ajustado à mão no painel
    filhote.estoque = 30
    await filhote.save()
    const novoPreco = unico.replace('" R$  140,00 "', '" R$  145,50 "')
    await importar(client, admin, novoPreco, { categoriaId: categoria.id })

    const variacoes = await ProdutoVariacao.query().where('produtoId', miniBits.id)
    assert.lengthOf(variacoes, 2, 'reimportar não cria variações repetidas')
    await filhote.refresh()
    assert.equal(Number(filhote.preco), 145.5)
    assert.equal(filhote.estoque, 30, 'sem marcar, o estoque do painel é mantido')

    const total = await Produto.query().where('slug', 'like', 'racao-testegolden-mini-bits%')
    assert.lengthOf(total, 1)

    // Marcando "atualizar estoque", vale a planilha
    await importar(client, admin, novoPreco, { categoriaId: categoria.id, atualizarEstoque: 1 })
    await filhote.refresh()
    assert.equal(filhote.estoque, 1)
  })

  test('aproveita produto que já existe com o mesmo nome', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const existente = await criarProduto({ nome: 'Ração Marca Existente' }, [
      { preco: 50, estoque: 7 },
    ])
    existente.slug = 'racao-marca-existente'
    await existente.save()
    const categoria = await categoriaRacao()

    await importar(client, admin, 'Marca,Tipo,Pix,Animal\nMarca,Existente,"R$ 55,00",Cachorro', {
      categoriaId: categoria.id,
    })

    const variacoes = await ProdutoVariacao.query().where('produtoId', existente.id)
    assert.lengthOf(variacoes, 1)
    assert.equal(Number(variacoes[0].preco), 55)
    assert.equal(variacoes[0].estoque, 7)
    assert.lengthOf(await Produto.query().where('slug', 'like', 'racao-marca-existente%'), 1)
  })

  test('"Cães e gatos" cria produto nos dois pets e completa o que já existe', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const existente = await criarProduto({ nome: 'Caixa Teste Pets', pets: ['caes'] })
    const csv = [
      'Nome,Pix,Animal',
      'Caixa Teste Pets,"R$ 80,00",Cães e gatos',
      'Comedouro Teste Pets,"R$ 15,00",cachorro e gato',
    ].join('\n')
    await importar(client, admin, csv)

    await existente.refresh()
    assert.sameMembers(existente.pets, ['caes', 'gatos'])
    const novo = await Produto.findByOrFail('nome', 'Comedouro Teste Pets')
    assert.deepEqual(novo.pets, ['caes', 'gatos'])
  })

  test('planilha modelo abre no Excel e é lida pelo importador', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const resposta = await client.get('/admin/produtos/importar/modelo').loginAs(admin)
    resposta.assertStatus(200)
    assert.match(resposta.header('content-disposition') ?? '', /attachment/)
    const csv = resposta.text()
    assert.isTrue(csv.startsWith('\uFEFF'), 'BOM para o Excel reconhecer UTF-8')

    const previa = await client
      .post('/admin/produtos/importar/previa')
      .file('arquivo', Buffer.from(csv, 'utf8'), { filename: 'modelo.csv' })
      .withCsrfToken()
      .loginAs(admin)
    previa.assertStatus(200)
    previa.assertTextIncludes('Ração Golden Mini Bits')
    previa.assertTextIncludes('Comedouro de alumínio')
    previa.assertTextIncludes('Cães e Gatos')
  })
})

test.group('Admin | importar planilha (produto com opções no painel)', (group) => {
  usarBancoDeTeste(group)

  test('linha única acha a variação certa pelo sabor', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const existente = await criarProduto({ nome: 'Ração Sabores Teste', opcoes: ['Sabor'] }, [
      { atributos: { Sabor: 'Mix' }, preco: 80 },
      { atributos: { Sabor: 'Peixe' }, preco: 80 },
    ])
    const categoria = await categoriaRacao()
    await importar(client, admin, 'Marca,Tipo,Pix,Sabor\nSabores,Teste,"R$ 90,00",Peixe', {
      categoriaId: categoria.id,
    })
    const variacoes = await ProdutoVariacao.query().where('produtoId', existente.id)
    const peixe = variacoes.find((v) => v.atributos.Sabor === 'Peixe')!
    const mix = variacoes.find((v) => v.atributos.Sabor === 'Mix')!
    assert.equal(Number(peixe.preco), 90)
    assert.equal(Number(mix.preco), 80)
  })
})

test.group('Admin | fotos pendentes', (group) => {
  usarBancoDeTeste(group)

  test('lista produtos sem foto com atalho de busca', async ({ client }) => {
    const admin = await criarUsuario({ isAdmin: true })
    await criarProduto({ nome: 'Ração Sem Foto Teste' })
    const resposta = await client.get('/admin/produtos/fotos').loginAs(admin)
    resposta.assertStatus(200)
    resposta.assertTextIncludes('Ração Sem Foto Teste')
    resposta.assertTextIncludes(
      'https://www.google.com/search?tbm=isch&amp;q=Ra%C3%A7%C3%A3o%20Sem%20Foto%20Teste'
    )
  })

  test('foto em todas as variações tira o produto da lista; falta numa, continua', async ({
    client,
    assert,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const completo = await criarProduto({ nome: 'Ração Fotos Variações', opcoes: ['Peso'] }, [
      { atributos: { Peso: '1 kg' } },
      { atributos: { Peso: '15 kg' } },
      // Variação escondida não conta
      { atributos: { Peso: '25 kg' }, ativo: false },
    ])
    const incompleto = await criarProduto({ nome: 'Ração Foto Faltando', opcoes: ['Peso'] }, [
      { atributos: { Peso: '1 kg' } },
      { atributos: { Peso: '15 kg' } },
    ])
    for (const [i, v] of completo.variacoes.slice(0, 2).entries()) {
      v.imagem = `variacao-${i}.webp`
      await v.save()
    }
    incompleto.variacoes[0].imagem = 'so-uma.webp'
    await incompleto.variacoes[0].save()

    const resposta = await client.get('/admin/produtos/fotos').loginAs(admin)
    assert.notInclude(resposta.text(), 'Ração Fotos Variações')
    resposta.assertTextIncludes('Ração Foto Faltando')
  })

  test('link para a rede interna é recusado', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto()
    const resposta = await client
      .post(`/admin/produtos/${produto.id}/foto`)
      .form({ link: 'http://169.254.169.254/latest/meta-data/' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('erro')
    await produto.refresh()
    assert.isNull(produto.imagem)
  })

  test('arquivo enviado vira a foto do produto', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto()
    const png = await sharp({
      create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 50, b: 50 } },
    })
      .png()
      .toBuffer()

    const resposta = await client
      .post(`/admin/produtos/${produto.id}/foto`)
      .file('imagem', png, { filename: 'foto.png' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')
    await produto.refresh()
    assert.match(produto.imagem ?? '', /\.webp$/)
    await new ImagemService().remover(produto.imagem, 'produtos')
  })
})
