/* =====================================================================
   Abono de um dia da Rotina.
   A pessoa pede (contingência, sistema fora do ar, convocação...); quem gere a pessoa aprova.
   Aprovado, o dia não conta na aderência. Atestado, treinamento, férias e folga NÃO são
   abono: vão em Ausências (ou no Banco de Horas).
   ===================================================================== */
'use strict';

const ABO_MOTIVOS = ['Contingência operacional', 'Sistema ou sinal fora do ar', 'Convocação da gestão', 'Outro'];
const ABO_ST = {
  pendente: { rot: 'Aguardando', cls: 'aus-pend' },
  aprovado: { rot: 'Abonado', cls: 'aus-ok' },
  recusado: { rot: 'Recusado', cls: 'aus-rec' },
  cancelado: { rot: 'Cancelado', cls: 'aus-can' },
};
const stAbo = { mostrar: '90', status: '', busca: '' };
const aboQuem = (e) => (e ? esc(String(e).split('@')[0].replace(/[._]/g, ' ')) : '');

// meu: tenho rotina para preencher; equipe: aprovo os dos outros
const aboTemMeu = () => !!App.eu?.segue_rotina;
const aboTemEquipe = () => temRotina() && veOutros();
function aboModoPadrao() { return aboTemMeu() && !aboTemEquipe() ? 'minhas' : 'equipe'; }

async function contarAbonosPendentes() {
  if (!aboTemEquipe()) return 0;
  const { data, error } = await sb.rpc('rotina_abonos_pendentes');
  if (error) { console.warn(error); return 0; }
  return data || 0;
}

function aboPedir(dataIni, aoSalvar) {
  const h = hojeSP();
  let d0 = dataIni || h;
  const m = abrirModal({
    titulo: 'Pedir abono de um dia',
    corpo: `<div class="small muted" style="margin-bottom:12px">Para um dia que <b>não deu para cumprir a rotina</b> por um motivo de trabalho. Aprovado pelo seu gestor, o dia não conta na sua aderência.</div>
      <div class="alerta info" style="margin:0 0 12px">${ic('ausencia')}<div>Atestado, treinamento, férias e folga <b>não</b> são abono: peça em <a href="#/pedidos?ausencias">Meus pedidos → Ausências</a>.</div></div>
      <div class="linha-campos"><div class="campo"><label>Dia</label><input type="date" class="input" id="ab-data" value="${d0}" max="${h}" min="${addDias(h, -7)}"></div>
        <div class="campo"><label>Motivo</label><select class="input" id="ab-mot">${ABO_MOTIVOS.map((x) => `<option>${x}</option>`).join('')}</select></div></div>
      <div class="campo"><label>O que aconteceu</label><textarea class="input" id="ab-just" rows="3" maxlength="500" placeholder="Ex.: emergência no alimentador X, equipe toda deslocada das 7h às 18h"></textarea></div>
      <div class="small muted">Hoje ou até 7 dias atrás.</div>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="ab-ok">Enviar pedido</button>`,
  });
  m.querySelector('#ab-ok').onclick = async (ev) => {
    const just = m.querySelector('#ab-just').value.trim();
    if (just.length < 10) return toast('Explique o que aconteceu.', 'erro');
    ev.target.disabled = true;
    const { error } = await sb.rpc('rotina_pedir_abono', { p_data: m.querySelector('#ab-data').value, p_motivo: m.querySelector('#ab-mot').value, p_justificativa: just });
    if (error) { ev.target.disabled = false; return toast(erroMsg(error), 'erro'); }
    fecharModal(); toast('Pedido de abono enviado ao seu gestor.', 'ok'); atualizarBadges(); aoSalvar?.();
  };
}

