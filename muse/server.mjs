// A página do módulo e o motor do chat, na mesma porta e só em 127.0.0.1. O instalar.sh sobe com MODULO_DIR, MODULO_ENV,
// MODULO_PAGINA_TOKEN e PORTA. A página pede o token e escrever pede vir dela (Origin); o motor pede a chave dele.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { agente } from './agente.mjs'; import { criarEscolha, erro, MAX_MODELOS } from './escolha.mjs'; import { criarInstalacao, criarLogin, encerrarTodos } from './processo.mjs'; import { criarPonte } from './ponte.mjs';

const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ui');
const PORTA = Number(process.env.PORTA), TOKEN_ARQ = process.env.MODULO_PAGINA_TOKEN || '', DIR = process.env.MODULO_DIR || '';
if (!DIR || !TOKEN_ARQ || !process.env.MODULO_ENV || !PORTA) { console.log('faltam MODULO_DIR, MODULO_ENV, MODULO_PAGINA_TOKEN e PORTA: quem sobe a página é o instalar.sh'); process.exit(2); }
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const json = (res, status, o) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(o)); };
const tokenAtual = () => { try { return fs.readFileSync(TOKEN_ARQ, 'utf8').trim() || null; } catch { return null; } };
const igual = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieDe = req => String(req.headers.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith('modulo='))?.slice(7);
const bearer = req => String(req.headers.authorization || '').replace(/^Bearer /, '');
async function corpo(req, max = 100_000) {
  let t = ''; req.setEncoding('utf8');
  for await (const c of req) { t += c; if (t.length > max) throw erro(413, 'pedido grande demais'); }
  try { const o = JSON.parse(t || '{}'); if (o !== null && typeof o === 'object') return o; } catch { /* cai no erro */ }
  throw erro(400, 'pedido inválido');
}

const escolha = criarEscolha({ dir: DIR, env: process.env.MODULO_ENV, porta: PORTA, agente }), login = criarLogin(agente), instalacao = criarInstalacao(agente.instalar), ponte = criarPonte({ agente, escolha, dir: DIR });
let recusa = null, lista = { marca: null, modelos: [] }; // o que disseram da chave na última conferência; os modelos que a CLI oferece

async function estado() {
  const modo = escolha.modo(), chave = escolha.chave(), porChave = modo === 'chave', c = await agente.consultar();
  const conectado = !c.falta && (porChave ? recusa === null : c.conectado), marca = JSON.stringify([c.versao, modo, conectado]);
  if (conectado && (lista.marca !== marca || lista.modelos.length === 0)) lista = { marca, modelos: await agente.modelos({ chave: porChave ? chave : null }) };
  // Uma consulta que falhou por acaso (versao null) não tira do chat o que estava lá.
  if (c.falta || c.versao !== null) escolha.publicar(conectado && !escolha.compartilhado() ? lista.modelos : []);
  const marcados = new Set(escolha.marcados(lista.modelos).map(m => m.id));
  const situacao = c.falta ? `O ${agente.nome} ainda não está nesta máquina` : c.versao === null ? `O ${agente.nome} não respondeu; clique em Atualizar`
    : porChave ? recusa ?? 'Conectado com a sua chave de API' : conectado ? 'Conectado com a sua conta' : 'Nenhuma conta conectada';
  return {
    modo, conectado, situacao, falta: c.falta, linhas: [['Versão', c.versao], ...(porChave ? [['Entrada', 'Chave de API']] : c.linhas)].filter(([, v]) => typeof v === 'string' && v !== ''),
    chaveFinal: chave?.slice(-4) ?? null, login: login.estado(), instalacao: instalacao.estado(), aviso: c.aviso ?? null, compartilhado: escolha.compartilhado(), maxModelos: MAX_MODELOS,
    modelos: conectado ? lista.modelos.map(m => ({ ...m, marcado: marcados.has(m.id) })) : [],
  };
}
const daPessoa = () => { if (escolha.compartilhado()) throw erro(409, 'esta máquina é de um administrador, que cuida da conta do agente'); };

