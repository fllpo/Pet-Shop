/*
| Aviso de cookies: com JS, a resposta é gravada sem recarregar a página.
| Sem JS, o formulário funciona normalmente (POST e volta para a página).
| "Aceitar todos" liga as estatísticas na hora (resources/js/analytics.js);
| "Só os essenciais" apaga cookies de estatística que já existam.
*/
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

document.addEventListener('submit', async (evento) => {
  const form = evento.target
  if (!(form instanceof HTMLFormElement) || !form.closest('[data-aviso-cookies]')) return
  evento.preventDefault()
  const aviso = form.closest('[data-aviso-cookies]')
  const dados = new FormData(form, evento.submitter)
  aviso.hidden = true
  if (dados.get('escolha') === 'aceito') window.dispatchEvent(new Event('consentimento-analytics'))
  if (dados.get('escolha') === 'recusado') apagarCookiesDeEstatistica()
  try {
    await fetch(form.action, {
      method: 'POST',
      body: dados,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'same-origin',
    })
  } catch {
    // Sem rede: o aviso volta na próxima página, sem prejuízo
  }
})
