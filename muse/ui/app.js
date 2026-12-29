const $ = id => document.getElementById(id);
let e = null, aba = null, trocando = false, ocupado = false, vigia = null;
const maiuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const novo = (tag, texto = '') => { const n = document.createElement(tag); n.textContent = texto; return n; };

async function api(rota, corpo) {
  let r, d;
  try { r = await fetch(`/api/${rota}`, corpo === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }); d = await r.json(); }
  catch { throw new Error('A página perdeu a conexão com a máquina. Tente de novo.'); }
  if (!r.ok) throw new Error(maiuscula(d.erro)); return d;
}
const mostrarErro = m => { $('erro').hidden = !m; $('erro').textContent = m || ''; };
const erroDoFundo = () => (e.instalacao.erro ? maiuscula(e.instalacao.erro) : aba !== 'chave' && e.login?.erro ? maiuscula(e.login.erro) : '');

function desenhar() {
  for (const b of document.querySelectorAll('button, input')) b.disabled = ocupado;
  if (e === null) { $('situacao').textContent = ocupado ? 'Conferindo…' : 'Sem resposta da máquina'; return; }
  aba ??= e.modo;
  const instalando = e.instalacao.rodando, pronta = !e.falta && !e.compartilhado;
  for (const r of document.querySelectorAll('[name="modo"]')) r.checked = r.value === aba;
  // Sem chave guardada, escolher "Chave de API" só abre o campo: continua valendo a conta até ela ser salva.
  const espera = pronta && aba !== e.modo;
  $('situacao').textContent = instalando ? 'Instalando, isso leva alguns minutos…' : ocupado ? 'Conferindo…' : espera ? 'Cole uma chave para começar a usar' : e.situacao;
  $('situacao').className = ocupado || espera || instalando ? '' : e.conectado ? 'ligado' : 'falta'; $('atualizar').hidden = instalando;
  $('modos').hidden = !pronta; $('sem-agente').hidden = !e.falta || instalando || e.compartilhado;
  $('linhas').hidden = espera || e.linhas.length === 0;
  $('linhas').replaceChildren(...e.linhas.flatMap(([k, v]) => [novo('dt', k), novo('dd', v)]));
  $('da-conta').hidden = !pronta || aba !== 'conta'; $('da-chave').hidden = !pronta || aba !== 'chave';
  const url = e.login?.url; $('login').hidden = !url; $('entrar').hidden = !!url; if (url) { $('abrir').href = url; $('codigo').textContent = e.login.codigo; }
  const comConta = e.modo === 'conta' && e.conectado; $('entrar').textContent = comConta ? 'Entrar com outra conta' : 'Entrar com a minha conta'; $('entrar').className = comConta ? 'leve' : '';
  $('guardada').hidden = !e.chaveFinal || trocando; $('form-chave').hidden = !!e.chaveFinal && !trocando; $('final').textContent = e.chaveFinal ?? '';
  $('aviso').hidden = !e.aviso; $('aviso').textContent = e.aviso ?? '';
  desenharModelos(espera);
  if (e.compartilhado) mostrarErro('Esta máquina é de um administrador, que cuida da conta do agente.');
  // Com o login aberto ou a instalação em andamento, a página acompanha: os dois terminam sozinhos.
  clearTimeout(vigia); if (url || instalando) vigia = setTimeout(acompanhar, 3000);
}
function desenharModelos(espera) {
  $('modelos').hidden = $('poderes').hidden = espera || e.modelos.length === 0; const n = e.modelos.filter(m => m.marcado).length;
  $('quantos').textContent = n === 0 ? 'Nenhum marcado: este agente não aparece no chat.' : `Os marcados aparecem no menu de modelos do chat. Até ${e.maxModelos}.`;
  if (e.modelos.map(m => m.id).join() !== [...$('lista').querySelectorAll('input')].map(i => i.value).join()) $('lista').replaceChildren(...e.modelos.map(m => { const l = novo('label'), i = novo('input'); i.type = 'checkbox'; i.value = m.id; l.append(i, m.rotulo); return l; }));
  for (const i of $('lista').querySelectorAll('input')) { i.checked = e.modelos.find(m => m.id === i.value).marcado; i.disabled = ocupado || (!i.checked && n >= e.maxModelos); }
}
async function acompanhar() {
  if (!ocupado) { try { const n = await api('estado'); if (!ocupado) { e = n; if (erroDoFundo()) mostrarErro(erroDoFundo()); } } catch { /* tenta na próxima */ } }
  desenhar();
}
async function agir(f, foco) {
  if (ocupado) return; ocupado = true; mostrarErro(''); desenhar(); let m = '';
  try { await f(); } catch (x) { m = x.message; }
  try { e = await api('estado'); m ||= erroDoFundo(); } catch (x) { m ||= x.message; }
  ocupado = false; mostrarErro(m); desenhar(); (typeof foco === 'function' ? foco() : foco ? $(foco) : null)?.focus();
}
$('modos').addEventListener('change', async ev => {
  const m = ev.target.value; aba = m; trocando = false; mostrarErro('');
  if (!e || m === e.modo || (m === 'chave' && !e.chaveFinal)) return desenhar();
  await agir(async () => { try { await api('usar', { modo: m }); } catch (x) { aba = null; throw x; } }, () => document.querySelector('[name="modo"]:checked'));
});
$('lista').addEventListener('change', ev => {
  const id = ev.target.value, ids = [...$('lista').querySelectorAll('input:checked')].map(i => i.value);
  agir(() => api('modelos', { modelos: ids }), () => [...$('lista').querySelectorAll('input')].find(i => i.value === id));
});
$('atualizar').addEventListener('click', () => agir(() => api('conferir', {}), 'atualizar'));
$('instalar').addEventListener('click', () => agir(() => api('instalar', {})));
$('entrar').addEventListener('click', () => agir(() => api('entrar', {}), 'abrir'));
$('cancelar').addEventListener('click', () => agir(() => api('cancelar', {}), 'entrar'));
$('form-chave').addEventListener('submit', ev => { ev.preventDefault(); const chave = $('chave').value; agir(async () => { await api('salvar', { chave }); $('chave').value = ''; trocando = false; }); });
$('trocar').addEventListener('click', () => { trocando = true; desenhar(); $('chave').focus(); });
$('apagar').addEventListener('click', () => {
  const b = $('apagar'); if (b.dataset.certeza) return agir(async () => { await api('apagar', {}); aba = 'conta'; });
  b.dataset.certeza = '1'; b.textContent = 'Apagar e voltar à conta?';
  b.addEventListener('blur', () => { delete b.dataset.certeza; b.textContent = 'Apagar'; }, { once: true });
});
agir(async () => {});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('chave').value) agir(async () => {}); });
