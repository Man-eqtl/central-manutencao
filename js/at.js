/* =====================================================================
   Central de Manutenção — Manutenção AT: bancos reguladores
   Três frentes (comissionar, blindar, repor). Cada etapa da frente é uma ação
   com responsável e prazo; o banco fica na primeira etapa ainda não feita.
   Visões: visão geral, quadro, tabela, cronograma, responsáveis e mapa.
   ===================================================================== */
'use strict';

const AT = { info: null, dados: [], visao: 'geral', frente: '', atalho: '', base: '', resp: '', prio: '', mais: new Set(), q: '', sel: null, aberta: null, ordem: ['', 1], sortables: [], verResp: 'atual' };
const AT_VISOES = [['geral', 'Visão geral', 'layout-dashboard'], ['quadro', 'Quadro', 'layout-kanban'], ['tabela', 'Tabela', 'table'], ['crono', 'Cronograma', 'timeline'], ['resp', 'Responsáveis', 'users'], ['reprog', 'Reprogramações', 'calendar-repeat'], ['mapa', 'Mapa', 'map-2']];
const AT_FR = { comissionar: { ic: 'plug-connected' }, blindar: { ic: 'shield-bolt' }, repor: { ic: 'replace' } };
const AT_ATALHOS = [['atrasados', 'Atrasados', 'clock-exclamation', 'bad'], ['semresp', 'Sem responsável', 'user-exclamation', 'warn'], ['si', 'SI em andamento', 'calendar-bolt', 'info'], ['impedidos', 'Com impedimento', 'barrier-block', 'warn'], ['reprog', 'Reprogramados', 'calendar-repeat', 'warn'], ['concluidos', 'Concluídos', 'circle-check', 'ok']];

