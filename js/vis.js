/* =====================================================================
   Central de Manutenção — Vistorias do Grupo A (Manutenção)
   Usa de rc.js: kpi, barrasEmpilhadas, rosca, contarPor, opcoes, lerData,
   mselHTML e abrirMselGen.
   ===================================================================== */
'use strict';

const VIS_F0 = () => ({ regional: [], base: [], consultor: [], tipo: [], sit: 'abertas', prog: '', q: '' });
const VIS = { dados: null, info: null, hist: null, f: VIS_F0(), tab: { pag: 0, ord: 'atraso', dir: -1, abertos: new Set() } };
const VIS_COR = { 'Atrasada': '#C0392B', 'No prazo': '#7FB8E8', 'Baixada fora do prazo': '#D9961A', 'Baixada no prazo': '#1E8A5A' };
const VIS_ORDEM = ['Atrasada', 'No prazo', 'Baixada fora do prazo', 'Baixada no prazo'];
const PROG_COR = { 'Sem programação': '#C0392B', 'Programação vencida': '#D9961A', 'Programada': '#1E8A5A' };
const PROG_ORDEM = ['Sem programação', 'Programação vencida', 'Programada'];
const OBRAS_GRP = ['INTEREDE', 'VISLNEXP'];
const visNivel = () => VIS.info?.nivel || nivelDe('vistorias');
const visAdmin = () => visNivel() === 'admin';
const visEdita = (b) => ['editar', 'admin'].includes(visNivel()) && (!VIS.info?.bases || VIS.info.bases.includes(b));
const visHoje = () => VIS.info?.hoje || hojeISO();
const dias = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
const juntarE = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || '');

/* ---------- dados ---------- */
async function visCarregar(forcar = false) {
  if (VIS.dados && !forcar) return;
  const [i, d, h] = await Promise.all([sb.rpc('vis_info'), visBaixar(), sb.rpc('vis_historico_ler')]);
  if (i.error) throw i.error;
  VIS.info = i.data; VIS.linhas = d; VIS.hist = h.data || [];
  visPreparar();
}
async function visBaixar() {
  const out = [];
  for (let de = 0; de < 200000; de += 1000) {
    const { data, error } = await sb.rpc('vis_dados').range(de, de + 999);
    if (error) throw error;
    out.push(...data); if (data.length < 1000) break;
  }
  return out;
}
function visPreparar() {
  const hoje = visHoje(); const P = VIS.info.pessoas || {}; const C = VIS.info.consultores || {};
  VIS.todas = VIS.linhas.map((l) => {
    const n = { ...l, ...l.dados, a: l.acomp || {} };
    n.regional = REGIONAL_DA_BASE[n.base] || '';
    n.lider = P[n.base]?.lider || '—'; n.tecnico = P[n.base]?.tecnico || '—';
    const cod = String(n.carteira || '').trim().toUpperCase();
    n.consultor = cod ? (C[cod] || cod) : 'Identificar';
    n.tipo = titulo(n.medida || n.grp);
    n.atraso = n.aberta && n.prazo ? dias(hoje, n.prazo) : null;
    n.sit = n.aberta ? (n.prazo && n.prazo < hoje ? 'Atrasada' : 'No prazo')
      : (n.baixada_em && n.prazo && n.baixada_em > n.prazo ? 'Baixada fora do prazo' : 'Baixada no prazo');
    n.prog = !n.aberta ? null : !n.a.programacao ? 'Sem programação' : n.a.programacao < hoje ? 'Programação vencida' : 'Programada';
    n.mes_baixa = n.baixada_em ? n.baixada_em.slice(0, 7) : '';
    n.mes_entrada = String(n.criada || n.primeira_carga || '').slice(0, 7);
    return n;
  });
  // o painel trabalha com as que têm base e não foram marcadas como "não é nossa"
  VIS.dados = VIS.todas.filter((n) => n.base && !n.fora);
  VIS.semBase = VIS.todas.filter((n) => !n.base && !n.fora && n.aberta);
}
function visFiltrar(lista = VIS.dados, { semSit = false } = {}) {
  const f = VIS.f; const q = norm(f.q); const tem = (l, v) => !l.length || l.includes(v);
  return lista.filter((n) => tem(f.regional, n.regional) && tem(f.base, n.base) && tem(f.consultor, n.consultor) && tem(f.tipo, n.tipo)
    && (semSit || f.sit === 'todas' || (f.sit === 'abertas' && n.aberta) || (f.sit === 'atrasadas' && n.sit === 'Atrasada')
      || (f.sit === 'noprazo' && n.sit === 'No prazo') || (f.sit === 'baixadas' && !n.aberta))
    && (!f.prog || n.prog === f.prog)
    && (!q || norm([n.nota, n.grp, n.cidade, n.bairro, n.rua, n.cliente, n.nome_cliente, n.instalacao, n.local, n.lider, n.tecnico, n.consultor, n.a.observacao].join(' ')).includes(q)));
}
function visOnde() {
  const f = VIS.f;
  return [f.regional.length ? 'Regional ' + juntarE(f.regional) : '', f.base.length ? (f.base.length > 1 ? 'Bases ' : 'Base ') + juntarE(f.base) : f.regional.length ? '' : 'Todas as bases',
    f.consultor.length ? 'consultor ' + juntarE(f.consultor) : '', f.tipo.length ? juntarE(f.tipo) : ''].filter(Boolean).join(' · ');
}

