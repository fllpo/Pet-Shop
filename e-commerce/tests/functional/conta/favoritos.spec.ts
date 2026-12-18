import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { criarProduto, criarUsuario, usarBancoDeTeste } from '#tests/helpers'

test.group('Favoritos', (group) => {
  usarBancoDeTeste(group)

  test('marca e desmarca pelo coração e lista em Minha conta', async ({ client, assert }) => {
    const usuario = await criarUsuario()
    const produto = await criarProduto({ nome: 'Arranhador Favorito Teste' })

    const marcar = await client
      .post(`/conta/favoritos/${produto.id}`)
      .header('X-Requested-With', 'XMLHttpRequest')
      .withCsrfToken()
      .loginAs(usuario)
    assert.deepEqual(marcar.body(), { favorito: true })

    const pagina = await client.get('/conta/favoritos').loginAs(usuario)
    pagina.assertStatus(200)
    pagina.assertTextIncludes('Arranhador Favorito Teste')
    pagina.assertTextIncludes('aria-pressed="true"')

    const desmarcar = await client
      .post(`/conta/favoritos/${produto.id}`)
      .withCsrfToken()
      .loginAs(usuario)
      .redirects(0)
    desmarcar.assertStatus(302)
    const linhas = await db.from('favoritos').where('usuario_id', usuario.id)
    assert.lengthOf(linhas, 0)
  })

  test('visitante é levado ao login', async ({ client }) => {
    const produto = await criarProduto()
    const resposta = await client
      .post(`/conta/favoritos/${produto.id}`)
      .withCsrfToken()
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/entrar')
  })

  test('favoritos de um cliente não aparecem para outro', async ({ client, assert }) => {
    const dono = await criarUsuario()
    const outro = await criarUsuario()
    const produto = await criarProduto({ nome: 'Caminha Secreta Teste' })
    await db.table('favoritos').insert({ usuario_id: dono.id, produto_id: produto.id })
    const pagina = await client.get('/conta/favoritos').loginAs(outro)
    assert.notInclude(pagina.text(), 'Caminha Secreta Teste')
  })
})
