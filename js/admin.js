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
  const texto = r.redefinida
    ? `Olá, ${primeiro(nome)}! Sua nova senha provisória da ${CONFIG.NOME}.\nSite: ${site}\nE-mail: ${email}\nSenha provisória: ${r.senha}\nNo próximo acesso o sistema pede para você criar a sua senha.`
    : `Olá, ${primeiro(nome)}! Seu acesso à ${CONFIG.NOME} foi liberado.\nSite: ${site}\nE-mail: ${email}\nSenha provisória: ${r.senha}\nNo primeiro acesso o sistema pede para você criar a sua senha.`;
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
  const { data, error } = await sb.rpc('central_listar_pessoas');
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
      if (p.rotina) chips.push(`<span class="tag t-gray">Rotina · ${esc(p.rotina)}</span>`);
      if (p.bh) chips.push(`<span class="tag t-gray">BH · ${esc(p.bh)}</span>`);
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

function editarPessoa(p, gerenciaveis) {
  const novo = !p;
  p = p || { email: '', nome: '', base: '', funcao: '', acessos: {}, rotina: null, bh: null, tem_login: false };
  const central = cacheSistemas.find((s) => s.id === 'central');
  const lista = [...gerenciaveis.filter((s) => s.id !== 'central'), ...(central ? [central] : [])];
  const portal = (CONFIG.PORTAL_URL || '../painel-rh/') + '#/pessoas';
  const m = abrirModal({
    titulo: novo ? 'Nova pessoa' : p.nome, icone: novo ? 'user-plus' : 'user', largo: true,
    corpo: `<div class="linha2"><div class="campo"><label>Nome</label><input class="input" id="enome" value="${esc(p.nome)}" maxlength="120"></div>
      <div class="campo"><label>E-mail corporativo</label><input class="input" id="eemail" value="${esc(p.email)}" ${novo ? '' : 'readonly'} placeholder="nome@${esc(CONFIG.DOMINIO_EMAIL)}"></div></div>
      <div class="linha2"><div class="campo"><label>Base</label><select class="input" id="ebase"><option value="">—</option>${[...BASES, 'AT Sul', 'Gerência'].map((b) => `<option ${p.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div>
      <div class="campo"><label>Função</label><input class="input" id="efuncao" value="${esc(p.funcao || '')}" maxlength="60" placeholder="Líder, controller, executivo…"></div></div>
      <h3 style="margin:10px 0 2px;font-size:14px">Sistemas da Central</h3>
      <div class="small muted">Ver: só consulta. Editar: classifica e registra nas bases marcadas. Admin: sobe bases e configura o sistema.</div>
      <div id="eacessos">${lista.map((s) => linhaAcessoHTML(s, p.acessos[s.id])).join('')}</div>
      <div class="card" style="margin-top:14px;background:var(--surface-2);box-shadow:none">
        <b>Rotina e Banco de Horas</b> <span class="small muted">continuam no Painel de Gestão, onde se escolhe perfil e base.</span>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><span class="tag ${p.rotina ? 't-ok' : 't-gray'}">Rotina: ${esc(p.rotina || 'sem acesso')}</span><span class="tag ${p.bh ? 't-ok' : 't-gray'}">Banco de Horas: ${esc(p.bh || 'sem acesso')}</span>
        <a class="btn btn-mini" href="${esc(portal)}" target="_blank" rel="noopener" style="margin-left:auto">${ic('external-link')} Abrir no Painel de Gestão</a></div></div>`,
    rodape: `${!novo && p.tem_login ? `<button class="btn" id="esenha" style="margin-right:auto">${ic('key')} Nova senha provisória</button>` : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="esalvar">${ic('device-floppy')} Salvar</button>`,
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
    btn.disabled = true;
    try {
      const r = await chamarFuncao({ acao: 'salvar_pessoa', pessoa, acessos });
      fecharModal();
      if (r.criado) mostrarSenha(pessoa.nome, pessoa.email, r); else toast('Acessos salvos.');
      rotear();
    } catch (e) { toast(erroMsg(e), 'erro'); btn.disabled = false; }
  };
  const bs = $('#esenha', m);
  if (bs) bs.onclick = async () => {
    if (!await confirmar(`Gerar uma senha provisória nova para <b>${esc(p.nome)}</b>? A senha atual deixa de valer.`, { ok: 'Gerar senha' })) return;
    try { const r = await chamarFuncao({ acao: 'nova_senha', email: p.email }); mostrarSenha(p.nome, p.email, r); } catch (e) { toast(erroMsg(e), 'erro'); }
  };
}

/* ---------- pedidos ---------- */
async function telaPedidos(corpo) {
  const { data, error } = await sb.rpc('central_listar_pedidos');
  if (error) throw error;
  App.pedidos = (data || []).length; atualizarPedidos();
  if (!data.length) { corpo.innerHTML = `<div class="card">${vazio('Nenhum pedido aguardando. Tudo em dia.', 'circle-check')}</div>`; return; }
  const portal = (CONFIG.PORTAL_URL || '../painel-rh/') + '#/pessoas';
  corpo.innerHTML = `<div class="grade g2">${data.map((p, i) => {
    const s = cacheSistemas.find((x) => x.id === p.sistema) || {};
    const ehPortal = s.tipo === 'portal';
    return `<div class="card entra" style="--i:${i}" data-id="${p.id}">
      <div style="display:flex;gap:12px;align-items:center;margin-bottom:10px"><div class="avatar">${esc(iniciais(p.nome || p.email))}</div>
        <div style="flex:1;min-width:0"><b>${esc(p.nome || p.email)}</b><div class="small muted">${esc(p.email)}${p.base ? ' · ' + esc(p.base) : ''}${p.funcao ? ' · ' + esc(p.funcao) : ''}</div></div>
        <span class="tag ${p.tem_login ? 't-ok' : 't-gold'}">${p.tem_login ? 'Já tem login' : 'Login novo'}</span></div>
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"><div class="mini-logo icone-prev" style="width:34px;height:34px;font-size:18px;background:${esc(s.cor || '#2A6BB0')}">${ic(s.icone || 'apps')}</div><b>${esc(p.sistema_nome)}</b><span class="small muted" style="margin-left:auto">${dataHoraBR(p.criado_em)}</span></div>
      ${p.mensagem ? `<div class="small" style="background:var(--surface-2);border-radius:10px;padding:8px 10px;margin-bottom:10px">“${esc(p.mensagem)}”</div>` : ''}
      ${ehPortal ? `<div class="small muted" style="margin-bottom:10px">Rotina e Banco de Horas são liberados no Painel de Gestão: o pedido já aparece lá também.</div>
        <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-perigo btn-mini" data-rec>${ic('x')} Recusar</button><a class="btn btn-primario btn-mini" href="${esc(portal)}" target="_blank" rel="noopener">${ic('external-link')} Liberar no Painel de Gestão</a></div>`
      : `<div class="linha2"><div class="campo"><label>Nível</label><select class="input" data-nivel><option value="ver">Ver</option><option value="editar">Editar</option><option value="admin">Admin</option></select></div>
        <div class="campo"><label>Bases</label><select class="input" data-bases><option value="">Todas</option>${BASES.map((b) => `<option ${p.base === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></div></div>
        <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-perigo btn-mini" data-rec>${ic('x')} Recusar</button><button class="btn btn-verde btn-mini" data-ok>${ic('check')} Aprovar</button></div>`}
    </div>`;
  }).join('')}</div>`;
  corpo.onclick = async (e) => {
    const card = e.target.closest('[data-id]'); if (!card) return;
    const id = Number(card.dataset.id); const p = data.find((x) => x.id === id);
    if (e.target.closest('[data-ok]')) {
      const b = $('[data-bases]', card).value;
      try {
        const r = await chamarFuncao({ acao: 'aprovar', id, nivel: $('[data-nivel]', card).value, bases: b ? [b] : null });
        if (r.criado) mostrarSenha(p.nome || p.email, p.email, r); else toast('Acesso liberado.');
        telaPedidos(corpo);
      } catch (err) { toast(erroMsg(err), 'erro'); }
    }
    if (e.target.closest('[data-rec]')) {
      const m = abrirModal({ titulo: 'Recusar pedido', corpo: '<div class="campo"><label>Motivo (opcional)</label><input class="input" id="mot" maxlength="200"></div>', rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-perigo" id="rok">Recusar</button>' });
      $('#rok', m).onclick = async () => {
        const { error } = await sb.rpc('central_recusar_pedido', { p_id: id, p_motivo: $('#mot', m).value });
        if (error) return toast(erroMsg(error), 'erro');
        fecharModal(); toast('Pedido recusado.'); telaPedidos(corpo);
      };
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
