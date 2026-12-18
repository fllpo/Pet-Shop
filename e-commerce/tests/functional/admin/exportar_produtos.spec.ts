import { test } from '@japa/runner'
import Categoria from '#models/categoria'
import { interpretarPlanilha } from '#services/importacao_service'
import { lerCsv } from '#utils/csv'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Painel | exportar planilha de produtos', (group) => {
  usarBancoDeTeste(group)

  test('baixa CSV para o Excel que a importação lê de volta', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const categoria = await Categoria.firstOrCreate(
      { slug: 'racao' },
      { nome: 'Ração', ordem: 1, visivel: true }
    )
    const racao = await criarProduto(
      {
        nome: 'Ração Exporta; "Teste"',
        opcoes: ['Fase', 'Peso'],
        pets: ['caes', 'gatos'],
        categoriaId: categoria.id,
      },
      [
        {
          atributos: { Fase: 'Adulto', Peso: '15 kg' },
          preco: 1189.9,
          precoCartao: 1199.9,
          estoque: 4,
        },
        {
          atributos: { Fase: 'Filhote', Peso: '3 kg' },
          preco: 49.9,
          precoAntigo: 59.9,
          estoque: 0,
        },
      ]
    )
    racao.detalhes = { Sabor: 'Carne', Material: 'Grão' }
    racao.descricao = 'Linha 1\nLinha 2'
    await racao.save()

    const resposta = await client
      .get('/admin/produtos/exportar')
      .qs({ q: 'Exporta' })
      .loginAs(admin)
    resposta.assertStatus(200)
    assert.match(
      resposta.header('content-disposition') ?? '',
      /attachment; filename="produtos-lipe-show-/
    )
    const csv = resposta.text()
    assert.isTrue(csv.startsWith('﻿'), 'BOM para o Excel reconhecer UTF-8')

    const linhas = lerCsv(csv)
    assert.lengthOf(linhas, 3, 'cabeçalho e uma linha por variação')
    const [cabecalho, adulto] = linhas
    const valor = (coluna: string) => adulto[cabecalho.indexOf(coluna)]
    assert.equal(valor('Nome'), 'Ração Exporta; "Teste"')
    assert.equal(valor('Animal'), 'Cães e Gatos')
    assert.equal(valor('Pix'), '1189,90')
    assert.equal(valor('Cartão'), '1199,90')
    assert.equal(valor('Sabor'), 'Carne')
    assert.equal(valor('Outras informações'), 'Material: Grão')
    assert.equal(valor('Na loja'), 'Sim')
    assert.equal(valor('Descrição'), 'Linha 1\nLinha 2')

    // A importação entende a mesma planilha
    const { produtos } = interpretarPlanilha(csv, { categoria: null, categorias: [categoria] })
    assert.lengthOf(produtos, 1)
    const [lido] = produtos
    assert.equal(lido.nome, 'Ração Exporta; "Teste"')
    assert.deepEqual(lido.pets, ['caes', 'gatos'])
    assert.deepEqual(lido.opcoes, ['Fase', 'Peso'])
    assert.equal(lido.detalhes.Sabor, 'Carne')
    assert.deepEqual(
      lido.linhas.map((l) => [l.atributos.Fase, l.preco, l.estoque]),
      [
        ['Adulto', 1189.9, 4],
        ['Filhote', 49.9, 0],
      ]
    )
  })

  test('respeita os filtros da lista e é só para administradores', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    await criarProduto({ nome: 'Coleira Filtro Exporta' })
    await criarProduto({ nome: 'Oculto Filtro Exporta', ativo: false })

    const visiveis = await client
      .get('/admin/produtos/exportar')
      .qs({ q: 'Filtro Exporta', situacao: 'visiveis' })
      .loginAs(admin)
    assert.include(visiveis.text(), 'Coleira Filtro Exporta')
    assert.notInclude(visiveis.text(), 'Oculto Filtro Exporta')

    const lista = await client.get('/admin/produtos').qs({ q: 'Filtro Exporta' }).loginAs(admin)
    lista.assertTextIncludes('/admin/produtos/exportar?q=Filtro%20Exporta')

    const negado = await client.get('/admin/produtos/exportar').loginAs(cliente)
    negado.assertStatus(404)
  })
})
