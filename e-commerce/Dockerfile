FROM node:26-alpine AS base

# All deps stage
FROM base AS deps
WORKDIR /app
ADD package.json package-lock.json ./
RUN npm ci

# Production only deps stage
FROM base AS production-deps
WORKDIR /app
ADD package.json package-lock.json ./
RUN npm ci --omit=dev

# Build stage
FROM base AS build
WORKDIR /app
COPY --from=deps /app/node_modules /app/node_modules
ADD . .
# O codegen gera os tipos de rota (.adonisjs/) que o build precisa para compilar.
# Ele liga a aplicação para ler as rotas, por isso recebe variáveis falsas, só
# neste comando: não conecta em nada e nada disso vai para a imagem final.
RUN NODE_ENV=development PORT=3333 HOST=localhost APP_URL=http://localhost     APP_KEY=somente-para-gerar-tipos-0000 LOG_LEVEL=warn SESSION_DRIVER=memory     DB_HOST=localhost DB_PORT=5432 DB_USER=codegen DB_DATABASE=codegen     SMTP_HOST=localhost SMTP_PORT=25     node ace codegen   && node ace build

# Production stage
FROM base
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-deps /app/node_modules /app/node_modules
COPY --from=build /app/build /app

#COPY --from=build /app/public /app/public
EXPOSE 8080
CMD ["node", "./bin/server.js"]
