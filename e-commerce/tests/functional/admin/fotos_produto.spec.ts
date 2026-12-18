import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs/promises'
import sharp from 'sharp'
import Produto from '#models/produto'
import { PedidoService } from '#services/pedido_service'
import { criarProduto, criarUsuario, formularioProduto, usarBancoDeTeste } from '#tests/helpers'

const pasta = app.makePath('public/images/uploads/produtos')
const existe = (nome: string) =>
  fs.access(`${pasta}/${nome}`).then(
    () => true,
    () => false
  )

async function arquivoFalso(nome: string) {
  await fs.mkdir(pasta, { recursive: true })
  await fs.writeFile(`${pasta}/${nome}`, 'x')
  return nome
}

const png = () =>
  sharp({ create: { width: 40, height: 40, channels: 3, background: '#0a0' } })
    .png()
    .toBuffer()

test.group('Painel | foto principal e fotos das variações', (group) => {
  usarBancoDeTeste(group)

  test('trocar a principal libera a variação que usava a mesma foto', async ({
    client,
    assert,
    cleanup,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const cliente = await criarUsuario()
    const produto = await criarProduto({ nome: 'Ração Foto Compartilhada', opcoes: ['Fase'] }, [
      { atributos: { Fase: 'Adulto' } },
      { atributos: { Fase: 'Filhote' } },
    ])
    const antiga = await arquivoFalso(`teste-compartilhada-${Date.now()}.webp`)
    const propria = await arquivoFalso(`teste-propria-${Date.now()}.webp`)
    cleanup(async () => {
      await Promise.all([antiga, propria].map((n) => fs.rm(`${pasta}/${n}`, { force: true })))
    })
    produto.imagem = antiga
    await produto.save()
    const [adulto, filhote] = produto.variacoes
    adulto.imagem = antiga
    filhote.imagem = propria
    await adulto.save()
    await filhote.save()
    // Um pedido antigo mostra a foto antiga no histórico do cliente
    await new PedidoService().criar(cliente.id, [{ variacaoId: adulto.id, quantidade: 1 }], {
      tipoEntrega: 'retirada',
      formaPagamento: 'pix',
    })

    let requisicao = client.post(`/admin/produtos/${produto.id}`).qs({ _method: 'PUT' })
    const campos = formularioProduto({ nome: 'Ração Foto Compartilhada', opcoes: ['Fase'] }, [
      { id: adulto.id, preco: '100,00', estoque: 5, valores: ['Adulto'] },
      { id: filhote.id, preco: '100,00', estoque: 5, valores: ['Filhote'] },
    ])
    for (const [chave, valor] of Object.entries(campos))
      requisicao = requisicao.field(chave, String(valor))
    const resposta = await requisicao
      .file('imagem', await png(), { filename: 'nova.png' })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertFlashMessage('sucesso')

    const salvo = await Produto.findOrFail(produto.id)
    assert.notEqual(salvo.imagem, antiga)
    cleanup(() => fs.rm(`${pasta}/${salvo.imagem}`, { force: true }))
    await adulto.refresh()
    await filhote.refresh()
    assert.isNull(adulto.imagem, 'passa a seguir a principal')
    assert.equal(filhote.imagem, propria, 'foto própria fica')
    assert.isTrue(await existe(antiga), 'o pedido antigo ainda usa a foto')

    // No catálogo, o cartão mostra a foto principal nova
    const catalogo = await client.get('/produtos').qs({ q: 'foto compartilhada' })
    catalogo.assertTextIncludes(`/images/uploads/produtos/${salvo.imagem}`)
  })

  test('"Tirar foto" da variação apaga o arquivo que mais nada usa', async ({
    client,
    assert,
    cleanup,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Coleira Tirar Foto' })
    const foto = await arquivoFalso(`teste-tirar-${Date.now()}.webp`)
    cleanup(() => fs.rm(`${pasta}/${foto}`, { force: true }))
    const variacao = produto.variacoes[0]
    variacao.imagem = foto
    await variacao.save()

    const campos = formularioProduto({ nome: 'Coleira Tirar Foto' }, [
      { id: variacao.id, preco: '30,00', estoque: 2 },
    ])
    await client
      .post(`/admin/produtos/${produto.id}`)
      .qs({ _method: 'PUT' })
      .form({ ...campos, 'variacoes[0][remover_imagem]': 1 })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)

    await variacao.refresh()
    assert.isNull(variacao.imagem)
    assert.isFalse(await existe(foto))
  })
})
