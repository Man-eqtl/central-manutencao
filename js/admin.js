/* =====================================================================
   Central de Manutenção — administração: pessoas e acessos, pedidos, cards
   ===================================================================== */
'use strict';

async function chamarFuncao(corpo) {
  const { data, error } = await sb.functions.invoke(CONFIG.FUNCAO_ACESSO, { body: corpo });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); if (j?.erro) msg = j.erro; } catch { /* sem corpo */ }
    if (/Failed to send|not found|404/i.test(msg)) msg = `A função "${CONFIG.FUNCAO_ACESSO}" não respondeu. Confira se ela foi publicada no Supabase (Edge Functions).`;
    throw new Error(msg);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

function mostrarSenha(nome, email, r) {
  const site = location.origin + location.pathname;
  const texto = (r.redefinida
    ? `Olá, ${primeiro(nome)}! Sua nova senha provisória da ${CONFIG.NOME}.\nSite: ${site}\nE-mail: ${email}\nSenha provisória: ${r.senha}\nNo próximo acesso o sistema pede para você criar a sua senha.`
    : `Olá, ${primeiro(nome)}! Seu acesso à ${CONFIG.NOME} foi liberado.\nSite: ${site}\nE-mail: ${email}\nSenha provisória: ${r.senha}\nNo primeiro acesso o sistema pede para você criar a sua senha.`)
    + '\nA mesma senha vale para a Rotina e o Banco de Horas (Painel de Gestão).';
  const m = abrirModal({
    titulo: r.redefinida ? 'Nova senha provisória' : 'Login criado', icone: 'key',
    corpo: `<p style="margin-top:0"><b>${esc(nome)}</b> · ${esc(email)}</p><div class="senha-box">${esc(r.senha)}</div>
      <div class="small muted">Mande a mensagem abaixo para a pessoa. A senha não aparece de novo.</div>
      <textarea class="input" style="margin-top:8px;min-height:120px" readonly>${esc(texto)}</textarea>`,
    rodape: `<button class="btn btn-verde" id="cp">${ic('brand-whatsapp')} Copiar mensagem</button><button class="btn" data-fechar>Fechar</button>`,
  });
  $('#cp', m).onclick = async () => toast(await copiar(texto) ? 'Mensagem copiada.' : 'Não consegui copiar.', 'ok');
}

/* ---------- pessoas e acessos ---------- */
const filtroPessoas = { q: '', sistema: '' };
let cachePessoas = [];
let cacheSistemas = [];

async function carregarSistemasAdmin() {
  const { data, error } = await sb.from('central_sistemas').select('*').order('ordem');
  if (error) throw error;
  cacheSistemas = data || [];
}

Rotas.admin = async function admin(alvo, partes) {
  if (!ehAdmin()) { location.hash = '#/'; return; }
  const aba = partes[0] || 'pessoas';
  const abas = [['pessoas', 'users', 'Pessoas e acessos'], ['pedidos', 'user-plus', 'Pedidos de acesso'], ['cards', 'layout-grid', 'Cards da tela inicial']];
  trilha(['Administração', abas.find((a) => a[0] === aba)?.[2] || '']);
  alvo.innerHTML = `<div class="cab-modulo entra"><div class="logo" style="--cor:#123552">${ic('settings')}</div><div><h1>Administração</h1><div class="sub">Quem entra, o que vê e o que aparece na tela inicial</div></div></div>
    <div class="abas">${abas.map(([k, i, n]) => `<button class="aba ${k === aba ? 'on' : ''}" data-a="${k}">${ic(i)} ${n}${k === 'pedidos' && App.pedidos ? ` <span class="n">${App.pedidos}</span>` : ''}</button>`).join('')}</div><div id="adm-corpo"></div>`;
  $('.abas', alvo).onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) location.hash = '#/admin/' + b.dataset.a; };
  const corpo = $('#adm-corpo');
  corpo.innerHTML = '<div class="esqueleto" style="height:260px"></div>';
  await carregarSistemasAdmin();
  if (aba === 'pedidos') return telaPedidos(corpo);
  if (aba === 'cards') return telaCards(corpo);
  return telaPessoas(corpo);
};

