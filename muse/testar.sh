#!/bin/sh
# Teste do módulo (contrato do meu-bot): linhas "ferramenta<TAB>nome<TAB>descrição" e, no fim, "teste=ok" ou "teste=erro <motivo>".
AQUI=$(cd "$(dirname "$0")" && pwd)
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
MODULO_DIR=${MODULO_DIR:-$HOME/.local/share/meu-bot/modulos/muse}
. "$AQUI/config.sh"
command -v node >/dev/null 2>&1 || { echo "teste=erro falta o Node (20 ou mais novo)"; exit 0; }
TOKEN=""
for f in "${MODULO_PAGINA_TOKEN:-}" "$MODULO_DIR/pagina.token"; do [ -n "$f" ] && [ -f "$f" ] && { TOKEN=$(cat "$f"); break; }; done
[ -n "$TOKEN" ] || { echo "teste=erro o módulo não está ligado nesta máquina (sem o token da página)"; exit 0; }
# O token vai pelo ambiente: na linha de comando, outras contas da máquina o veriam.
TOKEN="$TOKEN" node -e '
fetch(`http://127.0.0.1:${process.argv[1]}/api/estado`, { headers: { authorization: `Bearer ${process.env.TOKEN}` }, signal: AbortSignal.timeout(30000) })
  .then(async r => {
    if (!r.ok) return console.log(`teste=erro a página respondeu ${r.status}`);
    const e = await r.json();
    if (!e.conectado) return console.log(`teste=erro ${e.situacao}`);
    console.log(`ferramenta\tMuse Code\t${e.situacao}`);
    console.log("teste=ok");
  })
  .catch(() => console.log("teste=erro a página não respondeu (desligue e ligue o módulo)"));' "$PORTA"
