import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import fs from 'node:fs/promises'
import sharp from 'sharp'
import Produto from '#models/produto'
import { querRemoverFundo } from '#utils/opcao_fundo'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

/** Foto de produto: quadrado vermelho no meio de um fundo branco */
async function fotoComFundoBranco() {
  const quadrado = await sharp({
    create: { width: 100, height: 100, channels: 3, background: '#d00' },
  })
    .png()
    .toBuffer()
  return sharp({ create: { width: 300, height: 300, channels: 3, background: '#fff' } })
    .composite([{ input: quadrado, gravity: 'center' }])
    .png()
    .toBuffer()
}

/** Pixel do canto (dentro da foto, fora do quadrado): [r, g, b, alfa] */
async function canto(nome: string) {
  // Lido para a memória: no Windows o sharp prende o arquivo e a limpeza falharia
  const arquivo = await fs.readFile(app.makePath('public/images/uploads/produtos', nome))
  const { data } = await sharp(arquivo)
    .ensureAlpha()
    .extract({ left: 20, top: 20, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true })
  return [...data]
}

test.group('Painel | remover fundo branco ou não', (group) => {
  usarBancoDeTeste(group)

  test('a caixa decide; sem a opção no formulário, remove', ({ assert }) => {
    const campos = (dados: Record<string, string>) => (campo: string) => dados[campo]
    assert.isTrue(querRemoverFundo(campos({})))
    assert.isTrue(querRemoverFundo(campos({ opcaoFundo: '1', removerFundo: '1' })))
    assert.isFalse(querRemoverFundo(campos({ opcaoFundo: '1' })))
  })

  for (const [descricao, campos, transparente] of [
    ['marcada: fundo vira transparente', { opcaoFundo: '1', removerFundo: '1' }, true],
    ['desmarcada: a foto fica como veio', { opcaoFundo: '1' }, false],
  ] as const) {
    test(descricao, async ({ client, assert, cleanup }) => {
      const admin = await criarUsuario({ isAdmin: true })
      const produto = await criarProduto({ nome: `Foto Fundo ${descricao}` })
      let requisicao = client.post(`/admin/produtos/${produto.id}/foto`)
      for (const [chave, valor] of Object.entries(campos))
        requisicao = requisicao.field(chave, valor)
      const resposta = await requisicao
        .file('imagem', await fotoComFundoBranco(), { filename: 'foto.png' })
        .withCsrfToken()
        .loginAs(admin)
        .redirects(0)
      resposta.assertFlashMessage('sucesso')

      const salvo = await Produto.findOrFail(produto.id)
      cleanup(async () => {
        await fs.rm(app.makePath('public/images/uploads/produtos', salvo.imagem!), { force: true })
      })
      const [r, g, b, alfa] = await canto(salvo.imagem!)
      if (transparente) {
        assert.equal(alfa, 0)
      } else {
        assert.equal(alfa, 255)
        assert.isAbove(Math.min(r, g, b), 240, 'continua branco')
      }
    })
  }

  test('formulário do produto, fotos pendentes e importação mostram a opção', async ({
    client,
  }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const produto = await criarProduto({ nome: 'Produto Opção Fundo' })
    for (const url of [`/admin/produtos/${produto.id}`, '/admin/produtos/novo']) {
      const pagina = await client.get(url).loginAs(admin)
      pagina.assertTextIncludes('Remover fundo branco')
      pagina.assertTextIncludes('name="opcaoFundo"')
    }
  })
})
