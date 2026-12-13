/*
|--------------------------------------------------------------------------
| Rotas
|--------------------------------------------------------------------------
| Loja (pública) · Conta do cliente (auth) · Painel (auth + admin)
| Formulários usam POST; PUT/DELETE vêm por ?_method= (allowMethodSpoofing).
*/
import router from '@adonisjs/core/services/router'
import app from '@adonisjs/core/services/app'
import { middleware } from '#start/kernel'

const HomeController = () => import('#controllers/loja/home_controller')
const CatalogoController = () => import('#controllers/loja/catalogo_controller')
const CarrinhoController = () => import('#controllers/loja/carrinho_controller')
const CheckoutController = () => import('#controllers/loja/checkout_controller')
const SessionController = () => import('#controllers/auth/session_controller')
const CadastroController = () => import('#controllers/auth/cadastro_controller')
const PedidosController = () => import('#controllers/conta/pedidos_controller')
const PerfilController = () => import('#controllers/conta/perfil_controller')
const AdminPedidosController = () => import('#controllers/admin/pedidos_controller')
const AdminProdutosController = () => import('#controllers/admin/produtos_controller')
const SenhaController = () => import('#controllers/auth/senha_controller')
const AdminSecoesController = () => import('#controllers/admin/secoes_controller')
const GoogleController = () => import('#controllers/auth/google_controller')
const CookiesController = () => import('#controllers/loja/cookies_controller')

const uuid = router.matchers.uuid()

// ------------------------------------------------------------------ loja

router.get('/', [HomeController, 'index']).as('home')
router.get('/produtos', [CatalogoController, 'index']).as('catalogo.index')
router.get('/produtos/:slug', [CatalogoController, 'show']).as('catalogo.show')
router.get('/categorias/:slug', [CatalogoController, 'categoria']).as('catalogo.categoria')

// Documentos da LGPD e o aviso de cookies
router.on('/termos-de-uso').render('pages/loja/termos').as('termos')
router.on('/privacidade').render('pages/loja/privacidade').as('privacidade')
router.post('/aviso-de-cookies', [CookiesController, 'dispensar']).as('cookies.dispensar')

router
  .group(() => {
    router.get('/', [CarrinhoController, 'index']).as('index')
    router.post('/', [CarrinhoController, 'store']).as('store')
    router.put('/:id', [CarrinhoController, 'update']).as('update').where('id', uuid)
    router.delete('/:id', [CarrinhoController, 'destroy']).as('destroy').where('id', uuid)
  })
  .prefix('/carrinho')
  .as('carrinho')

router
  .group(() => {
    router.get('/', [CheckoutController, 'create']).as('create')
    router.post('/', [CheckoutController, 'store']).as('store')
  })
  .prefix('/checkout')
  .as('checkout')
  .use(middleware.auth())

// ---------------------------------------------------------- autenticação

router
  .group(() => {
    router.get('/entrar', [SessionController, 'create']).as('entrar')
    router.post('/entrar', [SessionController, 'store']).as('login')
    router.get('/cadastro', [CadastroController, 'create']).as('cadastro')
    router.post('/cadastro', [CadastroController, 'store']).as('cadastrar')
    router.get('/esqueci-senha', [SenhaController, 'esqueci']).as('esqueci')
    router.post('/esqueci-senha', [SenhaController, 'enviar']).as('esqueci.enviar')
    router.get('/redefinir-senha/:token', [SenhaController, 'redefinir']).as('redefinir')
    router.post('/redefinir-senha/:token', [SenhaController, 'atualizar']).as('redefinir.salvar')
    // Login com Google: link comum (GET); um form que redireciona seria barrado pelo CSP
    router.get('/entrar/google', [GoogleController, 'redirecionar']).as('google')
    router.get('/entrar/google/retorno', [GoogleController, 'retorno']).as('google.retorno')
  })
  .as('auth')
  .use(middleware.guest())

router.post('/sair', [SessionController, 'destroy']).as('auth.sair').use(middleware.auth())

// ------------------------------------------------------------------ conta

