/*
| Coração de favorito: <form data-favorito> com um <button aria-pressed>.
| Com JS, marca e desmarca sem recarregar a página. Sem JS (ou sem login),
| o formulário segue normal: o servidor manda para o login quando precisa.
*/
document.addEventListener('submit', async (evento) => {
  const form = evento.target
  if (!(form instanceof HTMLFormElement) || !form.matches('[data-favorito]')) return
  evento.preventDefault()
  const botao = form.querySelector('button')
  botao.disabled = true
  try {
    const resposta = await fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
      credentials: 'same-origin',
    })
    // Sem login: 401 (pedido JSON) ou redirecionamento para /entrar
    if (resposta.status === 401) {
      window.location.href = '/entrar'
      return
    }
    if (resposta.redirected || !resposta.headers.get('content-type')?.includes('json')) {
      window.location.href = resposta.url
      return
    }
    const { favorito } = await resposta.json()
    // Atualiza todos os corações do mesmo produto na página
    document.querySelectorAll(`form[data-favorito][action="${form.getAttribute('action')}"] button`).forEach((b) => {
      b.setAttribute('aria-pressed', String(favorito))
      b.setAttribute(
        'aria-label',
        b.getAttribute('aria-label').replace(/^(Remover|Salvar)/, favorito ? 'Remover' : 'Salvar').replace(/ (dos|nos) favoritos$/, favorito ? ' dos favoritos' : ' nos favoritos')
      )
    })
    window.Toast?.sucesso(favorito ? 'Salvo nos favoritos.' : 'Removido dos favoritos.')
  } catch {
    form.submit()
  } finally {
    botao.disabled = false
  }
})
