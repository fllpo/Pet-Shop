export async function adicionarAoCarrinho(produto) {

  try {
    const csrfToken = document
      .querySelector('meta[name="csrf-token"]')
      .content;

    const response = await fetch("/carrinho/adicionar", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-TOKEN": csrfToken
      },
      body: JSON.stringify({
        produtoId: produto.id,
        quantidade: 1
      })
    });

    const data = await response.json();

    if (response.ok) {
      //Toast.addedToCart(nomeProduto, tipoProduto, precoProduto, imagemProduto, 1);
      atualizarCarrinho();
    } else {
      console.error('Erro ao adicionar ao carrinho:', error);
      Toast.error(data.message || "Erro ao adicionar ao carrinho");
    }
  } catch (error) {
    console.error('Erro na requisição:', error);
    //Toast.error("Erro ao adicionar ao carrinho");
  }
}

async function atualizarCarrinho() {
  try {
    const response = await fetch("/carrinho/total");
    const data = await response.json();
    const carrinhoElement = document.querySelector("[data-carrinho-total]");
    if (carrinhoElement) {
      let badgeElement = carrinhoElement.querySelector("span");
      if (data.total > 0) {
        if (!badgeElement) {
          badgeElement = document.createElement("span");
          badgeElement.className = "absolute top-0 right-0 bg-secondary-container text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold";
          carrinhoElement.appendChild(badgeElement);
        }
        badgeElement.textContent = data.total;
      } else {
        if (badgeElement) {
          badgeElement.remove();
        }
      }
    }
  } catch (error) {
    console.error('Erro ao atualizar carrinho:', error);
  }
}


document.querySelectorAll(".add-cart").forEach(botao => {
  botao.addEventListener("click", () => {
    const produto = {
      id: botao.dataset.id,
      nome: botao.dataset.nome,
      tipo: botao.dataset.tipo,
      preco: Number(botao.dataset.preco),
      imagem: botao.dataset.imagem
    };

    adicionarAoCarrinho(produto);
  });
});