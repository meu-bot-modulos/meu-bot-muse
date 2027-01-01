# meu-bot-muse

[![MBP 1](https://img.shields.io/badge/MBP-1-2f6feb)](https://github.com/meu-bot-modulos/meu-bot-protocol)

O módulo **Muse Code** do [meu-bot](https://agentesgrok.com): os modelos da Meta no chat, com a conta da Meta ou a chave de
API da própria pessoa. Grátis, em qualquer plano. Precisa do backend 1.18.46 ou mais novo.

## Como incluir

Em **Módulos › Meus módulos**, cole `meu-bot-modulos/meu-bot-muse`, confira a prévia e instale. Depois abra a página,
instale o Muse Code se ela pedir (uns 600 MB), entre e marque os modelos.

## Como funciona

- O módulo é um motor do chat: atende em `127.0.0.1:8892` no formato da OpenAI e roda `muse exec --json` a cada mensagem.
- A conversa do app continua na mesma sessão do Muse. Se a pessoa trocar de modelo no meio, ele recebe o que perdeu.
- Cancelar no app encerra o Muse e os comandos que ele abriu.
- Se o Muse falhar antes de escrever ou mexer em algo, o meu-bot responde com o Claude e avisa.
- Os modelos vêm do catálogo do próprio Muse. Sem ele, aparece só “Muse Code”, com o modelo padrão da conta.

## Segurança

- O sandbox do Muse fica ligado e nunca usamos `--yolo`: grava só em `~/agent-workspace` e nas pastas temporárias.
- No Linux o sandbox precisa do pacote `bubblewrap`; sem ele, a página avisa.
- O endereço local exige uma chave própria, para outra conta da máquina não usar o login da pessoa.
- A chave de API vai pela entrada do processo, e os comandos que o Muse roda não a recebem.
- Máquina do Claude Code Compartilhado: o instalador recusa.

## Limites

- O chat mostra a resposta, sem a lista de passos.
- Navegador, Gmail e MCPs do meu-bot continuam só no Claude.

## Onde ficam os dados

- `~/.config/meu-bot/modulos/muse.env` (0600): a chave da pessoa e a do motor.
- `~/.local/share/meu-bot/modulos/muse/`: a escolha, os modelos marcados e a sessão de cada conversa.
- O login é o do próprio Muse; desligar o módulo não mexe nele.

`agente.mjs` tem tudo o que é do Muse. Os outros arquivos de `muse/` são iguais aos do `meu-bot-codex`, menos os textos.

Testes: `npm test`, com um Muse de mentira.

Licença: [MIT](LICENSE).
