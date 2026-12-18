import { test } from '@japa/runner'
import env from '#start/env'
import { criarProduto, usarBancoDeTeste } from '#tests/helpers'

test.group('Estatísticas com consentimento (LGPD)', (group) => {
  usarBancoDeTeste(group)

  test('sem ids configurados: nada de analytics e aviso só de essenciais', async ({
    client,
    assert,
  }) => {
    const resposta = await client.get('/')
    assert.notInclude(resposta.text(), 'config-analytics')
    resposta.assertTextIncludes('cookies essenciais')
    resposta.assertTextIncludes('Entendi')
  })

  test('com ids: pede consentimento e só libera depois de aceitar', async ({
    client,
    assert,
    cleanup,
  }) => {
    env.set('GOOGLE_ANALYTICS_ID', 'G-TESTE123')
    env.set('META_PIXEL_ID', '1234567890')
    cleanup(() => {
      env.set('GOOGLE_ANALYTICS_ID', '')
      env.set('META_PIXEL_ID', '')
    })
    const produto = await criarProduto({ nome: 'Ração Analytics Teste' })

    const primeira = await client.get(`/produtos/${produto.slug}`)
    primeira.assertTextIncludes('Aceitar todos')
    primeira.assertTextIncludes('Só os essenciais')
    primeira.assertTextIncludes('"consentido":false')
    // Mesmo sem consentimento a configuração vai na página, mas o JS só carrega após aceitar
    assert.notInclude(primeira.text(), 'googletagmanager.com/gtag')

    const aceitar = await client
      .post('/aviso-de-cookies')
      .form({ escolha: 'aceito' })
      .withCsrfToken()
      .redirects(0)
    aceitar.assertCookie('consentimento_cookies')

    const depois = await client
      .get(`/produtos/${produto.slug}`)
      .withPlainCookie('aviso_cookies', '1')
      .withPlainCookie('consentimento_cookies', 'aceito')
    depois.assertTextIncludes('"consentido":true')
    depois.assertTextIncludes('view_item')
    assert.notInclude(depois.text(), 'Aceitar todos')

    const privacidade = await client.get('/privacidade')
    privacidade.assertTextIncludes('_ga')
    privacidade.assertTextIncludes('_fbp')
  })

  test('ids em formato errado são ignorados', async ({ client, assert, cleanup }) => {
    env.set('GOOGLE_ANALYTICS_ID', '"><script>alert(1)</script>')
    cleanup(() => env.set('GOOGLE_ANALYTICS_ID', ''))
    const resposta = await client.get('/')
    assert.notInclude(resposta.text(), 'config-analytics')
  })
})
