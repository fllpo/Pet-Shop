/*
| Sugestões enquanto digita: <form data-busca> com um <input name="q">.
| Busca em /busca/sugestoes (tolerante a acentos e erros de digitação) e
| mostra até 6 produtos. Setas escolhem, Enter abre, Esc fecha. Sem JS, o
| formulário continua levando ao catálogo.
*/
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
let contador = 0

function iniciar(form) {
  const campo = form.querySelector('input[name="q"]')
  if (!campo) return
  const id = `sugestoes-${++contador}`
  const lista = document.createElement('div')
  lista.id = id
  lista.className = 'busca-sugestoes'
  lista.setAttribute('role', 'listbox')
  lista.hidden = true
  form.classList.add('relative')
  form.append(lista)
  campo.setAttribute('role', 'combobox')
  campo.setAttribute('aria-autocomplete', 'list')
  campo.setAttribute('aria-controls', id)
  campo.setAttribute('aria-expanded', 'false')

  let temporizador
  let controle
  let opcoes = []
  let ativa = -1

  const fechar = () => {
    lista.hidden = true
    campo.setAttribute('aria-expanded', 'false')
    campo.removeAttribute('aria-activedescendant')
    ativa = -1
  }

  const marcar = (indice) => {
    ativa = indice
    opcoes.forEach((opcao, i) => opcao.setAttribute('aria-selected', String(i === indice)))
    if (opcoes[indice]) campo.setAttribute('aria-activedescendant', opcoes[indice].id)
  }

  async function buscar() {
    const texto = campo.value.trim()
    if (texto.length < 2) return fechar()
    controle?.abort()
    controle = new AbortController()
    try {
      const resposta = await fetch(`/busca/sugestoes?q=${encodeURIComponent(texto)}`, {
        signal: controle.signal,
        headers: { Accept: 'application/json' },
      })
      const itens = await resposta.json()
      lista.replaceChildren()
      opcoes = itens.map((item, i) => {
        const link = document.createElement('a')
        link.href = item.url
        link.id = `${id}-${i}`
        link.setAttribute('role', 'option')
        const imagem = document.createElement('img')
        imagem.src = item.imagem
        imagem.alt = ''
        const nome = document.createElement('span')
        nome.className = 'min-w-0 flex-1 truncate'
        nome.textContent = item.nome
        const preco = document.createElement('span')
        preco.className = 'font-semibold'
        preco.textContent = item.preco === null ? '' : brl.format(item.preco)
        link.append(imagem, nome, preco)
        return link
      })
      if (!opcoes.length) {
        const vazio = document.createElement('p')
        vazio.className = 'px-3 py-2 text-sm text-marinho-500'
        vazio.textContent = 'Nenhum produto encontrado. Tente outra palavra.'
        lista.append(vazio)
      }
      lista.append(...opcoes)
      lista.hidden = false
      campo.setAttribute('aria-expanded', 'true')
      ativa = -1
    } catch (erro) {
      if (erro.name !== 'AbortError') fechar()
    }
  }

  campo.addEventListener('input', () => {
    clearTimeout(temporizador)
    temporizador = setTimeout(buscar, 200)
  })
  campo.addEventListener('keydown', (evento) => {
    if (lista.hidden) return
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      if (!opcoes.length) return
      const passo = evento.key === 'ArrowDown' ? 1 : -1
      marcar((ativa + passo + opcoes.length) % opcoes.length)
    } else if (evento.key === 'Enter' && opcoes[ativa]) {
      evento.preventDefault()
      window.location.href = opcoes[ativa].href
    } else if (evento.key === 'Escape') {
      fechar()
    }
  })
  document.addEventListener('click', (evento) => {
    if (!form.contains(evento.target)) fechar()
  })
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('form[data-busca]').forEach(iniciar)
})
