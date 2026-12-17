/* =====================================================================
   Dashboard
   ===================================================================== */
'use strict';

const stDash = { periodo: 'mes', ...periodoPreset('mes'), regional: '', base: '', lider: '' };

// Linha de referência (80%) desenhada por cima do gráfico de linha
const pluginReferencia = {
  id: 'referencia',
  afterDatasetsDraw(chart, _a, opts) {
    if (opts?.valor == null) return;
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    const py = y.getPixelForValue(opts.valor);
    ctx.save();
    ctx.strokeStyle = '#D2453D'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = '#B3352E'; ctx.font = '600 11px ' + Chart.defaults.font.family;
    ctx.textAlign = 'right'; ctx.fillText(`mínimo ${opts.valor}%`, right - 4, py - 5);
    ctx.restore();
  },
};

function gaugeHTML(v) {
  const f = faixa(v); const cor = COR_FAIXA[f]; const val = v == null ? 0 : Math.max(0, Math.min(100, v));
  return `<svg viewBox="0 0 200 125" role="img" aria-label="Aderência ${pct(v)}">
    <path d="M20 105 A80 80 0 0 1 180 105" pathLength="100" stroke="#E9EDF2" stroke-width="18" fill="none" stroke-linecap="round"/>
    <path d="M20 105 A80 80 0 0 1 180 105" pathLength="100" stroke="${cor}" stroke-width="18" fill="none" stroke-linecap="round" stroke-dasharray="${val} 100"/>
    <text x="100" y="92" text-anchor="middle" font-size="34" font-weight="800" fill="#1E2B38">${pct(v)}</text>
    <text x="100" y="114" text-anchor="middle" font-size="12" fill="#7C8B9A">aderência</text></svg>`;
}

