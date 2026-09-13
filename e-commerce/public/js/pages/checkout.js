import { pesquisarCEP, verificarRegiãoEntrega } from "../services/cepService.js";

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
      verificarRegiãoEntrega(cep);
    });
  }







})