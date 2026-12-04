import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Categoria from '#models/categoria'
import { SecoesService } from '#services/secoes_service'
import { criarUsuario } from '#tests/helpers'

test.group('Painel - seções da loja', (group) => {
  group.each.setup(async () => {
    SecoesService.limparCache()
    const rollback = await testUtils.db().withGlobalTransaction()
    return async () => {
      await rollback()
      SecoesService.limparCache()
    }
  })

  test('administrador escolhe o que aparece na loja', async ({ client, assert }) => {
    const admin = await criarUsuario({ isAdmin: true })
    const pagina = await client.get('/admin/secoes').loginAs(admin)
    pagina.assertStatus(200)
    pagina.assertTextIncludes('Seções da loja')

    const petiscos = await Categoria.findByOrFail('slug', 'petiscos')
    const resposta = await client
      .put('/admin/secoes')
      .form({ 'categorias[]': [String(petiscos.id)], 'pets[]': ['caes', 'gatos'] })
      .withCsrfToken()
      .loginAs(admin)
      .redirects(0)
    resposta.assertStatus(302)

    const secoes = await new SecoesService().obter()
    assert.deepEqual(
      secoes.categoriasVisiveis.map((c) => c.slug),
      ['petiscos']
    )
    assert.deepEqual(
      secoes.petsVisiveis.map((p) => p.slug),
      ['caes', 'gatos']
    )

    const home = await client.get('/')
    home.assertTextIncludes('/categorias/petiscos')
    assert.notInclude(home.text(), 'pet=aves')
  })
})