async function telaPessoas(corpo) {
  const [{ data, error }] = await Promise.all([sb.rpc('central_listar_pessoas'), carregarRH()]);
  if (error) throw error;
  cachePessoas = data || [];
  const gerenciaveis = cacheSistemas.filter((s) => s.tipo !== 'portal' && s.ativo);
  corpo.innerHTML = `<div class="ferr">
      <div class="campo-busca" style="max-width:320px">${ic('search')}<input id="pq" placeholder="Buscar nome ou e-mail…" value="${esc(filtroPessoas.q)}"></div>
      <select class="input" id="ps" style="max-width:260px"><option value="">Todos os sistemas</option>${cacheSistemas.filter((s) => s.id !== 'central').map((s) => `<option value="${esc(s.id)}" ${filtroPessoas.sistema === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
      <span class="sp" id="pn"></span>
      <button class="btn btn-primario" id="nova">${ic('user-plus')} Nova pessoa</button></div>
    <div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr><th>Pessoa</th><th>Base</th><th>Login</th><th>Último acesso</th><th>Sistemas</th></tr></thead><tbody id="pt"></tbody></table></div></div>`;
  const desenhar = () => {
    const q = norm(filtroPessoas.q);
    const l = cachePessoas.filter((p) => (!q || norm(p.nome + ' ' + p.email).includes(q))
      && (!filtroPessoas.sistema || (filtroPessoas.sistema === 'rotina' ? p.rotina : filtroPessoas.sistema === 'bh' ? p.bh : p.acessos[filtroPessoas.sistema])));
    $('#pn').textContent = `${fmtN(l.length)} pessoas`;
    $('#pt').innerHTML = l.map((p) => {
      const chips = [];
      if (p.acessos.central) chips.push('<span class="tag t-gold">Admin da Central</span>');
      for (const [sid, a] of Object.entries(p.acessos)) {
        if (sid === 'central') continue;
        const s = cacheSistemas.find((x) => x.id === sid);
        chips.push(`<span class="tag ${a.nivel === 'admin' ? 't-gold' : a.nivel === 'editar' ? 't-blue' : 't-ok'}" title="${esc(a.bases ? a.bases.join(', ') : 'Todas as bases')}">${esc(s?.nome || sid)} · ${NIVEL_NOME[a.nivel]}${a.bases ? ' · ' + a.bases.length + ' base' + (a.bases.length > 1 ? 's' : '') : ''}</span>`);
      }
      if (p.rotina) chips.push(`<span class="tag t-rot">Rotina · ${esc(rotuloRot(p))}</span>`);
      if (p.bh) chips.push(`<span class="tag t-bh">BH · ${esc(rotuloBH(p))}</span>`);
      const login = !p.tem_login ? '<span class="tag t-gray">Sem login</span>' : p.bloqueado ? '<span class="tag t-bad">Bloqueado</span>' : '<span class="tag t-ok">Ativo</span>';
      return `<tr class="lin" data-e="${esc(p.email)}"><td><div style="display:flex;gap:10px;align-items:center"><div class="avatar" style="width:32px;height:32px;font-size:11.5px">${esc(iniciais(p.nome))}</div><div><b>${esc(p.nome)}</b><div class="small muted">${esc(p.email)}</div></div></div></td>
        <td>${esc(p.base || '—')}</td><td>${login}</td><td>${p.ultimo_acesso ? dataHoraBR(p.ultimo_acesso) : '<span class="muted">nunca</span>'}</td><td class="wrap"><div style="display:flex;gap:5px;flex-wrap:wrap">${chips.join('') || '<span class="muted">—</span>'}</div></td></tr>`;
    }).join('') || `<tr><td colspan="5">${vazio('Ninguém encontrado.')}</td></tr>`;
  };
  $('#pq').oninput = (e) => { filtroPessoas.q = e.target.value; desenhar(); };
  $('#ps').onchange = (e) => { filtroPessoas.sistema = e.target.value; desenhar(); };
  $('#pt').onclick = (e) => { const tr = e.target.closest('tr[data-e]'); if (tr) editarPessoa(cachePessoas.find((p) => p.email === tr.dataset.e), gerenciaveis); };
  $('#nova').onclick = () => editarPessoa(null, gerenciaveis);
  desenhar();
}

function linhaAcessoHTML(s, a) {
  const nivel = a?.nivel || '';
  const bases = a?.bases || null;
  const ehCentral = s.id === 'central';
  return `<div class="acesso-linha" data-s="${esc(s.id)}">
    <div class="nome"><div class="mini-logo" style="--cor:${esc(s.cor || (ehCentral ? '#123552' : '#2A6BB0'))}">${ic(s.icone || 'apps')}</div>
      <div>${esc(ehCentral ? 'Administrador da Central' : s.nome)}<div class="small muted" style="font-weight:400">${esc(ehCentral ? 'Libera pessoas, aprova pedidos e edita os cards' : s.secao)}</div></div></div>
    <select class="input nivel">${ehCentral
      ? `<option value="">Não</option><option value="admin" ${nivel === 'admin' ? 'selected' : ''}>Sim</option>`
      : `<option value="">Sem acesso</option>${['ver', 'editar', 'admin'].map((n) => `<option value="${n}" ${nivel === n ? 'selected' : ''}>${NIVEL_NOME[n]}</option>`).join('')}`}</select>
    ${ehCentral ? '' : `<div class="bases ${nivel ? '' : 'hidden'}"><span class="small muted" style="align-self:center">Bases:</span>
      <button class="bchip ${!bases ? 'on' : ''}" data-b="*">Todas</button>${BASES.map((b) => `<button class="bchip ${bases && bases.includes(b) ? 'on' : ''}" data-b="${esc(b)}">${esc(b)}</button>`).join('')}</div>`}
  </div>`;
}

/* ---------- Rotina e Banco de Horas (mesmas tabelas do Painel de Gestão) ---------- */
const PERFIS_ROT = [['', 'Sem acesso'], ['lider', 'Líder'], ['controller', 'Controller'], ['executivo', 'Executivo'], ['gerente', 'Gerente'], ['admin', 'Administrador']];
const PERFIS_BH = [['', 'Sem acesso'], ['colaborador', 'Colaborador (só as próprias horas)'], ['consulta', 'Consulta'], ['executivo', 'Executivo'], ['gerente', 'Gerente'], ['administrador', 'Administrador']];
const NOME_PERFIL_ROT = Object.fromEntries(PERFIS_ROT.slice(1)); const NOME_PERFIL_BH = { colaborador: 'Colaborador', consulta: 'Consulta', executivo: 'Executivo', gerente: 'Gerente', administrador: 'Administrador' };
const REGIONAIS_ROT = { Floriano: ['Floriano', 'Bom Jesus', 'São Raimundo Nonato'], Picos: ['Picos', 'Oeiras'], 'AT Sul': ['AT Sul'] };
const REGIONAL_DE = { Floriano: 'Floriano', 'Bom Jesus': 'Floriano', 'São Raimundo Nonato': 'Floriano', Picos: 'Picos', Oeiras: 'Picos', 'AT Sul': 'AT Sul' };
const FUNCAO_ROT = { 'líder': 'lider', lider: 'lider', controller: 'controller', executivo: 'executivo', gerente: 'gerente' };
const normMatr = (t) => String(t || '').replace(/\D/g, '').replace(/^0+/, '');
let RH_OPCOES = null;
async function carregarRH() {
  if (RH_OPCOES) return RH_OPCOES;
  const { data, error } = await sb.rpc('central_rh_opcoes');
  RH_OPCOES = error ? { unidades: [], colaboradores: [], erro: erroMsg(error) } : data;
  return RH_OPCOES;
}
const rotuloRot = (p) => (p.rotina ? `${NOME_PERFIL_ROT[p.rotina] || p.rotina}${p.rot_base ? ' · ' + p.rot_base : p.rot_regional ? ' · Regional ' + p.rot_regional : ''}` : '');
const rotuloBH = (p) => { if (!p.bh) return ''; const u = RH_OPCOES?.unidades?.find((x) => x.id === p.bh_unidade_id); return `${NOME_PERFIL_BH[p.bh] || p.bh}${u ? ' · ' + u.rotulo : ''}`; };

/* ---------- sugestão para um pedido (cartão da pessoa e janela Ajustar usam a mesma) ---------- */
const BH_DA_FUNCAO = { colaborador: 'colaborador', controller: 'colaborador', lider: 'executivo', executivo: 'executivo', gerente: 'gerente' };
function hojeSP() { return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); }
function sugestaoPedido(g, existe) {
  const rh = RH_OPCOES || { unidades: [], colaboradores: [] };
  const fn = norm(g.funcao || existe?.funcao || '').toLowerCase();
  const baseP = g.base || existe?.base || '';
  const umaBase = BASES.includes(baseP) ? baseP : null;
  const quer = new Set(g.pedidos.map((x) => x.sistema));
  const acessos = {};
  for (const x of g.pedidos) {
    if (x.sistema === 'rotina' || x.sistema === 'bh') continue;
    // Reclamações: o controller classifica o tipo (Editar). O resto começa em Ver.
    acessos[x.sistema] = existe?.acessos?.[x.sistema]
      || { nivel: x.sistema === 'reclamacoes' && /control/.test(fn) ? 'editar' : 'ver', bases: umaBase ? [umaBase] : null };
  }
  const faltas = {};
  let colab = existe?.colaborador_id || null;
  if (!colab && g.matricula) colab = rh.colaboradores.find((c) => normMatr(c.matricula) === normMatr(g.matricula))?.id || null;
  if (!colab && (g.nome || existe?.nome)) colab = rh.colaboradores.find((c) => norm(c.nome) === norm(g.nome || existe.nome))?.id || null;
  const r = {};
  if (quer.has('rotina')) {
    const perfil = existe?.rotina || FUNCAO_ROT[fn] || 'lider';
    const gestor = ['gerente', 'admin'].includes(perfil);
    const reg = existe?.rot_regional || REGIONAL_DE[baseP] || null;
    const base = existe?.rot_base || (REGIONAL_DE[baseP] && baseP !== 'AT Sul' ? baseP : (baseP === 'AT Sul' ? 'AT Sul' : null));
    r.rotina = { perfil, regional: gestor ? null : reg, base: gestor ? null : base, segue_rotina: existe ? existe.rot_segue !== false : true, inicio_rotina: existe?.rot_inicio || hojeSP() };
    if (['lider', 'controller'].includes(perfil) && (!reg || !base)) faltas.rotina = 'falta a base';
    if (perfil === 'executivo' && !reg) faltas.rotina = 'falta a regional';
  }
  if (quer.has('bh')) {
    const perfil = existe?.bh || BH_DA_FUNCAO[fn] || (colab ? 'colaborador' : 'consulta');
    const unid = existe?.bh_unidade_id || rh.unidades.find((u) => u.nome === baseP)?.id || null;
    r.bh = { perfil, unidade_id: ['administrador', 'gerente', 'colaborador'].includes(perfil) ? null : unid };
    if (['executivo', 'consulta'].includes(perfil) && !unid) faltas.bh = 'falta o que ele enxerga';
    if (perfil === 'colaborador' && !colab) faltas.bh = 'falta ligar a matrícula';
  }
  if (r.rotina || r.bh) r.colaborador_id = colab;
  const pessoa = { email: g.email, nome: existe?.nome || g.nome || g.email, base: existe?.base || g.base || '', funcao: existe?.funcao || g.funcao || '' };
  return { pessoa, acessos, rh: r.rotina || r.bh ? r : null, faltas, colab };
}
function textoRotina(r) {
  if (!r) return '';
  return `${NOME_PERFIL_ROT[r.perfil] || r.perfil}${r.base ? ' · ' + r.base : r.regional ? ' · Regional ' + r.regional : ''}`;
}
function textoBH(b, colab) {
  if (!b) return '';
  const u = RH_OPCOES?.unidades?.find((x) => x.id === b.unidade_id);
  const c = colab ? RH_OPCOES?.colaboradores?.find((x) => x.id === colab) : null;
  return `${NOME_PERFIL_BH[b.perfil] || b.perfil}${u ? ' · ' + u.rotulo : ''}${c ? ' · ' + c.matricula + ' ' + primeiro(c.nome) : ''}`;
}

function editarPessoa(p, gerenciaveis, grupo = null) {
  const novo = !p;
  const sug = grupo ? sugestaoPedido(grupo, p) : null;
  p = p || { email: grupo?.email || '', nome: grupo?.nome || '', base: grupo?.base || '', funcao: grupo?.funcao || '', acessos: {}, rotina: null, bh: null, tem_login: false };
  const acessosIni = { ...p.acessos, ...(sug?.acessos || {}) };
  const central = cacheSistemas.find((s) => s.id === 'central');
  const lista = [...gerenciaveis.filter((s) => s.id !== 'central'), ...(central ? [central] : [])];
  const rh = RH_OPCOES || { unidades: [], colaboradores: [] };
  const h = hojeSP();
  // valores iniciais (num pedido, vêm da sugestão: função, base e matrícula)
  const sr = sug?.rh?.rotina; const sbh = sug?.rh?.bh;
  const v = {
    rot: sr?.perfil || p.rotina || '',
    reg: (sr ? sr.regional : p.rot_regional) || REGIONAL_DE[p.base] || '',
    base: (sr ? sr.base : p.rot_base) || '',
    segue: sr ? sr.segue_rotina : p.rot_segue !== false, inicio: sr?.inicio_rotina || p.rot_inicio || h,
    bh: sbh?.perfil || p.bh || '',
    bhUnid: (sbh ? sbh.unidade_id : p.bh_unidade_id) || '',
    colab: sug?.colab || p.colaborador_id || '',
  };
  const sugerido = !v.colab && p.nome ? rh.colaboradores.find((c) => norm(c.nome) === norm(p.nome)) : null;
  if (sugerido) v.colab = sugerido.id;
  const opc = (l, sel) => l.map(([k, r]) => `<option value="${k}" ${String(sel) === String(k) ? 'selected' : ''}>${esc(r)}</option>`).join('');
  const m = abrirModal({
    titulo: grupo ? 'Aprovar pedido de acesso' : novo ? 'Nova pessoa' : p.nome, icone: grupo ? 'user-check' : novo ? 'user-plus' : 'user', largo: true,
    corpo: `${grupo ? `<div class="aviso-pedido">${ic('info-circle')}<div>Pediu <b>${esc(grupo.sistemas_nome.join(', '))}</b>${grupo.base ? ' · ' + esc(grupo.base) : ''}${grupo.funcao ? ' · ' + esc(grupo.funcao) : ''}${grupo.matricula ? ' · matrícula ' + esc(grupo.matricula) : ''}${grupo.mensagens.length ? ` · “${esc(grupo.mensagens.join(' / '))}”` : ''}. Os campos já vêm preenchidos com a sugestão: ajuste o que precisar. Sistema pedido que ficar sem acesso é recusado.</div></div>` : ''}
      <div class="linha2"><div class="campo"><label>Nome</label><input class="input" id="enome" value="${esc(p.nome)}" maxlength="120"></div>
      <div class="campo"><label>E-mail corporativo</label><input class="input" id="eemail" value="${esc(p.email)}" ${novo && !grupo ? '' : 'readonly'} placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}"></div></div>
      <div class="linha2"><div class="campo"><label>Base</label><select class="input" id="ebase"><option value="">—</option>${[...BASES, 'AT Sul', 'Gerência'].map((b) => `<option ${p.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>
      <div class="campo"><label>Função</label><input class="input" id="efuncao" value="${esc(p.funcao || '')}" maxlength="60" placeholder="Líder, controller, executivo…"></div></div>
      <div class="grade g2 rh-blocos">
        <div class="rh-bloco" style="--cor:#C8962E"><h3>${ic('checklist')} Acompanhamento de Rotina</h3>
          <div class="campo"><label>Perfil</label><select class="input" id="rrot">${opc(PERFIS_ROT, v.rot)}</select></div>
          <div class="linha2" id="rrot-loc"><div class="campo"><label>Regional</label><select class="input" id="rreg"><option value="">—</option>${Object.keys(REGIONAIS_ROT).map((r) => `<option ${v.reg === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
            <div class="campo"><label>Base</label><select class="input" id="rbase"></select></div></div>
          <div class="linha2" id="rrot-mais"><div class="campo"><label>Início da rotina</label><input class="input" type="date" id="rinicio" value="${esc(v.inicio)}"></div>
            <div class="campo"><label>&nbsp;</label><label class="check"><input type="checkbox" id="rsegue" ${v.segue ? 'checked' : ''}> Tem rotina diária</label></div></div>
          <div class="small muted">Controller vê só os dados dele · Líder vê os dele e os dos controllers da base · Executivo vê a regional · Gerente e Administrador veem tudo.</div></div>
        <div class="rh-bloco" style="--cor:#2F6F9F"><h3>${ic('clock-hour-4')} Banco de Horas</h3>
          <div class="campo"><label>Perfil</label><select class="input" id="rbh">${opc(PERFIS_BH, v.bh)}</select></div>
          <div class="campo" id="rbh-esc"><label>Enxerga</label><select class="input" id="rbhunid"><option value="">Escolha a regional, base ou equipe…</option>${rh.unidades.map((u) => `<option value="${u.id}" ${String(v.bhUnid) === String(u.id) ? 'selected' : ''}>${esc(u.rotulo)}</option>`).join('')}</select></div>
          <div class="small muted">Colaborador vê as próprias horas e pede folga · Consulta só olha · Executivo programa e aprova folgas · Gerente vê tudo e aprova · Administrador mexe em tudo.<br><b>Líder:</b> use Executivo enxergando a base dele, para aprovar as folgas da base.</div></div>
      </div>
      <div class="rh-bloco" style="--cor:#5E7489;margin-top:12px"><h3>${ic('id-badge-2')} Cadastro no Banco de Horas</h3>
        <div class="small muted" style="margin-bottom:8px">Liga o login às horas da pessoa: ela vê o próprio saldo e pede folga, e a folga aprovada vira ausência na Rotina.${sugerido ? ' <b>Sugerido pelo nome: confira.</b>' : ''}</div>
        <div class="linha2"><div class="campo"><label>Buscar</label><input class="input" id="rcbusca" placeholder="Nome ou matrícula"></div>
          <div class="campo"><label>Pessoa no Banco de Horas</label><select class="input" id="rcolab"></select></div></div></div>
      <h3 class="tit-bloco">${ic('apps')} Sistemas da Central</h3>
      <div class="small muted">Ver: só consulta. Editar: classifica e registra nas bases marcadas. Admin: sobe bases e configura o sistema.</div>
      <div id="eacessos">${lista.map((s) => linhaAcessoHTML(s, acessosIni[s.id])).join('')}</div>
      ${rh.erro ? `<div class="erro-box" style="margin-top:10px">Não consegui ler as unidades e os cadastros do Banco de Horas: ${esc(rh.erro)}</div>` : ''}
      <div class="small muted" style="margin-top:10px">Sem acesso a nenhum sistema, o login fica bloqueado (o histórico é mantido).</div>`,
    rodape: `${!novo && p.tem_login ? `<button class="btn" id="esenha" style="margin-right:auto">${ic('key')} Nova senha provisória</button>` : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn ${grupo ? 'btn-verde' : 'btn-primario'}" id="esalvar">${ic(grupo ? 'check' : 'device-floppy')} ${grupo ? 'Aprovar e liberar' : 'Salvar'}</button>`,
  });
  const box = $('#eacessos', m);
  box.onchange = (e) => { const l = e.target.closest('.acesso-linha'); if (!l) return; const b = $('.bases', l); if (b) b.classList.toggle('hidden', !e.target.value); };
  box.onclick = (e) => {
    const c = e.target.closest('.bchip'); if (!c) return;
    const l = c.closest('.bases');
    if (c.dataset.b === '*') { $$('.bchip', l).forEach((x) => x.classList.toggle('on', x === c)); return; }
    c.classList.toggle('on'); const algum = $$('.bchip.on:not([data-b="*"])', l).length;
    $('[data-b="*"]', l).classList.toggle('on', !algum);
  };
  // Rotina: bases da regional escolhida
  const reg = $('#rreg', m); const rbase = $('#rbase', m);
  const preencheBases = () => { rbase.innerHTML = `<option value="">—</option>${(REGIONAIS_ROT[reg.value] || []).map((x) => `<option ${v.base === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}`; };
  reg.onchange = () => { v.base = ''; preencheBases(); }; preencheBases();
  // cadastro do BH
  const sel = $('#rcolab', m);
  const listaColabs = () => {
    const b = norm($('#rcbusca', m).value); const atual = sel.value || String(v.colab || '');
    const l = rh.colaboradores.filter((c) => !b || norm(c.nome).includes(b) || (normMatr(b) && normMatr(c.matricula).includes(normMatr(b))) || String(c.id) === atual);
    sel.innerHTML = `<option value="">Nenhum</option>${l.slice(0, 300).map((c) => `<option value="${c.id}" ${String(c.id) === atual ? 'selected' : ''}>${esc(c.matricula)} · ${esc(c.nome)}${c.base ? ' · ' + esc(c.base) : ''}${c.ativo === false ? ' (inativo)' : ''}</option>`).join('')}`;
  };
  $('#rcbusca', m).oninput = listaColabs; listaColabs();
  const ajusta = () => {
    const bh = $('#rbh', m).value; const rot = $('#rrot', m).value;
    $('#rbh-esc', m).classList.toggle('hidden', !bh || ['administrador', 'gerente', 'colaborador'].includes(bh));
    $('#rrot-loc', m).classList.toggle('hidden', !rot || ['gerente', 'admin'].includes(rot));
    $('#rrot-mais', m).classList.toggle('hidden', !rot);
  };
  $('#rbh', m).onchange = ajusta; $('#rrot', m).onchange = ajusta; ajusta();

  $('#esalvar', m).onclick = async (ev) => {
    const btn = ev.currentTarget;
    const acessos = {};
    $$('.acesso-linha', box).forEach((l) => {
      const nivel = $('.nivel', l).value;
      if (!nivel) { acessos[l.dataset.s] = null; return; }
      const bs = $$('.bchip.on:not([data-b="*"])', l).map((x) => x.dataset.b);
      acessos[l.dataset.s] = { nivel, bases: bs.length ? bs : null };
    });
    const pessoa = { email: $('#eemail', m).value.trim().toLowerCase(), nome: $('#enome', m).value.trim(), base: $('#ebase', m).value, funcao: $('#efuncao', m).value.trim() };
    const bh = $('#rbh', m).value; const rot = $('#rrot', m).value; const gestor = ['gerente', 'admin'].includes(rot);
    const rhDados = {
      colaborador_id: Number(sel.value) || null,
      bh: bh ? { perfil: bh, unidade_id: ['administrador', 'gerente', 'colaborador'].includes(bh) ? null : Number($('#rbhunid', m).value) || null } : null,
      rotina: rot ? { perfil: rot, regional: gestor ? null : reg.value || null, base: gestor ? null : rbase.value || null, segue_rotina: $('#rsegue', m).checked, inicio_rotina: $('#rinicio', m).value || h } : null,
    };
    if (!pessoa.nome || !pessoa.email) return toast('Preencha nome e e-mail.', 'erro');
    if (rhDados.bh && ['executivo', 'consulta'].includes(bh) && !rhDados.bh.unidade_id) return toast('No Banco de Horas, executivo e consulta precisam do que enxergam (regional, base ou equipe).', 'erro');
    if (bh === 'colaborador' && !rhDados.colaborador_id) return toast('Para o perfil Colaborador do Banco de Horas, escolha o cadastro da pessoa (matrícula).', 'erro');
    if (['lider', 'controller'].includes(rot) && (!rhDados.rotina.regional || !rhDados.rotina.base)) return toast('Na Rotina, líder e controller precisam de regional e base.', 'erro');
    if (rot === 'executivo' && !rhDados.rotina.regional) return toast('Na Rotina, executivo precisa de regional.', 'erro');
    const algum = Object.values(acessos).some(Boolean) || rhDados.bh || rhDados.rotina;
    if (!algum && grupo) return toast('Nada marcado. Para negar o pedido, use Recusar no cartão.', 'erro');
    if (!algum && !novo && !await confirmar(`<b>${esc(pessoa.nome)}</b> vai ficar sem acesso a nenhum sistema e o login será bloqueado. Continuar?`, { ok: 'Bloquear', perigo: true })) return;
    btn.disabled = true;
    try {
      const r = grupo
        ? await chamarFuncao({ acao: 'aprovar_pessoa', pessoa, acessos, rh: rhDados, ids: grupo.ids })
        : await chamarFuncao({ acao: 'salvar_pessoa', pessoa, acessos, rh: rhDados });
      fecharModal();
      if (grupo?.aoDecidir) grupo.aoDecidir(); else await rotear(); // no pedido, só tira o cartão; o resto redesenha a lista
      if (r.criado) mostrarSenha(pessoa.nome, pessoa.email, r); else toast(grupo ? 'Acesso liberado.' : 'Acessos salvos.');
    } catch (e) { toast(erroMsg(e), 'erro'); btn.disabled = false; }
  };
  const bs = $('#esenha', m);
  if (bs) bs.onclick = async () => {
    if (!await confirmar(`Gerar uma senha provisória nova para <b>${esc(p.nome)}</b>? A senha atual deixa de valer.`, { ok: 'Gerar senha' })) return;
    try { const r = await chamarFuncao({ acao: 'nova_senha', email: p.email }); mostrarSenha(p.nome, p.email, r); } catch (e) { toast(erroMsg(e), 'erro'); }
  };
}

/* ---------- pedidos: um cartão por pessoa ---------- */
function agruparPedidos(data) {
  const grupos = []; const porEmail = new Map();
  for (const x of data) {
    let g = porEmail.get(x.email);
    if (!g) { g = { email: x.email, nome: x.nome, base: x.base, funcao: x.funcao, matricula: x.matricula, criado_em: x.criado_em, pedidos: [] }; porEmail.set(x.email, g); grupos.push(g); }
    g.pedidos.push(x);
    for (const k of ['nome', 'base', 'funcao', 'matricula']) if (!g[k] && x[k]) g[k] = x[k];
  }
  const ordem = (sid) => (sid === 'rotina' ? 1e6 : sid === 'bh' ? 1e6 + 1 : cacheSistemas.find((s) => s.id === sid)?.ordem ?? 1e5);
  for (const g of grupos) {
    g.pedidos.sort((a, b) => ordem(a.sistema) - ordem(b.sistema));
    g.ids = g.pedidos.map((x) => x.id);
    g.sistemas_nome = g.pedidos.map((x) => x.sistema_nome);
    g.mensagens = [...new Set(g.pedidos.map((x) => (x.mensagem || '').trim()).filter(Boolean))];
    g.tem_login = g.pedidos.some((x) => x.tem_login);
    g.senha_propria = g.pedidos.some((x) => x.senha_propria);
  }
  return grupos;
}

function situacaoLogin(g, existe) {
  if (g.senha_propria) return '<span class="tag t-ok" title="A pessoa escolheu a senha ao pedir. O login libera quando você aprovar.">' + ic('lock-check') + ' Senha criada por ela</span>';
  if (g.tem_login || existe?.tem_login) return '<span class="tag t-blue">Já tem login</span>';
  return '<span class="tag t-gold" title="Pedido feito sem senha: ao aprovar, sai uma senha provisória para você mandar.">' + ic('key') + ' Gera senha provisória</span>';
}

function cartaoPedidoHTML(g, existe, i) {
  const sug = sugestaoPedido(g, existe);
  g.sug = sug;
  const linhas = g.pedidos.map((x) => {
    const s = cacheSistemas.find((y) => y.id === x.sistema) || {};
    const logo = `<div class="mini-logo" style="--cor:${esc(s.cor || '#2A6BB0')}">${ic(s.icone || 'apps')}</div>`;
    const marca = `<label class="ped-marca" title="Desmarque para não liberar este sistema"><input type="checkbox" data-lib checked></label>`;
    if (x.sistema === 'rotina' || x.sistema === 'bh') {
      const falta = sug.faltas[x.sistema];
      const txt = x.sistema === 'rotina' ? textoRotina(sug.rh?.rotina) : textoBH(sug.rh?.bh, sug.colab);
      return `<div class="ped-linha" data-s="${esc(x.sistema)}">${marca}<div class="nome">${logo}<b>${esc(x.sistema_nome)}</b></div>
        <div class="ped-resumo ${falta ? 'falta' : ''}">${falta ? ic('alert-triangle') + ' ' + esc(falta) : esc(txt)}</div></div>`;
    }
    const a = sug.acessos[x.sistema];
    const base1 = a.bases && a.bases.length === 1 ? a.bases[0] : '';
    return `<div class="ped-linha" data-s="${esc(x.sistema)}">${marca}<div class="nome">${logo}<b>${esc(x.sistema_nome)}</b></div>
      <select class="input" data-nivel>${['ver', 'editar', 'admin'].map((n) => `<option value="${n}" ${a.nivel === n ? 'selected' : ''}>${NIVEL_NOME[n]}</option>`).join('')}</select>
      <select class="input" data-bases><option value="">Todas as bases</option>${BASES.map((b) => `<option ${base1 === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>`;
  }).join('');
  const quem = [g.email, g.base, g.funcao, g.matricula ? 'matrícula ' + g.matricula : ''].filter(Boolean).map(esc).join(' · ');
  return `<div class="card ped-card entra" style="--i:${i}" data-e="${esc(g.email)}">
    <div class="ped-topo"><div class="avatar">${esc(iniciais(g.nome || g.email))}</div>
      <div style="flex:1;min-width:0"><b>${esc(g.nome || g.email)}</b><div class="small muted">${quem}</div></div>
      <div class="ped-quando">${situacaoLogin(g, existe)}<span class="small muted">${dataHoraBR(g.criado_em)}</span></div></div>
    ${g.mensagens.length ? `<div class="ped-msg">“${esc(g.mensagens.join(' / '))}”</div>` : ''}
    <div class="ped-linhas">${linhas}</div>
    <div class="ped-acoes"><button class="btn btn-perigo btn-mini" data-rec>${ic('x')} Recusar</button><span class="sp"></span>
      <button class="btn btn-mini" data-aj>${ic('adjustments')} Ajustar</button>
      <button class="btn btn-verde btn-mini" data-ok>${ic('check')} Aprovar ${g.pedidos.length > 1 ? 'tudo' : ''}</button></div>
  </div>`;
}

async function telaPedidos(corpo) {
  const [{ data, error }, rp] = await Promise.all([sb.rpc('central_listar_pedidos'), sb.rpc('central_listar_pessoas'), carregarRH()]);
  if (error) throw error;
  if (rp?.data) cachePessoas = rp.data;
  const grupos = agruparPedidos(data || []);
  const existeDe = (email) => cachePessoas.find((x) => x.email === email) || null;
  const contar = () => {
    const n = $$('.ped-card:not(.saindo)', corpo).length;
    App.pedidos = n;
    const b = $('#n-pedidos'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); }
    const aba = $('.aba[data-a="pedidos"]');
    if (aba) { let t = $('.n', aba); if (!t && n) { t = document.createElement('span'); t.className = 'n'; aba.appendChild(t); } if (t) { t.textContent = n; t.classList.toggle('hidden', !n); } }
    if (!$$('.ped-card', corpo).length) corpo.innerHTML = `<div class="card">${vazio('Nenhum pedido aguardando. Tudo em dia.', 'circle-check')}</div>`;
  };
  if (!grupos.length) { contar(); return; }
  corpo.innerHTML = `<div class="small muted" style="margin-bottom:12px">${ic('info-circle')} Um cartão por pessoa, com tudo o que ela pediu e a sugestão de acesso já preenchida. Confira e clique em Aprovar; para mexer em perfil, base ou matrícula, use Ajustar.</div>
    <div class="grade g2 ped-grade">${grupos.map((g, i) => cartaoPedidoHTML(g, existeDe(g.email), i)).join('')}</div>`;
  contar();

  // o cartão sai na hora; se der erro, ele volta
  const sair = (card) => { card.classList.add('saindo'); contar(); };
  const voltar = (card) => { card.classList.remove('saindo'); contar(); };
  const remover = (card) => { card.classList.add('fora'); setTimeout(() => { card.remove(); contar(); }, 260); };

  corpo.onchange = (e) => {
    const l = e.target.closest('.ped-linha');
    if (l && e.target.matches('[data-lib]')) l.classList.toggle('off', !e.target.checked);
  };
  corpo.onclick = async (e) => {
    const card = e.target.closest('.ped-card'); if (!card || card.classList.contains('saindo')) return;
    const g = grupos.find((x) => x.email === card.dataset.e); if (!g) return;
    const existe = existeDe(g.email);

    if (e.target.closest('[data-aj]')) {
      g.aoDecidir = () => remover(card);
      editarPessoa(existe, cacheSistemas.filter((s) => s.tipo !== 'portal' && s.ativo), g);
      return;
    }

    if (e.target.closest('[data-rec]')) {
      const m = abrirModal({ titulo: 'Recusar pedido', icone: 'x', corpo: `<p style="margin-top:0">Recusar tudo o que <b>${esc(g.nome || g.email)}</b> pediu (${esc(g.sistemas_nome.join(', '))})?</p><div class="campo"><label>Motivo (opcional)</label><input class="input" id="mot" maxlength="200"></div>`, rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-perigo" id="rok">Recusar</button>' });
      $('#rok', m).onclick = async () => {
        const motivo = $('#mot', m).value; fecharModal(); sair(card);
        for (const id of g.ids) {
          const { error: er } = await sb.rpc('central_recusar_pedido', { p_id: id, p_motivo: motivo });
          if (er) { voltar(card); return toast(erroMsg(er), 'erro'); }
        }
        remover(card); toast('Pedido recusado.');
      };
      return;
    }

    if (e.target.closest('[data-ok]')) {
      const sug = g.sug; const acessos = {}; const rhD = {};
      let algum = false; const faltando = [];
      for (const l of $$('.ped-linha', card)) {
        const sid = l.dataset.s; const lib = $('[data-lib]', l).checked;
        if (sid === 'rotina' || sid === 'bh') {
          if (!lib) continue;
          if (sug.faltas[sid]) faltando.push(sid === 'rotina' ? 'Rotina: ' + sug.faltas[sid] : 'Banco de Horas: ' + sug.faltas[sid]);
          rhD[sid] = sug.rh[sid]; algum = true;
        } else {
          const b = $('[data-bases]', l).value;
          acessos[sid] = lib ? { nivel: $('[data-nivel]', l).value, bases: b ? [b] : null } : null;
          if (lib) algum = true;
        }
      }
      if (!algum) return toast('Nada marcado. Para negar o pedido, use Recusar.', 'erro');
      if (faltando.length) {
        toast(faltando.join(' · ') + '. Complete aqui e aprove.', 'erro');
        g.aoDecidir = () => remover(card);
        return editarPessoa(existe, cacheSistemas.filter((s) => s.tipo !== 'portal' && s.ativo), g);
      }
      let rh;
      if (rhD.rotina || rhD.bh) { rh = { ...rhD }; if (sug.colab || rhD.bh) rh.colaborador_id = sug.colab || null; }
      sair(card);
      try {
        const r = await chamarFuncao({ acao: 'aprovar_pessoa', pessoa: sug.pessoa, acessos, rh, ids: g.ids });
        remover(card);
        if (r.criado) mostrarSenha(sug.pessoa.nome, sug.pessoa.email, r);
        else toast(`${primeiro(sug.pessoa.nome)}: acesso liberado${r.recusados ? ` (${r.recusados} não liberado${r.recusados > 1 ? 's' : ''})` : ''}.`);
      } catch (err) { voltar(card); toast(erroMsg(err), 'erro'); }
    }
  };
}

/* ---------- cards ---------- */
const ICONES_SUGERIDOS = ['message-report', 'gavel', 'repeat', 'brand-telegram', 'calendar-check', 'chart-dots-3', 'map-pin-bolt', 'timeline', 'checklist', 'clock-hour-4',
  'shield-check', 'presentation-analytics', 'users-group', 'award', 'bolt', 'tool', 'truck', 'tree', 'building-factory', 'report-analytics', 'file-spreadsheet', 'map-2', 'alert-triangle', 'apps'];
const CORES = ['#2A6BB0', '#123552', '#7B57B2', '#C0392B', '#1E8A5A', '#C8962E', '#E07B24', '#229ED9', '#0F766E', '#5E7489'];

async function telaCards(corpo) {
  const destaque = (location.hash.split('?')[1] || '');
  const secoes = [...new Set(cacheSistemas.map((s) => s.secao))];
  corpo.innerHTML = `<div class="ferr"><span class="small muted">A ordem na tela inicial segue a coluna Ordem. Card de link externo sem endereço aparece como "Em breve".</span><span class="sp"></span><button class="btn btn-primario" id="novo">${ic('plus')} Novo card</button></div>
    <div class="card" style="padding:0"><div class="tw" style="border:0"><table><thead><tr><th>Card</th><th>Seção</th><th>Tipo</th><th>Link</th><th>Acesso</th><th class="num">Ordem</th><th>Situação</th></tr></thead><tbody>
    ${cacheSistemas.filter((s) => s.id !== 'central').map((s) => `<tr class="lin ${s.id === destaque ? 'sel' : ''}" data-id="${esc(s.id)}">
      <td><div style="display:flex;gap:10px;align-items:center"><div class="icone-prev" style="width:34px;height:34px;font-size:18px;background:${esc(s.cor || '#2A6BB0')}">${s.logo_url ? `<img src="${esc(s.logo_url)}" style="width:26px;height:26px;object-fit:contain;background:#fff;border-radius:6px">` : ic(s.icone)}</div><div><b>${esc(s.nome)}</b><div class="small muted">${esc(s.descricao || '')}</div></div></div></td>
      <td>${esc(s.secao)}</td><td>${{ interno: 'Dentro da Central', portal: 'Painel de Gestão', link: 'Link externo' }[s.tipo]}</td>
      <td class="wrap small">${s.url ? esc(s.url) : '<span class="tag t-gold">Em breve</span>'}</td><td>${s.acesso === 'livre' ? 'Todos com login' : 'Só liberados'}</td><td class="num">${s.ordem}</td>
      <td>${s.ativo ? '<span class="tag t-ok">Ativo</span>' : '<span class="tag t-gray">Oculto</span>'}</td></tr>`).join('')}</tbody></table></div></div>
    <datalist id="secoes">${secoes.map((s) => `<option>${esc(s)}</option>`).join('')}</datalist>`;
  $('#novo').onclick = () => editarCard(null);
  $('tbody', corpo).onclick = (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) editarCard(cacheSistemas.find((s) => s.id === tr.dataset.id)); };
  if (destaque) { const s = cacheSistemas.find((x) => x.id === destaque); if (s) editarCard(s); }
}

function editarCard(s) {
  const novo = !s;
  s = s || { id: '', nome: '', descricao: '', secao: 'Operação da rede', icone: 'apps', logo_url: '', url: '', tipo: 'link', acesso: 'restrito', cor: '#2A6BB0', ordem: 100, ativo: true };
  const fixo = ['reclamacoes', 'rotina', 'bh'].includes(s.id);
  const m = abrirModal({
    titulo: novo ? 'Novo card' : s.nome, icone: 'layout-grid', largo: true,
    corpo: `<div class="grade g12" style="gap:20px"><div>
        <div class="small muted" style="margin-bottom:8px">Prévia</div>
        <div class="cartao" id="prev" style="cursor:default"></div>
        <div class="campo" style="margin-top:14px"><label>Logo (imagem, opcional)</label><input type="file" id="clogo" accept="image/*" class="input"><div class="small muted">PNG ou SVG quadrado. Sem logo, o card usa o ícone.</div></div>
        <div class="campo"><label>…ou endereço da imagem</label><input class="input" id="clogourl" value="${esc(s.logo_url || '')}" placeholder="https://…/logo.png"></div>
      </div><div>
        <div class="linha2"><div class="campo"><label>Nome</label><input class="input" id="cnome" value="${esc(s.nome)}" maxlength="60"></div>
        <div class="campo"><label>Identificador</label><input class="input" id="cid" value="${esc(s.id)}" ${novo ? '' : 'readonly'} placeholder="ex.: plano_seguranca"></div></div>
        <div class="campo"><label>Descrição (aparece no card)</label><input class="input" id="cdesc" value="${esc(s.descricao || '')}" maxlength="110"></div>
        <div class="linha2"><div class="campo"><label>Seção</label><input class="input" id="csecao" list="secoes" value="${esc(s.secao)}"></div>
        <div class="campo"><label>Ordem</label><input class="input" id="cordem" type="number" value="${s.ordem}"></div></div>
        <div class="linha2"><div class="campo"><label>Tipo</label><select class="input" id="ctipo" ${fixo ? 'disabled' : ''}><option value="link" ${s.tipo === 'link' ? 'selected' : ''}>Link externo (abre em outra aba)</option><option value="interno" ${s.tipo === 'interno' ? 'selected' : ''}>Dentro da Central</option><option value="portal" ${s.tipo === 'portal' ? 'selected' : ''}>Painel de Gestão</option></select></div>
        <div class="campo"><label>Quem vê</label><select class="input" id="cacesso"><option value="restrito" ${s.acesso === 'restrito' ? 'selected' : ''}>Só quem eu liberar</option><option value="livre" ${s.acesso === 'livre' ? 'selected' : ''}>Todos com login</option></select></div></div>
        <div class="campo"><label>Link</label><input class="input" id="curl" value="${esc(s.url || '')}" placeholder="https://…  (vazio = Em breve)"></div>
        <div class="campo"><label>Ícone</label><div style="display:flex;gap:6px;flex-wrap:wrap" id="cicones">${ICONES_SUGERIDOS.map((n) => `<button class="icone-btn" style="border:1px solid ${n === s.icone ? 'var(--navy)' : 'var(--line)'}" data-i="${n}" title="${n}">${ic(n)}</button>`).join('')}</div>
          <input class="input" id="cicone" value="${esc(s.icone)}" style="margin-top:6px" placeholder="nome do ícone em tabler.io/icons"></div>
        <div class="campo"><label>Cor</label><div style="display:flex;gap:6px;flex-wrap:wrap" id="ccores">${CORES.map((c) => `<button data-c="${c}" style="width:28px;height:28px;border-radius:8px;border:2px solid ${c === s.cor ? 'var(--ink)' : '#fff'};background:${c};cursor:pointer;box-shadow:0 0 0 1px var(--line)"></button>`).join('')}</div></div>
        <label class="check"><input type="checkbox" id="cativo" ${s.ativo ? 'checked' : ''}> Mostrar na tela inicial</label>
      </div></div>`,
    rodape: `${!novo && !fixo ? `<button class="btn btn-perigo" id="capagar" style="margin-right:auto">${ic('trash')} Apagar</button>` : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="csalvar">${ic('device-floppy')} Salvar</button>`,
  });
  let cor = s.cor || '#2A6BB0';
  const ler = () => ({ id: $('#cid', m).value.trim().toLowerCase(), nome: $('#cnome', m).value, descricao: $('#cdesc', m).value, secao: $('#csecao', m).value, icone: $('#cicone', m).value.trim(),
    logo_url: $('#clogourl', m).value.trim(), url: $('#curl', m).value.trim(), tipo: $('#ctipo', m).value, acesso: $('#cacesso', m).value, cor, ordem: Number($('#cordem', m).value || 100), ativo: $('#cativo', m).checked });
  const prev = () => {
    const d = ler();
    $('#prev', m).style.setProperty('--cor', cor);
    $('#prev', m).innerHTML = `<div class="topo-c">${d.logo_url ? `<div class="logo img"><img src="${esc(d.logo_url)}" alt=""></div>` : `<div class="logo">${ic(d.icone || 'apps')}</div>`}<div><h3>${esc(d.nome || 'Nome do sistema')}</h3></div></div><div class="desc">${esc(d.descricao || 'Descrição curta do que o sistema faz')}</div><div class="pe"><span class="tag t-ok">Ver</span><span class="ir">${ic(d.tipo === 'link' ? 'external-link' : 'arrow-right')}</span></div>`;
  };
  m.addEventListener('input', prev);
  $('#cnome', m).addEventListener('input', () => { if (novo) $('#cid', m).value = norm($('#cnome', m).value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30); });
  $('#cicones', m).onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; $('#cicone', m).value = b.dataset.i; $$('#cicones [data-i]', m).forEach((x) => x.style.borderColor = x === b ? 'var(--navy)' : 'var(--line)'); prev(); };
  $('#ccores', m).onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; cor = b.dataset.c; $$('#ccores [data-c]', m).forEach((x) => x.style.borderColor = x === b ? 'var(--ink)' : '#fff'); prev(); };
  $('#clogo', m).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 600 * 1024) return toast('Imagem grande demais (máx. 600 KB).', 'erro');
    const id = $('#cid', m).value.trim() || 'card';
    const caminho = `logos/${id}-${Date.now()}.${(f.name.split('.').pop() || 'png').toLowerCase()}`;
    const { error } = await sb.storage.from('central').upload(caminho, f, { upsert: true, contentType: f.type });
    if (error) return toast(erroMsg(error), 'erro');
    $('#clogourl', m).value = sb.storage.from('central').getPublicUrl(caminho).data.publicUrl; prev(); toast('Logo enviada.');
  };
  $('#csalvar', m).onclick = async () => {
    const d = ler();
    if (fixo) d.tipo = s.tipo;
    const { error } = await sb.rpc('central_salvar_sistema', { p: d });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Card salvo.'); await carregarSessao(); rotear();
  };
  const ap = $('#capagar', m);
  if (ap) ap.onclick = async () => {
    if (!await confirmar(`Apagar o card <b>${esc(s.nome)}</b>? Os acessos dele também somem.`, { ok: 'Apagar', perigo: true })) return;
    const { error } = await sb.rpc('central_apagar_sistema', { p_id: s.id });
    if (error) return toast(erroMsg(error), 'erro');
    toast('Card apagado.'); rotear();
  };
  prev();
}
