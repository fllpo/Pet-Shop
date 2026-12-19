/*
| Gerador de posts para redes sociais (/admin/posts).
|
| Os produtos vêm do banco (<script data-posts-json>): uma linha por variação,
| com nome, medida (peso/tamanho, vai num selo ao lado do preço), etiquetas
| (fase, sabor, tipo... na ordem de importância), pets, preços e foto. O que
| for mudado na prévia vale só para o post e fica guardado neste navegador
| (localStorage, por variação). "Voltar ao cadastro" descarta os ajustes.
|
| O desenho é feito num <canvas> 1080×1350 (feed) ou 1080×1920 (story) com a
| fonte Poppins e o logo do próprio site, e baixado como PNG.
*/
import { criarZip, salvarArquivo } from './zip.js'

const NAVY = '#12296B'
const BLUE = '#1F5FD6'
const ORANGE = '#FF7A1A'
const LIGHT = '#E8EFFC'
const CHAVE = 'lipeshow-posts-v2'
const CAMPOS_TEXTO = ['nome', 'marca', 'medida', 'para', 'preco', 'antigo', 'selo', 'botao']
const SEM_DESTAQUE = /^(comum|padr[aã]o|normal|tradicional|-)$/i

const LAYOUT = {
  feed: { H: 1350, tag: 80, logo: 68, img: [178, 742], title: 832, sub: 880, price: 920, btn: 1110, addr: 1265, blob: 1 },
  story: { H: 1920, tag: 250, logo: 238, img: [355, 1075], title: 1168, sub: 1218, price: 1262, btn: 1462, addr: 1620, blob: 1.35 },
}

// ------------------------------------------------------------ utilidades

function carregarImagem(src) {
  return new Promise((resolver, rejeitar) => {
    const img = new Image()
    img.onload = () => resolver(img)
    img.onerror = rejeitar
    img.src = src
  })
}

