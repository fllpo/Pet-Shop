/*
| Checkout: cada forma de pagamento só aparece com o tipo de entrega em que
| vale (o CSS esconde). Ao trocar a entrega, se a forma marcada sumiu, marca a
| primeira visível. Sem JS, o servidor recusa a combinação com uma mensagem.
*/
function ajustarPagamento(raiz) {
  const marcada = raiz.querySelector('[data-pagamentos] input[name="formaPagamento"]:checked')
  if (marcada && marcada.offsetParent !== null) return
  const visivel = [...raiz.querySelectorAll('[data-pagamentos] input[name="formaPagamento"]')].find(
    (input) => input.closest('label')?.offsetParent !== null
  )
  if (visivel) visivel.checked = true
}

document.addEventListener('change', (evento) => {
  if (evento.target?.name !== 'tipoEntrega') return
  const raiz = evento.target.closest('[data-checkout]')
  if (raiz) ajustarPagamento(raiz)
})
