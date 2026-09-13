import { pesquisarCEP } from "../services/cepService.js";

document.addEventListener("DOMContentLoaded", () => {

  ///////// Máscara de CEP ///////////
  const cepInput = document.getElementById("cep");
  if (cepInput) {
    cepInput.addEventListener("input", e => {
      let v = e.target.value.replace(/\D/g, "").slice(0, 8);
      if (v.length > 5) {
        v = v.slice(0, 5) + "-" + v.slice(5);
      }
      e.target.value = v;
    });
    cepInput.addEventListener("blur", () => {
      const cep = cepInput.value;
      pesquisarCEP(cep);
    });
  }
  ///////// Máscara de Telefone ///////////
  const telefoneInput = document.getElementById("telefone");
  if (telefoneInput) {
    telefoneInput.addEventListener("input", e => {
      let v = e.target.value.replace(/\D/g, "").slice(0, 11);
      if (v.length > 0) {
        v = "(" + v;
      }
      if (v.length > 3) {
        v = v.slice(0, 3) + ") " + v.slice(3);
      }
      if (v.length > 10) {
        v = v.slice(0, 10) + "-" + v.slice(10);
      }
      e.target.value = v;
    });
  }

  ///////// Validação de Senha ///////////
  const senhaInput = document.getElementById("senha");
  const senhaConfirmacaoInput = document.getElementById("senhaConfirmacao");

  if (senhaInput && senhaConfirmacaoInput) {
    senhaConfirmacaoInput.addEventListener("input", e => {
      if (e.target.value !== senhaInput.value) {
        senhaConfirmacaoInput.setCustomValidity("As senhas não coincidem.");
      } else {
        senhaConfirmacaoInput.setCustomValidity("");
      }
    });

    senhaInput.addEventListener("input", () => {
      if (senhaConfirmacaoInput.value !== senhaInput.value) {
        senhaConfirmacaoInput.setCustomValidity("As senhas não coincidem.");
      } else {
        senhaConfirmacaoInput.setCustomValidity("");
      }
    });
  }

  ///////// Visualização de Senha ///////////
  const verSenhaButton = document.getElementById("ver-senha");
  const verSenhaConfirmacaoButton = document.getElementById("ver-senhaConfirmacao");

  if (verSenhaButton || verSenhaConfirmacaoButton) {
    verSenhaButton.addEventListener("click", () => {
      const senhaInput = document.getElementById("senha");
      if (senhaInput) {
        if (senhaInput.type === "password") {
          senhaInput.type = "text";
          verSenhaButton.innerHTML = `<span data-icon="visibility" id ="ver-senha" >visibility</span >`
        } else {
          senhaInput.type = "password";
          verSenhaButton.innerHTML = `<span data-icon="visibility_off" id ="ver-senha" >visibility_off</span >`
        }
      }
    });

    verSenhaConfirmacaoButton.addEventListener("click", () => {
      const senhaConfirmacaoInput = document.getElementById("senhaConfirmacao");

      if (senhaConfirmacaoInput) {
        if (senhaConfirmacaoInput.type === "password") {
          verSenhaConfirmacaoButton.innerHTML = `<span data-icon="visibility" id ="ver-senhaConfirmacao"> visibility</span >`
          senhaConfirmacaoInput.type = "text";
        } else {
          senhaConfirmacaoInput.type = "password";
          verSenhaConfirmacaoButton.innerHTML = `<span data-icon="visibility_off" id ="ver-senhaConfirmacao">
        visibility_off</span>`
        }
      }
    });
  }

})

