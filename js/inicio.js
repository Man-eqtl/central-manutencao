/* =====================================================================
   Central de Manutenção — tela inicial (cards dos sistemas)
   ===================================================================== */
'use strict';

const ICONE_SECAO = { 'Relacionamento com Cliente': 'heart-handshake', 'Operação da rede': 'bolt', 'Pessoas e rotina': 'users', 'Segurança': 'shield-check', 'Gestão e indicadores': 'chart-bar', 'Outros sistemas': 'apps' };

function saudacao() {
  const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }));
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}
function estadoCard(s) {
  const semLink = s.tipo === 'link' && !s.url;
  if (semLink) return 'embreve';
  return s.nivel ? 'livre' : 'bloqueado';
}
function linkDo(s) { return s.tipo === 'interno' ? (s.url || '#/' + s.id) : s.url; }

function logoHTML(s) {
  return s.logo_url
    ? `<div class="logo img"><img src="${esc(s.logo_url)}" alt="" loading="lazy" onerror="this.parentNode.classList.remove('img');this.parentNode.innerHTML='<i class=&quot;ti ti-${esc(s.icone)}&quot;></i>'"></div>`
    : `<div class="logo">${ic(s.icone || 'apps')}</div>`;
}

function cartaoHTML(s, i) {
  const est = estadoCard(s);
  const cor = s.cor || '#2A6BB0';
  let pe = '';
  if (est === 'embreve') pe = ehAdmin() ? `<span class="tag t-gold">${ic('link')} Falta o link</span>` : '<span class="tag t-gray">Em breve</span>';
  else if (est === 'bloqueado') pe = s.pedido_pendente ? `<span class="tag t-gold">${ic('hourglass')} Pedido enviado</span>` : `<button class="btn btn-mini" data-pedir="${esc(s.id)}">${ic('lock-open')} Pedir acesso</button>`;
  else {
    const bases = s.bases && s.bases.length ? ' · ' + s.bases.join(', ') : '';
    pe = `<span class="tag ${s.nivel === 'admin' ? 't-gold' : s.nivel === 'editar' ? 't-blue' : 't-ok'}">${NIVEL_NOME[s.nivel] || 'Ver'}${esc(bases)}</span><span id="alerta-${esc(s.id)}"></span>
      <span class="ir">${ic(s.opcoes?.length ? 'arrows-split-2' : s.tipo === 'link' ? 'external-link' : 'arrow-right')}</span>`;
  }
  return `<div class="cartao entra ${est === 'bloqueado' ? 'bloqueado' : ''} ${est === 'embreve' ? 'embreve' : ''}" style="--i:${i};--cor:${esc(cor)}" data-id="${esc(s.id)}" tabindex="0">
    ${est === 'embreve' ? '<div class="fita">EM BREVE</div>' : ''}${est === 'bloqueado' ? `<span class="cadeado">${ic('lock')}</span>` : ''}
    <div class="topo-c">${logoHTML(s)}<div><h3>${esc(s.nome)}</h3></div></div>
    <div class="desc">${esc(s.descricao || '')}</div>
    <div class="pe">${pe}</div></div>`;
}

const filtroInicio = { q: '', secao: '' };

