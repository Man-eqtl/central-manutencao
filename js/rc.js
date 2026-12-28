/* =====================================================================
   Central de Manutenção — Reclamações de Clientes (RC)
   ===================================================================== */
'use strict';

// regional, base e controller aceitam várias escolhas (listas vazias = todos)
const RC_F0 = () => ({ regional: [], controller: [], base: [], status: 'abertas', prazo: '', grupo: '', mes: '', ano: '', q: '' });
const RC = { dados: null, cfg: null, f: RC_F0(),
  tab: { pag: 0, ord: 'dias_restantes', dir: 1 }, cls: { modo: 'sem', sel: new Set(), pag: 0 } };
const ST_COR = { 'Atrasada': '#C0392B', 'Pendente no prazo': '#7FB8E8', 'Respondida no prazo': '#1E8A5A', 'Respondida fora do prazo': '#D9961A' };
const ST_ORDEM = ['Atrasada', 'Pendente no prazo', 'Respondida fora do prazo', 'Respondida no prazo'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/* ---------- dados ----------
   As notas ficam guardadas no navegador. A cada visita só vem do banco o que mudou desde a última vez.
   Tudo o que depende do dia ou da configuração (situação do prazo, dias, controller, grupo) é recalculado
   aqui na hora. Baixa tudo de novo quando: a estrutura mudou (versão), o acesso da pessoa mudou,
   a cópia tem mais de 7 dias, ou alguém clica em "Recarregar tudo". */
const RC_CACHE_DIAS = 7;
const idb = {
  abrir() { return new Promise((ok, falha) => { const r = indexedDB.open('central-manutencao', 1); r.onupgradeneeded = () => r.result.createObjectStore('cache'); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); }); },
  async ler(k) { try { const db = await this.abrir(); return await new Promise((ok) => { const t = db.transaction('cache').objectStore('cache').get(k); t.onsuccess = () => ok(t.result || null); t.onerror = () => ok(null); }); } catch { return null; } },
  async gravar(k, v) { try { const db = await this.abrir(); await new Promise((ok) => { const t = db.transaction('cache', 'readwrite'); t.objectStore('cache').put(v, k); t.oncomplete = ok; t.onerror = ok; }); } catch { /* sem cópia local */ } },
  async limpar() { try { const db = await this.abrir(); await new Promise((ok) => { const t = db.transaction('cache', 'readwrite'); t.objectStore('cache').clear(); t.oncomplete = ok; t.onerror = ok; }); } catch { /* nada guardado */ } },
};
async function baixarNotas(desde) {
  const linhas = [];
  for (let de = 0; de < 500000; de += 1000) {
    const { data, error } = await sb.rpc('rc_dados', desde ? { p_desde: desde } : {}).range(de, de + 999);
    if (error) throw error;
    linhas.push(...data);
    if (data.length < 1000) break;
  }
  return linhas;
}
async function rcCarregar(forcar = false) {
  if (RC.dados && !forcar) return;
  const cfg = await sb.rpc('rc_config');
  if (cfg.error) throw cfg.error;
  RC.cfg = cfg.data;
  const chave = 'rc:' + App.eu.email;
  const assinatura = JSON.stringify([RC.cfg.versao, RC.cfg.nivel, RC.cfg.bases]);
  const guardado = forcar === 'tudo' ? null : await idb.ler(chave);
  const valido = guardado && guardado.assinatura === assinatura && Date.now() - guardado.quando < RC_CACHE_DIAS * 864e5;
  let linhas;
  if (valido) {
    // margem de 10 minutos para não perder nada que foi gravado enquanto a última carga rodava
    const desde = new Date(new Date(guardado.em).getTime() - 10 * 60000).toISOString();
    const novas = await baixarNotas(desde);
    const mapa = new Map(guardado.linhas.map((n) => [n.nota, n]));
    novas.forEach((n) => mapa.set(n.nota, n));
    linhas = [...mapa.values()];
    RC.carga = { tipo: 'parcial', vieram: novas.length };
  } else {
    linhas = await baixarNotas(null);
    RC.carga = { tipo: 'completa', vieram: linhas.length };
  }
  await idb.gravar(chave, { assinatura, em: RC.cfg.agora, quando: valido ? guardado.quando : Date.now(), linhas });
  // a chegada só é conhecida para notas que apareceram depois da primeira carga (a do histórico)
  RC.inicio = linhas.reduce((m, n) => { const d = diaSP(n.primeira_carga); return d && (!m || d < m) ? d : m; }, null);
  RC.dados = linhas.map(prepNota);
}
const diaSP = (ts) => (ts ? new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : null);
const CH_COR = { 'Chegou vencida': '#C0392B', 'Chegou com até 2 dias': '#D9961A', 'Chegou com prazo': '#7FB8E8' };
const CH_ORDEM = ['Chegou vencida', 'Chegou com até 2 dias'];
// mesmas regras da visão rc_v do banco, recalculadas com a data de hoje e a configuração atual
function prepNota(n) {
  const hoje = RC.cfg.hoje || hojeISO();
  const dias = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
  n.aberta = !['FINL', 'CANC'].includes(n.status);
  n.respondida_em = n.aberta ? null : (n.fim_avaria || n.modificada_em || null);
  if (!n.aberta) n.status_rc = !n.prazo || (n.respondida_em && n.respondida_em <= n.prazo) ? 'Respondida no prazo' : 'Respondida fora do prazo';
  else n.status_rc = n.prazo && n.prazo < hoje ? 'Atrasada' : 'Pendente no prazo';
  n.dias_restantes = n.prazo ? dias(n.prazo, hoje) : null;
  // chegada na manutenção = 1º dia em que a nota veio no export
  const ch = diaSP(n.primeira_carga);
  n.chegou_em = ch && RC.inicio && ch > RC.inicio ? ch : null;
  n.folga_chegada = n.chegou_em && n.prazo ? dias(n.prazo, n.chegou_em) : null;
  n.chegada = n.folga_chegada == null ? null : n.folga_chegada < 0 ? 'Chegou vencida' : n.folga_chegada <= 2 ? 'Chegou com até 2 dias' : 'Chegou com prazo';
  n.mes_chegada = n.chegou_em ? n.chegou_em.slice(0, 7) : '';
  const t = (RC.cfg.tipos || []).find((x) => x.nome === n.tipo);
  n.tipo_grupo = t?.grupo || null;
  const base = n.base && n.base !== 'Sem base' ? n.base : null;
  n.regional = (RC.cfg.controllers || []).find((c) => c.base === base)?.regional || n.regional || null;
  n.base = base || 'Sem base';
  n.controller = controllerDe(n);
  n.mes_resp = n.respondida_em ? n.respondida_em.slice(0, 7) : '';
  n.mes_criada = n.criada_em ? n.criada_em.slice(0, 7) : '';
  n.ano = n.criada_em ? n.criada_em.slice(0, 4) : '';
  return n;
}
const rcNivel = () => RC.cfg?.nivel || nivelDe('reclamacoes');
const rcAdmin = () => rcNivel() === 'admin';
const rcEdita = () => ['editar', 'admin'].includes(rcNivel());
const rcPodeBase = (b) => rcEdita() && (!RC.cfg?.bases || RC.cfg.bases.includes(b));
function controllerDe(n) {
  const c = (RC.cfg.controllers || []).find((x) => x.base === n.base);
  const t = (RC.cfg.tipos || []).find((x) => x.nome === n.tipo);
  return (t?.regra === 'tensao' ? c?.controller_tensao : null) || c?.controller || 'Sem controller';
}
const mesNome = (ym) => { if (!ym) return '—'; const [a, m] = ym.split('-'); return `${MESES[Number(m) - 1]}/${a.slice(2)}`; };

