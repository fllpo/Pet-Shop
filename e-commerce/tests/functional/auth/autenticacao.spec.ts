import { test } from '@japa/runner'
import Usuario from '#models/usuario'
import { SENHA_TESTE, criarUsuario, usarBancoDeTeste, assertErroNoCampo } from '#tests/helpers'

const cadastro = {
  nome: 'Maria Teste',
  telefone: '(21) 99999-0000',
  email: 'maria.teste@example.com',
  senha: 'senha-forte-123',
  senhaConfirmacao: 'senha-forte-123',
}

test.group('Autenticação', (group) => {
  usarBancoDeTeste(group)

  test('páginas de login e cadastro abrem', async ({ client }) => {
    const entrar = await client.get('/entrar')
    entrar.assertStatus(200)
    entrar.assertTextIncludes('Esqueci minha senha')
    const pagina1 = await client.get('/cadastro')
    pagina1.assertStatus(200)
  })

  test('cadastro cria a conta com senha protegida e já entra', async ({ client, assert }) => {
    const resposta = await client.post('/cadastro').form(cadastro).withCsrfToken().redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/')
    resposta.assertFlashMessage('sucesso')

    const usuario = await Usuario.findByOrFail('email', cadastro.email)
    assert.notEqual(usuario.senha, cadastro.senha)
    assert.isFalse(usuario.isAdmin, 'cadastro nunca cria administrador')
  })

  test('cadastro valida campos e senha confirmada', async ({ client }) => {
    const resposta = await client
      .post('/cadastro')
      .form({ ...cadastro, email: 'nao-e-email', senhaConfirmacao: 'outra' })
      .withCsrfToken()
      .redirects(0)
    assertErroNoCampo(resposta, 'email')
    // VineJS 4: o erro do confirmed() fica no campo de confirmação
    assertErroNoCampo(resposta, 'senhaConfirmacao')
  })

  test('cadastro recusa e-mail já usado, sem diferenciar maiúsculas', async ({ client }) => {
    await criarUsuario({ email: 'repetido@example.com' })
    const resposta = await client
      .post('/cadastro')
      .form({ ...cadastro, email: 'REPETIDO@example.com' })
      .withCsrfToken()
      .redirects(0)
    resposta.assertFlashMessage('erro')
  })

  test('cadastro não aceita virar administrador pelo formulário', async ({ client, assert }) => {
    await client
      .post('/cadastro')
      .form({ ...cadastro, isAdmin: true, is_admin: 'true' })
      .withCsrfToken()
      .redirects(0)
    const usuario = await Usuario.findByOrFail('email', cadastro.email)
    assert.isFalse(usuario.isAdmin)
  })

  test('login com senha certa entra; cliente vai para a loja', async ({ client }) => {
    const usuario = await criarUsuario({ email: 'login@example.com' })
    const resposta = await client
      .post('/entrar')
      .form({ email: 'Login@Example.com', senha: SENHA_TESTE })
      .withCsrfToken()
      .redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/')
    resposta.assertFlashMessage('sucesso', `Olá, ${usuario.primeiroNome}!`)
  })

  test('administrador vai direto para o painel', async ({ client }) => {
    await criarUsuario({ email: 'admin.teste@example.com', isAdmin: true })
    const resposta = await client
      .post('/entrar')
      .form({ email: 'admin.teste@example.com', senha: SENHA_TESTE })
      .withCsrfToken()
      .redirects(0)
    resposta.assertHeader('location', '/admin/pedidos')
  })

  test('senha errada ou e-mail inexistente dão a mesma mensagem', async ({ client }) => {
    await criarUsuario({ email: 'existe@example.com' })
    for (const email of ['existe@example.com', 'nao-existe@example.com']) {
      const resposta = await client
        .post('/entrar')
        .form({ email, senha: 'senha-errada' })
        .withCsrfToken()
        .redirects(0)
      resposta.assertHeader('location', '/entrar')
      resposta.assertFlashMessage('erro', 'E-mail ou senha incorretos.')
    }
  })

  test('quem já entrou não vê login nem cadastro', async ({ client }) => {
    const usuario = await criarUsuario()
    const resposta = await client.get('/entrar').loginAs(usuario).redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/conta')
  })

  test('sair encerra a sessão', async ({ client }) => {
    const usuario = await criarUsuario()
    const resposta = await client.post('/sair').withCsrfToken().loginAs(usuario).redirects(0)
    resposta.assertStatus(302)
    resposta.assertHeader('location', '/')
    resposta.assertFlashMessage('info')
  })
})
