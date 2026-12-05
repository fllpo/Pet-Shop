# Lipe Show · loja virtual de pet shop

Loja online completa para um pet shop de bairro em Nova Iguaçu (RJ). O cliente navega pelo catálogo, escolhe a variação do produto (peso, fase, tamanho, cor), monta o carrinho e fecha o pedido com retirada na loja ou entrega em casa. O lojista acompanha e atualiza os pedidos, cadastra produtos e decide o que aparece na vitrine, tudo por um painel próprio.

Feito com **AdonisJS 6 + TypeScript**, renderizado no servidor, com **PostgreSQL**, **Tailwind CSS 4** e testes automatizados.

---

## O que o sistema faz

### Para o cliente
- **Catálogo com busca e filtros** por categoria, tipo de pet e ofertas, ordenação por preço e paginação.
- **Produtos com variações.** Um mesmo produto pode ter várias opções, cada uma com preço, estoque, código e foto próprios. Exemplos: "Finotrato Gold" em Filhote ou Adulto; uma coleira em P/M/G × Azul/Laranja. Combinações esgotadas aparecem como indisponíveis.
- **Carrinho** que sempre usa o preço e o estoque atuais do banco e se ajusta sozinho quando um item esgota.
- **Checkout** com retirada na loja ou entrega (frete grátis a partir de um valor mínimo). O cliente paga com Pix ou na retirada (o cartão pode ser ligado pelo painel), e o endereço é **preenchido automaticamente pelo CEP** (ViaCEP).
- **Conta do cliente** com histórico de pedidos, acompanhamento por etapas (confirmado → separação → pronto → concluído), cancelamento enquanto o pedido não entrou em separação e endereço salvo.
- **Esqueci minha senha:** link de uso único enviado por e-mail, válido por 1 hora.
- **E-mails automáticos** de boas-vindas, pedido recebido, mudança de status e redefinição de senha.
- **Atalho para o WhatsApp** da loja em todas as páginas.

### Para o lojista (painel `/admin`)
- **Pedidos:** lista com filtros e contagem por status; o lojista muda a etapa, deixa observações internas e escolhe se o cliente é avisado por e-mail.
- **Produtos:** cadastro de qualquer tipo de produto (ração, petiscos, acessórios, higiene...), com editor de variações, fotos, preço "de/por" e destaque na home. Produtos que já foram vendidos são escondidos em vez de apagados, para preservar o histórico.
- **Fotos tratadas automaticamente:** toda imagem enviada vira WebP 800×800 e o fundo branco fica transparente.
- **Configurações da loja:** liga e desliga categorias, tipos de pet e formas de pagamento. O que fica desligado some do menu, da home, dos filtros, das listagens e do checkout.
- **Indicadores** de produtos escondidos, estoque baixo e sem estoque.

---

## Decisões técnicas que valem destacar

| Tema | Como foi resolvido |
| --- | --- |
| **Integridade do pedido** | O pedido é criado numa transação que trava as variações (`SELECT ... FOR UPDATE`), confere o estoque e o baixa. O preço vem sempre do banco, nunca do navegador. Cancelar devolve o estoque, uma única vez. |
| **Modelo de catálogo** | `produtos` guarda o produto "pai"; `produto_variacoes` guarda cada combinação vendável, com atributos em `jsonb`. Assim a loja aceita qualquer tipo de produto sem mudar o banco. |
| **Segurança** | Proteção CSRF, senhas com hash, redefinição de senha com token aleatório guardado só como hash (uso único, expira em 1 hora, mesma resposta para e-mail cadastrado ou não), painel que responde 404 para quem não é admin, validação de toda entrada com VineJS, uploads reprocessados com `sharp` (descarta arquivos que não são imagem) e escape de HTML nas views. |
| **Organização** | Controllers finos separados por área (`loja/`, `conta/`, `auth/`, `admin/`); regras de negócio em services; validações em validators; textos e valores da loja centralizados em `config/loja.ts`. |
| **Front-end leve** | HTML renderizado no servidor (Edge) e funcional mesmo sem JavaScript. O JS só melhora a experiência (troca de variação, CEP, avisos) e é carregado pelo Vite. |
| **Migrações de dados** | A reestruturação do catálogo foi feita por migration, agrupando 26 rações antigas em 21 produtos com variações sem perder dados. |
| **Qualidade** | 91 testes automatizados cobrindo loja, carrinho, checkout, login e cadastro, redefinição de senha, conta do cliente, painel (produtos, pedidos, configurações), e-mails e utilitários; TypeScript estrito, ESLint e Prettier. |

