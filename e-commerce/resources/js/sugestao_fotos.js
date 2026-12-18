/*
| Sugestão de fotos no formulário de produto (painel).
|
| <button data-sugerir-foto data-campo="#imagem-link" data-previa="#previa-foto">
|   Abre o <dialog data-dialogo-fotos>, pesquisa com o nome e a marca digitados
|   (e, numa variação, os valores dela) e mostra as fotos de /admin/imagens/sugestoes.
|   A foto escolhida vai como link no campo `data-campo` e é baixada pelo
|   servidor ao salvar. Também dá para colar o link de uma imagem.
*/
const miniatura = (url) => `/admin/imagens/miniatura?url=${encodeURIComponent(url)}`

const dialogo = () => document.querySelector('[data-dialogo-fotos]')
let alvo = null
let controle = null

function termoDaBusca(botao) {
  const form = botao.closest('form') || document.getElementById('form-produto')
  const nome = form?.querySelector('[name="nome"]')?.value.trim() ?? ''
  const marca = form?.querySelector('[name="marca"]')?.value.trim() ?? ''
  const partes = [nome]
  if (marca && !nome.toLowerCase().includes(marca.toLowerCase())) partes.push(marca)
  // Numa variação, os valores dela (ex.: Filhote 15 kg) deixam a busca específica
  const linha = botao.closest('tr')
  if (linha) {
    linha.querySelectorAll('[data-campo="valor"]').forEach((input) => partes.push(input.value.trim()))
  }
  return partes.filter(Boolean).join(' ')
}

function mostrarEscolhida(url) {
  if (!alvo) return
  alvo.campo.value = url
  alvo.campo.dispatchEvent(new Event('change', { bubbles: true }))
  // Um arquivo escolhido antes teria prioridade no servidor: limpa
  if (alvo.arquivo) alvo.arquivo.value = ''
  if (alvo.previa) {
    if (alvo.previa.tagName === 'IMG') {
      alvo.previa.src = miniatura(url)
      alvo.previa.hidden = false
    } else {
      alvo.previa.querySelector('img, svg')?.remove()
      const img = document.createElement('img')
      img.src = miniatura(url)
      img.alt = ''
      img.className = 'h-full w-full object-contain'
      alvo.previa.prepend(img)
    }
  }
  document
    .querySelectorAll(`[data-aviso-link="${alvo.seletor}"]`)
    .forEach((aviso) => (aviso.hidden = false))
  dialogo()?.close()
  window.Toast?.sucesso('Foto escolhida. Ela é baixada quando você salvar.')
}

async function buscar() {
  const caixa = dialogo()
  const termo = caixa.querySelector('[data-busca-fotos]').value.trim()
  const estado = caixa.querySelector('[data-estado-fotos]')
  const lista = caixa.querySelector('[data-resultados-fotos]')
  caixa.querySelector('[data-google-imagens]').href =
    `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(termo)}`
  lista.replaceChildren()
  if (termo.length < 2) {
    estado.textContent = 'Digite o nome do produto para buscar.'
    return
  }
  estado.textContent = 'Buscando fotos...'
  controle?.abort()
  controle = new AbortController()
  try {
    const resposta = await fetch(`/admin/imagens/sugestoes?q=${encodeURIComponent(termo)}`, {
      headers: { Accept: 'application/json' },
      signal: controle.signal,
    })
    const dados = await resposta.json()
    if (!dados.configurado) {
      estado.textContent =
        'A busca automática ainda não está configurada. Use o Google Imagens abaixo e cole o link da foto.'
      return
    }
    if (dados.erro) {
      estado.textContent = dados.erro
      return
    }
    if (!dados.fotos.length) {
      estado.textContent = 'Nenhuma foto encontrada. Tente outras palavras ou cole um link.'
      return
    }
    estado.textContent = `${dados.fotos.length} fotos para "${termo}". Clique na que quiser.`
    lista.append(
      ...dados.fotos.map((foto) => {
        const item = document.createElement('li')
        const botao = document.createElement('button')
        botao.type = 'button'
        botao.className = 'foto-sugerida'
        botao.title = [foto.titulo, foto.origem].filter(Boolean).join(' · ')
        botao.setAttribute('aria-label', `Usar a foto: ${foto.titulo || foto.origem || 'sem título'}`)
        botao.dataset.url = foto.url
        const img = document.createElement('img')
        img.src = foto.miniatura
        img.alt = ''
        img.loading = 'lazy'
        img.className = 'h-full w-full object-contain'
        // Miniatura que não carregou: some da lista
        img.addEventListener('error', () => item.remove())
        botao.append(img)
        const origem = document.createElement('span')
        origem.className = 'mt-1 block truncate text-center text-xs text-marinho-500'
        origem.textContent = foto.largura ? `${foto.origem} · ${foto.largura}×${foto.altura}` : foto.origem
        item.append(botao, origem)
        return item
      })
    )
  } catch (erro) {
    if (erro.name !== 'AbortError') estado.textContent = 'Não deu para buscar agora. Tente de novo.'
  }
}

document.addEventListener('click', (evento) => {
  const abrir = evento.target.closest('[data-sugerir-foto]')
  if (abrir) {
    const caixa = dialogo()
    if (!caixa) return
    const seletor = abrir.dataset.campo
    alvo = {
      seletor,
      campo: document.querySelector(seletor),
      previa: abrir.dataset.previa ? document.querySelector(abrir.dataset.previa) : null,
      arquivo: abrir.dataset.arquivo ? document.querySelector(abrir.dataset.arquivo) : null,
    }
    if (!alvo.campo) return
    caixa.querySelector('[data-busca-fotos]').value = termoDaBusca(abrir)
    caixa.querySelector('[data-link-colado]').value = ''
    caixa.showModal()
    buscar()
    return
  }
  if (evento.target.closest('[data-buscar-fotos]')) {
    buscar()
    return
  }
  const foto = evento.target.closest('.foto-sugerida')
  if (foto?.dataset.url) {
    mostrarEscolhida(foto.dataset.url)
    return
  }
  if (evento.target.closest('[data-usar-link]')) {
    const campo = dialogo().querySelector('[data-link-colado]')
    const link = campo.value.trim()
    if (!/^https?:\/\/\S+$/i.test(link)) {
      dialogo().querySelector('[data-estado-fotos]').textContent =
        'Cole um link que comece com http:// ou https://.'
      campo.focus()
      return
    }
    mostrarEscolhida(link)
  }
})

// Enter na caixa de busca pesquisa (sem enviar formulário nenhum)
document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Enter' && evento.target.matches?.('[data-busca-fotos]')) {
    evento.preventDefault()
    buscar()
  }
})