const ROTAS = {
  estado,
  async conferir() {
    lista.marca = null; if (escolha.modo() !== 'chave') return {};
    try { await agente.conferirChave(escolha.chave()); recusa = null; } catch (e) { if (e.status !== 400) throw e; recusa = 'A chave guardada foi recusada'; }
    return {};
  },
  instalar() { daPessoa(); instalacao.iniciar(() => { estado().catch(() => {}); }); return {}; },
  async salvar(p) {
    daPessoa(); const k = String(p.chave ?? '').trim(), m = agente.formatoDaChave(k); if (m !== null) throw erro(400, m);
    await agente.conferirChave(k); escolha.guardarChave(k); escolha.usar('chave'); recusa = null; login.parar(); return {};
  },
  usar(p) { daPessoa(); if (p.modo !== 'conta' && p.modo !== 'chave') throw erro(400, 'pedido inválido'); escolha.usar(p.modo); login.parar(); return {}; },
  apagar() { escolha.apagarChave(); recusa = null; return {}; },
  modelos(p) {
    const ids = p.modelos; if (!Array.isArray(ids) || !ids.every(x => lista.modelos.some(m => m.id === x))) throw erro(400, 'pedido inválido');
    if (ids.length > MAX_MODELOS) throw erro(400, `o chat aceita até ${MAX_MODELOS} modelos deste módulo`);
    escolha.marcar(ids); return {};
  },
  async entrar() { daPessoa(); await login.iniciar(); return {}; },
  cancelar() { login.parar(); return {}; },
};

const servidor = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1'), rota = u.pathname;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return json(res, 403, { erro: 'só em 127.0.0.1' });
    if (rota === '/v1/chat/completions') {
      if (!igual(bearer(req), escolha.motor())) return json(res, 401, { error: { message: 'chave do motor inválida' } });
      if (req.method !== 'POST' || req.headers.origin !== undefined) return json(res, 405, { error: { message: 'método' } });
      return await ponte({ pedido: await corpo(req, 8_000_000), conv: req.headers['x-meu-bot-conversa'], res });
    }
    const t = tokenAtual(), naUrl = u.searchParams.get('token');
    if (t === null) return json(res, 403, { erro: 'sem token' });
    if (req.method === 'GET' && igual(naUrl, t)) { // tira o token do endereço e segue pelo cookie
      u.searchParams.delete('token');
      res.writeHead(303, { location: u.pathname.replace(/^\/+/, '/') + u.search, 'set-cookie': `modulo=${t}; HttpOnly; SameSite=Strict; Path=/`, 'cache-control': 'no-store' });
      return res.end();
    }
    if (!igual(cookieDe(req), t) && !igual(bearer(req), t)) return json(res, 403, { erro: 'sem token' });
    const api = /^\/api\/([a-z]+)$/.exec(rota)?.[1];
    if (api !== undefined) {
      if (!Object.hasOwn(ROTAS, api)) return json(res, 404, { erro: 'não existe' });
      if (api === 'estado') return req.method === 'GET' ? json(res, 200, await ROTAS.estado()) : json(res, 405, { erro: 'método' });
      if (req.method !== 'POST') return json(res, 405, { erro: 'método' });
      if (req.headers.origin !== `http://${req.headers.host}` || !/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 403, { erro: 'só pela página' });
      return json(res, 200, await ROTAS[api](await corpo(req)));
    }
    if (req.method !== 'GET') return json(res, 405, { erro: 'método' });
    const nome = rota === '/' ? 'index.html' : rota.slice(1), arq = path.join(UI, nome);
    if (!/^[a-z0-9-]+\.(html|js|css)$/.test(nome) || !fs.existsSync(arq)) return json(res, 404, { erro: 'não existe' });
    res.writeHead(200, { 'content-type': TIPOS[path.extname(nome)], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': CSP, 'referrer-policy': 'no-referrer' });
    fs.createReadStream(arq).pipe(res);
  } catch (e) {
    if (!e.status) console.log('ERRO', e.message);
    if (!res.headersSent) json(res, e.status ?? 500, { erro: e.status ? e.message : 'algo falhou na máquina; tente de novo' });
  }
});
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { encerrarTodos(); process.exit(0); });
servidor.requestTimeout = 0;
servidor.listen(PORTA, '127.0.0.1', () => { console.log(`${agente.nome} em http://127.0.0.1:${PORTA}`); estado().catch(e => console.log('ERRO ao publicar os modelos:', e.message)); });
