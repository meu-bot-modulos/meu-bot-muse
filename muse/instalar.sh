#!/bin/sh
# Liga o módulo: copia esta pasta para a pasta do módulo na máquina e sobe a página e o motor do chat, os dois na mesma
# porta e só em 127.0.0.1:<PORTA>. O arquivo `ligado` diz ao backend que os modelos deste módulo valem. Quem roda é o meu-bot (página Módulos), neste computador ou por SSH. Recebe
# MODULO_DIR e MODULO_PAGINA_TOKEN (arquivo com o token da página); PORTA_DE_TESTE troca a porta.
set -eu
AQUI=$(cd "$(dirname "$0")" && pwd)
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
: "${MODULO_DIR:?rode pelo meu-bot (página Módulos): falta MODULO_DIR}"
: "${MODULO_PAGINA_TOKEN:?rode pelo meu-bot (página Módulos): falta MODULO_PAGINA_TOKEN}"
. "$AQUI/config.sh"
command -v node >/dev/null 2>&1 || { echo "falta o Node 20 ou mais novo nesta máquina (comando node)"; exit 2; }
[ "$(node -p 'Number(process.versions.node.split(".")[0]) >= 20')" = "true" ] || { echo "o Node desta máquina é antigo: a página precisa do 20 ou mais novo"; exit 2; }
# No compartilhado a conta é do administrador: aqui não há o que escolher.
[ ! -f "$HOME/.local/share/meu-bot/claude-global.json" ] || { echo "esta máquina é de um administrador, que cuida da conta do agente; este módulo é para a máquina da própria pessoa"; exit 2; }
mkdir -p "$MODULO_DIR"
chmod go-rwx "$MODULO_DIR"

# Cópia inteira ou nenhuma: monta ao lado e troca.
rm -rf "$MODULO_DIR/app.novo"; mkdir "$MODULO_DIR/app.novo"
(cd "$AQUI" && tar cf - --exclude './node_modules' .) | (cd "$MODULO_DIR/app.novo" && tar xf -)
parar
rm -rf "$MODULO_DIR/app"; mv "$MODULO_DIR/app.novo" "$MODULO_DIR/app"

# Vigia: um laço em volta do node que sobe a página de novo se ela sair; ao receber o sinal de parada leva a página junto.
export PORTA MODULO_DIR MODULO_PAGINA_TOKEN
nohup sh -c 'echo $$ >"$1"; trap "kill \$F 2>/dev/null; exit 0" TERM INT; while :; do node "$2" & F=$!; wait $F; echo "[vigia] a página saiu; volta em 3 s"; sleep 3; done' vigia "$MODULO_DIR/servico.pid" "$MODULO_DIR/app/server.mjs" >"$MODULO_DIR/servico.log" 2>&1 &

i=0; while [ $i -lt 40 ]; do
  if porta_aberta; then
    : >"$MODULO_DIR/ligado"; echo "$ID=no-ar porta=$PORTA"; exit 0
  fi
  sleep 0.25; i=$((i+1))
done
echo "a página não subiu em 127.0.0.1:$PORTA: $(tail -n 3 "$MODULO_DIR/servico.log" | tr '\n' ' ')"; exit 3