Paginas.dashboard = async (alvo) => {
  const st = stDash;
  if (!veOutros()) st.lider = '';
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Dashboard</h1><p>Disciplina operacional e aderência à rotina</p></div><div id="d-badge"></div></div>
    <div class="card"><div class="filtros" id="d-filtros"></div></div>
    <div id="d-corpo" class="mt"></div>`;
  const filtros = alvo.querySelector('#d-filtros');
  const corpo = alvo.querySelector('#d-corpo');
  let rowsTodas = []; let metas = [];

  const desenhaFiltros = () => {
    filtros.innerHTML = periodoHTML(st) + filtrosEscopoHTML(st);
    ligarFiltros(filtros, st, async (k) => {
      desenhaFiltros();
      if (['periodo', 'de', 'ate'].includes(k)) await buscar(); else desenhar();
    });
  };
  const buscar = async () => {
    carregando(corpo);
    if (st.de > st.ate) [st.de, st.ate] = [st.ate, st.de];
    [rowsTodas, metas] = await Promise.all([previsto(st.de, st.ate), metasDoMes(st.ate)]);
    desenhar();
  };

  const desenhar = () => {
    destruirGraficos();
    const rows = aplicaEscopo(rowsTodas, st);
    const mts = aplicaEscopo(metas, st);
    const R = resumo(rows);
    const f = faixa(R.aderencia);
    alvo.querySelector('#d-badge').innerHTML = `<span class="faixa-badge f-${f}">Aderência ${pct(R.aderencia)} · ${ROT_FAIXA[f]}</span>`;
    if (!rows.length && !mts.length) { corpo.innerHTML = `<div class="card">${vazio('Nenhuma atividade prevista no período escolhido.', 'dash')}</div>`; return; }

    const pessoas = [...new Map(rows.map((r) => [r.usuario_id, r])).values()];
    const umLider = pessoas.length <= 1;
    corpo.innerHTML = `
      <div class="kpis">
        <div class="kpi" style="--kpi-cor:#5E7489"><div class="kpi-rot">Previstas</div><div class="kpi-val">${R.previstas}</div><div class="kpi-det">${R.abertas ? `${R.abertas} em aberto hoje` : 'no período'}</div></div>
        <div class="kpi" style="--kpi-cor:#2F9E62"><div class="kpi-rot">Concluídas</div><div class="kpi-val">${R.concluidas}</div><div class="kpi-det">no período</div></div>
        <div class="kpi" style="--kpi-cor:#D2453D"><div class="kpi-rot">Não cumpridas</div><div class="kpi-val">${R.falhas}</div><div class="kpi-det">${R.nao_registrado} sem registro · ${R.nao_concluido} não concl.</div></div>
        <div class="kpi" style="--kpi-cor:#9AA6B2"><div class="kpi-rot">Não se aplica</div><div class="kpi-val">${R.na}</div><div class="kpi-det">fora da conta</div></div>
        <div class="kpi" style="--kpi-cor:${COR_FAIXA[f]}"><div class="kpi-rot">Aderência</div><div class="kpi-val">${pct(R.aderencia)}</div><div class="kpi-det">${R.okBase} de ${R.base}</div></div>
        <div class="kpi" style="--kpi-cor:#C8962E"><div class="kpi-rot">Evidências</div><div class="kpi-val">${R.evid}</div><div class="kpi-det">arquivos anexados</div></div>
      </div>
      ${R.aderencia != null && R.aderencia < 80 ? `<div class="alerta bad">${ic('alerta')} Aderência abaixo de 80%. Veja abaixo as atividades que mais deixam de ser feitas.</div>` : ''}
      ${R.sem_evidencia + R.rejeitado ? `<div class="alerta warn">${ic('info')} ${R.sem_evidencia} atividade(s) concluída(s) sem evidência e ${R.rejeitado} rejeitada(s) na auditoria contam como não cumpridas.</div>` : ''}

      <div class="grade g3 mt">
        <div class="card"><div class="card-tit">Aderência geral</div><div class="gauge">${gaugeHTML(R.aderencia)}
          <div class="legenda-faixas"><span style="--c:#D2453D">&lt; 80%</span><span style="--c:#D99A1E">80–95%</span><span style="--c:#2F9E62">≥ 95%</span></div></div></div>
        <div class="card"><div class="card-tit">Situação das atividades</div><div class="graf"><canvas id="g-sit"></canvas></div></div>
        <div class="card"><div class="card-tit">Aderência por dia da semana</div><div class="graf"><canvas id="g-dow"></canvas></div></div>
      </div>

      <div class="grade g2 mt">
        <div class="card"><div class="card-tit">Evolução diária da aderência</div><div class="card-sub">Dias úteis já fechados</div><div class="graf"><canvas id="g-evol"></canvas></div></div>
        <div class="card"><div class="card-tit">Mapa ${rotuloPessoa(st).toLowerCase()} × dia</div><div class="card-sub">Aderência de cada pessoa em cada dia (passe o mouse para detalhes)</div><div class="heat-wrap" id="d-heat"></div></div>
      </div>

      <div class="grade g2 mt">
        <div class="card"><div class="card-tit">${umLider ? 'Aderência por atividade' : `Ranking · ${{ lideres: 'líderes', controllers: 'controllers', todos: 'todos', eu: 'todos' }[visaoAtual(st)]}`}</div><div class="card-sub">${umLider ? 'As 10 com menor aderência' : 'Aderência no período'}</div><div class="hbars" id="d-rank"></div></div>
        <div class="card"><div class="card-tit">Atividades que mais deixam de ser feitas</div><div class="card-sub">Quantidade de vezes não cumpridas no período</div><div class="hbars" id="d-pareto"></div></div>
      </div>

      <div class="card mt"><div class="card-tit">Metas do mês · ${MESES[Number(st.ate.slice(5, 7)) - 1]}/${st.ate.slice(0, 4)}</div>
        <div class="card-sub">Lançamentos aprovados e dentro do prazo</div><div id="d-metas"></div></div>`;

    // Situação (rosca)
    const ordemSit = ['concluido', 'nao_concluido', 'nao_registrado', 'sem_evidencia', 'rejeitado', 'em_andamento', 'pendente', 'na'];
    const sits = ordemSit.filter((k) => R[k] > 0);
    grafico(corpo.querySelector('#g-sit'), {
      type: 'doughnut',
      data: { labels: sits.map((k) => SIT[k].rot), datasets: [{ data: sits.map((k) => R[k]), backgroundColor: sits.map((k) => SIT[k].cor), borderColor: '#fff', borderWidth: 2 }] },
      options: {
        cutout: '62%',
        plugins: {
          legend: { position: 'right', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'circle', color: '#4B5B6C',
            generateLabels: (c) => c.data.labels.map((l, i) => ({ text: `${l}  ${c.data.datasets[0].data[i]}`, fillStyle: c.data.datasets[0].backgroundColor[i], strokeStyle: c.data.datasets[0].backgroundColor[i], pointStyle: 'circle', index: i })) } },
          tooltip: { callbacks: { label: (c) => ` ${c.label}: ${c.raw} (${Math.round((c.raw / R.previstas) * 100)}%)` } },
        },
      },
    });

    // Por dia da semana
    const dows = [1, 2, 3, 4, 5].map((w) => resumo(rows.filter((r) => r.dia_semana === w)));
    grafico(corpo.querySelector('#g-dow'), {
      type: 'bar',
      data: { labels: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'], datasets: [{ data: dows.map((d) => d.aderencia == null ? null : Math.round(d.aderencia)), backgroundColor: dows.map((d) => COR_FAIXA[faixa(d.aderencia)]), borderRadius: 4, maxBarThickness: 36 }] },
      options: {
        layout: { padding: { top: 18 } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => { const d = dows[c.dataIndex]; return d.aderencia == null ? ' Sem dados' : ` ${pct(d.aderencia)} · ${d.okBase} de ${d.base}`; } } } },
        scales: { y: { min: 0, max: 100, ticks: { callback: (v) => v + '%', stepSize: 25 }, grid: { color: '#EEF1F4' } }, x: { grid: { display: false } } },
      },
      plugins: [{ id: 'rotulos', afterDatasetsDraw(c) { const { ctx } = c; ctx.save(); ctx.font = '600 11px ' + Chart.defaults.font.family; ctx.fillStyle = '#4B5B6C'; ctx.textAlign = 'center';
        c.getDatasetMeta(0).data.forEach((b, i) => { const v = c.data.datasets[0].data[i]; if (v != null) ctx.fillText(v + '%', b.x, b.y - 6); }); ctx.restore(); } }],
    });

    // Evolução diária
    const hoje = hojeSP();
    const dias = diasUteis(st.de, st.ate).filter((d) => d < hoje || st.de === st.ate);
    const porDia = dias.map((d) => resumo(rows.filter((r) => r.data === d)));
    grafico(corpo.querySelector('#g-evol'), {
      type: 'line',
      data: { labels: dias.map(fmtDataCurta), datasets: [{ data: porDia.map((d) => d.aderencia == null ? null : Math.round(d.aderencia)), borderColor: '#C8962E', backgroundColor: '#C8962E', borderWidth: 2, pointRadius: dias.length > 25 ? 2 : 4, pointHoverRadius: 6, tension: .25, spanGaps: true }] },
      options: {
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, referencia: { valor: 80 }, tooltip: { callbacks: { title: (c) => `${DIAS[diaSemana(dias[c[0].dataIndex])]} ${fmtData(dias[c[0].dataIndex])}`, label: (c) => { const d = porDia[c.dataIndex]; return d.aderencia == null ? ' Sem dados' : ` ${pct(d.aderencia)} · ${d.okBase} de ${d.base}`; } } } },
        scales: { y: { min: 0, max: 100, ticks: { callback: (v) => v + '%', stepSize: 25 }, grid: { color: '#EEF1F4' } }, x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } } },
      },
      plugins: [pluginReferencia],
    });

    // Mapa líder × dia (até os últimos 23 dias úteis)
    const diasHeat = diasUteis(st.de, st.ate).slice(-23);
    corpo.querySelector('#d-heat').innerHTML = pessoas.length ? `<table class="heat"><thead><tr><th class="nome">${rotuloPessoa(st)}</th>${diasHeat.map((d) => `<th title="${DIAS[diaSemana(d)]}">${DIAS_CURTO[diaSemana(d)]}<br>${fmtDataCurta(d)}</th>`).join('')}</tr></thead><tbody>
      ${pessoas.map((p) => `<tr><th class="nome">${esc(p.nome)}</th>${diasHeat.map((d) => {
        const rr = rows.filter((r) => r.usuario_id === p.usuario_id && r.data === d);
        const s = resumo(rr);
        if (!rr.length) return '<td class="h-vazio" title="Sem atividades previstas (fim de semana, feriado ou ausência)">—</td>';
        if (d === hoje) return `<td class="h-aberto" title="Dia em andamento: ${s.concluidas} de ${rr.length} concluídas até agora">hoje</td>`;
        if (s.aderencia == null) return '<td class="h-aberto" title="Só atividades N/A">N/A</td>';
        return `<td class="h-${faixa(s.aderencia)}" title="${esc(p.nome)} · ${fmtData(d)}: ${s.okBase} de ${s.base} concluídas${s.abertas ? ` (${s.abertas} em aberto)` : ''}">${Math.round(s.aderencia)}%</td>`;
      }).join('')}</tr>`).join('')}</tbody></table>${dias.length > 23 ? '<div class="small muted mt-s">Mostrando os últimos 23 dias úteis do período.</div>' : ''}` : vazio('Ninguém no filtro.');

    // Ranking (ou aderência por atividade quando é um líder só)
    const rank = umLider
      ? Object.values(rows.reduce((m, r) => { (m[r.atividade_id] ||= { nome: r.titulo, rows: [] }).rows.push(r); return m; }, {}))
        .map((x) => ({ nome: x.nome, ...resumo(x.rows) })).filter((x) => x.aderencia != null).sort((a, b) => a.aderencia - b.aderencia).slice(0, 10)
      : pessoas.map((p) => ({ nome: p.nome, sub: p.base || p.regional, ...resumo(rows.filter((r) => r.usuario_id === p.usuario_id)) }))
        .sort((a, b) => (b.aderencia ?? -1) - (a.aderencia ?? -1));
    corpo.querySelector('#d-rank').innerHTML = rank.length ? rank.map((x, i) => `
      <div class="hbar-linha" title="${x.okBase} de ${x.base} concluídas">
        <div class="pos ${!umLider && i === 0 ? 'p1' : ''}">${i + 1}</div>
        <div><div class="nome">${esc(x.nome)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div><div class="trilho"><div style="width:${x.aderencia ?? 0}%;--c:${COR_FAIXA[faixa(x.aderencia)]}"></div></div></div>
        <div class="val">${pct(x.aderencia)}</div></div>`).join('') : vazio('Sem dados no período.');

    // Atividades mais não cumpridas
    const falhas = Object.values(rows.filter((r) => FALHAS.includes(r.situacao)).reduce((m, r) => { (m[r.atividade_id] ||= { nome: r.titulo, n: 0 }).n++; return m; }, {}))
      .sort((a, b) => b.n - a.n).slice(0, 8);
    const totFalhas = rows.filter((r) => FALHAS.includes(r.situacao)).length;
    const maxF = falhas[0]?.n || 1; let acum = 0;
    corpo.querySelector('#d-pareto').innerHTML = falhas.length ? falhas.map((x, i) => { acum += x.n; return `
      <div class="hbar-linha" title="${Math.round((acum / totFalhas) * 100)}% de todas as falhas acumuladas até aqui">
        <div class="pos">${i + 1}</div>
        <div><div class="nome">${esc(x.nome)}<small>${Math.round((x.n / totFalhas) * 100)}% das falhas</small></div><div class="trilho"><div style="width:${(x.n / maxF) * 100}%;--c:#D2453D"></div></div></div>
        <div class="val">${x.n}</div></div>`; }).join('') : `<div class="alerta ok" style="margin:0">${ic('check')} Nenhuma atividade deixou de ser cumprida no período.</div>`;

    // Metas do mês
    const metasEl = corpo.querySelector('#d-metas');
    const titulosMeta = [...new Map(mts.map((m) => [m.atividade_id, m.titulo])).entries()];
    const pessoasMeta = [...new Map(mts.map((m) => [m.usuario_id, m])).values()];
    const diaHoje = Number(hoje.slice(8, 10)); const mesAtual = inicioMes(hoje) === inicioMes(st.ate);
    metasEl.innerHTML = mts.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>${rotuloPessoa(st)}</th>${titulosMeta.map(([, t]) => `<th class="c">${esc(t)}</th>`).join('')}</tr></thead><tbody>
      ${pessoasMeta.map((p) => `<tr><td class="nowrap"><b>${esc(p.nome)}</b><div class="small muted">${esc(p.base || p.regional || '')}</div></td>${titulosMeta.map(([aid]) => {
        const m = mts.find((x) => x.usuario_id === p.usuario_id && x.atividade_id === aid);
        if (!m) return '<td></td>';
        if (m.meta == null) return '<td class="c small muted">meta não definida</td>';
        const v = m.meta ? Math.min(100, (m.realizado / m.meta) * 100) : 100;
        const atrasada = m.meta_ate_dia && m.realizado < m.meta && (!mesAtual || diaHoje > m.meta_ate_dia);
        const cor = m.realizado >= m.meta ? COR_FAIXA.ok : atrasada ? COR_FAIXA.bad : '#5E7489';
        return `<td class="c"><div class="meta-cel" title="${m.realizado} válidos de ${m.lancados} lançados${m.rejeitados ? `, ${m.rejeitados} rejeitados` : ''}${m.meta_ate_dia ? ` · prazo: dia ${m.meta_ate_dia}` : ''}"><span class="v">${m.realizado}/${m.meta}</span>${atrasada ? ' <span class="small" style="color:#B3352E">prazo</span>' : ''}<div class="trilho"><div style="width:${v}%;--c:${cor}"></div></div></div></td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>` : vazio('Nenhuma meta mensal para o filtro.');
  };

  desenhaFiltros();
  await buscar();
};
