// O motor do chat: recebe a mensagem do backend no formato da OpenAI (POST /v1/chat/completions, em stream), roda a CLI do
// agente na pasta de trabalho e devolve o texto. A conversa do app continua na mesma sessão da CLI.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { abrir, encerrar } from './processo.mjs'; import { gravar, lerJson } from './escolha.mjs';

const MAX_SESSOES = 500, MAX_HISTORICO = 200_000, SILENCIO_MS = 30 * 60_000, TOTAL_MS = 2 * 60 * 60_000, PING_MS = Number(process.env.PING_DE_TESTE) || 20_000;
const resumo = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 24);
/** A apresentação que o backend põe em todo motor cita o endereço local; o agente já sabe quem é. */
const semApresentacao = t => t.replace(/^Você responde dentro do meu-bot como o modelo [\s\S]*? diga exatamente isso\.\s*/, '').trim();
const falas = ms => ms.map(m => `${m.role === 'user' ? 'Pessoa' : 'Assistente'}: ${m.content}`).join('\n\n');

/** O que ainda não está na sessão guardada; null = ela não serve (mensagem editada, conversa cortada): começa outra. */
export function novidades(ms, s) {
  const donas = ms.map((m, i) => (m.role === 'user' ? i : -1)).filter(i => i >= 0);
  for (let k = donas.length - 2; k >= 0; k--) {
    if (resumo(ms[donas[k]].content) !== s.ultima || (k > 0 && s.anterior && resumo(ms[donas[k - 1]].content) !== s.anterior)) continue;
    const resto = ms.slice(donas[k] + 1); return s.respondida && resto[0]?.role === 'assistant' ? resto.slice(1) : resto;
  }
  return null;
}
export function montarPrompt(ms, sistema, retomada) {
  const ultima = ms.at(-1), antes = falas(ms.slice(0, -1));
  return [sistema && `Instruções do aplicativo:\n${sistema}`, antes && `${retomada ? 'Desde a sua última resposta, outro assistente continuou esta conversa' : 'O que já foi dito nesta conversa'}:\n\n${antes.slice(-MAX_HISTORICO)}`, sistema || antes ? `Mensagem de agora:\n\n${ultima.content}` : ultima.content].filter(Boolean).join('\n\n---\n\n');
}

