#!/usr/bin/env bash
# Publica a versão atual no Lightsail. Rode no Git Bash, dentro de e-commerce/:
#   ./deploy.sh
# O GitHub Actions (.github/workflows/ci-cd.yml) usa este mesmo script.
#
# O que faz: monta a imagem fora do servidor (ele tem pouca memória), envia por
# SSH, faz backup do banco, atualiza compose/nginx, reinicia, roda as migrations
# e confere se o site respondeu. O .env do servidor (~/lipeshow/.env) não é tocado.
set -euo pipefail

SERVIDOR="${SERVIDOR:-ubuntu@18.231.248.90}"
CHAVE="${CHAVE:-$HOME/.ssh/LipeShow.pem}"
OPCOES_SSH=(-i "$CHAVE" -o BatchMode=yes -o StrictHostKeyChecking=yes)
SSH=(ssh "${OPCOES_SSH[@]}" "$SERVIDOR")
BACKUPS_MANTIDOS=10

echo "1/6  Montando a imagem..."
docker build -q -t e-commerce-server:latest . >/dev/null

echo "2/6  Enviando para $SERVIDOR..."
docker save e-commerce-server:latest | gzip -1 | "${SSH[@]}" 'gunzip | sudo docker load' >/dev/null
scp -q "${OPCOES_SSH[@]}" compose.servidor.yaml "$SERVIDOR:lipeshow/compose.yaml"
scp -q "${OPCOES_SSH[@]}" nginx.conf "$SERVIDOR:lipeshow/nginx.conf"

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

echo "4/6  Reiniciando..."
"${SSH[@]}" 'cd ~/lipeshow && sudo docker compose up -d --remove-orphans >/dev/null 2>&1 && sudo docker image prune -f >/dev/null'

echo "5/6  Migrations..."
"${SSH[@]}" 'sudo docker exec adonis_server node ace migration:run --force'

echo "6/6  Conferindo o site..."
URL="http://${SERVIDOR#*@}/"
if ! curl -fsS -o /dev/null --retry 10 --retry-delay 3 --retry-all-errors "$URL"; then
  echo "O site não respondeu em $URL. Últimos logs:" >&2
  "${SSH[@]}" 'sudo docker logs --tail 40 adonis_server' >&2 || true
  exit 1
fi

echo "Pronto: $URL"
