// Os processos da CLI do agente: uma pergunta rápida, a instalação, o login e a parada de quem ficou rodando.
import { spawn } from 'node:child_process'; import os from 'node:os'; import { erro } from './escolha.mjs';

const semCor = s => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '\n');
/** Sem os segredos do módulo nem chave de agente herdada de quem o ligou: a pessoa escolheu conta ou chave na página. */
const ambiente = extra => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(MODULO_|PORTA)|_API_KEY$|COMPAT_KEY$/.test(k))), ...extra });
const vivos = new Set();
/** Cada um no seu grupo: parar leva junto os comandos que o agente abriu. */
export function abrir(cmd, args, { env = {}, cwd = os.homedir() } = {}) {
  const c = spawn(cmd, args, { cwd, env: ambiente(env), stdio: ['pipe', 'pipe', 'pipe'], detached: true });
  vivos.add(c); c.on('error', () => vivos.delete(c)); c.on('close', () => vivos.delete(c)); c.stdin.on('error', () => {}); return c;
}
const sinal = (c, s) => { try { process.kill(-c.pid, s); } catch { /* já saiu */ } };
export function encerrar(c) { if (!c.pid || !vivos.has(c)) return; sinal(c, 'SIGTERM'); setTimeout(() => { if (vivos.has(c)) sinal(c, 'SIGKILL'); }, 4000).unref(); }
export const encerrarTodos = () => { for (const c of vivos) if (c.pid) sinal(c, 'SIGTERM'); };

export const rodar = (cmd, args, { prazo = 25_000, env, entrada = '' } = {}) => new Promise(ok => {
  const c = abrir(cmd, args, { env }); let s = '', e = '', acabou = false; const t = setTimeout(() => sinal(c, 'SIGKILL'), prazo);
  const fim = r => { if (acabou) return; acabou = true; clearTimeout(t); ok({ s, e: semCor(e), ...r }); };
  c.stdin.end(entrada); c.stdout.setEncoding('utf8').on('data', d => { s += d; }); c.stderr.setEncoding('utf8').on('data', d => { e = (e + d).slice(-20_000); });
  c.on('error', x => fim({ falta: x.code === 'ENOENT', codigo: null })); c.on('close', codigo => fim({ falta: false, codigo }));
});

/** A instalação da CLI, uma por vez e só por clique da pessoa. */
export function criarInstalacao({ cmd, args, env, falta }) {
  let rodando = false, falha = null;
  return {
    estado: () => ({ rodando, erro: falha }),
    iniciar(aoTerminar) {
      if (rodando) return; rodando = true; falha = null;
      rodar(cmd, args, { prazo: 1_200_000, env }).then(r => {
        rodando = false; if (r.codigo === 0) return aoTerminar();
        console.log('instalação falhou:', r.e.slice(-1500)); falha = r.falta ? falta : 'a instalação não terminou; confira a internet e o espaço em disco e tente de novo';
      });
    },
  };
}

/** Um login por vez, com link e código para digitar no site. `estado()` = null | { url, codigo } | { erro }. */
export function criarLogin({ comando, nome, login }) {
  let atual = null, falha = null;
  const parar = () => { const a = atual; atual = null; if (a) { clearTimeout(a.t); encerrar(a.c); } };
  return {
    estado: () => (atual?.url ? { url: atual.url, codigo: atual.codigo } : falha ? { erro: falha } : null),
    parar: () => { parar(); falha = null; },
    iniciar: () => new Promise((ok, nao) => {
      parar(); falha = null;
      const eu = { c: abrir(comando, login.args), url: null, codigo: null, t: null }; atual = eu; let s = '';
      eu.t = setTimeout(() => { if (atual === eu) { parar(); falha = 'o código venceu; comece de novo'; } }, login.prazo * 60_000);
      const cedo = setTimeout(() => { if (atual === eu) parar(); nao(erro(504, `o ${nome} não abriu o login; tente de novo`)); }, 30_000);
      const le = d => {
        s = (s + semCor(String(d))).slice(-20_000); if (eu.url) return; const u = login.url.exec(s); if (!u) return;
        // O código pode estar também dentro do link: vale o que vem fora dele. A linha seguinte garante que o link chegou inteiro.
        const c = /\s/.test(s.slice(u.index + u[0].length)) ? login.codigo.exec(s.replaceAll(u[0], ' ')) : null;
        if (c) { eu.url = u[0]; eu.codigo = c[0]; clearTimeout(cedo); ok(); }
      };
      eu.c.stdout.on('data', le); eu.c.stderr.on('data', le);
      eu.c.on('error', () => { clearTimeout(cedo); if (atual === eu) parar(); nao(erro(404, `não achei o ${nome} nesta máquina`)); });
      eu.c.on('close', codigo => {
        clearTimeout(cedo); clearTimeout(eu.t); if (atual !== eu) return; atual = null;
        if (codigo !== 0) falha = 'o login não terminou; tente de novo';
        if (!eu.url) (codigo === 0 ? ok() : nao(erro(502, `o ${nome} não abriu o login; tente de novo`)));
      });
    }),
  };
}
