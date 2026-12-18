/* =====================================================================
   Telas com abas que juntam páginas, para o menu ficar curto:
   · Para aprovar  (Rotina: abonos, ausências, correções · BH: folgas, ausências)
   · Meus pedidos  (Rotina: abono, ausência, correção)
   · Desempenho    (dashboard, relatórios e, para quem só preenche, evidências)
   · Auditoria     (auditoria e evidências, para o gestor)
   ===================================================================== */
'use strict';

const stHub = {};
async function hubPagina(alvo, id, cfg) {
  const { titulo, sub = '', abas, topo = '', ligar } = cfg;
  const vis = abas.filter((a) => a.mostra !== false);
  if (!vis.length) { alvo.innerHTML = `<div class="card">${vazio('Nada por aqui.', 'check')}</div>`; return; }
  const st = (stHub[id] ||= {});
  const q = location.hash.split('?')[1];
  if (q) { if (vis.some((a) => a.k === q)) st.aba = q; history.replaceState(null, '', `#/${id}`); }
  if (!vis.some((a) => a.k === st.aba)) st.aba = vis[0].k;
  const rerender = () => hubPagina(alvo, id, cfg);
  alvo.innerHTML = `<div class="pagina-cab"><div><h1>${titulo}</h1>${sub ? `<p>${sub}</p>` : ''}</div></div>${topo}
    ${vis.length > 1 ? `<div class="abas hub-abas">${vis.map((a) => `<button data-k="${a.k}" class="${a.k === st.aba ? 'ativo' : ''}">${esc(a.rot)}<span class="nav-badge oculto" data-n="${a.k}"></span></button>`).join('')}</div>` : ''}
    <div class="aba-corpo" id="hub-corpo"></div>`;
  alvo.querySelectorAll('.hub-abas button').forEach((b) => { b.onclick = () => { st.aba = b.dataset.k; if (typeof destruirGraficos === 'function') destruirGraficos(); rerender(); }; });
  vis.forEach((a) => a.cont && a.cont().then((n) => {
    const el = alvo.querySelector(`[data-n="${a.k}"]`); if (el && n) { el.textContent = n; el.classList.remove('oculto'); }
  }).catch(() => {}));
  ligar?.(alvo, { st, rerender });
  await vis.find((a) => a.k === st.aba).render(alvo.querySelector('#hub-corpo'), rerender);
}

/* ---------- Para aprovar ---------- */
Paginas.aprovar = (alvo) => hubPagina(alvo, 'aprovar', {
  titulo: 'Para aprovar',
  sub: temRotina() ? 'Tudo o que espera a sua decisão na rotina. Daqui você também lança ausência e abono para a equipe.'
    : 'Pedidos de folga e de ausência da equipe. Daqui você também lança ausência para alguém.',
  abas: temRotina() ? [
    { k: 'abonos', rot: 'Abonos', cont: contarAbonosPendentes, render: (el) => aboPagina(el, 'equipe') },
    { k: 'ausencias', rot: 'Ausências', cont: contarAusenciasPendentes, render: (el) => ausPagina(el, 'equipe') },
    { k: 'correcoes', rot: 'Correções', cont: contarCorrecoes, render: (el) => { stAud.aud = 'correcao'; return Paginas.auditoria(el); } },
  ] : [
    { k: 'folgas', rot: 'Folgas', cont: contarPedidosFolga, mostra: bhDecide(), render: (el) => Paginas['bh-aprovacoes'](el) },
    { k: 'ausencias', rot: 'Ausências', cont: contarAusenciasPendentes, render: (el) => ausPagina(el, 'equipe') },
  ],
});

/* ---------- Meus pedidos (Rotina) ---------- */
Paginas.pedidos = (alvo) => hubPagina(alvo, 'pedidos', {
  titulo: 'Meus pedidos',
  sub: 'Abono, ausência e correção de apontamento. Escolha o que aconteceu que o sistema leva para o pedido certo.',
  topo: `<div class="ped-esc">
    <button type="button" data-esc="ausencias">${ic('ausencia')}<div><b>Fiquei doente, vou a um treinamento ou vou tirar férias</b><span>Pedir ausência · vale também no Banco de Horas</span></div></button>
    <button type="button" data-esc="abonos">${ic('abono')}<div><b>Um problema de trabalho não me deixou cumprir a rotina num dia</b><span>Pedir abono do dia</span></div></button>
    <button type="button" data-esc="correcoes">${ic('auditoria')}<div><b>Uma atividade minha foi rejeitada na auditoria</b><span>Pedir correção do apontamento</span></div></button>
  </div>`,
  ligar: (alvo, { st, rerender }) => {
    alvo.querySelectorAll('[data-esc]').forEach((b) => { b.onclick = () => {
      const k = b.dataset.esc; st.aba = k;
      if (k === 'ausencias') ausFormulario({ lancar: false, aoSalvar: rerender });
      else if (k === 'abonos') aboPedir(null, rerender);
      rerender();
    }; });
  },
  abas: [
    { k: 'abonos', rot: 'Abonos', render: (el) => aboPagina(el, 'minhas') },
    { k: 'ausencias', rot: 'Ausências', render: (el) => ausPagina(el, 'minhas') },
    { k: 'correcoes', rot: 'Correções', render: (el) => minhasCorrecoes(el) },
  ],
});

