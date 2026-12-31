#!/usr/bin/env bash
# Publica a versão atual no Lightsail. Rode no Git Bash, dentro de e-commerce/:
#   ./deploy.sh
# O GitHub Actions (.github/workflows/ci-cd.yml) usa este mesmo script.
#
# O que faz: monta a imagem fora do servidor (ele tem pouca memória), envia por
# SSH, faz backup do banco, atualiza compose/nginx, reinicia, roda as migrations
# e confere se o site respondeu.
#
# O .env do servidor (~/lipeshow/.env) só é trocado se a variável ENV_PRODUCAO
# vier preenchida (no GitHub, ela vem do secret de mesmo nome). Sem ela, o .env
# que já está no servidor continua valendo. A versão anterior fica em .env.anterior.
set -euo pipefail

SERVIDOR="${SERVIDOR:-ubuntu@18.229.4.25}"
CHAVE="${CHAVE:-$HOME/.ssh/LipeShow.pem}"
OPCOES_SSH=(-i "$CHAVE" -o BatchMode=yes -o StrictHostKeyChecking=yes)
SSH=(ssh "${OPCOES_SSH[@]}" "$SERVIDOR")
BACKUPS_MANTIDOS=10

# Variáveis que o app (start/env.ts) e o compose exigem preenchidas. NODE_ENV
# não entra porque o compose já define.
OBRIGATORIAS=(PORT HOST APP_KEY APP_URL LOG_LEVEL SESSION_DRIVER
  DB_HOST DB_PORT DB_USER DB_PASSWORD DB_DATABASE SMTP_HOST SMTP_PORT)

ENV_PRODUCAO="${ENV_PRODUCAO:-}"
if [ -n "$ENV_PRODUCAO" ]; then
  # Colado no Windows, o secret pode vir com \r no fim das linhas
  ENV_PRODUCAO="$(printf '%s\n' "$ENV_PRODUCAO" | tr -d '\r')"
  faltando=()
  for nome in "${OBRIGATORIAS[@]}"; do
    grep -qE "^${nome}=.+" <<<"$ENV_PRODUCAO" || faltando+=("$nome")
  done
  if [ ${#faltando[@]} -gt 0 ]; then
    echo "ENV_PRODUCAO sem valor para: ${faltando[*]}. Nada foi publicado." >&2
    exit 1
  fi
  # Barra a senha padrão: um secret antigo também desfaria uma troca de senha do banco
  senha_banco="$(grep -E '^DB_PASSWORD=' <<<"$ENV_PRODUCAO" | head -n1 | cut -d= -f2- | tr -d "\"'")"
  if [ "$senha_banco" = postgres ] || [ ${#senha_banco} -lt 16 ]; then
    echo "ENV_PRODUCAO: DB_PASSWORD é a padrão ou tem menos de 16 caracteres. Rode ./trocar-senha-banco.sh. Nada foi publicado." >&2
    exit 1
  fi
  if ! grep -qE '^APP_URL=https?://' <<<"$ENV_PRODUCAO"; then
    echo "ENV_PRODUCAO: APP_URL precisa começar com http:// ou https://. Nada foi publicado." >&2
    exit 1
  fi
fi

echo "1/6  Montando a imagem..."
docker build -q -t e-commerce-server:latest . >/dev/null

echo "2/6  Enviando para $SERVIDOR..."
docker save e-commerce-server:latest | gzip -1 | "${SSH[@]}" 'gunzip | sudo docker load' >/dev/null
scp -q "${OPCOES_SSH[@]}" compose.servidor.yaml "$SERVIDOR:lipeshow/compose.yaml"
# Produção usa o nginx com HTTPS; o nginx.conf do repositório é o do Docker local
"${SSH[@]}" 'mkdir -p ~/lipeshow/certbot/www'
scp -q "${OPCOES_SSH[@]}" nginx.servidor.conf "$SERVIDOR:lipeshow/nginx.conf"

echo "3/6  Backup do banco (~/backups, últimos $BACKUPS_MANTIDOS)..."
"${SSH[@]}" "mkdir -p ~/backups
  if sudo docker ps -q -f name=^postgres_db\$ | grep -q .; then
    arquivo=~/backups/antes-deploy-\$(date +%Y%m%d-%H%M%S).sql.gz
    sudo docker exec postgres_db sh -c 'pg_dump -U \"\$POSTGRES_USER\" \"\$POSTGRES_DB\"' | gzip > \"\$arquivo\"
    ls -1t ~/backups/antes-deploy-*.sql.gz | tail -n +$((BACKUPS_MANTIDOS + 1)) | xargs -r rm
    echo \"     \$(basename \"\$arquivo\") (\$(du -h \"\$arquivo\" | cut -f1))\"
  else
    echo '     banco ainda não existe, nada a copiar'
  fi"

if [ -n "$ENV_PRODUCAO" ]; then
  echo "     Atualizando o .env do servidor (anterior em .env.anterior)..."
  printf '%s\n' "$ENV_PRODUCAO" | "${SSH[@]}" 'umask 077 && cd ~/lipeshow &&
    { [ ! -f .env ] || cp -p .env .env.anterior; } && cat > .env.novo && mv .env.novo .env'
fi

if "${SSH[@]}" 'grep -qxE "DB_PASSWORD=[\"'"'"']?postgres[\"'"'"']?" ~/lipeshow/.env'; then
  echo "     AVISO: o banco ainda usa a senha padrão. Rode ./trocar-senha-banco.sh" >&2
fi

echo "4/6  Reiniciando..."
"${SSH[@]}" 'cd ~/lipeshow && sudo docker compose up -d --remove-orphans >/dev/null 2>&1 && sudo docker image prune -f >/dev/null'
# O compose não recria o nginx quando só o nginx.conf muda: recarrega se a config for válida
"${SSH[@]}" 'sudo docker exec nginx_proxy nginx -t >/dev/null 2>&1 && sudo docker exec nginx_proxy nginx -s reload >/dev/null' ||
  echo "     AVISO: o nginx não aceitou a configuração nova (sudo docker exec nginx_proxy nginx -t)" >&2

echo "5/6  Migrations..."
"${SSH[@]}" 'sudo docker exec adonis_server node ace migration:run --force'

echo "6/6  Conferindo o site..."
URL="https://${SERVIDOR#*@}/"
if ! curl -fsS -o /dev/null --retry 10 --retry-delay 3 --retry-all-errors "$URL"; then
  echo "O site não respondeu em $URL. Últimos logs:" >&2
  "${SSH[@]}" 'sudo docker logs --tail 40 adonis_server' >&2 || true
  if [ -n "$ENV_PRODUCAO" ]; then
    echo "Se o problema for o .env novo, volte o anterior no servidor:" >&2
    echo "  cd ~/lipeshow && cp .env.anterior .env && sudo docker compose up -d" >&2
  fi
  exit 1
fi

echo "Pronto: $URL"