/* ---------- preferências deste navegador ---------- */
const atLer = (k, p) => { try { return localStorage.getItem('central:at:' + k) || p; } catch { return p; } };
const atGuardar = (k, v) => { try { localStorage.setItem('central:at:' + k, v); } catch { /* sem armazenamento */ } };
function atTema(t) {
  if (t) atGuardar('tema', t);
  document.body.dataset.at = atLer('tema', 'claro');
  $$('.at-tema [data-tema]').forEach((b) => { const on = b.dataset.tema === document.body.dataset.at; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
// o tema e a tela cheia valem só aqui: saiu do módulo, a Central volta ao normal
window.addEventListener('hashchange', () => { if (!/^#\/?at(\/|\?|$)/.test(location.hash)) { document.body.classList.remove('at-on'); delete document.body.dataset.at; } });

/* ---------- regras ---------- */
const atEtapas = (f) => AT.info.etapas.filter((e) => e.frente === f);
const atFrente = (f) => AT.info.frentes.find((x) => x.id === f)?.nome || f;
const atAtual = (r) => r.acoes.find((a) => a.etapa_id && a.etapa_id === r.etapa_id) || null;
const atDoFluxo = (r) => r.acoes.filter((a) => a.etapa_id);
const atEdita = (r) => ['editar', 'admin'].includes(AT.info.nivel) && (!AT.info.bases || AT.info.bases.includes(r.base));
const atPodeCriar = () => ['editar', 'admin'].includes(AT.info.nivel);
const atSoDia = (s) => /T00:00/.test(s || '');
const atDt = (s) => (s ? new Date(s) : null);
const atFim = (r) => { const d = atDt(r.si_fim); if (d && atSoDia(r.si_fim)) d.setHours(23, 59); return d; };
const atSIVencida = (r) => !!r.si_fim && atFim(r) < new Date();
const atEmSI = (r) => !r.concluido_em && r.si_inicio && atDt(r.si_inicio) <= new Date() && (!r.si_fim || atFim(r) >= new Date());
const atVencida = (a) => !a.feito && a.prazo && a.prazo < AT.info.hoje;
const atAtrasado = (r) => !r.concluido_em && (atSIVencida(r) || r.acoes.some(atVencida));
const atSemResp = (r) => !r.concluido_em && !atAtual(r)?.responsavel;
const atNomes = (t) => String(t || '').split(/\s*(?:,|\/|;|\se\s)\s*/i).map((x) => x.trim()).filter(Boolean);
const atQuando = (s, hora = true) => (s ? diaMes(s) + (hora && !atSoDia(s) ? ' ' + s.slice(11, 16) : '') : '');
const atJanela = (r) => (r.si_inicio || r.si_fim ? `${atQuando(r.si_inicio, false) || '?'} a ${atQuando(r.si_fim, false) || '?'}` : '');
const atDias = (de, ate) => Math.round((new Date(ate.slice(0, 10) + 'T12:00') - new Date(de.slice(0, 10) + 'T12:00')) / 864e5);
const atPl = (n, um, varios) => `${fmtN(n)} ${n === 1 ? um : varios}`;
function atMotivo(r) {
  if (r.concluido_em) return null;
  if (r.impedimento) return ['warn', 'barrier-block', r.impedimento];
  const v = r.acoes.filter(atVencida).sort((a, b) => (a.prazo < b.prazo ? -1 : 1))[0];
  if (v) return ['bad', 'clock-exclamation', `${v.titulo}: venceu ${diaMes(v.prazo)}`];
  if (atSIVencida(r)) return ['bad', 'clock-exclamation', `SI terminou ${atQuando(r.si_fim, false)} e o banco não foi concluído`];
  if (atSemResp(r)) return ['warn', 'user-exclamation', `${atAtual(r)?.titulo || 'Etapa'}: sem responsável`];
  return null;
}
const atPassa = (r, x) => (x === 'atrasados' ? atAtrasado(r) : x === 'semresp' ? atSemResp(r) : x === 'si' ? atEmSI(r) : x === 'impedidos' ? !r.concluido_em && !!r.impedimento : x === 'concluidos' ? !!r.concluido_em : x === 'reprog' ? !!r.reprog?.length : true);
function atLista({ semAtalho = false, semFrente = false } = {}) {
  const q = norm(AT.q);
  return AT.dados.filter((r) => (semFrente || !AT.frente || r.frente === AT.frente) && (!AT.base || (r.base || '—') === AT.base)
    && (!AT.resp || r.acoes.some((a) => !a.feito && atNomes(a.responsavel).includes(AT.resp)))
    && (!AT.prio || r.prioridade === AT.prio)
    && (semAtalho || atPassa(r, AT.atalho))
    && (!q || norm([r.plaqueta, r.alimentador, r.cidade, r.base, r.servico, r.si, r.si_status, r.nota, r.equipe].join(' ')).includes(q)));
}
const atPessoas = () => [...new Set([...AT.dados.flatMap((r) => [r.equipe, ...r.acoes.map((a) => a.responsavel)]), ...AT.info.etapas.map((e) => e.responsavel)].flatMap(atNomes))].sort((a, b) => a.localeCompare(b, 'pt'));

// prioridade da planilha de blindagem: quanto mais perto de furto, mais cedo
const AT_PRIO = ['Furtado', 'Alta', 'Média', 'Baixa']; const AT_PRIO_CLS = { Furtado: 'bad', Alta: 'warn', Média: 'info', Baixa: '' };
const atPeso = (r) => { const i = AT_PRIO.indexOf(r.prioridade); return (i < 0 ? 9 : i) * 1e4 + Number(r.km_furto ?? 9e3); };
const atKm = (r) => (r.km_furto == null ? '' : Number(r.km_furto).toLocaleString('pt-BR', { minimumFractionDigits: 1 }) + ' km');
const atTagPrio = (r) => (r.prioridade && r.prioridade !== 'Furtado' ? atTag(AT_PRIO_CLS[r.prioridade] || '', 'flag', r.prioridade, atKm(r) ? `${atKm(r)} do furto mais próximo` : '') : '');
const AT_MOTIVOS = ['Falta de equipe', 'Falta de material', 'Acesso/condição de campo', 'Clima', 'Outra demanda prioritária', 'SI não aprovada', 'Outro'];
const atOpMotivo = (v = '') => `<option value="">Escolha o motivo</option>${[...new Set([...AT_MOTIVOS, v].filter(Boolean))].map((m) => `<option ${m === v ? 'selected' : ''}>${esc(m)}</option>`).join('')}<option value="#correcao">Foi só correção (não conta)</option>`;

/* ---------- pedaços ---------- */
function atAvatares(t, vazioTxt = 'Sem responsável') {
  const n = atNomes(t);
  if (!n.length) return `<span class="at-av nada" title="${vazioTxt}">${ic('user-plus')}</span>`;
  return `<span class="at-avs" title="${esc(n.join(', '))}">${n.slice(0, 3).map((x) => `<span class="at-av c${[...x].reduce((s, c) => s + c.charCodeAt(0), 0) % 6}">${esc(iniciais(x))}</span>`).join('')}${n.length > 3 ? `<span class="at-av">+${n.length - 3}</span>` : ''}</span>`;
}
const atTag = (cls, icone, txt, tit = '') => `<span class="at-tag ${cls}"${tit ? ` title="${esc(tit)}"` : ''}>${icone ? ic(icone) : ''}${esc(txt)}</span>`;
const atTagFr = (f) => `<span class="at-tag fr f-${esc(f)}">${ic(AT_FR[f]?.ic || 'bolt')}${esc(atFrente(f))}</span>`;
function atPassos(r) {
  const ac = atDoFluxo(r); const n = ac.filter((a) => a.feito).length;
  return `<span class="at-passos f-${esc(r.frente)}" title="${n} de ${ac.length} etapas feitas"><span class="tr">${ac.map((a) => `<i class="${a.feito ? 'ok' : a.etapa_id === r.etapa_id ? 'agora' : ''}"></i>`).join('')}</span><b>${n}/${ac.length}</b></span>`;
}
function atTagPrazo(a) {
  if (!a?.prazo) return '';
  if (a.feito) return '';
  const d = atDias(AT.info.hoje, a.prazo);
  return atTag(d < 0 ? 'bad' : d <= 2 ? 'warn' : '', 'calendar-due', d < 0 ? `Venceu ${diaMes(a.prazo)}` : d === 0 ? 'Vence hoje' : `Até ${diaMes(a.prazo)}`);
}
function atTagSI(r) {
  if (!r.si) return '';
  const cls = r.concluido_em ? '' : atSIVencida(r) ? 'bad' : atEmSI(r) ? 'info' : '';
  return atTag(cls, 'calendar-bolt', `SI ${r.si}${atJanela(r) ? ' · ' + atJanela(r) : ''}`, r.si_status || '');
}
const atVazio = (txt, botao = '') => `<div class="at-vazio">${ic('circuit-changeover')}<p>${esc(txt)}</p>${botao}</div>`;
const atBtNovo = (f = '') => (atPodeCriar() ? `<button class="at-btn" data-novo="${f}">${ic('plus')} Adicionar banco</button>` : '');

/* ---------- entrada ---------- */
async function atCarregar() {
  const [i, d] = await Promise.all([sb.rpc('at_info'), sb.rpc('at_dados')]);
  const e = i.error || d.error;
  if (e) throw /at_info|at_dados|does not exist|schema cache/i.test(e.message) ? new Error('Falta rodar o 15_manutencao_at.sql no Supabase.') : e;
  if (!i.data) throw new Error('Você ainda não tem acesso aos bancos reguladores. Peça pela tela inicial.');
  AT.info = i.data; AT.dados = (d.data || []).map((x) => x.at_dados || x);
  if (AT.sel && !AT.dados.some((r) => r.id === AT.sel)) AT.sel = null;
}

Rotas.at = async function reguladores(alvo) {
  trilha(['Manutenção AT', 'Bancos reguladores']);
  AT.visao = AT_VISOES.some((v) => v[0] === atLer('visao', '')) ? atLer('visao', '') : 'geral';
  try { await Promise.all([atCarregar(), carregarSortable().catch(() => {})]); } catch (e) { document.body.classList.remove('at-on'); throw e; }
  if (App.rota !== 'at') return;
  document.body.classList.add('at-on');
  alvo.innerHTML = `<div class="at">
    <aside class="at-lado" id="at-lado"></aside>
    <section class="at-centro">
      <header class="at-cab" id="at-cab"></header>
      <div class="at-filtros" id="at-filtros"></div>
      <div class="at-meio"><div class="at-corpo" id="at-corpo"></div><aside class="at-painel" id="at-painel" aria-label="Detalhe do banco"></aside></div>
    </section><datalist id="at-pessoas"></datalist></div>`;
  atTema(); atLigar(alvo.firstElementChild); atDesenhar();
};

function atDesenhar() { atLado(); atCab(); atFiltros(); atCorpo(); atPainel(); $('#at-pessoas').innerHTML = atPessoas().map((p) => `<option value="${esc(p)}">`).join(''); }

function atLado() {
  const abertos = AT.dados.filter((r) => !r.concluido_em);
  const item = (on, attr, icone, nome, n, cls = '') => `<button class="at-nav ${on ? 'on' : ''} ${cls}" ${attr} ${on ? 'aria-current="true"' : ''}>${ic(icone)}<span>${esc(nome)}</span>${n == null ? '' : `<em>${fmtN(n)}</em>`}</button>`;
  $('#at-lado').innerHTML = `
    <div class="at-id"><span class="selo">${ic('circuit-changeover')}</span><div><b>Bancos reguladores</b><small>Manutenção AT</small></div></div>
    <div class="at-grupo"><h4>Frentes</h4>
      ${item(!AT.frente, 'data-frente=""', 'stack-2', 'Todas', abertos.length)}
      ${AT.info.frentes.map((f) => item(AT.frente === f.id, `data-frente="${esc(f.id)}"`, AT_FR[f.id]?.ic || 'bolt', f.nome, abertos.filter((r) => r.frente === f.id).length, 'f-' + f.id)).join('')}</div>
    <div class="at-grupo"><h4>Atalhos</h4>
      ${AT_ATALHOS.map(([id, nome, icone, cls]) => item(AT.atalho === id, `data-atalho="${id}"`, icone, nome, AT.dados.filter((r) => (!AT.frente || r.frente === AT.frente) && atPassa(r, id)).length, 'k-' + cls)).join('')}</div>
    <div class="at-pe">
      ${AT.info.nivel === 'admin' ? `<button class="at-nav" data-config>${ic('adjustments-horizontal')}<span>Etapas e responsáveis</span></button>` : ''}
      <div class="at-tema" role="group" aria-label="Tema"><button data-tema="claro">${ic('sun')} Claro</button><button data-tema="escuro">${ic('moon')} Escuro</button></div>
    </div>`;
  atTema();
}

function atCab() {
  $('#at-cab').innerHTML = `<div class="at-tit"><h1>${esc(AT.frente ? atFrente(AT.frente) : 'Todas as frentes')}</h1></div>
    <div class="at-seg" role="tablist">${AT_VISOES.map(([id, nome, icone]) => `<button role="tab" aria-selected="${AT.visao === id}" class="${AT.visao === id ? 'on' : ''}" data-visao="${id}" title="${nome}">${ic(icone)}<span>${nome}</span></button>`).join('')}</div>
    ${atPodeCriar() ? `<div class="at-acoes"><button class="at-btn" data-colar>${ic('file-upload')}<span>Subir planilha</span></button><button class="at-btn ouro" data-novo="">${ic('plus')} Novo banco</button></div>` : ''}`;
}

function atFiltros() {
  const todos = atLista({ semAtalho: true }); const ab = todos.filter((r) => !r.concluido_em); const atr = ab.filter(atAtrasado).length;
  const bases = [...new Set(AT.dados.map((r) => r.base || '—'))].sort();
  $('#at-filtros').innerHTML = `<label class="at-busca">${ic('search')}<input id="at-q" type="search" placeholder="Plaqueta, alimentador, cidade ou SI" value="${esc(AT.q)}" aria-label="Buscar"></label>
    <select id="at-base" class="at-sel" aria-label="Base"><option value="">Todas as bases</option>${bases.map((b) => `<option ${AT.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
    <select id="at-resp" class="at-sel" aria-label="Responsável"><option value="">Todos os responsáveis</option>${atPessoas().map((b) => `<option ${AT.resp === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>
    ${AT.dados.some((r) => r.prioridade) ? `<select id="at-prio" class="at-sel" aria-label="Prioridade"><option value="">Todas as prioridades</option>${AT_PRIO.map((b) => `<option ${AT.prio === b ? 'selected' : ''}>${b}</option>`).join('')}</select>` : ''}
    ${AT.atalho ? `<button class="at-chip" data-atalho="${esc(AT.atalho)}" title="Tirar o filtro">${esc(AT_ATALHOS.find((x) => x[0] === AT.atalho)[1])} ${ic('x')}</button>` : ''}
    <div class="at-nums"><span>Em andamento <b>${ab.length}</b></span><span class="${atr ? 'bad' : ''}">Atrasados <b>${atr}</b></span><span class="ok">Concluídos <b>${todos.length - ab.length}</b></span></div>`;
}

function atCorpo() {
  AT.sortables.forEach((s) => s.destroy()); AT.sortables = [];
  const c = $('#at-corpo'); c.className = 'at-corpo v-' + AT.visao;
  if (!AT.dados.length) { c.innerHTML = atVazio('Nenhum banco regulador cadastrado ainda.', atBtNovo()); return; }
  ({ geral: atGeral, quadro: atQuadro, tabela: atTabela, crono: atCrono, resp: atResp, reprog: atReprog, mapa: atMapa })[AT.visao](c);
  atMarcar();
}
const atMarcar = () => $$('[data-id]', $('#at-corpo')).forEach((x) => x.classList.toggle('sel', Number(x.dataset.id) === AT.sel));

/* ---------- visão geral ---------- */
function atGeral(c) {
  const l = atLista(); const ab = l.filter((r) => !r.concluido_em);
  const frs = AT.info.frentes.filter((f) => !AT.frente || f.id === AT.frente);
  const linha = (r, dir) => `<button class="at-linha" data-id="${r.id}"><span class="cod">${esc(r.plaqueta)}</span><span class="tx"><b>${esc(r.cidade || 'Sem cidade')}</b>${dir}</span></button>`;
  const aten = ab.map((r) => [r, atMotivo(r)]).filter((x) => x[1]).sort((a, b) => (a[1][0] === b[1][0] ? atPeso(a[0]) - atPeso(b[0]) : a[1][0] === 'bad' ? -1 : 1));
  const sis = ab.filter((r) => r.si_inicio || r.si_fim).sort((a, b) => String(a.si_inicio || a.si_fim).localeCompare(String(b.si_inicio || b.si_fim)));
  const carga = new Map();
  ab.forEach((r) => r.acoes.filter((a) => !a.feito).forEach((a) => (atNomes(a.responsavel).length ? atNomes(a.responsavel) : ['']).forEach((n) => {
    const x = carga.get(n) || { t: 0, v: 0 }; x.t++; if (atVencida(a)) x.v++; carga.set(n, x); })));
  const cg = [...carga].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1].t - a[1].t)); const mx = Math.max(1, ...cg.map((x) => x[1].t));
  c.innerHTML = `<div class="at-frs n${frs.length}">${frs.map((f) => {
    const da = l.filter((r) => r.frente === f.id); const a = da.filter((r) => !r.concluido_em); const et = atEtapas(f.id);
    const m = Math.max(1, da.length);
    return `<section class="at-card fre f-${esc(f.id)}"><header><span class="bola">${ic(AT_FR[f.id]?.ic || 'bolt')}</span><h3>${esc(f.nome)}</h3>
      <div class="gr"><b>${a.length}</b><small>em andamento</small></div></header>
      ${da.length ? `<ul class="at-funil">${et.map((e) => { const n = a.filter((r) => r.etapa_id === e.id).length; return `<li class="${n ? '' : 'zero'}"><span>${esc(e.nome)}</span><i style="--w:${(100 * n) / m}%"></i><b>${n}</b></li>`; }).join('')}
        <li class="fim ${da.length - a.length ? '' : 'zero'}"><span>Concluído</span><i style="--w:${(100 * (da.length - a.length)) / m}%"></i><b>${da.length - a.length}</b></li></ul>
        <button class="at-link" data-abrir="${esc(f.id)}">Abrir o quadro ${ic('arrow-right')}</button>`
      : atVazio(AT.dados.some((r) => r.frente === f.id) ? 'Nenhum banco com esse filtro.' : 'Nenhum banco nesta frente.', atBtNovo(f.id))}</section>`; }).join('')}</div>
    ${atBlindagem(l)}<div class="at-tres">
      <section class="at-card"><h3>Precisa de atenção <em>${aten.length}</em></h3><div class="at-rol">${aten.map(([r, m]) => linha(r, `<small class="${m[0]}">${esc(m[2])}</small>`)).join('') || '<p class="at-nada">Nada atrasado, travado ou sem responsável.</p>'}</div></section>
      <section class="at-card"><h3>SIs com data <em>${sis.length}</em></h3><div class="at-rol">${sis.map((r) => {
        const d = r.si_inicio ? atDias(AT.info.hoje, r.si_inicio) : 0;
        const q = atSIVencida(r) ? '<small class="bad">Janela encerrada</small>' : atEmSI(r) ? `<small class="info">Em andamento, até ${atQuando(r.si_fim)}</small>` : `<small>${d === 1 ? 'Começa amanhã' : d > 1 ? `Começa em ${d} dias` : 'Hoje'}, ${atQuando(r.si_inicio)}</small>`;
        return linha(r, `${q}${r.si ? `<small>SI ${esc(r.si)}${r.si_status ? ' · ' + esc(r.si_status) : ''}</small>` : ''}`); }).join('') || '<p class="at-nada">Nenhuma SI com data.</p>'}</div></section>
      <section class="at-card"><h3>Ações em aberto por responsável</h3><ul class="at-carga">${cg.map(([n, x]) => `<li ${n ? `data-pessoa="${esc(n)}" tabindex="0" role="button"` : ''}>${atAvatares(n)}<span>${esc(n || 'Sem responsável')}${x.v ? `<small class="bad">${atPl(x.v, 'vencida', 'vencidas')}</small>` : ''}</span><i class="${n ? '' : 'nada'}" style="--w:${(100 * x.t) / mx}%"></i><b>${x.t}</b></li>`).join('') || '<p class="at-nada">Nenhuma ação em aberto.</p>'}</ul></section>
    </div>`;
}

// por prioridade: quanto já foi blindado, quanto tem data e quanto falta programar
function atBlindagem(l) {
  const b = l.filter((r) => r.frente === 'blindar' && r.prioridade && r.prioridade !== 'Furtado'); if (!b.length) return '';
  const lin = AT_PRIO.slice(1).map((p) => { const d = b.filter((r) => r.prioridade === p); const ok = d.filter((r) => r.concluido_em).length; const pr = d.filter((r) => !r.concluido_em && (r.si_fim || r.si_inicio)).length; return [p, d.length, ok, pr, d.length - ok - pr]; }).filter((x) => x[1]);
  const seg = (n, t, cls, nome) => (n ? `<i class="${cls}" style="flex:${n}" title="${nome}: ${n}">${n / t >= 0.05 ? n : ''}</i>` : '');
  return `<section class="at-card at-blind"><header><h3>Blindagem por prioridade</h3><div class="leg"><span><i class="ok"></i>Blindado</span><span><i class="pr"></i>Programado</span><span><i class="fa"></i>Sem data</span></div></header>
    ${lin.map(([p, t, ok, pr, fa]) => `<div class="bl"><b>${p}</b><div class="pilha">${seg(ok, t, 'ok', 'Blindado')}${seg(pr, t, 'pr', 'Programado')}${seg(fa, t, 'fa', 'Sem data')}</div><span>${ok + pr} de ${t} com data ou blindado</span></div>`).join('')}</section>`;
}

/* ---------- quadro ---------- */
function atCartao(r) {
  const a = atAtual(r); const m = atMotivo(r);
  const edita = atEdita(r);
  return `<article class="at-kc ${atAtrasado(r) ? 'atrasado' : ''} ${edita ? '' : 'fixo'}" data-id="${r.id}" tabindex="0">
    <div class="l1"><span class="cod">${esc(r.plaqueta)}</span>${atAvatares(r.concluido_em ? r.equipe : a?.responsavel)}</div>
    <div class="l2"><b>${esc(r.cidade || 'Sem cidade')}</b><small>${esc([r.alimentador, r.base && 'Base ' + r.base].filter(Boolean).join(' · '))}</small></div>
    ${r.servico && norm(r.servico) !== norm(a?.titulo) ? `<div class="sv">${esc(r.servico)}</div>` : ''}
    <div class="tags">${r.concluido_em ? atTag('ok', 'circle-check', 'Concluído ' + diaMes(r.concluido_em)) : `${m && m[1] !== 'user-exclamation' ? atTag(m[0], m[1], r.impedimento ? 'Impedido' : m[2].startsWith('SI ') ? 'SI encerrada' : `Venceu ${m[2].slice(-5)}`, m[2]) : atTagPrazo(a)}${atTagSI(r)}${atTagPrio(r)}${r.reprog?.length ? atTag('warn', 'calendar-repeat', `Reprogramado ${r.reprog.length}x`) : ''}`}</div>
    ${atPassos(r)}</article>`;
}
function atQuadro(c) {
  const l = atLista(); const frs = AT.info.frentes.filter((f) => (AT.frente ? f.id === AT.frente : AT.dados.some((r) => r.frente === f.id)));
  c.innerHTML = frs.map((f) => {
    const da = l.filter((r) => r.frente === f.id);
    const col = (id, nome, itens, cls = '') => `<div class="at-col ${cls}"><header><span>${esc(nome)}</span><em>${itens.length}</em></header><div class="at-pilha" data-etapa="${id}" data-fr="${esc(f.id)}">${itens.slice(0, AT.mais.has(f.id + id) ? 1e4 : 25).map(atCartao).join('')}</div>${itens.length > 25 && !AT.mais.has(f.id + id) ? `<button class="at-btn mini" data-mais="${esc(f.id + id)}">Mostrar mais ${itens.length - 25}</button>` : ''}</div>`;
    return `<section class="at-quadro f-${esc(f.id)}">${AT.frente ? '' : `<h3>${ic(AT_FR[f.id]?.ic || 'bolt')} ${esc(f.nome)}</h3>`}<div class="at-cols">
      ${atEtapas(f.id).map((e) => col(e.id, e.nome, da.filter((r) => r.etapa_id === e.id).sort((a, b) => atPeso(a) - atPeso(b)))).join('')}
      ${col('', 'Concluído', da.filter((r) => r.concluido_em).sort((a, b) => b.concluido_em.localeCompare(a.concluido_em)), 'fim')}</div></section>`; }).join('');
  if (!window.Sortable || !atPodeCriar()) return;
  $$('.at-pilha', c).forEach((el) => AT.sortables.push(new Sortable(el, { group: 'at-' + el.dataset.fr, draggable: '.at-kc', filter: '.fixo', preventOnFilter: false, sort: false, animation: 160, delay: 140, delayOnTouchOnly: true, ghostClass: 'at-fantasma', emptyInsertThreshold: 40,
    onEnd: (e) => { if (e.from !== e.to) atMover(Number(e.item.dataset.id), e.to.dataset.etapa ? Number(e.to.dataset.etapa) : null); } })));
}
async function atMover(id, etapa) {
  const r = AT.dados.find((x) => x.id === id); const antes = r.etapa_id;
  const nome = etapa ? AT.info.etapas.find((e) => e.id === etapa)?.nome : 'Concluído';
  if (await atFazer('at_mover', { p_id: id, p_etapa: etapa })) atAviso(`${r.plaqueta} foi para ${nome}.`, () => atFazer('at_mover', { p_id: id, p_etapa: antes }));
}

/* ---------- tabela ---------- */
const AT_COLS = [['plaqueta', 'Banco', (r) => r.plaqueta], ['cidade', 'Cidade', (r) => norm(r.cidade)], ['alimentador', 'Alimentador', (r) => r.alimentador || ''], ['si', 'SI', (r) => r.si || ''], ['janela', 'Janela da SI', (r) => r.si_inicio || r.si_fim || '9'], ['prio', 'Prioridade', (r) => String(atPeso(r)).padStart(9, '0')]];
function atTabela(c) {
  const [k, s] = AT.ordem; const et = AT.frente ? atEtapas(AT.frente) : null;
  const extra = [['etapa', 'Etapa atual', (r) => (r.concluido_em ? 99 : AT.info.etapas.find((e) => e.id === r.etapa_id)?.ordem || 0)], ['resp', 'Responsável', (r) => norm(atAtual(r)?.responsavel) || 'ZZ'], ['prazo', 'Prazo', (r) => atAtual(r)?.prazo || '9']];
  const cols = [...AT_COLS, ...extra]; const f = cols.find((x) => x[0] === k)?.[2];
  const l = atLista().sort((a, b) => (f ? s * String(f(a)).localeCompare(String(f(b)), 'pt', { numeric: true }) : (!!a.concluido_em - !!b.concluido_em) || a.id - b.id));
  if (!l.length) { c.innerHTML = atVazio('Nenhum banco com esse filtro.'); return; }
  const th = ([id, nome]) => `<th aria-sort="${k === id ? (s > 0 ? 'ascending' : 'descending') : 'none'}"><button data-ordem="${id}">${esc(nome)}${k === id ? ic(s > 0 ? 'chevron-up' : 'chevron-down') : ''}</button></th>`;
  c.innerHTML = `<section class="at-card at-tab"><header><h3>${atPl(l.length, 'banco', 'bancos')}</h3><button class="at-btn mini" data-excel>${ic('file-spreadsheet')} Baixar em Excel</button></header>
    <div class="rola"><table><thead><tr>${AT_COLS.map(th).join('')}${et ? et.map((e) => `<th class="et"><span>${esc(e.nome)}</span></th>`).join('') : `<th>Frente</th>${th(extra[0])}`}${th(extra[1])}${th(extra[2])}</tr></thead>
    <tbody>${l.map((r) => { const a = atAtual(r); const m = atMotivo(r);
      return `<tr data-id="${r.id}" tabindex="0" class="${atAtrasado(r) ? 'atrasado' : ''}"><td><span class="cod">${esc(r.plaqueta)}</span>${m && m[0] === 'bad' ? `<small class="bad">${esc(m[2])}</small>` : r.impedimento ? '<small class="warn">Impedido</small>' : ''}</td>
        <td>${esc(r.cidade || '—')}<small>${esc(r.base || 'Sem base')}</small></td><td class="mono">${esc(r.alimentador || '—')}</td><td><span class="mono">${esc(r.si || '—')}</span><small>${esc(r.si_status || '')}</small></td><td class="nq">${esc(atJanela(r) || '—')}${r.reprog?.length ? `<small class="warn">Reprogramado ${r.reprog.length}x</small>` : ''}</td><td class="nq">${r.prioridade ? atTag(AT_PRIO_CLS[r.prioridade] || '', '', r.prioridade) : '—'}${atKm(r) ? `<small>${atKm(r)} do furto</small>` : ''}</td>
        ${et ? et.map((e) => { const x = r.acoes.find((y) => y.etapa_id === e.id); return `<td class="et"><span class="at-pt ${x?.feito ? 'ok' : e.id === r.etapa_id ? 'agora' : ''}" title="${esc(x?.feito ? 'Feito' + (x.feito_em ? ' em ' + dataBR(x.feito_em) : '') : e.id === r.etapa_id ? 'Etapa atual' : 'Falta fazer')}">${x?.feito ? ic('check') : ''}</span></td>`; }).join('')
          : `<td>${atTagFr(r.frente)}</td><td>${esc(r.concluido_em ? 'Concluído' : a?.titulo || '—')}${atPassos(r)}</td>`}
        <td>${r.concluido_em ? '—' : a?.responsavel ? `<span class="pes">${atAvatares(a.responsavel)}${esc(a.responsavel)}</span>` : '<small class="warn">Sem responsável</small>'}</td><td class="nq">${r.concluido_em ? atTag('ok', 'circle-check', diaMes(r.concluido_em)) : atTagPrazo(a) || '—'}</td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function atExcel() {
  const l = atLista();
  const et = [...new Set(l.flatMap((r) => atDoFluxo(r).map((a) => a.titulo)))];
  const ls = l.map((r) => { const a = atAtual(r);
    return { Frente: atFrente(r.frente), Plaqueta: r.plaqueta, Alimentador: r.alimentador, Cidade: r.cidade, Base: r.base, Serviço: r.servico, SI: r.si, 'Status da SI': r.si_status,
      Início: r.si_inicio ? dataBR(r.si_inicio) + (atSoDia(r.si_inicio) ? '' : ' ' + r.si_inicio.slice(11, 16)) : '', Fim: r.si_fim ? dataBR(r.si_fim) + (atSoDia(r.si_fim) ? '' : ' ' + r.si_fim.slice(11, 16)) : '', Equipe: r.equipe,
      'Etapa atual': r.concluido_em ? 'Concluído' : a?.titulo, Responsável: a?.responsavel, Prazo: a?.prazo ? dataBR(a.prazo) : '', Prioridade: r.prioridade, 'Km até furto': r.km_furto, Clientes: r.clientes, Ocorrência: r.ocorrencia, Situação: r.situacao, 'Data ocorrência': r.data_ocorrencia ? dataBR(r.data_ocorrencia) : '', 'Previsão entrega': r.previsao_entrega ? dataBR(r.previsao_entrega) : '', Reprogramações: r.reprog?.length || 0, Impedimento: r.impedimento, Observação: r.obs,
      ...Object.fromEntries(et.map((n) => { const x = r.acoes.find((y) => y.etapa_id && y.titulo === n); return [n, !x ? '' : x.feito ? (x.feito_em ? dataBR(x.feito_em) : 'Feito') : 'Falta']; })) }; });
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ls), 'Bancos reguladores');
  XLSX.writeFile(wb, `bancos_reguladores_${AT.info.hoje}.xlsx`);
}

/* ---------- cronograma ---------- */
function atCrono(c) {
  const temData = (r) => r.si_inicio || r.si_fim || r.acoes.some((a) => !a.feito && a.prazo);
  const l = atLista().filter((r) => !r.concluido_em); const com = l.filter(temData); const sem = l.length - com.length;
  if (!com.length) { c.innerHTML = atVazio('Nenhum banco em andamento com SI ou prazo marcado.'); return; }
  const ds = com.flatMap((r) => [r.si_inicio, r.si_fim, ...r.acoes.filter((a) => !a.feito).map((a) => a.prazo)]).filter(Boolean).map((d) => d.slice(0, 10)).concat(AT.info.hoje).sort();
  const mais = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
  const ini = mais(ds[0], -2); const n = Math.max(21, atDias(ini, ds[ds.length - 1]) + 4);
  const dias = Array.from({ length: n }, (_, i) => mais(ini, i));
  const x = (s) => { const h = s.length > 10 && !atSoDia(s) ? (Number(s.slice(11, 13)) + Number(s.slice(14, 16)) / 60) / 24 : 0; return ((atDias(ini, s) + h) / n) * 100; };
  const passo = n > 60 ? 7 : n > 35 ? 2 : 1;
  const ordem = com.sort((a, b) => String(a.si_inicio || a.si_fim || '9').localeCompare(String(b.si_inicio || b.si_fim || '9')));
  c.innerHTML = `<section class="at-card at-gantt"><header><h3>SIs e prazos</h3><div class="leg"><span><i class="b"></i>Janela da SI</span><span><i class="l"></i>Prazo de ação</span><span><i class="h"></i>Hoje</span></div></header>
    <div class="rola"><div class="grade" style="--n:${n}"><div class="cabg"><div class="nome"></div><div class="trilho">${dias.map((d, i) => (i % passo ? '' : `<span class="${d === AT.info.hoje ? 'hj' : ''}" style="left:${(100 * i) / n}%;width:${(100 * passo) / n}%"><b>${d.slice(8)}</b>${i === 0 || d.slice(8) === '01' || (passo > 1 && Number(d.slice(8)) <= passo) ? `<em>${new Date(d + 'T12:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</em>` : ''}</span>`)).join('')}</div></div>
    ${ordem.map((r) => { const a = r.si_inicio || r.si_fim; const b = r.si_fim || r.si_inicio; const larg = a ? Math.max(100 / n, x(b) + (atSoDia(b) ? 100 / n : 0) - x(a)) : 0;
      return `<button class="lin" data-id="${r.id}"><div class="nome"><span class="cod">${esc(r.plaqueta)}</span><small>${esc(r.cidade || '')}</small></div><div class="trilho">
        ${dias.map((d, i) => ([0, 6].includes(new Date(d + 'T12:00').getDay()) ? `<i class="fds" style="left:${(100 * i) / n}%;width:${100 / n}%"></i>` : '')).join('')}
        <i class="hoje" style="left:${x(AT.info.hoje) + 50 / n}%"></i>
        ${a ? `<span class="barra f-${esc(r.frente)} ${atSIVencida(r) ? 'venc' : ''}" style="left:${x(a)}%;width:${larg}%" title="SI ${esc(r.si || '')}: ${esc(atQuando(r.si_inicio))} a ${esc(atQuando(r.si_fim))}">${esc(r.si ? 'SI ' + r.si : 'SI')}</span>` : ''}
        ${r.acoes.filter((y) => !y.feito && y.prazo).map((y) => `<i class="los ${atVencida(y) ? 'venc' : ''}" style="left:${x(y.prazo) + 50 / n}%" title="${esc(y.titulo)}: até ${dataBR(y.prazo)}"></i>`).join('')}</div></button>`; }).join('')}</div></div>
    ${sem ? `<p class="at-nada">${atPl(sem, 'banco sem SI nem prazo não aparece', 'bancos sem SI nem prazo não aparecem')} aqui.</p>` : ''}</section>`;
}

/* ---------- responsáveis ---------- */
function atAcoesDe(l) {
  const m = new Map();
  l.filter((r) => !r.concluido_em).forEach((r) => r.acoes.filter((a) => !a.feito && (AT.verResp === 'todas' || !a.etapa_id || a.etapa_id === r.etapa_id)).forEach((a) => {
    const ns = atNomes(a.responsavel); (ns.length ? ns : ['']).forEach((n) => { if (!m.has(n)) m.set(n, []); m.get(n).push([r, a]); }); }));
  return [...m].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : b[1].length - a[1].length || a[0].localeCompare(b[0], 'pt')));
}
function atResp(c) {
  const g = atAcoesDe(atLista()).filter(([n]) => !AT.resp || n === AT.resp);
  c.innerHTML = `<div class="at-barra"><div class="at-seg"><button data-ver="atual" class="${AT.verResp === 'atual' ? 'on' : ''}">O que fazer agora</button><button data-ver="todas" class="${AT.verResp === 'todas' ? 'on' : ''}">Todas as ações em aberto</button></div></div>
    ${g.length ? `<div class="at-cols pess">${g.map(([n, xs]) => `<div class="at-col ${n ? '' : 'orfa'}"><header>${atAvatares(n)}<span>${esc(n || 'Sem responsável')}</span><em>${xs.length}</em>${n ? `<button class="at-ico" data-cobrar="${esc(n)}" title="Copiar cobrança para o WhatsApp" aria-label="Copiar cobrança de ${esc(n)} para o WhatsApp">${ic('brand-whatsapp')}</button>` : ''}</header>
      <div class="at-pilha">${xs.sort((a, b) => String(a[1].prazo || '9').localeCompare(String(b[1].prazo || '9'))).map(([r, a]) => `<article class="at-kc fixo ${atVencida(a) ? 'atrasado' : ''}" data-id="${r.id}" data-acao="${a.id}" tabindex="0"><div class="ac">${esc(a.titulo)}</div><div class="l2"><span class="cod">${esc(r.plaqueta)}</span><small>${esc(r.cidade || '')}</small></div><div class="tags">${atTagPrazo(a) || atTag('', 'calendar-off', 'Sem prazo')}${atTagSI(r)}</div></article>`).join('')}</div></div>`).join('')}</div>` : atVazio('Nenhuma ação em aberto com esse filtro.')}`;
}
async function atCobrar(nome) {
  const xs = atAcoesDe(atLista()).find((x) => x[0] === nome)?.[1] || [];
  const txt = `*Bancos reguladores · ${nome}*\n${atPl(xs.length, 'ação em aberto', 'ações em aberto')} em ${diaMes(AT.info.hoje)}\n\n` + xs.map(([r, a]) => `${atVencida(a) ? '🔴' : '•'} *${r.plaqueta}* (${[r.cidade, r.alimentador].filter(Boolean).join(', ')}): ${a.titulo}${a.prazo ? `, ${atVencida(a) ? 'venceu' : 'até'} ${diaMes(a.prazo)}` : ''}${r.si ? `. SI ${r.si}${atJanela(r) ? ', ' + atJanela(r) : ''}` : ''}${r.impedimento ? `. Impedimento: ${r.impedimento}` : ''}`).join('\n');
  toast(await copiar(txt) ? 'Texto copiado. É só colar no WhatsApp.' : 'Não consegui copiar.', 'ok');
}

/* ---------- reprogramações ---------- */
// uma linha por data acompanhada (SI ou prazo de ação): da primeira data até a atual
function atSeries(l) {
  return l.flatMap((r) => { const m = new Map(); (r.reprog || []).forEach((g) => { const k = g.acao_id || 0; if (!m.has(k)) m.set(k, []); m.get(k).push(g); });
    return [...m.values()].map((gs) => { const u = gs[gs.length - 1]; return { r, gs, tit: gs[0].titulo, de: gs[0].de, para: u.para, dias: u.para ? atDias(gs[0].de, u.para) : null, ult: u }; }); });
}
const atAtraso = (d) => (d == null ? 'Sem data' : d > 0 ? `+${atPl(d, 'dia', 'dias')}` : d < 0 ? `${atPl(-d, 'dia', 'dias')} antes` : 'Voltou à data');
function atReprog(c) {
  const ss = atSeries(atLista()).sort((a, b) => b.gs.length - a.gs.length || (b.dias ?? 9e3) - (a.dias ?? 9e3)); const gs = ss.flatMap((s) => s.gs);
  if (!gs.length) { c.innerHTML = `<section class="at-card">${atVazio(AT.dados.some((r) => r.reprog?.length) ? 'Nenhuma reprogramação com esse filtro.' : 'Nenhuma reprogramação até agora. Quando a data de uma SI ou o prazo de uma ação mudar, o banco aparece aqui.')}</section>`; return; }
  const conta = (f) => [...gs.reduce((m, g) => { const ks = [].concat(f(g)); (ks.length ? ks : ['']).forEach((k) => m.set(k, (m.get(k) || 0) + 1)); return m; }, new Map())].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : b[1] - a[1]));
  const bar = (tit, xs, vazio) => { const mx = Math.max(...xs.map((x) => x[1])); return `<section class="at-card"><h3>${tit}</h3><ul class="at-funil">${xs.map(([n, q]) => `<li class="${n ? '' : 'sem'}"><span title="${esc(n || vazio)}">${esc(n || vazio)}</span><i style="--w:${(100 * q) / mx}%"></i><b>${q}</b></li>`).join('')}</ul></section>`; };
  const ad = ss.filter((s) => s.dias > 0); const semMot = gs.filter((g) => !g.motivo).length; const bancos = new Set(ss.map((s) => s.r.id)).size;
  c.innerHTML = `<div class="at-kpis">
      <div class="at-card"><b>${bancos}</b><span>${bancos === 1 ? 'banco reprogramado' : 'bancos reprogramados'}</span></div><div class="at-card"><b>${gs.length}</b><span>${gs.length === 1 ? 'mudança de data' : 'mudanças de data'}</span></div>
      <div class="at-card"><b>${ad.length ? Math.round(ad.reduce((t, s) => t + s.dias, 0) / ad.length) : 0}</b><span>dias de adiamento, em média</span></div><div class="at-card ${semMot ? 'falta' : ''}"><b>${semMot}</b><span>sem motivo informado</span></div></div>
    <div class="at-duas">${bar('Por motivo', conta((g) => g.motivo || ''), 'Sem motivo')}${bar('Por responsável', conta((g) => atNomes(g.responsavel)), 'Sem responsável')}</div>
    <section class="at-card at-tab at-rep"><header><h3>Datas que mudaram</h3></header><div class="rola"><table><thead><tr><th>Banco</th><th>O que mudou</th><th>Caminho das datas</th><th>Adiado</th><th>Vezes</th><th>Último motivo</th></tr></thead><tbody>
      ${ss.map((s) => `<tr data-id="${s.r.id}" tabindex="0"><td><span class="cod">${esc(s.r.plaqueta)}</span><small>${esc(s.r.cidade || '')}</small></td><td>${esc(s.tit === 'SI' ? `SI ${s.r.si || ''}` : s.tit)}<small>${esc(atFrente(s.r.frente))}</small></td>
        <td><span class="cam"><span>${diaMes(s.de)}</span>${s.gs.map((g) => `${ic('arrow-right')}<span class="${g === s.ult ? 'atual' : ''}" title="${esc(g.motivo || 'Sem motivo')} · ${dataHoraBR(g.em)}">${g.para ? diaMes(g.para) : 'sem data'}</span>`).join('')}</span></td>
        <td class="nq">${atTag(s.dias == null || s.dias > 7 ? 'bad' : s.dias > 0 ? 'warn' : 'ok', '', atAtraso(s.dias))}</td><td>${s.gs.length}</td><td>${s.ult.motivo ? esc(s.ult.motivo) : '<small class="warn">Informar motivo</small>'}</td></tr>`).join('')}</tbody></table></div></section>`;
}

/* ---------- mapa ---------- */
function atMapa(c) {
  if (typeof MISC_MAPA === 'undefined') { c.innerHTML = atVazio('O mapa não carregou. Recarregue a página.'); return; }
  const l = atLista().filter((r) => !r.concluido_em || AT.atalho === 'concluidos'); const M = MISC_MAPA;
  const mun = new Map(M.mun.map((m) => [norm(m[0]), m])); const achar = (cid) => { const k = norm(cid); return mun.has(k) ? k : mun.has(k + ' DO PIAUI') ? k + ' DO PIAUI' : null; };
  const g = new Map(); const fora = [];
  l.forEach((r) => { const k = achar(r.cidade); if (!k) fora.push(r); else { if (!g.has(k)) g.set(k, []); g.get(k).push(r); } });
  const centro = (d) => { const p = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((x) => [Number(x[1]), Number(x[2])]); const X = p.map((q) => q[0]); const Y = p.map((q) => q[1]); return [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2]; };
  const cid = [...g].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  c.innerHTML = `<div class="at-mapa"><section class="at-card"><svg viewBox="0 0 ${M.w} ${M.h}" role="img" aria-label="Mapa dos bancos por município">
      <g class="muns">${M.mun.map((m) => `<path d="${m[2]}" class="b${BASES.indexOf(m[1])} ${g.has(norm(m[0])) ? 'tem' : ''}"><title>${esc(m[0])} · Base ${esc(m[1])}</title></path>`).join('')}</g>
      ${cid.map(([k, rs]) => { const [x, y] = centro(mun.get(k)[2]); const fr = new Set(rs.map((r) => r.frente)); return `<g class="pino ${fr.size === 1 ? 'f-' + [...fr][0] : ''} ${rs.some(atAtrasado) ? 'venc' : ''}" data-cidade="${esc(k)}" tabindex="0" role="button" aria-label="${esc(mun.get(k)[0])}: ${atPl(rs.length, 'banco', 'bancos')}" transform="translate(${x} ${y})"><circle r="${9 + Math.min(6, rs.length)}"/><text dy="4">${rs.length}</text></g>`; }).join('')}</svg></section>
    <section class="at-card lista"><h3>Bancos por cidade</h3><div class="at-rol">${cid.map(([k, rs]) => `<div class="cid" data-grupo="${esc(k)}"><h4>${esc(mun.get(k)[0])}<small>Base ${esc(mun.get(k)[1])}</small></h4>${rs.map((r) => `<button class="at-linha" data-id="${r.id}"><span class="cod">${esc(r.plaqueta)}</span><span class="tx"><b>${esc(r.concluido_em ? 'Concluído' : atAtual(r)?.titulo || '')}</b><small class="${atAtrasado(r) ? 'bad' : ''}">${esc(r.alimentador || '')}${atAtrasado(r) ? ' · atrasado' : ''}</small></span></button>`).join('')}</div>`).join('') || '<p class="at-nada">Nenhum banco com esse filtro.</p>'}
      ${fora.length ? `<div class="cid"><h4>Cidade fora do mapa</h4>${fora.map((r) => `<button class="at-linha" data-id="${r.id}"><span class="cod">${esc(r.plaqueta)}</span><span class="tx"><b>${esc(r.cidade || 'Sem cidade')}</b></span></button>`).join('')}</div>` : ''}</div></section></div>`;
}

/* ---------- painel de detalhe ---------- */
function atSelecionar(id, acao = null) { AT.sel = id; AT.aberta = acao; atMarcar(); atPainel(); if (id) $(`#at-corpo [data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
function atPainel() {
  const p = $('#at-painel'); const r = AT.dados.find((x) => x.id === AT.sel);
  p.closest('.at-meio').classList.toggle('com', !!r);
  if (!r) { p.innerHTML = ''; return; }
  const ed = atEdita(r); const fl = atDoFluxo(r); const av = r.acoes.filter((a) => !a.etapa_id); const at = atAtual(r); const rolagem = $('.rolo', p)?.scrollTop || 0; const mesmo = Number(p.dataset.de) === r.id;
  let barra = '';
  if (r.si_inicio && r.si_fim) { const a = atDt(r.si_inicio); const b = atFim(r); const f = Math.max(0, Math.min(100, (100 * (Date.now() - a)) / Math.max(1, b - a))); barra = `<div class="tempo ${atSIVencida(r) && !r.concluido_em ? 'venc' : ''}"><i style="width:${f}%"></i></div>`; }
  const acao = (a) => { const ab = AT.aberta === a.id;
    return `<li class="${a.feito ? 'feito' : ''} ${a.id === at?.id ? 'agora' : ''} ${ab ? 'aberta' : ''}"><button class="ck" data-feito="${a.id}" ${ed ? '' : 'disabled'} aria-label="${a.feito ? 'Reabrir' : 'Concluir'}: ${esc(a.titulo)}">${a.feito ? ic('check') : ''}</button>
      <button class="at-abre" data-abre="${a.id}" aria-expanded="${ab}"><b>${esc(a.titulo)}</b><small>${a.feito ? `Feito${a.feito_em ? ' em ' + dataBR(a.feito_em) : ''}` : `${a.responsavel ? esc(a.responsavel) : '<span class="warn">Sem responsável</span>'}${a.prazo ? ` · <span class="${atVencida(a) ? 'bad' : ''}">${atVencida(a) ? 'venceu' : 'até'} ${diaMes(a.prazo)}</span>` : ''}`}${a.obs ? ` · ${esc(a.obs)}` : ''}</small></button>${a.feito && !a.responsavel ? '' : atAvatares(a.responsavel)}
      ${ab && ed ? `<form class="ed" data-form="${a.id}">${a.etapa_id ? '' : `<label class="todo">Ação<input name="titulo" maxlength="160" value="${esc(a.titulo)}"></label>`}<label>Responsável<input name="responsavel" list="at-pessoas" maxlength="120" value="${esc(a.responsavel || '')}" placeholder="Nome"></label><label>Prazo<input name="prazo" type="date" value="${esc(a.prazo || '')}" data-era="${esc(a.prazo || '')}"></label><label class="todo mot" hidden>Por que mudou o prazo?<select name="motivo" class="at-sel">${atOpMotivo()}</select></label><label class="todo">Observação<input name="obs" maxlength="500" value="${esc(a.obs || '')}"></label>
        <div class="todo bts">${a.etapa_id ? '' : `<button type="button" class="at-btn mini perigo" data-apagar="${a.id}">${ic('trash')} Apagar</button>`}<button class="at-btn mini ouro">Salvar</button></div></form>` : ''}</li>`; };
  p.innerHTML = `<header><div class="t"><h2 class="cod">${esc(r.plaqueta)}</h2><p>${esc([r.cidade, r.alimentador].filter(Boolean).join(' · ') || 'Sem cidade')}</p></div>
      ${ed ? `<button class="at-ico" data-editar title="Editar dados" aria-label="Editar dados">${ic('pencil')}</button>` : ''}<button class="at-ico" data-fecha title="Fechar" aria-label="Fechar">${ic('x')}</button></header>
    <div class="rolo"><div class="tags">${atTagFr(r.frente)}${atTag('', 'map-pin', r.base ? 'Base ' + r.base : 'Sem base')}${atTagPrio(r)}${r.concluido_em ? atTag('ok', 'circle-check', 'Concluído ' + dataBR(r.concluido_em)) : atAtrasado(r) ? atTag('bad', 'clock-exclamation', 'Atrasado') : ''}</div>
      ${r.impedimento ? `<div class="imp">${ic('barrier-block')}<span>${esc(r.impedimento)}</span>${ed ? '<button class="at-btn mini" data-resolver>Resolver</button>' : ''}</div>` : ''}
      <section class="bx"><h4>${r.si ? 'SI ' + esc(r.si) : 'SI ainda não aberta'}${r.si_status ? `<span>${esc(r.si_status)}</span>` : ''}</h4>
        ${r.si_inicio || r.si_fim ? `<div class="jan"><b>${esc(atQuando(r.si_inicio) || '?')}</b>${ic('arrow-right')}<b>${esc(atQuando(r.si_fim) || '?')}</b></div>${barra}` : ''}
        <dl>${r.servico ? `<div><dt>Serviço</dt><dd>${esc(r.servico)}</dd></div>` : ''}${r.equipe ? `<div><dt>Equipe</dt><dd>${esc(r.equipe)}</dd></div>` : ''}${r.nota ? `<div><dt>Nota</dt><dd>${esc(r.nota)}</dd></div>` : ''}</dl></section>
      ${r.reprog?.length ? `<section class="bx"><h4>Reprogramações<span>${atPl(r.reprog.length, 'vez', 'vezes')}</span></h4><ul class="at-rp">${[...r.reprog].reverse().map((g) => `<li><div><b>${diaMes(g.de)} ${ic('arrow-right')} ${g.para ? diaMes(g.para) : 'sem data'}</b><small>${esc(g.titulo)} · ${atAtraso(g.para ? atDias(g.de, g.para) : null)}</small></div>${ed ? `<select class="at-sel" data-motivo="${g.id}" aria-label="Motivo">${atOpMotivo(g.motivo || '')}</select>` : `<small>${esc(g.motivo || 'Sem motivo')}</small>`}</li>`).join('')}</ul></section>` : ''}
      ${r.prioridade || r.ocorrencia || r.clientes != null ? `<section class="bx larg"><h4>${r.frente === 'repor' ? 'Furto e reposição' : 'Rede e risco'}</h4><dl>${[['Situação', r.situacao], ['Ocorrência', r.ocorrencia && r.ocorrencia + (r.data_ocorrencia ? ' em ' + dataBR(r.data_ocorrencia) : '')], ['Bypass', r.data_bypass && dataBR(r.data_bypass)], ['Compra', r.data_compra && dataBR(r.data_compra)], ['Previsão de entrega', r.previsao_entrega && dataBR(r.previsao_entrega)], ['Reposição', r.data_reposicao && dataBR(r.data_reposicao)], ['Furto mais próximo', atKm(r)], ['Clientes', r.clientes != null && fmtN(r.clientes)], ['Tensão', r.tensao]].filter((x) => x[1]).map((x) => `<div><dt>${x[0]}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl></section>` : ''}
      <section class="bx"><h4>Etapas<span>${fl.filter((a) => a.feito).length} de ${fl.length} feitas</span></h4><ul class="at-ac">${fl.map(acao).join('')}</ul></section>
      <section class="bx"><h4>Outras ações</h4>${av.length ? `<ul class="at-ac">${av.map(acao).join('')}</ul>` : ''}${ed ? `<form class="nova" id="at-nova"><input name="titulo" maxlength="160" placeholder="Escreva uma ação" aria-label="Nova ação" required><input name="responsavel" list="at-pessoas" maxlength="120" placeholder="Responsável" aria-label="Responsável"><input name="prazo" type="date" aria-label="Prazo"><button class="at-btn mini">${ic('plus')} Adicionar</button></form>` : av.length ? '' : '<p class="at-nada">Nenhuma.</p>'}</section>
      ${r.obs ? `<section class="bx"><h4>Observação</h4><p class="obs">${esc(r.obs)}</p></section>` : ''}
      <details class="bx"><summary>Histórico (${(r.hist || []).length})</summary><ol class="hist">${[...(r.hist || [])].reverse().map((h) => `<li><b>${esc(h.txt)}</b><small>${dataHoraBR(h.em)}${h.por ? ' · ' + esc(String(h.por).split('@')[0]) : ''}</small></li>`).join('')}</ol></details></div>
    ${ed ? `<footer>${at ? `<button class="at-btn ouro cheio" data-feito="${at.id}">${ic('check')} Concluir: ${esc(at.titulo)}</button>` : ''}${!r.impedimento && !r.concluido_em ? `<button class="at-btn" data-impedir>${ic('barrier-block')} Impedimento</button>` : ''}</footer>` : ''}`;
  p.dataset.de = r.id; if (mesmo) $('.rolo', p).scrollTop = rolagem;
}

/* ---------- gravar ---------- */
let atOcupado = false;
async function atFazer(fn, args) {
  if (atOcupado) return null;
  atOcupado = true;
  try {
    const { data, error } = await sb.rpc(fn, args);
    if (error) { toast(erroMsg(error), 'erro'); if (App.rota === 'at' && $('#at-corpo')) atCorpo(); return null; }
    await atCarregar(); if ($('#at-corpo')) atDesenhar();
    return { data };
  } catch (e) { toast(erroMsg(e), 'erro'); return null; } finally { atOcupado = false; }
}
function atAviso(msg, desfazer) {
  const t = document.createElement('div'); t.className = 'toast ok at-desf';
  t.innerHTML = `${ic('circle-check')}${esc(msg)}<button>Desfazer</button>`;
  $('button', t).onclick = () => { t.remove(); desfazer(); };
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 7000);
}
async function atMarcarFeito(id) {
  const r = AT.dados.find((x) => x.acoes.some((a) => a.id === id)); const a = r.acoes.find((x) => x.id === id);
  if (await atFazer('at_acao_feito', { p_id: id, p_feito: !a.feito })) atAviso(`${r.plaqueta}: ${a.titulo} ${a.feito ? 'reaberta' : 'concluída'}.`, () => atFazer('at_acao_feito', { p_id: id, p_feito: a.feito }));
}

function atForm(r = null, frente = '') {
  const dl = (s) => (s ? s.slice(0, 16) : ''); const fr = frente || AT.frente || 'comissionar';
  const cp = (nome, rot, v = '', ex = '') => `<div class="campo"><label for="af-${nome}">${rot}</label><input class="input" id="af-${nome}" name="${nome}" value="${esc(v ?? '')}" ${ex}></div>`;
  const ets = (f) => atEtapas(f).map((e, i) => `<option value="${e.id}">${i + 1}. ${esc(e.nome)}</option>`).join('');
  const m = abrirModal({ titulo: r ? `Editar ${r.plaqueta}` : 'Novo banco regulador', icone: 'circuit-changeover', largo: true,
    corpo: `<form id="at-f" class="at-form">${r ? '' : `<div class="campo"><label for="af-fr">Frente</label><select class="input" id="af-fr" name="frente">${AT.info.frentes.map((f) => `<option value="${esc(f.id)}" ${f.id === fr ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></div>
        <div class="campo"><label for="af-et">Próxima etapa a fazer</label><select class="input" id="af-et" name="etapa_id">${ets(fr)}</select></div>`}
      ${cp('plaqueta', 'Plaqueta', r?.plaqueta, 'required maxlength="30"')}${cp('alimentador', 'Alimentador', r?.alimentador, 'maxlength="30" placeholder="SPM-01C3"')}
      ${cp('cidade', 'Cidade', r?.cidade, 'list="af-cid" maxlength="80"')}<div class="campo"><label for="af-base">Base</label><select class="input" id="af-base" name="base"><option value="">Pela cidade</option>${BASES.map((b) => `<option ${r?.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>
      ${cp('servico', 'Serviço', r?.servico, 'maxlength="120" placeholder="Automatizar e comissionar"')}${cp('equipe', 'Equipe da SI', r?.equipe, 'list="at-pessoas" maxlength="120"')}
      ${cp('si', 'Número da SI', r?.si, 'maxlength="30" inputmode="numeric"')}${cp('si_status', 'Status da SI', r?.si_status, 'list="af-st" maxlength="80"')}
      ${cp('si_inicio', 'Início da SI', dl(r?.si_inicio), 'type="datetime-local"')}${cp('si_fim', 'Fim da SI', dl(r?.si_fim), 'type="datetime-local"')}
      <div class="campo todo" id="af-mot" hidden><label for="af-m">Por que mudou a data da SI?</label><select class="input" id="af-m" name="motivo">${atOpMotivo()}</select></div>
      <details class="todo" ${r?.frente === 'repor' ? 'open' : ''}><summary>Furto, reposição e prioridade</summary><div class="at-form"><div class="campo"><label for="af-pr">Prioridade</label><select class="input" id="af-pr" name="prioridade"><option value="">Sem prioridade</option>${AT_PRIO.map((x) => `<option ${r?.prioridade === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        ${cp('situacao', 'Situação', r?.situacao, 'maxlength="60" placeholder="Em bypass"')}${cp('ocorrencia', 'Ocorrência', r?.ocorrencia, 'maxlength="60" placeholder="Furto"')}${[['data_ocorrencia', 'Data da ocorrência'], ['data_bypass', 'Data do bypass'], ['data_compra', 'Data da compra'], ['previsao_entrega', 'Previsão de entrega'], ['data_reposicao', 'Data da reposição']].map(([k, t]) => cp(k, t, r?.[k], 'type="date"')).join('')}${cp('nota', 'Nota ou OS', r?.nota, 'maxlength="60"')}</div></details>
      <div class="campo todo"><label for="af-obs">Observação</label><textarea class="input" id="af-obs" name="obs" maxlength="1000" rows="2">${esc(r?.obs || '')}</textarea></div>
      <datalist id="af-cid">${typeof MISC_MAPA === 'undefined' ? '' : MISC_MAPA.mun.map((x) => `<option value="${esc(x[0])}">`).join('')}</datalist><datalist id="af-st">${[...new Set(AT.dados.map((x) => x.si_status).filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join('')}</datalist></form>`,
    rodape: `${r && AT.info.nivel === 'admin' ? `<button class="btn btn-perigo" id="af-arq" style="margin-right:auto">${ic('archive')} Arquivar</button>` : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" form="at-f">${r ? 'Salvar' : 'Cadastrar'}</button>` });
  const f = $('#at-f', m);
  if (!r) $('#af-fr', m).onchange = (e) => { $('#af-et', m).innerHTML = ets(e.target.value); };
  if (r) { const dia = (s) => (s || '').slice(0, 10); f.addEventListener('input', () => { const mud = !r.concluido_em && ['si_inicio', 'si_fim'].some((k) => r[k] && dia(f.elements[k].value) !== dia(r[k])); $('#af-mot', m).hidden = !mud; $('#af-m', m).required = mud; if (!mud) $('#af-m', m).value = ''; }); }
  f.onsubmit = async (e) => {
    e.preventDefault(); const p = Object.fromEntries(new FormData(f)); if (r) p.id = r.id;
    // mudou a cidade e não a base: a base volta a sair da cidade
    if (r && norm(p.cidade) !== norm(r.cidade) && p.base === (r.base || '')) p.base = '';
    const x = await atFazer('at_banco_salvar', { p }); if (!x) return;
    fecharModal(); toast(r ? 'Dados salvos.' : 'Banco cadastrado.'); atSelecionar(x.data);
  };
  if ($('#af-arq', m)) $('#af-arq', m).onclick = async () => { if (await confirmar(`Arquivar o banco <b>${esc(r.plaqueta)}</b>? Ele sai de todas as visões.`, { ok: 'Arquivar', perigo: true }) && await atFazer('at_arquivar', { p_id: r.id })) toast('Banco arquivado.'); };
}

function atImpedir(r) {
  const m = abrirModal({ titulo: `Impedimento no ${r.plaqueta}`, icone: 'barrier-block', corpo: '<div class="campo"><label for="ai">O que está travando?</label><input class="input" id="ai" maxlength="300" placeholder="Aguardando cadastro no sistema"></div>', rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ai-ok">Registrar</button>' });
  const i = $('#ai', m); i.focus();
  const ok = async () => { if (!i.value.trim()) return toast('Escreva o impedimento.', 'erro'); if (await atFazer('at_salvar', { p: { id: r.id, impedimento: i.value } })) { fecharModal(); toast('Impedimento registrado.'); } };
  $('#ai-ok', m).onclick = ok; i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
}

/* ---------- planilha: colada ou em arquivo ---------- */
// dois modelos: o controle de SI (coluna Plaqueta) e a blindagem dos BRTs (coluna BRT)
const AT_CAB = { PLAQUETA: 'plaqueta', ALIMENTADOR: 'alimentador', CIDADE: 'cidade', MUNICIPIO: 'cidade', SERVICO: 'servico', SI: 'si', STATUS: 'si_status', INICIO: 'si_inicio', FIM: 'si_fim', RESPONSAVEIS: 'equipe', RESPONSAVEL: 'equipe' };
const AT_CAB_BL = { BRT: 'plaqueta', REGIONAL: 'regional', MUNICIPIO: 'cidade', ALIMENTADOR: 'alimentador', TENSAO: 'tensao', CLIENTES: 'clientes', PRIORIDADE: 'prioridade', 'KM ATE FURTO': 'km_furto', OCORRENCIA: 'ocorrencia', SITUACAO: 'situacao', 'DATA OCORRENCIA': 'data_ocorrencia', 'DATA BYPASS': 'data_bypass', 'DATA COMPRA': 'data_compra', 'PREVISAO ENTREGA': 'previsao_entrega', 'DATA REPOSICAO': 'data_reposicao', BLINDAGEM: 'blindagem', 'DATA PREVISTA': 'data_prevista', RESPONSAVEL: 'equipe', 'BLINDADO EM': 'blindado_em', 'OS / NOTA': 'os', OBSERVACOES: 'obs' };
function atMatriz(t) {
  const c1 = t.split(/\r?\n/).slice(0, 5).join(' '); const sep = c1.includes('\t') ? '\t' : c1.includes(';') ? ';' : ','; const ls = [[]]; let v = ''; let asp = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (asp) { if (c === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else asp = false; } else v += c; }
    else if (c === '"' && !v) asp = true; else if (c === sep) { ls[ls.length - 1].push(v); v = ''; } else if (c === '\n') { ls[ls.length - 1].push(v); v = ''; ls.push([]); } else if (c !== '\r') v += c; }
  ls[ls.length - 1].push(v); return ls.map((l) => l.map((x) => x.trim()));
}
function atLerPlanilha(ls) {
  const data = (s) => { const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${(m[4] || '0').padStart(2, '0')}:${m[5] || '00'}` : null; };
  const ib = ls.findIndex((l) => l.some((c) => norm(c) === 'BRT')); const bl = ib >= 0; const i = bl ? ib : ls.findIndex((l) => l.some((c) => norm(c) === 'PLAQUETA'));
  const mapa = bl ? AT_CAB_BL : AT_CAB; const cab = i >= 0 ? ls[i].map((c) => mapa[norm(c)] || null) : [...new Set(Object.values(AT_CAB))];
  const linhas = ls.slice(i + 1).map((l) => { const o = {}; cab.forEach((k, j) => { let v = l[j]; if (!k || !v || v === '—') return;
    if (/^(data_|blindado_em|previsao_)/.test(k)) v = data(v)?.slice(0, 10); else if (/^si_(inicio|fim)$/.test(k)) v = data(v);
    else if (k === 'clientes') v = v.replace(/\D/g, ''); else if (k === 'km_furto') { v = (v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v); if (Number.isNaN(Number(v))) v = null; }
    if (v) o[k] = v; }); return o; }).filter((o) => o.plaqueta && (bl || /\d/.test(o.plaqueta)) && Object.keys(o).length > 1);
  return { bl, linhas };
}
async function atLerArquivo(arq) {
  if (!/\.xls[xmb]?$/i.test(arq.name)) { const b = await arq.arrayBuffer(); let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); } return atMatriz(t.replace(/^\uFEFF/, '')); }
  const wb = XLSX.read(await arq.arrayBuffer(), { cellDates: true }); const p2 = (n) => String(n).padStart(2, '0');
  const tx = (v) => { if (!(v instanceof Date)) return v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v).trim(); const d = new Date(Math.round(v / 6e4) * 6e4); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const fs = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }).map((l) => l.map(tx)));
  return fs.find((l) => l.some((x) => x.some((c) => ['BRT', 'PLAQUETA'].includes(norm(c))))) || fs[0] || [];
}
function atColar() {
  const m = abrirModal({ titulo: 'Subir planilha', icone: 'file-upload', largo: true,
    corpo: `<div class="at-sobe"><label class="btn btn-primario">${ic('file-spreadsheet')} Escolher arquivo<input type="file" id="ac-arq" accept=".csv,.xlsx,.xls,.txt" multiple hidden></label><span class="small muted">Controle de SI ou blindagem dos BRTs, em Excel ou CSV. Pode escolher mais de um.</span></div>
      <div class="campo"><label for="ac-t">Ou copie as linhas no Excel, com o cabeçalho, e cole aqui</label><textarea class="input" id="ac-t" rows="3" placeholder="Plaqueta	Alimentador	Cidade	Serviço	SI	Status	Início	Fim	Responsáveis"></textarea></div>
      <div class="campo" id="ac-cf" hidden><label for="ac-fr">Frente</label><select class="input" id="ac-fr">${AT.info.frentes.map((f) => `<option value="${esc(f.id)}" ${f.id === AT.frente ? 'selected' : ''}>${esc(f.nome)}</option>`).join('')}</select></div><div id="ac-p"></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ac-ok" disabled>Importar</button>' });
  let x = { bl: false, linhas: [] };
  const frenteDe = (o) => (!x.bl ? $('#ac-fr', m).value : norm(o.prioridade) === 'FURTADO' || norm(o.ocorrencia) === 'FURTO' ? 'repor' : 'blindar');
  const ver = (tentou) => {
    const ls = x.linhas; $('#ac-cf', m).hidden = x.bl || !ls.length;
    const st = ls.map((o) => { const rs = AT.dados.filter((r) => r.frente === frenteDe(o) && r.plaqueta === o.plaqueta.toUpperCase()); const r = rs.find((y) => !y.concluido_em); if (!r) return x.bl && rs.length ? 'pronto' : 'novo';
      const ini = x.bl ? norm(o.blindagem) === 'PROGRAMADO' && o.blindado_em : o.si_inicio; const fim = x.bl ? norm(o.blindagem) === 'PROGRAMADO' && o.data_prevista : o.si_fim; const mud = (a, b) => a && b && a.slice(0, 10) !== b.slice(0, 10); return mud(r.si_inicio, ini) || mud(r.si_fim, fim) ? 'reprog' : 'atual'; });
    const T = { novo: atTag('ok', 'plus', 'Novo'), atual: atTag('info', 'refresh', 'Atualiza'), reprog: atTag('warn', 'calendar-repeat', 'Muda a data'), pronto: atTag('', 'circle-check', 'Já concluído') }; const q = (k) => st.filter((y) => y === k).length;
    $('#ac-ok', m).disabled = !ls.length; $('#ac-ok', m).textContent = ls.length ? `Importar ${atPl(ls.length, 'banco', 'bancos')}` : 'Importar';
    $('#ac-p', m).innerHTML = ls.length ? `<p class="small">${[[q('novo'), 'novos'], [q('atual'), 'atualizam'], [q('reprog'), 'mudam a data (entram em Reprogramações)'], [q('pronto'), 'já concluídos, ficam como estão']].filter((y) => y[0]).map((y) => `<b>${y[0]}</b> ${y[1]}`).join(' · ')}</p><div class="at-prev"><table><thead><tr><th></th><th>Banco</th><th>Cidade</th><th>Frente</th><th>${x.bl ? 'Blindagem' : 'Status'}</th><th>SI ou nota</th><th>Datas</th></tr></thead><tbody>${ls.map((o, i) => `<tr><td>${T[st[i]]}</td><td>${esc(o.plaqueta)}</td><td>${esc(o.cidade || '')}</td><td>${esc(atFrente(frenteDe(o)))}</td><td>${esc(o.blindagem || o.si_status || '')}</td><td>${esc(o.si || o.os || '')}</td><td>${esc([atQuando(o.si_inicio || o.blindado_em, !x.bl), atQuando(o.si_fim || o.data_prevista, !x.bl)].filter(Boolean).join(' a '))}</td></tr>`).join('')}</tbody></table></div>`
      : tentou ? '<div class="erro-box">Não achei a coluna Plaqueta nem a coluna BRT. Confira se o cabeçalho veio junto.</div>' : '';
  };
  $('#ac-t', m).oninput = (e) => { x = atLerPlanilha(atMatriz(e.target.value)); ver(!!e.target.value.trim()); }; $('#ac-fr', m).onchange = () => ver();
  $('#ac-arq', m).onchange = async (e) => {
    try { const ps = (await Promise.all([...e.target.files].map(atLerArquivo))).map(atLerPlanilha); if (new Set(ps.map((p) => p.bl)).size > 1) { toast('Suba o controle de SI e a blindagem separados.', 'erro'); return; } x = { bl: !!ps[0]?.bl, linhas: ps.flatMap((p) => p.linhas) }; ver(true); } catch (er) { toast('Não consegui ler o arquivo. ' + erroMsg(er), 'erro'); }
  };
  $('#ac-ok', m).onclick = async () => { const y = x.bl ? await atFazer('at_importar_blindagem', { p_linhas: x.linhas }) : await atFazer('at_importar', { p_frente: $('#ac-fr', m).value, p_linhas: x.linhas }); if (y) { fecharModal(); toast(`${atPl(y.data.novos, 'banco novo', 'bancos novos')}, ${atPl(y.data.atualizados, 'atualizado', 'atualizados')}.`); } };
}

/* ---------- etapas e responsáveis (administrador) ---------- */
function atConfig(frente = AT.frente || 'comissionar') {
  const lin = (e = {}) => `<div class="at-ce" data-e="${e.id || ''}"><span class="pega" title="Arraste para mudar a ordem">${ic('grip-vertical')}</span><input class="input" data-c="nome" maxlength="60" value="${esc(e.nome || '')}" placeholder="Nome da etapa" aria-label="Etapa"><input class="input" data-c="responsavel" list="at-pessoas" maxlength="120" value="${esc(e.responsavel || '')}" placeholder="Responsável padrão" aria-label="Responsável padrão"><input class="input" data-c="dias" type="number" min="1" max="365" value="${e.dias || ''}" placeholder="Dias" aria-label="Prazo em dias"><button class="icone-btn" data-x title="Tirar etapa" aria-label="Tirar etapa">${ic('trash')}</button></div>`;
  const m = abrirModal({ titulo: 'Etapas e responsáveis', icone: 'adjustments-horizontal', largo: true,
    corpo: `<div class="at-seg" style="margin-bottom:14px">${AT.info.frentes.map((f) => `<button data-f="${esc(f.id)}" class="${f.id === frente ? 'on' : ''}">${esc(f.nome)}</button>`).join('')}</div>
      <div class="at-ce cab"><span></span><span>Etapa</span><span>Responsável padrão</span><span>Prazo (dias)</span><span></span></div><div id="ce">${atEtapas(frente).map(lin).join('')}</div><button class="btn btn-mini" id="ce-mais">${ic('plus')} Nova etapa</button>
      <p class="small muted">O responsável entra nas ações que ainda não têm ninguém. O prazo conta de quando o banco chega na etapa.</p>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ce-ok">Salvar etapas</button>' });
  const box = $('#ce', m); if (window.Sortable) new Sortable(box, { handle: '.pega', animation: 150 });
  $$('[data-f]', m).forEach((b) => { b.onclick = () => atConfig(b.dataset.f); });
  $('#ce-mais', m).onclick = () => { box.insertAdjacentHTML('beforeend', lin()); $('input', box.lastElementChild).focus(); };
  box.onclick = (e) => { if (e.target.closest('[data-x]')) e.target.closest('.at-ce').remove(); };
  $('#ce-ok', m).onclick = async () => {
    const p = $$('.at-ce', box).map((d) => ({ id: d.dataset.e || null, ...Object.fromEntries($$('[data-c]', d).map((i) => [i.dataset.c, i.value.trim()])) }));
    const some = atEtapas(frente).filter((e) => !p.some((x) => Number(x.id) === e.id));
    if (some.length && !window.confirm(`Tirar do fluxo: ${some.map((e) => e.nome).join(', ')}? Os bancos que estão nela passam para a próxima etapa.`)) return;
    if (await atFazer('at_etapas_salvar', { p_frente: frente, p })) { fecharModal(); toast('Etapas salvas.'); }
  };
}

/* ---------- cliques e teclado ---------- */
function atLigar(raiz) {
  const abrir = (e) => {
    const t = e.target; const d = (s) => t.closest(`[data-${s}]`); let x;
    if ((x = d('tema'))) return atTema(x.dataset.tema);
    if ((x = d('frente'))) { AT.frente = x.dataset.frente; if (AT.frente && AT.dados.find((y) => y.id === AT.sel)?.frente !== AT.frente) AT.sel = null; return atDesenhar(); }
    if ((x = d('atalho'))) { AT.atalho = AT.atalho === x.dataset.atalho ? '' : x.dataset.atalho; return atDesenhar(); }
    if ((x = d('visao'))) { AT.visao = x.dataset.visao; atGuardar('visao', AT.visao); atCab(); return atCorpo(); }
    if ((x = d('abrir'))) { AT.frente = x.dataset.abrir; AT.visao = 'quadro'; return atDesenhar(); }
    if ((x = d('pessoa'))) { AT.resp = x.dataset.pessoa; AT.visao = 'resp'; return atDesenhar(); }
    if ((x = d('mais'))) { AT.mais.add(x.dataset.mais); return atCorpo(); }
    if ((x = d('ver'))) { AT.verResp = x.dataset.ver; return atCorpo(); }
    if ((x = d('ordem'))) { AT.ordem = [x.dataset.ordem, AT.ordem[0] === x.dataset.ordem ? -AT.ordem[1] : 1]; return atCorpo(); }
    if ((x = d('cobrar'))) return atCobrar(x.dataset.cobrar);
    if ((x = d('novo'))) return atForm(null, x.dataset.novo);
    if (d('colar')) return atColar();
    if (d('config')) return atConfig();
    if (d('excel')) return atExcel();
    const r = AT.dados.find((y) => y.id === AT.sel);
    if (t.closest('.at-painel')) {
      if (d('fecha')) return atSelecionar(null);
      if ((x = d('feito'))) return atMarcarFeito(Number(x.dataset.feito));
      if ((x = d('abre'))) { const id = Number(x.dataset.abre); AT.aberta = AT.aberta === id ? null : id; return atPainel(); }
      if ((x = d('apagar'))) return atFazer('at_acao_apagar', { p_id: Number(x.dataset.apagar) });
      if (d('editar')) return atForm(r);
      if (d('impedir')) return atImpedir(r);
      if (d('resolver')) return atFazer('at_salvar', { p: { id: r.id, impedimento: '' } });
      return undefined;
    }
    if ((x = d('cidade'))) { const g = $(`[data-grupo="${CSS.escape(x.dataset.cidade)}"]`, raiz); g?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const b = $('[data-id]', g); return b && atSelecionar(Number(b.dataset.id)); }
    if ((x = d('id'))) { const id = Number(x.dataset.id); return atSelecionar(AT.sel === id && !x.dataset.acao ? null : id, Number(x.dataset.acao) || null); }
    return undefined;
  };
  raiz.addEventListener('click', abrir);
  raiz.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('article,tr,[role=button]')) { e.preventDefault(); abrir(e); } });
  raiz.addEventListener('input', (e) => { if (e.target.id === 'at-q') { AT.q = e.target.value; atCorpo(); } });
  raiz.addEventListener('change', (e) => {
    if (e.target.dataset.era) { const m = $('.mot', e.target.form); m.hidden = e.target.value === e.target.dataset.era; $('select', m).required = !m.hidden; return; }
    if (e.target.id === 'at-base') AT.base = e.target.value; else if (e.target.id === 'at-resp') AT.resp = e.target.value; else if (e.target.id === 'at-prio') AT.prio = e.target.value; else if (e.target.dataset.motivo) { atFazer('at_reprog_motivo', { p_id: Number(e.target.dataset.motivo), p_motivo: e.target.value }).then((x) => x && toast(e.target.value === '#correcao' ? 'Tirada da conta.' : 'Motivo salvo.')); return; } else return; atDesenhar(); });
  raiz.addEventListener('submit', async (e) => {
    e.preventDefault(); const p = Object.fromEntries(new FormData(e.target));
    if (e.target.id === 'at-nova') { p.regulador_id = AT.sel; if (await atFazer('at_acao_salvar', { p })) toast('Ação adicionada.'); }
    else if (e.target.dataset.form) { p.id = e.target.dataset.form; AT.aberta = null; if (await atFazer('at_prazo_salvar', { p })) toast('Ação salva.'); }
  });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && App.rota === 'at' && AT.sel && !$('.modal')) atSelecionar(null); });
