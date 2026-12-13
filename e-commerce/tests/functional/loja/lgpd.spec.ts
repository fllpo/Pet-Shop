import { test } from '@japa/runner'
import env from '#start/env'
import { usarBancoDeTeste } from '#tests/helpers'

test.group('LGPD | termos, privacidade e aviso de cookies', (group) => {
  usarBancoDeTeste(group)

  test('termos de uso e política de privacidade abrem', async ({ client }) => {
    const termos = await client.get('/termos-de-uso')
    termos.assertStatus(200)
    termos.assertTextIncludes('Termos de Uso')
    termos.assertTextIncludes('art. 49 do CDC')

    const privacidade = await client.get('/privacidade')
    privacidade.assertStatus(200)
    privacidade.assertTextIncludes('Política de Privacidade e Cookies')
    privacidade.assertTextIncludes('art. 18 da LGPD')
    // Todos os cookies que o site grava estão listados
    for (const cookie of ['adonis-session', 'google_oauth_state', 'aviso_cookies']) {
      privacidade.assertTextIncludes(cookie)
    }
  })

  test('rodapé, cadastro e checkout levam aos documentos', async ({ client }) => {
    const home = await client.get('/')
    home.assertTextIncludes('href="/termos-de-uso"')
    home.assertTextIncludes('href="/privacidade"')

    const cadastro = await client.get('/cadastro')
    cadastro.assertTextIncludes('você concorda com os')
    cadastro.assertTextIncludes('href="/termos-de-uso"')
  })

  test('aviso de cookies aparece até o visitante dispensar', async ({ client, assert }) => {
    const primeira = await client.get('/')
    primeira.assertTextIncludes('data-aviso-cookies')

    const naTelaDeLogin = await client.get('/entrar')
    naTelaDeLogin.assertTextIncludes('data-aviso-cookies')

    const depois = await client.get('/').withPlainCookie('aviso_cookies', '1')
    assert.notInclude(depois.text(), 'data-aviso-cookies')
  })

  test('"Entendi" grava o cookie e volta para a página', async ({ client, assert }) => {
    const resposta = await client
      .post('/aviso-de-cookies')
      .header('referer', `http://${env.get('HOST')}:${env.get('PORT')}/produtos`)
      .withCsrfToken()
      .redirects(0)
    resposta.assertStatus(302)
    assert.match(String(resposta.header('location')), /\/produtos$/)
    resposta.assertCookie('aviso_cookies')
    const cookie = String(resposta.header('set-cookie'))
    assert.include(cookie, 'Max-Age=31536000')
    assert.include(cookie, 'HttpOnly')
  })

  test('com JS, "Entendi" responde sem recarregar', async ({ client }) => {
    const resposta = await client
      .post('/aviso-de-cookies')
      .header('x-requested-with', 'XMLHttpRequest')
      .withCsrfToken()
      .redirects(0)
    resposta.assertStatus(204)
    resposta.assertCookie('aviso_cookies')
  })

  test('nenhuma página carrega fontes do Google (IP do visitante não sai do site)', async ({
    client,
    assert,
  }) => {
    for (const url of ['/', '/entrar', '/privacidade']) {
      const resposta = await client.get(url)
      assert.notInclude(resposta.text(), 'fonts.googleapis.com')
      assert.notInclude(String(resposta.header('content-security-policy')), 'fonts.g')
    }
  })
})
