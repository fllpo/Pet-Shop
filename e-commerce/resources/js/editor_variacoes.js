/*
| Editor de variações do formulário de produto (painel).
|
| O lojista define até 3 "opções" (ex.: Fase e Peso, ou Tamanho e Cor) e cada
| linha da tabela é uma variação com um valor por opção, preço e estoque.
|
| Campos enviados (multipart):
|   opcoes[0..2]
|   variacoes[i][id|sku|preco|preco_cartao|preco_antigo|estoque|ativo]
|   variacoes[i][valores][k]  -> valor da opção k
|   variacoes[i][imagem]      -> arquivo opcional
*/
const MAX_OPCOES = 3

function criar(tag, atributos = {}, filhos = []) {
  const el = document.createElement(tag)
  for (const [chave, valor] of Object.entries(atributos)) {
    if (valor === false || valor === null || valor === undefined) continue
    if (chave === 'class') el.className = valor
    else if (chave === 'text') el.textContent = valor
    else el.setAttribute(chave, valor === true ? '' : valor)
  }
  el.append(...filhos)
  return el
}

function icone(id) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  const uso = document.createElementNS(ns, 'use')
  uso.setAttribute('href', `#${id}`)
  svg.appendChild(uso)
  return svg
}

function formatarNumero(valor) {
  if (valor === null || valor === undefined || valor === '') return ''
  return String(valor).replace('.', ',')
}

