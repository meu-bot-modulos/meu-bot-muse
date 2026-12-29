#!/bin/sh
# Desliga o módulo: os modelos saem do chat e a página para. A chave, a escolha e o login do agente ficam.
set -eu
AQUI=$(cd "$(dirname "$0")" && pwd)
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
: "${MODULO_DIR:?rode pelo meu-bot (página Módulos): falta MODULO_DIR}"
. "$AQUI/config.sh"
# Primeiro sai do chat, para nenhuma mensagem nova cair num motor que está parando.
rm -f "$MODULO_DIR/ligado"
parar
rm -f "$MODULO_DIR/provedores.json" "$MODULO_DIR/turno.json"
echo "$ID=parado"