router
  .group(() => {
    router.get('/', [PerfilController, 'show']).as('perfil')
    router.put('/', [PerfilController, 'update']).as('perfil.update')
    router.put('/endereco', [PerfilController, 'endereco']).as('endereco.update')

    router.get('/pedidos', [PedidosController, 'index']).as('pedidos.index')
    router.get('/pedidos/:id', [PedidosController, 'show']).as('pedidos.show').where('id', uuid)
    router
      .get('/pedidos/:id/recebido', [PedidosController, 'recebido'])
      .as('pedidos.recebido')
      .where('id', uuid)
    router
      .post('/pedidos/:id/cancelar', [PedidosController, 'cancelar'])
      .as('pedidos.cancelar')
      .where('id', uuid)
  })
  .prefix('/conta')
  .as('conta')
  .use(middleware.auth())

// ----------------------------------------------------------------- painel

router
  .group(() => {
    router
      .get('/', ({ response }) => response.redirect().toRoute('admin.pedidos.index'))
      .as('inicio')

    router.get('/pedidos', [AdminPedidosController, 'index']).as('pedidos.index')
    router
      .get('/pedidos/:id', [AdminPedidosController, 'show'])
      .as('pedidos.show')
      .where('id', uuid)
    router
      .put('/pedidos/:id', [AdminPedidosController, 'update'])
      .as('pedidos.update')
      .where('id', uuid)

    router.get('/produtos', [AdminProdutosController, 'index']).as('produtos.index')
    router.get('/produtos/novo', [AdminProdutosController, 'create']).as('produtos.create')
    router.post('/produtos', [AdminProdutosController, 'store']).as('produtos.store')
    router
      .get('/produtos/:id', [AdminProdutosController, 'edit'])
      .as('produtos.edit')
      .where('id', uuid)
    router
      .put('/produtos/:id', [AdminProdutosController, 'update'])
      .as('produtos.update')
      .where('id', uuid)
    router
      .delete('/produtos/:id', [AdminProdutosController, 'destroy'])
      .as('produtos.destroy')
      .where('id', uuid)

    router.get('/secoes', [AdminSecoesController, 'index']).as('secoes.index')
    router.put('/secoes', [AdminSecoesController, 'update']).as('secoes.update')
  })
  .prefix('/admin')
  .as('admin')
  .use([middleware.auth(), middleware.admin()])

// --------------------------------------------- pré-visualização de e-mails

if (!app.inProduction) {
  router.get('/dev/email/:template', async ({ params, view, response, request }) => {
    const exemplo = {
      numero: 1001,
      cliente: { nome: 'Cliente Exemplo', email: 'cliente@exemplo.com' },
      pagamento: { forma: 'Pix', situacao: 'pendente' },
      pix: null,
      itens: [
        {
          nome: 'Ração Finotrato Gold',
          variacao: 'Filhote / 15 kg',
          quantidade: 1,
          precoUnitario: 189.9,
          subtotal: 189.9,
        },
        {
          nome: 'Coleira Ajustável',
          variacao: 'M / Azul',
          quantidade: 2,
          precoUnitario: 29.9,
          subtotal: 59.8,
        },
      ],
      subtotal: 249.7,
      frete: 0,
      desconto: 0,
      total: 249.7,
      entrega: { tipo: 'domicilio', endereco: 'Rua Exemplo, 123 - Centro' },
      url: 'http://localhost:3333/conta/pedidos',
    }
    const templates: Record<string, Record<string, unknown>> = {
      pedido_confirmado: { pedido: exemplo },
      pedido_atualizado: { pedido: exemplo, status: 'separacao', mensagem: null },
      boas_vindas: { cliente: exemplo.cliente },
      redefinir_senha: {
        cliente: exemplo.cliente,
        url: 'http://localhost:3333/redefinir-senha/exemplo',
        validadeMinutos: 60,
      },
    }
    // Versões em texto puro: /dev/email/boas_vindas_texto
    const base = params.template.replace(/_texto$/, '')
    const dados = templates[base]
    if (!dados) return response.notFound()
    const appUrl = `${request.protocol()}://${request.host()}`
    return view.render(`emails/${params.template}`, { ...dados, appUrl })
  })
}
