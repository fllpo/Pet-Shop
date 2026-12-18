import { test } from '@japa/runner'
import { termosDaBusca } from '#services/produto_service'
import { criarProduto, usarBancoDeTeste } from '#tests/helpers'

test.group('Busca', (group) => {
  usarBancoDeTeste(group)

  test('separa palavras, tira acentos e solta número de unidade', ({ assert }) => {
    assert.deepEqual(termosDaBusca('Ração GOLDEN 15kg'), ['racao', 'golden', '15', 'kg'])
    assert.deepEqual(termosDaBusca('  a  '), [])
  })

  test('acha sem acento, com erro de digitação e pelas opções', async ({ client, assert }) => {
    await criarProduto({ nome: 'Ração Zuquibrand Filhote Teste' }, [
      { atributos: { Peso: '15 kg' } },
    ])

    for (const busca of ['racao zuquibrand', 'zuquibrend', 'zuquibrand 15kg', 'ZUQUIBRAND']) {
      const resposta = await client.get('/produtos').qs({ q: busca })
      resposta.assertTextIncludes('Ração Zuquibrand Filhote Teste')
    }
    const nada = await client.get('/produtos').qs({ q: 'arranhador de parede' })
    assert.notInclude(nada.text(), 'Ração Zuquibrand Filhote Teste')
  })

  test('sugestões trazem nome, link e preço em JSON', async ({ client, assert }) => {
    await criarProduto({ nome: 'Coleira Xablau Teste' }, [{ preco: 39.9 }])
    const resposta = await client.get('/busca/sugestoes').qs({ q: 'xablau' })
    resposta.assertStatus(200)
    const [primeira] = resposta.body()
    assert.equal(primeira.nome, 'Coleira Xablau Teste')
    assert.match(primeira.url, /^\/produtos\//)
    assert.equal(primeira.preco, 39.9)

    const curta = await client.get('/busca/sugestoes').qs({ q: 'x' })
    assert.deepEqual(curta.body(), [])
  })

  test('produto escondido não aparece nas sugestões', async ({ client, assert }) => {
    await criarProduto({ nome: 'Brinquedo Xablau Oculto', ativo: false })
    const resposta = await client.get('/busca/sugestoes').qs({ q: 'xablau oculto' })
    assert.notInclude(JSON.stringify(resposta.body()), 'Oculto')
  })
})
