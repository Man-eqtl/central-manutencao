/* =====================================================================
   Ausências — tela comum ao Acompanhamento de Rotina e ao Banco de Horas.
   A pessoa pede (atestado, treinamento, férias...); quem aprova folga aprova a ausência.
   Aprovada: trava a Rotina nos dias e, no Banco de Horas, aparece no calendário,
   bloqueia folga, devolve folga marcada no período e conta no limite da equipe.
   ===================================================================== */
'use strict';

const BUCKET_AUS = 'rh-ausencias';
const AUS_MOTIVOS = ['Atestado', 'Treinamento', 'Férias', 'Outro'];
const AUS_STATUS = {
  pendente: { rot: 'Aguardando', cls: 'aus-pend' },
  aprovada: { rot: 'Aprovada', cls: 'aus-ok' },
  recusada: { rot: 'Recusada', cls: 'aus-rec' },
  cancelada: { rot: 'Cancelada', cls: 'aus-can' },
};
const AUS_FUNCAO = { lider: 'Líder', controller: 'Controller', executivo: 'Executivo', gerente: 'Gerente', admin: 'Administrador', colaborador: 'Colaborador' };
const stAus = { mostrar: 'futuras', status: '', quem: '', busca: '' };

// tem cadastro para pedir (pessoa da Rotina ou cadastro do BH)
const ausPodePedir = () => !!(App.eu || App.bh?.colaborador_id);
const ausTemBH = () => !!(App.bh?.colaborador_id || App.eu?.bh_colaborador_id);
// quem pode ver a tela: quem pede e quem aprova
const ausVeTela = () => ausPodePedir() || bhDecide() || (temRotina() && veOutros());

async function contarAusenciasPendentes() {
  if (!ausVeTela()) return 0;
  const { data, error } = await sb.rpc('aus_pendentes');
  if (error) { console.warn(error); return 0; }
  return data || 0;
}

const ausPeriodo = (a) => `${fmtData(a.data_inicio)}${a.data_fim !== a.data_inicio ? ` a ${fmtData(a.data_fim)}` : ''}`;
const ausDias = (a) => Math.round((dt(a.data_fim) - dt(a.data_inicio)) / 864e5) + 1;
const ausSelo = (s) => `<span class="selo ${AUS_STATUS[s]?.cls || ''}">${esc(AUS_STATUS[s]?.rot || s)}</span>`;
const ausQuem = (e) => (e ? esc(String(e).split('@')[0].replace(/[._]/g, ' ')) : '');

async function ausVerAnexo(a) {
  if (a.anexo_removido_em) return abrirModal({ titulo: 'Anexo', corpo: `<p class="muted">O arquivo foi apagado do armazenamento ${DIAS_GUARDA} dias depois do fim da ausência. A ausência continua valendo.</p>` });
  const { data, error } = await sb.storage.from(BUCKET_AUS).createSignedUrl(a.anexo_caminho, 3600);
  if (error) return toast(erroMsg(error), 'erro');
  verEvidencia({ nome_arquivo: a.anexo_nome || 'anexo', tipo: /\.pdf$/i.test(a.anexo_caminho) ? 'application/pdf' : 'image/jpeg' }, data.signedUrl);
}

