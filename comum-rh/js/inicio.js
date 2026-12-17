/* =====================================================================
   Tela inicial de cada sistema (Rotina ou Banco de Horas) e feriados. Pessoas e acessos ficam na Central de Manutenção.
   ===================================================================== */
'use strict';

/* ---------- Tela inicial ---------- */
function cartaoHTML({ href, externo, icone, titulo, desc, stat, statCls = '' }) {
  return `<a class="lb-cd" href="${esc(href)}" ${externo ? 'target="_blank" rel="noopener"' : ''}>
    <div class="lb-ic">${ic(icone)}</div><div class="lb-tt">${esc(titulo)}</div><div class="lb-ds">${esc(desc)}</div>
    ${stat ? `<span class="lb-st ${statCls}">${esc(stat)}</span>` : ''}
    <div class="lb-ar">${ic(externo ? 'externo' : 'seta_dir')}</div></a>`;
}
function secaoHTML({ cor, icone, titulo, sub, cartoes, id = '' }) {
  return `<section class="lb-sec" ${id ? `id="${id}"` : ''} style="--c:${cor.c};--s:${cor.s};--k:${cor.k}">
    <div class="lb-cab"><div class="lb-ic-g">${ic(icone)}</div><div><h2>${esc(titulo)}</h2><div class="lb-sub">${esc(sub)}</div></div></div>
    <div class="lb-grid">${cartoes.join('')}</div></section>`;
}
// horas em horas e minutos (7,5 → 7h30)
function horasMin(v) {
  const n = Number(v || 0); const t = Math.round(Math.abs(n) * 60); const m = t % 60;
  return `${n < 0 && t > 0 ? '-' : ''}${Math.floor(t / 60)}h${m ? String(m).padStart(2, '0') : ''}`;
}
const COR_BH = { c: '#2F6F9F', s: '#E6EFF6', k: '#24577D' };
const COR_ROT = { c: '#C8962E', s: '#FBF3E2', k: '#8A6416' };
const COR_ADM = { c: '#2B3F55', s: '#E7EDF3', k: '#2B3F55' };
const COR_EXT = { c: '#5E7489', s: '#E7EDF3', k: '#44586C' };