// atividades minhas rejeitadas (e as correções pedidas) dos últimos 45 dias
async function minhasCorrecoes(el) {
  carregando(el);
  const desde = addDias(hojeSP(), -45);
  const cols = 'id,data,atividade_id,auditoria,auditoria_motivo,auditado_em,correcao_status,correcao_texto,correcao_resposta';
  const [r1, r2] = await Promise.all([
    sb.from('rotina_registros').select(cols).eq('usuario_id', App.eu.id).gte('data', desde).eq('auditoria', 'rejeitado'),
    sb.from('rotina_registros').select(cols).eq('usuario_id', App.eu.id).gte('data', desde).not('correcao_status', 'is', null),
  ]);
  if (r1.error) throw r1.error;
  const porId = new Map([...(r1.data || []), ...(r2.data || [])].map((x) => [x.id, x]));
  const lista = [...porId.values()].sort((a, b) => b.data.localeCompare(a.data));
  const hoje = hojeSP();
  const situ = (x) => {
    if (x.correcao_status === 'pendente') return '<span class="selo aus-pend">Correção aguardando</span>';
    if (x.correcao_status === 'aceita') return '<span class="selo aus-ok">Correção aceita</span>';
    if (x.correcao_status === 'mantida') return '<span class="selo aus-can">Rejeição mantida</span>';
    const prazo = x.auditado_em ? addDias(x.auditado_em.slice(0, 10), 3) : null;
    return prazo && hoje <= prazo ? `<span class="selo aus-rec">Rejeitada</span><div class="small muted">peça a correção até ${fmtData(prazo)}</div>` : '<span class="selo aus-can">Rejeitada · prazo encerrado</span>';
  };
  const titulo = (id) => App.atividades?.find((a) => a.id === id)?.titulo || 'Atividade';
  el.innerHTML = `<div class="small muted" style="margin:0 0 10px">Atividade rejeitada pode ter a correção pedida até 3 dias depois da rejeição, no próprio dia da rotina: abra o dia, explique e envie. Quem rejeitou decide.</div>
    ${lista.length ? `<div class="card"><div class="tabela-wrap"><table class="tabela tab-aus"><thead><tr><th>Dia</th><th>Atividade</th><th>Motivo da rejeição</th><th>Situação</th><th></th></tr></thead><tbody>
    ${lista.map((x) => `<tr><td class="nowrap"><b>${fmtData(x.data)}</b></td><td>${esc(titulo(x.atividade_id))}</td>
      <td class="small">${esc(x.auditoria_motivo || '')}${x.correcao_resposta ? `<div class="muted">Resposta: ${esc(x.correcao_resposta)}</div>` : ''}</td>
      <td>${situ(x)}</td><td class="r"><button class="btn btn-peq" data-dia="${x.data}">Abrir o dia</button></td></tr>`).join('')}</tbody></table></div></div>`
    : `<div class="card">${vazio('Nenhuma atividade sua foi rejeitada nos últimos 45 dias.', 'check')}</div>`}`;
  el.querySelectorAll('[data-dia]').forEach((b) => { b.onclick = () => { stRot.data = b.dataset.dia; stRot.abertas.clear(); location.hash = '#/rotina'; }; });
}

/* ---------- Desempenho e Auditoria ---------- */
Paginas.desempenho = (alvo) => hubPagina(alvo, 'desempenho', {
  titulo: veOutros() ? 'Desempenho' : 'Meu desempenho',
  abas: [
    { k: 'dashboard', rot: 'Dashboard', render: (el) => Paginas.dashboard(el) },
    { k: 'relatorios', rot: 'Relatórios', render: (el) => Paginas.relatorios(el) },
    { k: 'evidencias', rot: 'Evidências', mostra: !veOutros(), render: (el) => Paginas.evidencias(el) },
  ],
});
Paginas.auditar = (alvo) => hubPagina(alvo, 'auditar', {
  titulo: 'Auditoria',
  abas: [
    { k: 'auditoria', rot: 'Conferir evidências', render: (el) => { if (stAud.aud === 'correcao') stAud.aud = 'aprovado'; return Paginas.auditoria(el); } },
    { k: 'evidencias', rot: 'Todas as evidências', render: (el) => Paginas.evidencias(el) },
  ],
});