Rotas[''] = async function inicio(alvo) {
  trilha([]);
  try { await carregarSessao(); } catch { /* usa o que já tinha */ }
  const lista = App.sistemas;
  const liberados = lista.filter((s) => s.nivel && estadoCard(s) !== 'embreve').length;
  const secoes = [...new Set(lista.map((s) => s.secao))];
  const agora = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });
  alvo.innerHTML = `
    <section class="hero entra">
      <div class="bolha b1"></div><div class="bolha b2"></div>
      <svg class="rede" viewBox="0 0 420 200" fill="none" stroke="#7FB8E8" stroke-width="1.5" aria-hidden="true">
        <path d="M10 170 L90 120 L160 140 L230 70 L300 95 L360 40 L410 60"/><path d="M40 190 L120 150 L200 165 L260 110 L330 130 L400 90"/>
        <g fill="#E7B95B" stroke="none"><circle cx="90" cy="120" r="3.5"/><circle cx="230" cy="70" r="3.5"/><circle cx="360" cy="40" r="3.5"/><circle cx="260" cy="110" r="3"/></g>
      </svg>
      <div class="ola">${esc(agora.charAt(0).toUpperCase() + agora.slice(1))}</div>
      <h1>${saudacao()}, ${esc(primeiro(App.eu.nome))}!</h1>
      <p>Você tem acesso a <b>${liberados}</b> ${liberados === 1 ? 'sistema' : 'sistemas'} da Central. Os outros aparecem com cadeado: é só pedir acesso.</p>
      <div class="chips" id="chips-hero"></div>
    </section>
    <div class="busca-cards">
      <div class="campo-busca">${ic('search')}<input id="q" placeholder="Buscar sistema…" value="${esc(filtroInicio.q)}"></div>
      <div class="filtro-chips" id="fsec"><button class="fchip ${!filtroInicio.secao ? 'on' : ''}" data-s="">Todos</button>${secoes.map((s) => `<button class="fchip ${filtroInicio.secao === s ? 'on' : ''}" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    </div>
    <div id="lista-cards"></div>`;

  const desenhar = () => {
    const q = norm(filtroInicio.q);
    const vis = lista.filter((s) => (!filtroInicio.secao || s.secao === filtroInicio.secao) && (!q || norm(s.nome + ' ' + (s.descricao || '') + ' ' + s.secao).includes(q)));
    // dentro de cada seção: liberados primeiro, depois bloqueados, depois "em breve"
    const peso = (s) => ({ livre: 0, bloqueado: 1, embreve: 2 }[estadoCard(s)]);
    let i = 0;
    $('#lista-cards').innerHTML = vis.length ? secoes.filter((sec) => vis.some((s) => s.secao === sec)).map((sec) => `
      <div class="secao-titulo entra" style="--i:${i++}">${ic(ICONE_SECAO[sec] || 'apps')} ${esc(sec)}</div>
      <div class="cards">${vis.filter((s) => s.secao === sec).sort((a, b) => peso(a) - peso(b) || a.ordem - b.ordem).map((s) => cartaoHTML(s, i++)).join('')}</div>`).join('')
      : vazio('Nenhum sistema com esse nome.', 'search');
    carregarAlertas();
  };
  $('#q').oninput = (e) => { filtroInicio.q = e.target.value; desenhar(); };
  $('#fsec').onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; filtroInicio.secao = b.dataset.s; $$('#fsec .fchip').forEach((x) => x.classList.toggle('on', x === b)); desenhar(); };
  $('#lista-cards').onclick = (e) => {
    const ped = e.target.closest('[data-pedir]');
    if (ped) { e.stopPropagation(); return pedirAcesso(ped.dataset.pedir); }
    const c = e.target.closest('.cartao'); if (!c) return;
    abrirSistema(sistemaDe(c.dataset.id));
  };
  $('#lista-cards').onkeydown = (e) => { if (e.key === 'Enter' && e.target.classList.contains('cartao')) abrirSistema(sistemaDe(e.target.dataset.id)); };
  desenhar();
  chipsHero();
};

function abrirSistema(s) {
  if (!s) return;
  const est = estadoCard(s);
  if (est === 'embreve') { if (ehAdmin()) location.hash = '#/admin/cards?' + s.id; return; }
  if (est === 'bloqueado') return;
  if (s.opcoes?.length) { escolherDestino(s); return; }
  const url = linkDo(s);
  if (s.tipo === 'interno') location.hash = url.startsWith('#') ? url : '#/' + s.id;
  else if (s.tipo === 'portal') { mostrarCarregando(`Abrindo ${s.nome}…`, true); location.href = url; }
  else window.open(url, '_blank', 'noopener');
}

// card com mais de um destino (ex.: Reincidências → painel ou bot do Telegram)
function escolherDestino(s) {
  const m = abrirModal({
    titulo: s.nome, icone: s.icone || 'apps',
    corpo: `<p class="muted" style="margin-top:0">Para onde você quer ir?</p>
      <div class="destinos">${s.opcoes.map((o, i) => `<button class="destino" data-i="${i}" style="--cor:${esc(o.cor || s.cor || '#2A6BB0')}">
        ${o.logo_url ? `<span class="ico img"><img src="${esc(o.logo_url)}" alt="" onerror="this.parentNode.classList.remove('img');this.parentNode.innerHTML='<i class=&quot;ti ti-${esc(o.icone || 'apps')}&quot;></i>'"></span>` : `<span class="ico ${o.icone === 'brand-telegram' ? 'redondo' : ''}">${ic(o.icone || 'external-link')}</span>`}<span class="txt"><b>${esc(o.nome)}</b><span>${esc(o.descricao || '')}</span></span><span class="seta">${ic('external-link')}</span></button>`).join('')}</div>`,
  });
  $('.destinos', m).onclick = (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const o = s.opcoes[Number(b.dataset.i)];
    if (o?.url) { window.open(o.url, '_blank', 'noopener'); fecharModal(); }
  };
}

function pedirAcesso(id) {
  const s = sistemaDe(id);
  const m = abrirModal({
    titulo: 'Pedir acesso', icone: 'lock-open',
    corpo: `<p style="margin-top:0">Pedido de acesso a <b>${esc(s.nome)}</b>. O administrador recebe e escolhe o que você pode ver.</p>
      <div class="campo"><label>Mensagem (opcional)</label><textarea class="input" id="pm" maxlength="400" placeholder="Para que você precisa do acesso, quais bases…"></textarea></div>`,
    rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-ouro" id="pok">' + ic('send') + ' Enviar pedido</button>',
  });
  $('#pok', m).onclick = async () => {
    const { data, error } = await sb.rpc('central_pedir', { p_sistema: id, p_mensagem: $('#pm', m).value });
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal();
    toast(data === 'ja_pendente' ? 'Você já tinha pedido esse acesso.' : data === 'ja_tem_acesso' ? 'Você já tem esse acesso.' : 'Pedido enviado ao administrador.');
    rotear();
  };
}

// números ao vivo nos cards e no topo da tela
async function carregarAlertas() {
  if (nivelDe('reclamacoes')) {
    const { data } = await sb.rpc('rc_resumo');
    const el = $('#alerta-reclamacoes');
    if (data && el) el.innerHTML = data.atrasadas ? `<span class="alerta-c"><span class="dot"></span>${fmtN(data.atrasadas)} atrasada${data.atrasadas > 1 ? 's' : ''}</span>` : '<span class="tag t-ok">Nada atrasado</span>';
    App.rcResumo = data;
  }
  if (nivelDe('juridico')) {
    const { data } = await sb.rpc('jur_resumo');
    const el = $('#alerta-juridico');
    if (data && el) el.innerHTML = data.vencidos ? `<span class="alerta-c" title="Multa em aberto: R$ ${Math.round(data.multa).toLocaleString('pt-BR')}"><span class="dot"></span>${fmtN(data.vencidos)} vencido${data.vencidos > 1 ? 's' : ''}</span>` : '<span class="tag t-ok">Nada vencido</span>';
  }
}
async function chipsHero() {
  const box = $('#chips-hero'); if (!box) return;
  const chips = [];
  if (ehAdmin()) { await atualizarPedidos(); if (App.pedidos) chips.push(`<span class="chip" data-ir="#/admin/pedidos">${ic('user-plus')} <b>${App.pedidos}</b> ${App.pedidos === 1 ? 'pedido de acesso' : 'pedidos de acesso'}</span>`); }
  if (nivelDe('reclamacoes')) {
    const { data } = await sb.rpc('rc_resumo'); App.rcResumo = data;
    if (data?.atrasadas) chips.push(`<span class="chip" data-ir="#/rc/notas?atrasadas">${ic('alert-triangle')} <b>${fmtN(data.atrasadas)}</b> reclamações atrasadas</span>`);
    if (data?.sem_tipo && ['editar', 'admin'].includes(nivelDe('reclamacoes'))) chips.push(`<span class="chip" data-ir="#/rc/classificar">${ic('tag')} <b>${fmtN(data.sem_tipo)}</b> sem tipo de reclamação</span>`);
  }
  if (!chips.length) chips.push(`<span class="chip">${ic('circle-check')} Tudo em dia por aqui</span>`);
  box.innerHTML = chips.join('');
  box.onclick = (e) => { const c = e.target.closest('[data-ir]'); if (c) location.hash = c.dataset.ir; };
}
