async function limparFormulario() {
  document.getElementById("logradouro").value = "";
  document.getElementById("bairro").value = "";
  document.getElementById("cidade").value = "";
  document.getElementById("estado").value = "";
  document.getElementById("numero").value = "";
}

export async function pesquisarCEP(cep) {

  cep = cep.replace(/\D/g, "");

  limparFormulario();
  const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
  const data = await response.json();

  if (data.erro) {
    //Toast.error("Formato de CEP inválido.");
    alert("CEP não encontrado.");
    return;
  }

  document.getElementById("logradouro").value = data.logradouro;
  document.getElementById("bairro").value = data.bairro;
  document.getElementById("cidade").value = data.localidade;
  document.getElementById("estado").value = data.uf;

}

export async function verificarRegiãoEntrega(cep) {
  cep = cep.replace(/\D/g, "");

  const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
  const data = await response.json();


  if (data.bairro != "Cacuia" || data.localidade != "Nova Iguaçu") {

    //Toast.error("CEP não atende a região de entrega.");
    alert("Não atendemos nesta região.");
    limparFormulario();
    return;
  }

}