function filtrar(lista, { semStatus = false } = {}) {
  const f = RC.f; const q = norm(f.q);
  const tem = (l, v) => !l.length || l.includes(v);
  return lista.filter((n) => tem(f.regional, n.regional || 'Sem regional') && tem(f.controller, n.controller) && tem(f.base, n.base)
    && (semStatus || !f.status || (f.status === 'abertas' ? n.aberta : f.status === 'FINL' ? n.status === 'FINL' : f.status === 'CANC' ? n.status === 'CANC' : true))
    && (semStatus || !f.prazo || n.status_rc === f.prazo)
    && (!f.grupo || (n.tipo_grupo || 'Sem tipo') === f.grupo) && (!f.mes || n.mes_resp === f.mes) && (!f.ano || n.ano === f.ano)
    && (!q || norm([n.nota, n.cidade, n.bairro, n.cliente, n.instalacao, n.conta_contrato, n.tipo, n.controller].join(' ')).includes(q)));
}
function opcoes(lista, campo) { return [...new Set(lista.map((n) => n[campo]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR')); }

// lista com caixinhas: escolhe uma ou várias opções; aplica ao fechar
function mselHTML(id, rot, ops, vals, todos) {
  const nomes = ops.filter(([v]) => vals.includes(v)).map(([, t]) => t);
  const txt = !nomes.length ? todos : nomes.length <= 2 ? nomes.join(', ') : `${nomes.length} ${rot.toLowerCase().replace(/l$/, 'is').replace(/([^s])$/, '$1s')}`;
  return `<div class="campo"><label>${rot}</label><button type="button" class="input msel ${vals.length ? 'ativo' : ''}" data-m="${id}" title="${esc(nomes.join(', ') || todos)}"><span>${esc(txt)}</span>${ic('chevron-down')}</button>
    <template data-ops="${id}">${ops.map(([v, t]) => `<label class="check"><input type="checkbox" value="${esc(v)}" ${vals.includes(v) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</template></div>`;
}
function filtrosHTML(campos = ['regional', 'controller', 'base', 'status', 'prazo', 'grupo', 'mes', 'ano']) {
  const f = RC.f;
  // as opções de base e de controller seguem a regional (e a base) escolhida
  const d = RC.dados; const dReg = d.filter((n) => !f.regional.length || f.regional.includes(n.regional || 'Sem regional'));
  const dBase = dReg.filter((n) => !f.base.length || f.base.includes(n.base));
  const sel = (id, rot, ops, val, todos = 'Todos') => `<div class="campo"><label>${rot}</label><select class="input ${val ? 'ativo' : ''}" data-f="${id}"><option value="">${todos}</option>${ops.map(([v, t]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  const m = {
    regional: mselHTML('regional', 'Regional', [...new Set(d.map((n) => n.regional || 'Sem regional'))].sort().map((x) => [x, x === 'Sem regional' ? x : 'Regional ' + x]), f.regional, 'Todas'),
    controller: mselHTML('controller', 'Controller', [...new Set([...opcoes(dBase, 'controller'), ...f.controller])].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((x) => [x, titulo(x)]), f.controller, 'Todos'),
    base: mselHTML('base', 'Base', [...new Set([...opcoes(dReg, 'base'), ...f.base])].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((x) => [x, x]), f.base, 'Todas'),
    status: sel('status', 'Status da nota', [['abertas', 'Abertas (ATIV)'], ['FINL', 'Finalizadas (FINL)'], ['CANC', 'Canceladas (CANC)']], f.status, 'Todas'),
    prazo: sel('prazo', 'Prazo', ST_ORDEM.map((x) => [x, x]), f.prazo),
    grupo: sel('grupo', 'Tipo', [...opcoes(d, 'tipo_grupo').map((x) => [x, x]), ['Sem tipo', 'Sem tipo']], f.grupo),
    mes: sel('mes', 'Mês da resposta', opcoes(d, 'mes_resp').reverse().map((x) => [x, mesNome(x)]), f.mes),
    ano: sel('ano', 'Ano', opcoes(d, 'ano').reverse().map((x) => [x, x]), f.ano),
  };
  return `<div class="filtros">${campos.map((c) => m[c]).join('')}<button class="btn limpar" id="limpar" title="Limpar filtros">${ic('filter-off')}</button></div>`;
}
function ligarFiltros(raiz, redesenhar) {
  $$('[data-f]', raiz).forEach((s) => { s.onchange = () => { RC.f[s.dataset.f] = s.value; RC.tab.pag = 0; redesenhar(); }; });
  $$('[data-m]', raiz).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); abrirMsel(b, raiz, redesenhar); }; });
  const l = $('#limpar', raiz); if (l) l.onclick = () => { RC.f = RC_F0(); redesenhar(); };
}
// janelinha de caixinhas abaixo do botão (fica por cima da barra de filtros); usada também no jurídico
function abrirMselGen(btn, opsHTML, iniciais, aoAplicar) {
  document.querySelector('.msel-pop')?.remove();
  const pop = document.createElement('div'); pop.className = 'msel-pop';
  pop.innerHTML = `<div class="msel-lista">${opsHTML}</div><div class="msel-rodape"><button type="button" class="btn btn-mini" data-x="todos">Todas</button><button type="button" class="btn btn-mini" data-x="nenhum">Limpar</button><button type="button" class="btn btn-primario btn-mini" data-x="ok">Aplicar</button></div>`;
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.minWidth = Math.max(r.width, 200) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = (r.bottom + 4) + 'px';
  const inicial = JSON.stringify(iniciais);
  const fechar = () => { document.removeEventListener('mousedown', fora, true); pop.remove(); };
  const aplicar = () => { fechar(); const vals = $$('input:checked', pop).map((c) => c.value); if (JSON.stringify(vals) !== inicial) aoAplicar(vals); };
  const fora = (e) => { if (!pop.contains(e.target)) aplicar(); };
  pop.onclick = (e) => {
    const x = e.target.closest('[data-x]'); if (!x) return;
    if (x.dataset.x === 'ok') return aplicar();
    $$('input', pop).forEach((c) => { c.checked = x.dataset.x === 'todos'; });
  };
  pop.onkeydown = (e) => { if (e.key === 'Enter') aplicar(); if (e.key === 'Escape') fechar(); };
  setTimeout(() => document.addEventListener('mousedown', fora, true));
  $('input', pop)?.focus();
}
function abrirMsel(btn, raiz, redesenhar) {
  const id = btn.dataset.m;
  abrirMselGen(btn, $(`template[data-ops="${id}"]`, raiz).innerHTML, RC.f[id], (vals) => {
    RC.f[id] = vals;
    // trocou a regional: tira as bases e controllers que ficaram de fora dela
    if (id === 'regional' && vals.length) {
      const ok = RC.dados.filter((n) => vals.includes(n.regional || 'Sem regional'));
      RC.f.base = RC.f.base.filter((b) => ok.some((n) => n.base === b));
      RC.f.controller = RC.f.controller.filter((c) => ok.some((n) => n.controller === c));
    }
    RC.tab.pag = 0; redesenhar();
  });
}

/* ---------- casca do módulo ---------- */
Rotas.rc = async function rc(alvo, partes) {
  if (!nivelDe('reclamacoes')) { location.hash = '#/'; return; }
  const aba = partes[0] || 'geral';
  const s = sistemaDe('reclamacoes');
  alvo.innerHTML = `<div class="esqueleto" style="height:90px;margin-bottom:16px"></div><div class="grade g4">${'<div class="esqueleto" style="height:110px"></div>'.repeat(4)}</div>`;
  await rcCarregar(partes[1] === 'recarregar');
  const sem = RC.dados.filter((n) => !n.tipo && n.aberta && rcPodeBase(n.base)).length;
  const chAb = RC.dados.filter((n) => n.aberta && CH_ORDEM.includes(n.chegada)).length;
  const abas = [['geral', 'layout-dashboard', 'Visão geral'], ['periodo', 'calendar-stats', 'Por período'], ['controllers', 'users', 'Controllers'], ['chegada', 'clock-exclamation', 'Chegaram vencidas'],
    ...(rcEdita() ? [['classificar', 'tag', 'Classificar tipo']] : []), ['notas', 'list-details', 'Notas'],
    ...(rcAdmin() ? [['importar', 'cloud-upload', 'Atualizar base'], ['config', 'adjustments', 'Configurar']] : [])];
  const nomeAba = abas.find((a) => a[0] === aba)?.[2] || '';
  trilha([s?.nome || 'Reclamações de clientes', nomeAba]);
  const uc = RC.cfg.ultima_carga;
  alvo.innerHTML = `<div class="cab-modulo entra"><div class="logo" style="--cor:${esc(s?.cor || '#2A6BB0')}">${ic(s?.icone || 'message-report')}</div>
      <div><h1>Reclamações de clientes</h1><div class="sub">Manutenção RD · Super Sul${uc ? ` · base atualizada em ${dataHoraBR(uc.feita_em)}` : ' · nenhuma base enviada ainda'}${RC.carga ? ` · ${RC.carga.tipo === 'parcial' ? fmtN(RC.carga.vieram) + ' notas novas ou alteradas desde a sua última visita' : 'carga completa'}` : ''}</div></div>
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center"><button class="btn btn-mini" id="rc-recarregar" title="Descarta a cópia guardada neste navegador e baixa tudo do banco">${ic('refresh')} Recarregar tudo</button><span class="tag ${rcAdmin() ? 't-gold' : rcEdita() ? 't-blue' : 't-ok'}">${NIVEL_NOME[rcNivel()]}${RC.cfg.bases ? ' · ' + esc(RC.cfg.bases.join(', ')) : ''}</span></div></div>
    <div class="abas">${abas.map(([k, i, n]) => `<button class="aba ${k === aba ? 'on' : ''}" data-a="${k}">${ic(i)} ${n}${k === 'classificar' && sem ? ` <span class="n">${sem}</span>` : ''}${k === 'chegada' && chAb ? ` <span class="n">${chAb}</span>` : ''}</button>`).join('')}</div>
    <div id="rc-corpo"></div>`;
  $('.abas', alvo).onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) location.hash = '#/rc/' + b.dataset.a; };
  $('#rc-recarregar').onclick = async () => { await rcCarregar('tudo'); toast(`Base recarregada: ${fmtN(RC.dados.length)} notas.`); rotear(); };
  const corpo = $('#rc-corpo');
  if (!RC.dados.length && aba !== 'importar' && aba !== 'config') {
    corpo.innerHTML = `<div class="card">${vazio(rcAdmin() ? 'Nenhuma nota ainda. Comece em "Atualizar base" com a base RC MAN RD 2 (histórico) e depois o export do dia.' : 'Nenhuma nota nas suas bases ainda.', 'inbox')}</div>`;
    return;
  }
  const telas = { geral: rcGeral, periodo: rcPeriodo, controllers: rcControllers, chegada: rcChegada, classificar: rcClassificar, notas: rcNotas, importar: rcImportar, config: rcConfig };
  if ((location.hash.split('?')[1] || '') === 'atrasadas') { RC.f.prazo = 'Atrasada'; RC.f.status = 'abertas'; }
  await (telas[aba] || rcGeral)(corpo);
};

/* ---------- visão geral ---------- */
function kpi(lbl, icone, alvo, pe, cls = '', suf = '', extra = '') {
  return `<div class="card kpi entra ${cls}${extra ? ' com-var' : ''}">${extra}<div class="lbl">${ic(icone)} ${lbl}</div><div class="val" data-alvo="${alvo}" data-suf="${suf}">0</div><div class="pe">${pe}</div></div>`;
}

/* ---------- variação em relação ao fim do dia anterior ----------
   As reclamações não têm um retrato diário guardado no banco, mas cada nota traz
   a data de criação, o prazo e a data da resposta. Com isso dá para refazer como
   estavam as notas no fim de ontem: aberta se já tinha sido criada e ainda não
   tinha resposta; atrasada se, além disso, o prazo era anterior a ontem (a mesma
   regra do painel). Só vale com os filtros que não dependem do dia (base,
   controller, tipo, busca); com filtro de prazo, mês ou ano, não há seta.
   Nota finalizada pela Central porque sumiu do export: o fim da avaria fica no
   último dia útil ANTES da carga em que ela sumiu, então nesse dia ela ainda
   aparecia aberta no painel. Por isso ela conta como aberta até o fim desse dia. */
const rcDia = (v) => (v ? String(v).slice(0, 10) : '');
function rcVarAtiva() { const f = RC.f; return ['abertas', ''].includes(f.status) && !f.prazo && !f.mes && !f.ano; }
function rcAnterior() {
  if (!rcVarAtiva()) return null;
  const hoje = RC.cfg.hoje || hojeISO();
  const dia = new Date(Date.parse(hoje + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const abertas = filtrar(RC.dados, { semStatus: true }).filter((n) => (!n.criada_em || rcDia(n.criada_em) <= dia)
    && (n.aberta || (n.respondida_em && (n.fechada_auto ? rcDia(n.respondida_em) >= dia : rcDia(n.respondida_em) > dia))));
  const atras = abertas.filter((n) => n.prazo && n.prazo < dia).length;
  return { dia, atras, noPrazo: abertas.length - atras };
}
function rcNumeros() {
  const abertas = filtrar(RC.dados).filter((n) => n.aberta);
  const atras = abertas.filter((n) => n.status_rc === 'Atrasada').length;
  return { atras, noPrazo: abertas.length - atras };
}
function textoRc() {
  const f = RC.f; const m = rcNumeros(); const a = rcAnterior();
  const e = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0]);
  const onde = [f.regional.length ? `Regional ${e(f.regional)}` : '', f.base.length ? `Base ${e(f.base)}` : f.regional.length ? '' : 'Todas as bases',
    f.controller.length ? `controller ${e(f.controller.map(titulo))}` : '', f.grupo ? `tipo ${f.grupo}` : ''].filter(Boolean).join(' · ');
  return [`*Reclamações de clientes · ${dataBR(RC.cfg.hoje || hojeISO())}*`, onde, '',
    `Atrasadas: *${fmtN(m.atras)}*${sinalWhats(a ? m.atras - a.atras : null)}`,
    `Pendentes no prazo: *${fmtN(m.noPrazo)}*${sinalWhats(a ? m.noPrazo - a.noPrazo : null)}`, '',
    a ? `_Variação em relação ao fim do dia ${dataBR(a.dia)}._` : ''].join('\n').trim();
}
function barrasEmpilhadas(canvas, rotulos, series, { horizontal = false, legenda = true } = {}) {
  return grafico(canvas, {
    type: 'bar',
    data: { labels: rotulos, datasets: series.map((s) => ({ label: s.nome, data: s.dados, backgroundColor: s.cor, borderRadius: 4, borderSkipped: false, maxBarThickness: 30, borderColor: '#fff', borderWidth: 1 })) },
    options: { indexAxis: horizontal ? 'y' : 'x',
      scales: { x: { stacked: true, grid: { display: !horizontal ? false : true, color: '#EDF1F6' }, border: { display: false }, ticks: { precision: 0 } },
        y: { stacked: true, grid: { display: horizontal ? false : true, color: '#EDF1F6' }, border: { display: false }, ticks: { precision: 0 } } },
      plugins: { legend: { display: legenda, position: 'bottom' }, tooltip: { mode: 'index', filter: (i) => i.raw > 0 } } },
  });
}
function rosca(canvas, rotulos, valores, cores) {
  return grafico(canvas, { type: 'doughnut', data: { labels: rotulos, datasets: [{ data: valores, backgroundColor: cores, borderColor: '#fff', borderWidth: 3, hoverOffset: 6 }] },
    options: { cutout: '62%', plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${fmtN(c.raw)} (${pct(c.raw, c.dataset.data.reduce((a, b) => a + b, 0))})` } } } } });
}
function contarPor(lista, campo) { const m = {}; lista.forEach((n) => { const k = (typeof campo === 'function' ? campo(n) : n[campo]) || '—'; m[k] = (m[k] || 0) + 1; }); return m; }

async function rcGeral(corpo) {
  const desenhar = () => {
    destruirGraficos();
    // todos os indicadores e gráficos obedecem a todos os filtros;
    // só o "% respondidas no prazo" ignora o status/prazo (senão, com "Abertas", ficaria sempre vazio)
    const F = filtrar(RC.dados);
    const abertas = F.filter((n) => n.aberta);
    const atras = abertas.filter((n) => n.status_rc === 'Atrasada');
    const fech = filtrar(RC.dados, { semStatus: true }).filter((n) => !n.aberta);
    const noPrazo = fech.filter((n) => n.status_rc === 'Respondida no prazo').length;
    const vence2 = abertas.filter((n) => n.dias_restantes != null && n.dias_restantes >= 0 && n.dias_restantes <= 2).length;
    const semTipo = abertas.filter((n) => !n.tipo).length;
    const maisVelha = Math.max(0, ...atras.map((n) => -n.dias_restantes));
    const ant = rcAnterior();
    corpo.innerHTML = filtrosHTML() + (podeWhats() ? `<div class="whats-linha">${botoesWhats()}</div>` : '') + `
      <div class="grade g5">
        ${kpi('Atrasadas', 'alert-triangle', atras.length, atras.length ? `a mais antiga venceu há ${fmtN(maisVelha)} dias` : 'nenhuma vencida', atras.length ? 'bad' : 'ok', '', ant ? seloVar(atras.length - ant.atras, ant.dia) : '')}
        ${kpi('Pendentes no prazo', 'hourglass', abertas.length - atras.length, `${fmtN(vence2)} vencem em até 2 dias`, vence2 ? 'warn' : '', '', ant ? seloVar(abertas.length - atras.length - ant.noPrazo, ant.dia) : '')}
        ${kpi('Respondidas no prazo', 'circle-check', fech.length ? Math.round((100 * noPrazo) / fech.length) : 0, `${fmtN(noPrazo)} de ${fmtN(fech.length)} respondidas (histórico)`, 'navy', '%')}
        ${kpi('Sem tipo', 'tag', semTipo, 'abertas sem tipo de reclamação', semTipo ? 'warn' : 'ok')}
        ${kpi('Notas no filtro', 'list-numbers', F.length, `${fmtN(abertas.length)} abertas · ${fmtN(F.length - abertas.length)} fechadas`)}
      </div>
      <div class="grade g2" style="margin-top:14px">
        <div class="card entra"><h3>Notas por controller</h3><div class="cap">Situação do prazo das notas filtradas, por controller</div><div class="graf"><canvas id="g1"></canvas></div></div>
        <div class="card entra"><h3>Notas por base</h3><div class="cap">Situação do prazo das notas filtradas, por base</div><div class="graf"><canvas id="g2"></canvas></div></div>
      </div>
      <div class="grade g21" style="margin-top:14px">
        <div class="card entra"><h3>Tipo de reclamação</h3><div class="cap">Os 12 tipos com mais notas no filtro</div><div class="graf alto"><canvas id="g3"></canvas></div></div>
        <div class="card entra"><h3>Grupo de reclamação (SAP)</h3><div class="cap">Texto de grupo de codificação</div><div id="g4"></div></div>
      </div>
      <div class="grade g2" style="margin-top:14px">
        <div class="card entra"><h3>Área da reclamação</h3><div class="cap">Rural x urbano</div><div class="graf baixo"><canvas id="g5"></canvas></div></div>
        <div class="card entra"><h3>Notas por regional</h3><div class="cap">Regional Floriano x Regional Picos</div><div class="graf baixo"><canvas id="g6"></canvas></div></div>
      </div>`;
    ligarFiltros(corpo, desenhar); ligarWhats(corpo, textoRc, desenhar); animarNumeros(corpo);
    // 1. controllers (empilhado pela situação do prazo, como no BI)
    const ctr = opcoes(F, 'controller').sort((a, b) => F.filter((n) => n.controller === b).length - F.filter((n) => n.controller === a).length);
    const stUsados = ST_ORDEM.filter((st) => F.some((n) => n.status_rc === st));
    barrasEmpilhadas($('#g1'), ctr.map(titulo), stUsados.map((st) => ({ nome: st, cor: ST_COR[st], dados: ctr.map((c) => F.filter((n) => n.controller === c && n.status_rc === st).length) })), { horizontal: true });
    // 2. bases
    const bs = BASES.filter((b) => F.some((n) => n.base === b)).concat(F.some((n) => n.base === 'Sem base') ? ['Sem base'] : []);
    barrasEmpilhadas($('#g2'), bs, ST_ORDEM.filter((st) => F.some((n) => n.status_rc === st)).map((st) => ({ nome: st, cor: ST_COR[st], dados: bs.map((b) => F.filter((n) => n.base === b && n.status_rc === st).length) })));
    // 3. tipos
    const tp = contarPor(F, (n) => n.tipo || 'Sem tipo'); const tk = Object.keys(tp).sort((a, b) => tp[b] - tp[a]).slice(0, 12);
    grafico($('#g3'), { type: 'bar', data: { labels: tk.map((t) => titulo(t).slice(0, 34)), datasets: [{ label: 'Notas', data: tk.map((t) => tp[t]), backgroundColor: tk.map((t) => t === 'Sem tipo' ? '#B8C3CF' : '#123552'), borderRadius: 4, maxBarThickness: 22 }] },
      options: { indexAxis: 'y', scales: { x: { grid: { color: '#EDF1F6' }, border: { display: false }, ticks: { precision: 0 } }, y: { grid: { display: false }, border: { display: false } } }, plugins: { legend: { display: false } } } });
    // 4. grupos (barras de HTML)
    const gp = contarPor(F, 'grupo_txt'); const gk = Object.keys(gp).sort((a, b) => gp[b] - gp[a]).slice(0, 8); const mx = Math.max(1, ...gk.map((k) => gp[k]));
    $('#g4').innerHTML = gk.map((k) => `<div class="barra-h"><div class="l" title="${esc(k)}">${esc(k)}</div><div class="trilho"><div style="width:0;background:var(--navy-3)" data-w="${(100 * gp[k]) / mx}"></div></div><div class="v">${fmtN(gp[k])}</div></div>`).join('') || vazio('Sem notas');
    requestAnimationFrame(() => $$('#g4 [data-w]').forEach((d) => { d.style.width = d.dataset.w + '%'; }));
    // 5 e 6
    const ar = contarPor(F, 'area'); rosca($('#g5'), Object.keys(ar).map(titulo), Object.values(ar), ['#123552', '#7FB8E8', '#B8C3CF']);
    const rg = contarPor(F, (n) => n.regional ? 'Regional ' + n.regional : 'Sem regional'); rosca($('#g6'), Object.keys(rg), Object.values(rg), ['#2A6BB0', '#D9961A', '#B8C3CF']);
  };
  desenhar();
}

/* ---------- por período ---------- */
async function rcPeriodo(corpo) {
  const desenhar = () => {
    destruirGraficos();
    const F = filtrar(RC.dados, { semStatus: true });
    const hoje = RC.cfg.hoje || hojeISO();
    const meses = []; { const [a, m] = hoje.split('-').map(Number); for (let i = 11; i >= 0; i--) { const d = new Date(a, m - 1 - i, 1); meses.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); } }
    const resp = F.filter((n) => !n.aberta);
    const noP = meses.map((m) => resp.filter((n) => n.mes_resp === m && n.status_rc === 'Respondida no prazo').length);
    const fora = meses.map((m) => resp.filter((n) => n.mes_resp === m && n.status_rc === 'Respondida fora do prazo').length);
    const ent = meses.map((m) => F.filter((n) => n.mes_criada === m).length);
    const tempo = meses.map((m) => { const l = resp.filter((n) => n.mes_resp === m && n.criada_em && n.respondida_em); return l.length ? Math.round(l.reduce((s, n) => s + (new Date(n.respondida_em) - new Date(n.criada_em)) / 864e5, 0) / l.length) : null; });
    const totP = noP.reduce((a, b) => a + b, 0); const totF = fora.reduce((a, b) => a + b, 0);
    corpo.innerHTML = filtrosHTML(['regional', 'controller', 'base', 'grupo', 'ano']) + `
      <div class="grade g4">${kpi('Respondidas em 12 meses', 'mail-check', totP + totF, `${fmtN(totP)} no prazo · ${fmtN(totF)} fora`)}
        ${kpi('No prazo (12 meses)', 'circle-check', totP + totF ? Math.round((100 * totP) / (totP + totF)) : 0, 'das respondidas', 'navy', '%')}
        ${kpi('Entradas em 12 meses', 'inbox', ent.reduce((a, b) => a + b, 0), 'notas criadas no período')}
        ${kpi('Tempo médio de resposta', 'clock', Math.round(tempo.filter((x) => x != null).reduce((a, b, _, l) => a + b / l.length, 0)), 'dias entre a criação e o fim da avaria', '', ' dias')}</div>
      <div class="grade g2" style="margin-top:14px">
        <div class="card entra"><h3>Respondidas por mês</h3><div class="cap">No prazo e fora do prazo, pelo mês do fim da avaria</div><div class="graf"><canvas id="p1"></canvas></div><div id="p1b" class="small" style="display:grid;grid-template-columns:repeat(12,1fr);text-align:center;margin-top:6px"></div></div>
        <div class="card entra"><h3>Entradas por mês</h3><div class="cap">Notas criadas em cada mês</div><div class="graf"><canvas id="p2"></canvas></div></div>
      </div>
      <div class="card entra" style="margin-top:14px"><h3>% respondida no prazo por base</h3><div class="cap">Cada célula é um mês. Verde a partir de 90%, amarelo a partir de 70%.</div><div class="tw" style="max-height:none"><table id="p3"></table></div></div>
      <div class="card entra" style="margin-top:14px"><h3>Tempo médio de resposta</h3><div class="cap">Dias entre a criação da nota e o fim da avaria</div><div class="graf baixo"><canvas id="p4"></canvas></div></div>`;
    ligarFiltros(corpo, desenhar); animarNumeros(corpo);
    const rot = meses.map(mesNome);
    barrasEmpilhadas($('#p1'), rot, [{ nome: 'Respondida no prazo', cor: ST_COR['Respondida no prazo'], dados: noP }, { nome: 'Respondida fora do prazo', cor: ST_COR['Respondida fora do prazo'], dados: fora }]);
    $('#p1b').innerHTML = meses.map((m, i) => { const t = noP[i] + fora[i]; const p = t ? noP[i] / t : null; return `<div><span class="tag ${p == null ? 't-gray' : p >= .9 ? 't-ok' : p >= .7 ? 't-warn' : 't-bad'}" style="padding:2px 6px">${p == null ? '—' : Math.round(p * 100) + '%'}</span></div>`; }).join('');
    grafico($('#p2'), { type: 'bar', data: { labels: rot, datasets: [{ label: 'Entradas', data: ent, backgroundColor: '#2A6BB0', borderRadius: 4, maxBarThickness: 28 }] }, options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid: { color: '#EDF1F6' }, ticks: { precision: 0 } } } } });
    grafico($('#p4'), { type: 'line', data: { labels: rot, datasets: [{ label: 'Dias', data: tempo, borderColor: '#123552', backgroundColor: 'rgba(18,53,82,.08)', fill: true, tension: .3, pointRadius: 4, pointBackgroundColor: '#123552', pointBorderColor: '#fff', pointBorderWidth: 2, spanGaps: true }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EDF1F6' } } } } });
    const bs = BASES.filter((b) => resp.some((n) => n.base === b));
    $('#p3').innerHTML = `<thead><tr><th>Base</th>${rot.map((r) => `<th class="num">${r}</th>`).join('')}<th class="num">12 meses</th></tr></thead><tbody>${bs.map((b) => {
      const cel = (l) => { const t = l.length; const p = t ? l.filter((n) => n.status_rc === 'Respondida no prazo').length / t : null; return `<td class="num" title="${t} respondidas">${p == null ? '<span class="muted">—</span>' : `<span class="tag ${p >= .9 ? 't-ok' : p >= .7 ? 't-warn' : 't-bad'}">${Math.round(p * 100)}%</span>`}</td>`; };
      return `<tr><td><b>${esc(b)}</b></td>${meses.map((m) => cel(resp.filter((n) => n.base === b && n.mes_resp === m))).join('')}${cel(resp.filter((n) => n.base === b && meses.includes(n.mes_resp)))}</tr>`;
    }).join('')}</tbody>`;
  };
  desenhar();
}

/* ---------- controllers (ranking e cobrança) ---------- */
function mensagemCobranca(ctrl, l) {
  const atr = l.filter((n) => n.status_rc === 'Atrasada').sort((a, b) => a.dias_restantes - b.dias_restantes);
  const vence = l.filter((n) => n.status_rc === 'Pendente no prazo' && n.dias_restantes != null && n.dias_restantes <= 2).sort((a, b) => a.dias_restantes - b.dias_restantes);
  const bases = [...new Set(l.map((n) => n.base))].join(', ');
  const linhas = [`*Reclamações de clientes · ${titulo(ctrl)}*`, `Bases: ${bases} · posição de ${dataBR(RC.cfg.hoje)}`, ''];
  linhas.push(`🔴 Atrasadas: *${atr.length}*${atr.length ? ` (a mais antiga venceu há ${-atr[0].dias_restantes} dias)` : ''}`);
  linhas.push(`🟡 Vencem em até 2 dias: *${vence.length}*`);
  const semTipo = l.filter((n) => !n.tipo).length; if (semTipo) linhas.push(`🏷️ Sem tipo de reclamação: ${semTipo}`);
  const item = (n) => `• Nota ${n.nota} · ${titulo(n.cidade || '')}${n.bairro ? ' (' + titulo(n.bairro) + ')' : ''} · ${n.dias_restantes < 0 ? 'venceu há ' + (-n.dias_restantes) + ' dias' : n.dias_restantes === 0 ? 'vence hoje' : 'vence em ' + n.dias_restantes + ' dias'}${n.tipo ? ' · ' + titulo(n.tipo) : ''}`;
  if (atr.length) { linhas.push('', '*Atrasadas:*'); atr.slice(0, 15).forEach((n) => linhas.push(item(n))); if (atr.length > 15) linhas.push(`(+ ${atr.length - 15} no painel)`); }
  if (vence.length) { linhas.push('', '*Vencem logo:*'); vence.slice(0, 8).forEach((n) => linhas.push(item(n))); }
  linhas.push('', `Painel: ${location.origin + location.pathname}#/rc/controllers`);
  return linhas.join('\n');
}
async function rcControllers(corpo) {
  const desenhar = () => {
    const F0 = filtrar(RC.dados, { semStatus: true });
    const ctr = opcoes(F0, 'controller');
    const linhas = ctr.map((c) => {
      const l = F0.filter((n) => n.controller === c); const ab = l.filter((n) => n.aberta); const at = ab.filter((n) => n.status_rc === 'Atrasada');
      const fe = l.filter((n) => !n.aberta); const np = fe.filter((n) => n.status_rc === 'Respondida no prazo').length;
      return { c, bases: [...new Set(l.map((n) => n.base))], ab: ab.length, at: at.length, velho: Math.max(0, ...at.map((n) => -n.dias_restantes)), sem: ab.filter((n) => !n.tipo).length, fe: fe.length, np, lista: ab };
    }).sort((a, b) => b.at - a.at || b.ab - a.ab);
    const mx = Math.max(1, ...linhas.map((x) => x.ab));
    corpo.innerHTML = filtrosHTML(['regional', 'base', 'grupo', 'ano']) + `<div class="grade g3">${linhas.map((x, i) => `
      <div class="card entra" style="--i:${i}">
        <div style="display:flex;gap:12px;align-items:center"><div class="avatar" style="width:42px;height:42px">${esc(iniciais(titulo(x.c)))}</div>
          <div style="flex:1;min-width:0"><b style="font-size:15px">${i + 1}º · ${esc(titulo(x.c))}</b><div class="small muted">${esc(x.bases.join(', '))}</div></div>
          ${x.at ? `<span class="alerta-c"><span class="dot"></span>${x.at} atrasada${x.at > 1 ? 's' : ''}</span>` : '<span class="tag t-ok">Em dia</span>'}</div>
        <div class="barra-h" style="grid-template-columns:1fr 50px;margin:14px 0 4px"><div class="trilho" style="height:14px"><div style="width:${(100 * x.at) / mx}%;background:${ST_COR.Atrasada}" title="Atrasadas"></div><div style="width:${(100 * (x.ab - x.at)) / mx}%;background:${ST_COR['Pendente no prazo']}" title="Pendentes no prazo"></div></div><div class="v">${x.ab}</div></div>
        <div class="small muted">${x.ab} aberta${x.ab === 1 ? '' : 's'}${x.velho ? ` · mais antiga venceu há ${x.velho} dias` : ''}${x.sem ? ` · ${x.sem} sem tipo` : ''}</div>
        <div class="small" style="margin:6px 0 12px">Respondidas no prazo: <b>${pct(x.np, x.fe)}</b> <span class="muted">(${x.np} de ${x.fe})</span></div>
        <div style="display:flex;gap:8px"><button class="btn btn-verde btn-mini" data-cob="${esc(x.c)}">${ic('brand-whatsapp')} Copiar cobrança</button><button class="btn btn-mini" data-ver="${esc(x.c)}">${ic('list-details')} Ver notas</button></div>
      </div>`).join('') || vazio('Sem notas no filtro.')}</div>`;
    ligarFiltros(corpo, desenhar);
    corpo.onclick = async (e) => {
      const cb = e.target.closest('[data-cob]'); const vr = e.target.closest('[data-ver]');
      if (cb) {
        const x = linhas.find((y) => y.c === cb.dataset.cob); const texto = mensagemCobranca(x.c, x.lista);
        const m = abrirModal({ titulo: 'Cobrança · ' + titulo(x.c), icone: 'brand-whatsapp', corpo: `<textarea class="input" style="min-height:300px;font-family:Consolas,monospace;font-size:12.5px">${esc(texto)}</textarea>`, rodape: '<button class="btn" data-fechar>Fechar</button><button class="btn btn-verde" id="cp">' + ic('copy') + ' Copiar</button>' });
        $('#cp', m).onclick = async () => toast(await copiar($('textarea', m).value) ? 'Mensagem copiada. É só colar no WhatsApp.' : 'Não consegui copiar.');
      }
      if (vr) { RC.f.controller = [vr.dataset.ver]; RC.f.status = 'abertas'; location.hash = '#/rc/notas'; }
    };
  };
  desenhar();
}

/* ---------- classificar tipo ---------- */
function tiposSelectHTML(atual = '', vazioRot = 'Escolha o tipo…') {
  const g = {}; (RC.cfg.tipos || []).filter((t) => t.ativo || t.nome === atual).forEach((t) => { (g[t.grupo] ||= []).push(t); });
  return `<option value="">${vazioRot}</option>` + Object.entries(g).map(([gr, l]) => `<optgroup label="${esc(gr)}">${l.map((t) => `<option value="${esc(t.nome)}" ${t.nome === atual ? 'selected' : ''}>${esc(titulo(t.nome))}</option>`).join('')}</optgroup>`).join('');
}
async function salvarTipo(notas, tipo) {
  const { data, error } = await sb.rpc('rc_classificar', { p_notas: notas, p_tipo: tipo || null });
  if (error) { toast(erroMsg(error), 'erro'); return false; }
  const t = (RC.cfg.tipos || []).find((x) => x.nome === tipo);
  RC.dados.filter((n) => notas.includes(n.nota)).forEach((n) => { n.tipo = tipo || null; n.tipo_grupo = t?.grupo || null; n.tipo_por = App.eu.email; n.controller = controllerDe(n); });
  toast(`${fmtN(data)} nota${data > 1 ? 's' : ''} classificada${data > 1 ? 's' : ''}.`);
  return true;
}
async function rcClassificar(corpo) {
  if (!rcEdita()) { location.hash = '#/rc'; return; }
  const P = 40;
  const desenhar = () => {
    const c = RC.cls;
    let l = RC.dados.filter((n) => rcPodeBase(n.base));
    l = c.modo === 'sem' ? l.filter((n) => !n.tipo && n.aberta) : c.modo === 'semtodas' ? l.filter((n) => !n.tipo) : l.filter((n) => n.aberta);
    l = filtrar(l, { semStatus: true }).sort((a, b) => (a.dias_restantes ?? 999) - (b.dias_restantes ?? 999));
    const pags = Math.max(1, Math.ceil(l.length / P)); if (c.pag >= pags) c.pag = pags - 1;
    const pg = l.slice(c.pag * P, (c.pag + 1) * P);
    corpo.innerHTML = filtrosHTML(['regional', 'controller', 'base']) + `
      <div class="card" style="margin-bottom:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;position:sticky;top:64px;z-index:5">
        <div class="filtro-chips">${[['sem', 'Abertas sem tipo'], ['semtodas', 'Todas sem tipo'], ['abertas', 'Todas as abertas']].map(([k, t]) => `<button class="fchip ${c.modo === k ? 'on' : ''}" data-modo="${k}">${t}</button>`).join('')}</div>
        <span class="small muted">${fmtN(l.length)} notas · ${c.sel.size} marcadas</span>
        <select class="input" id="tipo-lote" style="max-width:280px;margin-left:auto">${tiposSelectHTML('', 'Tipo para as marcadas…')}</select>
        <button class="btn btn-primario" id="aplicar" ${c.sel.size ? '' : 'disabled'}>${ic('tag')} Classificar marcadas</button></div>
      <div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr><th><input type="checkbox" id="todas"></th><th>Nota</th><th>Situação</th><th>Base</th><th>Cidade / bairro</th><th>Grupo SAP</th><th>Criada</th><th>Prazo</th><th style="min-width:240px">Tipo de reclamação</th></tr></thead>
      <tbody>${pg.map((n) => `<tr data-n="${esc(n.nota)}" class="${c.sel.has(n.nota) ? 'sel' : ''}"><td><input type="checkbox" data-sel ${c.sel.has(n.nota) ? 'checked' : ''}></td>
        <td><b>${esc(n.nota)}</b><div class="small muted">${esc(titulo(n.controller))}</div></td><td>${stBadge(n)}</td><td>${esc(n.base)}</td>
        <td class="wrap">${esc(titulo(n.cidade || ''))}<div class="small muted">${esc(titulo(n.bairro || ''))}</div></td><td class="wrap small">${esc(n.grupo_txt || '')}<div class="muted">${esc(n.code_txt || '')}</div></td>
        <td>${dataBR(n.criada_em)}</td><td>${dataBR(n.prazo)}</td><td><select class="input" data-tipo style="padding:6px 8px">${tiposSelectHTML(n.tipo || '')}</select></td></tr>`).join('') || `<tr><td colspan="9">${vazio('Nenhuma nota sem tipo. Tudo classificado.', 'circle-check')}</td></tr>`}</tbody></table></div></div>
      <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${c.pag ? '' : 'disabled'}>‹</button> Página ${c.pag + 1} de ${pags} <button class="btn btn-mini" data-p="1" ${c.pag < pags - 1 ? '' : 'disabled'}>›</button>` : ''}</div>`;
    ligarFiltros(corpo, desenhar);
    $$('[data-modo]', corpo).forEach((b) => { b.onclick = () => { c.modo = b.dataset.modo; c.pag = 0; c.sel.clear(); desenhar(); }; });
    $('#todas', corpo).onchange = (e) => { pg.forEach((n) => (e.target.checked ? c.sel.add(n.nota) : c.sel.delete(n.nota))); desenhar(); };
    $('tbody', corpo).onchange = async (e) => {
      const tr = e.target.closest('tr[data-n]'); if (!tr) return;
      if (e.target.matches('[data-sel]')) { e.target.checked ? c.sel.add(tr.dataset.n) : c.sel.delete(tr.dataset.n); desenhar(); return; }
      if (e.target.matches('[data-tipo]') && e.target.value) { if (await salvarTipo([tr.dataset.n], e.target.value)) { tr.style.transition = 'opacity .4s'; tr.style.opacity = '.3'; setTimeout(desenhar, 350); } }
    };
    $('#aplicar', corpo).onclick = async () => {
      const t = $('#tipo-lote', corpo).value; if (!t) return toast('Escolha o tipo.', 'erro');
      if (await salvarTipo([...c.sel], t)) { c.sel.clear(); desenhar(); }
    };
    $('.pager', corpo).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { c.pag += Number(b.dataset.p); desenhar(); } };
  };
  desenhar();
}
function stBadge(n) {
  const cls = { 'Atrasada': 't-bad', 'Pendente no prazo': 't-blue', 'Respondida no prazo': 't-ok', 'Respondida fora do prazo': 't-warn' }[n.status_rc] || 't-gray';
  let extra = '';
  if (n.aberta && n.dias_restantes != null) extra = n.dias_restantes < 0 ? ` · ${-n.dias_restantes}d` : n.dias_restantes === 0 ? ' · hoje' : ` · ${n.dias_restantes}d`;
  return `<span class="tag ${cls}">${esc(n.status_rc)}${extra}</span>`;
}

/* ---------- notas que chegam vencidas ou em cima do prazo ----------
   Notas reclassificadas de outro setor entram no export da manutenção já com o prazo correndo.
   Chegada = primeiro dia em que a nota apareceu no export. */
function textoFolga(n) {
  const f = n.folga_chegada; if (f == null) return '';
  return f < 0 ? `chegou vencida há ${-f} dia${f === -1 ? '' : 's'}` : f === 0 ? 'chegou vencendo no dia' : `chegou com ${f} dia${f === 1 ? '' : 's'} de prazo`;
}
async function rcChegada(corpo) {
  const T = RC.ch || (RC.ch = { so: 'todas', abertas: false, pag: 0 });
  const desenhar = () => {
    destruirGraficos();
    const base = filtrar(RC.dados, { semStatus: true }).filter((n) => n.chegou_em);
    const crit = base.filter((n) => CH_ORDEM.includes(n.chegada));
    const venc = crit.filter((n) => n.chegada === 'Chegou vencida'); const cima = crit.filter((n) => n.chegada === 'Chegou com até 2 dias');
    const ab = crit.filter((n) => n.aberta);
    const fora = base.filter((n) => n.status_rc === 'Respondida fora do prazo'); const foraCrit = fora.filter((n) => CH_ORDEM.includes(n.chegada));
    const lista = crit.filter((n) => (T.so === 'todas' || n.chegada === T.so) && (!T.abertas || n.aberta))
      .sort((a, b) => (b.aberta - a.aberta) || a.folga_chegada - b.folga_chegada || b.chegou_em.localeCompare(a.chegou_em));
    const P = 50; const pags = Math.max(1, Math.ceil(lista.length / P)); if (T.pag >= pags) T.pag = pags - 1;
    const pg = lista.slice(T.pag * P, (T.pag + 1) * P);
    corpo.innerHTML = filtrosHTML(['regional', 'controller', 'base', 'grupo']) + `
      <div class="card entra" style="border-left:4px solid var(--gold);margin-bottom:14px;padding:12px 16px"><div class="small">${ic('info-circle')} Aqui ficam as reclamações que <b>já chegaram vencidas</b> ou com <b>até 2 dias de prazo</b> quando entraram na manutenção (normalmente reclassificadas de outro setor). A chegada é o primeiro dia em que a nota veio no export: acompanhamento desde ${dataBR(RC.inicio)}. Quanto mais seguido o export for subido, mais exata é a data.</div></div>
      <div class="grade g4">
        ${kpi('Chegaram vencidas', 'clock-x', venc.length, `de ${fmtN(base.length)} que entraram desde ${dataBR(RC.inicio)}`, venc.length ? 'bad' : 'ok')}
        ${kpi('Chegaram com até 2 dias', 'clock-exclamation', cima.length, 'prazo de 0, 1 ou 2 dias na chegada', cima.length ? 'warn' : 'ok')}
        ${kpi('Dessas, ainda abertas', 'hourglass', ab.length, `${fmtN(ab.filter((n) => n.status_rc === 'Atrasada').length)} já atrasadas`, ab.length ? 'bad' : 'ok')}
        ${kpi('Fora do prazo por chegada', 'scale', fora.length ? Math.round((100 * foraCrit.length) / fora.length) : 0, `${fmtN(foraCrit.length)} das ${fmtN(fora.length)} respondidas fora do prazo chegaram assim`, 'navy', '%')}
      </div>
      <div class="grade g2" style="margin-top:14px">
        <div class="card entra"><h3>Por base</h3><div class="cap">Notas que chegaram vencidas ou com até 2 dias</div><div class="graf"><canvas id="ch1"></canvas></div></div>
        <div class="card entra"><h3>Por grupo SAP de origem</h3><div class="cap">De onde vêm as notas que chegam em cima</div><div class="graf"><canvas id="ch2"></canvas></div></div>
      </div>
      <div class="ferr" style="margin-top:14px"><div class="seg">${[['todas', 'Todas'], ['Chegou vencida', 'Chegaram vencidas'], ['Chegou com até 2 dias', 'Até 2 dias']].map(([v, t]) => `<button class="btn btn-mini ${T.so === v ? 'btn-primario' : ''}" data-so="${esc(v)}">${t}</button>`).join(' ')}</div>
        <label class="check"><input type="checkbox" id="chab" ${T.abertas ? 'checked' : ''}> Só as abertas</label><span class="sp">${fmtN(lista.length)} notas</span><button class="btn" id="chxls">${ic('file-spreadsheet')} Exportar Excel</button></div>
      <div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr><th>Nota</th><th>Situação hoje</th><th>Base · controller</th><th>Cidade</th><th>Criada em</th><th>Chegou na manutenção</th><th>Prazo</th><th>Na chegada</th><th>Grupo SAP</th><th>Criada por</th></tr></thead>
      <tbody>${pg.map((n) => `<tr class="lin" data-n="${esc(n.nota)}"><td><b>${esc(n.nota)}</b></td><td>${stBadge(n)}</td><td><b>${esc(n.base)}</b><div class="small muted">${esc(titulo(n.controller))}</div></td><td>${esc(titulo(n.cidade || ''))}</td>
        <td>${dataBR(n.criada_em)}</td><td>${dataBR(n.chegou_em)}</td><td>${dataBR(n.prazo)}</td><td><span class="tag ${n.folga_chegada < 0 ? 't-bad' : 't-warn'}">${textoFolga(n)}</span></td><td>${esc(n.grupo_txt || '')}</td><td>${esc(n.criada_por || '')}</td></tr>`).join('')
        || `<tr><td colspan="10">${vazio('Nenhuma nota chegou vencida ou em cima do prazo no filtro.', 'circle-check')}</td></tr>`}</tbody></table></div></div>
      <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${T.pag ? '' : 'disabled'}>‹</button> Página ${T.pag + 1} de ${pags} <button class="btn btn-mini" data-p="1" ${T.pag < pags - 1 ? '' : 'disabled'}>›</button>` : ''}</div>`;
    ligarFiltros(corpo, desenhar); animarNumeros(corpo);
    const bs = opcoes(crit, 'base');
    barrasEmpilhadas($('#ch1'), bs, CH_ORDEM.map((c) => ({ nome: c, cor: CH_COR[c], dados: bs.map((b) => crit.filter((n) => n.base === b && n.chegada === c).length) })), { horizontal: true });
    const gp = contarPor(crit.map((n) => ({ g: n.grupo_txt || 'Sem grupo' })), 'g'); const gk = Object.keys(gp).sort((a, b) => gp[b] - gp[a]).slice(0, 8);
    barrasEmpilhadas($('#ch2'), gk, CH_ORDEM.map((c) => ({ nome: c, cor: CH_COR[c], dados: gk.map((g) => crit.filter((n) => (n.grupo_txt || 'Sem grupo') === g && n.chegada === c).length) })), { horizontal: true });
    $$('[data-so]', corpo).forEach((b) => { b.onclick = () => { T.so = b.dataset.so; T.pag = 0; desenhar(); }; });
    $('#chab').onchange = (e) => { T.abertas = e.target.checked; T.pag = 0; desenhar(); };
    $('tbody', corpo).onclick = (e) => { const tr = e.target.closest('tr[data-n]'); if (tr) detalheNota(RC.dados.find((n) => n.nota === tr.dataset.n), desenhar); };
    $('.pager', corpo).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { T.pag += Number(b.dataset.p); desenhar(); } };
    $('#chxls').onclick = () => exportarNotas(lista);
  };
  desenhar();
}

/* ---------- notas ---------- */
const COLS_NOTAS = [
  ['nota', 'Nota'], ['status_rc', 'Situação'], ['status', 'Status'], ['controller', 'Controller'], ['base', 'Base'], ['cidade', 'Cidade'], ['prazo', 'Prazo'],
  ['dias_restantes', 'Dias', 1], ['tipo', 'Tipo de reclamação'], ['grupo_txt', 'Grupo SAP'], ['area', 'Área'], ['criada_em', 'Criada'], ['fim_avaria', 'Fim avaria'], ['instalacao', 'Instalação'], ['conta_contrato', 'Conta contrato']];
async function rcNotas(corpo) {
  const P = 50; const T = RC.tab;
  const desenhar = () => {
    let l = filtrar(RC.dados);
    l.sort((a, b) => { const x = a[T.ord] ?? ''; const y = b[T.ord] ?? ''; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true })) * T.dir; });
    const pags = Math.max(1, Math.ceil(l.length / P)); if (T.pag >= pags) T.pag = pags - 1;
    const pg = l.slice(T.pag * P, (T.pag + 1) * P);
    const cel = (n, k) => k === 'status_rc' ? stBadge(n) : ['prazo', 'criada_em', 'fim_avaria'].includes(k) ? dataBR(n[k]) : k === 'controller' || k === 'cidade' ? esc(titulo(n[k])) : k === 'tipo' ? (n.tipo ? esc(titulo(n.tipo)) : '<span class="tag t-gold">Sem tipo</span>') : k === 'dias_restantes' ? (n.aberta && n[k] != null ? `<b style="color:${n[k] < 0 ? 'var(--bad)' : 'var(--ink)'}">${n[k]}</b>` : '—') : esc(n[k] ?? '');
    corpo.innerHTML = filtrosHTML() + `<div class="ferr"><div class="campo-busca" style="max-width:360px">${ic('search')}<input id="nq" placeholder="Buscar nota, cidade, bairro, cliente, instalação…" value="${esc(RC.f.q)}"></div>
        <span class="sp">${fmtN(l.length)} notas</span><button class="btn" id="xls">${ic('file-spreadsheet')} Exportar Excel</button></div>
      <div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr>${COLS_NOTAS.map(([k, t, n]) => `<th class="ord ${n ? 'num' : ''}" data-k="${k}">${t}${T.ord === k ? `<span class="ar">${T.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${pg.map((n) => `<tr class="lin" data-n="${esc(n.nota)}">${COLS_NOTAS.map(([k, , num]) => `<td class="${num ? 'num' : ''}">${cel(n, k)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${COLS_NOTAS.length}">${vazio('Nenhuma nota com esses filtros.')}</td></tr>`}</tbody></table></div></div>
      <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${T.pag ? '' : 'disabled'}>‹</button> Página ${T.pag + 1} de ${pags} <button class="btn btn-mini" data-p="1" ${T.pag < pags - 1 ? '' : 'disabled'}>›</button>` : ''}</div>`;
    ligarFiltros(corpo, desenhar);
    let h; $('#nq').oninput = (e) => { clearTimeout(h); h = setTimeout(() => { RC.f.q = e.target.value; T.pag = 0; desenhar(); $('#nq').focus(); const v = $('#nq').value; $('#nq').setSelectionRange(v.length, v.length); }, 250); };
    $('thead', corpo).onclick = (e) => { const th = e.target.closest('[data-k]'); if (!th) return; if (T.ord === th.dataset.k) T.dir *= -1; else { T.ord = th.dataset.k; T.dir = 1; } desenhar(); };
    $('tbody', corpo).onclick = (e) => { const tr = e.target.closest('tr[data-n]'); if (tr) detalheNota(RC.dados.find((n) => n.nota === tr.dataset.n), desenhar); };
    $('.pager', corpo).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { T.pag += Number(b.dataset.p); desenhar(); } };
    $('#xls').onclick = () => exportarNotas(l);
  };
  desenhar();
}
function detalheNota(n, depois) {
  const F = (rot, v) => `<div style="margin-bottom:8px"><div class="small muted">${rot}</div><div>${v || '—'}</div></div>`;
  const pode = rcPodeBase(n.base);
  const m = abrirModal({
    titulo: 'Nota ' + n.nota, icone: 'file-description', largo: true,
    corpo: `${n.fechada_auto ? `<div class="ok-box" style="background:var(--gold-soft);color:#8A6216">${ic('info-circle')} Finalizada pela Central: a nota não veio mais no export. O fim da avaria é o último dia útil antes da carga em que ela sumiu.</div>` : ''}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">${stBadge(n)}<span class="tag t-gray">${esc(n.status || '')}${n.fechada_auto ? ' · automática' : ''}</span><span class="tag t-blue">${esc(n.base)}</span><span class="tag t-gold">${esc(titulo(n.controller))}</span></div>
      <div class="grade g3" style="gap:8px 18px">${F('Cliente', esc(n.cliente))}${F('Instalação', esc(n.instalacao))}${F('Conta contrato', esc(n.conta_contrato))}
      ${F('Cidade', esc(titulo(n.cidade)))}${F('Bairro', esc(titulo(n.bairro)))}${F('Rua', esc(titulo(n.rua)))}
      ${F('Ponto de referência', esc(n.ponto_ref))}${F('Área', esc(titulo(n.area)))}${F('Regional', esc(n.regional))}
      ${F('Criada em', dataBR(n.criada_em) + (n.criada_as ? ' ' + esc(n.criada_as) : ''))}${F('Prazo de resposta', dataBR(n.prazo))}${F('Fim da avaria', dataBR(n.fim_avaria))}
      ${F('Chegou na manutenção', n.chegou_em ? dataBR(n.chegou_em) + ' · ' + textoFolga(n) : '<span class="muted">antes do início do acompanhamento</span>')}
      ${F('Grupo SAP', esc(n.grupo_txt))}${F('Code SAP', esc(n.code_txt))}${F('Grupo de codes', esc(n.grupo_codes))}
      ${F('Criada por', esc(n.criada_por))}${F('Modificada por', esc(n.modificada_por) + (n.modificada_em ? ' em ' + dataBR(n.modificada_em) : ''))}${F('Centro de trabalho', esc(n.centro))}</div>
      <div class="card" style="background:var(--surface-2);box-shadow:none;margin-top:6px"><b>Tipo de reclamação</b>
        ${pode ? `<div style="display:flex;gap:8px;margin-top:8px"><select class="input" id="dt">${tiposSelectHTML(n.tipo || '')}</select><button class="btn btn-primario" id="dsalvar">${ic('device-floppy')} Salvar</button></div>`
        : `<div style="margin-top:6px">${n.tipo ? esc(titulo(n.tipo)) : '<span class="tag t-gold">Sem tipo</span>'}</div>`}
        ${n.tipo_por ? `<div class="small muted" style="margin-top:6px">Classificada por ${esc(n.tipo_por)}${n.tipo_em ? ' em ' + dataHoraBR(n.tipo_em) : ''}</div>` : ''}</div>`,
    rodape: '<button class="btn" data-fechar>Fechar</button>',
  });
  const b = $('#dsalvar', m);
  if (b) b.onclick = async () => { const t = $('#dt', m).value; if (!t && !rcAdmin()) return toast('Escolha o tipo.', 'erro'); if (await salvarTipo([n.nota], t)) { fecharModal(); depois(); } };
}
function exportarNotas(l) {
  const linhas = l.map((n) => ({ 'Nota': n.nota, 'Situação do prazo': n.status_rc, 'Status usuário': n.status, 'Controller': titulo(n.controller), 'Base': n.base, 'Regional': n.regional,
    'Cidade': n.cidade, 'Bairro': n.bairro, 'Rua': n.rua, 'Cliente': n.cliente, 'Instalação': n.instalacao, 'Conta contrato': n.conta_contrato, 'Área': n.area,
    'Criada em': n.criada_em, 'Prazo de resposta': n.prazo, 'Dias restantes': n.aberta ? n.dias_restantes : null, 'Fim da avaria': n.fim_avaria,
    'Chegou na manutenção': n.chegou_em, 'Dias de prazo na chegada': n.folga_chegada, 'Chegada': n.chegada,
    'Tipo de reclamação': n.tipo, 'Grupo do tipo': n.tipo_grupo, 'Grupo SAP': n.grupo_txt, 'Code SAP': n.code_txt, 'Grupo de codes': n.grupo_codes, 'Classificada por': n.tipo_por }));
  const ws = XLSX.utils.json_to_sheet(linhas); ws['!cols'] = Object.keys(linhas[0] || {}).map((k) => ({ wch: Math.max(12, Math.min(34, k.length + 4)) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Reclamações');
  XLSX.writeFile(wb, `Reclamacoes ${hojeISO().replace(/-/g, '')}.xlsx`);
}

/* ---------- atualizar base (importação) ---------- */
const COLUNAS_RC = {
  nota: ['Nota'], centro: ['Centro trab.respons.', 'CenTrab respon.'], carteira: ['Carteira de Clientes'], status: ['Status usuário'], instalacao: ['Instalação'],
  conta_contrato: ['Conta Contrato'], tipo_nota: ['Tipo de nota'], descricao: ['Descrição'], prazo: ['Conclusão desejada', 'Concl.desejada'], hora_prazo: ['Hora final desejada', 'H final desej.'],
  cidade: ['Cidade'], rua: ['Rua'], bairro: ['Bairro'], ponto_ref: ['Ponto de referência'], area: ['Área estrut.regional', 'Área estr.reg.'],
  criada_em: ['Data de criação', 'Dt.criação'], criada_as: ['Criado às'], modificada_em: ['Modificado em'], modificada_por: ['Modificado por'], modificada_as: ['Hora de modificação', 'Modificado às'],
  criada_por: ['Criado por'], code_txt: ['Texto code para codificação', 'Txt.code codif.'], grupo_txt: ['Texto de grupo de codificação', 'Txt.grp.codific'], cliente: ['Cliente'],
  grupo_codes: ['Grupo de codes'], inicio_desejado: ['Início desejado'], inicio_avaria: ['Início avaria', 'InícioAvar'], fim_avaria: ['Fim da avaria', 'Fim avaria'],
  tipo_prioridade: ['Tipo de prioridade', 'Tipo prioridade'], prioridade: ['Prioridade'], tipo: ['TIPO DE RECLAMAÇÃO'],
};
const CAMPOS_DATA = ['prazo', 'criada_em', 'modificada_em', 'inicio_desejado', 'inicio_avaria', 'fim_avaria'];
const CAMPOS_HORA = ['hora_prazo', 'criada_as', 'modificada_as'];
const chaveCab = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]/g, '');
function lerData(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') { if (v < 1 || v > 200000) return null; const d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
function lerHora(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') { const seg = Math.round((v % 1) * 86400); return [Math.floor(seg / 3600), Math.floor((seg % 3600) / 60), seg % 60].map((x) => String(x).padStart(2, '0')).join(':'); }
  return String(v).trim().slice(0, 8);
}
function lerTexto(v) { if (v == null) return null; if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v); const s = String(v).trim(); return s === '' ? null : s; }

function lerPlanilha(wb) {
  const achados = { notas: null, municipios: null };
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome]; if (!ws['!ref']) continue;
    const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false, defval: null });
    for (let i = 0; i < Math.min(6, linhas.length); i++) {
      const cab = (linhas[i] || []).map(chaveCab);
      if (!achados.notas && cab.includes('nota') && cab.includes(chaveCab('Status usuário'))) {
        const idx = {};
        for (const [campo, nomes] of Object.entries(COLUNAS_RC)) {
          let j = -1;
          for (const n of nomes) { j = cab.indexOf(chaveCab(n)); if (j >= 0) break; }
          if (j < 0) for (const n of nomes) { const k = chaveCab(n); j = cab.findIndex((c) => c && c.length > 6 && (k.startsWith(c) || c.startsWith(k))); if (j >= 0) break; }
          idx[campo] = j;
        }
        const rows = [];
        for (const l of linhas.slice(i + 1)) {
          const r = {};
          for (const [campo, j] of Object.entries(idx)) {
            const v = j >= 0 ? l[j] : null;
            r[campo] = CAMPOS_DATA.includes(campo) ? lerData(v) : CAMPOS_HORA.includes(campo) ? lerHora(v) : lerTexto(v);
          }
          if (r.nota) { r.nota = r.nota.replace(/\.0+$/, ''); rows.push(r); }
        }
        achados.notas = { aba: nome, rows, temTipo: idx.tipo >= 0, faltando: Object.entries(idx).filter(([k, j]) => j < 0 && k !== 'tipo').map(([k]) => k) };
        break;
      }
      if (!achados.municipios && cab.includes(chaveCab('Município')) && cab.some((c) => c === 'base')) {
        const jm = cab.indexOf(chaveCab('Município')); const jb = cab.indexOf('base'); const js = cab.indexOf(chaveCab('Sub-base'));
        achados.municipios = { aba: nome, rows: linhas.slice(i + 1).filter((l) => l[jm] && l[jb]).map((l) => ({ municipio: String(l[jm]).trim(), base: String(l[jb]).trim(), sub_base: js >= 0 && l[js] ? String(l[js]).trim() : null })) };
        break;
      }
    }
  }
  return achados;
}

