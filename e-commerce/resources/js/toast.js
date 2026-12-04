/*
| Avisos rápidos no canto da tela.
| Uso: Toast.sucesso('Salvo!'), Toast.erro('Algo deu errado').
| Mensagens flash do servidor chegam por <template data-flash="tipo">texto</template>.
| O texto é sempre inserido com textContent (nunca innerHTML).
*/
const ICONES = { sucesso: 'i-check', erro: 'i-alert', aviso: 'i-alert', info: 'i-info' }
const CORES = {
  sucesso: 'border-sucesso bg-sucesso-100',
  erro: 'border-erro bg-erro-100',
  aviso: 'border-aviso bg-aviso-100',
  info: 'border-azul bg-azul-50',
}

function container() {
  let el = document.getElementById('toasts')
  if (!el) {
    el = document.createElement('div')
    el.id = 'toasts'
    el.setAttribute('aria-live', 'polite')
    el.className =
      'pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:left-4 sm:items-start'
    document.body.appendChild(el)
  }
  return el
}

function mostrar(mensagem, tipo = 'info', duracao = 4000) {
  const toast = document.createElement('div')
  toast.className = `toast pointer-events-auto flex max-w-sm items-start gap-3 rounded-[16px] border-2 p-3 pr-2 text-sm font-medium shadow-selo-sm ${CORES[tipo] ?? CORES.info}`
  toast.setAttribute('role', tipo === 'erro' ? 'alert' : 'status')

  const svgNs = 'http://www.w3.org/2000/svg'
  const icone = document.createElementNS(svgNs, 'svg')
  icone.setAttribute('class', 'icon mt-0.5 h-5 w-5')
  icone.setAttribute('aria-hidden', 'true')
  const uso = document.createElementNS(svgNs, 'use')
  uso.setAttribute('href', `#${ICONES[tipo] ?? ICONES.info}`)
  icone.appendChild(uso)

  const texto = document.createElement('p')
  texto.className = 'flex-1'
  texto.textContent = mensagem

  const fechar = document.createElement('button')
  fechar.type = 'button'
  fechar.className = 'grid h-7 w-7 shrink-0 place-items-center rounded-full hover:bg-white/60'
  fechar.setAttribute('aria-label', 'Fechar aviso')
  fechar.textContent = '×'

  const remover = () => {
    toast.classList.add('saindo')
    setTimeout(() => toast.remove(), 250)
  }
  fechar.addEventListener('click', remover)

  toast.append(icone, texto, fechar)
  container().appendChild(toast)
  if (duracao > 0) setTimeout(remover, duracao)
}

window.Toast = {
  mostrar,
  sucesso: (m) => mostrar(m, 'sucesso'),
  erro: (m) => mostrar(m, 'erro', 6000),
  aviso: (m) => mostrar(m, 'aviso'),
  info: (m) => mostrar(m, 'info'),
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('template[data-flash]').forEach((tpl) => {
    mostrar(tpl.content.textContent.trim(), tpl.dataset.flash)
    tpl.remove()
  })
})
