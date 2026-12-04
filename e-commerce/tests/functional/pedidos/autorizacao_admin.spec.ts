import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { criarUsuario } from '#tests/helpers'

test.group('Painel - autorização', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())

  test('visitante é levado para o login', async ({ client }) => {
    const response = await client.get('/admin/pedidos').redirects(0)
    response.assertStatus(302)
    response.assertHeader('location', '/entrar')
  })

  test('cliente comum não vê o painel', async ({ client }) => {
    const usuario = await criarUsuario()
    const response = await client.get('/admin/produtos').loginAs(usuario)
    response.assertStatus(404)
  })

  test('cliente comum não altera pedidos', async ({ client }) => {
    const usuario = await criarUsuario()
    const response = await client
      .put('/admin/pedidos/00000000-0000-4000-8000-000000000000')
      .form({ status: 'concluido' })
      .withCsrfToken()
      .loginAs(usuario)
    response.assertStatus(404)
  })
})