async function rcImportar(corpo) {
  if (!rcAdmin()) { location.hash = '#/rc'; return; }
  const { data: cargas } = await sb.from('rc_cargas').select('*').order('id', { ascending: false }).limit(8);
  corpo.innerHTML = `<div class="grade g21">
    <div><div class="soltar entra" id="soltar">${ic('cloud-upload')}<h3 style="margin:8px 0 4px;color:var(--navy)">Arraste o export do dia aqui</h3>
      <div>ou clique para escolher · .xlsx / .XLSX</div>
      <div class="small muted" style="margin-top:10px">Na primeira vez, suba a <b>BASE RC MAN RD 2</b>: ela traz o histórico, os tipos já preenchidos e a aba POLO-MUNICIPIO.</div></div>
      <input type="file" id="arq" accept=".xlsx,.xls,.XLSX" hidden><div id="previa" style="margin-top:14px"></div></div>
    <div class="card entra"><h3>O que acontece ao subir</h3><div class="cap">O que era feito à mão na planilha</div>
      <div class="small" style="line-height:1.8">${ic('circle-check', 'style="color:var(--ok)"')} Nota nova entra; nota que já existe atualiza status e datas<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Base pelo município (POLO-MUNICIPIO)<br>${ic('circle-check', 'style="color:var(--ok)"')} Controller pela base, Nível de Tensão para o controller de tensão<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Prazo = conclusão desejada; situação recalculada todo dia<br>${ic('circle-check', 'style="color:var(--ok)"')} O tipo já classificado nunca é apagado</div>
      <h3 style="margin-top:16px">Últimas cargas</h3><div class="small">${(cargas || []).map((c) => `<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px solid var(--line-2)"><span>${dataHoraBR(c.feita_em)}</span><span class="muted" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.arquivo || '')}</span><span class="tag t-blue">${c.novas} novas</span></div>`).join('') || '<span class="muted">Nenhuma ainda.</span>'}</div></div></div>`;
  const zona = $('#soltar'); const inp = $('#arq');
  zona.onclick = () => inp.click();
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('sobre'); }));
  zona.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) previa(f); });
  inp.onchange = () => { if (inp.files[0]) previa(inp.files[0]); inp.value = ''; };

  async function previa(arquivo) {
    const box = $('#previa'); box.innerHTML = '<div class="card"><div class="spinner" style="margin:auto"></div></div>';
    let ach;
    try { const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array', cellDates: false }); ach = lerPlanilha(wb); } catch (e) { box.innerHTML = `<div class="erro-box">Não consegui ler o arquivo: ${esc(erroMsg(e))}</div>`; return; }
    if (!ach.notas && !ach.municipios) { box.innerHTML = '<div class="erro-box">Não achei a tabela de notas (colunas Nota e Status usuário) nem a aba POLO-MUNICIPIO.</div>'; return; }
    const r = ach.notas?.rows || [];
    const existentes = new Set(RC.dados.map((n) => n.nota));
    const novas = r.filter((x) => !existentes.has(x.nota)).length;
    const st = contarPor(r, 'status');
    // o export traz todas as abertas: a que está aberta aqui e não veio no arquivo foi finalizada
    const noArquivo = new Set(r.map((x) => x.nota));
    const ausentes = RC.dados.filter((n) => n.aberta && !noArquivo.has(n.nota));
    const abertasAqui = RC.dados.filter((n) => n.aberta).length;
    const suspeito = ausentes.length > 10 && ausentes.length > abertasAqui * 0.4;
    const datas = r.map((x) => x.criada_em).filter(Boolean).sort();
    box.innerHTML = `<div class="card entra"><h3>${ic('file-spreadsheet')} ${esc(arquivo.name)}</h3>
      ${ach.notas ? `<div class="passos"><div><b>${fmtN(r.length)}</b>notas na aba ${esc(ach.notas.aba)}</div><div><b>${fmtN(novas)}</b>novas</div><div><b>${fmtN(r.length - novas)}</b>já existentes (atualizam)</div></div>
      <div class="small muted">Status: ${Object.entries(st).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')} · criadas de ${dataBR(datas[0])} a ${dataBR(datas[datas.length - 1])}${ach.notas.temTipo ? ' · traz o tipo de reclamação (base antiga)' : ''}</div>
      ${ach.notas.faltando.length ? `<div class="small" style="color:var(--warn);margin-top:6px">Colunas não encontradas (ficam vazias): ${esc(ach.notas.faltando.join(', '))}</div>` : ''}` : ''}
      ${r.length && ausentes.length ? `<div class="card" style="box-shadow:none;background:${suspeito ? 'var(--bad-soft)' : 'var(--gold-soft)'};border-color:transparent;margin-top:10px;padding:12px 14px">
        <label class="check" style="padding:0"><input type="checkbox" id="cfechar" ${ach.notas.temTipo || suspeito ? '' : 'checked'}> <b>Finalizar ${fmtN(ausentes.length)} nota${ausentes.length > 1 ? 's' : ''} que estava${ausentes.length > 1 ? 'm' : ''} aberta${ausentes.length > 1 ? 's' : ''} e não ${ausentes.length > 1 ? 'vieram' : 'veio'} no arquivo</b></label>
        <div class="small" style="margin:4px 0 0 24px">O export traz todas as notas abertas; a que sumiu foi finalizada no SAP. Fica FINL com o fim da avaria no último dia útil (${dataBR(RC.cfg.dia_util_anterior)}), a não ser que a nota já tenha a data de finalização do SAP. Se ela aparecer aberta num próximo export, volta a valer o que vier do SAP.
        ${suspeito ? '<br><b style="color:var(--bad)">Atenção: é muita nota. Confira se o arquivo não saiu filtrado (por base ou período) antes de marcar.</b>' : ''}
        <details style="margin-top:6px"><summary class="link-btn" style="cursor:pointer">Ver as notas</summary><div style="max-height:160px;overflow:auto;margin-top:6px">${ausentes.map((n) => `${esc(n.nota)} · ${esc(n.base)} · ${esc(titulo(n.cidade || ''))} · prazo ${dataBR(n.prazo)}`).join('<br>')}</div></details></div></div>` : ''}
      ${ach.municipios ? `<label class="check" style="margin-top:8px"><input type="checkbox" id="cmun" checked> Atualizar também município → base (${fmtN(ach.municipios.rows.length)} municípios da aba ${esc(ach.municipios.aba)})</label>` : ''}
      <div id="prog" class="small muted" style="margin-top:10px"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn" id="cancelar">Cancelar</button><button class="btn btn-primario" id="subir">${ic('cloud-upload')} Subir base</button></div></div>`;
    $('#cancelar').onclick = () => { box.innerHTML = ''; };
    $('#subir').onclick = async (ev) => {
      ev.currentTarget.disabled = true; const prog = $('#prog');
      try {
        if (ach.municipios && $('#cmun')?.checked) {
          prog.textContent = 'Atualizando municípios…';
          const { error } = await sb.rpc('rc_importar_municipios', { p_linhas: ach.municipios.rows }); if (error) throw error;
        }
        const tot = { linhas: 0, novas: 0, atualizadas: 0, finalizadas: 0, com_tipo: 0 };
        for (let i = 0; i < r.length; i += 400) {
          prog.textContent = `Enviando ${fmtN(Math.min(i + 400, r.length))} de ${fmtN(r.length)}…`;
          const { data, error } = await sb.rpc('rc_importar', { p_linhas: r.slice(i, i + 400), p_arquivo: arquivo.name, p_fonte: ach.notas.temTipo ? 'base antiga' : 'export', p_registrar: false });
          if (error) throw error;
          for (const k in tot) tot[k] += data[k] || 0;
        }
        if (r.length && ausentes.length && $('#cfechar')?.checked) {
          prog.textContent = 'Finalizando as notas que não vieram no arquivo…';
          const { data, error } = await sb.rpc('rc_fechar_ausentes', { p_notas: r.map((x) => x.nota) });
          if (error) throw error;
          tot.finalizadas += data.fechadas; tot.fechadas_auto = data.fechadas;
        }
        if (r.length) await sb.rpc('rc_registrar_carga', { p_arquivo: arquivo.name, p_fonte: ach.notas.temTipo ? 'base antiga' : 'export', p_linhas: tot.linhas, p_novas: tot.novas, p_atual: tot.atualizadas, p_fin: tot.finalizadas });
        box.innerHTML = `<div class="ok-box entra" style="font-size:14px">${ic('circle-check')} Base atualizada: <b>${fmtN(tot.novas)}</b> notas novas, <b>${fmtN(tot.atualizadas)}</b> atualizadas, <b>${fmtN(tot.finalizadas)}</b> finalizadas desde a última carga${tot.fechadas_auto ? ` (${fmtN(tot.fechadas_auto)} porque não vieram no arquivo)` : ''}${tot.com_tipo ? `, ${fmtN(tot.com_tipo)} com tipo vindo da base` : ''}.</div>`;
        RC.dados = null; await rcCarregar(true); App.rcResumo = null;
      } catch (e) { prog.innerHTML = `<div class="erro-box">${esc(erroMsg(e))}</div>`; $('#subir').disabled = false; }
    };
  }
}

/* ---------- configurar ---------- */
async function rcConfig(corpo) {
  if (!rcAdmin()) { location.hash = '#/rc'; return; }
  const cfg = RC.cfg;
  const uso = contarPor(RC.dados, 'tipo');
  corpo.innerHTML = `<div class="grade g12">
    <div class="card entra"><h3>Controller por base</h3><div class="cap">Quem responde as reclamações de cada base. O de tensão recebe as de Nível de Tensão.</div>
      ${cfg.controllers.map((c) => `<div class="campo" data-b="${esc(c.base)}" style="border-bottom:1px solid var(--line-2);padding-bottom:10px"><label>${esc(c.base)} <span class="muted" style="font-weight:400">· Regional ${esc(c.regional)}</span></label>
        <div class="linha2"><input class="input" data-c value="${esc(c.controller || '')}" placeholder="Controller"><input class="input" data-t value="${esc(c.controller_tensao || '')}" placeholder="Controller de tensão"></div></div>`).join('')}
      <button class="btn btn-primario" id="salvar-ctrl">${ic('device-floppy')} Salvar controllers</button>
      <div class="small muted" style="margin-top:14px">${fmtN(cfg.municipios)} municípios ligados a uma base. Para atualizar, suba a planilha com a aba POLO-MUNICIPIO em "Atualizar base".</div></div>
    <div class="card entra"><div style="display:flex;align-items:center;gap:10px"><div><h3>Tipos de reclamação</h3><div class="cap">Lista padronizada. Desative o que não usa mais; junte duplicados.</div></div>
      <button class="btn btn-mini" id="novo-tipo" style="margin-left:auto">${ic('plus')} Novo tipo</button><button class="btn btn-mini" id="juntar">${ic('arrows-join')} Juntar dois tipos</button></div>
      <div class="tw" style="max-height:560px"><table><thead><tr><th>Tipo</th><th>Grupo</th><th>Regra</th><th class="num">Notas</th><th>Situação</th></tr></thead><tbody>
      ${cfg.tipos.map((t) => `<tr class="lin" data-t="${esc(t.nome)}"><td><b>${esc(titulo(t.nome))}</b></td><td>${esc(t.grupo)}</td><td>${t.regra === 'tensao' ? '<span class="tag t-blue">Controller de tensão</span>' : ''}</td><td class="num">${fmtN(uso[t.nome] || 0)}</td><td>${t.ativo ? '<span class="tag t-ok">Ativo</span>' : '<span class="tag t-gray">Inativo</span>'}</td></tr>`).join('')}</tbody></table></div></div></div>`;
  $('#salvar-ctrl').onclick = async () => {
    for (const d of $$('[data-b]', corpo)) {
      const { error } = await sb.rpc('rc_salvar_controller', { p_base: d.dataset.b, p_controller: $('[data-c]', d).value, p_tensao: $('[data-t]', d).value });
      if (error) return toast(erroMsg(error), 'erro');
    }
    toast('Controllers salvos.'); await rcCarregar(true); rotear();
  };
  const grupos = [...new Set(cfg.tipos.map((t) => t.grupo))];
  const editar = (t) => {
    const m = abrirModal({ titulo: t ? titulo(t.nome) : 'Novo tipo', icone: 'tag',
      corpo: `<div class="campo"><label>Nome</label><input class="input" id="tn" value="${esc(t?.nome || '')}"></div>
        <div class="campo"><label>Grupo</label><input class="input" id="tg" list="tgl" value="${esc(t?.grupo || '')}"><datalist id="tgl">${grupos.map((g) => `<option>${esc(g)}</option>`).join('')}</datalist></div>
        <label class="check"><input type="checkbox" id="tr" ${t?.regra === 'tensao' ? 'checked' : ''}> Vai para o controller de tensão</label>
        <label class="check"><input type="checkbox" id="ta" ${!t || t.ativo ? 'checked' : ''}> Ativo (aparece na lista de classificação)</label>`,
      rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ts">Salvar</button>' });
    $('#ts', m).onclick = async () => {
      const { error } = await sb.rpc('rc_salvar_tipo', { p_nome: t?.nome || null, p_novo_nome: $('#tn', m).value, p_grupo: $('#tg', m).value, p_regra: $('#tr', m).checked ? 'tensao' : null, p_ativo: $('#ta', m).checked });
      if (error) return toast(erroMsg(error), 'erro');
      fecharModal(); toast('Tipo salvo.'); await rcCarregar(true); rotear();
    };
  };
  $('#novo-tipo').onclick = () => editar(null);
  $('tbody', corpo).onclick = (e) => { const tr = e.target.closest('tr[data-t]'); if (tr) editar(cfg.tipos.find((t) => t.nome === tr.dataset.t)); };
  $('#juntar').onclick = () => {
    const op = cfg.tipos.map((t) => `<option value="${esc(t.nome)}">${esc(titulo(t.nome))} (${uso[t.nome] || 0})</option>`).join('');
    const m = abrirModal({ titulo: 'Juntar dois tipos', icone: 'arrows-join', corpo: `<p class="small muted" style="margin-top:0">As notas do primeiro passam para o segundo, e o primeiro some da lista. Se ele aparecer de novo numa base antiga, já vira o segundo.</p>
      <div class="campo"><label>Juntar</label><select class="input" id="jde">${op}</select></div><div class="campo"><label>em</label><select class="input" id="jpara">${op}</select></div>`,
      rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="jok">Juntar</button>' });
    $('#jok', m).onclick = async () => {
      const { data, error } = await sb.rpc('rc_juntar_tipos', { p_de: $('#jde', m).value, p_para: $('#jpara', m).value });
      if (error) return toast(erroMsg(error), 'erro');
      fecharModal(); toast(`${fmtN(data)} notas passaram para o novo tipo.`); await rcCarregar(true); rotear();
    };
  };
}
