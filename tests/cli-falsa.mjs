#!/usr/bin/env node
// Um Muse Code de mentira: os mesmos comandos e eventos do 1.5.5. O que faz depende da última linha do pedido.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
const H = process.env.HOME, a = process.argv.slice(2), arq = f => path.join(H, f), espera = ms => new Promise(ok => setTimeout(ok, ms)), depois = k => a[a.indexOf(k) + 1];
const diz = (payload_type, payload) => console.log(JSON.stringify({ schema_version: 1, payload_type, payload })), D = '.local/share/muse';
const sai = (m, c = 1) => { console.error(m); process.exit(c); };
if (a[0] === '--version') console.log('Muse Code 1.5.5 (1.5.5-R1.1)');
else if (a[0] === 'usage') { if (!fs.existsSync(arq('logado'))) sai('muse usage: not logged in: run `muse login` first'); console.log('10% usado'); }
else if (a[0] === 'login') {
  console.log('Abra https://auth.meta.com/oauth/device/?code=ABCD-EFGH\nCódigo: ABCD-EFGH\n');
  const t = setInterval(() => { if (fs.existsSync(arq('autorizou'))) { fs.rmSync(arq('autorizou')); fs.writeFileSync(arq('logado'), ''); clearInterval(t); } else if (fs.existsSync(arq('negou'))) { fs.rmSync(arq('negou')); process.exit(1); } }, 50);
} else if (a[0] === 'exec') {
  const chave = a.includes('--api-key-stdin') ? fs.readFileSync(0, 'utf8').trim() : null, recusa = chave !== null && (!chave.endsWith('1234') || fs.existsSync(arq('recusar')));
  if (recusa) sai('failed to fetch model catalog: authentication failed: your API key from META_API_KEY was rejected — update or unset it');
  if (chave === null && !fs.existsSync(arq('logado'))) sai('missing meta credentials: run `muse login`');
  if (a.includes('--list-models')) {
    if (fs.existsSync(arq('sem-catalogo'))) sai('no default model available; choose a model explicitly');
    const rows = Array.from({ length: 10 }, (_, i) => ({ model_id: `muse-spark-9.${i}`, display_label: `muse-spark-9.${i}`, visibility: i === 9 ? 'hidden' : 'visible', is_default: i === 2, display_order: i }));
    fs.mkdirSync(arq(`${D}/model-catalog`), { recursive: true }); fs.writeFileSync(arq(`${D}/model-catalog/x.json`), JSON.stringify({ rows })); rows.slice(0, 9).forEach(r => console.log(r.model_id)); process.exit(0);
  }
  const pedido = fs.readFileSync(depois('--prompt-file'), 'utf8'), id = depois('--session-id'), p = pedido.trim().split('\n').at(-1);
  fs.appendFileSync(arq('chamadas.jsonl'), `${JSON.stringify({ args: a, pedido, cwd: process.cwd(), comChave: chave !== null, outraChave: !!process.env.META_API_KEY })}\n`);
  fs.mkdirSync(arq(`${D}/sessions/2026/12/28/${id}`), { recursive: true }); diz('runtime.command.accepted', { kind: 'command_accepted' }); diz('run.lifecycle.started', { prompt: pedido });
  if (p === 'falha') { diz('run.terminal.failed', { terminal: 'failed', reason: 'usage limit reached' }); process.exit(1); }
  if (p === 'deslogado') sai('missing meta credentials: run `muse login`');
  const agiu = () => diz('task.lifecycle.proposed', { event: { kind: 'proposed', task_kind: 'tool.bash' } });
  diz('task.lifecycle.proposed', { event: { kind: 'proposed', task_kind: 'model.meta.response' } });
  if (p === 'mexe e falha') { agiu(); diz('run.terminal.failed', { terminal: 'failed', reason: { message: 'caiu' } }); process.exit(1); }
  if (p === 'demora') { const f = spawn('sleep', ['60'], { stdio: 'ignore' }); fs.writeFileSync(arq('pids'), `${process.pid} ${f.pid}`); await espera(60_000); }
  if (p === 'devagar') await espera(700);
  for (const t of ['Vou ', 'ver.']) diz('run.output.delta', { text: t }); agiu(); for (const t of ['Resposta: ', p]) diz('run.output.delta', { text: t });
  diz('run.terminal.completed', { terminal: 'completed', text: `Resposta: ${p}`, reason: null });
}
