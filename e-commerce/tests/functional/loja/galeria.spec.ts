import { test } from '@japa/runner'
import { criarProduto, usarBancoDeTeste } from '#tests/helpers'

const miniaturas = (html: string) => [...html.matchAll(/data-foto="([^"]+)"/g)].map((m) => m[1])

test.group('Loja | galeria de fotos do produto', (group) => {
  usarBancoDeTeste(group)

  test('com duas ou mais fotos de variação, a foto principal sai da galeria', async ({
    client,
    assert,
  }) => {
    const produto = await criarProduto({ nome: 'Ração Galeria Teste', opcoes: ['Peso'] }, [
      { atributos: { Peso: '1 kg' } },
      { atributos: { Peso: '15 kg' } },
    ])
    produto.imagem = 'principal-galeria.webp'
    await produto.save()
    const [leve, pesada] = produto.variacoes
    leve.imagem = 'leve-galeria.webp'
    pesada.imagem = 'pesada-galeria.webp'
    await leve.save()
    await pesada.save()

    const pagina = await client.get(`/produtos/${produto.slug}`).qs({ v: pesada.id })
    assert.deepEqual(miniaturas(pagina.text()), [
      '/images/uploads/produtos/leve-galeria.webp',
      '/images/uploads/produtos/pesada-galeria.webp',
    ])
    // A foto grande é a da variação escolhida, com a miniatura marcada
    assert.match(
      pagina.text(),
      /src="\/images\/uploads\/produtos\/pesada-galeria\.webp"[^>]*data-foto-principal/
    )
    assert.match(
      pagina.text(),
      /data-foto="\/images\/uploads\/produtos\/pesada-galeria\.webp"[^>]*aria-current="true"/
    )
  })

  test('com uma foto de variação só, a principal continua', async ({ client, assert }) => {
    const produto = await criarProduto({ nome: 'Coleira Galeria Teste', opcoes: ['Cor'] }, [
      { atributos: { Cor: 'Azul' } },
      { atributos: { Cor: 'Rosa' } },
    ])
    produto.imagem = 'principal-coleira.webp'
    await produto.save()
    produto.variacoes[1].imagem = 'rosa-coleira.webp'
    await produto.variacoes[1].save()

    const pagina = await client.get(`/produtos/${produto.slug}`)
    assert.deepEqual(miniaturas(pagina.text()), [
      '/images/uploads/produtos/principal-coleira.webp',
      '/images/uploads/produtos/rosa-coleira.webp',
    ])
  })
})
