/*
|--------------------------------------------------------------------------
| Lipe Show — comportamento das páginas
|--------------------------------------------------------------------------
| Tudo funciona por atributos data-*: as páginas continuam usáveis sem JS
| (formulários comuns), e o JS só melhora a experiência.
*/
import './toast.js'
import './variacoes.js'
import './carrossel.js'
import './editor_variacoes.js'
import './sugestao_fotos.js'
import './gerador_posts.js'
import './cep.js'
import './checkout.js'
// Nome neutro de propósito: bloqueadores de "aviso de cookies" barram arquivos com
// "cookies" no nome, e um import barrado derruba todo o JS da página
import './lgpd.js'
import './analytics.js'
import './favoritos.js'
import './busca.js'

// Seletor de quantidade: botões [data-step] dentro de [data-stepper]
document.addEventListener('click', (evento) => {
  const botao = evento.target.closest('[data-step]')
  if (!botao) return
  const input = botao.closest('[data-stepper]')?.querySelector('input')
  if (!input) return
  const min = Number(input.min) || 1
  const max = Number(input.max) || 99
  const atual = Number(input.value) || min
  const novo = Math.min(max, Math.max(min, atual + Number(botao.dataset.step)))
  if (novo === atual) return
  input.value = novo
  input.dispatchEvent(new Event('change', { bubbles: true }))
})

// Formulários que enviam sozinhos quando um campo muda (ex.: quantidade no carrinho)
let temporizadorEnvio
document.addEventListener('change', (evento) => {
  const form = evento.target.closest('form[data-auto-enviar]')
  if (!form) return
  clearTimeout(temporizadorEnvio)
  temporizadorEnvio = setTimeout(() => form.requestSubmit(), 400)
})

// Diálogos nativos: [data-abrir="id"] abre, [data-fechar] fecha
document.addEventListener('click', (evento) => {
  const abrir = evento.target.closest('[data-abrir]')
  if (abrir) document.getElementById(abrir.dataset.abrir)?.showModal()
  const fechar = evento.target.closest('[data-fechar]')
  if (fechar) fechar.closest('dialog')?.close()
})

// Confirmação simples antes de enviar: <form data-confirmar="Tem certeza?">
document.addEventListener('submit', (evento) => {
  const mensagem = evento.target.dataset?.confirmar
  if (mensagem && !window.confirm(mensagem)) evento.preventDefault()
})

// Copiar texto: <button data-copiar="#id-do-input">
document.addEventListener('click', async (evento) => {
  const botao = evento.target.closest('[data-copiar]')
  if (!botao) return
  const alvo = document.querySelector(botao.dataset.copiar)
  if (!alvo) return
  try {
    await navigator.clipboard.writeText(alvo.value ?? alvo.textContent)
    window.Toast?.sucesso('Copiado!')
  } catch {
    alvo.select?.()
  }
})

// Prévia de imagem: <input type="file" data-previa="#img">
document.addEventListener('change', (evento) => {
  const input = evento.target
  if (!(input instanceof HTMLInputElement) || !input.dataset.previa) return
  const imagem = document.querySelector(input.dataset.previa)
  const arquivo = input.files?.[0]
  if (!imagem || !arquivo) return
  imagem.src = URL.createObjectURL(arquivo)
  imagem.hidden = false
})

// Galeria do produto: botões [data-foto] trocam a imagem principal
document.addEventListener('click', (evento) => {
  const botao = evento.target.closest('[data-foto]')
  if (!botao) return
  const principal = document.querySelector('[data-foto-principal]')
  if (principal) principal.src = botao.dataset.foto
  botao
    .closest('ul')
    ?.querySelectorAll('[data-foto]')
    .forEach((b) => b.setAttribute('aria-current', String(b === botao)))
})
