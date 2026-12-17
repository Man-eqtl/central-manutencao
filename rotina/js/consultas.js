/* =====================================================================
   Relatórios (com o Detalhado) e Biblioteca de Evidências
   ===================================================================== */
'use strict';

/* ---------------- Registros ---------------- */
const stReg = { periodo: 'mes', ...periodoPreset('mes'), regional: '', base: '', lider: '', dow: '', sit: '', busca: '', limite: 200 };
const GRUPOS_SIT = [
  { k: 'concluido', rot: 'Concluído', s: ['concluido'] },
  { k: 'nao_concluido', rot: 'Não concluído', s: ['nao_concluido'] },
  { k: 'nao_registrado', rot: 'Não registrado', s: ['nao_registrado'] },
  { k: 'sem_evidencia', rot: 'Sem evidência', s: ['sem_evidencia'] },
  { k: 'rejeitado', rot: 'Rejeitado', s: ['rejeitado'] },
  { k: 'na', rot: 'N/A', s: ['na'] },
  { k: 'aberto', rot: 'Em aberto (hoje)', s: ['pendente', 'em_andamento'] },
];

// Detalhado: o histórico linha por linha (aba dentro de Relatórios)
Paginas.registros = async (alvo, { embutido = false } = {}) => {
  const st = stReg;
  alvo.innerHTML = `
    ${embutido ? '' : `<div class="pagina-cab"><div><h1>Detalhado</h1><p>Histórico de todas as atividades previstas e do que foi registrado</p></div></div>`}
    <div class="card"><div class="filtros" id="rg-filtros"></div></div>
    <div id="rg-corpo"></div>`;
  const filtros = alvo.querySelector('#rg-filtros'); const corpo = alvo.querySelector('#rg-corpo');
  let todas = [];
  const filtradas = () => {
    const g = GRUPOS_SIT.find((x) => x.k === st.sit);
    const b = st.busca.trim().toLowerCase();
    return aplicaEscopo(todas, st).filter((r) => (!st.dow || r.dia_semana === Number(st.dow)) && (!g || g.s.includes(r.situacao))
      && (!b || `${r.titulo} ${r.nome} ${r.observacao || ''}`.toLowerCase().includes(b)));
  };
  const desenhaFiltros = () => {
    filtros.innerHTML = periodoHTML(st) + filtrosEscopoHTML(st) + `
      <div class="campo"><label>Dia da semana</label><select class="input" data-f="dow"><option value="">Todos</option>${[1, 2, 3, 4, 5].map((w) => `<option value="${w}" ${st.dow === String(w) ? 'selected' : ''}>${DIAS[w]}</option>`).join('')}</select></div>
      <div class="campo largo"><label>Buscar</label><input class="input" data-busca placeholder="Atividade, pessoa ou observação" value="${esc(st.busca)}"></div>
      <div class="acoes-filtro"><button class="btn btn-escuro" id="rg-csv">${ic('baixar')} Exportar CSV</button></div>`;
    filtros.querySelector('#rg-csv').onclick = exportarCSV;
    ligarFiltros(filtros, st, async (k) => { desenhaFiltros(); st.limite = 200; if (['periodo', 'de', 'ate'].includes(k)) await buscar(); else desenhar(); });
    const bi = filtros.querySelector('[data-busca]');
    let t; bi.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.busca = bi.value; st.limite = 200; desenhar(); }, 250); };
  };
  const buscar = async () => { carregando(corpo); if (st.de > st.ate) [st.de, st.ate] = [st.ate, st.de]; todas = await previsto(st.de, st.ate); desenhar(); };
  const desenhar = () => {
    const base = aplicaEscopo(todas, st).filter((r) => !st.dow || r.dia_semana === Number(st.dow));
    const cont = GRUPOS_SIT.map((g) => ({ ...g, n: base.filter((r) => g.s.includes(r.situacao)).length }));
    const rows = filtradas().slice().sort((a, b) => b.data.localeCompare(a.data) || a.nome.localeCompare(b.nome) || a.ordem - b.ordem);
    const cls = { concluido: 's-concluido', nao_concluido: 's-nao_concluido', nao_registrado: 's-nao_registrado', sem_evidencia: 's-sem_evidencia', rejeitado: 's-rejeitado', na: 's-na', aberto: 's-pendente' };
    corpo.innerHTML = `
      <div class="contadores">${cont.map((c) => `<div class="contador ${cls[c.k]} ${st.sit === c.k ? 'sel' : ''}" data-sit="${c.k}" title="Filtrar por ${c.rot}"><b>${c.n}</b><span>${c.rot}</span></div>`).join('')}</div>
      ${rows.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Data</th>${veOutros() ? `<th>${rotuloPessoa(st)}</th>` : ''}<th>Atividade</th><th>Situação</th><th>Observação</th><th class="c">Arquivos</th></tr></thead><tbody>
        ${rows.slice(0, st.limite).map((r) => `<tr class="clicavel" data-k="${r.usuario_id}|${r.atividade_id}|${r.data}">
          <td class="nowrap"><b>${fmtData(r.data)}</b><div class="small muted">${DIAS_CURTO[r.dia_semana]}</div></td>
          ${veOutros() ? `<td class="nowrap">${esc(r.nome)}<div class="small muted">${esc(PERFIL_ROT[r.perfil] || '')}${r.base || r.regional ? ' · ' + esc(r.base || r.regional) : ''}</div></td>` : ''}
          <td>${esc(r.titulo)}</td><td>${selo(r.situacao)}${r.correcao_status === 'pendente' ? ' <span class="selo s-correcao">correção em análise</span>' : r.correcao_status === 'aceita' ? ' <span class="selo s-correcao">correção aceita</span>' : r.correcao_status === 'mantida' ? ' <span class="selo s-correcao">rejeição mantida</span>' : ''}</td>
          <td class="small" style="max-width:280px">${esc(r.auditoria === 'rejeitado' ? `Rejeitado: ${r.auditoria_motivo || ''}` : r.observacao || '')}</td>
          <td class="c">${r.evidencias || ''}</td></tr>`).join('')}</tbody></table></div>
        ${rows.length > st.limite ? `<div class="mt" style="text-align:center"><button class="btn" id="rg-mais">Mostrar mais (${rows.length - st.limite} restantes)</button></div>` : ''}`
        : `<div class="card">${vazio('Nenhum registro encontrado com esses filtros.')}</div>`}`;
    corpo.querySelectorAll('[data-sit]').forEach((c) => c.onclick = () => { st.sit = st.sit === c.dataset.sit ? '' : c.dataset.sit; st.limite = 200; desenhar(); });
    const mais = corpo.querySelector('#rg-mais'); if (mais) mais.onclick = () => { st.limite += 300; desenhar(); };
    corpo.querySelectorAll('tr[data-k]').forEach((tr) => tr.onclick = () => {
      const [u, a, d] = tr.dataset.k.split('|');
      detalheRegistro(todas.find((r) => r.usuario_id === u && r.atividade_id === Number(a) && r.data === d));
    });
  };
  function exportarCSV() {
    baixarCSV(`detalhado_${st.de}_${st.ate}.csv`,
      ['Data', 'Dia', 'Pessoa', 'Perfil', 'Regional', 'Base', 'Atividade', 'Tipo', 'Situação', 'Status marcado', 'Observação', 'Evidências', 'Auditoria', 'Motivo rejeição', 'Correção'],
      filtradas().map((r) => [fmtData(r.data), DIAS[r.dia_semana], r.nome, PERFIL_ROT[r.perfil] || r.perfil, r.regional, r.base, r.titulo, r.tipo, SIT[r.situacao]?.rot, r.status, r.observacao, r.evidencias, r.auditoria, r.auditoria_motivo, r.correcao_status || '']));
  }
  desenhaFiltros();
  await buscar();
};

async function detalheRegistro(r) {
  if (!r) return;
  let evs = []; let info = {};
  if (r.registro_id) {
    const [e, i] = await Promise.all([
      sb.from('rotina_evidencias').select('*').eq('registro_id', r.registro_id).order('id'),
      sb.from('rotina_registros').select('auditado_por,auditado_em,correcao_status,correcao_texto,correcao_em,correcao_resposta,correcao_decidido_por,correcao_decidido_em').eq('id', r.registro_id).maybeSingle(),
    ]);
    evs = e.data || []; info = i.data || {};
  }
  const urls = await linksAssinados(evs.filter((e) => ehImagem(e.tipo, e.nome_arquivo) && !e.arquivo_removido).map((e) => e.caminho));
  const m = abrirModal({
    titulo: esc(r.titulo),
    corpo: `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">${selo(r.situacao)}<span class="chip">${DIAS[r.dia_semana]} ${fmtData(r.data)}</span><span class="chip">${esc(r.nome)}</span></div>
      ${r.descricao ? `<div class="descricao">${esc(r.descricao)}</div>` : ''}
      ${blocoCorrecao({ ...r, ...info }, false, 'registro', r.registro_id)}
      <div class="campo"><label>Observação</label><div>${esc(r.observacao || '—')}</div></div>
      <div class="campo"><label>Evidências</label>${evs.length ? `<div class="evid-lista" style="margin-top:0">${evs.map((e) => thumbHTML(e, urls[e.caminho])).join('')}</div>` : '<div class="muted">Nenhum arquivo.</div>'}</div>`,
    rodape: '<button class="btn" data-fechar>Fechar</button>',
  });
  m.querySelectorAll('[data-ver-evid]').forEach((t) => t.onclick = () => { const ev = evs.find((x) => x.id === Number(t.dataset.verEvid)); linksAssinados([ev.caminho]).then((mm) => verEvidencia(ev, mm[ev.caminho])); });
}

/* ---------------- Relatórios ---------------- */
const stRel = { aba: 'geral', periodo: 'mes', ...periodoPreset('mes'), regional: '', base: '', lider: '', ano: hojeSP().slice(0, 4), mes: hojeSP().slice(0, 7) };

function linhaResumo(rotulo, sub, R) {
  const f = faixa(R.aderencia);
  return `<tr><td class="nowrap"><b>${esc(rotulo)}</b>${sub ? `<div class="small muted">${esc(sub)}</div>` : ''}</td>
    <td class="r num">${R.previstas}</td><td class="r num">${R.concluidas}</td><td class="r num">${R.nao_concluido}</td><td class="r num">${R.nao_registrado}</td>
    <td class="r num">${R.sem_evidencia + R.rejeitado}</td><td class="r num">${R.na}</td>
    <td><div class="mini-barra"><div class="trilho"><div style="width:${R.aderencia ?? 0}%;--c:${COR_FAIXA[f]}"></div></div><b style="color:${COR_FAIXA[f]}">${pct(R.aderencia)}</b></div></td></tr>`;
}
const CAB_RESUMO = '<th class="r">Previstas</th><th class="r">Concluídas</th><th class="r">Não concl.</th><th class="r">Não reg.</th><th class="r" title="Sem evidência + rejeitadas na auditoria">Sem evid./Rej.</th><th class="r">N/A</th><th>Aderência</th>';
const csvResumo = (rot, R) => [rot, R.previstas, R.concluidas, R.nao_concluido, R.nao_registrado, R.sem_evidencia, R.rejeitado, R.na, R.aderencia == null ? '' : R.aderencia.toFixed(1).replace('.', ',')];
const CSV_CAB = ['Previstas', 'Concluídas', 'Não concluídas', 'Não registradas', 'Sem evidência', 'Rejeitadas', 'N/A', 'Aderência %'];

Paginas.relatorios = async (alvo) => {
  const st = stRel;
  if (location.hash.includes('?detalhado')) { st.aba = 'detalhado'; history.replaceState(null, '', '#/relatorios'); }
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Relatórios</h1><p>Análise consolidada de desempenho e aderência</p></div></div>
    <div class="abas" id="rl-abas">
      <button data-aba="geral">${ic('relatorio')} Geral</button>
      <button data-aba="anual">${ic('cal')} Mês a mês</button>
      <button data-aba="metas">${ic('alvo')} Metas do mês</button>
      <button data-aba="detalhado">${ic('registros')} Detalhado</button></div>
    <div id="rl-area"><div class="card"><div class="filtros" id="rl-filtros"></div></div>
    <div id="rl-corpo" class="mt"></div></div>`;
  alvo.querySelectorAll('#rl-abas button').forEach((b) => { b.classList.toggle('ativo', b.dataset.aba === st.aba); b.onclick = () => { st.aba = b.dataset.aba; Paginas.relatorios(alvo); }; });
  if (st.aba === 'detalhado') {
    // o mesmo recorte de visão e período da aba Geral
    Object.assign(stReg, { visao: st.visao, regional: st.regional, base: st.base, lider: st.lider });
    return Paginas.registros(alvo.querySelector('#rl-area'), { embutido: true });
  }
  const filtros = alvo.querySelector('#rl-filtros'); const corpo = alvo.querySelector('#rl-corpo');
  let dados = []; let chaveDados = '';

  const anos = []; for (let a = Number(hojeSP().slice(0, 4)); a >= 2026; a--) anos.push(String(a));
  const desenhaFiltros = () => {
    let fp = '';
    if (st.aba === 'geral') fp = periodoHTML(st);
    if (st.aba === 'anual') fp = `<div class="campo"><label>Ano</label><select class="input" data-f="ano">${anos.map((a) => `<option ${a === st.ano ? 'selected' : ''}>${a}</option>`).join('')}</select></div>`;
    if (st.aba === 'metas') fp = `<div class="campo"><label>Mês</label><input type="month" class="input" data-f="mes" value="${st.mes}" max="${hojeSP().slice(0, 7)}"></div>`;
    filtros.innerHTML = fp + filtrosEscopoHTML(st) + `<div class="acoes-filtro"><button class="btn btn-escuro" id="rl-csv">${ic('baixar')} Exportar CSV</button></div>`;
    ligarFiltros(filtros, st, async (k) => { desenhaFiltros(); if (['periodo', 'de', 'ate', 'ano', 'mes'].includes(k)) await buscar(); else desenhar(); });
    filtros.querySelector('#rl-csv').onclick = () => exportar();
  };
  const buscar = async () => {
    carregando(corpo);
    if (st.aba === 'geral') { if (st.de > st.ate) [st.de, st.ate] = [st.ate, st.de]; const k = `p${st.de}${st.ate}`; if (k !== chaveDados) { dados = await previsto(st.de, st.ate); chaveDados = k; } }
    if (st.aba === 'anual') { const k = `a${st.ano}`; if (k !== chaveDados) { dados = await previsto(`${st.ano}-01-01`, `${st.ano}-12-31`); chaveDados = k; } }
    if (st.aba === 'metas') { dados = await metasDoMes(`${st.mes}-01`); chaveDados = ''; }
    desenhar();
  };
  let exportar = () => {};

  const desenhar = () => {
    const rows = aplicaEscopo(dados, st);
    if (st.aba === 'geral') {
      const R = resumo(rows);
      const pessoas = [...new Map(rows.map((r) => [r.usuario_id, r])).values()].sort((a, b) => a.nome.localeCompare(b.nome));
      const ativs = [...new Map(rows.map((r) => [r.atividade_id, r])).values()];
      const porAtiv = ativs.map((a) => ({ a, R: resumo(rows.filter((r) => r.atividade_id === a.atividade_id)) })).sort((x, y) => (x.R.aderencia ?? 101) - (y.R.aderencia ?? 101));
      const dows = [1, 2, 3, 4, 5].map((w) => ({ w, R: resumo(rows.filter((r) => r.dia_semana === w)) }));
      corpo.innerHTML = `
        <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          <div class="kpi"><div class="kpi-rot">Previstas</div><div class="kpi-val">${R.previstas}</div></div>
          <div class="kpi" style="--kpi-cor:#2F9E62"><div class="kpi-rot">Concluídas</div><div class="kpi-val">${R.concluidas}</div></div>
          <div class="kpi" style="--kpi-cor:#D2453D"><div class="kpi-rot">Não cumpridas</div><div class="kpi-val">${R.falhas}</div></div>
          <div class="kpi" style="--kpi-cor:${COR_FAIXA[faixa(R.aderencia)]}"><div class="kpi-rot">Aderência</div><div class="kpi-val">${pct(R.aderencia)}</div></div></div>
        <div class="card mt"><div class="card-tit">Desempenho por ${rotuloPessoa(st).toLowerCase()}</div><div class="card-sub">${fmtData(st.de)} a ${fmtData(st.ate)}</div>
          ${pessoas.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>${rotuloPessoa(st)}</th>${CAB_RESUMO}</tr></thead><tbody>${pessoas.map((p) => linhaResumo(p.nome, p.base || p.regional, resumo(rows.filter((r) => r.usuario_id === p.usuario_id)))).join('')}</tbody></table></div>` : vazio('Sem dados.')}</div>
        <div class="card mt"><div class="card-tit">Desempenho por atividade</div><div class="card-sub">Da menor para a maior aderência</div>
          ${porAtiv.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Atividade</th>${CAB_RESUMO}</tr></thead><tbody>${porAtiv.map((x) => linhaResumo(x.a.titulo, TIPO_ROT[x.a.tipo], x.R)).join('')}</tbody></table></div>` : vazio('Sem dados.')}</div>
        <div class="card mt"><div class="card-tit">Desempenho por dia da semana</div>
          <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Dia</th>${CAB_RESUMO}</tr></thead><tbody>${dows.map((d) => linhaResumo(DIAS[d.w], '', d.R)).join('')}</tbody></table></div></div>`;
      exportar = () => baixarCSV(`relatorio_${st.de}_${st.ate}.csv`, ['Agrupamento', 'Item', ...CSV_CAB], [
        ...pessoas.map((p) => [rotuloPessoa(st), ...csvResumo(p.nome, resumo(rows.filter((r) => r.usuario_id === p.usuario_id)))]),
        ...porAtiv.map((x) => ['Atividade', ...csvResumo(x.a.titulo, x.R)]),
        ...dows.map((d) => ['Dia da semana', ...csvResumo(DIAS[d.w], d.R)]),
        ['Total', ...csvResumo('Geral', R)]]);
    }
    if (st.aba === 'anual') {
      const pessoas = [...new Map(rows.map((r) => [r.usuario_id, r])).values()].sort((a, b) => a.nome.localeCompare(b.nome));
      const meses = [...Array(12).keys()].map((i) => `${st.ano}-${String(i + 1).padStart(2, '0')}`);
      const cel = (rr) => { const R = resumo(rr); const f = faixa(R.aderencia); return R.aderencia == null ? '<td class="c muted">—</td>' : `<td class="c"><span class="selo f-${f}" style="padding:2px 8px" title="${R.okBase} de ${R.base}">${pct(R.aderencia)}</span></td>`; };
      corpo.innerHTML = `<div class="card"><div class="card-tit">Aderência mês a mês · ${st.ano}</div><div class="card-sub">Passe o mouse sobre o valor para ver quantas atividades</div>
        ${pessoas.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>${rotuloPessoa(st)}</th>${MESES_CURTO.map((m) => `<th class="c">${m}</th>`).join('')}<th class="c">Ano</th></tr></thead><tbody>
          ${pessoas.map((p) => { const rp = rows.filter((r) => r.usuario_id === p.usuario_id); return `<tr><td class="nowrap"><b>${esc(p.nome)}</b><div class="small muted">${esc(p.base || p.regional || '')}</div></td>${meses.map((m) => cel(rp.filter((r) => r.data.startsWith(m)))).join('')}${cel(rp)}</tr>`; }).join('')}
          <tr><td><b>Geral</b></td>${meses.map((m) => cel(rows.filter((r) => r.data.startsWith(m)))).join('')}${cel(rows)}</tr></tbody></table></div>` : vazio('Sem dados no ano.')}</div>`;
      exportar = () => baixarCSV(`aderencia_${st.ano}.csv`, [rotuloPessoa(st), 'Base', ...MESES, 'Ano'], pessoas.map((p) => {
        const rp = rows.filter((r) => r.usuario_id === p.usuario_id);
        const v = (rr) => { const a = resumo(rr).aderencia; return a == null ? '' : a.toFixed(1).replace('.', ','); };
        return [p.nome, p.base || p.regional, ...meses.map((m) => v(rp.filter((r) => r.data.startsWith(m)))), v(rp)];
      }));
    }
    if (st.aba === 'metas') {
      const pessoas = [...new Map(rows.map((r) => [r.usuario_id, r])).values()];
      const metas = [...new Map(rows.map((r) => [r.atividade_id, r])).values()];
      const cumpr = (lista) => { const c = lista.filter((m) => m.meta != null); return c.length ? (c.filter((m) => m.realizado >= m.meta).length / c.length) * 100 : null; };
      corpo.innerHTML = `<div class="card"><div class="card-tit">Metas do mês · ${MESES[Number(st.mes.slice(5, 7)) - 1]}/${st.mes.slice(0, 4)}</div><div class="card-sub">Realizado / meta. Conta o que não foi rejeitado e está dentro do prazo (e com evidência, quando obrigatória).</div>
        ${pessoas.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>${rotuloPessoa(st)}</th>${metas.map((m) => `<th class="c">${esc(m.titulo)}</th>`).join('')}<th class="c">Metas batidas</th></tr></thead><tbody>
          ${pessoas.map((p) => { const mp = rows.filter((r) => r.usuario_id === p.usuario_id); const c = cumpr(mp); return `<tr><td class="nowrap"><b>${esc(p.nome)}</b><div class="small muted">${esc(p.base || p.regional || '')}</div></td>
            ${metas.map((mt) => { const m = mp.find((x) => x.atividade_id === mt.atividade_id); if (!m) return '<td></td>'; if (m.meta == null) return '<td class="c small muted">sem meta</td>';
              const ok = m.realizado >= m.meta; return `<td class="c num" style="color:${ok ? '#23794B' : '#B3352E'};font-weight:600" title="${m.lancados} lançados, ${m.rejeitados} rejeitados">${m.realizado}/${m.meta}</td>`; }).join('')}
            <td class="c"><span class="selo f-${faixa(c)}" style="padding:2px 8px">${pct(c)}</span></td></tr>`; }).join('')}</tbody></table></div>` : vazio('Sem metas no mês.')}</div>`;
      exportar = () => baixarCSV(`metas_${st.mes}.csv`, [rotuloPessoa(st), 'Base', 'Meta', 'Realizado', 'Objetivo', 'Lançados', 'Rejeitados'],
        rows.map((m) => [m.nome, m.base || m.regional, m.titulo, m.realizado, m.meta ?? '', m.lancados, m.rejeitados]));
    }
  };
  desenhaFiltros();
  await buscar();
};

