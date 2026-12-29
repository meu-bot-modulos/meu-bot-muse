# O que os scripts do módulo dividem. O ID e a PORTA são os do modulos.json (o tests/modulo.test.mjs confere que batem).
ID=muse
PORTA=${PORTA_DE_TESTE:-8892}
export MODULO_ENV="${MODULO_ENV:-$HOME/.config/meu-bot/modulos/$ID.env}"

# Para o serviço: primeiro o vigia (que subiria a página de novo), depois espera a porta soltar.
parar() {
  PIDF="$MODULO_DIR/servico.pid"
  if [ -f "$PIDF" ]; then kill "$(cat "$PIDF")" 2>/dev/null || true; rm -f "$PIDF"; fi
  i=0; while [ $i -lt 20 ] && porta_aberta; do sleep 0.25; i=$((i+1)); done
}
porta_aberta() { node -e 'require("net").connect(+process.argv[1],"127.0.0.1").on("connect",()=>process.exit(0)).on("error",()=>process.exit(1))' "$PORTA" 2>/dev/null; }
