// O que o módulo guarda no disco. No env (0600): a chave da pessoa e a do motor, que o backend manda a cada mensagem para
// provar que é ele. Na pasta do módulo: a escolha e os dois arquivos do contrato de motor do meu-bot (turno e provedores).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';

export const erro = (status, m) => Object.assign(new Error(m), { status });
export function gravar(arq, conteudo) {
  fs.mkdirSync(path.dirname(arq), { recursive: true, mode: 0o700 });
  const t = `${arq}.${crypto.randomBytes(4).toString('hex')}.novo`;
  try { fs.writeFileSync(t, conteudo, { mode: 0o600 }); fs.renameSync(t, arq); } catch (e) { fs.rmSync(t, { force: true }); throw e; }
}
const ler = arq => { try { return fs.readFileSync(arq, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
export const lerJson = arq => { try { return JSON.parse(ler(arq)); } catch { return null; } };
/** O contrato aceita até 8 motores por módulo. */
export const MAX_MODELOS = 8;
const DE_INICIO = 3;

export function criarEscolha({ dir, env, porta, agente, home = os.homedir() }) {
  const ESCOLHA = path.join(dir, 'escolha.json'), PROVEDORES = path.join(dir, 'provedores.json');
  const valor = k => new RegExp(`^${k}=(.+)$`, 'm').exec(ler(env) ?? '')?.[1] ?? null;
  const gravarEnv = (chave, motor) => gravar(env, `${chave ? `${agente.variavel}=${chave}\n` : ''}MOTOR_KEY=${motor}\n`);
  const escolha = () => lerJson(ESCOLHA) ?? {}, mudar = o => gravar(ESCOLHA, JSON.stringify({ ...escolha(), ...o }));
  const motor = () => { let m = valor('MOTOR_KEY'); if (m === null) { m = crypto.randomBytes(32).toString('hex'); gravarEnv(valor(agente.variavel), m); } return m; };
  const chave = () => valor(agente.variavel), modo = () => (escolha().modo === 'chave' && chave() !== null ? 'chave' : 'conta');
  /** Os que vão para o chat: os marcados que ainda existem ou, antes da primeira escolha, os primeiros da lista. */
  const marcados = lista => { const m = escolha().modelos; return Array.isArray(m) ? lista.filter(x => m.includes(x.id)).slice(0, MAX_MODELOS) : lista.slice(0, DE_INICIO); };
  return {
    chave, modo, motor, marcados,
    usar(m) { if (m === 'chave' && chave() === null) throw erro(400, 'cole a chave primeiro'); mudar({ modo: m }); },
    guardarChave: k => gravarEnv(k, motor()),
    apagarChave() { mudar({ modo: 'conta' }); gravarEnv(null, motor()); },
    marcar(ids) { mudar({ modelos: ids }); },
    /** O que o backend lê a cada mensagem: vazio enquanto o agente não puder responder. Só grava se mudou. */
    publicar(lista) {
      const p = JSON.stringify(marcados(lista).map((m, i) => ({
        name: `${agente.id}-${m.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.replace(`${agente.id}-${agente.id}-`, `${agente.id}-`).slice(0, 41).replace(/-$/, ''), type: 'openai', base_url: `http://127.0.0.1:${porta}/v1`, model: m.id,
        rotulo: m.rotulo, description: `${agente.nome} com a conta ou a chave da própria pessoa`, key_env: 'MOTOR_KEY', reserva: false, priority: 200 + i, timeout_ms: 120000,
      })), null, 1);
      motor(); if (ler(PROVEDORES) !== p) gravar(PROVEDORES, p);
      const t = JSON.stringify({ produto: agente.produto, perfis: [] }), T = path.join(dir, 'turno.json'); if (ler(T) !== t) gravar(T, t);
    },
    publicados: () => (lerJson(PROVEDORES) ?? []).map(p => p.model),
    compartilhado: () => fs.existsSync(path.join(home, '.local', 'share', 'meu-bot', 'claude-global.json')),
  };
}