/* ---------------- Evidências ---------------- */
const stEv = { periodo: 'mes', ...periodoPreset('mes'), regional: '', base: '', lider: '', atividade: '', origem: '', busca: '', limite: 60 };

Paginas.evidencias = async (alvo) => {
  const st = stEv;
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Biblioteca de Evidências</h1><p>Arquivos e fotos anexados às rotinas e metas · guardados por ${DIAS_GUARDA} dias</p></div></div>
    <div class="kpis" id="ev-kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"></div>
    <div class="card mt"><div class="filtros" id="ev-filtros"></div></div>
    <div id="ev-corpo" class="mt"></div>`;
  const filtros = alvo.querySelector('#ev-filtros'); const corpo = alvo.querySelector('#ev-corpo');
  let todas = [];
  const desenhaFiltros = () => {
    filtros.innerHTML = periodoHTML(st) + filtrosEscopoHTML(st) + `
      <div class="campo largo"><label>Atividade</label><select class="input" data-f="atividade"><option value="">Todas</option>${App.atividades.map((a) => `<option value="${a.id}" ${String(a.id) === st.atividade ? 'selected' : ''}>${esc(a.titulo)}</option>`).join('')}</select></div>
      <div class="campo"><label>Origem</label><select class="input" data-f="origem"><option value="">Rotina e metas</option><option value="rotina" ${st.origem === 'rotina' ? 'selected' : ''}>Rotina do dia</option><option value="meta" ${st.origem === 'meta' ? 'selected' : ''}>Metas do mês</option></select></div>`;
    ligarFiltros(filtros, st, async (k) => { desenhaFiltros(); st.limite = 60; if (['periodo', 'de', 'ate'].includes(k)) await buscar(); else desenhar(); });
  };
  const buscar = async () => {
    carregando(corpo);
    if (st.de > st.ate) [st.de, st.ate] = [st.ate, st.de];
    todas = await buscarTudo(() => sb.from('rotina_v_evidencias').select('*').gte('data', st.de).lte('data', st.ate).order('criado_em', { ascending: false }).order('id'));
    desenhar();
  };
  const desenhar = async () => {
    const lista = aplicaEscopo(todas, st).filter((e) => (!st.atividade || e.atividade_id === Number(st.atividade)) && (!st.origem || e.origem === st.origem));
    const imgs = lista.filter((e) => ehImagem(e.tipo, e.nome_arquivo)).length;
    alvo.querySelector('#ev-kpis').innerHTML = `
      <div class="kpi" style="--kpi-cor:#2B3F55"><div class="kpi-rot">Total de arquivos</div><div class="kpi-val">${lista.length}</div><div class="kpi-det">${fmtBytes(lista.reduce((s, e) => s + (e.tamanho || 0), 0)) || '0 KB'}</div></div>
      <div class="kpi" style="--kpi-cor:#2F9E62"><div class="kpi-rot">Imagens</div><div class="kpi-val">${imgs}</div></div>
      <div class="kpi" style="--kpi-cor:#C8962E"><div class="kpi-rot">Documentos</div><div class="kpi-val">${lista.length - imgs}</div></div>`;
    if (!lista.length) { corpo.innerHTML = `<div class="card">${vazio('Nenhuma evidência no período.', 'evid')}</div>`; return; }
    const pag = lista.slice(0, st.limite);
    const urls = await linksAssinados(pag.filter((e) => ehImagem(e.tipo, e.nome_arquivo) && !e.arquivo_removido).map((e) => e.caminho));
    corpo.innerHTML = `<div class="galeria">${pag.map((e) => `<div class="g-item" data-id="${e.id}">
        <div class="g-img">${e.arquivo_removido ? ic('doc') : ehImagem(e.tipo, e.nome_arquivo) && urls[e.caminho] ? `<img src="${esc(urls[e.caminho])}" loading="lazy" alt="">` : ic('doc')}</div>
        <div class="g-info"><b>${esc(e.atividade)}</b><span>${esc(e.nome)} · ${fmtData(e.data)}</span><span>${e.origem === 'meta' ? 'Meta do mês' : 'Rotina'}${e.auditoria === 'rejeitado' ? ' · <b style="color:#64449A;display:inline">rejeitado</b>' : ''}${e.arquivo_removido ? ' · apagado' : ''}</span></div></div>`).join('')}</div>
      ${lista.length > st.limite ? `<div class="mt" style="text-align:center"><button class="btn" id="ev-mais">Carregar mais (${lista.length - st.limite})</button></div>` : ''}`;
    corpo.querySelectorAll('.g-item').forEach((g) => g.onclick = () => { const e = lista.find((x) => x.id === Number(g.dataset.id)); linksAssinados([e.caminho]).then((m) => verEvidencia(e, m[e.caminho])); });
    const mais = corpo.querySelector('#ev-mais'); if (mais) mais.onclick = () => { st.limite += 60; desenhar(); };
  };
  desenhaFiltros();
  await buscar();
};