// gestor abona direto (já aprovado), uma ou várias pessoas de uma vez
async function aboLancar({ usuarios = [], data = null } = {}, aoSalvar) {
  const { data: pessoas, error } = await sb.rpc('rotina_pessoas_abonar');
  if (error) return toast(erroMsg(error), 'erro');
  if (!pessoas?.length) return toast('Não há ninguém da sua equipe com rotina para abonar.', 'erro');
  const h = hojeSP(); const marcadas = new Set(usuarios);
  const grupos = {};
  pessoas.forEach((p) => (grupos[p.base || p.regional || 'Sem base'] ||= []).push(p));
  const m = abrirModal({
    titulo: 'Lançar abono',
    corpo: `<div class="small muted" style="margin-bottom:12px">Lançado por você, o abono já entra aprovado e o dia sai da aderência das pessoas marcadas. Atestado, treinamento, férias e folga não são abono: lance em Ausências.</div>
      <div class="linha-campos"><div class="campo"><label>Dia</label><input type="date" class="input" id="la-data" value="${data || h}" min="${addDias(h, -30)}" max="${addDias(h, 30)}"></div>
        <div class="campo"><label>Motivo</label><select class="input" id="la-mot">${ABO_MOTIVOS.map((x) => `<option>${x}</option>`).join('')}</select></div></div>
      <div class="campo"><label>O que aconteceu</label><textarea class="input" id="la-just" rows="2" maxlength="500" placeholder="Ex.: chuva forte, toda a equipe em atendimento emergencial"></textarea></div>
      <div class="campo"><label style="display:flex;justify-content:space-between;align-items:center">Pessoas <span><a href="#" id="la-todos">marcar todas</a> · <a href="#" id="la-nenhum">limpar</a></span></label>
        <div class="la-lista">${Object.entries(grupos).map(([g, l]) => `<div class="la-g">${esc(g)}</div>${l.map((p) => `<label class="la-p"><input type="checkbox" value="${p.id}" ${marcadas.has(p.id) ? 'checked' : ''}> ${esc(p.nome)} <span class="muted">· ${esc(PERFIL_ROT[p.perfil] || p.perfil)}</span></label>`).join('')}`).join('')}</div>
        <div class="small muted mt-s" id="la-cont"></div></div>`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="la-ok">Lançar abono</button>`,
  });
  const caixas = () => [...m.querySelectorAll('.la-lista input')];
  const contar = () => { m.querySelector('#la-cont').textContent = `${caixas().filter((c) => c.checked).length} de ${pessoas.length} marcada(s)`; };
  m.querySelector('.la-lista').onchange = contar; contar();
  m.querySelector('#la-todos').onclick = (e) => { e.preventDefault(); caixas().forEach((c) => { c.checked = true; }); contar(); };
  m.querySelector('#la-nenhum').onclick = (e) => { e.preventDefault(); caixas().forEach((c) => { c.checked = false; }); contar(); };
  m.querySelector('#la-ok').onclick = async (ev) => {
    const ids = caixas().filter((c) => c.checked).map((c) => c.value);
    const just = m.querySelector('#la-just').value.trim();
    if (!ids.length) return toast('Marque pelo menos uma pessoa.', 'erro');
    if (just.length < 10) return toast('Explique o que aconteceu.', 'erro');
    ev.target.disabled = true;
    const r = await sb.rpc('rotina_lancar_abono', { p_usuarios: ids, p_data: m.querySelector('#la-data').value, p_motivo: m.querySelector('#la-mot').value, p_justificativa: just });
    if (r.error) { ev.target.disabled = false; return toast(erroMsg(r.error), 'erro'); }
    fecharModal();
    const { lancados = 0, pulados = [] } = r.data || {};
    if (pulados.length) abrirModal({ titulo: 'Abono lançado', corpo: `<p>${lancados} pessoa(s) abonada(s).</p><p class="small"><b>Ficaram de fora:</b></p><ul class="small">${pulados.map((x) => `<li>${esc(x.nome)}: ${esc(x.motivo)}</li>`).join('')}</ul>`, rodape: '<button class="btn btn-primario" data-fechar>Ok</button>' });
    else toast(`Abono lançado para ${lancados} pessoa(s).`, 'ok');
    atualizarBadges(); aoSalvar?.();
  };
}

function aboDecidir(a, aprovar, aoSalvar) {
  const m = abrirModal({
    titulo: aprovar ? 'Aprovar abono' : 'Recusar abono',
    corpo: `<p><b>${esc(a.nome)}</b> · ${fmtData(a.data)} (${DIAS[diaSemana(a.data)].toLowerCase()})</p>
      <p class="small"><b>${esc(a.motivo)}:</b> ${esc(a.justificativa)}</p>
      ${aprovar ? '<p class="small muted">Aprovado, o dia sai da aderência desta pessoa.</p>' : '<div class="campo"><label>Motivo da recusa</label><input class="input" id="dc-mot" maxlength="500"></div>'}`,
    rodape: `<button class="btn" data-fechar>Cancelar</button><button class="btn ${aprovar ? 'btn-primario' : 'btn-perigo'}" id="dc-ok">${aprovar ? 'Aprovar' : 'Recusar'}</button>`,
  });
  m.querySelector('#dc-ok').onclick = async () => {
    const mot = m.querySelector('#dc-mot')?.value.trim() || null;
    if (!aprovar && !mot) return toast('Informe o motivo.', 'erro');
    const { error } = await sb.rpc('rotina_decidir_abono', { p_id: a.id, p_aprovar: aprovar, p_motivo: mot });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast(aprovar ? 'Abono aprovado.' : 'Abono recusado.', 'ok'); atualizarBadges(); aoSalvar();
  };
}

async function aboCancelar(a, aoSalvar) {
  if (!(await confirmar(a.status === 'aprovado' ? 'Cancelar este abono? O dia volta a contar na aderência.' : 'Desistir deste pedido de abono?', { ok: 'Cancelar abono', perigo: true }))) return;
  const { error } = await sb.rpc('rotina_cancelar_abono', { p_id: a.id });
  if (error) return toast(erroMsg(error), 'erro');
  toast('Abono cancelado.'); atualizarBadges(); aoSalvar();
}

Paginas.abonos = (alvo) => aboPagina(alvo, aboModoPadrao());
Paginas['meus-abonos'] = (alvo) => aboPagina(alvo, 'minhas');
async function aboPagina(alvo, modo) {
  const equipe = modo === 'equipe';
  alvo.innerHTML = `<div id="ab-pg">
    <div class="pagina-cab"><div><h1>${equipe ? 'Abonos da equipe' : 'Meus abonos'}</h1>
      <p>${equipe ? 'Pedidos de abono de um dia da rotina. Aprovado, o dia sai da aderência da pessoa.' : 'Peça abono de um dia que não deu para cumprir a rotina por motivo de trabalho. Seu gestor aprova.'} Atestado, treinamento, férias e folga vão em Ausências.</p></div>
      ${!equipe && aboTemMeu() ? `<button class="btn btn-primario" id="ab-pedir">${ic('mais')} Pedir abono</button>` : ''}${equipe ? `<button class="btn btn-primario" id="ab-lancar">${ic('mais')} Lançar abono</button>` : ''}</div>
    <div id="ab-pend"></div>
    <div class="card mt"><div class="filtros">
      <div class="campo"><label>Mostrar</label><select class="input" id="ab-f-mostrar"><option value="90">Últimos 90 dias</option><option value="todas">Todos</option></select></div>
      <div class="campo"><label>Situação</label><select class="input" id="ab-f-status"><option value="">Todas</option>${Object.entries(ABO_ST).map(([k, v]) => `<option value="${k}">${v.rot}</option>`).join('')}</select></div>
      ${equipe ? '<div class="campo"><label>Buscar</label><input class="input" id="ab-f-busca" placeholder="Nome"></div>' : ''}
    </div></div>
    <div id="ab-lista" class="mt"></div></div>`;
  const $ = (s) => alvo.querySelector(s);
  $('#ab-f-mostrar').value = stAbo.mostrar; $('#ab-f-status').value = stAbo.status;
  if ($('#ab-f-busca')) $('#ab-f-busca').value = stAbo.busca;
  const recarregar = () => aboPagina(alvo, modo);
  $('#ab-pedir')?.addEventListener('click', () => aboPedir(null, recarregar));
  $('#ab-lancar')?.addEventListener('click', () => aboLancar({}, recarregar));
  carregando($('#ab-lista'));
  const { data, error } = await sb.rpc('rotina_listar_abonos', { p_de: stAbo.mostrar === '90' ? addDias(hojeSP(), -90) : null });
  if (error) throw error;
  const todos = (data || []).filter((a) => (equipe ? !a.meu : a.meu));
  const pend = equipe ? todos.filter((a) => a.pode_decidir) : [];

  const acoes = (a) => {
    if (a.pode_decidir) return `<button class="btn btn-peq btn-primario" data-aprovar="${a.id}">Aprovar</button> <button class="btn btn-peq" data-recusar="${a.id}">Recusar</button>`;
    const pode = (equipe && a.status !== 'recusado' && a.status !== 'cancelado') || (a.meu && a.status === 'pendente');
    return pode ? `<button class="icone-btn" data-cancelar="${a.id}" title="Cancelar">${ic('lixo')}</button>` : '';
  };
  const detalhe = (a) => [
    a.status === 'pendente' && `pedido em ${fmtDataHora(a.pedido_em)}`,
    a.status === 'aprovado' && `aprovado por ${aboQuem(a.decidido_por)}`,
    a.status === 'recusado' && `recusado por ${aboQuem(a.decidido_por)}${a.decisao_motivo ? ': ' + esc(a.decisao_motivo) : ''}`,
    a.status === 'cancelado' && `cancelado por ${aboQuem(a.cancelado_por)}`,
  ].filter(Boolean).join(' · ');
  const tabela = (lista) => `<div class="tabela-wrap"><table class="tabela tab-aus"><thead><tr>${equipe ? '<th>Pessoa</th>' : ''}<th>Dia</th><th>Motivo</th><th>Situação</th><th>Detalhes</th><th></th></tr></thead><tbody>
    ${lista.map((a) => `<tr>
      ${equipe ? `<td class="nowrap"><b>${esc(a.nome)}</b><div class="small muted">${esc(PERFIL_ROT[a.perfil] || '')}${a.base ? ' · ' + esc(a.base) : ''}</div></td>` : ''}
      <td class="nowrap"><b>${fmtData(a.data)}</b><div class="small muted">${DIAS[diaSemana(a.data)]}</div></td>
      <td style="max-width:340px"><b>${esc(a.motivo)}</b><div class="small">${esc(a.justificativa)}</div></td>
      <td><span class="selo ${ABO_ST[a.status].cls}">${ABO_ST[a.status].rot}</span></td>
      <td class="small">${detalhe(a)}</td><td class="r nowrap">${acoes(a)}</td></tr>`).join('')}</tbody></table></div>`;

  $('#ab-pend').innerHTML = pend.length ? `<div class="card"><div class="card-tit">Esperando a sua aprovação · ${pend.length}</div><div class="card-sub">Abono é para motivo de trabalho. Atestado e afastamentos vão em Ausências.</div>${tabela(pend)}</div>` : '';
  const desenhar = () => {
    const b = stAbo.busca.trim().toLowerCase();
    const lista = todos.filter((a) => !a.pode_decidir && (!stAbo.status || a.status === stAbo.status) && (!b || a.nome.toLowerCase().includes(b)));
    $('#ab-lista').innerHTML = lista.length ? `<div class="card">${tabela(lista)}</div>` : `<div class="card">${vazio(equipe ? 'Nenhum outro abono neste filtro.' : 'Nenhum abono pedido.', 'check')}</div>`;
  };
  desenhar();
  const porId = new Map(todos.map((a) => [a.id, a]));
  $('#ab-pg').onclick = (e) => {
    const t = e.target.closest('[data-aprovar],[data-recusar],[data-cancelar]'); if (!t) return;
    const a = porId.get(Number(t.dataset.aprovar || t.dataset.recusar || t.dataset.cancelar)); if (!a) return;
    if (t.dataset.aprovar) aboDecidir(a, true, recarregar);
    else if (t.dataset.recusar) aboDecidir(a, false, recarregar);
    else aboCancelar(a, recarregar);
  };
  $('#ab-f-mostrar').onchange = (e) => { stAbo.mostrar = e.target.value; recarregar(); };
  $('#ab-f-status').onchange = (e) => { stAbo.status = e.target.value; desenhar(); };
  if ($('#ab-f-busca')) $('#ab-f-busca').oninput = (e) => { stAbo.busca = e.target.value; desenhar(); };
}
