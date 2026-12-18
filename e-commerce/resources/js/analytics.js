/*
| Google Analytics 4 e Pixel da Meta, só com consentimento (LGPD).
| O servidor põe a configuração em <script id="config-analytics"> quando as
| ferramentas estão ligadas (config/analytics.ts). Nada é carregado até o
| visitante aceitar: na hora do clique (evento "consentimento-analytics") ou
| numa visita seguinte (cookie consentimento_cookies=aceito).
|
| Eventos: view_item / ViewContent na página do produto e purchase / Purchase
| na tela de pedido recebido.
*/
const fonte = document.getElementById('config-analytics')
const config = fonte ? JSON.parse(fonte.textContent) : null
let iniciado = false

function carregarScript(src) {
  const script = document.createElement('script')
  script.async = true
  script.src = src
  document.head.append(script)
}

function google(id, evento) {
  window.dataLayer = window.dataLayer || []
  // gtag precisa empurrar o objeto "arguments", não um array
  window.gtag = function () {
    window.dataLayer.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', id)
  carregarScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`)
  if (!evento) return
  const items = (evento.itens || []).map((i) => ({
    item_id: i.id,
    item_name: i.nome,
    price: i.preco,
    quantity: i.quantidade || 1,
  }))
  if (evento.tipo === 'view_item') {
    window.gtag('event', 'view_item', { currency: 'BRL', value: evento.valor, items })
  } else if (evento.tipo === 'purchase') {
    window.gtag('event', 'purchase', {
      transaction_id: String(evento.id),
      currency: 'BRL',
      value: evento.valor,
      shipping: evento.frete || 0,
      items,
    })
  }
}

function meta(id, evento) {
  // Equivalente ao trecho oficial do Pixel, sem script inline (CSP)
  const fbq = function () {
    fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments)
  }
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  window.fbq = fbq
  window._fbq = fbq
  carregarScript('https://connect.facebook.net/en_US/fbevents.js')
  fbq('init', id)
  fbq('track', 'PageView')
  if (!evento) return
  const ids = (evento.itens || []).map((i) => i.id)
  if (evento.tipo === 'view_item') {
    fbq('track', 'ViewContent', { content_ids: ids, content_type: 'product', value: evento.valor, currency: 'BRL' })
  } else if (evento.tipo === 'purchase') {
    fbq(
      'track',
      'Purchase',
      { content_ids: ids, content_type: 'product', value: evento.valor, currency: 'BRL' },
      { eventID: `pedido-${evento.id}` }
    )
  }
}

function iniciar() {
  if (!config || iniciado) return
  iniciado = true
  if (config.googleId) google(config.googleId, config.evento)
  if (config.metaPixelId) meta(config.metaPixelId, config.evento)
}

if (config?.consentido) iniciar()
window.addEventListener('consentimento-analytics', iniciar)
