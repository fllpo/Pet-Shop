/*
| Preenchimento automático de endereço pelo CEP (ViaCEP).
| Vale para qualquer campo com autocomplete="postal-code": os demais campos do
| mesmo formulário são achados pelo nome (logradouro, bairro, cidade, estado),
| tanto "cidade" quanto "endereco[cidade]".
*/
const CAMPOS = { logradouro: 'logradouro', bairro: 'bairro', cidade: 'localidade', estado: 'uf' }

let controle

function campo(form, nome) {
  return form.querySelector(`[name="${nome}"], [name$="[${nome}]"]`)
}

function mascarar(input) {
  const digitos = input.value.replace(/\D/g, '').slice(0, 8)
  input.value = digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos
  return digitos
}

async function buscar(input, cep) {
  const form = input.form
  if (!form) return

  controle?.abort()
  controle = new AbortController()
  input.setAttribute('aria-busy', 'true')

  try {
    const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
      signal: controle.signal,
    })
    const dados = await resposta.json()
    if (!resposta.ok || dados.erro) {
      window.Toast?.aviso('CEP não encontrado. Confira ou preencha o endereço à mão.')
      return
    }

    for (const [nome, chave] of Object.entries(CAMPOS)) {
      const alvo = campo(form, nome)
      if (alvo && dados[chave]) {
        alvo.value = dados[chave]
        alvo.dispatchEvent(new Event('change', { bubbles: true }))
      }
    }

    // Leva o cursor para o primeiro campo que a pessoa ainda precisa digitar
    const proximo = [campo(form, 'logradouro'), campo(form, 'numero')].find((el) => el && !el.value)
    proximo?.focus()
  } catch (erro) {
    if (erro.name !== 'AbortError') {
      window.Toast?.aviso('Não foi possível buscar o CEP agora. Preencha o endereço à mão.')
    }
  } finally {
    input.removeAttribute('aria-busy')
  }
}

document.addEventListener('input', (evento) => {
  const input = evento.target
  if (!(input instanceof HTMLInputElement) || input.autocomplete !== 'postal-code') return
  const cep = mascarar(input)
  if (cep.length === 8 && input.dataset.ultimoCep !== cep) {
    input.dataset.ultimoCep = cep
    buscar(input, cep)
  }
})