/** "170,00" ou "R$ 1.234,5" -> "R$ 1.234,50" */
function dinheiro(valor) {
  let texto = String(valor || '').trim()
  if (!texto) return ''
  texto = texto.replace(/R\$\s*/i, '').replace(/\s/g, '')
  if (/,\d{1,2}$/.test(texto)) texto = texto.replace(/\./g, '').replace(',', '.')
  const numero = Number.parseFloat(texto.replace(/[^\d.]/g, ''))
  if (Number.isNaN(numero)) return valor
  return 'R$ ' + numero.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Etiquetas embaixo do nome, na ordem de importância: as informações marcadas
 * (fase, sabor, tipo...), depois "para cães" e a marca (quando não está no nome).
 */
function etiquetas(p) {
  const lista = (p.infos || []).filter((i) => i.mostrar !== false && i.valor.trim()).map((i) => ({ texto: i.valor.trim() }))
  const para = (p.para || '').trim()
  if (para) lista.push({ texto: /^para\b/i.test(para) ? para : 'para ' + para, cor: 'laranja' })
  if ((p.marca || '').trim()) lista.push({ texto: p.marca.trim(), cor: 'contorno' })
  return lista
}

/** Resumo em texto (lista do painel e nome do arquivo) */
const resumo = (p) => (p.infos || []).filter((i) => i.mostrar !== false).map((i) => i.valor).join(' · ')

function slug(texto) {
  return (texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function ajustarFonte(ctx, texto, peso, tamanho, larguraMax, minimo) {
  let t = tamanho
  ctx.font = `${peso} ${t}px Poppins`
  while (ctx.measureText(texto).width > larguraMax && t > minimo) {
    t -= 1
    ctx.font = `${peso} ${t}px Poppins`
  }
  return t
}

/**
 * Prepara uma foto: opcionalmente tira o fundo branco ligado à borda e corta
 * as sobras transparentes (as fotos do site têm margem em volta do produto).
 */
function prepararFoto(img, tirarFundo) {
  const escala = Math.min(1, 1400 / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * escala))
  const h = Math.max(1, Math.round(img.height * escala))
  const tela = document.createElement('canvas')
  tela.width = w
  tela.height = h
  const ctx = tela.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, w, h)
  const dados = ctx.getImageData(0, 0, w, h)
  const a = dados.data

  if (tirarFundo) {
    const LIMITE = 238
    const visto = new Uint8Array(w * h)
    const pilha = []
    const branco = (i) => a[i * 4 + 3] > 0 && a[i * 4] >= LIMITE && a[i * 4 + 1] >= LIMITE && a[i * 4 + 2] >= LIMITE
    for (let x = 0; x < w; x++) pilha.push(x, (h - 1) * w + x)
    for (let y = 0; y < h; y++) pilha.push(y * w, y * w + w - 1)
    while (pilha.length) {
      const i = pilha.pop()
      if (visto[i]) continue
      visto[i] = 1
      if (!branco(i)) continue
      a[i * 4 + 3] = 0
      const px = i % w
      const py = (i / w) | 0
      if (px > 0) pilha.push(i - 1)
      if (px < w - 1) pilha.push(i + 1)
      if (py > 0) pilha.push(i - w)
      if (py < h - 1) pilha.push(i + w)
    }
    // Borda suave: pixels claros vizinhos do fundo ficam semitransparentes
    for (let i = 0; i < w * h; i++) {
      if (a[i * 4 + 3] === 0) continue
      const px = i % w
      const py = (i / w) | 0
      const vizinhoFundo =
        (px > 0 && a[(i - 1) * 4 + 3] === 0) ||
        (px < w - 1 && a[(i + 1) * 4 + 3] === 0) ||
        (py > 0 && a[(i - w) * 4 + 3] === 0) ||
        (py < h - 1 && a[(i + w) * 4 + 3] === 0)
      if (vizinhoFundo) {
        const menor = Math.min(a[i * 4], a[i * 4 + 1], a[i * 4 + 2])
        if (menor > 200) a[i * 4 + 3] = Math.round((a[i * 4 + 3] * (255 - menor)) / 55)
      }
    }
    ctx.putImageData(dados, 0, 0)
  }

  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (a[(y * w + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) {
    x0 = 0
    y0 = 0
    x1 = w - 1
    y1 = h - 1
  }
  const cortada = document.createElement('canvas')
  cortada.width = x1 - x0 + 1
  cortada.height = y1 - y0 + 1
  cortada.getContext('2d').drawImage(tela, x0, y0, cortada.width, cortada.height, 0, 0, cortada.width, cortada.height)
  return cortada
}

// ------------------------------------------------------------- desenho

let logo = null
const fotos = new Map()

async function fotoDoPost(p) {
  const src = p.fotoLocal || p.imagem
  if (!src) return null
  if (!fotos.has(src)) {
    // A foto do cadastro já vem sem fundo: só corta as sobras
    fotos.set(
      src,
      carregarImagem(src).then((img) => (p.fotoLocal ? img : prepararFoto(img, false)))
    )
  }
  return fotos.get(src).catch(() => null)
}

async function desenharPost(canvas, p, formato, loja) {
  const L = LAYOUT[formato]
  const W = 1080
  canvas.width = W
  canvas.height = L.H
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, L.H)

  // Mancha azul-clara no canto
  ctx.save()
  ctx.scale(1, L.blob)
  ctx.fillStyle = LIGHT
  ctx.beginPath()
  ctx.moveTo(600, 0)
  ctx.bezierCurveTo(570, 70, 552, 160, 562, 240)
  ctx.bezierCurveTo(578, 350, 690, 445, 830, 485)
  ctx.bezierCurveTo(920, 505, 1010, 500, 1080, 485)
  ctx.lineTo(1080, 0)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Logo
  logo ??= await carregarImagem('/images/logo.svg')
  const larguraLogo = 342
  ctx.drawImage(logo, 1000 - larguraLogo, L.logo, larguraLogo, (larguraLogo * logo.height) / logo.width)

  // Selo
  const selo = (p.selo || 'DESTAQUE DA LOJA').toUpperCase()
  ctx.font = '700 28px Poppins'
  const larguraSelo = Math.max(240, ctx.measureText(selo).width + 110)
  ctx.fillStyle = ORANGE
  ctx.beginPath()
  ctx.roundRect(80, L.tag, larguraSelo, 64, 32)
  ctx.fill()
  ctx.fillStyle = NAVY
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(selo, 80 + larguraSelo / 2, L.tag + 33)
  ctx.textBaseline = 'alphabetic'

  // Foto do produto
  const [iy0, iy1] = L.img
  const caixaW = 840
  const caixaH = iy1 - iy0
  const foto = await fotoDoPost(p)
  if (foto) {
    const zoom = Number(p.zoom) || 1
    const escala = Math.min(caixaW / foto.width, caixaH / foto.height) * zoom
    const w = foto.width * escala
    const h = foto.height * escala
    ctx.drawImage(foto, 540 - w / 2, iy0 + caixaH / 2 - h / 2 + (Number(p.offY) || 0), w, h)
  } else {
    ctx.save()
    ctx.setLineDash([16, 12])
    ctx.lineWidth = 4
    ctx.strokeStyle = '#C9D6F2'
    ctx.beginPath()
    ctx.roundRect(240, iy0 + 40, 600, caixaH - 80, 40)
    ctx.stroke()
    ctx.restore()
    ctx.fillStyle = '#8FA3D6'
    ctx.textAlign = 'center'
    ctx.font = '500 32px Poppins'
    ctx.fillText('Produto sem foto', 540, iy0 + caixaH / 2 - 6)
    ctx.font = '400 26px Poppins'
    ctx.fillText('Use "Outra foto só no post"', 540, iy0 + caixaH / 2 + 36)
  }

  // Nome
  ctx.textAlign = 'left'
  ctx.fillStyle = NAVY
  const nome = (p.nome || 'Nome do produto').trim()
  ajustarFonte(ctx, nome, 700, 56, 920, 34)
  ctx.fillText(nome, 80, L.title)

  // Etiquetas (uma por informação); as que não cabem na linha ficam de fora
  const ALTURA_ETIQUETA = 52
  const topoEtiquetas = L.sub - 32
  let x = 80
  ctx.textBaseline = 'middle'
  for (const etiqueta of etiquetas(p)) {
    ctx.font = '600 30px Poppins'
    const largura = ctx.measureText(etiqueta.texto).width + 48
    if (x + largura > 1000) break
    ctx.beginPath()
    ctx.roundRect(x, topoEtiquetas, largura, ALTURA_ETIQUETA, ALTURA_ETIQUETA / 2)
    if (etiqueta.cor === 'contorno') {
      ctx.lineWidth = 3
      ctx.strokeStyle = '#C9D6F2'
      ctx.stroke()
    } else {
      ctx.fillStyle = etiqueta.cor === 'laranja' ? '#FFE6D1' : LIGHT
      ctx.fill()
    }
    ctx.fillStyle = NAVY
    ctx.fillText(etiqueta.texto, x + 24, topoEtiquetas + ALTURA_ETIQUETA / 2 + 1)
    x += largura + 12
  }
  ctx.textBaseline = 'alphabetic'

  // Selo da medida (peso/tamanho) ao lado do preço: o que o cliente compara primeiro
  const medida = (p.medida || '').trim()
  let larguraMedida = 0
  if (medida) {
    ctx.font = '700 64px Poppins'
    larguraMedida = Math.min(360, Math.max(190, ctx.measureText(medida).width + 70))
  }
  const espacoPreco = medida ? 920 - larguraMedida - 24 : 920

  // Preço
  const preco = dinheiro(p.preco) || 'R$ 0,00'
  const antigo = dinheiro(p.antigo)
  const tamanhoPreco = antigo ? 88 : 104
  ctx.font = `700 ${tamanhoPreco}px Poppins`
  let caixaPreco = Math.max(medida ? 480 : 560, ctx.measureText(preco).width + 160)
  if (antigo) {
    ctx.font = '500 28px Poppins'
    caixaPreco = Math.max(caixaPreco, ctx.measureText('de ' + antigo + ' por').width + 160)
  }
  caixaPreco = Math.min(caixaPreco, espacoPreco)
  ctx.fillStyle = ORANGE
  ctx.beginPath()
  ctx.roundRect(80, L.price, caixaPreco, 150, 44)
  ctx.fill()
  ctx.fillStyle = NAVY
  ctx.textAlign = 'center'
  const centro = 80 + caixaPreco / 2
  if (antigo) {
    ctx.font = '500 28px Poppins'
    const linha = 'de ' + antigo + ' por'
    ctx.fillText(linha, centro, L.price + 42)
    // Risca o preço antigo
    const inicio = centro - ctx.measureText(linha).width / 2 + ctx.measureText('de ').width
    ctx.fillRect(inicio, L.price + 32, ctx.measureText(antigo).width, 3)
    ajustarFonte(ctx, preco, 700, tamanhoPreco, caixaPreco - 60, 50)
    ctx.fillText(preco, centro, L.price + 126)
  } else {
    ajustarFonte(ctx, preco, 700, tamanhoPreco, caixaPreco - 60, 50)
    ctx.fillText(preco, centro, L.price + 112)
  }
  if (medida) {
    const xMedida = 80 + caixaPreco + 24
    ctx.fillStyle = NAVY
    ctx.beginPath()
    ctx.roundRect(xMedida, L.price, larguraMedida, 150, 44)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.textBaseline = 'middle'
    ajustarFonte(ctx, medida, 700, 64, larguraMedida - 40, 26)
    ctx.fillText(medida, xMedida + larguraMedida / 2, L.price + 78)
    ctx.textBaseline = 'alphabetic'
  }

  // Botão
  ctx.fillStyle = BLUE
  ctx.beginPath()
  ctx.roundRect(80, L.btn, 920, 110, 55)
  ctx.fill()
  ctx.fillStyle = '#fff'
  const textoBotao = p.botao === 'site' ? 'Peça pelo site: ' + (loja.site || '') : 'Peça pelo WhatsApp: ' + (loja.wpp || '')
  ajustarFonte(ctx, textoBotao, 700, 36, 840, 24)
  ctx.fillText(textoBotao, 540, L.btn + 68)

  // Endereço
  ctx.fillStyle = NAVY
  ajustarFonte(ctx, loja.end || '', 400, 26, 920, 18)
  ctx.fillText(loja.end || '', 540, L.addr)
  ctx.textAlign = 'left'
}

// ---------------------------------------------------------------- página

function iniciar(raiz) {
  const { itens, loja: lojaPadrao } = JSON.parse(raiz.querySelector('[data-posts-json]').textContent)
  const $ = (seletor) => raiz.querySelector(seletor)
  const canvas = $('[data-canvas-post]')
  const corpo = $('[data-linhas-posts]')

  let salvo = {}
  try {
    salvo = JSON.parse(localStorage.getItem(CHAVE) || '{}')
  } catch {}
  const ajustes = salvo.ajustes ?? {}
  const loja = { ...lojaPadrao, ...(salvo.loja ?? {}) }
  const fotosLocais = new Map()
  const marcados = new Set()
  let formato = 'feed'
  let selecionado = null

  const guardar = () => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify({ ajustes, loja }))
    } catch {}
  }

  /** Post = dados do banco + ajustes deste navegador */
  const post = (item) => {
    const ajuste = ajustes[item.id] ?? {}
    return {
      botao: 'whatsapp',
      zoom: 1,
      offY: 0,
      ...item,
      ...ajuste,
      // "Comum"/"Padrão" não ajudam a vender: começam escondidas (dá para marcar de volta)
      infos: ajuste.infos ?? item.infos.map((i) => ({ ...i, mostrar: !SEM_DESTAQUE.test(i.valor.trim()) })),
      fotoLocal: fotosLocais.get(item.id) ?? null,
    }
  }

  const filtrados = () => {
    const busca = slug($('[data-filtro-busca]').value).replace(/-/g, ' ')
    const categoria = $('[data-filtro-categoria]').value
    const soEstoque = $('[data-filtro-estoque]').checked
    const soOferta = $('[data-filtro-oferta]').checked
    const soVisiveis = $('[data-filtro-visivel]').checked
    return itens.filter((i) => {
      if (categoria && i.categoria !== categoria) return false
      if (soEstoque && i.estoque <= 0) return false
      if (soOferta && !i.oferta) return false
      if (soVisiveis && !i.visivel) return false
      if (busca) {
        const texto = slug([i.nome, i.marca, i.medida, i.para, ...i.infos.map((x) => x.valor)].join(' ')).replace(/-/g, ' ')
        if (!busca.split(' ').every((termo) => texto.includes(termo))) return false
      }
      return true
    })
  }

  function atualizarBotaoMarcados() {
    const botao = $('[data-baixar-marcados]')
    botao.textContent = `Baixar marcados (${marcados.size})`
    botao.disabled = marcados.size === 0
  }

  function desenharLista() {
    const lista = filtrados()
    $('[data-contagem-posts]').textContent = `${lista.length} de ${itens.length} itens`
    $('[data-vazio-posts]').classList.toggle('hidden', lista.length > 0)
    corpo.replaceChildren(
      ...lista.map((item) => {
        const p = post(item)
        const tr = document.createElement('tr')
        tr.dataset.id = item.id
        tr.className = 'cursor-pointer' + (item.id === selecionado ? ' bg-laranja-100' : '')

        const tdMarca = document.createElement('td')
        const marca = document.createElement('input')
        marca.type = 'checkbox'
        marca.className = 'check'
        marca.checked = marcados.has(item.id)
        marca.dataset.marcar = item.id
        marca.setAttribute('aria-label', `Marcar ${p.nome} ${resumo(p)} ${p.medida}`)
        tdMarca.append(marca)

        const tdFoto = document.createElement('td')
        const caixa = document.createElement('span')
        caixa.className = 'grid h-12 w-12 place-items-center overflow-hidden rounded-[10px] border-2 border-marinho-100 bg-white'
        if (p.fotoLocal || p.imagem) {
          const img = document.createElement('img')
          img.src = p.fotoLocal || p.imagem
          img.alt = ''
          img.loading = 'lazy'
          img.className = 'h-full w-full object-contain'
          caixa.append(img)
        } else {
          caixa.textContent = 'sem foto'
          caixa.classList.add('text-[10px]', 'text-marinho-400')
        }
        tdFoto.append(caixa)

        const tdNome = document.createElement('td')
        const nome = document.createElement('span')
        nome.className = 'block font-semibold'
        nome.textContent = p.nome
        const sub = document.createElement('span')
        sub.className = 'block text-sm text-marinho-500'
        sub.textContent = [resumo(p), p.para && `para ${p.para}`].filter(Boolean).join(' · ') + (ajustes[item.id] ? ' · ajustado' : '')
        tdNome.append(nome, sub)

        const tdMedida = document.createElement('td')
        tdMedida.className = 'whitespace-nowrap font-semibold'
        tdMedida.textContent = p.medida || '—'

        const tdPreco = document.createElement('td')
        tdPreco.className = 'whitespace-nowrap text-right'
        tdPreco.textContent = dinheiro(p.preco)
        const tdEstoque = document.createElement('td')
        tdEstoque.className = 'text-right'
        tdEstoque.textContent = String(item.estoque)

        tr.append(tdMarca, tdFoto, tdNome, tdMedida, tdPreco, tdEstoque)
        return tr
      })
    )
  }

  let temporizador
  function redesenhar() {
    clearTimeout(temporizador)
    temporizador = setTimeout(() => {
      const item = itens.find((i) => i.id === selecionado)
      desenharPost(canvas, item ? post(item) : { nome: 'Escolha um produto na lista', preco: '' }, formato, loja)
    }, 40)
  }

  /** Uma linha por informação: [x] mostrar, rótulo e o valor editável */
  function desenharInfos(p) {
    const caixa = $('[data-infos-post]')
    if (!p || !p.infos.length) {
      const vazio = document.createElement('p')
      vazio.className = 'text-sm text-marinho-500'
      vazio.textContent = p ? 'Este produto não tem fase, sabor nem outras informações.' : ''
      caixa.replaceChildren(vazio)
      return
    }
    caixa.replaceChildren(
      ...p.infos.map((info, indice) => {
        const linha = document.createElement('div')
        linha.className = 'flex items-center gap-2'
        const mostrar = document.createElement('input')
        mostrar.type = 'checkbox'
        mostrar.className = 'check'
        mostrar.checked = info.mostrar !== false
        mostrar.dataset.infoMostrar = indice
        mostrar.setAttribute('aria-label', `Mostrar ${info.nome} no post`)
        const rotulo = document.createElement('span')
        rotulo.className = 'w-20 shrink-0 text-sm font-semibold'
        rotulo.textContent = info.nome
        const valor = document.createElement('input')
        valor.className = 'input min-w-0 flex-1 !py-1.5'
        valor.value = info.valor
        valor.dataset.infoValor = indice
        valor.setAttribute('aria-label', info.nome)
        linha.append(mostrar, rotulo, valor)
        return linha
      })
    )
  }

  function preencherFormulario() {
    const item = itens.find((i) => i.id === selecionado)
    const p = item ? post(item) : null
    raiz.querySelectorAll('[data-campo-post]').forEach((campo) => {
      campo.disabled = !p
      campo.value = p ? (p[campo.dataset.campoPost] ?? '') : ''
    })
    desenharInfos(p)
    $('[data-baixar-post]').disabled = !p
    $('[data-restaurar-post]').disabled = !p || (!ajustes[p.id] && !fotosLocais.has(p.id))
  }

  function selecionar(id) {
    selecionado = id
    corpo.querySelectorAll('tr').forEach((tr) => tr.classList.toggle('bg-laranja-100', tr.dataset.id === id))
    preencherFormulario()
    redesenhar()
  }

  async function gerarPng(item) {
    const p = post(item)
    const tela = document.createElement('canvas')
    await desenharPost(tela, p, formato, loja)
    const nome = [slug(p.nome) || 'produto', slug(resumo(p)), slug(p.medida), formato].filter(Boolean).join('-') + '.png'
    const blob = await new Promise((resolver) => tela.toBlob(resolver, 'image/png'))
    return { nome, blob }
  }

  async function baixar(item) {
    const { nome, blob } = await gerarPng(item)
    salvarArquivo(blob, nome)
  }

  // --- eventos
  corpo.addEventListener('click', (evento) => {
    const marca = evento.target.closest('[data-marcar]')
    if (marca) {
      if (marca.checked) marcados.add(marca.dataset.marcar)
      else marcados.delete(marca.dataset.marcar)
      atualizarBotaoMarcados()
      return
    }
    const tr = evento.target.closest('tr[data-id]')
    if (tr && tr.dataset.id !== selecionado) selecionar(tr.dataset.id)
  })

  $('[data-marcar-todos]').addEventListener('change', (evento) => {
    for (const item of filtrados()) {
      if (evento.target.checked) marcados.add(item.id)
      else marcados.delete(item.id)
    }
    desenharLista()
    atualizarBotaoMarcados()
  })

  raiz.querySelectorAll('[data-filtro-busca], [data-filtro-categoria], [data-filtro-estoque], [data-filtro-oferta], [data-filtro-visivel]').forEach((filtro) =>
    filtro.addEventListener('input', desenharLista)
  )

  // Etiquetas: mostrar/esconder e editar o texto de cada uma
  $('[data-infos-post]').addEventListener('input', (evento) => {
    if (!selecionado) return
    const { infoMostrar, infoValor } = evento.target.dataset
    if (infoMostrar === undefined && infoValor === undefined) return
    const item = itens.find((i) => i.id === selecionado)
    const infos = post(item).infos.map((i) => ({ ...i }))
    if (infoMostrar !== undefined) infos[Number(infoMostrar)].mostrar = evento.target.checked
    if (infoValor !== undefined) infos[Number(infoValor)].valor = evento.target.value
    ajustes[selecionado] = { ...(ajustes[selecionado] ?? {}), infos }
    guardar()
    redesenhar()
    $('[data-restaurar-post]').disabled = false
    desenharLista()
  })

  $('[data-form-post]').addEventListener('input', (evento) => {
    if (evento.target.closest('[data-infos-post]')) return
    const campo = evento.target.dataset.campoPost
    if (!campo || !selecionado) return
    const valor = campo === 'zoom' || campo === 'offY' ? Number(evento.target.value) : evento.target.value
    ajustes[selecionado] = { ...(ajustes[selecionado] ?? {}), [campo]: valor }
    guardar()
    redesenhar()
    $('[data-restaurar-post]').disabled = false
    if (CAMPOS_TEXTO.includes(campo)) desenharLista()
  })

  $('[data-restaurar-post]').addEventListener('click', () => {
    if (!selecionado) return
    delete ajustes[selecionado]
    fotosLocais.delete(selecionado)
    guardar()
    desenharLista()
    selecionar(selecionado)
    window.Toast?.info('Post voltou aos dados do cadastro.')
  })

  $('[data-foto-post]').addEventListener('change', async (evento) => {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo || !selecionado) return
    if (!arquivo.type.startsWith('image/')) return window.Toast?.erro('Escolha um arquivo de imagem.')
    const url = URL.createObjectURL(arquivo)
    try {
      const img = await carregarImagem(url)
      const pronta = prepararFoto(img, $('[data-tirar-fundo-post]').checked)
      fotosLocais.set(selecionado, pronta.toDataURL('image/png'))
      ajustes[selecionado] = { ...(ajustes[selecionado] ?? {}), zoom: 1, offY: 0 }
      guardar()
      desenharLista()
      selecionar(selecionado)
    } catch {
      window.Toast?.erro('Não deu para abrir essa imagem.')
    } finally {
      URL.revokeObjectURL(url)
    }
  })

  $('[data-baixar-post]').addEventListener('click', async () => {
    const item = itens.find((i) => i.id === selecionado)
    if (item) await baixar(item)
  })

  $('[data-baixar-marcados]').addEventListener('click', async (evento) => {
    const lista = itens.filter((i) => marcados.has(i.id))
    if (!lista.length) return
    const botao = evento.currentTarget
    botao.disabled = true
    try {
      // Um só: baixa o PNG direto. Vários: tudo num .zip (um download só)
      if (lista.length === 1) {
        await baixar(lista[0])
      } else {
        const arquivos = []
        for (const [n, item] of lista.entries()) {
          botao.textContent = `Gerando ${n + 1} de ${lista.length}...`
          arquivos.push(await gerarPng(item))
        }
        botao.textContent = 'Compactando...'
        const data = new Date().toISOString().slice(0, 10)
        salvarArquivo(await criarZip(arquivos), `posts-${formato}-${data}.zip`)
      }
      window.Toast?.sucesso(lista.length === 1 ? 'Post baixado.' : `${lista.length} posts baixados num arquivo .zip.`)
    } catch {
      window.Toast?.erro('Não deu para gerar os posts. Tente de novo.')
    } finally {
      atualizarBotaoMarcados()
    }
  })

  raiz.querySelectorAll('[data-formato]').forEach((botao) =>
    botao.addEventListener('click', () => {
      formato = botao.dataset.formato
      raiz.querySelectorAll('[data-formato]').forEach((b) => b.setAttribute('aria-pressed', String(b === botao)))
      redesenhar()
    })
  )

  $('[data-botao-todos]').addEventListener('change', (evento) => {
    const valor = evento.target.value
    evento.target.value = ''
    if (!valor) return
    for (const item of itens) ajustes[item.id] = { ...(ajustes[item.id] ?? {}), botao: valor }
    guardar()
    preencherFormulario()
    redesenhar()
    window.Toast?.sucesso(valor === 'site' ? 'Todos os posts com "Peça pelo site".' : 'Todos os posts com "Peça pelo WhatsApp".')
  })

  raiz.querySelectorAll('[data-loja-post]').forEach((campo) => {
    campo.value = loja[campo.dataset.lojaPost] ?? ''
    campo.addEventListener('input', () => {
      loja[campo.dataset.lojaPost] = campo.value
      guardar()
      redesenhar()
    })
  })

  // --- início
  desenharLista()
  selecionar(filtrados()[0]?.id ?? null)
  atualizarBotaoMarcados()
  // Redesenha quando a Poppins terminar de carregar (o canvas não espera a fonte)
  Promise.all(['400', '500', '700'].map((peso) => document.fonts.load(`${peso} 40px Poppins`))).then(redesenhar, () => {})
}

document.addEventListener('DOMContentLoaded', () => {
  const raiz = document.querySelector('[data-gerador-posts]')
  if (raiz) iniciar(raiz)
})
