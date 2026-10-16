import { adicionarAoCarrinho } from "./carrinho.js";

document.querySelectorAll(".add-cart").forEach(botao => {

  botao.addEventListener("click", () => {

    const produto = {
      id: botao.dataset.id,
      marca: botao.dataset.marca,
      tipo: botao.dataset.tipo,
      preco: Number(botao.dataset.preco),
      imagem: botao.dataset.imagem
    };
    adicionarAoCarrinho(produto);
  });

});