---

## Tecnologias

- **Back-end:** [AdonisJS 6](https://adonisjs.com/) (Node.js 22, TypeScript), Lucid ORM, VineJS, Auth por sessão, Shield, Mail
- **Banco de dados:** PostgreSQL
- **Front-end:** Edge (templates), Tailwind CSS 4, Vite, JavaScript puro
- **Imagens:** sharp
- **Testes:** Japa (testes de API e de serviços)

---

## Estrutura do projeto

```
e-commerce/
├── app/
│   ├── controllers/     loja/, conta/, auth/, admin/
│   ├── services/        regras de negócio (pedidos, carrinho, produtos, e-mails, seções)
│   ├── models/          Produto, ProdutoVariacao, Categoria, Pedido, Usuario...
│   ├── validators/      validação de formulários e filtros
│   ├── middleware/      autenticação, admin, dados compartilhados com as views
│   └── utils/           formatação e tratamento de imagens
├── commands/            comandos de manutenção (ex.: tratar fotos já enviadas)
├── config/loja.ts       nome, WhatsApp, endereço, frete e parcelas da loja
├── database/            migrations e seeders
├── resources/
│   ├── views/           páginas, layouts, componentes e e-mails (Edge)
│   ├── css/ e js/       Tailwind e scripts das páginas
├── start/routes.ts      todas as rotas, nomeadas e agrupadas por área
└── tests/               testes funcionais
```

---

## Como rodar localmente

### Requisitos
- [Node.js](https://nodejs.org/) 22 ou superior
- [PostgreSQL](https://www.postgresql.org/) 14 ou superior

### 1. Clonar e instalar

```bash
git clone https://github.com/fllpo/racao-app.git
cd racao-app/e-commerce
npm install
```

### 2. Configurar o ambiente

```bash
cp .env.example .env
node ace generate:key
```

Abra o `.env` e preencha os dados do PostgreSQL (`DB_USER`, `DB_PASSWORD`, `DB_DATABASE`). Para testar os e-mails em desenvolvimento, use um servidor SMTP local como o [Mailpit](https://mailpit.axllent.org/) na porta 1025.

### 3. Criar o banco e popular

```sql
CREATE DATABASE ecommerce;
```

```bash
node ace migration:run
node ace db:seed
```

As migrations já criam as categorias; o seeder adiciona produtos de exemplo: rações com variações de fase e peso, uma coleira com tamanhos e cores e um petisco.

### 4. Iniciar

```bash
node ace serve --hmr
```

A loja fica em **http://localhost:3333**.

### 5. Acessar o painel

Crie uma conta pelo site (`/cadastro`) e transforme-a em administradora no banco:

```sql
UPDATE usuarios SET is_admin = true WHERE email = 'seu@email.com';
```

Depois entre normalmente: o painel fica em **http://localhost:3333/admin**.

---

## Comandos úteis

| Comando | O que faz |
| --- | --- |
| `node ace serve --hmr` | Servidor de desenvolvimento com recarga automática |
| `npm test` | Roda os testes automatizados |
| `npm run lint` | Verifica o código com ESLint |
| `npm run typecheck` | Verifica os tipos do TypeScript |
| `npm run build` | Gera a versão de produção em `build/` |
| `node ace imagens:fundo-transparente` | Deixa transparente o fundo branco das fotos de produto já enviadas |

---

## Próximos passos

- QR code do Pix gerado no fechamento do pedido
- Cálculo de frete por bairro/CEP
- Pagamento online com cartão (a opção de cartão na entrega já existe e pode ser ligada no painel)

---

Projeto iniciado na disciplina de Programação Web (2025.2) e evoluído para atender uma loja real.
