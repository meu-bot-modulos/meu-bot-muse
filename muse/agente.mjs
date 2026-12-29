// Tudo o que é próprio do Muse Code. Os outros arquivos do módulo são os mesmos no módulo do Codex.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { rodar } from './processo.mjs';
import { erro, lerJson } from './escolha.mjs';

const DADOS = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'muse');
/** O `muse` se atualiza sozinho ao abrir. Nas perguntas rápidas da página, não: baixar centenas de MB estouraria o prazo. */
const SEM_ATUALIZAR = { MUSE_UPDATE_INTERVAL_SECONDS: '999999999' };
/** Um arquivo por catálogo, com nome interno do Muse: vale o mais recente. */
function catalogo() {
  try { const d = path.join(DADOS, 'model-catalog'), f = fs.readdirSync(d).filter(x => /^[^.].*\.json$/.test(x)).map(x => path.join(d, x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]; const r = lerJson(f)?.rows; return Array.isArray(r) ? r : []; } catch { return []; }
}
const nomeBonito = id => id.split('-').map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
const temBwrap = () => (process.env.PATH ?? '').split(':').some(d => fs.existsSync(path.join(d, 'bwrap')));
/** Sem a lista da Meta, o módulo oferece um só: o modelo que o próprio Muse escolher. */
const PADRAO = { id: 'padrao', rotulo: 'Muse Code' };

export const agente = {
  id: 'muse', nome: 'Muse Code', produto: 'meu-bot-muse', comando: 'muse', variavel: 'META_API_KEY',
  // O instalador oficial, baixado inteiro antes de rodar e sem mexer nos arquivos do terminal da pessoa.
  instalar: { cmd: 'sh', args: ['-c', 't=$(mktemp -d) && trap \'rm -rf "$t"\' EXIT && curl -fsSL --proto "=https" --max-time 120 https://dev.meta.ai/install.sh -o "$t/instalar.sh" && bash "$t/instalar.sh"'], env: { MUSE_NO_MODIFY_PATH: '1' }, falta: 'falta o sh nesta máquina' },
  login: { args: ['login'], url: /https:\/\/auth\.meta\.com\/\S+/, codigo: /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/, prazo: 15 },

  /** O login fica no Acesso às Chaves (Mac) ou num arquivo do Muse; quem sabe se ele existe é o próprio Muse. */
  async consultar() {
    const [v, u] = await Promise.all([rodar(this.comando, ['--version'], { env: SEM_ATUALIZAR }), rodar(this.comando, ['usage'], { env: SEM_ATUALIZAR })]);
    const conectado = u.codigo !== null && !/not logged in|missing meta credentials/i.test(`${u.s}\n${u.e}`);
    return { falta: v.falta, versao: /\d+\.\d+\.\d+/.exec(v.s)?.[0] ?? null, conectado, linhas: conectado ? [['Entrada', 'Conta da Meta']] : [],
      aviso: process.platform === 'linux' && !v.falta && !temBwrap() ? 'Falta o bubblewrap nesta máquina. Sem ele o Muse Code conversa, mas não roda comandos. Peça a quem cuida da máquina para instalar o pacote “bubblewrap”.' : null };
  },
  /** `--list-models` atualiza o catálogo que o Muse guarda, e é dele que saem os nomes e quais a conta pode usar. */
  async modelos({ chave }) {
    const { s, codigo } = await rodar(this.comando, ['exec', ...(chave ? ['--api-key-stdin'] : []), '--list-models'], { env: SEM_ATUALIZAR, entrada: chave ?? '' });
    const vistos = codigo === 0 ? s.split('\n').map(l => /^\s*([a-z][a-z0-9]*(?:[-.][a-z0-9]+)+)(?:\s|$)/.exec(l)?.[1]).filter(Boolean) : [], linhas = catalogo();
    const deles = linhas.filter(r => (vistos.length ? vistos.includes(r.model_id) : r.visibility !== 'hidden') && /^[\w.:-]{1,80}$/.test(r.model_id)).sort((a, b) => Number(b.is_default) - Number(a.is_default) || (a.display_order ?? 99) - (b.display_order ?? 99))
      .map(r => ({ id: r.model_id, rotulo: r.display_label && r.display_label !== r.model_id ? String(r.display_label) : nomeBonito(r.model_id) }));
    const lista = deles.length ? deles : vistos.map(id => ({ id, rotulo: nomeBonito(id) })); return lista.length ? lista : [PADRAO];
  },
  formatoDaChave: k => (/^sk-/.test(k) ? 'esta chave é de outra empresa; aqui vai a da Meta' : /^[\w.|:=+/-]{16,600}$/.test(k) ? null : 'isto não parece uma chave da Meta'),
  /** Quem confere é o próprio Muse, ao pedir a lista de modelos; não gasta nada. */
  async conferirChave(chave) {
    const r = await rodar(this.comando, ['exec', '--api-key-stdin', '--list-models'], { env: SEM_ATUALIZAR, entrada: chave }), t = `${r.s}\n${r.e}`;
    if (r.falta) throw erro(409, 'instale o Muse Code primeiro');
    if (/was rejected|authentication failed|unauthorized/i.test(t)) throw erro(400, 'a Meta recusou esta chave');
    if (r.codigo !== 0 && !/no default model available/i.test(t)) throw erro(502, 'não consegui conferir a chave com a Meta agora; tente de novo');
  },

  /**
   * Uma mensagem. O sandbox fica ligado: grava só na pasta de trabalho e a rede dos comandos passa pelo filtro do Muse.
   * O id da sessão é nosso. O pedido vai por arquivo e a chave pela entrada, longe da linha de comando e dos comandos dele.
   */
  turno({ modelo, sessao, prompt, chave, dir }) {
    const id = sessao ?? crypto.randomUUID(), t = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-')), f = path.join(t, 'pedido.txt'); fs.writeFileSync(f, prompt, { mode: 0o600 });
    const args = ['exec', '--json', '--session-id', id, ...(modelo === PADRAO.id ? [] : ['--model', modelo]), '--workspace', dir, '--approval-mode', 'never', '--contributor-mode', 'off', '--disable-reminders', '--prompt-file', f];
    return { args: chave ? [...args, '--api-key-stdin'] : args, entrada: chave ?? '', env: {}, sessao: id, limpar: () => fs.rmSync(t, { recursive: true, force: true }) };
  },
  /** Com um id que não conhece, o Muse abre uma conversa vazia sem avisar: é preciso olhar antes. */
  temSessao(id) {
    let ds = [path.join(DADOS, 'sessions')]; const abre = d => { try { return fs.readdirSync(d).filter(x => /^\d+$/.test(x)).map(x => path.join(d, x)); } catch { return []; } };
    for (let i = 0; i < 3; i++) ds = ds.flatMap(abre); return ds.some(d => fs.existsSync(path.join(d, id)));
  },
  /** Uma linha do `--json` → { texto, agiu, fim, erro }. O texto chega aos poucos. */
  ler(ev) {
    const p = ev.payload ?? {}, tipo = String(ev.payload_type ?? '');
    if (tipo === 'run.output.delta') return { texto: String(p.text ?? '') };
    if (tipo === 'task.lifecycle.proposed' && /^tool\./.test(p.event?.task_kind ?? '')) return { agiu: true };
    if (/^run\.terminal\./.test(tipo)) return p.terminal === 'completed' ? { fim: true } : { erro: String((typeof p.reason === 'object' ? p.reason?.message : p.reason) || 'erro sem detalhes') };
    return {};
  },
  semLogin: t => /not logged in|missing meta credentials|authentication failed|was rejected|\b401\b|unauthorized/i.test(t),
};
