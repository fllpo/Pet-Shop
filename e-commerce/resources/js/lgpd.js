/*
| Aviso de cookies: com JS, a resposta é gravada sem recarregar a página.
| Sem JS, o formulário funciona normalmente (POST e volta para a página).
| "Aceitar todos" liga as estatísticas na hora (resources/js/analytics.js);
| "Só os essenciais" apaga cookies de estatística que já existam.
|
| O servidor grava o cookie aviso_cookies (1 ano) e para de mostrar o aviso.
| A resposta também fica no localStorage, para que:
| - as outras abas já abertas escondam o aviso na hora (evento "storage");
| - uma página que volta do cache ("voltar" do navegador) não mostre o aviso;
| - se o POST falhou (sem rede, sessão vencida numa aba antiga), o aviso não
|   apareça de novo: a próxima página reenvia a resposta com um token novo.
*/
const CHAVE = 'lipeshow-aviso-cookies'

function lerResposta() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE)) || null
  } catch {
    return null
  }
}

function guardarResposta(escolha) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify({ escolha: escolha || null, em: Date.now() }))
  } catch {
    // Navegação privada sem localStorage: fica só o cookie do servidor
  }
}

function apagarCookiesDeEstatistica() {
  const dominio = window.location.hostname.split('.').slice(-2).join('.')
  document.cookie.split(';').forEach((par) => {
    const nome = par.split('=')[0].trim()
    if (!/^(_ga|_gid|_gat|_fbp|_fbc)/.test(nome)) return
    for (const alvo of ['', `; domain=${window.location.hostname}`, `; domain=.${dominio}`]) {
      document.cookie = `${nome}=; Max-Age=0; path=/${alvo}`
    }
  })
}

async function enviar(form, dados) {
  try {
    const resposta = await fetch(form.action, {
      method: 'POST',
      body: dados,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'same-origin',
    })
    return resposta.status === 204
  } catch {
    return false
  }
}

/**
 * O aviso pede escolha (Aceitar / Só os essenciais) quando as estatísticas
 * estão ligadas. Um "Entendi" antigo não vale como consentimento.
 */
function respostaServe(aviso, resposta) {
  if (!resposta) return false
  const pedeEscolha = aviso.querySelector('button[name="escolha"]') !== null
  return !pedeEscolha || resposta.escolha === 'aceito' || resposta.escolha === 'recusado'
}

function aplicar(aviso, escolha) {
  aviso.hidden = true
  if (escolha === 'aceito') window.dispatchEvent(new Event('consentimento-analytics'))
  if (escolha === 'recusado') apagarCookiesDeEstatistica()
}

/** Esconde o aviso se a pessoa já respondeu em outra aba ou antes do cache */
function conferirAviso({ reenviar }) {
  const aviso = document.querySelector('[data-aviso-cookies]')
  if (!aviso || aviso.hidden) return
  const resposta = lerResposta()
  if (!respostaServe(aviso, resposta)) return
  aplicar(aviso, resposta.escolha)
  if (!reenviar) return
  // O servidor ainda mostrou o aviso: o cookie não chegou. Grava de novo.
  const form = aviso.querySelector('form')
  const dados = new FormData(form)
  if (resposta.escolha) dados.set('escolha', resposta.escolha)
  enviar(form, dados)
}

document.addEventListener('submit', async (evento) => {
  const form = evento.target
  if (!(form instanceof HTMLFormElement)) return

  // "Preferências de cookies" no rodapé: esquece a resposta e deixa o POST seguir
  if (form.matches('[data-redefinir-cookies]')) {
    try {
      localStorage.removeItem(CHAVE)
    } catch {}
    return
  }

  const aviso = form.closest('[data-aviso-cookies]')
  if (!aviso) return
  evento.preventDefault()
  const dados = new FormData(form, evento.submitter)
  const escolha = dados.get('escolha')
  guardarResposta(escolha)
  aplicar(aviso, escolha)
  await enviar(form, dados)
})

// Depois dos outros módulos: o analytics.js precisa estar ouvindo o consentimento
setTimeout(() => conferirAviso({ reenviar: true }), 0)
window.addEventListener('pageshow', (evento) => {
  if (evento.persisted) conferirAviso({ reenviar: false })
})
window.addEventListener('storage', (evento) => {
  if (evento.key === CHAVE) conferirAviso({ reenviar: false })
})
