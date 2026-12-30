/* =====================================================================
   Banco de Horas dentro do painel: painel, ficha, folgas e importação do ponto
   As regras de quem vê o quê vêm do banco (mesmas do sistema em Streamlit).
   ===================================================================== */
'use strict';

const BH_ABERTAS = ['programada', 'reprogramada', 'pendente'];   // entram no saldo projetado
const BH_APROVADAS = ['programada', 'reprogramada'];              // aprovadas, o ponto ainda não cobriu
const bhPeloPonto = (f) => f.status === 'realizada' && /^Realizada pelo ponto/.test(f.justificativa || '');
// horas da folga: as realizadas quando já aconteceu (inclusive revisada), senão as previstas
const bhHorasFolga = (f) => (['realizada', 'parcial'].includes(f.status) && f.horas_realizadas != null ? f.horas_realizadas : f.horas_previstas);
const bhRotStatus = (f) => (bhPeloPonto(f) ? 'Realizada (pelo ponto)' : BH_STATUS[f.status]);
const BH_INATIVA = ['cancelada', 'recusada'];
const BH_STATUS = { programada: 'Programada', reprogramada: 'Reprogramada', pendente: 'Aguardando aprovação', realizada: 'Realizada', parcial: 'Parcialmente realizada', cancelada: 'Cancelada', recusada: 'Recusada' };
const BH_MOD = { dia: 'Dia inteiro', meio_periodo: 'Meio período', horas: 'Horas' };
const BH_SEM = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const BH_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const BH_COR = { azul: '#1A4468', azulClaro: '#7FB8E8', vermelho: '#C8352E', verde: '#1D7F46', cinza: '#98A2B3' };
const BH_CORES_GRUPO = ['#1A4468', '#7FB8E8', '#E7B95B', '#8E7CC3', '#4FA38A', '#D97B52'];

const BH = { dados: null, quando: 0 };
const stBH = { pontosAberto: true, aba: 'pessoas', regional: '', base: '', sit: '', busca: '', de: null, ate: null, dia: null };

const bhPodeEditar = () => ['administrador', 'executivo', 'gerente'].includes(App.bh?.perfil);
const bhEhAdmin = () => App.bh?.perfil === 'administrador';
// horas sempre em horas e minutos (7,5 → 7h30; −0,44 → −0h26), como a turma lê no ponto
const fmtN = (v) => {
  const n = Number(v || 0); const t = Math.round(Math.abs(n) * 60); const h = Math.floor(t / 60); const m = t % 60;
  return `${n < 0 && t > 0 ? '-' : ''}${h}h${m ? String(m).padStart(2, '0') : ''}`;
};
const fmtH = (v) => fmtN(v);
const sg = (v) => (v > 0.005 ? '+' : '') + fmtN(v);
const clsSaldo = (v) => (v < -0.005 ? 'bh-neg' : v > 0.005 ? 'bh-pos' : '');
function nomeBonito(s) {
  let t = String(s || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  for (const p of [' De ', ' Da ', ' Do ', ' Dos ', ' Das ', ' E ']) t = t.split(p).join(p.toLowerCase());
  return t;
}
const rotDia = (iso) => `${iso.slice(8, 10)}/${BH_MES[Number(iso.slice(5, 7)) - 1]} ${BH_SEM[(diaSemana(iso) + 6) % 7]}`;
const semanaSeg = (iso) => (diaSemana(iso) + 6) % 7; // 0 = segunda

/* ---------- leitor/gravador de Excel (carrega só quando precisa) ---------- */
let _xlsx;
function carregarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  _xlsx ||= new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = () => ok(window.XLSX);
    s.onerror = () => { _xlsx = null; erro(new Error('Não consegui carregar o leitor de Excel. Verifique a internet.')); };
    document.head.appendChild(s);
  });
  return _xlsx;
}

/* ---------- dados ---------- */
async function bhCarregar(forcar = false) {
  if (!forcar && BH.dados && Date.now() - BH.quando < 120000) return BH.dados;
  const [pessoas, folgas, un, fer, par, jor, aus, sp, ult] = await Promise.all([
    buscarTudo(() => sb.from('v_colaborador').select('*').order('nome').order('id')),
    buscarTudo(() => sb.from('folga').select('id,colaborador_id,data,modalidade,horas_previstas,horas_realizadas,status,justificativa,versao,origem,pedido_em,decidido_em,decisao_motivo,cancelado_por,cancelado_em').order('data').order('id')),
    sb.from('unidade').select('id,nome,tipo,pai_id,responsavel').order('id'),
    sb.from('feriado').select('data,nome,unidade_id').order('data'),
    sb.from('parametro').select('chave,unidade_id,valor'),
    sb.from('jornada').select('*'),
    sb.from('rh_ausencia').select('id,colaborador_id,data_inicio,data_fim,motivo,status').in('status', ['pendente', 'aprovada']).not('colaborador_id', 'is', null),
    sb.from('colaborador').select('id,sem_ponto_motivo').eq('sem_ponto', true),
    sb.from('importacao').select('id,data_referencia,observacao').eq('status', 'confirmada').order('data_referencia', { ascending: false }).order('id', { ascending: false }).limit(1),
  ]);
  // quem não bate ponto (gerente, executivo, líder...) fica fora do painel
  if (sp.error) console.warn('Marcação de ponto indisponível:', sp.error.message);
  const semPonto = new Map((sp.data || []).map((x) => [x.id, x.sem_ponto_motivo || 'Não bate ponto']));
  for (const r of [un, fer, par, jor]) if (r.error) throw r.error;
  // ausências (atestado, treinamento...): um item por dia, só de quem tem cadastro no BH
  if (aus.error) console.warn('Ausências indisponíveis:', aus.error.message);
  const ausDias = [];
  (aus.data || []).forEach((a) => { for (let d = a.data_inicio; d <= a.data_fim; d = addDias(d, 1)) ausDias.push({ colaborador_id: a.colaborador_id, data: d, motivo: a.motivo, status: a.status }); });
  const num = (v) => (v == null ? null : Number(v));
  pessoas.forEach((p) => { for (const k of ['jornada_horas', 'saldo_atual', 'horas_programadas', 'saldo_projetado', 'folgas_pendentes', 'folgas_programadas']) p[k] = num(p[k]) ?? 0; });
  folgas.forEach((f) => { f.horas_previstas = num(f.horas_previstas); f.horas_realizadas = num(f.horas_realizadas); });
  const unidades = un.data;
  const nomeUn = new Map(unidades.map((u) => [u.id, u.nome]));
  const parametros = par.data.map((p) => ({ ...p, valor: Number(p.valor) }));
  const elevado = parametros.find((p) => p.chave === 'saldo_elevado' && p.unidade_id == null)?.valor ?? 20;
  const limites = {};
  parametros.filter((p) => p.chave === 'concentracao_max_pessoas').forEach((p) => { const n = nomeUn.get(p.unidade_id); if (n) limites[n] = p.valor; });
  // planilha "só positivos" (Detalhamento por colaborador): quem não veio nela está zerado ou negativo
  // e fica oculto até chegar uma planilha completa
  const vigente = ult.error ? null : ult.data?.[0] || null;
  const parcial = bhImportParcial(vigente);
  const oculto = (p) => parcial && (!p.data_referencia || p.data_referencia < vigente.data_referencia);
  BH.dados = {
    pessoas: pessoas.filter((p) => p.ativo !== false && !semPonto.has(p.id) && !oculto(p)), todas: pessoas, folgas, unidades,
    ocultos: pessoas.filter((p) => p.ativo !== false && !semPonto.has(p.id) && oculto(p)), vigente, parcial,
    semPonto: pessoas.filter((p) => p.ativo !== false && semPonto.has(p.id)).map((p) => ({ ...p, motivoPonto: semPonto.get(p.id) })),
    feriados: fer.data, jornadas: jor.data.map((j) => ({ ...j, horas_dia: Number(j.horas_dia), horas_meio_periodo: Number(j.horas_meio_periodo) })),
    elevado, limites, nomeUn, ausDias,
  };
  BH.quando = Date.now();
  return BH.dados;
}
const BH_PARCIAL = 'Só saldos positivos';
const bhImportParcial = (imp) => !!imp?.observacao?.startsWith(BH_PARCIAL);
// total do banco: soma só de quem está positivo. Saldo negativo não abate o banco da empresa.
const bhSomaPos = (l, k) => l.reduce((s, p) => s + Math.max(0, Number(p[k]) || 0), 0);
function bhInvalidar() { BH.dados = null; BH.pos = null; }

// feriados de uma pessoa: nacionais + os da base ou da regional dela
function bhFeriadosPessoa(D, p) {
  const m = {};
  D.feriados.forEach((f) => {
    const n = f.unidade_id == null ? null : D.nomeUn.get(f.unidade_id);
    if (f.unidade_id == null || n === p.unidade || n === p.regional) m[f.data] = f.nome;
  });
  return m;
}
// ausências de uma pessoa por dia: { 'AAAA-MM-DD': { motivo, status } }
function bhAusPessoa(D, id) {
  const m = {};
  (D.ausDias || []).forEach((a) => { if (a.colaborador_id === id && (!m[a.data] || a.status === 'aprovada')) m[a.data] = a; });
  return m;
}
const bhAusTxt = (a) => `${a.motivo}${a.status === 'pendente' ? ' (aguardando)' : ''}`;
function bhDiasPeriodo(de, ate, comFolga) {
  const out = [];
  for (let d = de; d <= ate; d = addDias(d, 1)) if (ehUtil(d) || comFolga.has(d)) out.push(d);
  return out;
}

// o cálculo do período (igual ao do Streamlit)
function bhCalcular(D, st) {
  const hoje = hojeSP();
  let escopo = D.pessoas.slice();
  if (st.regional) escopo = escopo.filter((p) => p.regional === st.regional);
  if (st.base) escopo = escopo.filter((p) => p.unidade === st.base);
  const validas = D.folgas.filter((f) => !BH_INATIVA.includes(f.status) && f.data >= st.de && f.data <= st.ate);
  const prog = {};
  // a planilha do ponto já traz tudo até a data de referência: folga até essa data (mesmo sem confirmar)
  // já está dentro do saldo do RH e não entra de novo na previsão
  const refDe = new Map(D.todas.map((p) => [p.id, p.data_referencia]));
  validas.filter((f) => BH_ABERTAS.includes(f.status)).forEach((f) => {
    const ref = refDe.get(f.colaborador_id); if (ref && f.data <= ref) return;
    const x = (prog[f.colaborador_id] ||= { h: 0, n: 0 }); x.h += f.horas_previstas; x.n += 1;
  });
  escopo = escopo.map((p) => {
    const x = prog[p.id] || { h: 0, n: 0 };
    const apos = p.saldo_atual - x.h;
    return { ...p, prog: x.h, qt: x.n, apos, sit: apos < -0.005 ? 'neg' : apos > 0.005 ? 'pos' : 'zero' };
  });
  let P = escopo;
  const b = st.busca.trim().toLowerCase();
  if (b) P = P.filter((p) => p.nome.toLowerCase().includes(b) || String(p.matricula).includes(b));
  if (st.sit) P = P.filter((p) => p.sit === st.sit);
  const ids = new Set(P.map((p) => p.id));
  const porId = new Map(escopo.map((p) => [p.id, p]));
  // concentração: dia × regional acima do limite
  const conc = {};
  const cont = {};
  const ausP = (D.ausDias || []).filter((a) => a.data >= st.de && a.data <= st.ate && porId.has(a.colaborador_id));
  [...validas, ...ausP].forEach((f) => { const p = porId.get(f.colaborador_id); if (!p) return; const k = `${f.data}|${p.regional}`; (cont[k] ||= new Set()).add(f.colaborador_id); });
  Object.entries(cont).forEach(([k, s]) => {
    const [d, g] = k.split('|'); const lim = D.limites[g];
    if (lim && s.size >= lim) (conc[d] ||= []).push(`${g}: ${s.size} pessoas, limite ${lim}`);
  });
  const aConfirmar = D.folgas.filter((f) => ids.has(f.colaborador_id) && BH_APROVADAS.includes(f.status) && f.data < hoje);
  const pedidos = D.folgas.filter((f) => ids.has(f.colaborador_id) && f.status === 'pendente');
  return { escopo, P, validas, conc, aConfirmar, pedidos, ids, porId, ausP };
}