export function criarPonte({ agente, escolha, dir, pasta = path.join(os.homedir(), 'agent-workspace') }) {
  const ARQ = path.join(dir, 'sessoes.json'), filas = new Map();
  const guardar = (conv, s) => {
    const t = Object.entries({ ...lerJson(ARQ), [conv]: { ...s, em: Date.now() } }).sort((a, b) => b[1].em - a[1].em).slice(0, MAX_SESSOES);
    gravar(ARQ, JSON.stringify(Object.fromEntries(t)));
  };

  /** Uma chamada da CLI. Resolve { erro, semSessao }; o texto sai por `diz` conforme chega. */
  const chamar = ({ modelo, sessao, prompt, vivo, diz, aoAbrir, aoAgir }) => new Promise(ok => {
    const { args, entrada = '', env, limpar, sessao: nova } = agente.turno({ modelo, sessao, prompt, chave: escolha.modo() === 'chave' ? escolha.chave() : null, dir: pasta });
    const c = abrir(agente.comando, args, { env, cwd: pasta }); let buf = '', err = '', falha = null, fim = false, comecou = false, quieto;
    const parar = m => { falha ??= m; encerrar(c); }, vigia = () => { clearTimeout(quieto); quieto = setTimeout(() => parar('ficou 30 minutos sem dar sinal'), SILENCIO_MS); };
    const total = setTimeout(() => parar('passou de 2 horas nesta mensagem'), TOTAL_MS), cancela = () => encerrar(c);
    vigia(); vivo.addEventListener('abort', cancela, { once: true }); c.stdin.end(entrada);
    const linha = l => {
      let r; try { r = agente.ler(JSON.parse(l)); } catch { return; }
      if (!comecou && nova) aoAbrir(nova); // a CLI em que o id da sessão é escolhido por quem chama
      comecou = true; if (r.sessao) aoAbrir(r.sessao); if (r.agiu) aoAgir(); if (r.texto) diz(r.texto, r.bloco); if (r.fim) fim = true; if (r.erro) falha ??= r.erro;
    };
    c.stdout.setEncoding('utf8').on('data', d => { vigia(); buf += d; const ls = buf.split('\n'); buf = ls.pop(); ls.forEach(linha); });
    c.stderr.setEncoding('utf8').on('data', d => { err = (err + d).slice(-8000); });
    const sair = m => { clearTimeout(quieto); clearTimeout(total); vivo.removeEventListener('abort', cancela); limpar?.(); if (buf.trim()) linha(buf); ok({ erro: falha ?? m, semSessao: !!sessao && !comecou, detalhe: err }); };
    c.on('error', () => sair(`não achei o ${agente.nome} nesta máquina`));
    c.on('close', codigo => sair(fim && codigo === 0 ? null : fim ? null : err.trim().split('\n').at(-1)?.slice(0, 300) || `saiu com o código ${codigo}`));
  });

  async function responder({ modelo, mensagens, conv, res, vivo }) {
    const envia = o => { if (!vivo.aborted) res.write(`data: ${JSON.stringify(o)}\n\n`); }, id = `chatcmpl-${crypto.randomUUID()}`;
    let saiu = '', agiu = false, quebra = false; const texto = t => { saiu += t; envia({ id, object: 'chat.completion.chunk', model: modelo, choices: [{ index: 0, delta: { content: t }, finish_reason: null }] }); };
    // Mensagem inteira, ou a que continua depois de um comando: parágrafo novo.
    const diz = (t, bloco) => { const p = (bloco || quebra) && saiu; quebra = false; texto(p ? `\n\n${t}` : t); };
    const sistema = semApresentacao(mensagens.filter(m => m.role === 'system').map(m => m.content).join('\n\n')), ms = mensagens.filter(m => m.role === 'user' || m.role === 'assistant');
    if (ms.at(-1)?.role !== 'user') return envia({ error: { message: 'a conversa não termina numa mensagem da pessoa' } });
    fs.mkdirSync(pasta, { recursive: true });
    const donas = ms.filter(m => m.role === 'user'), marca = { ultima: resumo(donas.at(-1).content), anterior: donas.length > 1 ? resumo(donas.at(-2).content) : null, sistema: resumo(sistema) };
    let antiga = conv ? lerJson(ARQ)?.[conv] : null; if (antiga && agente.temSessao?.(antiga.id) === false) antiga = null;
    let novas = antiga ? novidades(ms, antiga) : null, sessao = null, r;
    const roda = () => chamar({
      modelo, vivo, diz, aoAgir: () => { agiu = quebra = true; }, aoAbrir: s => { sessao = s; if (conv) guardar(conv, { id: s, ...marca, respondida: false }); }, sessao: novas ? antiga.id : null,
      prompt: novas ? montarPrompt(novas, marca.sistema === antiga.sistema ? '' : sistema, true) : montarPrompt(ms, sistema, false),
    });
    r = await roda();
    if (r.semSessao && !vivo.aborted) { console.log('a sessão guardada não abriu; começando outra'); novas = null; r = await roda(); }
    if (conv && sessao && saiu) guardar(conv, { id: sessao, ...marca, respondida: true });
    if (vivo.aborted) return;
    if (r.erro !== null) {
      console.log('turno falhou:', r.erro.slice(0, 300)); const semLogin = agente.semLogin(`${r.erro}\n${r.detalhe}`);
      const m = semLogin ? `o ${agente.nome} recusou ${escolha.modo() === 'chave' ? 'a sua chave de API' : 'o seu login'}: confira na página ${agente.nome}, em Módulos` : `o ${agente.nome} parou: ${r.erro.slice(0, 300)}`;
      // Depois de escrever ou de mexer em algo, o erro vai no texto: virar erro faria o backend refazer o pedido em outro modelo.
      return saiu || agiu ? diz(`_(${m.charAt(0).toUpperCase()}${m.slice(1)}.)_`, true) : envia({ error: { message: m } });
    }
    if (!saiu && agiu) diz(`_(O ${agente.nome} terminou sem escrever uma resposta.)_`, true);
  }

  return async function atender({ pedido, conv, res }) {
    const modelo = String(pedido.model ?? ''), mensagens = (Array.isArray(pedido.messages) ? pedido.messages : []).filter(m => m && typeof m.role === 'string' && typeof m.content === 'string' && m.content.trim() !== '');
    if (!escolha.publicados().includes(modelo)) { res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify({ error: { message: `este modelo saiu do chat; confira na página ${agente.nome}, em Módulos` } })); }
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' }); res.write(': ping\n\n');
    // O sinal de vida zera o relógio do backend, que desiste depois de 2 minutos calado; um comando longo leva mais.
    const ping = setInterval(() => res.write(': ping\n\n'), PING_MS), fim = new AbortController(); res.on('close', () => { clearInterval(ping); if (!res.writableEnded) fim.abort(); }); res.on('error', () => {});
    const c = /^[A-Za-z0-9._:-]{1,128}$/.test(conv ?? '') ? conv : null, antes = c ? filas.get(c) : null;
    // Uma por vez em cada conversa: a mensagem nova espera a cancelada soltar a sessão.
    const vez = (async () => { await antes; if (!fim.signal.aborted) await responder({ modelo, mensagens, conv: c, res, vivo: fim.signal }); })().catch(e => { console.log('ERRO no motor', e.message); if (!res.writableEnded) res.write(`data: ${JSON.stringify({ error: { message: 'o módulo falhou nesta máquina; tente de novo' } })}\n\n`); });
    if (c) { filas.set(c, vez); vez.then(() => { if (filas.get(c) === vez) filas.delete(c); }); }
    await vez; clearInterval(ping); if (!res.destroyed) res.end('data: [DONE]\n\n');
  };
}
