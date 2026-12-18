/* =====================================================================
   Minha Rotina — registro do dia e metas do mês
   ===================================================================== */
'use strict';

const stRot = { usuario: null, data: null, abertas: new Set() };

const TIPO_ROT = { diaria: 'Diária', semanal: 'Semanal', quinzenal: 'Quinzenal', mensal: 'Mensal' };
const STATUS_BTN = [
  { st: 'concluido', rot: 'Concluído', ic: 'check' },
  { st: 'nao_concluido', rot: 'Não concluído', ic: 'x' },
  { st: 'em_andamento', rot: 'Em andamento', ic: 'relogio' },
  { st: 'na', rot: 'N/A', ic: 'menos' },
];
function classeCard(s) {
  if (s === 'concluido') return 'feito';
  if (FALHAS.includes(s)) return 'ruim';
  if (s === 'na') return 'neutro';
  return 'aberto-hoje';
}

// 'minha': a rotina de hoje de quem preenche; 'equipe': o gestor escolhe a pessoa
Paginas.rotina = (alvo) => rotinaPagina(alvo, App.eu.segue_rotina ? 'minha' : 'equipe');
Paginas.equipe = (alvo) => rotinaPagina(alvo, 'equipe');
async function rotinaPagina(alvo, modo) {
  const hoje = hojeSP();
  const lideres = modo === 'minha' ? [App.eu] : lideresVisiveis().filter((u) => u.id !== App.eu.id);
  if (modo === 'minha') stRot.usuario = App.eu.id;
  else { if (!stRot.equipe || !lideres.some((u) => u.id === stRot.equipe)) stRot.equipe = lideres[0]?.id; stRot.usuario = stRot.equipe; }
  if (!stRot.data || stRot.data > hoje) stRot.data = hoje;
  if (!stRot.usuario) { alvo.innerHTML = `<div class="card">${vazio('Nenhuma pessoa com rotina cadastrada.', 'usuarios')}</div>`; return; }

  const pessoa = () => usuarioPorId(stRot.usuario);
  const ehMinha = () => stRot.usuario === App.eu.id;
  const editavel = () => ehAdmin() || (ehMinha() && stRot.data === hoje);
  const metaEditavel = (dataIso) => ehAdmin() || (ehMinha() && inicioMes(dataIso || hoje) === inicioMes(hoje));

  alvo.innerHTML = `<div class="rotina-col">
    <div class="pagina-cab"><div><h1>${ehMinha() ? 'Rotina de hoje' : 'Rotina da equipe'}</h1><p>${ehMinha() ? 'Registre o cumprimento das atividades do dia' : 'Veja o dia de cada pessoa. Se alguém faltou ou teve um problema no dia, lance a ausência ou o abono por aqui.'}</p></div></div>
    ${modo === 'equipe' ? `<div class="card"><div class="campo"><label>Pessoa</label><select class="input" id="r-lider">${lideres.map((u) => `<option value="${u.id}" ${u.id === stRot.usuario ? 'selected' : ''}>${esc(u.nome)} · ${esc(PERFIL_ROT[u.perfil] || u.perfil)}${u.base ? ' · ' + esc(u.base) : u.regional ? ' · ' + esc(u.regional) : ''}</option>`).join('')}</select></div></div>` : ''}
    <div class="card"><div class="navdata">
      <button class="icone-btn" id="r-ant" title="Dia útil anterior">${ic('esq')}</button>
      <div class="centro"><input type="date" class="input" id="r-data" value="${stRot.data}" max="${hoje}" style="width:auto"><span class="dia-nome" id="r-dia"></span><span id="r-estado"></span></div>
      <button class="icone-btn" id="r-prox" title="Próximo dia útil">${ic('dir')}</button>
    </div></div>
    <div id="r-corpo"></div>
    <div id="r-metas"></div></div>`;

  const corpo = alvo.querySelector('#r-corpo');
  const metasEl = alvo.querySelector('#r-metas');
  const sel = alvo.querySelector('#r-lider');
  if (sel) sel.onchange = () => { stRot.equipe = sel.value; stRot.abertas.clear(); rotinaPagina(alvo, modo); };
  alvo.querySelector('#r-data').onchange = (e) => { if (e.target.value) { stRot.data = e.target.value > hoje ? hoje : e.target.value; stRot.abertas.clear(); carregar(); } };
  const pula = (n) => { let d = addDias(stRot.data, n); while (!ehUtil(d)) d = addDias(d, n); if (d > hoje) return; stRot.data = d; alvo.querySelector('#r-data').value = d; stRot.abertas.clear(); carregar(); };
  alvo.querySelector('#r-ant').onclick = () => pula(-1);
  alvo.querySelector('#r-prox').onclick = () => pula(1);

  // estado de edição por atividade (antes de salvar)
  let rascunho = {};
  let itens = []; let evidPorReg = {}; let urls = {}; let regInfo = {};

  async function carregar() {
    alvo.querySelector('#r-dia').textContent = DIAS[diaSemana(stRot.data)];
    alvo.querySelector('#r-estado').innerHTML = stRot.data === hoje
      ? (editavel() ? '<span class="chip ouro">Aberto até 23:59</span>' : '<span class="chip">Somente leitura</span>')
      : ehAdmin() ? '<span class="chip ouro">Edição como administrador</span>' : '<span class="chip">Dia fechado</span>';
    carregando(corpo);
    rascunho = {};
    const rows = (await previsto(stRot.data, stRot.data)).filter((r) => r.usuario_id === stRot.usuario);
    itens = rows.sort((a, b) => a.ordem - b.ordem || a.atividade_id - b.atividade_id);
    const regIds = itens.map((r) => r.registro_id).filter(Boolean);
    evidPorReg = {}; regInfo = {};
    const comCorrecao = itens.filter((r) => r.auditoria === 'rejeitado' || r.correcao_status).map((r) => r.registro_id);
    if (comCorrecao.length) {
      const { data } = await sb.from('rotina_registros').select('id,auditado_por,auditado_em,correcao_status,correcao_texto,correcao_em,correcao_resposta,correcao_decidido_por,correcao_decidido_em').in('id', comCorrecao);
      (data || []).forEach((x) => { regInfo[x.id] = x; });
    }
    if (regIds.length) {
      const { data, error } = await sb.from('rotina_evidencias').select('*').in('registro_id', regIds).order('id');
      if (error) throw error;
      data.forEach((e) => (evidPorReg[e.registro_id] ||= []).push(e));
      urls = await linksAssinados(data.filter((e) => ehImagem(e.tipo, e.nome_arquivo) && !e.arquivo_removido).map((e) => e.caminho));
    }
    if (!itens.length) {
      corpo.innerHTML = `<div class="card mt">${await motivoSemAtividades()}</div>`;
    } else {
      if (!stRot.abertas.size && editavel()) itens.filter((r) => !r.registro_id).slice(0, 1).forEach((r) => stRot.abertas.add(r.atividade_id));
      desenhar();
    }
    carregarMetas().catch((e) => { console.error(e); metasEl.innerHTML = `<div class="erro-box mt">Erro ao carregar metas: ${esc(erroMsg(e))}</div>`; });
    mostrarAbono().catch((e) => console.warn(e));
  }

  // abono do dia: mostra o pedido (se houver) ou o botão para pedir (só a própria pessoa, hoje ou até 7 dias atrás).
  // Na rotina da equipe, o gestor lança a ausência ou o abono do dia da pessoa por aqui.
  async function mostrarAbono() {
    const d = stRot.data; const est = alvo.querySelector('#r-estado');
    if (modo === 'equipe') {
      est.querySelectorAll('.r-abono-x').forEach((x) => x.remove());
      const p = pessoa();
      est.insertAdjacentHTML('beforeend', `${itens.length && p?.segue_rotina ? ` <button class="btn btn-peq r-abono-x" id="r-abonar">${ic('abono')} Abonar este dia</button>` : ''} <button class="btn btn-peq r-abono-x" id="r-aus">${ic('ausencia')} Lançar ausência</button>`);
      est.querySelector('#r-abonar')?.addEventListener('click', () => aboLancar({ usuarios: [p.id], data: d }, () => rotinaPagina(alvo, modo)));
      est.querySelector('#r-aus')?.addEventListener('click', () => ausFormulario({ lancar: true, preset: { usuario_id: p.id, colaborador_id: p.bh_colaborador_id || null, data: d }, aoSalvar: () => rotinaPagina(alvo, modo) }));
      return;
    }
    if (!ehMinha() || !App.eu.segue_rotina || !itens.length || d < addDias(hoje, -7) || typeof aboPedir !== 'function') return;
    const { data } = await sb.from('rotina_abonos').select('id,status').eq('usuario_id', App.eu.id).eq('data', d).in('status', ['pendente', 'aprovado']);
    if (stRot.data !== d) return;
    const ab = data?.[0];
    est.querySelectorAll('.r-abono-x').forEach((x) => x.remove());
    est.insertAdjacentHTML('beforeend', ab
      ? ` <a class="chip r-abono-x ${ab.status === 'aprovado' ? '' : 'ouro'}" href="#/pedidos?abonos">${ic('abono')}${ab.status === 'aprovado' ? 'Dia abonado' : 'Abono aguardando'}</a>`
      : ` <button class="btn btn-peq r-abono-x" id="r-abono" title="Para motivo de trabalho. Atestado e afastamentos vão em Ausências.">${ic('abono')} Pedir abono deste dia</button>`);
    est.querySelector('#r-abono')?.addEventListener('click', () => aboPedir(d, () => rotinaPagina(alvo, modo)));
  }

  async function motivoSemAtividades() {
    if (!ehUtil(stRot.data)) return vazio('Fim de semana: não há rotina prevista.', 'cal');
    const p = pessoa();
    if (p && stRot.data < p.inicio_rotina) return vazio(`A rotina desta pessoa começa em ${fmtData(p.inicio_rotina)}.`, 'cal');
    const publico = p?.perfil === 'controller' ? 'controller' : 'lider';
    if (!App.atividades.some((a) => a.ativa && a.tipo !== 'mensal' && (a.publico === 'ambos' || (a.publico || 'lider') === publico)))
      return vazio(publico === 'controller' ? 'Nenhuma atividade cadastrada para controllers ainda. Nada conta na aderência enquanto isso.' : 'Nenhuma atividade cadastrada ainda.', 'cal');
    const ehFer = await sb.rpc('portal_eh_feriado', { p_data: stRot.data, p_base: p?.base || null });
    if (ehFer.data === true) {
      const fer = await sb.from('feriado').select('nome').eq('data', stRot.data);
      return vazio(`Feriado: ${fer.data?.[0]?.nome || 'feriado'}. Não há rotina prevista.`, 'cal');
    }
    const aus = await sb.from('rotina_ausencias').select('motivo,observacao').eq('usuario_id', stRot.usuario).lte('data_inicio', stRot.data).gte('data_fim', stRot.data);
    if (aus.data?.length) return vazio(`Ausência registrada: ${aus.data[0].motivo}${aus.data[0].observacao ? ' — ' + aus.data[0].observacao : ''}. O dia não conta.`, 'ausencia');
    return vazio('Nenhuma atividade prevista para este dia.', 'cal');
  }

  function desenhar() {
    const R = resumo(itens);
    const registradas = itens.filter((r) => r.registro_id).length;
    // dia aberto: progresso = concluídas / (previstas - N/A); dia fechado: aderência
    const ader = stRot.data === hoje ? (itens.length - R.na ? (R.concluidas / (itens.length - R.na)) * 100 : null) : R.aderencia;
    const ed = editavel();
    corpo.innerHTML = `
      <div class="card mt"><div class="progresso">
        <div><div class="card-tit">Progresso do dia</div><div class="small muted">${registradas} de ${itens.length} registradas · ${R.concluidas} concluídas${R.na ? ` · ${R.na} N/A` : ''}</div></div>
        <div class="pct" style="color:${stRot.data === hoje ? '#A87A1C' : COR_FAIXA[faixa(ader)]}">${pct(ader)}</div></div>
        <div class="barra-prog"><div style="width:${itens.length ? (registradas / itens.length) * 100 : 0}%"></div></div>
        ${stRot.data !== hoje && R.falhas ? `<div class="small mt-s" style="color:#B3352E">${R.falhas} atividade(s) não cumprida(s) neste dia.</div>` : ''}
      </div>
      ${itens.map((r, i) => cardAtividade(r, i, ed)).join('')}`;
    ligarCards();
  }

  function cardAtividade(r, i, ed) {
    const rz = rascunho[r.atividade_id] || {};
    const status = rz.status ?? r.status;
    const obs = rz.obs ?? r.observacao ?? '';
    const evs = r.registro_id ? evidPorReg[r.registro_id] || [] : [];
    const novos = rz.novos || [];
    const aberta = stRot.abertas.has(r.atividade_id);
    const mudou = rz.status !== undefined || rz.obs !== undefined || novos.length;
    return `<div class="ativ ${classeCard(r.situacao)} ${aberta ? 'aberta' : ''}" data-aid="${r.atividade_id}">
      <div class="ativ-cab" data-toggle>
        <div class="n">${i + 1}.</div>
        <div class="tt"><b>${esc(r.titulo)}</b>
          <div class="meta-linha">${r.horario ? `<span class="chip">${ic('relogio')}${esc(r.horario)}</span>` : ''}<span class="chip">${TIPO_ROT[r.tipo] || r.tipo}</span>${r.evidencia_obrigatoria ? `<span class="chip ouro">${ic('clipe')}evidência</span>` : ''}${evs.length ? `<span class="chip">${evs.length} arquivo(s)</span>` : ''}</div></div>
        ${selo(r.situacao)}
        <div class="seta">${ic('seta')}</div>
      </div>
      <div class="ativ-corpo">
        ${r.descricao ? `<div class="descricao">${esc(r.descricao)}</div>` : ''}
        ${blocoCorrecao({ ...r, ...(regInfo[r.registro_id] || {}) }, ehMinha(), 'registro', r.registro_id)}
        <div class="status-btns">${STATUS_BTN.map((b) => `<button data-st="${b.st}" class="${status === b.st ? 'sel' : ''}" ${ed ? '' : 'disabled'}>${ic(b.ic)}${b.rot}</button>`).join('')}</div>
        ${ed ? `<textarea class="input" data-obs placeholder="Observações (opcional)">${esc(obs)}</textarea>` : obs ? `<div class="descricao" style="background:#fff;border:1px solid var(--border)"><b>Observação:</b> ${esc(obs)}</div>` : ''}
        <div class="evid-box">
          <div class="evid-topo"><div class="rot">${ic('clipe')} Evidências ${r.evidencia_obrigatoria ? '<span class="aviso-obrig">· obrigatória para concluir</span>' : '<span style="text-transform:none;letter-spacing:0;font-weight:500">· opcional</span>'}</div>
            ${ed ? `<div style="display:flex;gap:6px;align-items:center"><span class="small muted">${evs.length + novos.length}/${MAX_ARQ}</span>${botoesAnexo(r.atividade_id)}</div>` : ''}</div>
          ${evs.length || novos.length ? `<div class="small muted mt-s">Os arquivos ficam guardados por ${DIAS_GUARDA} dias.</div><div class="evid-lista">${evs.map((e) => thumbHTML(e, urls[e.caminho], { removivel: ed })).join('')}${thumbsNovos(novos, r.atividade_id)}</div>` : `<div class="small muted mt-s">Nenhum arquivo.</div>`}
        </div>
        ${ed ? `<div class="rodape-ativ"><span class="small muted">${r.registro_id ? 'Registrado' : 'Ainda não registrado'}</span>
          <button class="btn btn-primario" data-salvar ${mudou ? '' : 'disabled'}>${ic('check')} Salvar</button></div>` : ''}
      </div></div>`;
  }

  function redesenharCard(aid) {
    const idx = itens.findIndex((x) => x.atividade_id === aid);
    const el = corpo.querySelector(`.ativ[data-aid="${aid}"]`);
    const tmp = document.createElement('div');
    tmp.innerHTML = cardAtividade(itens[idx], idx, editavel());
    el.replaceWith(tmp.firstElementChild);
    ligarCards();
  }

  function ligarCards() {
    corpo.querySelectorAll('.ativ').forEach((card) => {
      if (card.dataset.ligado) return;
      card.dataset.ligado = '1';
      const aid = Number(card.dataset.aid);
      const item = itens.find((x) => x.atividade_id === aid);
      const rz = () => (rascunho[aid] ||= {});
      card.querySelector('[data-toggle]').onclick = () => { card.classList.toggle('aberta'); card.classList.contains('aberta') ? stRot.abertas.add(aid) : stRot.abertas.delete(aid); };
      card.querySelectorAll('.status-btns button').forEach((b) => b.onclick = () => { rz().status = b.dataset.st; redesenharCard(aid); });
      const ta = card.querySelector('[data-obs]');
      if (ta) ta.oninput = () => { rz().obs = ta.value; card.querySelector('[data-salvar]').disabled = false; };
      card.querySelectorAll('[data-anexo]').forEach((inp) => inp.onchange = () => {
        const novos = rz().novos ||= [];
        const ja = (item.registro_id ? (evidPorReg[item.registro_id] || []).length : 0) + novos.length;
        const arquivos = [...inp.files];
        if (ja + arquivos.length > MAX_ARQ) toast(`Máximo de ${MAX_ARQ} arquivos por atividade.`, 'erro');
        novos.push(...arquivos.slice(0, Math.max(0, MAX_ARQ - ja)));
        if (rz().status === undefined && !item.status) rz().status = 'concluido';
        redesenharCard(aid);
      });
      card.querySelectorAll('[data-tirar-novo]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); const i = Number(b.dataset.tirarNovo.split(':')[1]); rz().novos.splice(i, 1); redesenharCard(aid); });
      card.querySelectorAll('[data-ver-evid]').forEach((t) => t.onclick = (e) => {
        if (e.target.closest('[data-tirar-evid]')) return;
        const ev = (evidPorReg[item.registro_id] || []).find((x) => x.id === Number(t.dataset.verEvid));
        if (ev) linksAssinados([ev.caminho]).then((m) => verEvidencia(ev, m[ev.caminho]));
      });
      card.querySelectorAll('[data-tirar-evid]').forEach((b) => b.onclick = async (e) => {
        e.stopPropagation();
        const ev = (evidPorReg[item.registro_id] || []).find((x) => x.id === Number(b.dataset.tirarEvid));
        if (!ev || !(await confirmar('Remover este arquivo?', { ok: 'Remover', perigo: true }))) return;
        try { await removerEvidencia(ev); toast('Arquivo removido.'); stRot.abertas.add(aid); await carregar(); } catch (err) { toast(erroMsg(err), 'erro'); }
      });
      const bs = card.querySelector('[data-salvar]');
      if (bs) bs.onclick = () => salvar(item, bs);
      const bc = card.querySelector('[data-corrigir]');
      if (bc) bc.onclick = () => modalCorrecao('registro', item.registro_id, stRot.usuario, stRot.data, item.titulo, () => { stRot.abertas.add(aid); carregar(); });
    });
  }

  async function salvar(item, botao) {
    const rz = rascunho[item.atividade_id] || {};
    const status = rz.status ?? item.status;
    const novos = rz.novos || [];
    const existentes = item.registro_id ? (evidPorReg[item.registro_id] || []).length : 0;
    if (!status) return toast('Escolha a situação da atividade (Concluído, Não concluído...).', 'erro');
    if (status === 'concluido' && item.evidencia_obrigatoria && existentes + novos.length === 0) return toast('Esta atividade exige evidência: anexe pelo menos um arquivo ou foto.', 'erro');
    botao.disabled = true; botao.innerHTML = '<span class="spinner pequeno"></span> Salvando...';
    try {
      const obs = (rz.obs ?? item.observacao ?? '').trim() || null;
      const { data: reg, error } = await sb.from('rotina_registros')
        .upsert({ usuario_id: stRot.usuario, atividade_id: item.atividade_id, data: stRot.data, status, observacao: obs }, { onConflict: 'usuario_id,atividade_id,data' })
        .select().single();
      if (error) throw error;
      if (novos.length) await enviarArquivos(novos, stRot.usuario, stRot.data, { registro_id: reg.id });
      novos.forEach((f) => f._url && URL.revokeObjectURL(f._url));
      delete rascunho[item.atividade_id];
      stRot.abertas.delete(item.atividade_id);
      // abre a próxima pendente
      const prox = itens.find((x) => !x.registro_id && x.atividade_id !== item.atividade_id);
      if (prox) stRot.abertas.add(prox.atividade_id);
      toast('Registro salvo.', 'ok');
      await carregar();
    } catch (err) {
      toast(erroMsg(err), 'erro');
      botao.disabled = false; botao.innerHTML = `${ic('check')} Salvar`;
      if (err?.message && !/row-level/.test(err.message)) await carregar();
    }
  }

  /* ----- Metas do mês ----- */
  async function carregarMetas() {
    const mesRef = stRot.data;
    const ini = inicioMes(mesRef); const fim = fimMes(mesRef);
    metasEl.innerHTML = '';
    const [metas, lanc] = await Promise.all([
      metasDoMes(mesRef),
      sb.from('rotina_lancamentos').select('*').eq('usuario_id', stRot.usuario).gte('data', ini).lte('data', fim).order('data'),
    ]);
    if (lanc.error) throw lanc.error;
    const minhas = metas.filter((m) => m.usuario_id === stRot.usuario);
    if (!minhas.length) return;
    const lancs = lanc.data;
    const evMap = {};
    if (lancs.length) {
      const { data } = await sb.from('rotina_evidencias').select('*').in('lancamento_id', lancs.map((l) => l.id));
      (data || []).forEach((e) => (evMap[e.lancamento_id] ||= []).push(e));
    }
    const todasEv = Object.values(evMap).flat();
    const urlsM = await linksAssinados(todasEv.filter((e) => ehImagem(e.tipo, e.nome_arquivo) && !e.arquivo_removido).map((e) => e.caminho));
    const pode = metaEditavel(mesRef);
    const dia = Number(hoje.slice(8, 10)); const mesAtual = ini === inicioMes(hoje);
    metasEl.innerHTML = `<div class="sec-tit">${ic('alvo')} Metas do mês · ${MESES[Number(ini.slice(5, 7)) - 1]}</div>
      <div class="small muted">Cada lançamento soma 1 na meta. Não vale o que for rejeitado na auditoria (nem o que estiver sem evidência, quando ela for obrigatória).</div>
      <div class="metas-grade">${minhas.map((m) => {
        const ls = lancs.filter((l) => l.atividade_id === m.atividade_id);
        const v = m.meta ? Math.min(100, (m.realizado / m.meta) * 100) : m.meta === 0 ? 100 : 0;
        const atrasada = m.meta_ate_dia && m.meta != null && m.realizado < m.meta && (!mesAtual || dia > m.meta_ate_dia);
        const cor = m.meta != null && m.realizado >= m.meta ? COR_FAIXA.ok : atrasada ? COR_FAIXA.bad : '#C8962E';
        return `<div class="meta-card">
          <div class="mc-topo"><div><b>${esc(m.titulo)}</b><div class="small muted">${esc(m.descricao || '')}</div></div>
            <div class="mc-num">${m.realizado}<small> / ${m.meta ?? '?'}</small></div></div>
          <div class="trilho"><div style="width:${v}%;--c:${cor}"></div></div>
          <div class="mc-rodape"><span>${m.meta == null ? 'Meta ainda não definida pelo administrador' : m.meta_ate_dia ? `Prazo: até o dia ${m.meta_ate_dia}${atrasada ? ' · <b style="color:#B3352E">fora do prazo</b>' : ''}` : 'No mês'}</span>
            ${pode ? `<button class="btn btn-peq" data-lancar="${m.atividade_id}">${ic('mais')} Registrar</button>` : ''}</div>
          ${ls.length ? `<div class="lanc-lista">${ls.map((l) => `<div class="lanc">
              <div><b>${fmtDataCurta(l.data)}</b> ${esc(l.descricao || '')} ${l.auditoria === 'rejeitado' ? `<span class="selo s-rejeitado" title="${esc(l.auditoria_motivo || '')}">Rejeitado</span>` : (evMap[l.id] || []).length ? '' : m.evidencia_obrigatoria ? selo('sem_evidencia') : ''}
                ${l.auditoria === 'rejeitado' || l.correcao_status ? blocoCorrecao(l, ehMinha(), 'lancamento', l.id) : ''}</div>
              <div class="lanc-thumbs">${(evMap[l.id] || []).map((e) => thumbHTML(e, urlsM[e.caminho])).join('')}
                ${pode ? `<button class="icone-btn" data-apagar-lanc="${l.id}" title="Apagar lançamento">${ic('lixo')}</button>` : ''}</div></div>`).join('')}</div>` : ''}
        </div>`;
      }).join('')}</div>`;
    metasEl.querySelectorAll('[data-lancar]').forEach((b) => b.onclick = () => modalLancamento(minhas.find((m) => m.atividade_id === Number(b.dataset.lancar))));
    metasEl.querySelectorAll('[data-corrigir]').forEach((b) => b.onclick = () => {
      const l = lancs.find((x) => x.id === Number(b.dataset.corrigir));
      const meta = minhas.find((m) => m.atividade_id === l.atividade_id);
      modalCorrecao('lancamento', l.id, stRot.usuario, l.data, meta?.titulo || '', carregarMetas);
    });
    metasEl.querySelectorAll('[data-ver-evid]').forEach((t) => t.onclick = () => { const ev = todasEv.find((x) => x.id === Number(t.dataset.verEvid)); if (ev) linksAssinados([ev.caminho]).then((mm) => verEvidencia(ev, mm[ev.caminho])); });
    metasEl.querySelectorAll('[data-apagar-lanc]').forEach((b) => b.onclick = async () => {
      if (!(await confirmar('Apagar este lançamento e os arquivos dele?', { ok: 'Apagar', perigo: true }))) return;
      const id = Number(b.dataset.apagarLanc);
      try {
        const evs = evMap[id] || [];
        const r = await sb.from('rotina_lancamentos').delete().eq('id', id).select();
        if (r.error) throw r.error;
        if (!r.data.length) throw new Error('Sem permissão para apagar este lançamento.');
        if (evs.length) await sb.storage.from(BUCKET).remove(evs.map((e) => e.caminho));
        toast('Lançamento apagado.'); carregarMetas();
      } catch (err) { toast(erroMsg(err), 'erro'); }
    });
  }

  function modalLancamento(meta) {
    const novos = [];
    const ini = inicioMes(stRot.data);
    const maxData = ini === inicioMes(hoje) ? hoje : fimMes(stRot.data);
    const m = abrirModal({
      titulo: `Registrar · ${esc(meta.titulo)}`,
      corpo: `<div class="small muted" style="margin-bottom:12px">${esc(meta.descricao || '')}</div>
        <div class="campo"><label>Data</label><input type="date" class="input" id="l-data" value="${maxData}" min="${ini}" max="${maxData}"></div>
        <div class="campo"><label>Descrição (onde, com quem, equipe...)</label><textarea class="input" id="l-desc"></textarea></div>
        <div class="evid-box"><div class="evid-topo"><div class="rot">${ic('clipe')} Evidências ${meta.evidencia_obrigatoria ? '<span class="aviso-obrig">· obrigatória</span>' : ''}</div><div style="display:flex;gap:6px">${botoesAnexo('lanc')}</div></div><div class="evid-lista" id="l-thumbs"></div></div>`,
      rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="l-ok">Salvar</button>',
    });
    const desenhaThumbs = () => {
      m.querySelector('#l-thumbs').innerHTML = thumbsNovos(novos, 'lanc');
      m.querySelectorAll('[data-tirar-novo]').forEach((b) => b.onclick = () => { novos.splice(Number(b.dataset.tirarNovo.split(':')[1]), 1); desenhaThumbs(); });
    };
    m.querySelectorAll('[data-anexo]').forEach((inp) => inp.onchange = () => { novos.push(...[...inp.files].slice(0, MAX_ARQ - novos.length)); inp.value = ''; desenhaThumbs(); });
    m.querySelector('#l-ok').onclick = async (e) => {
      const data = m.querySelector('#l-data').value;
      if (!data || data < ini || data > maxData) return toast('Escolha uma data dentro do mês, até hoje.', 'erro');
      if (meta.evidencia_obrigatoria && !novos.length) return toast('Anexe pelo menos uma evidência.', 'erro');
      e.target.disabled = true; e.target.innerHTML = '<span class="spinner pequeno"></span> Salvando...';
      try {
        const { data: l, error } = await sb.from('rotina_lancamentos').insert({ usuario_id: stRot.usuario, atividade_id: meta.atividade_id, data, descricao: m.querySelector('#l-desc').value.trim() || null }).select().single();
        if (error) throw error;
        try { await enviarArquivos(novos, stRot.usuario, data, { lancamento_id: l.id }); } catch (err) { toast(`Lançamento salvo, mas houve erro no arquivo: ${erroMsg(err)}`, 'erro'); }
        fecharModal(); toast('Lançamento registrado.', 'ok'); carregarMetas();
      } catch (err) { toast(erroMsg(err), 'erro'); e.target.disabled = false; e.target.textContent = 'Salvar'; }
    };
  }

  await carregar();
};

/* ---------- Corrigir apontamento (depois de uma rejeição) ---------- */
const PRAZO_CORRECAO_MS = 3 * 24 * 3600 * 1000;
function prazoCorrecao(x) { return x.auditado_em ? new Date(new Date(x.auditado_em).getTime() + PRAZO_CORRECAO_MS) : null; }
function quemNome(email) {
  const u = App.usuarios.find((p) => p.email === email); if (u) return u.nome;
  return (email || '').split('@')[0].split(/[._-]+/).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1)).join(' ');
}
// quadro da rejeição e da correção, usado na Minha Rotina, nas metas e na Auditoria
function blocoCorrecao(x, ehDono, tipo, id) {
  if (x.auditoria !== 'rejeitado' && !x.correcao_status) return '';
  const partes = [];
  if (x.auditoria === 'rejeitado' || x.correcao_status) {
    partes.push(`<div class="aviso-rej" style="margin-bottom:0"><b>Rejeitado na auditoria:</b> ${esc(x.auditoria_motivo || '')}${x.auditado_por ? ` <span class="small">· ${esc(quemNome(x.auditado_por))}${x.auditado_em ? ' em ' + fmtDataHora(x.auditado_em) : ''}</span>` : ''}</div>`);
  }
  if (x.correcao_status === 'pendente') {
    partes.push(`<div class="corr-box"><b>Correção em análise.</b> ${esc(x.correcao_texto || '')}<div class="small muted">Pedida em ${fmtDataHora(x.correcao_em)}. Continua contando como rejeitado até a decisão.</div></div>`);
  } else if (x.correcao_status === 'aceita') {
    partes.push(`<div class="corr-box aceita"><b>Correção aceita</b> por ${esc(quemNome(x.correcao_decidido_por))} em ${fmtDataHora(x.correcao_decidido_em)}. ${x.correcao_texto ? `<div class="small">Explicação: ${esc(x.correcao_texto)}</div>` : ''}</div>`);
  } else if (x.correcao_status === 'mantida') {
    partes.push(`<div class="corr-box mantida"><b>Rejeição mantida</b> por ${esc(quemNome(x.correcao_decidido_por))}: ${esc(x.correcao_resposta || '')}<div class="small">Explicação enviada: ${esc(x.correcao_texto || '')}</div></div>`);
  } else if (x.auditoria === 'rejeitado' && ehDono) {
    const prazo = prazoCorrecao(x);
    if (prazo && prazo > new Date()) {
      partes.push(`<div class="corr-box" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>Não concorda? Explique e, se quiser, anexe outra foto. Prazo: até ${fmtDataHora(prazo.toISOString())}.</span><button class="btn btn-peq" data-corrigir="${id}">${ic('lapis')} Corrigir apontamento</button></div>`);
    } else partes.push('<div class="small muted mt-s">O prazo de 3 dias para corrigir este apontamento terminou.</div>');
  }
  return `<div style="margin:8px 0 10px">${partes.join('')}</div>`;
}
function modalCorrecao(tipo, id, usuarioId, dataIso, titulo, depois) {
  const novos = [];
  const m = abrirModal({
    titulo: 'Corrigir apontamento',
    corpo: `<div class="small muted" style="margin-bottom:12px">${esc(titulo)} · ${fmtData(dataIso)}. Quem rejeitou recebe o pedido e decide: aceitar (volta a contar como cumprido) ou manter a rejeição. Só dá para pedir uma vez.</div>
      <div class="campo"><label>Explicação</label><textarea class="input" id="co-texto" placeholder="Ex.: a foto da conferência está no segundo anexo"></textarea></div>
      <div class="evid-box"><div class="evid-topo"><div class="rot">${ic('clipe')} Nova evidência (opcional)</div><div style="display:flex;gap:6px">${botoesAnexo('corr')}</div></div><div class="evid-lista" id="co-thumbs"></div></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="co-ok">Enviar correção</button>',
  });
  const desenha = () => {
    m.querySelector('#co-thumbs').innerHTML = thumbsNovos(novos, 'corr');
    m.querySelectorAll('[data-tirar-novo]').forEach((b) => b.onclick = () => { novos.splice(Number(b.dataset.tirarNovo.split(':')[1]), 1); desenha(); });
  };
  m.querySelectorAll('[data-anexo]').forEach((inp) => inp.onchange = () => { novos.push(...[...inp.files].slice(0, MAX_ARQ - novos.length)); inp.value = ''; desenha(); });
  m.querySelector('#co-ok').onclick = async (e) => {
    const texto = m.querySelector('#co-texto').value.trim();
    if (!texto) return toast('Explique a correção.', 'erro');
    e.target.disabled = true; e.target.innerHTML = '<span class="spinner pequeno"></span> Enviando...';
    try {
      if (novos.length) await enviarArquivos(novos, usuarioId, dataIso, tipo === 'registro' ? { registro_id: id } : { lancamento_id: id });
      const { error } = await sb.rpc('rotina_corrigir', { p_tipo: tipo, p_id: id, p_texto: texto });
      if (error) throw error;
      fecharModal(); toast('Correção enviada. Quem rejeitou vai decidir.', 'ok'); depois?.();
    } catch (err) { toast(erroMsg(err), 'erro'); e.target.disabled = false; e.target.textContent = 'Enviar correção'; }
  };
}
