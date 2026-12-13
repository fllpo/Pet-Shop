/*
| Aviso de cookies: com JS, o "Entendi" grava o cookie sem recarregar a página.
| Sem JS, o formulário funciona normalmente (POST e volta para a página).
*/
document.addEventListener('submit', async (evento) => {
  const form = evento.target
  if (!(form instanceof HTMLFormElement) || !form.closest('[data-aviso-cookies]')) return
  evento.preventDefault()
  const aviso = form.closest('[data-aviso-cookies]')
  aviso.hidden = true
  try {
    await fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'same-origin',
    })
  } catch {
    // Sem rede: o aviso volta na próxima página, sem prejuízo
  }
})