Paginas.inicio = async (alvo) => {
  const h = hojeSP();
  const primeiro = (App.pessoa.nome || '').split(/\s+/)[0];
  let dataExt = new Date(h + 'T12:00:00Z').toLocaleDateString('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  dataExt = dataExt.charAt(0).toUpperCase() + dataExt.slice(1);
  alvo.innerHTML = `<div class="lb">
    <div class="pagina-cab"><div><div class="muted" style="font-size:13px">${esc(dataExt)}</div><h1>Olá, ${esc(primeiro)}</h1><p>${esc(NOME_PORTAL)} · o que está esperando por você e os atalhos do sistema.</p></div></div>
    <div class="lb-pend" id="lb-pend"></div>
    <div id="lb-secoes"></div></div>`;
  const secoes = [];

  // Acompanhamento de Rotina
  let rotHoje = null; let rotMes = null; let pedidos = 0; let bhInfo = null; let correcoes = 0; let pedidosFolga = 0;
  let minhas = null; let novidades = null; let cancelamentos = 0; let ctrlMes = null; let ausPend = 0; let aboPend = 0;
  if (temRotina()) {
    const eu = App.eu; const meu = !!eu.segue_rotina; const equipe = veOutros();
    if (meu) {
      const cs = [];
      cs.push({ href: '#/rotina', icone: 'rotina', titulo: 'Minha rotina', desc: 'Registro das atividades do dia, com evidências', id: 'rot-hoje' });
      if (!equipe) {
        cs.push({ href: '#/dashboard', icone: 'dash', titulo: 'Meu desempenho', desc: 'Sua aderência por dia e atividade', id: 'rot-mes' });
        cs.push({ href: '#/relatorios', icone: 'relatorio', titulo: 'Relatórios', desc: 'Geral, mês a mês, metas e o detalhado linha por linha' });
        cs.push({ href: '#/evidencias', icone: 'evid', titulo: 'Evidências', desc: 'Fotos e arquivos anexados (guardados por 45 dias)' });
      }
      cs.push({ href: equipe ? '#/minhas-ausencias' : '#/ausencias', icone: 'ausencia', titulo: 'Minhas ausências', desc: 'Peça atestado, treinamento ou férias' });
      cs.push({ href: equipe ? '#/meus-abonos' : '#/abonos', icone: 'abono', titulo: 'Meus abonos', desc: 'Dia que não deu para cumprir a rotina por motivo de trabalho', id: 'abo-meu' });
      secoes.push({ chave: 'rot', cor: COR_ROT, icone: 'rotina', titulo: 'Minha rotina', sub: 'O que você preenche todo dia', cs });
    }
    if (equipe) {
      const cs = [];
      if (!meu) cs.push({ href: '#/rotina', icone: 'rotina', titulo: 'Rotina da equipe', desc: 'Registro das atividades do dia, com evidências', id: 'rot-hoje' });
      cs.push({ href: '#/dashboard', icone: 'dash', titulo: 'Dashboard', desc: 'Aderência por pessoa, dia e atividade', id: 'rot-mes' });
      cs.push({ href: '#/relatorios', icone: 'relatorio', titulo: 'Relatórios', desc: 'Geral, mês a mês, metas e o detalhado linha por linha' });
      cs.push({ href: '#/evidencias', icone: 'evid', titulo: 'Evidências', desc: 'Fotos e arquivos anexados (guardados por 45 dias)' });
      cs.push({ href: '#/auditoria', icone: 'auditoria', titulo: 'Auditoria', desc: 'Confere as evidências, rejeita o que não estiver ok e decide as correções', id: 'rot-aud' });
      cs.push({ href: '#/ausencias', icone: 'ausencia', titulo: 'Ausências da equipe', desc: 'Aprove e lance atestado, treinamento e férias', id: 'aus' });
      cs.push({ href: '#/abonos', icone: 'abono', titulo: 'Abonos da equipe', desc: 'Aprove os pedidos de abono de um dia da rotina', id: 'abo' });
      secoes.push({ chave: 'rot-g', cor: COR_ADM, icone: 'dash', titulo: 'Gestão da rotina', sub: 'Acompanhamento e aprovações da equipe', cs });
    }
    if (ehAdmin()) secoes.push({ chave: 'adm', cor: COR_ADM, icone: 'admin', titulo: 'Administração', sub: 'Só administrador', cs: [
      { href: '#/admin', icone: 'admin', titulo: 'Configurar a Rotina', desc: 'Atividades e metas de líderes e controllers' },
    ] });
  }
  // Banco de Horas
  if (temBH()) {
    // em cima, o que é meu (quem também é colaborador do BH); embaixo, a gestão
    if (bhTemCadastro()) {
      const meu = [];
      meu.push({ href: '#/bh-minhas', icone: 'relogio', titulo: 'Minhas horas', desc: 'Seu saldo, suas folgas e os pedidos', id: 'bh-minhas' });
      meu.push({ href: '#/bh-minhas?pedir', icone: 'mais', titulo: 'Pedir folga', desc: 'Escolha o dia e mande para aprovação', id: 'bh-pedir' });
      if (!temRotina()) meu.push({ href: bhColaborador() ? '#/ausencias' : '#/minhas-ausencias', icone: 'ausencia', titulo: 'Minhas ausências', desc: 'Peça atestado, treinamento ou férias' });
      secoes.push({ chave: 'bh-meu', cor: COR_BH, icone: 'relogio', titulo: 'Meu Banco de Horas', sub: 'Suas horas, suas folgas e seus pedidos', cs: meu });
    }
  }
  if (temBH() && !bhColaborador()) {
    const cs = [];
    {
      cs.push({ href: '#/bh', icone: 'dash', titulo: 'Painel do Banco de Horas', desc: 'Saldos, folgas por dia, escala e pontos de atenção', id: 'bh-painel' });
      cs.push({ href: '#/bh?confirmar', icone: 'check', titulo: 'Folgas a confirmar', desc: 'Folgas com data passada: realizada, parcial ou não aconteceu', id: 'bh-confirmar' });
    }
    if (bhDecide()) cs.push({ href: '#/bh-aprovacoes', icone: 'check', titulo: 'Aprovações', desc: 'Pedidos de folga dos colaboradores', id: 'bh-aprov' });
    if (!temRotina()) cs.push({ href: '#/ausencias', icone: 'ausencia', titulo: bhTemCadastro() ? 'Ausências da equipe' : 'Ausências', desc: 'Atestado, treinamento e férias: aprove e lance para a equipe', id: 'aus' });
    secoes.push({ chave: 'bh', cor: COR_ADM, icone: 'dash', titulo: 'Gestão do Banco de Horas', sub: 'Saldos, folgas e aprovações da equipe', cs });
  }
  // Administração (só no Banco de Horas: importar o ponto e os feriados, que valem para os dois sistemas)
  if (temBH() && ehPortalAdmin()) {
    const cs = [];
    if (App.bh.perfil === 'administrador') cs.push({ href: '#/bh-importar', icone: 'baixar', titulo: 'Importar ponto semanal', desc: 'Planilha do ponto (banco 1012): atualiza os saldos', id: 'bh-importar' });
    cs.push({ href: '#/feriados', icone: 'cal', titulo: 'Feriados', desc: 'Nacionais e locais, valem para a Rotina e o Banco de Horas' });
    secoes.push({ chave: 'adm', cor: COR_ADM, icone: 'admin', titulo: 'Administração', sub: 'Só administrador', cs });
  }
  // Outros sistemas (links em js/config.js)
  const links = Array.isArray(CONFIG.LINKS) ? CONFIG.LINKS.filter((l) => l && l.url) : [];
  if (links.length) secoes.push({ chave: 'ext', cor: COR_EXT, icone: 'externo', titulo: 'Outros sistemas', sub: 'Atalhos que abrem em outra aba', cs: links.map((l) => ({ href: l.url, externo: true, icone: 'externo', titulo: l.titulo, desc: l.descricao || '' })) });

  const desenhar = () => {
    alvo.querySelector('#lb-secoes').innerHTML = secoes.map((s) => secaoHTML({ ...s, cartoes: s.cs.map((c) => cartaoHTML(c)) })).join('');
    const pend = [];
    if (rotHoje && App.eu?.segue_rotina) pend.push(`<a class="lb-p ${rotHoje.feitas < rotHoje.total ? 'quente' : ''}" href="#/rotina"><b>${rotHoje.feitas}/${rotHoje.total}</b><div><div class="t">Sua rotina de hoje</div><div class="d">${rotHoje.feitas < rotHoje.total ? 'Fecha às 23:59' : 'Tudo registrado'}</div></div></a>`);
    if (correcoes) pend.push(`<a class="lb-p quente" href="#/auditoria?correcoes"><b>${correcoes}</b><div><div class="t">Correções de apontamento</div><div class="d">Esperando a sua decisão</div></div></a>`);
    if (rotMes && rotMes.aderencia != null && ehGestor()) pend.push(`<a class="lb-p" href="#/dashboard"><b style="color:${COR_FAIXA[faixa(rotMes.aderencia)]}">${pct(rotMes.aderencia)}</b><div><div class="t">Aderência da equipe</div><div class="d">${NOME_ROTINA} · ${MESES[Number(h.slice(5, 7)) - 1].toLowerCase()}</div></div></a>`);
    if (ctrlMes && ctrlMes.aderencia != null) pend.push(`<a class="lb-p" href="#/dashboard"><b style="color:${COR_FAIXA[faixa(ctrlMes.aderencia)]}">${pct(ctrlMes.aderencia)}</b><div><div class="t">${meusControllers().length > 1 ? 'Seus controllers' : 'Seu controller'}</div><div class="d">Aderência em ${MESES[Number(h.slice(5, 7)) - 1].toLowerCase()}</div></div></a>`);
    if (aboPend) pend.push(`<a class="lb-p quente" href="#/abonos"><b>${aboPend}</b><div><div class="t">Abonos para aprovar</div><div class="d">${esc(NOME_ROTINA)}</div></div></a>`);
    if (ausPend) pend.push(`<a class="lb-p quente" href="#/ausencias"><b>${ausPend}</b><div><div class="t">Ausências para aprovar</div><div class="d">Atestado, treinamento, férias</div></div></a>`);
    if (pedidosFolga) pend.push(`<a class="lb-p quente" href="#/bh-aprovacoes"><b>${pedidosFolga}</b><div><div class="t">Pedidos de folga</div><div class="d">Banco de Horas · aguardando aprovação</div></div></a>`);
    if (cancelamentos) pend.push(`<a class="lb-p" href="#/bh-aprovacoes?historico"><b>${cancelamentos}</b><div><div class="t">Folgas canceladas</div><div class="d">Pelos colaboradores · últimos 7 dias</div></div></a>`);
    if (bhInfo?.pendentes && !bhColaborador()) pend.push(`<a class="lb-p quente" href="#/bh?confirmar"><b>${bhInfo.pendentes}</b><div><div class="t">Folgas a confirmar</div><div class="d">Banco de Horas · data já passou</div></div></a>`);
    if (novidades?.total) pend.push(`<a class="lb-p ${novidades.recusadas ? 'quente' : ''}" href="#/bh-minhas"><b>${novidades.total}</b><div><div class="t">Seus pedidos de folga</div><div class="d">${[novidades.aprovadas && `${novidades.aprovadas} aprovado(s)`, novidades.recusadas && `${novidades.recusadas} recusado(s)`].filter(Boolean).join(' · ')} nos últimos 7 dias</div></div></a>`);
    alvo.querySelector('#lb-pend').innerHTML = pend.join('');
    alvo.querySelector('#lb-pend').classList.toggle('oculto', !pend.length);
  };
  // números dos cartões
  const stat = (chave, id, texto, cls = '') => { const c = secoes.flatMap((s) => s.cs).find((x) => x.id === id); if (c) { c.stat = texto; c.statCls = cls; } };
  desenhar();

  const tarefas = [];
  if (typeof contarAbonosPendentes === 'function') tarefas.push(contarAbonosPendentes().then((n) => { aboPend = n; if (n) stat('rot', 'abo', `${n} para aprovar`, 'quente'); }));
  tarefas.push(contarAusenciasPendentes().then((n) => { ausPend = n; if (n) { stat('rot', 'aus', `${n} para aprovar`, 'quente'); stat('bh', 'aus', `${n} para aprovar`, 'quente'); } }));
  if (temRotina()) {
    if (App.eu.segue_rotina) tarefas.push(previsto(h, h).then((rows) => {
      const meus = rows.filter((r) => r.usuario_id === App.eu.id);
      rotHoje = { total: meus.length, feitas: meus.filter((r) => r.registro_id).length };
      if (meus.length) stat('rot', 'rot-hoje', `Hoje: ${rotHoje.feitas} de ${rotHoje.total}`);
    }));
    if (veOutros()) tarefas.push(contarCorrecoes().then((n) => { correcoes = n; if (n) stat('rot', 'rot-aud', `${n} correção(ões) para decidir`, 'quente'); }));
    if (!ehGestor() && meusControllers().length) tarefas.push(previsto(inicioMes(h), h).then((rows) => {
      const R = resumo(rows.filter((r) => r.perfil === 'controller'));
      if (R.base) ctrlMes = R;
      const eu = resumo(rows.filter((r) => r.usuario_id === App.eu.id));
      if (eu.aderencia != null) stat('rot', 'rot-mes', `${pct(eu.aderencia)} no mês`, `f-${faixa(eu.aderencia)}`);
    }));
    else if (ehGestor()) tarefas.push(previsto(inicioMes(h), h).then((rows) => {
      rotMes = resumo(rows);
      if (!App.eu.segue_rotina) { const hj = rows.filter((r) => r.data === h); if (hj.length) stat('rot', 'rot-hoje', `Hoje: ${hj.filter((r) => r.registro_id).length} de ${hj.length}`); }
      if (rotMes.aderencia != null) stat('rot', 'rot-mes', `${pct(rotMes.aderencia)} no mês`, `f-${faixa(rotMes.aderencia)}`);
    }));
    else tarefas.push(previsto(inicioMes(h), h).then((rows) => {
      const R = resumo(rows.filter((r) => r.usuario_id === App.eu.id));
      if (R.aderencia != null) stat('rot', 'rot-mes', `${pct(R.aderencia)} no mês`, `f-${faixa(R.aderencia)}`);
    }));
  }
  if (bhDecide()) {
    tarefas.push(contarPedidosFolga().then((n) => { pedidosFolga = n; stat('bh', 'bh-aprov', n ? `${n} aguardando` : 'Nada pendente', n ? 'quente' : ''); }));
    const semana = new Date(Date.now() - 7 * 864e5).toISOString();
    tarefas.push(sb.from('folga').select('id', { count: 'exact', head: true }).not('cancelado_por', 'is', null).gte('cancelado_em', semana).not('justificativa', 'like', 'Devolvida%').then(({ count }) => { cancelamentos = count || 0; }));
  }
  if (bhTemCadastro()) {
    tarefas.push(sb.from('v_colaborador').select('saldo_atual,saldo_projetado').eq('id', App.bh.colaborador_id).maybeSingle().then(({ data }) => {
      if (data) stat('bh-meu', 'bh-minhas', `Saldo: ${horasMin(data.saldo_atual)}`, Number(data.saldo_atual) < 0 ? 'f-bad' : '');
    }));
    const semana = new Date(Date.now() - 7 * 864e5).toISOString();
    tarefas.push(sb.from('folga').select('status,decidido_em').eq('colaborador_id', App.bh.colaborador_id).eq('origem', 'pedido').gte('decidido_em', semana).then(({ data }) => {
      const l = data || [];
      novidades = { aprovadas: l.filter((f) => f.status !== 'recusada').length, recusadas: l.filter((f) => f.status === 'recusada').length };
      novidades.total = novidades.aprovadas + novidades.recusadas;
    }));
    tarefas.push(sb.from('folga').select('id', { count: 'exact', head: true }).eq('colaborador_id', App.bh.colaborador_id).eq('status', 'pendente').then(({ count }) => {
      if (count) stat('bh-meu', 'bh-pedir', `${count} aguardando aprovação`);
    }));
  }
  // saldo elevado: quem continua com muitas horas mesmo depois das folgas já programadas
  if (temBH() && !bhColaborador()) tarefas.push(Promise.all([
    sb.from('v_colaborador').select('saldo_projetado,folgas_pendentes').eq('ativo', true),
    sb.from('parametro').select('unidade_id,valor').eq('chave', 'saldo_elevado'),
  ]).then(([{ data }, par]) => {
    if (!data) return;
    const lim = Number((par.data || []).find((x) => x.unidade_id == null)?.valor ?? 20);
    bhInfo = { pessoas: data.length, elevado: data.filter((x) => Number(x.saldo_projetado) >= lim).length, pendentes: data.reduce((s, x) => s + (x.folgas_pendentes || 0), 0) };
    stat('bh', 'bh-painel', `${bhInfo.pessoas} pessoas · ${bhInfo.elevado} com saldo elevado`);
    stat('bh', 'bh-confirmar', bhInfo.pendentes ? `${bhInfo.pendentes} aguardando` : 'Nada pendente', bhInfo.pendentes ? 'quente' : '');
  }));
  if (App.bh?.perfil === 'administrador') tarefas.push(sb.from('importacao').select('data_referencia').eq('status', 'confirmada').order('data_referencia', { ascending: false }).limit(1).then(({ data }) => {
    const d = data?.[0]?.data_referencia;
    if (d) stat('bh', 'bh-importar', `Saldo vigente: ${fmtData(d)}`, (Date.parse(hojeSP()) - Date.parse(d)) / 864e5 > 9 ? 'quente' : '');
  }));
  await Promise.allSettled(tarefas);
  desenhar();
};

/* ---------- Unidades (para os feriados) ---------- */
async function carregarUnidades() {
  const { data, error } = await sb.from('unidade').select('id,nome,tipo,pai_id,ativa').order('id');
  if (error) throw error;
  const porId = new Map(data.map((u) => [u.id, u]));
  // nome com o caminho: "Regional Floriano › Bom Jesus"
  return data.filter((u) => u.ativa !== false).map((u) => {
    const pai = porId.get(u.pai_id);
    return { ...u, rotulo: pai && pai.tipo !== 'gerencia' ? `${pai.nome} › ${u.nome}` : u.nome };
  });
}

/* ---------- Feriados (um calendário para os dois sistemas) ---------- */
Paginas.feriados = async (alvo) => {
  alvo.innerHTML = `<div class="pagina-cab"><div><h1>Feriados</h1><p>Valem para o Banco de Horas e para o Acompanhamento de Rotina. Sem unidade = nacional (todos); com unidade = só ali.</p></div></div><div id="fe-corpo"></div>`;
  const corpo = alvo.querySelector('#fe-corpo');
  carregando(corpo);
  const [unidades, fer] = await Promise.all([carregarUnidades(), sb.from('feriado').select('*').order('data')]);
  if (fer.error) throw fer.error;
  const nomeUn = (id) => unidades.find((u) => u.id === id)?.rotulo || 'Todos (nacional)';
  const h = hojeSP();
  corpo.innerHTML = `<div class="card"><div class="card-tit">Adicionar feriado</div><div class="card-sub">Feriado municipal: escolha a base. Escolhendo uma regional, vale para todas as bases dela.</div>
      <div class="filtros"><div class="campo"><label>Data</label><input type="date" class="input" id="fe-data"></div>
        <div class="campo largo"><label>Nome</label><input class="input" id="fe-nome" placeholder="Ex.: Aniversário da cidade"></div>
        <div class="campo largo"><label>Onde vale</label><select class="input" id="fe-un"><option value="">Todos (nacional)</option>${unidades.filter((u) => u.tipo !== 'gerencia').map((u) => `<option value="${u.id}">${esc(u.rotulo)}</option>`).join('')}</select></div>
        <div class="acoes-filtro"><button class="btn btn-primario" id="fe-ok">${ic('mais')} Adicionar</button></div></div></div>
    <div class="tabela-wrap mt"><table class="tabela"><thead><tr><th>Data</th><th>Dia</th><th>Feriado</th><th>Onde vale</th><th></th></tr></thead><tbody>
    ${fer.data.map((f) => `<tr style="${f.data < h ? 'opacity:.55' : ''}"><td class="nowrap"><b>${fmtData(f.data)}</b></td><td>${DIAS[diaSemana(f.data)]}</td><td>${esc(f.nome)}</td><td>${esc(nomeUn(f.unidade_id))}</td><td class="r nowrap"><button class="icone-btn" data-editar="${f.id}" title="Editar">${ic('lapis')}</button><button class="icone-btn" data-apagar="${f.id}" title="Apagar">${ic('lixo')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhum feriado cadastrado.</td></tr>'}
    </tbody></table></div>`;
  corpo.querySelector('#fe-ok').onclick = async () => {
    const reg = { data: corpo.querySelector('#fe-data').value, nome: corpo.querySelector('#fe-nome').value.trim(), unidade_id: Number(corpo.querySelector('#fe-un').value) || null };
    if (!reg.data || !reg.nome) return toast('Informe data e nome.', 'erro');
    const { error: e } = await sb.from('feriado').insert(reg);
    if (e) return toast(erroMsg(e), 'erro');
    toast('Feriado adicionado.', 'ok'); Paginas.feriados(alvo);
  };
  corpo.querySelectorAll('[data-editar]').forEach((b) => b.onclick = () => {
    const f = fer.data.find((x) => x.id === Number(b.dataset.editar));
    const m = abrirModal({
      titulo: 'Editar feriado',
      corpo: `<div class="linha-campos"><div class="campo"><label>Data</label><input type="date" class="input" id="fx-data" value="${f.data}"></div>
          <div class="campo"><label>Onde vale</label><select class="input" id="fx-un"><option value="">Todos (nacional)</option>${unidades.filter((u) => u.tipo !== 'gerencia').map((u) => `<option value="${u.id}" ${u.id === f.unidade_id ? 'selected' : ''}>${esc(u.rotulo)}</option>`).join('')}</select></div></div>
        <div class="campo"><label>Nome</label><input class="input" id="fx-nome" value="${esc(f.nome)}"></div>
        <div class="small muted">A mudança vale na hora para o Banco de Horas e para o Acompanhamento de Rotina, inclusive nos dias que já passaram.</div>`,
      rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="fx-ok">${ic('check')} Salvar</button>`,
    });
    m.querySelector('#fx-ok').onclick = async (ev) => {
      const reg = { data: m.querySelector('#fx-data').value, nome: m.querySelector('#fx-nome').value.trim(), unidade_id: Number(m.querySelector('#fx-un').value) || null };
      if (!reg.data || !reg.nome) return toast('Informe data e nome.', 'erro');
      ev.target.disabled = true;
      const { data: d, error: e } = await sb.from('feriado').update(reg).eq('id', f.id).select('id');
      if (e || !d?.length) { ev.target.disabled = false; return toast(e ? erroMsg(e) : 'Não foi possível salvar (sem permissão).', 'erro'); }
      fecharModal(); toast('Feriado atualizado.', 'ok'); Paginas.feriados(alvo);
    };
  });
  corpo.querySelectorAll('[data-apagar]').forEach((b) => b.onclick = async () => {
    if (!(await confirmar('Apagar este feriado? Ele deixa de valer nos dois sistemas.', { ok: 'Apagar', perigo: true }))) return;
    const { error: e } = await sb.from('feriado').delete().eq('id', Number(b.dataset.apagar));
    if (e) return toast(erroMsg(e), 'erro');
    Paginas.feriados(alvo);
  });
};