// envia o anexo para a pasta de quem está logado e devolve { caminho, nome }
async function ausEnviarAnexo(file) {
  const { data: { session } } = await sb.auth.getSession();
  const { blob, nome, tipo } = await comprimir(file);
  if (blob.size > MAX_BYTES) throw new Error(`"${file.name}" passa de 5 MB.`);
  if (!/^image\//.test(tipo) && tipo !== 'application/pdf') throw new Error('Anexe uma foto ou um PDF.');
  const ext = (nome.match(/\.([a-z0-9]+)$/i)?.[1] || 'jpg').toLowerCase();
  const caminho = `${session.user.id}/${Date.now()}.${ext}`;
  const up = await sb.storage.from(BUCKET_AUS).upload(caminho, blob, { contentType: tipo, upsert: false });
  if (up.error) throw up.error;
  return { caminho, nome };
}

function ausDepois() {
  if (typeof bhInvalidar === 'function') bhInvalidar();
  atualizarBadges();
}

/* ---------- formulário (pedir ou lançar) ---------- */
async function ausFormulario({ lancar, aoSalvar, preset = null }) {
  let pessoas = [];
  if (lancar) {
    const { data, error } = await sb.rpc('aus_pessoas_gerir');
    if (error) return toast(erroMsg(error), 'erro');
    pessoas = data || [];
    if (!pessoas.length) return toast('Não há ninguém para quem você possa lançar ausência.', 'erro');
  }
  const h = hojeSP();
  const motivos = [...AUS_MOTIVOS];
  if (!lancar && !ausTemBH()) motivos.splice(3, 0, 'Folga');
  const optPessoa = (p, i) => `<option value="${i}">${esc(p.nome)} · ${esc(AUS_FUNCAO[p.funcao] || p.funcao || '')}${p.base ? ' · ' + esc(p.base) : ''}</option>`;
  let arquivo = null;
  const m = abrirModal({
    titulo: lancar ? 'Lançar ausência' : 'Pedir ausência',
    corpo: `${lancar ? `<div class="campo"><label>Pessoa</label>
        ${pessoas.length > 12 ? '<input class="input" id="au-busca" placeholder="Buscar pelo nome" style="margin-bottom:6px">' : ''}
        <select class="input" id="au-pessoa">${pessoas.map(optPessoa).join('')}</select></div>`
        : `<div class="small muted" style="margin-bottom:12px">O pedido vai para aprovação de quem aprova as suas folgas. Aprovado, os dias não contam na rotina e, no Banco de Horas, folga marcada nesses dias é devolvida.</div>`}
      <div class="campo"><label>Motivo</label><select class="input" id="au-mot">${motivos.map((x) => `<option>${x}</option>`).join('')}</select></div>
      <div class="linha-campos"><div class="campo"><label>De</label><input type="date" class="input" id="au-de" value="${h}"></div><div class="campo"><label>Até</label><input type="date" class="input" id="au-ate" value="${h}"></div></div>
      <div class="campo"><label>Observação</label><input class="input" id="au-obs" maxlength="500" placeholder="Ex.: curso NR10 em Teresina"></div>
      <div class="campo"><label id="au-anexo-rot">Anexo</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <label class="btn btn-peq">${ic('clipe')} Foto ou PDF<input type="file" hidden id="au-arq" accept="image/*,application/pdf"></label>
          <label class="btn btn-peq">${ic('camera')} Câmera<input type="file" hidden id="au-cam" accept="image/*" capture="environment"></label>
          <span class="small" id="au-arq-nome"></span></div>
        <div class="small muted" style="margin-top:4px">A foto é reduzida antes de enviar. O arquivo é apagado ${DIAS_GUARDA} dias depois do fim da ausência.</div></div>
      ${lancar ? '<div class="small muted">Lançada por você, a ausência já entra aprovada.</div>' : ''}`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="au-ok">${lancar ? 'Lançar' : 'Enviar pedido'}</button>`,
  });
  const rotAnexo = () => { m.querySelector('#au-anexo-rot').innerHTML = m.querySelector('#au-mot').value === 'Atestado' ? 'Anexo do atestado <b style="color:#A9332C">(obrigatório)</b>' : 'Anexo (opcional)'; };
  m.querySelector('#au-mot').onchange = rotAnexo; rotAnexo();
  // vindo da rotina da equipe: pessoa e dia já escolhidos
  if (preset) {
    const i = pessoas.findIndex((p) => (preset.usuario_id && p.usuario_id === preset.usuario_id) || (preset.colaborador_id && p.colaborador_id === preset.colaborador_id));
    if (i >= 0) m.querySelector('#au-pessoa').value = String(i);
    if (preset.data) { m.querySelector('#au-de').value = preset.data; m.querySelector('#au-ate').value = preset.data; }
  }
  const pegar = (inp) => { arquivo = inp.files[0] || null; m.querySelector('#au-arq-nome').textContent = arquivo ? arquivo.name : ''; };
  m.querySelector('#au-arq').onchange = (e) => pegar(e.target);
  m.querySelector('#au-cam').onchange = (e) => pegar(e.target);
  const busca = m.querySelector('#au-busca');
  if (busca) busca.oninput = () => {
    const t = busca.value.trim().toLowerCase();
    const sel = m.querySelector('#au-pessoa');
    sel.innerHTML = pessoas.map((p, i) => [p, i]).filter(([p]) => !t || p.nome.toLowerCase().includes(t)).map(([p, i]) => optPessoa(p, i)).join('');
  };
  m.querySelector('#au-ok').onclick = async (ev) => {
    const de = m.querySelector('#au-de').value; const ate = m.querySelector('#au-ate').value;
    const motivo = m.querySelector('#au-mot').value; const obs = m.querySelector('#au-obs').value.trim();
    if (!de || !ate || ate < de) return toast('Confira as datas.', 'erro');
    if (motivo === 'Atestado' && !arquivo) return toast('Anexe a foto ou o PDF do atestado.', 'erro');
    const p = lancar ? pessoas[Number(m.querySelector('#au-pessoa').value)] : null;
    if (lancar && !p) return toast('Escolha a pessoa.', 'erro');
    const btn = ev.currentTarget; btn.disabled = true; btn.textContent = 'Enviando…';
    let anexo = null;
    try {
      if (arquivo) anexo = await ausEnviarAnexo(arquivo);
      const args = { p_de: de, p_ate: ate, p_motivo: motivo, p_obs: obs || null, p_anexo_caminho: anexo?.caminho || null, p_anexo_nome: anexo?.nome || null };
      const r = lancar
        ? await sb.rpc('aus_lancar', { p_colaborador: p.colaborador_id, p_usuario: p.usuario_id, ...args })
        : await sb.rpc('aus_pedir', args);
      if (r.error) throw r.error;
      fecharModal();
      const dev = r.data?.folgas_devolvidas || 0;
      toast(lancar ? `Ausência lançada.${dev ? ` ${dev} folga(s) devolvida(s) ao saldo.` : ''}` : 'Pedido enviado para aprovação.', 'ok');
      ausDepois(); aoSalvar();
    } catch (e) {
      if (anexo) await sb.storage.from(BUCKET_AUS).remove([anexo.caminho]);
      btn.disabled = false; btn.textContent = lancar ? 'Lançar' : 'Enviar pedido';
      toast(erroMsg(e), 'erro');
    }
  };
}

/* ---------- decidir e cancelar ---------- */
function ausAprovar(a, aoSalvar) {
  const m = abrirModal({
    titulo: 'Aprovar ausência',
    corpo: `<p><b>${esc(a.nome)}</b> · ${esc(a.motivo)} · ${ausPeriodo(a)} (${ausDias(a)} dia(s))</p>
      ${a.colaborador_id ? '<p class="small muted">Folga marcada nesses dias no Banco de Horas é cancelada e as horas voltam para o saldo.</p>' : ''}`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ap-ok">Aprovar</button>',
  });
  m.querySelector('#ap-ok').onclick = async () => {
    const { data, error } = await sb.rpc('aus_decidir', { p_id: a.id, p_aprovar: true, p_motivo: null });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal();
    const dev = data?.folgas_devolvidas || 0;
    toast(`Ausência aprovada.${dev ? ` ${dev} folga(s) devolvida(s) ao saldo.` : ''}`, 'ok');
    ausDepois(); aoSalvar();
  };
}
function ausRecusar(a, aoSalvar) {
  const m = abrirModal({
    titulo: 'Recusar ausência',
    corpo: `<p><b>${esc(a.nome)}</b> · ${esc(a.motivo)} · ${ausPeriodo(a)}</p>
      <div class="campo"><label>Motivo da recusa</label><input class="input" id="rc-mot" maxlength="500"></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-perigo" id="rc-ok">Recusar</button>',
  });
  m.querySelector('#rc-ok').onclick = async () => {
    const mot = m.querySelector('#rc-mot').value.trim();
    if (!mot) return toast('Informe o motivo.', 'erro');
    const { error } = await sb.rpc('aus_decidir', { p_id: a.id, p_aprovar: false, p_motivo: mot });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Ausência recusada.'); ausDepois(); aoSalvar();
  };
}
function ausCancelar(a, aoSalvar) {
  const m = abrirModal({
    titulo: 'Cancelar ausência',
    corpo: `<p><b>${esc(a.nome)}</b> · ${esc(a.motivo)} · ${ausPeriodo(a)}</p>
      ${a.status === 'aprovada' ? '<p class="small muted">Os dias voltam a contar na rotina.' + (a.folgas_devolvidas ? ' As folgas que foram devolvidas não voltam sozinhas: se precisar, marque de novo no Banco de Horas.' : '') + '</p>' : ''}
      <div class="campo"><label>Motivo (opcional)</label><input class="input" id="cc-mot" maxlength="500"></div>`,
    rodape: '<button class="btn" data-fechar>Voltar</button><button class="btn btn-perigo" id="cc-ok">Cancelar ausência</button>',
  });
  m.querySelector('#cc-ok').onclick = async () => {
    const { error } = await sb.rpc('aus_cancelar', { p_id: a.id, p_motivo: m.querySelector('#cc-mot').value.trim() || null });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Ausência cancelada.'); ausDepois(); aoSalvar();
  };
}
// a própria pessoa cancela enquanto aguarda, ou aprovada que ainda não começou; quem aprova, a qualquer tempo
const ausPodeCancelar = (a, gestor) => ['pendente', 'aprovada'].includes(a.status)
  && (gestor || (a.minha && (a.status === 'pendente' || a.data_inicio > hojeSP())));

/* ---------- página ----------
   modo 'minhas': só as minhas (pedir); 'equipe': aprovar e lançar (sem as minhas); 'tudo': as duas coisas juntas.
   No Banco de Horas, quem é gestor e também colaborador tem as duas telas separadas no menu. */
function ausModoPadrao() {
  if (temRotina()) return App.eu.segue_rotina && !veOutros() ? 'minhas' : 'equipe';
  if (bhColaborador()) return 'minhas';
  return bhTemCadastro() ? 'equipe' : 'tudo';
}
Paginas.ausencias = (alvo) => ausPagina(alvo, ausModoPadrao());
Paginas['minhas-ausencias'] = (alvo) => ausPagina(alvo, 'minhas');
async function ausPagina(alvo, modo) {
  const ehAprovador = modo !== 'minhas' && (bhDecide() || (temRotina() && veOutros()));
  const pedir = modo !== 'equipe' && ausPodePedir();
  const titulo = { minhas: 'Minhas ausências', equipe: 'Ausências da equipe', tudo: 'Ausências' }[modo];
  if (modo === 'minhas') stAus.quem = 'minhas'; else if (modo === 'equipe') stAus.quem = '';
  alvo.innerHTML = `<div id="au-pg">
    <div class="pagina-cab"><div><h1>${titulo}</h1><p>${modo === 'equipe' ? 'Aprove os pedidos e lance atestado, treinamento ou férias para a equipe.' : 'Atestado, treinamento, férias e outros afastamentos.'} Aprovada, a ausência não conta na rotina e, no Banco de Horas, aparece no calendário, bloqueia folga e conta no limite da equipe.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${pedir ? `<button class="btn btn-primario" id="au-pedir">${ic('mais')} Pedir ausência</button>` : ''}${ehAprovador ? `<button class="btn ${pedir ? '' : 'btn-primario'}" id="au-lancar">${ic('mais')} Lançar para alguém</button>` : ''}</div></div>
    <div id="au-pend"></div>
    <div class="card mt"><div class="filtros">
      <div class="campo"><label>Mostrar</label><select class="input" id="au-f-mostrar"><option value="futuras">De hoje em diante</option><option value="90">Últimos 90 dias</option><option value="todas">Todas</option></select></div>
      <div class="campo"><label>Situação</label><select class="input" id="au-f-status"><option value="">Todas</option>${Object.entries(AUS_STATUS).map(([k, v]) => `<option value="${k}">${v.rot}</option>`).join('')}</select></div>
      ${ehAprovador && modo === 'tudo' ? '<div class="campo"><label>Quem</label><select class="input" id="au-f-quem"><option value="">Todos</option><option value="minhas">Só as minhas</option></select></div>' : ''}${ehAprovador ? '<div class="campo"><label>Buscar</label><input class="input" id="au-f-busca" placeholder="Nome"></div>' : ''}
    </div></div>
    <div id="au-lista" class="mt"></div></div>`;
  const $ = (s) => alvo.querySelector(s);
  ['mostrar', 'status', 'quem', 'busca'].forEach((k) => { const el = $(`#au-f-${k}`); if (el) el.value = stAus[k]; });
  const recarregar = () => ausPagina(alvo, modo);
  if ($('#au-pedir')) $('#au-pedir').onclick = () => ausFormulario({ lancar: false, aoSalvar: recarregar });
  if ($('#au-lancar')) $('#au-lancar').onclick = () => ausFormulario({ lancar: true, aoSalvar: recarregar });

  const h = hojeSP();
  const de = stAus.mostrar === 'futuras' ? h : stAus.mostrar === '90' ? addDias(h, -90) : null;
  carregando($('#au-lista'));
  const { data, error } = await sb.rpc('aus_listar', { p_de: de, p_ate: null });
  if (error) throw error;
  const todas = data || [];

  const linhaAcoes = (a) => {
    const b = [];
    if (a.anexo_caminho) b.push(`<button class="icone-btn" data-anexo="${a.id}" title="${a.anexo_removido_em ? 'Anexo apagado' : 'Ver anexo'}">${ic('clipe')}</button>`);
    if (a.pode_decidir) b.push(`<button class="btn btn-peq btn-primario" data-aprovar="${a.id}">Aprovar</button><button class="btn btn-peq" data-recusar="${a.id}">Recusar</button>`);
    else if (ausPodeCancelar(a, !a.minha && ehAprovador)) b.push(`<button class="icone-btn" data-cancelar="${a.id}" title="Cancelar">${ic('lixo')}</button>`);
    return b.join(' ');
  };
  const detalhe = (a) => [
    a.observacao && esc(a.observacao),
    a.status === 'pendente' && `pedido em ${fmtDataHora(a.pedido_em)}`,
    a.status === 'aprovada' && a.decidido_por && `aprovada por ${ausQuem(a.decidido_por)}`,
    a.status === 'recusada' && `recusada por ${ausQuem(a.decidido_por)}${a.decisao_motivo ? ': ' + esc(a.decisao_motivo) : ''}`,
    a.status === 'cancelada' && `cancelada por ${ausQuem(a.cancelado_por)}${a.decisao_motivo ? ': ' + esc(a.decisao_motivo) : ''}`,
    a.folgas_devolvidas && `${a.folgas_devolvidas} folga(s) devolvida(s)`,
  ].filter(Boolean).join(' · ');
  const tabela = (lista) => `<div class="tabela-wrap"><table class="tabela tab-aus"><thead><tr><th>Pessoa</th><th>Período</th><th>Motivo</th><th>Situação</th><th>Detalhes</th><th></th></tr></thead><tbody>
    ${lista.map((a) => `<tr>
      <td class="nowrap"><b>${esc(a.nome || '?')}</b>${a.minha ? ' <span class="chip ouro">você</span>' : ''}<div class="small muted">${esc(AUS_FUNCAO[a.funcao] || '')}${a.base ? ' · ' + esc(a.base) : ''}</div></td>
      <td class="nowrap">${ausPeriodo(a)}<div class="small muted">${ausDias(a)} dia(s)</div></td>
      <td>${esc(a.motivo)}</td><td>${ausSelo(a.status)}</td>
      <td class="small">${detalhe(a)}</td>
      <td class="r nowrap">${linhaAcoes(a)}</td></tr>`).join('')}</tbody></table></div>`;

  // esperando a minha decisão
  const pend = modo === 'minhas' ? [] : todas.filter((a) => a.pode_decidir);
  $('#au-pend').innerHTML = pend.length ? `<div class="card"><div class="card-tit">Esperando a sua aprovação · ${pend.length}</div>
    <div class="card-sub">Quem aprova a folga aprova a ausência. Atestado sempre vem com o anexo.</div>${tabela(pend)}</div>` : '';

  const desenhar = () => {
    const b = stAus.busca.trim().toLowerCase();
    const lista = todas.filter((a) => (modo === 'minhas' || !a.pode_decidir)
      && (!stAus.status || a.status === stAus.status)
      && (stAus.quem !== 'minhas' || a.minha) && (modo !== 'equipe' || !a.minha)
      && (!b || (a.nome || '').toLowerCase().includes(b)));
    $('#au-lista').innerHTML = lista.length ? `<div class="card">${tabela(lista)}</div>`
      : `<div class="card">${vazio(pend.length ? 'Nenhuma outra ausência neste filtro.' : 'Nenhuma ausência neste filtro.', 'ausencia')}</div>`;
  };
  desenhar();

  const porId = new Map(todas.map((a) => [a.id, a]));
  $('#au-pg').onclick = (e) => {
    const t = e.target.closest('[data-anexo],[data-aprovar],[data-recusar],[data-cancelar]'); if (!t) return;
    const a = porId.get(Number(t.dataset.anexo || t.dataset.aprovar || t.dataset.recusar || t.dataset.cancelar)); if (!a) return;
    if (t.dataset.anexo) ausVerAnexo(a);
    else if (t.dataset.aprovar) ausAprovar(a, recarregar);
    else if (t.dataset.recusar) ausRecusar(a, recarregar);
    else ausCancelar(a, recarregar);
  };
  $('#au-f-mostrar').onchange = (e) => { stAus.mostrar = e.target.value; recarregar(); };
  $('#au-f-status').onchange = (e) => { stAus.status = e.target.value; desenhar(); };
  if ($('#au-f-quem')) $('#au-f-quem').onchange = (e) => { stAus.quem = e.target.value; desenhar(); };
  if ($('#au-f-busca')) $('#au-f-busca').oninput = (e) => { stAus.busca = e.target.value; desenhar(); };
}

/* ---------- anexos vencidos (roda junto com o expurgo das evidências) ---------- */
async function expurgoAnexosAusencia() {
  const { data, error } = await sb.rpc('aus_anexos_vencidos', { p_dias: DIAS_GUARDA });
  if (error || !data?.length) return 0;
  const caminhos = data.map((x) => (typeof x === 'string' ? x : x.aus_anexos_vencidos));
  const r1 = await sb.storage.from(BUCKET_AUS).remove(caminhos);
  if (r1.error) throw r1.error;
  const r2 = await sb.rpc('aus_anexos_apagados', { p_caminhos: caminhos });
  if (r2.error) throw r2.error;
  return caminhos.length;
}