/* ---------- filtros ---------- */
function visFiltrosHTML(campos = ['regional', 'base', 'consultor', 'tipo', 'sit', 'prog', 'q']) {
  const f = VIS.f; const d = VIS.dados;
  const dReg = d.filter((n) => !f.regional.length || f.regional.includes(n.regional));
  const sel = (id, rot, ops, val, todos) => `<div class="campo"><label>${rot}</label><select class="input ${val && val !== 'abertas' ? 'ativo' : ''}" data-vf="${id}">${todos ? `<option value="">${todos}</option>` : ''}${ops.map(([v, t]) => `<option value="${esc(v)}" ${val === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  const m = {
    regional: mselHTML('regional', 'Regional', [...new Set(d.map((n) => n.regional))].filter(Boolean).sort().map((x) => [x, 'Regional ' + x]), f.regional, 'Todas'),
    base: mselHTML('base', 'Base', BASES.filter((b) => dReg.some((n) => n.base === b) || f.base.includes(b)).map((b) => [b, `${b} · ${VIS.info.pessoas?.[b]?.lider || ''}`]), f.base, 'Todas'),
    consultor: mselHTML('consultor', 'Consultor', [...new Set([...opcoes(dReg, 'consultor'), ...f.consultor])].sort().map((x) => [x, x]), f.consultor, 'Todos'),
    tipo: mselHTML('tipo', 'Tipo de vistoria', [...new Set([...opcoes(d, 'tipo'), ...f.tipo])].map((x) => [x, x]), f.tipo, 'Todos'),
    sit: sel('sit', 'Situação', [['abertas', 'Abertas'], ['atrasadas', 'Só atrasadas'], ['noprazo', 'Só no prazo'], ['baixadas', 'Baixadas'], ['todas', 'Todas']], f.sit),
    prog: sel('prog', 'Programação', PROG_ORDEM.map((x) => [x, x]), f.prog, 'Todas'),
    q: `<div class="campo" style="flex:1.6"><label>Buscar</label><input class="input ${f.q ? 'ativo' : ''}" data-vq value="${esc(f.q)}" placeholder="Nota, cidade, cliente, observação…"></div>`,
  };
  return `<div class="filtros">${campos.map((c) => m[c]).join('')}<button class="btn limpar" data-vlimpar title="Limpar filtros">${ic('filter-off')}</button></div>`;
}
function visLigarFiltros(raiz, redesenhar) {
  $$('[data-vf]', raiz).forEach((s) => { s.onchange = () => { VIS.f[s.dataset.vf] = s.value; VIS.tab.pag = 0; redesenhar(); }; });
  $$('[data-m]', raiz).forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation(); const id = b.dataset.m;
      abrirMselGen(b, $(`template[data-ops="${id}"]`, raiz).innerHTML, VIS.f[id], (vals) => {
        VIS.f[id] = vals;
        if (id === 'regional' && vals.length) VIS.f.base = VIS.f.base.filter((x) => vals.includes(REGIONAL_DA_BASE[x]));
        VIS.tab.pag = 0; redesenhar();
      });
    };
  });
  let t; const q = $('[data-vq]', raiz); if (q) q.oninput = () => { clearTimeout(t); t = setTimeout(() => { VIS.f.q = q.value; VIS.tab.pag = 0; redesenhar(); setTimeout(() => { const n = $('[data-vq]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }, 350); };
  const l = $('[data-vlimpar]', raiz); if (l) l.onclick = () => { VIS.f = VIS_F0(); redesenhar(); };
}

/* ---------- casca ---------- */
Rotas.vis = async function vis(alvo, partes) {
  if (!nivelDe('vistorias')) { location.hash = '#/'; return; }
  const aba = partes[0] || 'geral';
  alvo.innerHTML = `<div class="esqueleto" style="height:90px;margin-bottom:16px"></div><div class="grade g4">${'<div class="esqueleto" style="height:110px"></div>'.repeat(4)}</div>`;
  await visCarregar(partes[1] === 'recarregar');
  const s = sistemaDe('vistorias');
  const atras = VIS.dados.filter((n) => n.sit === 'Atrasada').length;
  const abas = [['geral', 'layout-dashboard', 'Visão geral'], ['lideres', 'users', 'Líderes'], ['fila', 'list-details', 'Vistorias', atras], ['periodo', 'calendar-stats', 'Por período'],
    ...(visAdmin() ? [['importar', 'cloud-upload', 'Atualizar base'], ['config', 'adjustments', 'Configurar', VIS.semBase.length]] : [])];
  trilha([s?.nome || 'Vistorias do Grupo A', abas.find((a) => a[0] === aba)?.[2] || '']);
  const uc = VIS.info.ultima_carga;
  alvo.innerHTML = `<div class="cab-modulo entra"><div class="logo" style="--cor:${esc(s?.cor || '#0F766E')}">${ic(s?.icone || 'clipboard-check')}</div>
      <div><h1>Vistorias do Grupo A</h1><div class="sub">Manutenção · Regionais Floriano e Picos${uc ? ' · base atualizada em ' + dataHoraBR(uc.feita_em) : ' · nenhuma base enviada ainda'}</div></div>
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center"><button class="btn btn-mini" id="vrec" title="Baixa tudo do banco de novo">${ic('refresh')}</button>
        <span class="tag ${visAdmin() ? 't-gold' : visNivel() === 'editar' ? 't-blue' : 't-ok'}">${NIVEL_NOME[visNivel()]}${VIS.info.bases ? ' · ' + esc(VIS.info.bases.join(', ')) : ''}</span></div></div>
    <div class="abas">${abas.map(([k, i, n, b]) => `<button class="aba ${k === aba ? 'on' : ''}" data-a="${k}">${ic(i)} ${esc(n)}${b ? ` <span class="n">${b}</span>` : ''}</button>`).join('')}</div>
    <div id="v-corpo"></div>`;
  $('.abas', alvo).onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) location.hash = '#/vis/' + b.dataset.a; };
  $('#vrec').onclick = async () => { await visCarregar(true); toast('Base recarregada.'); rotear(); };
  const corpo = $('#v-corpo');
  if (!VIS.todas.length && !['importar', 'config'].includes(aba)) {
    corpo.innerHTML = `<div class="card">${vazio(visAdmin() ? 'Nenhuma vistoria ainda. Suba a extração do SAP em "Atualizar base".' : 'Nenhuma vistoria nas suas bases ainda.', 'inbox')}</div>`; return;
  }
  const telas = { geral: visGeral, lideres: visLideres, fila: visFila, periodo: visPeriodo, importar: visImportar, config: visConfig };
  await (telas[aba] || visGeral)(corpo);
};

/* ---------- texto do WhatsApp ---------- */
function visTexto() {
  const F = visFiltrar(VIS.dados, { semSit: true }).filter((n) => n.aberta);
  const at = F.filter((n) => n.sit === 'Atrasada');
  const L = [`*Vistorias do Grupo A · Manutenção · ${dataBR(visHoje())}*`, visOnde(), '',
    `Abertas: *${fmtN(F.length)}*`, `Atrasadas: *${fmtN(at.length)}*`, `Sem programação: *${fmtN(F.filter((n) => n.prog === 'Sem programação').length)}*`, ''];
  BASES.forEach((b) => { const l = F.filter((n) => n.base === b); if (l.length) L.push(`${b} (${VIS.info.pessoas?.[b]?.lider || '—'}): ${l.length} abertas, ${l.filter((n) => n.sit === 'Atrasada').length} atrasadas`); });
  return L.join('\n').trim();
}

/* ---------- visão geral ---------- */
async function visGeral(corpo) {
  const desenhar = () => {
    destruirGraficos();
    const F = visFiltrar(); const T = visFiltrar(VIS.dados, { semSit: true });
    const ab = T.filter((n) => n.aberta); const at = ab.filter((n) => n.sit === 'Atrasada');
    const v7 = ab.filter((n) => n.atraso != null && n.atraso > -7 && n.atraso <= 0).length;
    const semP = ab.filter((n) => n.prog === 'Sem programação').length; const progV = ab.filter((n) => n.prog === 'Programação vencida').length;
    const umAno = new Date(Date.parse(visHoje()) - 365 * 864e5).toISOString().slice(0, 10);
    const bx = T.filter((n) => !n.aberta && n.baixada_em && n.baixada_em >= umAno); const bxP = bx.filter((n) => n.sit === 'Baixada no prazo').length;
    const velha = Math.max(0, ...at.map((n) => n.atraso));
    corpo.innerHTML = visFiltrosHTML() + (podeWhats() ? `<div class="whats-linha">${botoesWhats()}</div>` : '') + `
      <div class="grade g5">
        ${kpi('Atrasadas', 'alert-triangle', at.length, at.length ? `a mais antiga venceu há ${fmtN(velha)} dias` : 'nenhuma vencida', at.length ? 'bad' : 'ok')}
        ${kpi('No prazo', 'hourglass', ab.length - at.length, `${fmtN(v7)} vencem em até 7 dias`, v7 ? 'warn' : '')}
        ${kpi('Sem programação', 'calendar-off', semP, `de ${fmtN(ab.length)} abertas`, semP ? 'bad' : 'ok')}
        ${kpi('Programação vencida', 'calendar-x', progV, 'a data programada passou e segue aberta', progV ? 'warn' : 'ok')}
        ${kpi('Baixadas no prazo', 'circle-check', bx.length ? Math.round((100 * bxP) / bx.length) : 0, `${fmtN(bxP)} de ${fmtN(bx.length)} baixadas em 12 meses`, 'navy', '%')}
      </div>
      <div class="grade g2" style="margin-top:14px">
        <div class="card entra"><h3>Vistorias por líder</h3><div class="cap">Situação do prazo, por base e líder responsável</div><div class="graf"><canvas id="vg1"></canvas></div></div>
        <div class="card entra"><h3>Programação das abertas</h3><div class="cap">Por base e líder responsável</div><div class="graf"><canvas id="vg2"></canvas></div></div>
      </div>
      <div class="card entra" style="margin-top:14px" id="vtop"><h3>Mais atrasadas</h3><div class="cap">As 10 vistorias abertas há mais tempo depois do prazo. Clique na linha para abrir na lista.</div>${visTabelaTop(at)}</div>
      <div class="grade g2" style="margin-top:14px">
        <div class="card entra"><h3>Vistorias por consultor</h3><div class="cap">Consultor da carteira do cliente</div><div class="graf"><canvas id="vg3"></canvas></div></div>
        <div class="card entra"><h3>Vistorias por técnico auxiliar</h3><div class="cap">Técnico da base que apoia a tratativa</div><div class="graf"><canvas id="vg4"></canvas></div></div>
      </div>
      <div class="card entra" style="margin-top:14px"><h3>Tipo de vistoria</h3><div class="cap">Quantidade no filtro, por tipo</div><div id="vg5"></div></div>`;
    visLigarFiltros(corpo, desenhar); ligarWhats(corpo, visTexto, desenhar); animarNumeros(corpo);
    const bs = BASES.filter((b) => F.some((n) => n.base === b)); const rot = bs.map((b) => [b, VIS.info.pessoas?.[b]?.lider || '']);
    const sits = VIS_ORDEM.filter((s) => F.some((n) => n.sit === s));
    barrasEmpilhadas($('#vg1'), rot, sits.map((s) => ({ nome: s, cor: VIS_COR[s], dados: bs.map((b) => F.filter((n) => n.base === b && n.sit === s).length) })), { horizontal: true });
    const FA = F.filter((n) => n.aberta); const bsA = BASES.filter((b) => FA.some((n) => n.base === b));
    barrasEmpilhadas($('#vg2'), bsA.map((b) => [b, VIS.info.pessoas?.[b]?.lider || '']), PROG_ORDEM.filter((p) => FA.some((n) => n.prog === p)).map((p) => ({ nome: p, cor: PROG_COR[p], dados: bsA.map((b) => FA.filter((n) => n.base === b && n.prog === p).length) })), { horizontal: true });
    const porPessoa = (el, campo) => { const k = opcoes(F, campo).sort((a, b) => F.filter((n) => n[campo] === b).length - F.filter((n) => n[campo] === a).length);
      barrasEmpilhadas(el, k, sits.map((s) => ({ nome: s, cor: VIS_COR[s], dados: k.map((c) => F.filter((n) => n[campo] === c && n.sit === s).length) })), { horizontal: true }); };
    porPessoa($('#vg3'), 'consultor'); porPessoa($('#vg4'), 'tecnico');
    const tp = contarPor(F, 'tipo'); const tk = Object.keys(tp).sort((a, b) => tp[b] - tp[a]); const mx = Math.max(1, ...tk.map((k) => tp[k]));
    $('#vg5').innerHTML = tk.map((k) => `<div class="barra-h"><div class="l" title="${esc(k)}">${esc(k)}</div><div class="trilho"><div style="width:0;background:#0F766E" data-w="${(100 * tp[k]) / mx}"></div></div><div class="v">${fmtN(tp[k])}</div></div>`).join('') || vazio('Sem vistorias no filtro');
    requestAnimationFrame(() => $$('#vg5 [data-w]').forEach((x) => { x.style.width = x.dataset.w + '%'; }));
    $('#vtop').onclick = (e) => { const tr = e.target.closest('[data-nota]'); if (!tr) return; VIS.f.q = tr.dataset.nota; VIS.f.sit = 'abertas'; location.hash = '#/vis/fila'; };
  };
  desenhar();
}
function visTabelaTop(at) {
  const top = at.slice().sort((a, b) => b.atraso - a.atraso).slice(0, 10);
  if (!top.length) return vazio('Nenhuma vistoria atrasada.', 'circle-check');
  return `<div class="tw" style="border:0;max-height:none"><table class="t-rank"><thead><tr><th>#</th><th>Nota</th><th>Base e líder</th><th>Cidade</th><th>Tipo de vistoria</th><th>Consultor</th><th class="num">Atrasada há</th><th>Programação</th></tr></thead><tbody>
    ${top.map((n, i) => `<tr class="lin" data-nota="${esc(n.nota)}"><td class="muted">${i + 1}</td><td><b>${esc(n.nota)}</b></td><td><b>${esc(n.base)}</b><div class="small muted">${esc(n.lider)}</div></td>
      <td>${esc(titulo(n.cidade))}</td><td>${esc(n.tipo)}</td><td>${esc(n.consultor)}</td><td class="num"><span class="tag t-bad">${fmtN(n.atraso)} dias</span></td><td>${progTag(n)}</td></tr>`).join('')}</tbody></table></div>`;
}
function sitTagV(n) {
  if (n.sit === 'Atrasada') return `<span class="tag t-bad">Atrasada há ${fmtN(n.atraso)}d</span>`;
  if (n.sit === 'No prazo') return n.atraso != null && n.atraso > -7 ? `<span class="tag t-warn">${n.atraso === 0 ? 'Vence hoje' : 'Vence em ' + -n.atraso + 'd'}</span>` : `<span class="tag t-ok">No prazo${n.atraso != null ? ' · ' + -n.atraso + 'd' : ''}</span>`;
  return `<span class="tag ${n.sit === 'Baixada no prazo' ? 't-ok' : 't-warn'}">${n.sit}${n.baixada_em ? ' · ' + dataBR(n.baixada_em) : ''}</span>`;
}
function progTag(n) {
  if (!n.aberta) return n.a.programacao ? `<span class="muted">${dataBR(n.a.programacao)}</span>` : '<span class="muted">—</span>';
  if (n.prog === 'Sem programação') return '<span class="tag t-bad">Sem programação</span>';
  return `<span class="tag ${n.prog === 'Programada' ? 't-blue' : 't-warn'}">${n.prog === 'Programada' ? '' : 'Venceu '}${dataBR(n.a.programacao)}</span>`;
}

/* ---------- líderes ---------- */
async function visLideres(corpo) {
  const desenhar = () => {
    destruirGraficos();
    const T = visFiltrar(VIS.dados, { semSit: true });
    const card = BASES.filter((b) => T.some((n) => n.base === b)).map((b) => {
      const l = T.filter((n) => n.base === b); const ab = l.filter((n) => n.aberta); const at = ab.filter((n) => n.sit === 'Atrasada');
      const bx30 = l.filter((n) => !n.aberta && n.baixada_em && dias(visHoje(), n.baixada_em) <= 30).length;
      return { b, p: VIS.info.pessoas?.[b] || {}, ab: ab.length, at: at.length, semP: ab.filter((n) => n.prog === 'Sem programação').length, progV: ab.filter((n) => n.prog === 'Programação vencida').length, bx30, velha: Math.max(0, ...at.map((n) => n.atraso)) };
    }).sort((a, b) => b.at - a.at || b.ab - a.ab);
    corpo.innerHTML = visFiltrosHTML(['regional', 'base', 'consultor', 'tipo']) + `<div class="secao-titulo" style="margin-top:4px">${ic('trophy')} Ranking dos líderes <span class="small muted" style="text-transform:none;letter-spacing:0;font-weight:400">· mais atrasadas primeiro. Clique no card para montar a cobrança</span></div>
      <div class="bases-cards">${card.map((c, i) => { const ok = c.ab - c.at; return `<div class="bcard entra" style="--i:${i}" data-b="${esc(c.b)}">
        <div class="top"><div class="rk">${i + 1}º</div><div style="min-width:0"><div class="nm">${esc(c.p.lider || c.b)}</div><div class="rs">Base ${esc(c.b)} · técnico: ${esc(c.p.tecnico || '—')}</div></div></div>
        <div class="corpo"><div class="nums"><div><span>Atrasadas</span><b style="color:${c.at ? 'var(--bad)' : 'var(--ink)'}">${fmtN(c.at)}</b></div><div><span>Abertas</span><b>${fmtN(c.ab)}</b></div></div>
          <div class="pilha">${c.at ? `<div style="flex:${c.at};background:var(--bad)"></div>` : ''}${ok ? `<div style="flex:${ok};background:var(--ok)"></div>` : ''}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${c.semP ? `<span class="tag t-bad">${fmtN(c.semP)} sem programação</span>` : ''}${c.progV ? `<span class="tag t-warn">${fmtN(c.progV)} programação vencida</span>` : ''}
            <span class="tag t-blue">${fmtN(c.bx30)} baixadas em 30 dias</span>${c.velha ? `<span class="tag t-gray">mais antiga: ${fmtN(c.velha)} dias</span>` : ''}</div></div></div>`; }).join('') || vazio('Nenhuma vistoria no filtro.')}</div>
      <div id="vcob"></div>`;
    visLigarFiltros(corpo, desenhar);
    $('.bases-cards', corpo).onclick = (e) => { const c = e.target.closest('[data-b]'); if (c) visCobranca($('#vcob'), c.dataset.b); };
  };
  desenhar();
}
function visMensagem(b, wa = true) {
  const p = VIS.info.pessoas?.[b] || {}; const B = (s) => (wa ? `*${s}*` : s);
  const ab = VIS.dados.filter((n) => n.base === b && n.aberta).sort((x, y) => (y.atraso ?? -999) - (x.atraso ?? -999));
  const at = ab.filter((n) => n.sit === 'Atrasada'); const semP = ab.filter((n) => n.prog === 'Sem programação');
  const L = [B(`Vistorias do Grupo A · Base ${b}`), `Olá, ${primeiro(titulo(p.lider || ''))}! Posição de ${dataBR(visHoje())}.`, '',
    `Abertas: ${B(fmtN(ab.length))} · Atrasadas: ${B(fmtN(at.length))} · Sem programação: ${B(fmtN(semP.length))}`];
  const lista = ab.filter((n) => n.sit === 'Atrasada' || n.prog !== 'Programada' || (n.atraso != null && n.atraso > -7)).slice(0, 12);
  if (lista.length) {
    L.push('', B('Prioridades:'));
    lista.forEach((n, i) => L.push(`${i + 1}. Nota ${n.nota} · ${titulo(n.cidade)} · ${n.tipo} · ${n.sit === 'Atrasada' ? `atrasada há ${n.atraso} dias` : n.atraso === 0 ? 'vence hoje' : `vence em ${-n.atraso} dias`} · ${n.prog === 'Programada' ? 'programada ' + dataBR(n.a.programacao) : n.prog.toLowerCase()}`));
    if (ab.length > lista.length) L.push(`(+ ${ab.length - lista.length} no painel)`);
  }
  L.push('', 'Preciso da data de programação de cada vistoria sem programação.', `Painel: ${location.origin + location.pathname}#/vis/fila`);
  return L.join('\n');
}
function visCobranca(box, b) {
  const p = VIS.info.pessoas?.[b] || {};
  box.innerHTML = `<div class="card entra" style="margin-top:14px"><h3>Cobrança · ${esc(titulo(p.lider || b))} (Base ${esc(b)})</h3><div class="cap">Dá para editar antes de copiar</div>
    <textarea class="msg" id="vmsg">${esc(visMensagem(b))}</textarea>
    <div class="ferr" style="margin:10px 0 0"><button class="btn btn-verde" id="vcopy">${ic('brand-whatsapp')} Copiar para o WhatsApp</button>${p.whats ? `<a class="btn btn-verde" id="vwa" target="_blank" rel="noopener">${ic('external-link')} Abrir conversa</a>` : ''}
      <button class="btn" id="vver">${ic('list-details')} Ver as vistorias da base</button></div></div>`;
  $('#vcopy').onclick = async () => toast(await copiar($('#vmsg').value) ? 'Mensagem copiada.' : 'Não consegui copiar.');
  const wa = $('#vwa'); if (wa) wa.onclick = () => { const d = p.whats.replace(/\D/g, ''); wa.href = `https://wa.me/${d.length <= 11 ? '55' + d : d}?text=${encodeURIComponent($('#vmsg').value)}`; };
  $('#vver').onclick = () => { VIS.f = { ...VIS_F0(), base: [b] }; location.hash = '#/vis/fila'; };
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- lista de vistorias ---------- */
const VCOL = {
  sit: { l: 'Situação', f: sitTagV, s: (n) => (n.aberta ? n.atraso ?? -9999 : -99999) },
  nota: { l: 'Nota', f: (n) => `<b>${esc(n.nota)}</b><div class="small muted">${esc(n.grp)}</div>`, s: (n) => n.nota },
  base: { l: 'Base e líder', f: (n) => `<b>${esc(n.base)}</b><div class="small muted">${esc(n.lider)} · ${esc(n.tecnico)}</div>`, s: (n) => n.base },
  cidade: { l: 'Cidade', f: (n) => esc(titulo(n.cidade || '—')), s: (n) => n.cidade || '' },
  tipo: { l: 'Tipo de vistoria', f: (n) => esc(n.tipo), s: (n) => n.tipo },
  consultor: { l: 'Consultor', f: (n) => esc(n.consultor), s: (n) => n.consultor },
  prazo: { l: 'Prazo', f: (n) => dataBR(n.prazo), s: (n) => n.prazo || '' },
  prog: { l: 'Programação', f: progTag, s: (n) => n.a.programacao || (n.aberta ? '0' : '1') },
  insp: { l: 'Inspetor', f: (n) => (n.a.situacao ? `<span class="tag ${n.a.situacao === 'APROVADO' ? 't-ok' : 't-bad'}">${titulo(n.a.situacao)}</span>` : '<span class="muted">—</span>'), s: (n) => n.a.situacao || '' },
};
async function visFila(corpo) {
  const desenhar = () => {
    destruirGraficos();
    const L = visFiltrar(); const E = VIS.tab; const cols = Object.entries(VCOL);
    const c = VCOL[E.ord] || VCOL.sit;
    L.sort((a, b) => { const x = c.s(a) ?? ''; const y = c.s(b) ?? ''; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true })) * E.dir; });
    const P = 50; const pags = Math.max(1, Math.ceil(L.length / P)); if (E.pag >= pags) E.pag = pags - 1;
    const pg = L.slice(E.pag * P, (E.pag + 1) * P);
    corpo.innerHTML = visFiltrosHTML() + `<div class="ferr" style="justify-content:flex-end;margin:-4px 0 8px"><span class="small muted" style="margin-right:auto">${fmtN(L.length)} vistorias no filtro · clique na linha para ver e preencher a programação</span><button class="btn btn-mini" id="vxls">${ic('file-spreadsheet')} Excel</button></div>
      <div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr>${cols.map(([k, v]) => `<th class="ord" data-k="${k}">${v.l}${E.ord === k ? `<span class="ar">${E.dir > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${pg.map((n) => `<tr class="lin" data-c="${esc(n.chave)}">${cols.map(([, v]) => `<td>${v.f(n)}</td>`).join('')}</tr>${E.abertos.has(n.chave) ? `<tr class="det"><td colspan="${cols.length}">${visDetalhe(n)}</td></tr>` : ''}`).join('') || `<tr><td colspan="${cols.length}">${vazio('Nada com esses filtros.', 'circle-check')}</td></tr>`}</tbody></table></div></div>
      <div class="pager">${pags > 1 ? `<button class="btn btn-mini" data-p="-1" ${E.pag ? '' : 'disabled'}>‹</button> Página ${E.pag + 1} de ${pags} <button class="btn btn-mini" data-p="1" ${E.pag < pags - 1 ? '' : 'disabled'}>›</button>` : ''}</div>`;
    visLigarFiltros(corpo, desenhar);
    $('thead', corpo).onclick = (e) => { const th = e.target.closest('[data-k]'); if (!th) return; if (E.ord === th.dataset.k) E.dir *= -1; else { E.ord = th.dataset.k; E.dir = th.dataset.k === 'sit' ? -1 : 1; } desenhar(); };
    $('tbody', corpo).onclick = (e) => { if (e.target.closest('.comp-box')) return; const tr = e.target.closest('tr.lin'); if (!tr) return; E.abertos.has(tr.dataset.c) ? E.abertos.delete(tr.dataset.c) : E.abertos.add(tr.dataset.c); desenhar(); };
    $('.pager', corpo).onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { E.pag += Number(b.dataset.p); desenhar(); } };
    $$('form[data-c]', corpo).forEach((f) => { f.onsubmit = (e) => visSalvar(e, desenhar); });
    $('#vxls').onclick = () => {
      const rows = L.map((n) => ({ 'Nota': n.nota, 'GrpCódigos': n.grp, 'Situação': n.sit, 'Dias de atraso': n.sit === 'Atrasada' ? n.atraso : null, 'Prazo': n.prazo, 'Base': n.base, 'Líder': n.lider, 'Técnico auxiliar': n.tecnico,
        'Consultor': n.consultor, 'Cidade': n.cidade, 'Bairro': n.bairro, 'Endereço': n.rua, 'Tipo de vistoria': n.tipo, 'Tipo de nota': n.desc, 'Cliente': n.nome_cliente || n.cliente, 'Instalação': n.instalacao || n.local,
        'Data da programação': n.a.programacao || null, 'Situação do inspetor': n.a.situacao || null, 'Observação': n.a.observacao || null, 'Baixada em': n.baixada_em || null }));
      const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Vistorias'); XLSX.writeFile(wb, `Vistorias Grupo A ${visHoje().replace(/-/g, '')}.xlsx`);
    };
  };
  desenhar();
}
function visDetalhe(n) {
  const F = (l, v) => (v ? `<div class="f"><b>${l}:</b> ${esc(v)}</div>` : '');
  const info = F('Tipo de nota', n.desc) + F('Codificação', n.codificacao) + F('Prioridade', n.prioridade) + F('Cliente', n.nome_cliente || n.cliente) + F('Instalação', n.instalacao || n.local)
    + F('Endereço', [n.rua, n.bairro, titulo(n.cidade || '')].filter(Boolean).join(', ')) + F('Carteira', n.carteira) + F('Criada em', n.criada ? dataBR(n.criada) : '')
    + F('Início planejado', n.inicio_planj ? dataBR(n.inicio_planj) : '') + F('Prazo (fim planejado)', dataBR(n.prazo)) + F('Baixada em', n.baixada_em ? dataBR(n.baixada_em) + (n.baixa_auto ? ' (saiu da extração)' : '') : '');
  const a = n.a; const hist = (a.hist || []).slice().reverse().map((h) => `<div>${dataHoraBR(h.em)} · ${esc(h.por || '')} · ${h.programacao ? 'programação ' + dataBR(h.programacao) : 'sem programação'}${h.situacao ? ' · ' + titulo(h.situacao) : ''}${h.obs ? ' · ' + esc(h.obs) : ''}</div>`).join('');
  const box = visEdita(n.base)
    ? `<div class="comp-box"><h4>Acompanhamento · ${esc(n.lider)} e ${esc(n.tecnico)}</h4><form data-c="${esc(n.chave)}">
        <div class="linha2"><label class="small">Data da programação <input type="date" class="input" name="p" value="${esc(a.programacao || '')}"></label>
          <label class="small">Situação do inspetor <select class="input" name="s"><option value="">—</option><option ${a.situacao === 'APROVADO' ? 'selected' : ''} value="APROVADO">Aprovado</option><option ${a.situacao === 'REPROVADO' ? 'selected' : ''} value="REPROVADO">Reprovado</option></select></label></div>
        <textarea class="input" name="o" placeholder="Observação (cliente ausente, pendência do cliente, equipe programada…)" style="margin-top:8px">${esc(a.observacao || '')}</textarea>
        <div class="ferr" style="margin:8px 0 0"><button class="btn btn-primario btn-mini" type="submit">${ic('device-floppy')} Salvar</button><span class="small muted">${a.em ? 'Última alteração ' + dataHoraBR(a.em) : ''}</span></div></form>
        ${hist ? `<div class="hist"><b>Histórico</b>${hist}</div>` : ''}</div>`
    : `<div class="comp-box"><h4>Acompanhamento · ${esc(n.lider)}</h4><div>Programação: ${progTag(n)}</div>${a.situacao ? `<div style="margin-top:6px">Inspetor: ${titulo(a.situacao)}</div>` : ''}${a.observacao ? `<div style="white-space:pre-wrap;margin-top:6px">${esc(a.observacao)}</div>` : ''}${hist ? `<div class="hist"><b>Histórico</b>${hist}</div>` : ''}</div>`;
  return `<div class="det-grade"><div>${info}</div><div>${box}</div></div>`;
}
async function visSalvar(e, depois) {
  e.preventDefault(); const f = e.target; const b = $('button[type=submit]', f); b.disabled = true;
  const { data, error } = await sb.rpc('vis_salvar_acomp', { p_chave: f.dataset.c, p_programacao: f.p.value || null, p_situacao: f.s.value || null, p_obs: f.o.value });
  if (error) { b.disabled = false; return toast(erroMsg(error), 'erro'); }
  const l = VIS.linhas.find((x) => x.chave === f.dataset.c); if (l) l.acomp = data;
  visPreparar(); toast('Salvo.'); depois();
}

/* ---------- por período ---------- */
async function visPeriodo(corpo) {
  const desenhar = () => {
    destruirGraficos();
    const T = visFiltrar(VIS.dados, { semSit: true }); const hoje = visHoje();
    const meses = []; { const [a, m] = hoje.split('-').map(Number); for (let i = 11; i >= 0; i--) { const d = new Date(a, m - 1 - i, 1); meses.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')); } }
    const bx = T.filter((n) => !n.aberta && n.baixada_em);
    const noP = meses.map((m) => bx.filter((n) => n.mes_baixa === m && n.sit === 'Baixada no prazo').length);
    const fora = meses.map((m) => bx.filter((n) => n.mes_baixa === m && n.sit === 'Baixada fora do prazo').length);
    const dias30 = []; for (let i = 29; i >= 0; i--) dias30.push(new Date(Date.parse(hoje) - i * 864e5).toISOString().slice(0, 10));
    const porDia = dias30.map((d) => bx.filter((n) => n.baixada_em === d).length);
    const hs = (VIS.hist || []).filter((h) => (!VIS.f.base.length || VIS.f.base.includes(h.base)) && (!VIS.f.regional.length || VIS.f.regional.includes(REGIONAL_DA_BASE[h.base])));
    const dh = [...new Set(hs.map((h) => h.data))].sort(); const soma = (d, k) => hs.filter((h) => h.data === d).reduce((s, h) => s + h[k], 0);
    corpo.innerHTML = visFiltrosHTML(['regional', 'base', 'consultor', 'tipo']) + `
      <div class="grade g2"><div class="card entra"><h3>Vistorias baixadas por mês</h3><div class="cap">No prazo e fora do prazo, últimos 12 meses</div><div class="graf"><canvas id="vp1"></canvas></div></div>
        <div class="card entra"><h3>Vistorias baixadas por dia</h3><div class="cap">Últimos 30 dias</div><div class="graf"><canvas id="vp2"></canvas></div></div></div>
      <div class="card entra" style="margin-top:14px"><h3>Abertas e atrasadas por dia</h3><div class="cap">Uma marca por dia em que a base foi atualizada</div><div class="graf"><canvas id="vp3"></canvas></div></div>`;
    visLigarFiltros(corpo, desenhar);
    barrasEmpilhadas($('#vp1'), meses.map(mesNome), [{ nome: 'Baixada no prazo', cor: VIS_COR['Baixada no prazo'], dados: noP }, { nome: 'Baixada fora do prazo', cor: VIS_COR['Baixada fora do prazo'], dados: fora }]);
    grafico($('#vp2'), { type: 'bar', data: { labels: dias30.map((d) => d.slice(8, 10) + '/' + d.slice(5, 7)), datasets: [{ label: 'Baixadas', data: porDia, backgroundColor: '#0F766E', borderRadius: 4, maxBarThickness: 18 }] },
      options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EDF1F6' }, ticks: { precision: 0 } } } } });
    const lin = (nome, dados, cor) => ({ label: nome, data: dados, borderColor: cor, backgroundColor: cor, tension: 0.3, pointRadius: 4, pointBorderColor: '#fff', pointBorderWidth: 2 });
    grafico($('#vp3'), { type: 'line', data: { labels: dh.map(dataBR), datasets: [lin('Abertas', dh.map((d) => soma(d, 'abertas')), '#123552'), lin('Atrasadas', dh.map((d) => soma(d, 'atrasadas')), '#C0392B'), lin('Sem programação', dh.map((d) => soma(d, 'sem_prog')), '#D9961A')] },
      options: { plugins: { legend: { position: 'bottom' } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EDF1F6' }, ticks: { precision: 0 } } } } });
  };
  desenhar();
}

/* ---------- atualizar base (leitura da planilha no navegador) ---------- */
function visLerPlanilha(wb) {
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome]; if (!ws || !ws['!ref']) continue;
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, blankrows: false, defval: null });
    for (let i = 0; i < Math.min(6, rows.length); i++) {
      const h = (rows[i] || []).map((x) => norm(x));
      if (h.includes('NOTA') && h.some((x) => x.startsWith('GRPCODIGOS'))) return { cab: rows[i], linhas: rows.slice(i + 1), historico: h.includes('STATUS NOTA') || h.includes('OBRAS/MANUT') };
    }
  }
  return null;
}
function visMontar(t) {
  const H = t.cab.map((x) => norm(x));
  const col = (...nomes) => { for (const n of nomes) { const i = H.indexOf(norm(n)); if (i >= 0) return (r) => r[i]; } return () => null; };
  const tx = (v) => (v == null ? '' : String(v).trim());
  const c = { nota: col('Nota'), grp: col('GrpCódigos'), cidade: col('Cidade'), fim: col('Fim planejado'), concl: col('Conclusão desejada'), desc: col('Descrição'),
    medida: col('Texto de grupo de codes para medida', 'Texto grp.med.'), codif: col('Texto code para codificação', 'Texto'), prio: col('TextPrioridade', 'Prioridade5'),
    cliente: col('Cliente'), carteira: col('Carteira de Clientes'), bairro: col('Bairro'), rua: col('Rua'), local: col('Local de instalação', 'Loc.instalação'),
    criada: col('Data de criação', 'Dt.criação'), inicio: col('Data planj.início', 'Início planej.'),
    // base antiga
    polo: col('POLO'), status: col('STATUS NOTA'), baixa: col('DATA DA BAIXA DA MEDIDA'), prog: col('DATA DA PROGRAMAÇÃO'), insp: col('SITUAÇÃO VISTORIA (INSPETOR)'),
    obs: col('OBSERVAÇÃO'), nome: col('NOME DO CLIENTE'), inst: col('INSTALAÇÃO') };
  const mun = VIS.info.municipios || {};
  const r = { itens: [], obras: 0, fora: {}, semMun: 0, porBase: {} };
  for (const l of t.linhas) {
    const nota = tx(c.nota(l)).replace(/\.0$/, ''); const grp = tx(c.grp(l)).toUpperCase();
    if (!nota || !grp) continue;
    if (OBRAS_GRP.includes(grp)) { r.obras++; continue; }
    const cidade = tx(c.cidade(l)).toUpperCase();
    const base = cidade ? mun[norm(cidade)] : null;
    const polo = t.historico ? tx(c.polo(l)) : '';
    if (cidade && !base && !polo) { r.fora[cidade] = (r.fora[cidade] || 0) + 1; continue; }
    if (!cidade && !polo) r.semMun++;
    const bNome = base || (polo ? titulo(polo).replace('Sao Raimundo Nonato', 'São Raimundo Nonato') : 'Sem município');
    r.porBase[bNome] = (r.porBase[bNome] || 0) + 1;
    const dados = { desc: tx(c.desc(l)), medida: tx(c.medida(l)), codificacao: tx(c.codif(l)), prioridade: tx(c.prio(l)), cliente: tx(c.cliente(l)), carteira: tx(c.carteira(l)),
      bairro: tx(c.bairro(l)), rua: tx(c.rua(l)), local: tx(c.local(l)), criada: lerData(c.criada(l)), inicio_planj: lerData(c.inicio(l)) };
    const it = { chave: nota + grp, nota, grp, cidade, prazo: lerData(c.fim(l)) || lerData(c.concl(l)), dados };
    if (t.historico) {
      it.base = polo; dados.nome_cliente = tx(c.nome(l)); dados.instalacao = tx(c.inst(l)).replace(/\.0$/, '');
      it.aberta = norm(c.status(l)) !== 'MEDIDA BAIXADA'; it.baixada_em = it.aberta ? null : lerData(c.baixa(l));
      it.acomp = { programacao: lerData(c.prog(l)), situacao: tx(c.insp(l)), observacao: tx(c.obs(l)) };
    }
    Object.keys(dados).forEach((k) => { if (!dados[k]) delete dados[k]; });
    r.itens.push(it);
  }
  return r;
}
async function visImportar(corpo) {
  if (!visAdmin()) { location.hash = '#/vis'; return; }
  const uc = VIS.info.ultima_carga;
  corpo.innerHTML = `<div class="grade g21"><div><div class="soltar entra" id="vsoltar">${ic('cloud-upload')}<h3 style="margin:8px 0 4px;color:var(--navy)">Arraste aqui a extração das vistorias</h3>
      <div>A planilha do SAP como ela vem, sem tratar (.xlsx)</div><div class="small muted" style="margin-top:10px">Também aceita a base antiga (BASE_VISTORIAS_2), para trazer o histórico uma única vez.</div></div>
      <input type="file" id="varq" accept=".xlsx,.xls,.XLSX" hidden><div id="vprev" style="margin-top:14px"></div></div>
    <div class="card entra"><h3>O que o site faz sozinho</h3><div class="cap">O que antes era feito à mão no Excel</div>
      <div class="small" style="line-height:1.9">${ic('circle-check', 'style="color:var(--ok)"')} Descobre a base pelo município (a mesma tabela das Reclamações)<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Fica só com as Regionais Picos e Floriano<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Separa Obras (INTEREDE e VISLNEXP) e fica só com a Manutenção<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Líder, técnico e consultor de cada vistoria<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} A vistoria que sumiu da extração foi baixada<br>
      ${ic('circle-check', 'style="color:var(--ok)"')} Nota sem município vai para Configurar, para você escolher a base</div>
      <h3 style="margin-top:16px">Última carga</h3><div class="small">${uc ? `${dataHoraBR(uc.feita_em)} · ${esc(uc.arquivo || '')}<br>${fmtN(uc.linhas)} vistorias da Manutenção · ${fmtN(uc.novas)} novas · ${fmtN(uc.baixadas)} baixadas` : '<span class="muted">Nenhuma ainda.</span>'}</div></div></div>`;
  const z = $('#vsoltar'); const inp = $('#varq');
  z.onclick = () => inp.click();
  ['dragenter', 'dragover'].forEach((ev) => z.addEventListener(ev, (e) => { e.preventDefault(); z.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((ev) => z.addEventListener(ev, (e) => { e.preventDefault(); z.classList.remove('sobre'); }));
  z.addEventListener('drop', (e) => { if (e.dataTransfer.files[0]) previa(e.dataTransfer.files[0]); });
  inp.onchange = () => { if (inp.files[0]) previa(inp.files[0]); inp.value = ''; };
  async function previa(arq) {
    const box = $('#vprev'); box.innerHTML = '<div class="card"><div class="spinner" style="margin:auto"></div></div>';
    let t;
    try { t = visLerPlanilha(XLSX.read(await arq.arrayBuffer(), { type: 'array' })); } catch (e) { box.innerHTML = `<div class="erro-box">Erro ao ler: ${esc(erroMsg(e))}</div>`; return; }
    if (!t) { box.innerHTML = '<div class="erro-box">Não reconheci a planilha (precisa das colunas Nota e GrpCódigos).</div>'; return; }
    const m = visMontar(t);
    const chaves = new Set(m.itens.map((x) => x.chave));
    const abertasHoje = VIS.todas.filter((n) => n.aberta);
    const somem = t.historico ? [] : abertasHoje.filter((n) => !chaves.has(n.chave));
    const novas = m.itens.filter((x) => !VIS.todas.some((n) => n.chave === x.chave)).length;
    const suspeito = somem.length > 10 && somem.length > abertasHoje.length * 0.4;
    const fora = Object.entries(m.fora).sort((a, b) => b[1] - a[1]);
    box.innerHTML = `<div class="card entra"><h3>${ic('file-spreadsheet')} Conferência · ${esc(arq.name)}</h3>
      <div class="small muted" style="margin-bottom:8px">${t.historico ? 'Base antiga: entra como histórico (abertas e baixadas), com a programação, a situação do inspetor e a observação.' : 'Extração do dia: traz só as vistorias abertas.'}</div>
      <div class="passos"><div><b>${fmtN(m.itens.length)}</b>da Manutenção nas nossas bases</div><div><b>${fmtN(novas)}</b>novas</div><div><b>${fmtN(m.obras)}</b>de Obras (ficam fora)</div><div><b>${fmtN(fora.reduce((s, x) => s + x[1], 0))}</b>de outras regionais</div></div>
      <div class="small" style="margin:8px 0">${BASES.concat('Sem município').filter((b) => m.porBase[b]).map((b) => `<span class="tag ${b === 'Sem município' ? 't-warn' : 't-gray'}" style="margin:2px">${esc(b)}: ${m.porBase[b]}</span>`).join('')}</div>
      ${fora.length ? `<details class="small muted"><summary>Cidades de fora das Regionais Picos e Floriano (${fora.length})</summary>${fora.map(([cid, q]) => `${esc(titulo(cid))} (${q})`).join(', ')}</details>` : ''}
      ${m.semMun ? `<div class="small" style="color:var(--warn);margin-top:6px">${fmtN(m.semMun)} sem município: depois da carga, escolha a base delas em Configurar.</div>` : ''}
      ${somem.length ? `<label class="check" style="margin-top:10px"><input type="checkbox" id="vbaixar" ${suspeito ? '' : 'checked'}> Baixar as <b>${fmtN(somem.length)}</b> abertas que não vieram nesta extração (data da baixa = último dia útil)</label>
        ${suspeito ? '<div class="small" style="color:var(--bad)">São muitas: confira se a extração veio completa antes de marcar.</div>' : ''}` : ''}
      <div id="vprog" class="small muted" style="margin-top:10px"></div>
      <div class="ferr" style="justify-content:flex-end;margin:10px 0 0"><button class="btn" id="vcanc">Cancelar</button><button class="btn btn-primario" id="vsubir">${ic('cloud-upload')} Subir</button></div></div>`;
    $('#vcanc').onclick = () => { box.innerHTML = ''; };
    $('#vsubir').onclick = async (ev) => {
      ev.currentTarget.disabled = true; const prog = $('#vprog');
      try {
        const ini = await sb.rpc('vis_carga_inicio', { p_arquivo: arq.name }); if (ini.error) throw ini.error;
        for (let i = 0; i < m.itens.length; i += 300) {
          prog.textContent = `Enviando ${fmtN(Math.min(i + 300, m.itens.length))} de ${fmtN(m.itens.length)}…`;
          const r = await sb.rpc('vis_carga_lote', { p_carga: ini.data, p_linhas: m.itens.slice(i, i + 300) }); if (r.error) throw r.error;
        }
        const fim = await sb.rpc('vis_carga_fim', { p_carga: ini.data, p_linhas: m.itens.length, p_extracao: !t.historico, p_baixar: !!$('#vbaixar')?.checked }); if (fim.error) throw fim.error;
        box.innerHTML = `<div class="ok-box entra" style="font-size:14px">${ic('circle-check')} Base atualizada: ${fmtN(m.itens.length)} vistorias, ${fmtN(fim.data.novas)} novas, ${fmtN(fim.data.baixadas)} baixadas.</div>`;
        await visCarregar(true);
      } catch (e) { prog.innerHTML = `<div class="erro-box">${esc(erroMsg(e))}</div>`; $('#vsubir').disabled = false; }
    };
  }
}

/* ---------- configurar ---------- */
async function visConfig(corpo) {
  if (!visAdmin()) { location.hash = '#/vis'; return; }
  const P = VIS.info.pessoas || {}; const C = VIS.info.consultores || {};
  const usados = [...new Set(VIS.todas.map((n) => String(n.carteira || '').trim().toUpperCase()).filter(Boolean))];
  const codigos = [...new Set([...Object.keys(C), ...usados])].sort();
  corpo.innerHTML = `${VIS.semBase.length ? `<div class="card entra" style="border-left:4px solid var(--gold);margin-bottom:14px"><h3>${ic('map-pin-question')} Vistorias sem município (${VIS.semBase.length})</h3>
      <div class="cap">Consulte a nota no SAP e escolha a base, ou marque que não é da Manutenção Sul. A escolha fica guardada nas próximas cargas.</div>
      ${VIS.semBase.map((n) => `<div class="ferr" data-sb="${esc(n.chave)}" style="margin-bottom:6px;flex-wrap:wrap"><span style="flex:1;min-width:260px"><b>Nota ${esc(n.nota)}</b> <span class="small muted">· ${esc(n.tipo)} · ${esc(n.bairro || '')} ${esc(n.rua || '')} · carteira ${esc(n.carteira || '—')}</span></span>
        <select class="input" style="max-width:220px"><option value="">Escolha a base…</option>${BASES.map((b) => `<option>${esc(b)}</option>`).join('')}<option value="__fora">Não é nossa</option></select></div>`).join('')}
      <button class="btn btn-primario" id="vsb">${ic('device-floppy')} Salvar</button></div>` : ''}
    <div class="grade g2"><div class="card entra"><h3>Líder e técnico auxiliar por base</h3><div class="cap">Aparecem nos gráficos, no ranking e na cobrança. WhatsApp com DDD.</div>
      ${BASES.map((b) => { const p = P[b] || {}; return `<div data-pb="${esc(b)}" style="border-bottom:1px solid var(--line-2);padding:8px 0"><b>${esc(b)}</b> <span class="small muted">· Regional ${esc(REGIONAL_DA_BASE[b])}</span>
        <div class="linha2" style="margin-top:6px"><input class="input" data-c="lider" value="${esc(p.lider || '')}" placeholder="Líder"><input class="input" data-c="tecnico" value="${esc(p.tecnico || '')}" placeholder="Técnico auxiliar"></div>
        <input class="input" data-c="whats" value="${esc(p.whats || '')}" placeholder="WhatsApp do líder (89 99999-0000)" style="margin-top:6px"></div>`; }).join('')}
      <button class="btn btn-primario" id="vsp" style="margin-top:12px">${ic('device-floppy')} Salvar</button></div>
    <div class="card entra"><h3>Consultores</h3><div class="cap">Código da coluna "Carteira de Clientes" → nome do consultor. Sem carteira = Identificar. Apague o nome para tirar.</div>
      ${codigos.map((k) => `<div class="linha2" data-cc="${esc(k)}" style="margin-bottom:6px"><input class="input" value="${esc(k)}" disabled><input class="input" value="${esc(C[k] || '')}" placeholder="${usados.includes(k) && !C[k] ? 'Código novo: quem é?' : 'Nome do consultor'}"></div>`).join('')}
      <div class="linha2" data-cc="" style="margin-bottom:6px"><input class="input" placeholder="Código novo"><input class="input" placeholder="Nome"></div>
      <button class="btn btn-primario" id="vsc" style="margin-top:6px">${ic('device-floppy')} Salvar</button></div></div>`;
  const sb1 = $('#vsb'); if (sb1) sb1.onclick = async () => {
    let n = 0;
    for (const d of $$('[data-sb]', corpo)) {
      const v = $('select', d).value; if (!v) continue;
      const { error } = await sb.rpc('vis_definir_base', { p_chave: d.dataset.sb, p_base: v === '__fora' ? null : v, p_fora: v === '__fora' }); if (error) return toast(erroMsg(error), 'erro'); n++;
    }
    toast(`${n} vistoria${n === 1 ? '' : 's'} atualizada${n === 1 ? '' : 's'}.`); await visCarregar(true); rotear();
  };
  $('#vsp').onclick = async () => {
    for (const d of $$('[data-pb]', corpo)) {
      const v = (c) => $(`[data-c="${c}"]`, d).value;
      const { error } = await sb.rpc('vis_salvar_pessoa', { p_base: d.dataset.pb, p_lider: v('lider'), p_tecnico: v('tecnico'), p_whats: v('whats') }); if (error) return toast(erroMsg(error), 'erro');
    }
    toast('Salvo.'); await visCarregar(true); rotear();
  };
  $('#vsc').onclick = async () => {
    for (const d of $$('[data-cc]', corpo)) {
      const [a, b] = $$('input', d); const cod = a.value.trim(); if (!cod) continue;
      if (!b.value.trim() && !C[cod.toUpperCase()]) continue;
      const { error } = await sb.rpc('vis_salvar_consultor', { p_codigo: cod, p_nome: b.value }); if (error) return toast(erroMsg(error), 'erro');
    }
    toast('Consultores salvos.'); await visCarregar(true); rotear();
  };
}