function iniciar(raiz) {
  const fonte = raiz.querySelector('[data-editor-json]')
  const dados = fonte ? JSON.parse(fonte.textContent) : { opcoes: [], variacoes: [] }
  const camposOpcao = [...raiz.querySelectorAll('[data-opcao-nome]')]
  const cabecalho = raiz.querySelector('[data-cabecalho]')
  const corpo = raiz.querySelector('[data-linhas]')
  const botaoAdicionar = raiz.querySelector('[data-adicionar-variacao]')
  // Erros de validação vindos do servidor: { 'variacoes.1.preco': ['...'] }
  const erros = dados.erros ?? {}

  // Estado em memória: lido dos campos antes de cada redesenho
  let linhas = dados.variacoes.length
    ? dados.variacoes
    : [{ id: '', sku: '', valores: [], preco: '', precoCartao: '', precoAntigo: '', estoque: 0, ativo: true }]

  linhas = linhas.map((v) => ({
    ...v,
    valores: v.valores ?? (dados.opcoes ?? []).map((o) => v.atributos?.[o] ?? ''),
  }))

  const opcoesAtuais = () =>
    camposOpcao.map((c) => c.value.trim()).filter(Boolean).slice(0, MAX_OPCOES)

  function lerCampos() {
    corpo.querySelectorAll('tr[data-linha]').forEach((tr, i) => {
      const linha = linhas[i]
      if (!linha) return
      tr.querySelectorAll('[data-campo]').forEach((input) => {
        const campo = input.dataset.campo
        if (campo === 'valor') linha.valores[Number(input.dataset.indice)] = input.value
        else if (campo === 'ativo') linha.ativo = input.checked
        else linha[campo] = input.value
      })
    })
  }

  function campoTexto(nome, valor, rotulo, extra = {}) {
    // variacoes[1][preco] -> variacoes.1.preco; variacoes[1][valores][0] -> variacoes.1.valores.0
    const chave = nome.replace(/\[(\w+)\]/g, '.$1')
    const erro = erros[chave]?.[0]
    const input = criar('input', {
      class: 'input !py-2 !px-3 text-sm',
      name: nome,
      value: valor ?? '',
      'aria-label': rotulo,
      ...extra,
    })
    if (erro) {
      input.classList.add('input-erro')
      input.setAttribute('aria-invalid', 'true')
      input.title = erro
    }
    return input
  }

  let desenhos = 0
  function desenhar() {
    const opcoes = opcoesAtuais()

    cabecalho.replaceChildren(
      criar('tr', {}, [
        ...opcoes.map((o) => criar('th', { scope: 'col', text: o })),
        criar('th', { scope: 'col', text: 'Preço Pix (R$)' }),
        criar('th', { scope: 'col', text: 'Preço cartão' }),
        criar('th', { scope: 'col', text: 'De (R$)' }),
        criar('th', { scope: 'col', text: 'Estoque' }),
        criar('th', { scope: 'col', text: 'Código' }),
        criar('th', { scope: 'col', text: 'Foto' }),
        criar('th', { scope: 'col', text: 'Ativa' }),
        criar('th', { scope: 'col' }, [criar('span', { class: 'sr-only', text: 'Remover' })]),
      ])
    )

    corpo.replaceChildren(
      ...linhas.map((linha, i) => {
        const p = `variacoes[${i}]`
        // Depois de adicionar ou remover linhas, os erros antigos não valem mais
        if (i === 0 && desenhos > 0) for (const chave of Object.keys(erros)) delete erros[chave]
        const nome = linha.valores.filter(Boolean).join(' / ') || `variação ${i + 1}`

        const valores = opcoes.map((opcao, k) => {
          const input = campoTexto(`${p}[valores][${k}]`, linha.valores[k], `${opcao} da ${nome}`, {
            'data-campo': 'valor',
            'data-indice': k,
            required: true,
            placeholder: opcao === 'Peso' ? '15 kg' : '',
          })
          return criar('td', { class: 'min-w-28' }, [input])
        })

        const remover = criar(
          'button',
          {
            type: 'button',
            class:
              'grid h-10 w-10 place-items-center rounded-full text-marinho-500 hover:bg-erro-100 hover:text-erro disabled:opacity-30',
            'aria-label': `Remover ${nome}`,
            'data-remover': i,
            disabled: linhas.length === 1,
          },
          [icone('i-trash')]
        )

        const foto = criar('label', {
          id: `var-foto-${i}`,
          class:
            'grid h-10 w-10 cursor-pointer place-items-center overflow-hidden rounded-[12px] border-2 border-dashed border-marinho-400 hover:border-marinho',
          title: 'Foto desta variação (opcional)',
        })
        const temFoto = linha.imagemUrl && !linha.removerImagem
        if (linha.imagemLink) {
          // Foto escolhida nas sugestões: mostrada pela miniatura do próprio site
          foto.append(
            criar('img', {
              src: `/admin/imagens/miniatura?url=${encodeURIComponent(linha.imagemLink)}`,
              alt: '',
              class: 'h-full w-full object-contain',
            })
          )
        } else if (temFoto) {
          foto.append(criar('img', { src: linha.imagemUrl, alt: '', class: 'h-full w-full object-contain' }))
        } else {
          foto.append(icone('i-plus'))
        }
        foto.append(
          criar('input', {
            type: 'file',
            id: `var-arquivo-${i}`,
            name: `${p}[imagem]`,
            accept: 'image/jpeg,image/png,image/webp',
            class: 'sr-only',
            'aria-label': `Foto da ${nome}`,
          })
        )
        // Link da foto escolhida nas sugestões (resources/js/sugestao_fotos.js)
        const link = criar('input', {
          type: 'hidden',
          id: `var-link-${i}`,
          name: `${p}[imagem_link]`,
          value: linha.imagemLink ?? '',
          'data-campo': 'imagemLink',
        })
        const sugerir = criar('button', {
          type: 'button',
          class: 'text-xs font-semibold text-azul underline hover:text-marinho',
          'data-sugerir-foto': '',
          'data-campo': `#var-link-${i}`,
          'data-previa': `#var-foto-${i}`,
          'data-arquivo': `#var-arquivo-${i}`,
          'aria-label': `Sugerir foto para ${nome}`,
          text: 'Sugerir',
        })

        return criar('tr', { 'data-linha': i }, [
          ...valores,
          criar('td', {}, [
            criar('input', { type: 'hidden', name: `${p}[id]`, value: linha.id ?? '' }),
            campoTexto(`${p}[preco]`, formatarNumero(linha.preco), `Preço Pix da ${nome}`, {
              'data-campo': 'preco',
              inputmode: 'decimal',
              required: true,
              class: 'input !py-2 !px-3 text-sm w-28',
            }),
          ]),
          criar('td', {}, [
            campoTexto(`${p}[preco_cartao]`, formatarNumero(linha.precoCartao), `Preço no cartão da ${nome}`, {
              'data-campo': 'precoCartao',
              inputmode: 'decimal',
              class: 'input !py-2 !px-3 text-sm w-28',
            }),
          ]),
          criar('td', {}, [
            campoTexto(`${p}[preco_antigo]`, formatarNumero(linha.precoAntigo), `Preço anterior da ${nome}`, {
              'data-campo': 'precoAntigo',
              inputmode: 'decimal',
              class: 'input !py-2 !px-3 text-sm w-28',
            }),
          ]),
          criar('td', {}, [
            campoTexto(`${p}[estoque]`, linha.estoque ?? 0, `Estoque da ${nome}`, {
              'data-campo': 'estoque',
              inputmode: 'numeric',
              class: 'input !py-2 !px-3 text-sm w-20',
            }),
          ]),
          criar('td', {}, [
            campoTexto(`${p}[sku]`, linha.sku, `Código da ${nome}`, {
              'data-campo': 'sku',
              class: 'input !py-2 !px-3 text-sm w-28',
            }),
          ]),
          criar('td', {}, [
            criar('div', { class: 'flex items-center gap-1' }, [
              foto,
              link,
              sugerir,
              // × tira a foto própria: a variação passa a usar a foto principal
              linha.imagemUrl
                ? criar('button', {
                    'type': 'button',
                    'class': 'text-xs font-semibold text-marinho-500 underline hover:text-erro',
                    'data-tirar-foto': i,
                    'aria-label': linha.removerImagem ? `Manter a foto da ${nome}` : `Tirar a foto da ${nome}`,
                    'text': linha.removerImagem ? 'desfazer' : '×',
                  })
                : '',
              linha.removerImagem
                ? criar('input', { type: 'hidden', name: `${p}[remover_imagem]`, value: '1' })
                : '',
            ]),
          ]),
          criar('td', { class: 'text-center' }, [
            criar('input', {
              type: 'checkbox',
              class: 'check',
              name: `${p}[ativo]`,
              value: '1',
              checked: linha.ativo !== false,
              'data-campo': 'ativo',
              'aria-label': `${nome} visível na loja`,
            }),
          ]),
          criar('td', { class: 'text-right' }, [remover]),
        ])
      })
    )
    desenhos++
  }

  // Arquivos escolhidos se perdem ao redesenhar; avisamos para escolher por último
  raiz.addEventListener('change', (evento) => {
    if (evento.target.type === 'file') {
      const label = evento.target.closest('label')
      const arquivo = evento.target.files?.[0]
      if (label && arquivo) {
        label.querySelector('img, svg')?.remove()
        label.prepend(
          criar('img', { src: URL.createObjectURL(arquivo), alt: '', class: 'h-full w-full object-contain' })
        )
      }
    }
  })

  camposOpcao.forEach((campo) =>
    campo.addEventListener('change', () => {
      lerCampos()
      desenhar()
    })
  )

  botaoAdicionar?.addEventListener('click', () => {
    lerCampos()
    const ultima = linhas.at(-1)
    linhas.push({
      id: '',
      sku: '',
      valores: [...(ultima?.valores ?? [])].map(() => ''),
      preco: ultima?.preco ?? '',
      precoCartao: ultima?.precoCartao ?? '',
      precoAntigo: '',
      estoque: 0,
      ativo: true,
    })
    desenhar()
    corpo.querySelector('tr:last-child input:not([type=hidden])')?.focus()
  })

  corpo.addEventListener('click', (evento) => {
    const tirar = evento.target.closest('[data-tirar-foto]')
    if (tirar) {
      lerCampos()
      const linha = linhas[Number(tirar.dataset.tirarFoto)]
      linha.removerImagem = !linha.removerImagem
      desenhar()
      return
    }
  })

  corpo.addEventListener('click', (evento) => {
    const botao = evento.target.closest('[data-remover]')
    if (!botao || linhas.length === 1) return
    lerCampos()
    linhas.splice(Number(botao.dataset.remover), 1)
    desenhar()
  })

  desenhar()
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-editor-variacoes]').forEach(iniciar)
})
