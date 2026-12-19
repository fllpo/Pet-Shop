/*
| Seletor de variações na página do produto.
|
| <div data-seletor-variacoes>
|   <script type="application/json" data-variacoes-json>{ opcoes, variacoes, selecionada, parcelas }</script>
|   <button class="chip" data-opcao="Peso" data-valor="15 kg">15 kg</button>
|   <input type="hidden" name="variacaoId" data-variacao-id>
|   <span data-preco></span> <s data-preco-antigo></s> <p data-parcelas></p>
|   <span data-estoque></span> <button data-adicionar>...</button>
|   <button data-foto="/url.webp">   (galeria: clicar escolhe a variação da foto)
| </div>
*/
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function iniciar(raiz) {
  const fonte = raiz.querySelector('[data-variacoes-json]')
  if (!fonte) return
  const { opcoes, variacoes, selecionada, parcelas } = JSON.parse(fonte.textContent)
  if (!variacoes?.length) return

  let atual = variacoes.find((v) => v.id === selecionada) ?? variacoes[0]
  const escolha = { ...atual.atributos }

  const chips = [...raiz.querySelectorAll('[data-opcao]')]
  // O form do carrinho e o do "Avise-me" levam o id da variação escolhida
  const camposId = [...raiz.querySelectorAll('[data-variacao-id]')]
  const aviseMe = raiz.querySelector('[data-avise-me]')
  const elPreco = raiz.querySelector('[data-preco]')
  const elAntigo = raiz.querySelector('[data-preco-antigo]')
  const elParcelas = raiz.querySelector('[data-parcelas]')
  const elEstoque = raiz.querySelector('[data-estoque]')
  const elSku = raiz.querySelector('[data-sku]')
  const botao = raiz.querySelector('[data-adicionar]')
  const campoQtd = raiz.querySelector('input[name="quantidade"]')
  const imagem = document.querySelector('[data-foto-principal]')

  const combina = (v, atributos) => opcoes.every((o) => v.atributos[o] === atributos[o])

  function existeCom(opcao, valor) {
    // Existe variação com este valor mantendo as outras escolhas?
    return variacoes.some((v) =>
      opcoes.every((o) => (o === opcao ? v.atributos[o] === valor : v.atributos[o] === escolha[o]))
    )
  }

  function render() {
    chips.forEach((chip) => {
      const { opcao, valor } = chip.dataset
      chip.setAttribute('aria-pressed', String(escolha[opcao] === valor))
      chip.toggleAttribute('data-indisponivel', !existeCom(opcao, valor))
      chip.classList.toggle('opacity-50', !existeCom(opcao, valor))
    })

    camposId.forEach((campo) => (campo.value = atual.id))
    if (elPreco) elPreco.textContent = brl.format(atual.preco)
    if (elAntigo) {
      elAntigo.hidden = !atual.precoAntigo
      const valor = elAntigo.querySelector('[data-valor]')
      if (valor && atual.precoAntigo) valor.textContent = brl.format(atual.precoAntigo)
    }
    if (elParcelas) {
      const cartao = atual.precoCartao ?? atual.preco
      elParcelas.textContent =
        parcelas > 1
          ? `ou ${parcelas}x de ${brl.format(cartao / parcelas)} no cartão`
          : `${brl.format(cartao)} no cartão`
    }
    if (elSku) elSku.textContent = atual.sku ? `Código ${atual.sku}` : ''
    if (campoQtd) campoQtd.max = String(Math.max(1, Math.min(99, atual.estoque)))

    const temEstoque = atual.estoque > 0
    if (aviseMe) aviseMe.hidden = temEstoque
    if (elEstoque) {
      elEstoque.className = `badge ${temEstoque ? (atual.estoque <= 5 ? 'badge-aviso' : 'badge-sucesso') : 'badge-erro'}`
      elEstoque.lastChild.textContent = temEstoque
        ? atual.estoque <= 5
          ? ` Últimas ${atual.estoque} unidades`
          : ' Em estoque'
        : ' Esgotado'
    }
    if (botao) {
      botao.disabled = !temEstoque
      botao.querySelector('[data-rotulo]')?.replaceChildren(temEstoque ? 'Adicionar ao carrinho' : 'Esgotado')
    }
    if (imagem && atual.imagem) {
      imagem.src = atual.imagem
      // Marca a miniatura da foto mostrada
      document
        .querySelectorAll('[data-foto]')
        .forEach((b) => b.setAttribute('aria-current', String(b.dataset.foto === atual.imagem)))
    }
  }

  // Foto da galeria: escolhe a variação dessa foto, mantendo o máximo das
  // outras escolhas (ex.: clicar no aroma Lavanda não troca o tamanho)
  function escolherPelaFoto(url) {
    const daFoto = variacoes.filter((v) => v.imagem === url)
    if (!daFoto.length || daFoto.includes(atual)) return
    const pontos = (v) =>
      opcoes.filter((o) => v.atributos[o] === escolha[o]).length * 2 + (v.estoque > 0 ? 1 : 0)
    atual = daFoto.reduce((melhor, v) => (pontos(v) > pontos(melhor) ? v : melhor))
    Object.assign(escolha, atual.atributos)
    render()
  }

  raiz.addEventListener('click', (evento) => {
    const foto = evento.target.closest('[data-foto]')
    if (foto) return escolherPelaFoto(foto.dataset.foto)
    const chip = evento.target.closest('[data-opcao]')
    if (!chip) return
    const { opcao, valor } = chip.dataset
    escolha[opcao] = valor
    // Combinação exata ou, se não existir, a primeira variação com o valor clicado
    atual =
      variacoes.find((v) => combina(v, escolha)) ??
      variacoes.find((v) => v.atributos[opcao] === valor) ??
      atual
    Object.assign(escolha, atual.atributos)
    render()
  })

  render()
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-seletor-variacoes]').forEach(iniciar)
})