/* ---------- Página: Painel do Banco de Horas ---------- */
Paginas.bh = async (alvo) => {
  if (location.hash.includes('?confirmar')) history.replaceState(null, '', '#/bh');
  alvo.innerHTML = '<div class="bloco-carregando"><div class="spinner"></div></div>';
  const [D, POS] = await Promise.all([bhCarregar(), bhPosicoes().catch((e) => { console.warn('Evolução do saldo indisponível:', e.message); return null; })]);
  let posicoes = POS;
  const hoje = hojeSP();
  if (!D.pessoas.length) { alvo.innerHTML = `<div class="card">${vazio('Nenhum colaborador no seu escopo do Banco de Horas.', 'relogio')}</div>`; return; }
  if (!stBH.de) {
    const datas = D.folgas.map((f) => f.data).sort();
    const primeiro = datas[0] && datas[0] < hoje ? datas[0] : hoje;
    const ultimo = datas.length && datas[datas.length - 1] > hoje ? datas[datas.length - 1] : hoje;
    stBH.de = inicioMes(primeiro); stBH.ate = fimMes(ultimo);
  }
  const ref = D.pessoas.map((p) => p.data_referencia).filter(Boolean).sort().pop();
  const escopoTxt = App.bh.unidade_id ? (D.nomeUn.get(App.bh.unidade_id) || '') : 'toda a gerência';
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Banco de Horas</h1><p>${esc(PERFIL_BH_ROT[App.bh.perfil])} · você vê: ${esc(escopoTxt)} · saldo da posição de ${ref ? fmtData(ref) : '—'} mais as movimentações registradas</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="bh-atual">${ic('historico')} Atualizar</button><button class="btn btn-escuro" id="bh-excel">${ic('baixar')} Baixar Excel</button></div></div>
    <div class="card"><div class="filtros" id="bh-filtros"></div></div>
    <div id="bh-corpo" class="mt"></div>`;
  alvo.querySelector('#bh-atual').onclick = async () => { bhInvalidar(); await Paginas.bh(alvo); toast('Dados atualizados.'); };

  const regs = [...new Set(D.pessoas.map((p) => p.regional).filter(Boolean))].sort();
  const desenhaFiltros = () => {
    // só bases de verdade: equipe ligada direto à regional (AT Sul, Gerência Sul) se filtra pela Regional
    // no BH a regional tem nome próprio (Regional Floriano, AT Sul, Gerência Sul): nunca entra como base
    const bases = [...new Set(D.pessoas.filter((p) => (!stBH.regional || p.regional === stBH.regional) && p.unidade !== p.regional).map((p) => p.unidade))].sort();
    if (stBH.base && !bases.includes(stBH.base)) stBH.base = '';
    alvo.querySelector('#bh-filtros').innerHTML = `
      <div class="campo"><label>Regional</label><select class="input" data-b="regional" ${regs.length === 1 ? 'disabled' : ''}><option value="">Todas</option>${regs.map((r) => `<option ${stBH.regional === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
      <div class="campo"><label>Base</label><select class="input" data-b="base" ${bases.length <= 1 ? 'disabled' : ''}><option value="">Todas</option>${bases.map((r) => `<option ${stBH.base === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
      <div class="campo"><label>Situação</label><select class="input" data-b="sit">${[['', 'Todas'], ['neg', 'Horas faltando'], ['pos', 'Horas sobrando'], ['zero', 'Zerado']].map(([k, r]) => `<option value="${k}" ${stBH.sit === k ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="campo"><label>Folgas de</label><input type="date" class="input" data-b="de" value="${stBH.de}"></div>
      <div class="campo"><label>até</label><input type="date" class="input" data-b="ate" value="${stBH.ate}"></div>
      <div class="campo largo"><label>Buscar</label><input class="input" data-b="busca" placeholder="Nome ou matrícula" value="${esc(stBH.busca)}"></div>`;
    alvo.querySelectorAll('[data-b]').forEach((el) => {
      const ev = el.dataset.b === 'busca' ? 'input' : 'change';
      let t;
      el.addEventListener(ev, () => {
        clearTimeout(t);
        t = setTimeout(() => {
          stBH[el.dataset.b] = el.value;
          if (el.dataset.b === 'regional') stBH.base = '';
          if (stBH.de > stBH.ate) [stBH.de, stBH.ate] = [stBH.ate, stBH.de];
          if (el.dataset.b !== 'busca') desenhaFiltros();
          desenhar();
        }, el.dataset.b === 'busca' ? 250 : 0);
      });
    });
  };

  let C;
  const desenhar = () => {
    C = bhCalcular(D, stBH);
    const corpo = alvo.querySelector('#bh-corpo');
    if (!C.P.length) { corpo.innerHTML = `<div class="card">${vazio('Nenhum colaborador com esses filtros.', 'usuarios')}</div>`; return; }
    const P = C.P;
    const N = P.filter((p) => p.sit === 'neg'); const Z = P.filter((p) => p.sit === 'zero'); const S = P.filter((p) => p.sit === 'pos');
    const soma = (l, k) => l.reduce((s, p) => s + p[k], 0);
    const pontos = [];
    const nElev = P.filter((p) => p.apos >= D.elevado).length;
    if (nElev) pontos.push(`<b>${nElev}</b> com saldo elevado: ${fmtN(D.elevado)} ou mais mesmo depois das folgas programadas`);
    if (N.length) pontos.push(`<b>${N.length}</b> ficam com horas faltando se as folgas do período forem cumpridas`);
    const nNeg = P.filter((p) => p.saldo_atual < 0).length;
    if (nNeg) pontos.push(`<b>${nNeg}</b> já estão com saldo negativo`);
    if (C.pedidos.length) pontos.push(`<b>${C.pedidos.length}</b> pedido(s) de folga aguardando aprovação${bhDecide() ? ' (veja em Para aprovar)' : ''}`);
    const nConc = Object.keys(C.conc).length;
    if (nConc) pontos.push(`<b>${nConc}</b> dia(s) com concentração de folgas acima do limite: ${Object.keys(C.conc).sort().map((d) => `${rotDia(d)} (${C.conc[d].join('; ')})`).map(esc).join(' · ')}`);
    const nJor = P.filter((p) => !p.jornada_confirmada).length;
    if (nJor) pontos.push(`<b>${nJor}</b> jornadas ainda a confirmar`);
    if (D.ocultos?.length) pontos.push(`<b>${D.ocultos.length}</b> pessoa(s) com saldo zerado ou negativo estão ocultas: a planilha de ${fmtData(D.vigente.data_referencia)} só traz saldo positivo · <a href="#" id="bh-ocultos">ver quem</a>`);
    if (D.semPonto?.length) pontos.push(`<b>${D.semPonto.length}</b> pessoa(s) que não batem ponto estão fora do painel · <a href="#" id="bh-semponto">ver quem</a>`);
    const abas = [['pessoas', 'Pessoas'], ['dias', 'Folgas por dia'], ['escala', 'Escala'], ['bases', 'Por base'], ['graficos', 'Gráficos']];
    if (stBH.aba === 'confirmar') stBH.aba = 'pessoas';
    corpo.innerHTML = `
      <div class="kpis">
        <div class="kpi" style="--kpi-cor:#2B3F55"><div class="kpi-rot">Colaboradores</div><div class="kpi-val">${P.length}</div></div>
        <div class="kpi" style="--kpi-cor:#2F6F9F"><div class="kpi-rot">Saldo atual</div><div class="kpi-val">${fmtH(bhSomaPos(P, 'saldo_atual'))}</div><div class="kpi-det">${(() => { const ng = P.filter((p) => p.saldo_atual < -0.005); return ng.length ? `soma de quem está positivo · ${ng.length} negativo(s) (${fmtN(soma(ng, 'saldo_atual'))}) fora da conta` : 'soma de quem está positivo'; })()}</div></div>
        <div class="kpi" style="--kpi-cor:#1A4468"><div class="kpi-rot">Folgas no período</div><div class="kpi-val">${fmtH(soma(P, 'prog'))}</div></div>
        <div class="kpi" style="--kpi-cor:#5E7489"><div class="kpi-rot">Após as folgas</div><div class="kpi-val">${fmtH(bhSomaPos(P, 'apos'))}</div><div class="kpi-det">soma de quem continua positivo depois das folgas</div></div>
        <div class="kpi" style="--kpi-cor:${BH_COR.vermelho}"><div class="kpi-rot">Faltando (${N.length})</div><div class="kpi-val">${fmtH(Math.abs(soma(N, 'apos')))}</div><div class="kpi-det">${N.length} ficam negativos</div></div>
        <div class="kpi" style="--kpi-cor:${BH_COR.verde}"><div class="kpi-rot">Sobrando (${S.length})</div><div class="kpi-val">${fmtH(soma(S, 'apos'))}</div><div class="kpi-det">${S.length} continuam com saldo</div></div>
      </div>
      ${pontos.length ? `<details class="bh-pontos bh-recolhe mt" id="bh-pontos"${stBH.pontosAberto ? ' open' : ''}><summary>${ic('alerta')} Pontos de atenção (${pontos.length})</summary><ul>${pontos.map((p) => `<li>${p}</li>`).join('')}</ul></details>` : ''}
      <div class="abas mt">${abas.map(([k, r]) => `<button data-aba="${k}" class="${stBH.aba === k ? 'ativo' : ''}">${r}</button>`).join('')}</div>
      <div id="bh-aba"></div>`;
    corpo.querySelector('#bh-pontos')?.addEventListener('toggle', (e) => { stBH.pontosAberto = e.target.open; });
    corpo.querySelectorAll('.abas button').forEach((b) => b.onclick = () => { stBH.aba = b.dataset.aba; desenhar(); });
    corpo.querySelector('#bh-ocultos')?.addEventListener('click', (e) => { e.preventDefault(); bhListaOcultos(D); });
    corpo.querySelector('#bh-semponto')?.addEventListener('click', (e) => { e.preventDefault(); bhListaSemPonto(D, async () => { bhInvalidar(); const D2 = await bhCarregar(); Object.assign(D, D2); desenhar(); }); });
    const aba = corpo.querySelector('#bh-aba');
    ({ pessoas: bhAbaPessoas, confirmar: bhAbaConfirmar, dias: bhAbaDias, escala: bhAbaEscala, bases: bhAbaBases, graficos: bhAbaGraficos })[stBH.aba](aba, D, C, { N, Z, S, posicoes, escopoTxt: stBH.base || stBH.regional || escopoTxt, recarregar: async () => { bhInvalidar(); const D2 = await bhCarregar(); Object.assign(D, D2); desenhar(); } });
  };
  alvo.querySelector('#bh-excel').onclick = () => bhExcel(C);
  desenhaFiltros();
  desenhar();
};

/* ----- evolução do saldo acumulado: uma posição por planilha importada ----- */
async function bhPosicoes() {
  if (BH.pos && Date.now() - BH.posQuando < 120000) return BH.pos;
  const imp = await sb.from('importacao').select('id,data_referencia').eq('status', 'confirmada');
  if (imp.error) throw imp.error;
  const ids = (imp.data || []).map((i) => i.id);
  const pos = ids.length ? await buscarTudo(() => sb.from('posicao_saldo').select('id,colaborador_id,importacao_id,data_referencia,saldo_horas').in('importacao_id', ids).order('id')) : [];
  // mesma data importada duas vezes: vale a planilha mais nova
  const porData = new Map();
  pos.forEach((r) => {
    const m = porData.get(r.data_referencia) || new Map(); porData.set(r.data_referencia, m);
    const a = m.get(r.colaborador_id);
    if (!a || r.importacao_id > a.importacao_id) m.set(r.colaborador_id, { importacao_id: r.importacao_id, saldo: Number(r.saldo_horas) });
  });
  BH.pos = porData; BH.posQuando = Date.now();
  return porData;
}
function bhSerieEvolucao(porData, ids) {
  return [...porData.keys()].sort().map((d) => {
    let total = 0, n = 0, neg = 0, hNeg = 0;
    porData.get(d).forEach((v, id) => { if (!ids.has(id)) return; total += Math.max(0, v.saldo); n++; if (v.saldo < -0.005) { neg++; hNeg += v.saldo; } });
    return { d, total, n, neg, hNeg };
  }).filter((x) => x.n > 0);
}
function bhEscalaY(min, max) {
  if (max - min < 1) { min -= 5; max += 5; }
  const folga = (max - min) * 0.15; min -= folga; max += folga;
  const bruto = (max - min) / 4; const pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((k) => k >= bruto);
  const ini = Math.floor(min / passo) * passo; const fim = Math.ceil(max / passo) * passo;
  const ticks = []; for (let v = ini; v <= fim + passo / 2; v += passo) ticks.push(Math.round(v * 100) / 100);
  return { min: ini, max: fim, ticks };
}
const bhDiaMes = (iso) => `${iso.slice(8, 10)}/${BH_MES[Number(iso.slice(5, 7)) - 1]}`;

/* gráfico de linha de uma série: pts = [{ x: rótulo, x2: 2ª linha do eixo, v: valor }]
   degrau: o valor muda de uma vez no dia (projeção das folgas) */
function bhLinha(el, { pts, dica, degrau = false, aria }) {
  const W = Math.max(280, el.clientWidth), H = 260, mL = 54, mR = 12, mT = 30, mB = 46, pX = 34;
  const n = pts.length;
  const vals = pts.map((p) => p.v);
  const E = bhEscalaY(Math.min(...vals), Math.max(...vals));
  if (E.min < 0 && E.max > 0 && !E.ticks.includes(0)) E.ticks.push(0);
  const x = (i) => mL + pX + (n === 1 ? 0 : (i * (W - mL - mR - 2 * pX)) / (n - 1));
  const y = (v) => mT + ((E.max - v) * (H - mT - mB)) / (E.max - E.min);
  const rotTodos = n <= 8;
  const passoX = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((W - mL - mR) / 64))));
  const linha = pts.map((p, i) => (i ? `${degrau ? `L${x(i).toFixed(1)},${y(pts[i - 1].v).toFixed(1)}` : ''}L` : 'M') + `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const base = y(E.min);
  const area = `${linha}L${x(n - 1).toFixed(1)},${base.toFixed(1)}L${x(0).toFixed(1)},${base.toFixed(1)}Z`;
  el.innerHTML = `<div class="bh-ev-graf"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">
    ${E.ticks.map((t) => `<line x1="${mL}" x2="${W - mR}" y1="${y(t)}" y2="${y(t)}" stroke="${Math.abs(t) < 0.001 ? '#98A2B3' : '#E9EDF2'}" stroke-width="1"/>
      <text x="${mL - 8}" y="${y(t) + 4}" text-anchor="end" class="bh-ev-eixo">${fmtN(t)}</text>`).join('')}
    <path d="${area}" fill="#1A4468" opacity=".07"/>
    <path d="${linha}" fill="none" stroke="#1A4468" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <line class="bh-ev-guia" x1="0" x2="0" y1="${mT - 6}" y2="${H - mB}" stroke="#7C8B9A" stroke-dasharray="3 3" style="display:none"/>
    ${pts.map((p, i) => {
      // rótulo do eixo: um a cada passoX, sempre o último, sem encostar no penúltimo
      const mostraX = i === n - 1 || (i % passoX === 0 && n - 1 - i >= Math.ceil(passoX / 2));
      const ult = i === n - 1;
      return `<circle cx="${x(i)}" cy="${y(p.v)}" r="${n > 25 ? 3.5 : 4.5}" fill="#1A4468" stroke="#fff" stroke-width="2"/>
      ${rotTodos || ult || i === 0 ? (degrau
        // degrau: o rótulo fica em cima do trecho reto, longe da descida
        ? `<text x="${ult ? x(i) - 10 : x(i) + 8}" y="${ult ? y(p.v) + 4 : y(p.v) - 9}" text-anchor="${ult ? 'end' : 'start'}" class="bh-ev-val">${fmtN(p.v)}</text>`
        : `<text x="${x(i)}" y="${y(p.v) - 11}" text-anchor="${ult && !rotTodos ? 'end' : i === 0 && !rotTodos ? 'start' : 'middle'}" class="bh-ev-val">${fmtN(p.v)}</text>`) : ''}
      ${mostraX ? `<text x="${x(i)}" y="${H - mB + 18}" text-anchor="middle" class="bh-ev-eixo">${esc(p.x)}</text>
      ${p.x2 ? `<text x="${x(i)}" y="${H - mB + 33}" text-anchor="middle" class="bh-ev-dv">${esc(p.x2)}</text>` : ''}` : ''}`;
    }).join('')}
    ${pts.map((p, i) => { const a = i ? (x(i - 1) + x(i)) / 2 : mL; const b = i < n - 1 ? (x(i) + x(i + 1)) / 2 : W; return `<rect class="bh-ev-alvo" data-i="${i}" x="${a}" y="0" width="${b - a}" height="${H}" fill="transparent"/>`; }).join('')}
  </svg><div class="bh-ev-dica" style="display:none"></div></div>`;
  el.dataset.w = el.clientWidth;
  const graf = el.querySelector('.bh-ev-graf'); const caixa = el.querySelector('.bh-ev-dica'); const guia = el.querySelector('.bh-ev-guia');
  const mostrar = (i) => {
    guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.style.display = '';
    caixa.innerHTML = dica(i); caixa.style.display = '';
    const esq = x(i) + 14 + caixa.offsetWidth > W ? x(i) - 14 - caixa.offsetWidth : x(i) + 14;
    caixa.style.left = `${Math.max(0, esq)}px`; caixa.style.top = `${Math.max(0, Math.min(H - caixa.offsetHeight, y(pts[i].v) - 40))}px`;
  };
  el.querySelectorAll('.bh-ev-alvo').forEach((r) => { r.addEventListener('pointerenter', () => mostrar(Number(r.dataset.i))); r.addEventListener('click', () => mostrar(Number(r.dataset.i))); });
  graf.addEventListener('pointerleave', () => { caixa.style.display = 'none'; guia.style.display = 'none'; });
}
const bhLinhaDica = (titulo, linhas) => `<b>${titulo}</b>${linhas.filter(Boolean).map(([r, v]) => `<div class="bh-ev-dica-l"><span>${r}</span><b>${v}</b></div>`).join('')}`;
const bhVar = (v) => `${v > 0.005 ? '▲ ' : v < -0.005 ? '▼ ' : ''}${sg(v)}`;

/* ----- aba Gráficos ----- */
function bhAbaGraficos(aba, D, C, X) {
  aba.innerHTML = `
    <div class="card bh-ev" id="bh-g-evol"></div>
    <div class="card mt bh-ev" id="bh-g-proj"></div>
    <div class="bh-g-dupla mt">
      <div class="card bh-ev" id="bh-g-faixas"></div>
      <div class="card bh-ev" id="bh-g-top"></div>
    </div>`;
  const desenha = () => {
    bhGraficoEvolucao(aba.querySelector('#bh-g-evol'), X.posicoes, C.escopo, X.escopoTxt);
    bhGraficoProjecao(aba.querySelector('#bh-g-proj'), D, C, X.escopoTxt);
  };
  bhGraficoFaixas(aba.querySelector('#bh-g-faixas'), D, C);
  bhGraficoTop(aba.querySelector('#bh-g-top'), D, C, X.recarregar);
  desenha();
  // só redesenha se a largura mudar de verdade (no celular a barra do navegador dispara resize)
  BH.redimGraf = () => { const g = aba.querySelector('.bh-ev-plot'); if (aba.isConnected && g && Number(g.dataset.w) !== g.clientWidth) desenha(); };
  if (!BH.ouveRedim) { BH.ouveRedim = true; let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => BH.redimGraf?.(), 200); }); }
}

/* 3) quantas pessoas em cada faixa de saldo, hoje e depois das folgas */
function bhGraficoFaixas(el, D, C) {
  const el20 = D.elevado || 20;
  const F = [
    { rot: 'Negativo', ok: (v) => v < -0.005 },
    { rot: 'Até 10h', ok: (v) => v >= -0.005 && v < 10 },
    { rot: `10h a ${fmtN(el20)}`, ok: (v) => v >= 10 && v < el20 },
    { rot: `${fmtN(el20)} a 40h`, ok: (v) => v >= el20 && v < Math.max(40, el20 + 1) },
    { rot: `${fmtN(Math.max(40, el20 + 1))} ou mais`, ok: (v) => v >= Math.max(40, el20 + 1) },
  ].map((f) => ({ ...f, agora: C.P.filter((p) => f.ok(p.saldo_atual)), apos: C.P.filter((p) => f.ok(p.apos)) }));
  const max = Math.max(1, ...F.flatMap((f) => [f.agora.length, f.apos.length]));
  const nomes = (l) => l.length ? l.slice(0, 12).map((p) => nomeBonito(p.nome)).join(', ') + (l.length > 12 ? ` e mais ${l.length - 12}` : '') : 'ninguém';
  el.innerHTML = `<div class="bh-ev-cab"><div><h3>Pessoas por faixa de saldo</h3><div class="small muted">Hoje e depois das folgas do período · ${C.P.length} pessoas</div></div></div>
    <div class="bh-leg"><span><i style="background:#7FB8E8"></i>Hoje</span><span><i style="background:#1A4468"></i>Após as folgas</span></div>
    <div class="bh-faixas">${F.map((f) => `<div class="bh-faixa">
      <div class="bh-faixa-barras">
        ${[['agora', '#7FB8E8', 'Hoje'], ['apos', '#1A4468', 'Após as folgas']].map(([k, cor, r]) => `<div class="bh-faixa-col" title="${esc(`${f.rot} · ${r}: ${f[k].length} pessoa(s)
${nomes(f[k])}`)}">
          <span class="bh-faixa-n">${f[k].length}</span><div class="bh-faixa-b" style="height:${(f[k].length / max) * 100}%;background:${cor}"></div></div>`).join('')}
      </div></div>`).join('')}</div>
    <div class="bh-faixas-rot">${F.map((f) => `<div>${esc(f.rot)}</div>`).join('')}</div>
    <div class="small muted mt-s">Passe o mouse numa barra para ver quem está nela. Saldo elevado: ${fmtN(el20)} ou mais.</div>`;
}

/* 4) quem continua com mais horas mesmo depois das folgas */
function bhGraficoTop(el, D, C, recarregar) {
  const L = C.P.slice().sort((a, b) => b.apos - a.apos).slice(0, 10).filter((p) => p.apos > 0.005);
  const max = Math.max(1, ...L.map((p) => Math.max(p.saldo_atual, p.apos)));
  el.innerHTML = `<div class="bh-ev-cab"><div><h3>Quem mais acumula</h3><div class="small muted">Os 10 maiores saldos depois das folgas do período · clique para abrir a ficha</div></div></div>
    <div class="bh-leg"><span><i style="background:#1A4468"></i>Após as folgas</span><span><i style="background:#D6E6F5"></i>Hoje</span></div>
    ${L.length ? `<div class="bh-top">${L.map((p) => `<div class="bh-top-l clicavel" data-ficha="${p.id}" title="${esc(`${nomeBonito(p.nome)} · ${p.unidade}\nHoje ${fmtN(p.saldo_atual)} · folgas ${fmtN(p.prog)} · após ${fmtN(p.apos)}`)}">
        <div class="bh-top-nome"><b>${esc(nomeBonito(p.nome))}</b><span class="small muted">${esc(p.unidade)}</span></div>
        <div class="bh-top-trilho"><div class="bh-top-hoje" style="width:${(Math.max(0, p.saldo_atual) / max) * 100}%"></div><div class="bh-top-apos" style="width:${(p.apos / max) * 100}%"></div></div>
        <div class="bh-top-v num"><b>${fmtN(p.apos)}</b>${p.prog > 0.005 ? `<span class="small muted">hoje ${fmtN(p.saldo_atual)}</span>` : '<span class="small muted">sem folga</span>'}</div>
      </div>`).join('')}</div>` : '<div class="small muted" style="padding:14px 0">Ninguém fica com saldo positivo depois das folgas.</div>'}`;
  el.querySelectorAll('[data-ficha]').forEach((r) => r.onclick = () => bhFicha(Number(r.dataset.ficha), recarregar));
}

/* 1) saldo acumulado em cada planilha importada */
function bhGraficoEvolucao(el, porData, pessoas, escopoTxt) {
  if (!porData) { el.innerHTML = `<h3 class="bh-ev-tit">Evolução do saldo acumulado</h3><div class="small muted">Não consegui carregar as planilhas importadas. Clique em Atualizar.</div>`; return; }
  const S = bhSerieEvolucao(porData, new Set(pessoas.map((p) => p.id)));
  const v = S.length >= 2 ? S[S.length - 1].total - S[S.length - 2].total : null;
  el.innerHTML = `<div class="bh-ev-cab"><div><h3>Evolução do saldo acumulado</h3><div class="small muted">Soma dos saldos positivos de cada planilha do ponto importada (negativo não abate) · ${esc(escopoTxt)} · conta quem está hoje no painel</div></div>
      ${v != null ? `<div class="bh-ev-var"><span class="small muted">desde a planilha anterior</span><b>${bhVar(v)}</b></div>` : ''}</div>
    <div class="bh-ev-plot"></div>`;
  const plot = el.querySelector('.bh-ev-plot');
  if (S.length < 2) {
    plot.innerHTML = `<div class="small muted" style="padding:14px 0 4px">${S.length ? `Só tem uma planilha importada até agora (${fmtData(S[0].d)}: <b>${fmtN(S[0].total)}</b>). O gráfico aparece a partir da segunda.` : 'Nenhuma planilha do ponto importada ainda.'}</div>`;
    return;
  }
  bhLinha(plot, {
    aria: 'Evolução do saldo acumulado do banco de horas',
    pts: S.map((p, i) => ({ v: p.total, x: bhDiaMes(p.d), x2: i ? sg(p.total - S[i - 1].total) : '' })),
    dica: (i) => { const p = S[i]; return bhLinhaDica(`Planilha até ${fmtData(p.d)}`, [['Saldo acumulado', fmtN(p.total)], i && [`Desde ${bhDiaMes(S[i - 1].d)}`, sg(p.total - S[i - 1].total)], ['Pessoas', p.n], ['Com saldo negativo', p.neg ? `${p.neg} (${fmtN(p.hNeg)}, fora da soma)` : 0]]); },
  });
  el.insertAdjacentHTML('beforeend', `<details class="bh-ev-tab"><summary class="small">Ver em tabela</summary><div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Planilha até</th><th class="r">Saldo acumulado</th><th class="r">Variação</th><th class="r">Pessoas</th><th class="r">Com saldo negativo</th></tr></thead><tbody>
      ${S.map((p, i) => ({ p, i })).reverse().map(({ p, i }) => `<tr><td class="nowrap">${fmtData(p.d)}</td><td class="r num"><b>${fmtN(p.total)}</b></td><td class="r num">${i ? sg(p.total - S[i - 1].total) : '—'}</td><td class="r num">${p.n}</td><td class="r num">${p.neg}${p.neg ? ` <span class="small muted">(${fmtN(p.hNeg)})</span>` : ''}</td></tr>`).join('')}
    </tbody></table></div></details>`);
}

/* 2) como o saldo fica à medida que as folgas do período forem tiradas */
function bhSerieProjecao(D, C) {
  const refDe = new Map(D.todas.map((p) => [p.id, p.data_referencia]));
  const saldo = new Map(C.P.map((p) => [p.id, p.saldo_atual]));
  const porDia = new Map();
  C.validas.filter((f) => BH_ABERTAS.includes(f.status) && saldo.has(f.colaborador_id)).forEach((f) => {
    const ref = refDe.get(f.colaborador_id); if (ref && f.data <= ref) return;   // a planilha já cobriu
    const d = porDia.get(f.data) || { h: 0, pessoas: new Set(), pend: 0 }; porDia.set(f.data, d);
    d.h += f.horas_previstas; d.pessoas.add(f.colaborador_id); if (f.status === 'pendente') d.pend += f.horas_previstas;
    d.lista = d.lista || []; d.lista.push(f);
  });
  const negs = () => [...saldo.values()].filter((v) => v < -0.005).length;
  const pos = () => [...saldo.values()].reduce((s, v) => s + Math.max(0, v), 0);
  const S = [{ d: null, total: pos(), h: 0, n: 0, pend: 0, neg: negs() }];
  [...porDia.keys()].sort().forEach((dt) => {
    const d = porDia.get(dt);
    d.lista.forEach((f) => saldo.set(f.colaborador_id, saldo.get(f.colaborador_id) - f.horas_previstas));
    S.push({ d: dt, total: pos(), h: d.h, n: d.pessoas.size, pend: d.pend, neg: negs() });
  });
  return S;
}
function bhGraficoProjecao(el, D, C, escopoTxt) {
  const S = bhSerieProjecao(D, C);
  const fim = S[S.length - 1];
  const pend = S.reduce((s, p) => s + p.pend, 0);
  el.innerHTML = `<div class="bh-ev-cab"><div><h3>Saldo após as folgas</h3><div class="small muted">Soma de quem está positivo: começa no saldo atual e desce a cada dia de folga de ${fmtData(stBH.de)} a ${fmtData(stBH.ate)} (aprovadas e pedidos) · ${esc(escopoTxt)}${C.P.length !== C.escopo.length ? ` · ${C.P.length} pessoas nos filtros` : ''}</div></div>
      ${S.length > 1 ? `<div class="bh-ev-var"><span class="small muted">ao fim das folgas</span><b>${fmtN(fim.total)}</b></div>` : ''}</div>
    <div class="bh-ev-plot"></div>`;
  const plot = el.querySelector('.bh-ev-plot');
  if (S.length < 2) { plot.innerHTML = `<div class="small muted" style="padding:14px 0 4px">Nenhuma folga a tirar no período (${fmtData(stBH.de)} a ${fmtData(stBH.ate)}). O saldo fica em <b>${fmtN(S[0].total)}</b>. Mude as datas "Folgas de / até" para ver outro período.</div>`; return; }
  bhLinha(plot, {
    degrau: true,
    aria: 'Saldo do banco de horas depois das folgas programadas',
    pts: S.map((p, i) => ({ v: p.total, x: i ? bhDiaMes(p.d) : 'Agora', x2: i ? `−${fmtN(p.h)}` : '' })),
    dica: (i) => {
      const p = S[i];
      if (!i) return bhLinhaDica('Agora', [['Saldo atual', fmtN(p.total)], ['Pessoas', C.P.length], ['Com saldo negativo', p.neg]]);
      return bhLinhaDica(`Depois de ${rotDia(p.d)}`, [['Saldo', fmtN(p.total)], ['Folgas no dia', `${fmtN(p.h)} · ${p.n} pessoa(s)`], p.pend > 0.005 && ['Ainda em pedido', fmtN(p.pend)], ['Com saldo negativo', p.neg]]);
    },
  });
  el.insertAdjacentHTML('beforeend', `<div class="small muted mt-s">${S.length - 1} dia(s) com folga · ${fmtN(S.reduce((a, p) => a + p.h, 0))} de folgas${pend > 0.005 ? `, das quais ${fmtN(pend)} ainda são pedidos aguardando aprovação` : ''} · ${fim.neg} pessoa(s) terminam com saldo negativo.</div>
    <details class="bh-ev-tab"><summary class="small">Ver em tabela</summary><div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Dia</th><th class="r">Folgas no dia</th><th class="r">Pessoas</th><th class="r">Saldo depois</th><th class="r">Com saldo negativo</th></tr></thead><tbody>
      <tr><td>Agora</td><td class="r num">—</td><td class="r num">${C.P.length}</td><td class="r num"><b>${fmtN(S[0].total)}</b></td><td class="r num">${S[0].neg}</td></tr>
      ${S.slice(1).map((p) => `<tr><td class="nowrap">${esc(rotDia(p.d))}</td><td class="r num">${fmtN(p.h)}${p.pend > 0.005 ? ` <span class="small muted">(${fmtN(p.pend)} em pedido)</span>` : ''}</td><td class="r num">${p.n}</td><td class="r num"><b>${fmtN(p.total)}</b></td><td class="r num">${p.neg}</td></tr>`).join('')}
    </tbody></table></div></details>`);
}

/* ----- aba Pessoas ----- */
function bhTabela(lista, cor) {
  if (!lista.length) return '<div class="small muted">Ninguém nesta situação com os filtros atuais.</div>';
  return `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Colaborador</th><th>Base</th><th class="r">Saldo atual</th><th class="r">Folgas</th><th class="r">Dias de folga</th><th class="r">Saldo após</th></tr></thead><tbody>
    ${lista.map((p) => `<tr class="clicavel" data-ficha="${p.id}"><td><b>${esc(nomeBonito(p.nome))}</b>${p.apos >= BH.dados.elevado ? ` <span class="chip" style="background:#FCEBD8;color:#A0520F" title="${esc(`Continua com ${fmtN(p.apos)} depois das folgas programadas`)}">saldo elevado</span>` : ''}</td><td>${esc(p.unidade)}</td>
      <td class="r num">${fmtN(p.saldo_atual)}</td><td class="r num">${fmtN(p.prog)}</td><td class="r num">${p.qt}</td>
      <td class="r num" style="color:${cor};font-weight:700">${sg(p.apos)}</td></tr>`).join('')}</tbody></table></div>`;
}
function bhAbaPessoas(el, D, C, { N, Z, S, recarregar }) {
  const t = Math.max(N.length + Z.length + S.length, 1);
  const parte = (n, c, l) => (n ? `<div style="width:${(n / t) * 100}%;background:${c}">${n / t > 0.22 ? `${n} ${l}` : n}</div>` : '');
  el.innerHTML = `<div class="card">
      <div class="bh-split">${parte(N.length, BH_COR.vermelho, 'faltando')}${parte(Z.length, BH_COR.cinza, 'zerado')}${parte(S.length, BH_COR.verde, 'sobrando')}</div>
      <div class="bh-lg"><span><i style="background:${BH_COR.vermelho}"></i>${N.length} com horas faltando (${Math.round((N.length / t) * 100)}%)</span><span><i style="background:${BH_COR.cinza}"></i>${Z.length} zerados</span><span><i style="background:${BH_COR.verde}"></i>${S.length} com horas sobrando (${Math.round((S.length / t) * 100)}%)</span></div></div>
    <div class="card mt"><div class="card-tit">Horas faltando · ${N.length}</div><div class="card-sub">Programaram mais folga do que têm de saldo. Clique numa linha para abrir a ficha da pessoa.</div>${bhTabela(N.slice().sort((a, b) => a.apos - b.apos), BH_COR.vermelho)}</div>
    <div class="card mt"><div class="card-tit">Horas sobrando · ${S.length}</div><div class="card-sub">Continuam com saldo depois das folgas do período.</div>${bhTabela(S.slice().sort((a, b) => b.apos - a.apos), BH_COR.verde)}</div>
    ${Z.length ? `<details class="card mt"><summary class="card-tit" style="cursor:pointer">Saldo zerado · ${Z.length}</summary><div class="mt-s">${bhTabela(Z.slice().sort((a, b) => a.nome.localeCompare(b.nome)), BH_COR.cinza)}</div></details>` : ''}`;
  el.querySelectorAll('[data-ficha]').forEach((tr) => tr.onclick = () => bhFicha(Number(tr.dataset.ficha), recarregar));
}

/* ----- aba A confirmar ----- */
function bhAbaConfirmar(el, D, C, { recarregar }) {
  const lista = C.aConfirmar.slice().sort((a, b) => a.data.localeCompare(b.data));
  const pessoa = (id) => D.pessoas.find((p) => p.id === id) || {};
  if (!lista.length) { el.innerHTML = `<div class="card"><div class="alerta ok" style="margin:0">${ic('check')} Nenhuma folga com data passada aguardando confirmação.</div></div>`; return; }
  const ed = bhPodeEditar();
  el.innerHTML = `<div class="card"><div class="card-tit">Folgas com data passada aguardando confirmação · ${lista.length}</div>
    <div class="card-sub">${ed ? 'Confirme se a folga aconteceu. Realizada gera a compensação no saldo; parcial pede as horas efetivas; não aconteceu cancela a folga.' : 'Só o executivo do escopo e o administrador confirmam.'}</div>
    <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Data</th><th>Colaborador</th><th>Base</th><th>Modalidade</th><th class="r">Horas</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
    ${lista.map((f) => { const p = pessoa(f.colaborador_id); return `<tr><td class="nowrap"><b>${fmtData(f.data)}</b><div class="small muted">${BH_SEM[semanaSeg(f.data)]}</div></td>
      <td class="clicavel" data-ficha="${p.id}"><b>${esc(nomeBonito(p.nome))}</b></td><td>${esc(p.unidade || '')}</td><td>${BH_MOD[f.modalidade]}</td><td class="r num">${fmtN(f.horas_previstas)}</td>
      ${ed ? `<td class="r nowrap"><button class="btn btn-peq btn-primario" data-real="${f.id}">${ic('check')} Realizada</button> <button class="btn btn-peq" data-parc="${f.id}">Parcial</button> <button class="btn btn-peq btn-perigo" data-canc="${f.id}">Não aconteceu</button></td>` : ''}</tr>`; }).join('')}
    </tbody></table></div></div>`;
  el.querySelectorAll('[data-ficha]').forEach((td) => td.onclick = () => bhFicha(Number(td.dataset.ficha), recarregar));
  const achar = (id) => D.folgas.find((f) => f.id === Number(id));
  el.querySelectorAll('[data-real]').forEach((b) => b.onclick = async () => {
    const f = achar(b.dataset.real);
    b.disabled = true;
    try { await bhAtualizarFolga(f, { status: 'realizada', horas_realizadas: f.horas_previstas, justificativa: 'Realização confirmada no painel' }); toast('Folga confirmada.', 'ok'); await recarregar(); }
    catch (e) { toast(erroMsg(e), 'erro'); b.disabled = false; }
  });
  el.querySelectorAll('[data-parc]').forEach((b) => b.onclick = () => bhModalRealizacao(achar(b.dataset.parc), recarregar, true));
  el.querySelectorAll('[data-canc]').forEach((b) => b.onclick = () => bhModalCancelar(achar(b.dataset.canc), recarregar, 'Não aconteceu'));
}

/* ----- aba Folgas por dia ----- */
function bhAbaDias(el, D, C) {
  const P = C.P; const ids = new Set(P.map((p) => p.id)); const porId = new Map(P.map((p) => [p.id, p]));
  const grupos = [...new Set(P.map((p) => p.regional))].sort();
  const cores = Object.fromEntries(grupos.map((g, i) => [g, BH_CORES_GRUPO[i % BH_CORES_GRUPO.length]]));
  const v = C.validas.filter((f) => ids.has(f.colaborador_id));
  const porDia = {};
  v.forEach((f) => { const p = porId.get(f.colaborador_id); (porDia[f.data] ||= []).push({ g: p.regional, n: nomeBonito(p.nome), u: p.unidade, h: bhHorasFolga(f) }); });
  const ausV = (C.ausP || []).filter((a) => ids.has(a.colaborador_id) && !v.some((f) => f.colaborador_id === a.colaborador_id && f.data === a.data));
  ausV.forEach((a) => { const p = porId.get(a.colaborador_id); (porDia[a.data] ||= []).push({ g: p.regional, n: nomeBonito(p.nome), u: p.unidade, aus: bhAusTxt(a) }); });
  Object.values(porDia).forEach((l) => l.sort((a, b) => a.g.localeCompare(b.g) || a.n.localeCompare(b.n)));
  const dias = bhDiasPeriodo(stBH.de, stBH.ate, new Set(Object.keys(porDia)));
  if (!dias.length) { el.innerHTML = `<div class="card">${vazio('Nenhum dia no período escolhido.', 'cal')}</div>`; return; }
  if (!stBH.dia || !dias.includes(stBH.dia)) stBH.dia = dias.reduce((m, d) => ((porDia[d] || []).length > (porDia[m] || []).length ? d : m), dias[0]);
  const nac = new Set(D.feriados.filter((f) => f.unidade_id == null).map((f) => f.data));
  const loc = new Set(D.feriados.filter((f) => f.unidade_id != null).map((f) => f.data));
  // calendário (semanas de segunda a domingo)
  const ini = inicioMes(stBH.de); const fim = stBH.ate;
  const cel = Array(semanaSeg(ini)).fill('<div></div>');
  for (let d = ini; d <= fim; d = addDias(d, 1)) {
    const quem = porDia[d] || [];
    const cls = ['bh-d', semanaSeg(d) >= 5 ? 'we' : '', d < stBH.de || d > stBH.ate ? 'out' : '', d === stBH.dia ? 'on' : '', C.conc[d] ? 'conc' : ''].join(' ');
    const rot = Number(d.slice(8, 10)) + (d.slice(8, 10) === '01' && d > ini ? `/${BH_MES[Number(d.slice(5, 7)) - 1]}` : '');
    const ferTxt = nac.has(d) ? '<span class="bh-fer">Feriado</span>' : loc.has(d) ? '<span class="bh-fer">Feriado local</span>' : '';
    cel.push(`<div class="${cls}" data-dia="${d}" ${C.conc[d] ? `title="${esc(C.conc[d].join('; '))}"` : ''}><div class="bh-top"><span>${rot}</span><b>${quem.length || ''}</b></div>${ferTxt}<div class="bh-sq">${quem.map((q) => (q.aus ? `<i class="au" style="border-color:${cores[q.g]}" title="${esc(`${q.n} · ${q.aus}`)}"></i>` : `<i style="background:${cores[q.g]}" title="${esc(q.n)}"></i>`)).join('')}</div></div>`);
  }
  const quem = (porDia[stBH.dia] || []).slice().sort((a, b) => a.u.localeCompare(b.u) || a.n.localeCompare(b.n));
  const porBase = {}; quem.forEach((q) => (porBase[q.u] ||= []).push(q));
  // mapa base × dia
  const linhas = [];
  grupos.forEach((g) => {
    const bs = [...new Set(P.filter((p) => p.regional === g).map((p) => p.unidade))].sort();
    const contar = (filtro) => dias.map((d) => new Set([...v, ...ausV].filter((f) => f.data === d && filtro(porId.get(f.colaborador_id))).map((f) => f.colaborador_id)).size);
    linhas.push(['rg', g, contar((p) => p.regional === g)]);
    if (!(bs.length === 1 && bs[0] === g)) bs.forEach((b) => linhas.push(['bs', b, contar((p) => p.unidade === b)]));
  });
  const mx = Math.max(1, ...linhas.flatMap((l) => l[2]));
  const cab = dias.map((d) => `<th class="${nac.has(d) ? 'h' : ''}">${Number(d.slice(8, 10))}<br>${BH_SEM[semanaSeg(d)]}</th>`).join('');
  el.innerHTML = `<div class="card"><div class="card-tit">Calendário de folgas</div><div class="card-sub">Cada quadradinho é uma pessoa fora, na cor da regional: cheio é folga, vazado é ausência (atestado, treinamento, férias...). Passe o mouse para ver o nome; clique no dia para ver quem está fora.</div>
      <div class="bh-lg">${grupos.map((g) => `<span><i style="background:${cores[g]}"></i>${esc(g)}</span>`).join('')}<span><i style="background:#fff;border:2px solid #6A45A8;box-sizing:border-box"></i>Ausência</span><span><i style="background:#FBE7E5;border:1px solid ${BH_COR.vermelho}"></i>Concentração acima do limite</span></div>
      <div class="bh-cal">${BH_SEM.map((s) => `<div class="bh-h">${s}</div>`).join('')}${cel.join('')}</div></div>
    <div class="card mt"><div class="card-tit">${rotDia(stBH.dia)} · ${quem.length} ${quem.length === 1 ? 'pessoa fora' : 'pessoas fora'}</div>
      ${C.conc[stBH.dia] ? `<div class="alerta warn" style="margin:8px 0">${ic('alerta')} Concentração acima do limite: ${esc(C.conc[stBH.dia].join('; '))}</div>` : ''}
      ${quem.length ? `<ul class="bh-lista">${Object.entries(porBase).map(([b, l]) => `<li><b>${esc(b)}:</b> ${l.map((q) => (q.aus ? `${esc(q.n)} (<span style="color:#6A45A8">${esc(q.aus.toLowerCase())}</span>)` : `${esc(q.n)} (${fmtN(q.h)})`)).join(', ')}</li>`).join('')}</ul>` : '<div class="small muted">Ninguém fora neste dia.</div>'}</div>
    <div class="card mt"><div class="card-tit">Pessoas fora por base e dia</div><div class="card-sub">Folgas e ausências. Quanto mais escuro, mais gente da base fora no dia.</div>
      <div class="bh-scroll"><table class="bh-hm"><thead><tr><th></th>${cab}</tr></thead><tbody>
      ${linhas.map(([t, r, vals]) => `<tr class="${t}"><td class="rl">${esc(r)}</td>${vals.map((x) => { const a = x ? Math.round((x / mx) * 85) : 0; return `<td class="c" style="background:${x ? `color-mix(in srgb, ${BH_COR.azul} ${Math.max(14, a)}%, #fff)` : '#F1F3F6'};color:${a > 45 ? '#fff' : '#1D2433'}">${x || ''}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div></div>`;
  el.querySelectorAll('[data-dia]').forEach((c) => c.onclick = () => { stBH.dia = c.dataset.dia; bhAbaDias(el, D, C); });
}

/* ----- aba Escala ----- */
function bhAbaEscala(el, D, C, { recarregar }) {
  const P = C.P; const ids = new Set(P.map((p) => p.id));
  const f = D.folgas.filter((x) => !BH_INATIVA.includes(x.status) && ids.has(x.colaborador_id));
  const idx = new Map(f.map((x) => [`${x.colaborador_id}|${x.data}`, x]));
  const dias = bhDiasPeriodo(stBH.de, stBH.ate, new Set(f.filter((x) => x.data >= stBH.de && x.data <= stBH.ate).map((x) => x.data)));
  const nac = new Set(D.feriados.filter((x) => x.unidade_id == null).map((x) => x.data));
  const grupos = {};
  P.slice().sort((a, b) => a.regional.localeCompare(b.regional) || a.unidade.localeCompare(b.unidade) || a.nome.localeCompare(b.nome))
    .forEach((p) => (grupos[p.unidade === p.regional ? p.unidade : `${p.unidade} · ${p.regional}`] ||= []).push(p));
  const cab = dias.map((d) => `<th class="${nac.has(d) ? 'h' : ''}">${Number(d.slice(8, 10))}<br>${BH_SEM[semanaSeg(d)]}</th>`).join('');
  el.innerHTML = `<div class="card"><div class="card-tit">Escala de folgas por pessoa</div><div class="card-sub">Uma linha por colaborador e um quadradinho por dia. Passe o mouse para ver as horas; clique no nome para abrir a ficha.</div>
    <div class="bh-lg"><span><i style="background:${BH_COR.azul}"></i>Folga (dia inteiro)</span><span><i style="background:#4F86B8"></i>Folga em horas</span><span><i style="background:${BH_COR.verde}"></i>Realizada</span><span><i style="background:repeating-linear-gradient(45deg,#7FB8E8 0 3px,#fff 3px 6px);border:1px solid #7FB8E8"></i>Pedido aguardando</span><span><i style="background:#D0D5DD"></i>Feriado</span><span><i style="background:#6A45A8"></i>Ausência</span><span><i style="background:repeating-linear-gradient(45deg,#B9A3DE 0 3px,#fff 3px 6px);border:1px solid #B9A3DE"></i>Ausência aguardando</span></div>
    <div class="bh-scroll"><table class="bh-esc"><thead><tr><th></th>${cab}<th style="text-align:right;padding-left:10px">Saldo após</th></tr></thead><tbody>
    ${Object.entries(grupos).map(([tit, ps]) => `<tr class="gb"><td colspan="${dias.length + 2}">${esc(tit)}</td></tr>${ps.map((p) => {
      const fer = bhFeriadosPessoa(D, p); const au = bhAusPessoa(D, p.id);
      return `<tr><td class="rl clicavel" data-ficha="${p.id}">${esc(nomeBonito(p.nome))}</td>${dias.map((d) => {
        const r = idx.get(`${p.id}|${d}`);
        if (r) { const real = ['realizada', 'parcial'].includes(r.status); return `<td class="c"><i class="${real ? 'ok' : r.status === 'pendente' ? 'pd' : r.modalidade === 'dia' ? 'x' : 'hr'}" title="${esc(`${rotDia(d)} · folga ${fmtN(bhHorasFolga(r))} · ${bhRotStatus(r).toLowerCase()}`)}"></i></td>`; }
        if (au[d]) return `<td class="c"><i class="${au[d].status === 'pendente' ? 'aup' : 'au'}" title="${esc(`${rotDia(d)} · ${bhAusTxt(au[d])}`)}"></i></td>`;
        if (fer[d]) return `<td class="c"><i class="f" title="${esc(`${rotDia(d)} · ${fer[d]}`)}"></i></td>`;
        return `<td class="c"><i title="${rotDia(d)}"></i></td>`;
      }).join('')}<td class="sa ${clsSaldo(p.apos)}">${sg(p.apos)}</td></tr>`;
    }).join('')}`).join('')}
    </tbody></table></div></div>`;
  el.querySelectorAll('[data-ficha]').forEach((td) => td.onclick = () => bhFicha(Number(td.dataset.ficha), recarregar));
}

/* ----- aba Por base ----- */
function bhAbaBases(el, D, C) {
  const P = C.P;
  const agg = (g) => {
    const n = g.filter((p) => p.sit === 'neg'); const s = g.filter((p) => p.sit === 'pos'); const soma = (l, k) => l.reduce((a, p) => a + p[k], 0);
    return { pessoas: g.length, saldo: bhSomaPos(g, 'saldo_atual'), folgas: soma(g, 'prog'), apos: bhSomaPos(g, 'apos'), comFalta: n.length, faltando: Math.abs(soma(n, 'apos')), comSobra: s.length, sobrando: soma(s, 'apos') };
  };
  const itens = []; const linhas = [];
  [...new Set(P.map((p) => p.regional))].sort().forEach((reg) => {
    const g = P.filter((p) => p.regional === reg); const a = agg(g);
    const bs = [...new Set(g.map((p) => p.unidade))].sort(); const unica = bs.length === 1 && bs[0] === reg;
    linhas.push({ rot: reg, rg: true, ...a });
    if (unica) itens.push({ rot: reg, rg: true, ...a });
    else bs.forEach((b) => { const ab = agg(g.filter((p) => p.unidade === b)); const rot = b === reg ? 'Direto na regional (sem base)' : b; itens.push({ rot, rg: false, ...ab }); linhas.push({ rot, rg: false, ...ab }); });
  });
  linhas.push({ rot: 'Total', rg: true, total: true, ...agg(P) });
  const mx = Math.max(1, ...itens.map((i) => Math.max(Math.abs(i.saldo), i.folgas)));
  el.innerHTML = `<div class="card"><div class="card-tit">Saldo de BH × folgas programadas</div><div class="card-sub">Quando a barra de folgas passa a de saldo, a base fica com horas faltando. Saldo e saldo após somam só quem está positivo; o negativo aparece em Faltando.</div>
    <div class="bh-lg"><span><i style="background:${BH_COR.azulClaro}"></i>Saldo de BH</span><span><i style="background:${BH_COR.azul}"></i>Folgas programadas no período</span><span>Número à direita: saldo após as folgas</span></div>
    <div class="bh-hb">${itens.map((i) => `<div class="lb ${i.rg ? 'rg' : ''}">${esc(i.rot)}</div><div class="tr"><i style="width:${(Math.max(0, i.saldo) / mx) * 100}%;background:${BH_COR.azulClaro}" title="Saldo ${fmtN(i.saldo)}"></i><i style="width:${(i.folgas / mx) * 100}%;background:${BH_COR.azul}" title="Folgas ${fmtN(i.folgas)}"></i></div><div class="av ${clsSaldo(i.apos)}">${sg(i.apos)}</div>`).join('')}</div></div>
    <div class="tabela-wrap mt"><table class="tabela"><thead><tr><th>Regional / base</th><th class="r">Pessoas</th><th class="r">Saldo atual</th><th class="r">Folgas</th><th class="r">Saldo após</th><th class="r">Com falta</th><th class="r">Faltando</th><th class="r">Com sobra</th><th class="r">Sobrando</th></tr></thead><tbody>
    ${linhas.map((l) => `<tr style="${l.rg ? 'font-weight:700' : ''}${l.total ? ';background:#F7F9FB' : ''}"><td style="${l.rg ? '' : 'padding-left:26px'}">${esc(l.rot)}</td><td class="r num">${l.pessoas}</td><td class="r num">${fmtN(l.saldo)}</td><td class="r num">${fmtN(l.folgas)}</td><td class="r num ${clsSaldo(l.apos)}">${fmtN(l.apos)}</td><td class="r num">${l.comFalta}</td><td class="r num">${fmtN(l.faltando)}</td><td class="r num">${l.comSobra}</td><td class="r num">${fmtN(l.sobrando)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

/* ----- Excel do filtro atual ----- */
async function bhExcel(C) {
  if (!C) return;
  try {
    const XLSX = await carregarXLSX();
    const sitRot = { neg: 'Horas faltando', pos: 'Horas sobrando', zero: 'Zerado' };
    const r2 = (x) => Math.round(x * 100) / 100;
    const pessoas = C.P.map((p) => ({ Nome: p.nome, 'Matrícula': p.matricula, Base: p.unidade, Regional: p.regional, Executivo: p.executivo || '', 'Jornada (h)': p.jornada_horas, 'Saldo atual (h)': r2(p.saldo_atual), 'Folgas no período (h)': r2(p.prog), 'Nº de folgas': p.qt, 'Saldo após (h)': r2(p.apos), 'Situação': sitRot[p.sit] }));
    const ids = new Set(C.P.map((p) => p.id)); const porId = new Map(C.P.map((p) => [p.id, p]));
    const folgas = C.validas.filter((f) => ids.has(f.colaborador_id)).sort((a, b) => a.data.localeCompare(b.data))
      .map((f) => { const p = porId.get(f.colaborador_id); return { Data: (Date.UTC(+f.data.slice(0, 4), +f.data.slice(5, 7) - 1, +f.data.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5, Nome: p.nome, 'Matrícula': p.matricula, Base: p.unidade, Regional: p.regional, Horas: f.horas_previstas, Modalidade: BH_MOD[f.modalidade], 'Situação': bhRotStatus(f) }; });
    const wb = XLSX.utils.book_new();
    const fazer = (linhas, nome) => {
      const ws = XLSX.utils.json_to_sheet(linhas);
      const cols = Object.keys(linhas[0] || { x: 1 });
      ws['!cols'] = cols.map((c) => ({ wch: Math.max(10, Math.min(40, Math.max(c.length, ...linhas.map((l) => String(l[c] ?? '').length)) + 2)) }));
      if (linhas.length) ws['!autofilter'] = { ref: ws['!ref'] };
      if (cols[0] === 'Data') for (let i = 2; i <= linhas.length + 1; i++) if (ws[`A${i}`]) ws[`A${i}`].z = 'dd/mm/yyyy';
      XLSX.utils.book_append_sheet(wb, ws, nome);
    };
    fazer(pessoas, 'Pessoas'); fazer(folgas, 'Folgas');
    XLSX.writeFile(wb, `BH ${fmtData(stBH.de).replace(/\//g, '-')} a ${fmtData(stBH.ate).replace(/\//g, '-')}.xlsx`);
  } catch (e) { toast(erroMsg(e), 'erro'); }
}

/* ---------- Ficha da pessoa ---------- */
async function bhFicha(id, recarregar) {
  const D = await bhCarregar();
  const p0 = D.pessoas.find((x) => x.id === id) || D.todas.find((x) => x.id === id);
  if (!p0) return;
  const C = bhCalcular(D, { ...stBH, busca: '', sit: '', regional: '', base: '' });
  const p = C.escopo.find((x) => x.id === id) || { ...p0, prog: 0, apos: p0.saldo_atual };
  const hoje = hojeSP();
  const fol = D.folgas.filter((f) => f.colaborador_id === id).sort((a, b) => a.data.localeCompare(b.data));
  const ativas = fol.filter((f) => !BH_INATIVA.includes(f.status));
  const fer = bhFeriadosPessoa(D, p); const au = bhAusPessoa(D, id);
  const datas = [...ativas.map((f) => f.data), stBH.de, stBH.ate].sort();
  const ini = inicioMes(datas[0]); const fim = fimMes(datas[datas.length - 1]);
  const mapa = Object.fromEntries(ativas.map((f) => [f.data, f]));
  const cel = Array(semanaSeg(ini)).fill('<div></div>');
  for (let d = ini; d <= fim; d = addDias(d, 1)) {
    const f = mapa[d];
    let cls = `bh-d mini ${semanaSeg(d) >= 5 ? 'we' : ''} ${d < stBH.de || d > stBH.ate ? 'out' : ''}`; let txt = '';
    if (f) { cls += ['realizada', 'parcial'].includes(f.status) ? ' fo ok' : ' fo'; txt = `${fmtN(bhHorasFolga(f))}${['programada', 'reprogramada'].includes(f.status) ? '' : `<br>${esc(bhRotStatus(f).toLowerCase())}`}`; }
    else if (au[d]) { cls += ' au'; txt = `<span class="bh-aus">${esc(bhAusTxt(au[d]))}</span>`; }
    else if (fer[d]) { cls += ' fe'; txt = '<span class="bh-fer">Feriado</span>'; }
    const rot = Number(d.slice(8, 10)) + (d.slice(8, 10) === '01' && d > ini ? `/${BH_MES[Number(d.slice(5, 7)) - 1]}` : '');
    cel.push(`<div class="${cls}"><div class="bh-top"><span>${rot}</span></div><div style="font-weight:600;font-size:11.5px">${txt}</div></div>`);
  }
  const ed = bhPodeEditar();
  const situacao = (f) => (BH_APROVADAS.includes(f.status) && f.data < hoje ? '<span class="selo s-pendente" title="Já passou, mas a última planilha do ponto ainda não chega nessa data">Aguardando o ponto</span>' : `<span class="selo ${BH_INATIVA.includes(f.status) ? 's-na' : f.status === 'pendente' ? 's-em_andamento' : ['realizada', 'parcial'].includes(f.status) ? 's-concluido' : 's-pendente'}">${bhRotStatus(f)}</span>`);
  const m = abrirModal({
    titulo: esc(nomeBonito(p.nome)), largo: true,
    corpo: `<div class="small muted" style="margin-top:-6px">Matrícula ${esc(p.matricula)} · ${esc(p.unidade === p.regional ? p.unidade : `${p.unidade} · ${p.regional}`)} · executivo ${esc(p.executivo || '—')} · jornada ${fmtN(p.jornada_horas)}${p.jornada_confirmada ? '' : ' (a confirmar)'}${bhEhAdmin() ? ` · <a href="#" id="fx-jor">${ic('editar', 'style="width:13px;height:13px;vertical-align:-2px"')} alterar jornada</a> · <a href="#" id="fx-ponto">não bate ponto</a>` : ''}</div>
      <div class="kpis mt" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi" style="--kpi-cor:#2F6F9F"><div class="kpi-rot">Saldo atual</div><div class="kpi-val ${clsSaldo(p.saldo_atual)}">${fmtH(p.saldo_atual, 1)}</div></div>
        <div class="kpi" style="--kpi-cor:#1A4468"><div class="kpi-rot">Folgas no período</div><div class="kpi-val">${fmtH(p.prog, 1)}</div></div>
        <div class="kpi" style="--kpi-cor:#5E7489"><div class="kpi-rot">Saldo após as folgas</div><div class="kpi-val ${clsSaldo(p.apos)}">${fmtH(p.apos, 1)}</div></div>
        <div class="kpi" style="--kpi-cor:#D99A1E"><div class="kpi-rot">Ponto importado até</div><div class="kpi-val" style="font-size:22px">${p.data_referencia ? fmtData(p.data_referencia) : '—'}</div></div></div>
      <div class="bh-cal mt">${BH_SEM.map((s) => `<div class="bh-h">${s}</div>`).join('')}${cel.join('')}</div>
      <div class="card-tit mt" style="display:flex;justify-content:space-between;align-items:center">Folgas${ed ? `<button class="btn btn-peq btn-primario" id="fx-nova">${ic('mais')} Programar folga</button>` : ''}</div>
      ${fol.length ? `<div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Data</th><th>Modalidade</th><th class="r">Previstas</th><th class="r">Realizadas</th><th>Situação</th><th>Justificativa</th>${ed || bhDecide() ? '<th></th>' : ''}</tr></thead><tbody>
        ${fol.slice().reverse().map((f) => `<tr style="${BH_INATIVA.includes(f.status) ? 'opacity:.55' : ''}"><td class="nowrap"><b>${fmtData(f.data)}</b> <span class="small muted">${BH_SEM[semanaSeg(f.data)]}</span></td><td>${BH_MOD[f.modalidade]}</td><td class="r num">${fmtN(f.horas_previstas)}</td><td class="r num">${f.horas_realizadas != null ? fmtN(f.horas_realizadas) : ''}</td><td>${situacao(f)}</td><td class="small" style="max-width:220px">${esc(f.justificativa || '')}</td>
          ${ed || bhDecide() ? `<td class="r nowrap">${f.status === 'pendente' && bhDecide() ? `<button class="btn btn-peq btn-primario" data-aprov="${f.id}">${ic('check')} Aprovar</button> <button class="btn btn-peq btn-perigo" data-recus="${f.id}">Recusar</button>` : ed && BH_APROVADAS.includes(f.status) ? `<button class="btn btn-peq" data-repr="${f.id}" title="Reprogramar (data ou horas)">${ic('cal')}</button> <button class="btn btn-peq btn-perigo" data-canc="${f.id}" title="Cancelar">${ic('x')}</button>` : ed && ['realizada', 'parcial'].includes(f.status) ? `<button class="btn btn-peq" data-revisar="${f.id}" title="Corrigir as horas ou marcar que não aconteceu">${ic('editar')} Revisar</button>` : ''}</td>` : ''}</tr>`).join('')}
        </tbody></table></div>` : '<div class="small muted mt-s">Sem folgas registradas.</div>'}`,
    rodape: '<button class="btn" data-fechar>Fechar</button>',
  });
  const depois = async () => { await recarregar?.(); bhFicha(id, recarregar); };
  const achar = (fid) => fol.find((f) => f.id === Number(fid));
  m.querySelector('#fx-nova')?.addEventListener('click', () => bhModalFolga(p, D, depois));
  m.querySelector('#fx-jor')?.addEventListener('click', (e) => { e.preventDefault(); bhModalJornada(p, D, depois); });
  m.querySelector('#fx-ponto')?.addEventListener('click', (e) => { e.preventDefault(); bhModalSemPonto(p, true, async () => { fecharModal(); await depois?.(); }); });
  m.querySelectorAll('[data-revisar]').forEach((b) => b.onclick = () => bhModalRevisar(achar(b.dataset.revisar), p, depois));
  m.querySelectorAll('[data-repr]').forEach((b) => b.onclick = () => bhModalReprogramar(achar(b.dataset.repr), depois));
  m.querySelectorAll('[data-canc]').forEach((b) => b.onclick = () => bhModalCancelar(achar(b.dataset.canc), depois));
  m.querySelectorAll('[data-aprov]').forEach((b) => b.onclick = () => bhDecidir(achar(b.dataset.aprov), true, depois));
  m.querySelectorAll('[data-recus]').forEach((b) => b.onclick = () => bhDecidir(achar(b.dataset.recus), false, depois));
}

/* ---------- não bate ponto (só o administrador) ---------- */
const BH_SEM_PONTO = ['Gerente', 'Executivo'];
function bhModalSemPonto(p, marcar, depois) {
  const m = abrirModal({
    titulo: marcar ? `Não bate ponto · ${esc(nomeBonito(p.nome))}` : `Voltar a mostrar · ${esc(nomeBonito(p.nome))}`,
    corpo: marcar
      ? `<div class="small muted" style="margin-bottom:12px">A pessoa sai do painel, da escala, das listas e da tela inicial, e a importação do ponto passa a ignorar a linha dela. O histórico fica guardado e dá para desfazer em Painel do BH → pontos de atenção.</div>
        <div class="campo"><label>Por quê</label><select class="input" id="sp-mot">${BH_SEM_PONTO.map((x) => `<option>${x}</option>`).join('')}</select></div>`
      : `<p>${esc(nomeBonito(p.nome))} volta a aparecer no painel e a ter o saldo atualizado na próxima importação do ponto.</p>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="sp-ok">${marcar ? 'Tirar do painel' : 'Voltar a mostrar'}</button>`,
  });
  m.querySelector('#sp-ok').onclick = async (ev) => {
    ev.target.disabled = true;
    const { data, error } = await sb.from('colaborador').update({ sem_ponto: marcar, sem_ponto_motivo: marcar ? m.querySelector('#sp-mot').value : null }).eq('id', p.id).select('id');
    if (error || !data?.length) { ev.target.disabled = false; return toast(error ? erroMsg(error) : 'Só o administrador do Banco de Horas faz essa marcação.', 'erro'); }
    fecharModal(); bhInvalidar(); toast(marcar ? 'Pessoa tirada do painel.' : 'Pessoa de volta ao painel.', 'ok'); await depois?.();
  };
}
function bhListaSemPonto(D, depois) {
  const m = abrirModal({
    titulo: 'Fora do painel: não batem ponto',
    corpo: `<div class="small muted" style="margin-bottom:10px">Essas pessoas não aparecem no painel, nas listas nem na tela inicial, e a importação do ponto ignora a linha delas.</div>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Pessoa</th><th>Base</th><th>Motivo</th>${bhEhAdmin() ? '<th></th>' : ''}</tr></thead><tbody>
      ${D.semPonto.map((p) => `<tr><td><b>${esc(nomeBonito(p.nome))}</b><div class="small muted">Matrícula ${esc(p.matricula)}</div></td><td>${esc(p.unidade)}</td><td>${esc(p.motivoPonto)}</td>${bhEhAdmin() ? `<td class="r"><button class="btn btn-peq" data-volta="${p.id}">Voltar a mostrar</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`,
    rodape: '<button class="btn" data-fechar>Fechar</button>',
  });
  m.querySelectorAll('[data-volta]').forEach((b) => { b.onclick = () => bhModalSemPonto(D.semPonto.find((x) => x.id === Number(b.dataset.volta)), false, depois); });
}

function bhListaOcultos(D) {
  abrirModal({
    titulo: 'Ocultas: saldo zerado ou negativo',
    corpo: `<div class="small muted" style="margin-bottom:10px">A planilha de ${fmtData(D.vigente.data_referencia)} (Detalhamento por colaborador) só traz quem tem saldo positivo. Quem não veio nela está com saldo zerado ou negativo, mas o arquivo não diz quanto. Essas pessoas ficam fora do painel, das listas e da tela inicial até chegar uma planilha completa. O saldo abaixo é o da última planilha em que cada uma apareceu.</div>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Pessoa</th><th>Base</th><th class="r">Último saldo conhecido</th></tr></thead><tbody>
      ${D.ocultos.map((p) => `<tr><td><b>${esc(nomeBonito(p.nome))}</b><div class="small muted">Matrícula ${esc(p.matricula)}</div></td><td>${esc(p.unidade)}</td>
        <td class="r num">${p.data_referencia ? `${fmtN(p.saldo_atual)} <div class="small muted">planilha de ${fmtData(p.data_referencia)}</div>` : '—'}</td></tr>`).join('')}
      </tbody></table></div>`,
    rodape: '<button class="btn" data-fechar>Fechar</button>',
  });
}

/* ---------- jornada da pessoa (só o administrador) ---------- */
function bhModalJornada(p, D, depois) {
  const atual = D.jornadas.find((j) => Math.abs(j.horas_dia - p.jornada_horas) < 0.01);
  const m = abrirModal({
    titulo: `Jornada · ${esc(nomeBonito(p.nome))}`,
    corpo: `<div class="small muted" style="margin-bottom:12px">A jornada define quantas horas desconta uma folga de dia inteiro e de meio período. Folgas já marcadas continuam com as horas que foram marcadas.</div>
      <div class="campo"><label>Jornada diária</label><select class="input" id="jo-sel">${D.jornadas.map((j) => `<option value="${j.id}" ${atual?.id === j.id ? 'selected' : ''}>${esc(fmtN(j.horas_dia))} por dia · meio período ${esc(fmtN(j.horas_meio_periodo))}</option>`).join('')}</select></div>
      <label class="chk" style="margin-top:12px;display:flex;gap:8px;align-items:center"><input type="checkbox" id="jo-ok" ${p.jornada_confirmada ? 'checked' : ''}> Jornada confirmada</label>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="jo-salvar">${ic('check')} Salvar</button>`,
  });
  m.querySelector('#jo-salvar').onclick = async (ev) => {
    ev.target.disabled = true;
    const { data, error } = await sb.from('colaborador').update({ jornada_id: Number(m.querySelector('#jo-sel').value), jornada_confirmada: m.querySelector('#jo-ok').checked }).eq('id', p.id).select('id');
    if (error || !data?.length) { ev.target.disabled = false; return toast(error ? erroMsg(error) : 'Só o administrador do Banco de Horas altera a jornada.', 'erro'); }
    fecharModal(); bhInvalidar(); toast('Jornada salva.', 'ok'); await depois?.();
  };
}

/* ---------- gravações de folga ---------- */
async function bhAtualizarFolga(f, mudanca) {
  // grava só se ninguém mexeu na folga desde que ela foi lida (versão)
  const { data, error } = await sb.from('folga').update(mudanca).eq('id', f.id).eq('versao', f.versao).select('id');
  if (error) throw error;
  if (!data.length) throw new Error('Outra pessoa alterou esta folga agora há pouco. Atualize e tente de novo.');
  bhInvalidar();
}
function bhHorasPadrao(D, p, modalidade) {
  const j = D.jornadas.find((x) => Math.abs(x.horas_dia - p.jornada_horas) < 0.01);
  if (modalidade === 'dia') return p.jornada_horas;
  if (modalidade === 'meio_periodo') return j ? j.horas_meio_periodo : p.jornada_horas / 2;
  return '';
}
function bhModalFolga(p, D, depois) {
  const hoje = hojeSP();
  const m = abrirModal({
    titulo: `Programar folga · ${esc(nomeBonito(p.nome))}`,
    corpo: `<div class="small muted" style="margin-bottom:12px">Saldo atual ${fmtH(p.saldo_atual, 1)} · após as folgas do período ${fmtH(p.apos, 1)}</div>
      <div class="linha-campos"><div class="campo"><label>Data</label><input type="date" class="input" id="nf-data" value="${hoje}"></div>
        <div class="campo"><label>Modalidade</label><select class="input" id="nf-mod">${Object.entries(BH_MOD).map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select></div></div>
      <div class="linha-campos"><div class="campo"><label>Horas <span class="muted" style="font-weight:400">(7,5 = 7h30)</span></label><input type="number" step="0.25" min="0.25" class="input" id="nf-horas" value="${bhHorasPadrao(D, p, 'dia')}"></div><div></div></div>
      <div class="campo"><label>Observação (opcional)</label><input class="input" id="nf-just"></div>
      <div id="nf-aviso" class="mt-s"></div>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="nf-ok">${ic('check')} Programar</button>`,
  });
  const mod = m.querySelector('#nf-mod'); const horas = m.querySelector('#nf-horas'); const data = m.querySelector('#nf-data'); const aviso = m.querySelector('#nf-aviso');
  const avisar = () => {
    const d = data.value; const h = Number(horas.value) || 0; const msgs = [];
    if (d && semanaSeg(d) >= 5) msgs.push('A data cai num fim de semana.');
    const fer = bhFeriadosPessoa(D, p); if (fer[d]) msgs.push(`A data é feriado (${fer[d]}).`);
    if (D.folgas.some((f) => f.colaborador_id === p.id && f.data === d && !BH_INATIVA.includes(f.status))) msgs.push('Já existe uma folga desta pessoa neste dia.');
    const auD = bhAusPessoa(D, p.id)[d]; if (auD) msgs.push(`Neste dia a pessoa tem ausência: ${bhAusTxt(auD)}. A folga não será aceita.`);
    const lim = D.limites[p.regional];
    if (lim && d) {
      const n = new Set([...D.folgas.filter((f) => f.data === d && !BH_INATIVA.includes(f.status)), ...(D.ausDias || []).filter((a) => a.data === d)].filter((f) => D.pessoas.find((x) => x.id === f.colaborador_id)?.regional === p.regional).map((f) => f.colaborador_id)).size;
      if (n + 1 >= lim) msgs.push(`Concentração: ${p.regional} ficaria com ${n + 1} pessoas de folga neste dia (limite ${lim}).`);
    }
    if (p.apos - h < -0.005) msgs.push(`Com esta folga, o saldo fica em ${fmtN(p.apos - h)}.`);
    aviso.innerHTML = msgs.length ? `<div class="alerta warn" style="margin:0">${ic('alerta')}<div>${msgs.map(esc).join('<br>')}</div></div>` : '';
  };
  mod.onchange = () => { const v = bhHorasPadrao(D, p, mod.value); horas.value = v; horas.readOnly = mod.value !== 'horas'; avisar(); };
  horas.readOnly = true; data.oninput = avisar; horas.oninput = avisar; avisar();
  m.querySelector('#nf-ok').onclick = async (ev) => {
    const h = Number(horas.value);
    if (!data.value) return toast('Escolha a data.', 'erro');
    if (!(h > 0)) return toast('Informe as horas.', 'erro');
    ev.target.disabled = true;
    const { error } = await sb.from('folga').insert({ colaborador_id: p.id, data: data.value, modalidade: mod.value, horas_previstas: h, status: 'programada', justificativa: m.querySelector('#nf-just').value.trim() || null, origem: 'painel' });
    if (error) { ev.target.disabled = false; return toast(erroMsg(error), 'erro'); }
    bhInvalidar(); toast('Folga programada.', 'ok'); fecharModal(); await depois();
  };
}
function bhModalReprogramar(f, depois) {
  const m = abrirModal({
    titulo: 'Reprogramar folga',
    corpo: `<div class="small muted" style="margin-bottom:12px">Hoje marcada para ${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · ${fmtN(f.horas_previstas)}. Mude a data, as horas ou os dois.</div>
      <div class="linha-campos"><div class="campo"><label>Data</label><input type="date" class="input" id="rp-data" value="${f.data}"></div>
        <div class="campo"><label>Horas <span class="muted" style="font-weight:400">(7,5 = 7h30)</span></label><input type="number" step="0.25" min="0.25" max="24" class="input" id="rp-h" value="${f.horas_previstas}"></div></div>
      <div class="campo"><label>Motivo</label><input class="input" id="rp-just" placeholder="Ex.: pedido do colaborador, jornada mudou para 8h"></div>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="rp-ok">Reprogramar</button>`,
  });
  m.querySelector('#rp-ok').onclick = async (ev) => {
    const d = m.querySelector('#rp-data').value; const h = Number(m.querySelector('#rp-h').value); const j = m.querySelector('#rp-just').value.trim();
    if (!d) return toast('Escolha a data.', 'erro');
    if (!(h > 0)) return toast('Informe as horas.', 'erro');
    if (d === f.data && Math.abs(h - f.horas_previstas) < 0.001) return toast('Mude a data ou as horas.', 'erro');
    if (!j) return toast('Informe o motivo.', 'erro');
    ev.target.disabled = true;
    const mud = { justificativa: j, status: 'reprogramada' };
    if (d !== f.data) mud.data = d;
    if (Math.abs(h - f.horas_previstas) >= 0.001) mud.horas_previstas = h;
    try { await bhAtualizarFolga(f, mud); toast('Folga reprogramada.', 'ok'); fecharModal(); await depois(); }
    catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; }
  };
}
// folga já realizada: o gestor da pessoa corrige as horas ou marca que não aconteceu
function bhModalRevisar(f, p, depois) {
  const m = abrirModal({
    titulo: 'Revisar folga realizada',
    corpo: `<div class="small muted" style="margin-bottom:12px">${esc(nomeBonito(p.nome))} · ${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · registrada com <b>${fmtN(f.horas_realizadas)}</b> (jornada atual ${fmtN(p.jornada_horas)}). O registro é corrigido e a diferença fica no histórico, com o motivo.</div>
      <div class="campo"><label>O que corrigir</label><select class="input" id="rv-acao"><option value="horas">As horas da folga estão erradas</option><option value="nao_aconteceu">A folga não aconteceu</option></select></div>
      <div class="campo" id="rv-hc"><label>Horas de verdade <span class="muted" style="font-weight:400">(7,5 = 7h30)</span></label><input type="number" step="0.25" min="0.25" class="input" id="rv-h" value="${f.modalidade === 'dia' ? p.jornada_horas : f.horas_realizadas}"><div class="small muted mt-s" id="rv-dif"></div></div>
      <div class="campo"><label>Motivo</label><input class="input" id="rv-mot" maxlength="300" placeholder="Ex.: a jornada dele é de 8h"></div>`,
    rodape: `<button class="btn" data-fechar>Voltar</button><button class="btn btn-primario" id="rv-ok">${ic('check')} Salvar revisão</button>`,
  });
  const acao = m.querySelector('#rv-acao'); const h = m.querySelector('#rv-h');
  const ref = p.data_referencia; const coberta = ref && f.data <= ref;
  const atualizar = () => {
    m.querySelector('#rv-hc').style.display = acao.value === 'horas' ? '' : 'none';
    const d = acao.value === 'horas' ? Number(h.value || 0) - f.horas_realizadas : -f.horas_realizadas;
    m.querySelector('#rv-dif').textContent = coberta
      ? 'O saldo não muda: ele vem da planilha do ponto, que já cobre esta data. Só o registro da folga é corrigido.'
      : d > 0 ? `Sai mais ${fmtN(d)} do saldo.` : d < 0 ? `Volta ${fmtN(-d)} para o saldo.` : 'Sem diferença.';
  };
  acao.onchange = atualizar; h.oninput = atualizar; atualizar();
  m.querySelector('#rv-ok').onclick = async (ev) => {
    const mot = m.querySelector('#rv-mot').value.trim();
    if (mot.length < 5) return toast('Explique o motivo da revisão.', 'erro');
    ev.target.disabled = true;
    const { error } = await sb.rpc('bh_revisar_folga', { p_folga: f.id, p_acao: acao.value, p_horas: acao.value === 'horas' ? Number(h.value) : null, p_motivo: mot });
    if (error) { ev.target.disabled = false; return toast(erroMsg(error), 'erro'); }
    fecharModal(); bhInvalidar(); toast('Folga revisada.', 'ok'); await depois?.();
  };
}

function bhModalCancelar(f, depois, motivoPadrao = '') {
  const m = abrirModal({
    titulo: motivoPadrao ? 'A folga não aconteceu' : 'Cancelar folga',
    corpo: `<div class="small muted" style="margin-bottom:12px">${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · ${fmtN(f.horas_previstas)}. A folga não é apagada: fica no histórico como cancelada.</div>
      <div class="campo"><label>Motivo</label><input class="input" id="cc-just" value="${esc(motivoPadrao)}"></div>`,
    rodape: `<button class="btn" data-fechar>Voltar</button><button class="btn btn-perigo" id="cc-ok">Cancelar a folga</button>`,
  });
  m.querySelector('#cc-ok').onclick = async (ev) => {
    const j = m.querySelector('#cc-just').value.trim();
    if (!j) return toast('Informe o motivo.', 'erro');
    ev.target.disabled = true;
    try { await bhAtualizarFolga(f, { status: 'cancelada', justificativa: j }); toast('Folga cancelada.', 'ok'); fecharModal(); await depois(); }
    catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; }
  };
}
function bhModalRealizacao(f, depois, parcial = false) {
  // folga de dia inteiro marcada com outra jornada: sugere as horas da jornada atual da pessoa
  const pj = (BH.dados?.todas || []).find((x) => x.id === f.colaborador_id);
  const jorAtual = f.modalidade === 'dia' && pj && Math.abs(pj.jornada_horas - f.horas_previstas) > 0.01 ? pj.jornada_horas : null;
  const sugerida = jorAtual ?? f.horas_previstas;
  const m = abrirModal({
    titulo: 'Confirmar realização da folga',
    corpo: `<div class="small muted" style="margin-bottom:12px">${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · ${fmtN(f.horas_previstas)} previstas. A compensação entra no saldo na hora; a próxima planilha do ponto já vem com o débito.</div>
      <div class="linha-campos"><div class="campo"><label>Como foi</label><select class="input" id="rz-st"><option value="realizada" ${parcial ? '' : 'selected'}>Realizada</option><option value="parcial" ${parcial ? 'selected' : ''}>Parcialmente realizada</option></select></div>
        <div class="campo"><label>Horas efetivamente compensadas</label><input type="number" step="0.25" min="0.25" class="input" id="rz-h" value="${sugerida}"></div></div>
      ${jorAtual ? `<div class="alerta info" style="margin:0 0 12px">${ic('relogio')}<div>A folga foi marcada com ${fmtN(f.horas_previstas)}, mas a jornada atual da pessoa é <b>${fmtN(jorAtual)}</b>. O campo já veio com ${fmtN(jorAtual)}; ajuste se a folga foi de outro jeito.</div></div>` : ''}
      <div class="campo"><label>Observação (opcional)</label><input class="input" id="rz-just"></div>`,
    rodape: `<button class="btn" data-fechar>Voltar</button><button class="btn btn-primario" id="rz-ok">${ic('check')} Confirmar</button>`,
  });
  const st = m.querySelector('#rz-st'); const h = m.querySelector('#rz-h');
  st.onchange = () => { if (st.value === 'realizada') h.value = sugerida; };
  m.querySelector('#rz-ok').onclick = async (ev) => {
    const horas = Number(h.value);
    if (!(horas > 0)) return toast('Informe as horas compensadas.', 'erro');
    if (st.value === 'parcial' && horas >= sugerida) return toast('Parcial precisa de menos horas que a folga inteira.', 'erro');
    ev.target.disabled = true;
    try { await bhAtualizarFolga(f, { status: st.value, horas_realizadas: horas, justificativa: m.querySelector('#rz-just').value.trim() || `${st.value === 'realizada' ? 'Realização' : 'Realização parcial'} confirmada no painel` }); toast('Realização registrada.', 'ok'); fecharModal(); await depois(); }
    catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; }
  };
}

/* =====================================================================
   Importação semanal do ponto (administrador do BH)
   ===================================================================== */
const normTxt = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const normMat = (s) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
// "0014:25", "0006:49-", "-12:30", número do Excel (fração de dia) ou data do Excel (> 24 h)
function horasPonto(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v * 24;
  if (v instanceof Date) return (v.getTime() - Date.UTC(1899, 11, 30)) / 3600000;
  const s = String(v).trim(); if (!s) return 0;
  const neg = s.endsWith('-') || s.startsWith('-');
  const [h, mi] = s.replace(/-/g, '').split(':');
  if (mi === undefined) { const x = Number(String(h).replace(',', '.')); return Number.isFinite(x) ? (neg ? -x : x) : 0; }
  const x = Number(h) + Number(mi) / 60;
  return neg ? -x : x;
}

// número em horas decimais: 51.18, "51,18" ou "1.051,18"
function horasDec(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  let t = String(v).trim().replace(/\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const x = Number(t); return Number.isFinite(x) ? x : 0;
}
// "Detalhamento por colaborador": já vem só com a gerência, horas em decimal, sem banco nem data.
// Só traz quem tem saldo positivo.
function lerDetalhamento(XLSX, wb) {
  for (const nome of wb.SheetNames) {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
    const i = linhas.slice(0, 30).findIndex((l) => l && l.some((c) => normTxt(c) === 'matricula') && l.some((c) => normTxt(c).startsWith('horas positivas') || normTxt(c).startsWith('credito (h')));
    if (i < 0) continue;
    const cab = linhas[i].map(normTxt);
    const col = (ini) => cab.findIndex((c) => c.startsWith(ini));
    const idx = { mat: col('matricula'), nome: col('nome'), cargo: col('cargo'), exec: col('executiva'), ini: col('saldo inicial'), cred: col('credito'), deb: col('debito'), pos: col('horas positivas') };
    const registros = linhas.slice(i + 1).filter((l) => l && normMat(l[idx.mat])).map((l) => {
      const temConta = idx.cred >= 0 && idx.deb >= 0;
      const saldo = temConta ? (idx.ini >= 0 ? horasDec(l[idx.ini]) : 0) + horasDec(l[idx.cred]) - horasDec(l[idx.deb]) : horasDec(l[idx.pos]);
      return { matricula: normMat(l[idx.mat]), nome: String(l[idx.nome] ?? '').trim(), cargo: idx.cargo >= 0 ? String(l[idx.cargo] ?? '').trim() : '',
        executiva: idx.exec >= 0 ? String(l[idx.exec] ?? '').trim() : '', ccusto: '', local: '', cidade: '', saldo: Math.round(saldo * 100) / 100 };
    });
    if (registros.length) return { aba: nome, registros, dataRef: '', idx, formato: 'detalhamento' };
  }
  return null;
}

function lerPlanilhaPonto(XLSX, wb) {
  const det = lerDetalhamento(XLSX, wb);
  if (det) return det;
  let melhor = null;
  for (const nome of wb.SheetNames) {
    const linhas = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
    const i = linhas.slice(0, 30).findIndex((l) => l && l.some((c) => normTxt(c) === 'matricula') && l.some((c) => normTxt(c) === 'banco'));
    if (i < 0) continue;
    const cab = linhas[i].map(normTxt);
    const col = (nomes) => cab.findIndex((c) => nomes.includes(c));
    const idx = { mat: col(['matricula']), nome: col(['nome']), cargo: col(['cargo']), cc: col(['ccusto', 'c custo', 'centro de custo']), banco: col(['banco']), saldo: col(['saldo']), sdfinal: col(['sd. final', 'sd final']) };
    // há duas colunas "Local": a do código (L00...) e a da cidade
    const locais = cab.map((c, k) => (c === 'local' ? k : -1)).filter((k) => k >= 0);
    const dados = linhas.slice(i + 1).filter((l) => l && l[idx.mat] != null && String(l[idx.mat]).trim() !== '');
    const ehCodigo = (k) => dados.slice(0, 50).filter((l) => /^L\d/i.test(String(l[k] ?? ''))).length >= 3;
    idx.local = locais.find(ehCodigo) ?? locais[0] ?? -1;
    idx.cidade = locais.find((k) => k !== idx.local) ?? -1;
    const registros = dados.filter((l) => String(l[idx.banco] ?? '').trim().replace(/\.0$/, '') === '1012').map((l) => ({
      matricula: normMat(l[idx.mat]), nome: String(l[idx.nome] ?? '').trim(), cargo: idx.cargo >= 0 ? String(l[idx.cargo] ?? '').trim() : '',
      ccusto: idx.cc >= 0 ? String(l[idx.cc] ?? '').trim().replace(/\.0$/, '') : '', local: idx.local >= 0 ? String(l[idx.local] ?? '').trim() : '',
      cidade: idx.cidade >= 0 ? String(l[idx.cidade] ?? '').trim() : '',
      saldo: Math.round(horasPonto(idx.saldo >= 0 ? l[idx.saldo] : l[idx.sdfinal]) * 100) / 100,
    })).filter((r) => r.matricula);
    // data de emissão: a maior data dd/mm/aaaa no topo da planilha (até hoje)
    const datas = [];
    linhas.slice(0, i).forEach((l) => (l || []).forEach((c) => {
      if (typeof c === 'string') for (const mt of c.matchAll(/(\d{2})\/(\d{2})\/(\d{4})/g)) datas.push(`${mt[3]}-${mt[2]}-${mt[1]}`);
      if (typeof c === 'number' && c > 40000 && c < 60000) { const d = new Date(Date.UTC(1899, 11, 30) + c * 86400000); datas.push(isoDe(d)); }
    }));
    const hoje = hojeSP();
    const dataRef = datas.filter((d) => d <= hoje).sort().pop() || hoje;
    if (!melhor || registros.length > melhor.registros.length) melhor = { aba: nome, registros, dataRef, idx, formato: 'ponto' };
  }
  if (!melhor || !melhor.registros.length) throw new Error('Não reconheci a planilha. Ela precisa ser o Detalhamento por colaborador (colunas Matrícula, Crédito e Débito) ou a planilha do ponto (colunas Matrícula e Banco, com o banco 1012).');
  return melhor;
}

const stImp = { analise: null, arquivo: '', jornadaNova: null };
Paginas['bh-importar'] = async (alvo) => {
  if (!bhEhAdmin()) { alvo.innerHTML = `<div class="card">${vazio('Só o administrador do Banco de Horas importa a planilha do ponto.', 'chave')}</div>`; return; }
  alvo.innerHTML = `<div class="pagina-cab"><div><h1>Importar ponto semanal</h1><p>Carrega o Detalhamento por colaborador (ou a planilha do ponto) e atualiza os saldos de quem é da gerência</p></div></div>
    <div class="card"><div class="card-tit">1. Escolha a planilha</div><div class="card-sub">O arquivo do ponto, como vem (.xlsx). Ele é lido aqui no navegador. Só os números de quem é das bases cadastradas vão para o sistema.</div>
      <label class="bh-drop" id="im-drop">${ic('baixar', 'style="transform:rotate(180deg)"')}<div><b>Clique para escolher</b> ou arraste a planilha aqui</div><input type="file" id="im-arq" accept=".xlsx,.xls" hidden></label>
      <div id="im-status" class="mt-s"></div></div>
    <div id="im-analise"></div>
    <div class="card mt"><div class="card-tit">Importações anteriores</div><div id="im-hist"></div></div>`;
  const status = alvo.querySelector('#im-status');
  const processar = async (file) => {
    status.innerHTML = '<div class="small muted"><span class="spinner pequeno"></span> Lendo a planilha...</div>';
    try {
      const XLSX = await carregarXLSX();
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      stImp.arquivo = file.name;
      stImp.lida = lerPlanilhaPonto(XLSX, wb);
      status.innerHTML = stImp.lida.formato === 'detalhamento'
        ? `<div class="ok-box" style="margin:0">Detalhamento por colaborador · ${stImp.lida.registros.length} pessoas com saldo positivo.</div>`
        : `<div class="ok-box" style="margin:0">Aba <b>${esc(stImp.lida.aba)}</b> · ${stImp.lida.registros.length} pessoas no banco 1012.</div>`;
      await imAnalisar(alvo);
    } catch (e) { status.innerHTML = `<div class="erro-box" style="margin:0">${esc(erroMsg(e))}</div>`; }
  };
  const arq = alvo.querySelector('#im-arq'); const drop = alvo.querySelector('#im-drop');
  arq.onchange = () => arq.files[0] && processar(arq.files[0]);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('sobre'); };
  drop.ondragleave = () => drop.classList.remove('sobre');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('sobre'); if (e.dataTransfer.files[0]) processar(e.dataTransfer.files[0]); };
  if (stImp.lida) await imAnalisar(alvo);
  await imHistorico(alvo);
};

async function imAnalisar(alvo) {
  const el = alvo.querySelector('#im-analise');
  el.innerHTML = '<div class="bloco-carregando"><div class="spinner"></div></div>';
  const D = await bhCarregar(true);
  const [cod, colabs] = await Promise.all([
    sb.from('unidade_codigo').select('tipo,codigo,unidade_id'),
    buscarTudo(() => sb.from('colaborador').select('id,matricula,nome,unidade_id,ativo,jornada_id,sem_ponto').order('id')),
  ]);
  if (cod.error) throw cod.error;
  const porCod = new Map(cod.data.map((c) => [`${c.tipo}|${c.codigo}`, c.unidade_id]));
  const porMat = new Map(colabs.map((c) => [normMat(c.matricula), c]));
  const saldoSist = new Map(D.todas.map((p) => [p.id, p.saldo_atual]));
  const lida = stImp.lida;
  const da = []; const fora = {};
  const porIdUn = new Map(D.unidades.map((u) => [u.id, u]));
  const dentro = (id, pai) => { for (let u = porIdUn.get(id); u; u = porIdUn.get(u.pai_id)) if (u.id === pai) return true; return false; };
  // O centro de custo diz a executiva (regional, equipe ou gerência); o Local só detalha a base dentro dela.
  const resolver = (r, c) => {
    const cc = porCod.get(`ccusto|${r.ccusto}`); const lo = porCod.get(`local|${r.local}`);
    if (cc == null) return lo ?? null;
    if (porIdUn.get(cc)?.tipo !== 'regional') return cc;
    if (lo != null && dentro(lo, cc)) return lo;
    if (c && dentro(c.unidade_id, cc)) return c.unidade_id;
    return cc;
  };
  let semPontoN = 0;
  const det = lida.formato === 'detalhamento';
  // modelo novo não tem CCusto: quem é novo entra na unidade da executiva (Floriano, Picos, AT...)
  const porExecutiva = (txt) => {
    const t = normTxt(txt);
    const cand = D.unidades.filter((u) => u.tipo !== 'base').sort((a, b) => b.nome.length - a.nome.length);
    return cand.find((u) => u.tipo !== 'gerencia' && t.includes(normTxt(u.nome).replace(/^regional /, '')))?.id ?? cand.find((u) => u.tipo === 'gerencia')?.id ?? null;
  };
  lida.registros.forEach((r) => {
    const c = porMat.get(r.matricula);
    if (det) {
      if (c?.sem_ponto) { semPontoN++; return; }
      const unidade = c ? c.unidade_id : porExecutiva(r.executiva);
      da.push({ ...r, unidade_id: unidade, colab: c || null, semCodigo: false, anterior: c ? saldoSist.get(c.id) ?? null : null, transf: false });
      return;
    }
    if (c?.sem_ponto) { semPontoN++; return; }   // não bate ponto: a linha do RH é ignorada
    const un = resolver(r, c);
    if (un == null && !c) { const k = r.ccusto || '(sem CCusto)'; const x = (fora[k] ||= { ccusto: k, n: 0, exemplos: [], cidades: new Set() }); x.n++; if (x.exemplos.length < 3) x.exemplos.push(nomeBonito(r.nome)); if (r.cidade) x.cidades.add(r.cidade); return; }
    const unidade = un ?? c.unidade_id;
    da.push({ ...r, unidade_id: unidade, colab: c || null, semCodigo: un == null, anterior: c ? saldoSist.get(c.id) ?? null : null, transf: !!(c && un != null && un !== c.unidade_id) });
  });
  const noArquivo = new Set(da.map((r) => r.matricula));
  const ausentes = colabs.filter((c) => c.ativo && !c.sem_ponto && !noArquivo.has(normMat(c.matricula)));
  const novos = da.filter((r) => !r.colab); const transf = da.filter((r) => r.transf);
  stImp.analise = { da, novos, transf, ausentes, semPontoN, fora: Object.values(fora).sort((a, b) => b.n - a.n) };
  const nomeUn = (id) => D.nomeUn.get(id) || '?';
  const unidadesOpc = D.unidades.filter((u) => u.tipo !== 'gerencia');
  const jornadas = D.jornadas;
  stImp.jornadaNova ||= jornadas.find((j) => j.horas_dia === 8)?.id || jornadas[0]?.id;
  const dif = (r) => (r.anterior == null ? null : r.saldo - r.anterior);
  const linhas = da.slice().sort((a, b) => Math.abs(dif(b) ?? 999) - Math.abs(dif(a) ?? 999));
  el.innerHTML = `<div class="card mt"><div class="card-tit">2. Confira antes de importar</div>
      <div class="kpis mt-s" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi" style="--kpi-cor:#2F6F9F"><div class="kpi-rot">Da gerência</div><div class="kpi-val">${da.length}</div><div class="kpi-det">de ${lida.registros.length} no arquivo</div></div>
        <div class="kpi" style="--kpi-cor:#2F9E62"><div class="kpi-rot">Novos</div><div class="kpi-val">${novos.length}</div><div class="kpi-det">entram no sistema</div></div>
        <div class="kpi" style="--kpi-cor:#D99A1E"><div class="kpi-rot">Mudaram de base</div><div class="kpi-val">${transf.length}</div></div>
        ${det ? `<div class="kpi" style="--kpi-cor:#C8352E"><div class="kpi-rot">Zerados ou negativos</div><div class="kpi-val">${ausentes.length}</div><div class="kpi-det">não vêm neste arquivo · ficam ocultos</div></div>`
          : `<div class="kpi" style="--kpi-cor:#C8352E"><div class="kpi-rot">Não vieram no arquivo</div><div class="kpi-val">${ausentes.length}</div><div class="kpi-det">ficam como estão</div></div>`}</div>
      ${det ? `<div class="aviso-box mt"><b>Informe a data de referência.</b> Este arquivo não traz a data: diga até que dia o relatório vai. As folgas até essa data são dadas como realizadas pelo ponto, e o saldo após as folgas passa a contar a partir dela.</div>` : ''}
      <div class="filtros mt">
        <div class="campo"><label>Data de referência do saldo${det ? ' *' : ''}</label><input type="date" class="input" id="im-data" value="${lida.dataRef}" max="${hojeSP()}"${det ? ' required' : ''}></div>
        ${novos.length ? `<div class="campo"><label>Jornada dos novos</label><select class="input" id="im-jor">${jornadas.map((j) => `<option value="${j.id}" ${String(stImp.jornadaNova) === String(j.id) ? 'selected' : ''}>${esc(j.nome)}</option>`).join('')}</select></div>` : ''}
        ${transf.length ? `<div class="campo"><label>&nbsp;</label><label class="check"><input type="checkbox" id="im-transf" checked> Aplicar as mudanças de base</label></div>` : ''}
        <div class="acoes-filtro"><button class="btn btn-primario" id="im-ok">${ic('check')} Confirmar importação</button></div></div>
      ${det ? '' : '<div class="small muted mt-s">A data vem do topo da planilha (emissão). Confira: é a partir dela que as folgas e movimentações passam a contar sobre o saldo novo.</div>'}
      <div class="tabela-wrap mt"><table class="tabela"><thead><tr><th>Colaborador</th><th>Base</th><th class="r">Saldo no sistema</th><th class="r">Saldo no ponto</th><th class="r">Diferença</th><th></th></tr></thead><tbody>
      ${linhas.map((r) => { const d = dif(r); return `<tr><td><b>${esc(nomeBonito(r.nome))}</b><div class="small muted">${esc(r.matricula)}${r.cargo ? ' · ' + esc(r.cargo) : ''}</div></td>
        <td>${esc(nomeUn(r.unidade_id))}${r.transf ? `<div class="small" style="color:#9A6A0C">antes: ${esc(nomeUn(r.colab.unidade_id))}</div>` : ''}</td>
        <td class="r num">${r.anterior == null ? '—' : fmtN(r.anterior)}</td><td class="r num ${clsSaldo(r.saldo)}"><b>${fmtN(r.saldo)}</b></td>
        <td class="r num">${d == null ? '' : `<span class="${clsSaldo(d)}">${sg(d)}</span>`}</td>
        <td>${!r.colab ? '<span class="selo s-concluido">novo</span>' : r.transf ? '<span class="selo s-em_andamento">mudou de base</span>' : r.semCodigo ? `<span class="selo s-pendente" title="CCusto ${esc(r.ccusto)} · Local ${esc(r.local)} sem ligação a uma unidade. A pessoa continua na base atual.">código novo</span>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      ${stImp.analise.semPontoN ? `<div class="small muted mt"><b>${stImp.analise.semPontoN}</b> linha(s) de quem não bate ponto foram ignoradas (marcadas na ficha da pessoa).</div>` : ''}
      ${ausentes.length ? (det
        ? `<details class="mt"><summary class="small" style="cursor:pointer"><b>${ausentes.length}</b> pessoa(s) do sistema não vieram neste arquivo (saldo zerado ou negativo)</summary><div class="small muted mt-s">${ausentes.map((c) => esc(nomeBonito(c.nome))).join(', ')}. Este modelo só traz saldo positivo. Elas ficam ocultas no painel até chegar uma planilha completa. O último saldo conhecido delas fica guardado.</div></details>`
        : `<details class="mt"><summary class="small" style="cursor:pointer"><b>${ausentes.length}</b> pessoa(s) do sistema não vieram neste arquivo (desligadas, afastadas ou transferidas?)</summary><div class="small muted mt-s">${ausentes.map((c) => esc(nomeBonito(c.nome))).join(', ')}. O saldo delas não muda. Se saíram da gerência, desative o cadastro depois.</div></details>`) : ''}
    </div>
    ${stImp.analise.fora.length ? `<div class="card mt"><div class="card-tit">Fora das bases cadastradas · ${stImp.analise.fora.reduce((s, x) => s + x.n, 0)} pessoas</div>
      <div class="card-sub">O arquivo traz a empresa toda. Estas pessoas ficam fora porque o centro de custo delas não está ligado a nenhuma unidade. Para trazer alguém que deveria estar aqui, ligue o centro de custo a uma unidade e a análise refaz sozinha.</div>
      <details><summary class="small" style="cursor:pointer">Ver os ${stImp.analise.fora.length} centros de custo</summary>
      <div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>CCusto</th><th class="r">Pessoas</th><th>Exemplos</th><th>Ligar à unidade</th></tr></thead><tbody>
      ${stImp.analise.fora.map((x) => `<tr><td class="nowrap"><b>${esc(x.ccusto)}</b><div class="small muted">${esc([...x.cidades].slice(0, 2).join(', '))}</div></td><td class="r num">${x.n}</td><td class="small">${esc(x.exemplos.join(', '))}</td>
        <td><select class="input" data-cc="${esc(x.ccusto)}" style="min-width:200px"><option value="">— não é da gerência —</option>${unidadesOpc.map((u) => `<option value="${u.id}">${esc(u.nome)}</option>`).join('')}</select></td></tr>`).join('')}
      </tbody></table></div></details></div>` : ''}`;
  el.querySelector('#im-jor')?.addEventListener('change', (e) => { stImp.jornadaNova = Number(e.target.value); });
  el.querySelectorAll('[data-cc]').forEach((s) => s.onchange = async () => {
    if (!s.value) return;
    const { error } = await sb.from('unidade_codigo').insert({ tipo: 'ccusto', codigo: s.dataset.cc, unidade_id: Number(s.value) });
    if (error) return toast(erroMsg(error), 'erro');
    toast(`Centro de custo ${s.dataset.cc} ligado. Refazendo a análise...`, 'ok');
    await imAnalisar(alvo);
  });
  el.querySelector('#im-ok').onclick = (ev) => imConfirmar(alvo, ev.target);
}

async function imConfirmar(alvo, botao) {
  const A = stImp.analise; const dataRef = alvo.querySelector('#im-data').value;
  if (!dataRef) { alvo.querySelector('#im-data').focus(); return toast('Informe a data de referência: até que dia vai o relatório.', 'erro'); }
  const det = stImp.lida.formato === 'detalhamento';
  const vig = (await sb.from('importacao').select('data_referencia').eq('status', 'confirmada').order('data_referencia', { ascending: false }).limit(1)).data?.[0]?.data_referencia;
  if (vig && dataRef < vig && !(await confirmar(`Já existe planilha importada até ${fmtData(vig)}, mais nova que ${fmtData(dataRef)}. O saldo vigente continua sendo o de ${fmtData(vig)}. Importar mesmo assim?`))) return;
  const aplicarTransf = alvo.querySelector('#im-transf')?.checked ?? false;
  if (!(await confirmar(`Importar o saldo de ${A.da.length} pessoa(s) com data de referência ${fmtData(dataRef)}?${det && A.ausentes.length ? ` ${A.ausentes.length} sem saldo positivo ficam ocultas.` : ''}${A.novos.length ? ` ${A.novos.length} entram no sistema.` : ''}${A.transf.length && aplicarTransf ? ` ${A.transf.length} mudam de base.` : ''}`))) return;
  botao.disabled = true; botao.innerHTML = '<span class="spinner pequeno"></span> Importando...';
  let imp = null;
  try {
    const r1 = await sb.from('importacao').insert({ arquivo: stImp.arquivo, data_referencia: dataRef, status: 'em_analise', observacao: det ? `${BH_PARCIAL} · Detalhamento por colaborador · ${A.da.length} pessoas · ${A.ausentes.length} zeradas ou negativas ficam ocultas` : `${A.da.length} pessoas da gerência · aba ${stImp.lida.aba}` }).select().single();
    if (r1.error) throw r1.error;
    imp = r1.data;
    // novos colaboradores
    if (A.novos.length) {
      const r = await sb.from('colaborador').insert(A.novos.map((n) => ({ matricula: n.matricula, nome: n.nome, unidade_id: n.unidade_id, jornada_id: stImp.jornadaNova, jornada_confirmada: false }))).select('id,matricula');
      if (r.error) throw r.error;
      r.data.forEach((c) => { const n = A.novos.find((x) => x.matricula === normMat(c.matricula)); if (n) n.colab = { id: c.id }; });
    }
    if (aplicarTransf) for (const t of A.transf) {
      const r = await sb.from('colaborador').update({ unidade_id: t.unidade_id }).eq('id', t.colab.id);
      if (r.error) throw r.error;
    }
    const pos = A.da.filter((r) => r.colab?.id).map((r) => ({ colaborador_id: r.colab.id, importacao_id: imp.id, data_referencia: dataRef, saldo_horas: r.saldo, saldo_calculado: r.anterior }));
    for (let i = 0; i < pos.length; i += 500) { const r = await sb.from('posicao_saldo').insert(pos.slice(i, i + 500)); if (r.error) throw r.error; }
    const r3 = await sb.from('importacao').update({ status: 'confirmada', confirmado_por: App.bh.user_id, confirmado_em: new Date().toISOString() }).eq('id', imp.id);
    if (r3.error) throw r3.error;
    stImp.lida = null; stImp.analise = null; bhInvalidar();
    toast(`Importação concluída: ${pos.length} saldos atualizados.`, 'ok');
    await Paginas['bh-importar'](alvo);
  } catch (e) {
    if (imp) await sb.from('importacao').update({ status: 'rejeitada', observacao: `Falhou: ${erroMsg(e)}` }).eq('id', imp.id);
    toast(`A importação não foi concluída: ${erroMsg(e)}`, 'erro');
    botao.disabled = false; botao.innerHTML = `${ic('check')} Confirmar importação`;
  }
}

async function imHistorico(alvo) {
  const el = alvo.querySelector('#im-hist');
  const { data, error } = await sb.from('importacao').select('*').order('criado_em', { ascending: false }).limit(30);
  if (error) { el.innerHTML = `<div class="erro-box">${esc(erroMsg(error))}</div>`; return; }
  const vigente = data.filter((i) => i.status === 'confirmada').sort((a, b) => b.data_referencia.localeCompare(a.data_referencia) || b.id - a.id)[0];
  el.innerHTML = data.length ? `<div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Feita em</th><th>Arquivo</th><th>Referência</th><th>Situação</th><th>Observação</th><th></th></tr></thead><tbody>
    ${data.map((i) => `<tr><td class="small nowrap">${fmtDataHora(i.criado_em)}</td><td class="small">${esc(i.arquivo)}</td><td class="nowrap"><b>${fmtData(i.data_referencia)}</b></td>
      <td>${i.status === 'confirmada' ? `<span class="selo s-concluido">${i === vigente ? 'Vigente' : 'Confirmada'}</span>` : i.status === 'rejeitada' ? '<span class="selo s-na">Desfeita</span>' : '<span class="selo s-pendente">Em análise</span>'}</td>
      <td class="small">${esc(i.observacao || '')}</td><td class="r">${i === vigente ? `<button class="btn btn-peq btn-perigo" data-desfazer="${i.id}">Desfazer</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="small muted mt-s">Nenhuma importação ainda.</div>';
  el.querySelector('[data-desfazer]')?.addEventListener('click', async (e) => {
    if (!(await confirmar('Desfazer esta importação? Os saldos voltam para os da importação anterior. Os colaboradores que entraram por ela continuam cadastrados.', { ok: 'Desfazer', perigo: true }))) return;
    const { error: e2 } = await sb.from('importacao').update({ status: 'rejeitada' }).eq('id', Number(e.target.dataset.desfazer));
    if (e2) return toast(erroMsg(e2), 'erro');
    bhInvalidar(); toast('Importação desfeita.'); imHistorico(alvo);
  });
}

/* =====================================================================
   Pedido de folga: decisão do gestor, Minhas horas (colaborador) e Aprovações
   ===================================================================== */
async function bhDecidir(f, aprovar, depois) {
  let motivo = null;
  if (!aprovar) {
    const m = abrirModal({
      titulo: 'Recusar pedido de folga',
      corpo: `<div class="small muted" style="margin-bottom:12px">${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · ${fmtN(f.horas_previstas)}</div>
        <div class="campo"><label>Motivo (o colaborador vai ver)</label><textarea class="input" id="dc-mot" placeholder="Ex.: equipe reduzida nessa semana"></textarea></div>`,
      rodape: '<button class="btn" data-fechar>Voltar</button><button class="btn btn-perigo" id="dc-ok">Recusar</button>',
    });
    motivo = await new Promise((ok) => {
      m.querySelector('#dc-ok').onclick = () => { const v = m.querySelector('#dc-mot').value.trim(); if (!v) return toast('Informe o motivo.', 'erro'); ok(v); };
      m.querySelector('[data-fechar]').addEventListener('click', () => ok(undefined));
    });
    if (motivo === undefined) return;
  }
  const { error } = await sb.rpc('bh_decidir_pedido', { p_folga: f.id, p_aprovar: aprovar, p_motivo: motivo });
  if (error) return toast(erroMsg(error), 'erro');
  fecharModal(); bhInvalidar(); atualizarBadges();
  toast(aprovar ? 'Folga aprovada.' : 'Pedido recusado.', 'ok');
  await depois?.();
}

const BH_SIT_COLAB = (f, hoje) => {
  if (f.status === 'pendente') return '<span class="selo s-em_andamento">Aguardando aprovação</span>';
  if (f.status === 'recusada') return '<span class="selo s-nao_concluido">Recusada</span>';
  if (f.status === 'cancelada') return '<span class="selo s-na">Cancelada</span>';
  if (['realizada', 'parcial'].includes(f.status)) return `<span class="selo s-concluido">${bhRotStatus(f)}</span>`;
  return f.data < hoje ? '<span class="selo s-pendente">Aprovada · aguardando o ponto</span>' : '<span class="selo s-concluido">Aprovada</span>';
};

/* ---------- Minhas horas ---------- */
Paginas['bh-minhas'] = async (alvo) => {
  const abrirPedido = location.hash.includes('?pedir');
  if (abrirPedido) history.replaceState(null, '', '#/bh-minhas');
  alvo.innerHTML = '<div class="bloco-carregando"><div class="spinner"></div></div>';
  const id = App.bh?.colaborador_id;
  const D = await bhCarregar(true);
  const p = D.todas.find((x) => x.id === id);
  if (!p) { alvo.innerHTML = `<div class="card">${vazio('Seu login ainda não está ligado ao seu cadastro do Banco de Horas. Fale com o administrador.', 'relogio')}</div>`; return; }
  const hoje = hojeSP();
  const fim = addDias(hoje, 41);
  const { data: ocup, error } = await sb.rpc('bh_ocupacao', { p_de: hoje, p_ate: fim, p_colaborador: id });
  if (error) throw error;
  const occ = new Map((ocup || []).map((o) => [o.data, o]));
  const fol = D.folgas.filter((f) => f.colaborador_id === id).sort((a, b) => b.data.localeCompare(a.data));
  const fer = bhFeriadosPessoa(D, p);
  const futuras = fol.filter((f) => BH_APROVADAS.includes(f.status) && f.data >= hoje);
  const aguardando = fol.filter((f) => f.status === 'pendente');
  const ref = p.data_referencia;
  const porData = new Map(fol.filter((f) => !BH_INATIVA.includes(f.status)).map((f) => [f.data, f]));
  const au = bhAusPessoa(D, id);
  // calendário das próximas 6 semanas
  const ini = addDias(hoje, -semanaSeg(hoje));
  const cel = [];
  for (let d = ini; d <= addDias(ini, 41); d = addDias(d, 1)) {
    const o = occ.get(d); const f = porData.get(d); const passado = d < hoje; const util = ehUtil(d) && !fer[d];
    const nivel = !o || !o.limite ? '' : o.pessoas >= o.limite ? 'cheio' : o.pessoas / o.limite >= 0.66 ? 'quase' : '';
    let marca = '';
    if (f) marca = `<span class="mh-f ${f.status === 'pendente' ? 'pd' : ''}">${f.status === 'pendente' ? 'pedido' : 'folga'} ${fmtN(bhHorasFolga(f))}</span>`;
    else if (au[d]) marca = `<span class="bh-aus">${esc(bhAusTxt(au[d]))}</span>`;
    else if (fer[d]) marca = `<span class="bh-fer" title="${esc(fer[d])}">Feriado</span>`;
    const bloq = f || au[d];
    cel.push(`<button type="button" class="mh-d ${passado ? 'out' : ''} ${util ? '' : 'we'} ${au[d] && !f ? 'au' : nivel} ${f ? 'tem' : ''}" ${passado || !util || bloq ? 'disabled' : `data-pedir="${d}"`}>
      <span class="mh-dia">${Number(d.slice(8, 10))}${d.slice(8, 10) === '01' || d === ini ? `/${BH_MES[Number(d.slice(5, 7)) - 1]}` : ''}</span>${o && util && !passado && !bloq ? `<span class="mh-o" title="Pessoas da sua equipe de folga neste dia">${o.pessoas}${o.limite ? ` de ${o.limite}` : ''}</span>` : ''}${marca}</button>`);
  }
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Minhas horas</h1><p>${esc(nomeBonito(p.nome))} · ${esc(p.unidade === p.regional ? p.unidade : `${p.unidade} · ${p.regional}`)} · saldo do ponto de ${ref ? fmtData(ref) : '—'} mais o que foi lançado depois</p></div>
      <button class="btn btn-primario" id="mh-pedir">${ic('mais')} Pedir folga</button></div>
    ${D.ocultos?.some((x) => x.id === p.id) ? `<div class="aviso-box" style="margin-bottom:14px">Seu saldo não veio na planilha de ${fmtData(D.vigente.data_referencia)}, que só traz quem tem saldo positivo: ele está zerado ou negativo. O valor abaixo é o da planilha de ${ref ? fmtData(ref) : '—'} e se atualiza quando chegar uma planilha completa.</div>` : ''}
    <div class="kpis k4">
      <div class="kpi" style="--kpi-cor:#2F6F9F"><div class="kpi-rot">Saldo atual</div><div class="kpi-val ${clsSaldo(p.saldo_atual)}">${fmtH(p.saldo_atual, 1)}</div><div class="kpi-det">${p.saldo_atual < 0 ? 'horas devendo' : 'horas a folgar'}</div></div>
      <div class="kpi" style="--kpi-cor:#1A4468"><div class="kpi-rot">Folgas aprovadas</div><div class="kpi-val">${futuras.length}</div><div class="kpi-det">${fmtN(futuras.reduce((s, f) => s + f.horas_previstas, 0))} daqui pra frente</div></div>
      <div class="kpi" style="--kpi-cor:#D99A1E"><div class="kpi-rot">Pedidos aguardando</div><div class="kpi-val">${aguardando.length}</div><div class="kpi-det">esperando o gestor</div></div>
      <div class="kpi" style="--kpi-cor:#5E7489"><div class="kpi-rot">Saldo depois das folgas</div><div class="kpi-val ${clsSaldo(p.saldo_projetado)}">${fmtH(p.saldo_projetado, 1)}</div><div class="kpi-det">contando os pedidos</div></div></div>
    <div class="card mt"><div class="card-tit">Próximas 6 semanas</div>
      <div class="card-sub">Toque num dia útil livre para pedir folga. Em cada dia: quantas pessoas da sua equipe já estão fora (folgas, pedidos e ausências) e o limite. Atestado, treinamento e férias se pedem em <a href="#/ausencias">Ausências</a>.</div>
      <div class="bh-lg"><span><i style="background:#E3ECF5;border:1px solid #B9CDE2"></i>Sua folga</span><span><i style="background:repeating-linear-gradient(45deg,#7FB8E8 0 3px,#fff 3px 6px);border:1px solid #7FB8E8"></i>Seu pedido aguardando</span><span><i style="background:#FCF3DF;border:1px solid #F0DDB0"></i>Quase no limite</span><span><i style="background:#FBE7E5;border:1px solid #C8352E"></i>Limite atingido</span><span><i style="background:#EFE8FA;border:1px solid #CDBCEB"></i>Ausência (atestado, treinamento...)</span></div>
      <div class="bh-cal">${BH_SEM.map((x) => `<div class="bh-h">${x}</div>`).join('')}${cel.join('')}</div></div>
    <div class="card mt"><div class="card-tit">Minhas folgas e pedidos</div>
      ${fol.length ? `<div class="tabela-wrap mt-s"><table class="tabela"><thead><tr><th>Data</th><th>Tipo</th><th class="r">Horas</th><th>Situação</th><th>Detalhe</th><th></th></tr></thead><tbody>
        ${fol.map((f) => { const podeCancelar = ['pendente', ...BH_APROVADAS].includes(f.status) && f.data >= hoje; return `<tr style="${BH_INATIVA.includes(f.status) ? 'opacity:.6' : ''}">
          <td class="nowrap"><b>${fmtData(f.data)}</b> <span class="small muted">${BH_SEM[semanaSeg(f.data)]}</span></td><td>${BH_MOD[f.modalidade]}</td><td class="r num">${fmtN(f.horas_previstas)}</td>
          <td>${BH_SIT_COLAB(f, hoje)}</td><td class="small" style="max-width:260px">${esc(f.status === 'recusada' ? `Motivo: ${f.decisao_motivo || ''}` : f.justificativa || '')}${f.status === 'pendente' && f.pedido_em ? `<div class="muted">Pedido em ${fmtDataHora(f.pedido_em)}</div>` : ''}</td>
          <td class="r">${podeCancelar ? `<button class="btn btn-peq" data-cancelar="${f.id}">Cancelar</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` : `<div class="small muted mt-s">Nenhuma folga ainda. Use “Pedir folga”.</div>`}</div>`;
  const recarregar = () => Paginas['bh-minhas'](alvo);
  alvo.querySelector('#mh-pedir').onclick = () => bhModalPedido(p, D, occ, null, recarregar);
  alvo.querySelectorAll('[data-pedir]').forEach((b) => b.onclick = () => bhModalPedido(p, D, occ, b.dataset.pedir, recarregar));
  alvo.querySelectorAll('[data-cancelar]').forEach((b) => b.onclick = async () => {
    const f = fol.find((x) => x.id === Number(b.dataset.cancelar));
    const m = abrirModal({
      titulo: f.status === 'pendente' ? 'Desistir do pedido' : 'Cancelar folga',
      corpo: `<div class="small muted" style="margin-bottom:12px">${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · ${fmtN(f.horas_previstas)}. ${f.status === 'pendente' ? '' : 'Seu gestor fica sabendo pelo painel.'}</div>
        <div class="campo"><label>Motivo (opcional)</label><input class="input" id="cf-mot"></div>`,
      rodape: `<button class="btn" data-fechar>Voltar</button><button class="btn btn-perigo" id="cf-ok">${f.status === 'pendente' ? 'Desistir do pedido' : 'Cancelar folga'}</button>`,
    });
    m.querySelector('#cf-ok').onclick = async (ev) => {
      ev.target.disabled = true;
      const { error: e } = await sb.rpc('bh_cancelar_minha_folga', { p_folga: f.id, p_motivo: m.querySelector('#cf-mot').value });
      if (e) { ev.target.disabled = false; return toast(erroMsg(e), 'erro'); }
      fecharModal(); bhInvalidar(); toast('Cancelado.', 'ok'); recarregar();
    };
  });
  if (abrirPedido) bhModalPedido(p, D, occ, null, recarregar);
};

function bhModalPedido(p, D, occ, dataIni, depois) {
  const hoje = hojeSP();
  let d0 = dataIni || hoje;
  while (!ehUtil(d0)) d0 = addDias(d0, 1);
  const m = abrirModal({
    titulo: 'Pedir folga',
    corpo: `<div class="small muted" style="margin-bottom:12px">Saldo atual ${fmtH(p.saldo_atual, 1)} · depois das folgas já marcadas ${fmtH(p.saldo_projetado, 1)}. O pedido vai para o seu executivo ou gerente aprovar.</div>
      <div class="linha-campos"><div class="campo"><label>Data</label><input type="date" class="input" id="pf-data" value="${d0}" min="${hoje}"></div>
        <div class="campo"><label>Tipo</label><select class="input" id="pf-mod">${Object.entries(BH_MOD).map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select></div></div>
      <div class="linha-campos"><div class="campo"><label>Horas <span class="muted" style="font-weight:400">(7,5 = 7h30)</span></label><input type="number" step="0.25" min="0.25" class="input" id="pf-horas" value="${bhHorasPadrao(D, p, 'dia')}" readonly></div><div></div></div>
      <div class="campo"><label>Observação para o gestor (opcional)</label><input class="input" id="pf-obs" maxlength="300"></div>
      <div id="pf-info" class="mt-s"></div>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="pf-ok">${ic('check')} Enviar pedido</button>`,
  });
  const data = m.querySelector('#pf-data'); const mod = m.querySelector('#pf-mod'); const horas = m.querySelector('#pf-horas');
  const info = m.querySelector('#pf-info'); const ok = m.querySelector('#pf-ok');
  let consulta = 0;
  const avaliar = async () => {
    const d = data.value; const h = Number(horas.value) || 0; const meu = ++consulta;
    if (!d) { info.innerHTML = ''; return; }
    let o = occ.get(d);
    if (!o) { const r = await sb.rpc('bh_ocupacao', { p_de: d, p_ate: d, p_colaborador: p.id }); o = r.data?.[0]; }
    if (meu !== consulta) return;
    const avisos = []; let bloqueio = '';
    if (d < hoje) bloqueio = 'Escolha uma data de hoje em diante.';
    else if (o?.eu) bloqueio = 'Você já tem folga ou pedido neste dia.';
    else if (bhAusPessoa(D, p.id)[d]) bloqueio = `Você tem ausência neste dia: ${bhAusTxt(bhAusPessoa(D, p.id)[d])}.`;
    else if (o?.limite && o.pessoas >= o.limite) bloqueio = `Este dia já atingiu o limite de ${o.limite} pessoas de folga na sua equipe. Escolha outra data.`;
    if (semanaSeg(d) >= 5) avisos.push('A data cai num fim de semana.');
    const fer = bhFeriadosPessoa(D, p); if (fer[d]) avisos.push(`A data é feriado (${fer[d]}).`);
    if (p.saldo_projetado - h < -0.005) avisos.push(`Com esta folga, seu saldo fica em ${fmtN(p.saldo_projetado - h)} (devendo horas).`);
    info.innerHTML = `${o && !bloqueio ? `<div class="small muted" style="margin-bottom:8px">${o.pessoas} pessoa(s) da sua equipe de folga neste dia${o.limite ? ` · limite ${o.limite}` : ''}.</div>` : ''}
      ${bloqueio ? `<div class="erro-box" style="margin:0">${esc(bloqueio)}</div>` : ''}
      ${avisos.length ? `<div class="alerta warn" style="margin:${bloqueio ? '8px' : '0'} 0 0">${ic('alerta')}<div>${avisos.map(esc).join('<br>')}</div></div>` : ''}`;
    ok.disabled = !!bloqueio;
  };
  mod.onchange = () => { horas.value = bhHorasPadrao(D, p, mod.value); horas.readOnly = mod.value !== 'horas'; avaliar(); };
  data.oninput = avaliar; horas.oninput = avaliar; avaliar();
  ok.onclick = async () => {
    const h = Number(horas.value);
    if (!(h > 0)) return toast('Informe as horas.', 'erro');
    ok.disabled = true; ok.innerHTML = '<span class="spinner pequeno"></span> Enviando...';
    const { error } = await sb.rpc('bh_pedir_folga', { p_data: data.value, p_modalidade: mod.value, p_horas: mod.value === 'horas' ? h : null, p_obs: m.querySelector('#pf-obs').value });
    if (error) { ok.disabled = false; ok.innerHTML = `${ic('check')} Enviar pedido`; return toast(erroMsg(error), 'erro'); }
    fecharModal(); bhInvalidar(); toast('Pedido enviado. Você vê a resposta aqui e na tela inicial.', 'ok'); await depois();
  };
}

/* ---------- Aprovações (executivo, gerente e administrador) ---------- */
const stApr = { aba: 'pendentes' };
Paginas['bh-aprovacoes'] = async (alvo) => {
  if (location.hash.includes('?historico')) { stApr.aba = 'historico'; history.replaceState(null, '', '#/bh-aprovacoes'); }
  alvo.innerHTML = '<div class="bloco-carregando"><div class="spinner"></div></div>';
  const D = await bhCarregar(true);
  const hoje = hojeSP();
  const meu = App.bh?.colaborador_id;
  const pessoa = (id) => D.todas.find((x) => x.id === id) || {};
  const pend = D.folgas.filter((f) => f.status === 'pendente' && f.colaborador_id !== meu).sort((a, b) => a.data.localeCompare(b.data));
  const desde = new Date(Date.now() - 30 * 864e5).toISOString();
  const hist = D.folgas.filter((f) => (f.origem === 'pedido' && f.decidido_em && f.decidido_em >= desde) || (f.cancelado_por && f.cancelado_em >= desde))
    .sort((a, b) => (b.cancelado_em || b.decidido_em).localeCompare(a.cancelado_em || a.decidido_em));
  const ocupacao = (f) => {
    const p = pessoa(f.colaborador_id);
    const n = new Set([...D.folgas.filter((x) => x.data === f.data && !BH_INATIVA.includes(x.status)), ...(D.ausDias || []).filter((a) => a.data === f.data)].filter((x) => pessoa(x.colaborador_id).regional === p.regional).map((x) => x.colaborador_id)).size;
    return { n, lim: D.limites[p.regional] };
  };
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Aprovações</h1><p>Pedidos de folga dos colaboradores. Uma aprovação basta: do executivo do escopo ou do gerente.</p></div></div>
    <div class="abas"><button data-aba="pendentes" class="${stApr.aba === 'pendentes' ? 'ativo' : ''}">${ic('relogio')} Aguardando${pend.length ? ` <b class="nav-badge">${pend.length}</b>` : ''}</button>
      <button data-aba="historico" class="${stApr.aba === 'historico' ? 'ativo' : ''}">${ic('historico')} Últimos 30 dias</button></div>
    <div id="ap-corpo"></div>`;
  alvo.querySelectorAll('.abas button').forEach((b) => b.onclick = () => { stApr.aba = b.dataset.aba; Paginas['bh-aprovacoes'](alvo); });
  const corpo = alvo.querySelector('#ap-corpo');
  const recarregar = () => Paginas['bh-aprovacoes'](alvo);
  if (stApr.aba === 'pendentes') {
    corpo.innerHTML = pend.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Data da folga</th><th>Colaborador</th><th>Tipo</th><th class="r">Horas</th><th class="r">Saldo hoje</th><th class="r">Saldo depois</th><th>Equipe no dia</th><th>Pedido</th><th></th></tr></thead><tbody>
      ${pend.map((f) => { const p = pessoa(f.colaborador_id); const o = ocupacao(f); const atrasado = f.data < hoje; return `<tr>
        <td class="nowrap"><b>${fmtData(f.data)}</b> <span class="small muted">${BH_SEM[semanaSeg(f.data)]}</span>${atrasado ? '<div class="small" style="color:#B3352E">a data já passou</div>' : ''}</td>
        <td class="clicavel" data-ficha="${p.id}"><b>${esc(nomeBonito(p.nome || ''))}</b><div class="small muted">${esc(p.unidade || '')}</div></td>
        <td>${BH_MOD[f.modalidade]}</td><td class="r num">${fmtN(f.horas_previstas)}</td>
        <td class="r num ${clsSaldo(p.saldo_atual)}">${fmtN(p.saldo_atual)}</td><td class="r num ${clsSaldo(p.saldo_projetado)}"><b>${fmtN(p.saldo_projetado)}</b></td>
        <td class="nowrap">${o.lim ? `<span class="${o.n > o.lim ? 'bh-neg' : ''}">${o.n} de ${o.lim}</span>` : `${o.n} pessoa(s)`}</td>
        <td class="small" style="max-width:200px">${f.pedido_em ? fmtDataHora(f.pedido_em) : ''}${f.justificativa ? `<div>“${esc(f.justificativa)}”</div>` : ''}</td>
        <td class="r nowrap"><button class="btn btn-peq btn-primario" data-aprov="${f.id}">${ic('check')} Aprovar</button> <button class="btn btn-peq btn-perigo" data-recus="${f.id}">Recusar</button></td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="small muted mt-s">“Saldo depois” já desconta todas as folgas marcadas e os pedidos da pessoa. Pode ficar negativo.</div>`
      : `<div class="card">${vazio('Nenhum pedido de folga aguardando.', 'check')}</div>`;
  } else {
    const situ = (f) => /^Devolvida/.test(f.justificativa || '') ? '<span class="selo s-na">Devolvida por ausência</span>' : f.cancelado_por ? '<span class="selo s-na">Cancelada pelo colaborador</span>' : f.status === 'recusada' ? '<span class="selo s-nao_concluido">Recusada</span>' : '<span class="selo s-concluido">Aprovada</span>';
    corpo.innerHTML = hist.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Quando</th><th>Colaborador</th><th>Folga</th><th>Situação</th><th>Detalhe</th></tr></thead><tbody>
      ${hist.map((f) => { const p = pessoa(f.colaborador_id); return `<tr><td class="small nowrap">${fmtDataHora(f.cancelado_em || f.decidido_em)}</td>
        <td class="clicavel" data-ficha="${p.id}"><b>${esc(nomeBonito(p.nome || ''))}</b><div class="small muted">${esc(p.unidade || '')}</div></td>
        <td class="nowrap">${fmtData(f.data)} · ${BH_MOD[f.modalidade]} · ${fmtN(f.horas_previstas)}</td><td>${situ(f)}</td>
        <td class="small">${esc(f.status === 'recusada' ? f.decisao_motivo || '' : f.cancelado_por ? f.justificativa || '' : '')}</td></tr>`; }).join('')}
      </tbody></table></div>` : `<div class="card">${vazio('Nada nos últimos 30 dias.', 'historico')}</div>`;
  }
  const achar = (id) => D.folgas.find((f) => f.id === Number(id));
  corpo.querySelectorAll('[data-aprov]').forEach((b) => b.onclick = () => bhDecidir(achar(b.dataset.aprov), true, recarregar));
  corpo.querySelectorAll('[data-recus]').forEach((b) => b.onclick = () => bhDecidir(achar(b.dataset.recus), false, recarregar));
  corpo.querySelectorAll('[data-ficha]').forEach((td) => td.onclick = () => bhFicha(Number(td.dataset.ficha), async () => { bhInvalidar(); }));
};
