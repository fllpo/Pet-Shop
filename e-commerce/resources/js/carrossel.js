/*
| Carrossel de fotos no cartão do produto (components/produto/card.edge).
|
| <div data-carrossel>
|   <div data-carrossel-lista> <a><img></a> <a><img></a> ... </div>
|   <button data-carrossel-seta="-1"> <button data-carrossel-seta="1">
|   <span data-carrossel-ponto aria-current="true"></span> ...
| </div>
|
| A lista é uma rolagem horizontal com "snap": sem JS dá para arrastar no
| celular. As setas passam de foto em foto (e dão a volta no fim) e os pontos
| mostram qual foto está à vista.
*/
const semAnimacao = window.matchMedia('(prefers-reduced-motion: reduce)')

function indiceAtual(lista) {
  return Math.round(lista.scrollLeft / Math.max(1, lista.clientWidth))
}

document.addEventListener('click', (evento) => {
  const seta = evento.target.closest('[data-carrossel-seta]')
  if (!seta) return
  evento.preventDefault()
  const lista = seta.closest('[data-carrossel]')?.querySelector('[data-carrossel-lista]')
  if (!lista) return
  const total = lista.children.length
  const proxima = (indiceAtual(lista) + Number(seta.dataset.carrosselSeta) + total) % total
  lista.scrollTo({ left: proxima * lista.clientWidth, behavior: semAnimacao.matches ? 'auto' : 'smooth' })
})

// "scroll" não sobe pelo DOM: escuta na captura para pegar qualquer carrossel
document.addEventListener(
  'scroll',
  (evento) => {
    const lista = evento.target
    if (!(lista instanceof Element) || !lista.matches('[data-carrossel-lista]')) return
    const atual = indiceAtual(lista)
    lista
      .closest('[data-carrossel]')
      .querySelectorAll('[data-carrossel-ponto]')
      .forEach((ponto, n) => ponto.setAttribute('aria-current', String(n === atual)))
  },
  true
)
