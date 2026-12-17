/* =====================================================================
   Auditoria, Ausências e Administração
   ===================================================================== */
'use strict';

/* ---------------- Auditoria ---------------- */
const stAud = { periodo: '30d', ...periodoPreset('30d'), regional: '', base: '', lider: '', atividade: '', aud: 'aprovado', soEvid: true, limite: 30 };

function podeDecidirCorrecao(x) {
  if (x.auditado_por === App.pessoa.email) return true;
  return ehPortalAdmin() && !App.usuarios.some((u) => u.email === x.auditado_por && u.ativo);
}
Paginas.auditoria = async (alvo) => {
  const st = stAud;
  if (location.hash.includes('?correcoes')) { st.aud = 'correcao'; history.replaceState(null, '', '#/auditoria'); }
  if (App.eu.perfil === 'lider' && !st.visao) st.visao = 'controllers'; // o líder audita os controllers, não a si mesmo
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Auditoria</h1><p>Todas as evidências entram aprovadas. Rejeite só o que não estiver ok: a atividade passa a contar como não cumprida.</p></div></div>
    <div class="card"><div class="filtros" id="au-filtros"></div></div>
    <div id="au-corpo" class="mt"></div>`;
  const filtros = alvo.querySelector('#au-filtros'); const corpo = alvo.querySelector('#au-corpo');
  let todas = [];
  const desenhaFiltros = () => {
    filtros.innerHTML = periodoHTML(st, ['semana', '30d', 'mes', 'mes_ant', 'livre']) + filtrosEscopoHTML(st) + `
      <div class="campo largo"><label>Atividade</label><select class="input" data-f="atividade"><option value="">Todas</option>${App.atividades.map((a) => `<option value="${a.id}" ${String(a.id) === st.atividade ? 'selected' : ''}>${esc(a.titulo)}</option>`).join('')}</select></div>
      <div class="campo"><label>Auditoria</label><select class="input" data-f="aud"><option value="aprovado" ${st.aud === 'aprovado' ? 'selected' : ''}>Aprovados</option><option value="rejeitado" ${st.aud === 'rejeitado' ? 'selected' : ''}>Rejeitados</option><option value="correcao" ${st.aud === 'correcao' ? 'selected' : ''}>Correções para decidir</option><option value="" ${st.aud === '' ? 'selected' : ''}>Todos</option></select></div>
      <div class="campo"><label>&nbsp;</label><label class="check"><input type="checkbox" id="au-evid" ${st.soEvid ? 'checked' : ''}> Só com evidência</label></div>`;
    ligarFiltros(filtros, st, async (k) => { desenhaFiltros(); st.limite = 30; if (['periodo', 'de', 'ate'].includes(k)) await buscar(); else desenhar(); });
    filtros.querySelector('#au-evid').onchange = (e) => { st.soEvid = e.target.checked; st.limite = 30; desenhar(); };
  };
  const buscar = async () => {
    carregando(corpo);
    if (st.de > st.ate) [st.de, st.ate] = [st.ate, st.de];
    todas = await buscarTudo(() => sb.from('rotina_v_auditoria').select('*').gte('data', st.de).lte('data', st.ate).order('data', { ascending: false }).order('nome').order('id'));
    desenhar();
  };
  const desenhar = async () => {
    const corr = st.aud === 'correcao';
    const lista = (corr ? todas : aplicaEscopo(todas, st)).filter((x) => (!st.atividade || x.atividade_id === Number(st.atividade))
      && (corr ? x.correcao_status === 'pendente' && podeDecidirCorrecao(x) : (!st.aud || x.auditoria === st.aud) && (!st.soEvid || x.evidencias > 0)));
    const nCorr = todas.filter((x) => x.correcao_status === 'pendente' && podeDecidirCorrecao(x)).length;
    const avisoCorr = !corr && nCorr ? `<div class="alerta info" style="margin:0 0 12px">${ic('info')}<div><b>${nCorr}</b> correção(ões) de apontamento esperando a sua decisão. <button class="link-btn" id="au-ver-corr">Ver agora</button></div></div>` : '';
    if (!lista.length) {
      corpo.innerHTML = avisoCorr + `<div class="card">${vazio(corr ? 'Nenhuma correção esperando a sua decisão.' : 'Nada para auditar com esses filtros.', 'auditoria')}</div>`;
      corpo.querySelector('#au-ver-corr')?.addEventListener('click', () => { st.aud = 'correcao'; desenhaFiltros(); desenhar(); });
      return;
    }
    const pag = lista.slice(0, st.limite);
    const regIds = pag.filter((x) => x.tipo === 'registro').map((x) => x.id);
    const lanIds = pag.filter((x) => x.tipo === 'lancamento').map((x) => x.id);
    const [er, el] = await Promise.all([
      regIds.length ? sb.from('rotina_evidencias').select('*').in('registro_id', regIds) : { data: [] },
      lanIds.length ? sb.from('rotina_evidencias').select('*').in('lancamento_id', lanIds) : { data: [] },
    ]);
    const evs = [...(er.data || []), ...(el.data || [])];
    const urls = await linksAssinados(evs.filter((e) => ehImagem(e.tipo, e.nome_arquivo) && !e.arquivo_removido).map((e) => e.caminho));
    const evDe = (x) => evs.filter((e) => (x.tipo === 'registro' ? e.registro_id : e.lancamento_id) === x.id);
    corpo.innerHTML = `${avisoCorr}<div class="small muted" style="margin-bottom:8px">${lista.length} item(ns)</div>
      ${pag.map((x) => `<div class="aud-item ${x.auditoria === 'rejeitado' ? 'rej' : ''}" data-k="${x.tipo}:${x.id}">
        <div class="aud-topo"><div><b>${esc(x.atividade)}</b> ${x.tipo === 'lancamento' ? '<span class="chip ouro">meta do mês</span>' : ''}
          <div class="muted">${esc(x.nome)} · ${esc(PERFIL_ROT[x.perfil] || '')} · ${esc(x.base || x.regional || '')} · ${DIAS_CURTO[diaSemana(x.data)]} ${fmtData(x.data)}</div></div>
          <div class="aud-acoes">${x.auditoria === 'rejeitado' ? selo('rejeitado') : '<span class="selo s-aprovado">Aprovado</span>'}
            ${x.correcao_status === 'pendente' && podeDecidirCorrecao(x)
              ? `<button class="btn btn-peq btn-primario" data-aceitar>${ic('check')} Aceitar correção</button><button class="btn btn-peq btn-perigo" data-manter>Manter rejeição</button>`
              : podeAuditar(x.usuario_id) && x.correcao_status !== 'pendente' ? (x.auditoria === 'rejeitado'
                ? `<button class="btn btn-peq" data-desfazer>Desfazer rejeição</button>`
                : `<button class="btn btn-peq btn-perigo" data-rejeitar>${ic('x')} Rejeitar</button>`) : ''}</div></div>
        ${x.texto ? `<div class="aud-texto">${esc(x.texto)}</div>` : ''}
        ${blocoCorrecao(x, false, x.tipo, x.id)}
        ${evDe(x).length ? `<div class="evid-lista">${evDe(x).map((e) => thumbHTML(e, urls[e.caminho], { removivel: ehAdmin() && !e.arquivo_removido })).join('')}</div>${ehAdmin() ? '<div class="small muted mt-s">Como administrador, o × no arquivo apaga só a imagem (o registro e o resultado continuam).</div>' : ''}` : '<div class="small muted mt-s">Sem evidência anexada.</div>'}
      </div>`).join('')}
      ${lista.length > st.limite ? `<div class="mt" style="text-align:center"><button class="btn" id="au-mais">Carregar mais (${lista.length - st.limite})</button></div>` : ''}`;
    corpo.querySelector('#au-ver-corr')?.addEventListener('click', () => { st.aud = 'correcao'; desenhaFiltros(); desenhar(); });
    corpo.querySelectorAll('[data-ver-evid]').forEach((t) => t.onclick = (ev) => {
      if (ev.target.closest('[data-tirar-evid]')) return;
      const e = evs.find((v) => v.id === Number(t.dataset.verEvid)); if (e.arquivo_removido) return; linksAssinados([e.caminho]).then((m) => verEvidencia(e, m[e.caminho]));
    });
    corpo.querySelectorAll('[data-tirar-evid]').forEach((b) => b.onclick = async (ev) => {
      ev.stopPropagation();
      const e = evs.find((v) => v.id === Number(b.dataset.tirarEvid));
      if (!e || !(await confirmar('Apagar este arquivo? A imagem sai do sistema. O registro, a situação e a auditoria continuam como estão.', { ok: 'Apagar arquivo', perigo: true }))) return;
      try { await apagarArquivoAdmin(e); toast('Arquivo apagado.', 'ok'); Object.assign(e, { arquivo_removido: true, removido_por: App.pessoa.email }); desenhar(); }
      catch (err) { toast(erroMsg(err), 'erro'); }
    });
    const mais = corpo.querySelector('#au-mais'); if (mais) mais.onclick = () => { st.limite += 30; desenhar(); };
    corpo.querySelectorAll('.aud-item').forEach((card) => {
      const [tipo, id] = card.dataset.k.split(':');
      const item = todas.find((x) => x.tipo === tipo && x.id === Number(id));
      const rej = card.querySelector('[data-rejeitar]');
      if (rej) rej.onclick = () => {
        const m = abrirModal({
          titulo: 'Rejeitar evidência',
          corpo: `<p style="margin-top:0"><b>${esc(item.atividade)}</b> · ${esc(item.nome)} · ${fmtData(item.data)}</p><p class="small muted">A atividade passa a contar como <b>não cumprida</b>. A pessoa tem 3 dias para pedir a correção, e quem decide é você.</p>
            <div class="campo"><label>Motivo (a pessoa vai ver)</label><textarea class="input" id="au-motivo" placeholder="Ex.: a foto não mostra o DDS / arquivo de outro dia"></textarea></div>`,
          rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-perigo" id="au-ok">Rejeitar</button>',
        });
        m.querySelector('#au-ok').onclick = async () => {
          const motivo = m.querySelector('#au-motivo').value.trim();
          if (!motivo) return toast('Informe o motivo.', 'erro');
          const { error } = await sb.rpc('rotina_auditar', { p_tipo: tipo, p_id: Number(id), p_rejeitar: true, p_motivo: motivo });
          if (error) return toast(erroMsg(error), 'erro');
          Object.assign(item, { auditoria: 'rejeitado', auditoria_motivo: motivo, auditado_por: App.eu.email, auditado_em: new Date().toISOString(), correcao_status: null, correcao_texto: null });
          fecharModal(); toast('Rejeitado.', 'ok'); desenhar();
        };
      };
      const desf = card.querySelector('[data-desfazer]');
      if (desf) desf.onclick = async () => {
        if (!(await confirmar('Desfazer a rejeição? A atividade volta a contar como concluída.'))) return;
        const { error } = await sb.rpc('rotina_auditar', { p_tipo: tipo, p_id: Number(id), p_rejeitar: false, p_motivo: null });
        if (error) return toast(erroMsg(error), 'erro');
        Object.assign(item, { auditoria: 'aprovado', auditoria_motivo: null });
        toast('Rejeição desfeita.', 'ok'); desenhar();
      };
      const decidir = async (aceitar) => {
        let resposta = null;
        if (!aceitar) {
          const m = abrirModal({
            titulo: 'Manter a rejeição',
            corpo: `<p style="margin-top:0"><b>${esc(item.atividade)}</b> · ${esc(item.nome)} · ${fmtData(item.data)}</p>
              <div class="corr-box" style="margin:0 0 12px"><b>Explicação da pessoa:</b> ${esc(item.correcao_texto || '')}</div>
              <p class="small muted">A decisão é final: a pessoa não pode pedir outra correção deste apontamento.</p>
              <div class="campo"><label>Por que a rejeição continua (a pessoa vai ver)</label><textarea class="input" id="au-resp"></textarea></div>`,
            rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-perigo" id="au-resp-ok">Manter rejeição</button>',
          });
          resposta = await new Promise((ok) => { m.querySelector('#au-resp-ok').onclick = () => { const v = m.querySelector('#au-resp').value.trim(); if (!v) return toast('Explique a decisão.', 'erro'); ok(v); }; m.querySelector('[data-fechar]').addEventListener('click', () => ok(undefined)); });
          if (resposta === undefined) return;
        } else if (!(await confirmar('Aceitar a correção? A rejeição cai e a atividade volta a contar como cumprida.', { ok: 'Aceitar correção' }))) return;
        const { error } = await sb.rpc('rotina_decidir_correcao', { p_tipo: tipo, p_id: Number(id), p_aceitar: aceitar, p_resposta: resposta });
        if (error) return toast(erroMsg(error), 'erro');
        fecharModal();
        Object.assign(item, { correcao_status: aceitar ? 'aceita' : 'mantida', correcao_resposta: resposta, correcao_decidido_por: App.pessoa.email, correcao_decidido_em: new Date().toISOString(), auditoria: aceitar ? 'aprovado' : item.auditoria });
        toast(aceitar ? 'Correção aceita.' : 'Rejeição mantida.', 'ok'); atualizarBadges(); desenhar();
      };
      card.querySelector('[data-aceitar]')?.addEventListener('click', () => decidir(true));
      card.querySelector('[data-manter]')?.addEventListener('click', () => decidir(false));
    });
  };
  desenhaFiltros();
  await buscar();
};

/* ---------------- Ausências ---------------- */
Paginas.ausencias = async (alvo) => {
  // quem posso lançar: gestores, a equipe toda; o líder, os controllers da base dele
  const lideres = ehGestor() ? lideresVisiveis() : meusControllers();
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Ausências</h1><p>Folga, férias, atestado ou treinamento: os dias lançados não contam na aderência. Folga de dia inteiro aprovada no Banco de Horas entra sozinha.</p></div>
      <button class="btn btn-primario" id="as-novo">${ic('mais')} Lançar ausência</button></div>
    <div class="card"><div class="filtros"><div class="campo"><label>Mostrar</label><select class="input" id="as-filtro"><option value="futuras">De hoje em diante</option><option value="todas">Todas</option></select></div></div></div>
    <div id="as-corpo" class="mt"></div>`;
  const corpo = alvo.querySelector('#as-corpo');
  const buscar = async () => {
    carregando(corpo);
    let q = sb.from('rotina_ausencias').select('*').order('data_inicio', { ascending: false });
    if (alvo.querySelector('#as-filtro').value === 'futuras') q = q.gte('data_fim', hojeSP());
    const { data, error } = await q;
    if (error) throw error;
    corpo.innerHTML = data.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Pessoa</th><th>Período</th><th>Motivo</th><th>Observação</th><th>Lançado por</th><th></th></tr></thead><tbody>
      ${data.map((a) => { const u = usuarioPorId(a.usuario_id); const dias = diasUteis(a.data_inicio, a.data_fim).length; return `<tr>
        <td class="nowrap"><b>${esc(u?.nome || '?')}</b><div class="small muted">${esc(PERFIL_ROT[u?.perfil] || '')}${u?.base || u?.regional ? ' · ' + esc(u.base || u.regional) : ''}</div></td>
        <td class="nowrap">${fmtData(a.data_inicio)}${a.data_fim !== a.data_inicio ? ` a ${fmtData(a.data_fim)}` : ''}<div class="small muted">${dias} dia(s) útil(eis)</div></td>
        <td>${esc(a.motivo)}${a.folga_id ? ' <span class="chip">vinda do Banco de Horas</span>' : ''}</td><td class="small">${esc(a.observacao || '')}</td><td class="small muted">${esc(a.lancado_por || '')}</td>
        <td class="r">${a.folga_id ? '<span class="small muted" title="Para mudar, altere a folga no Banco de Horas">pelo BH</span>' : lideres.some((x) => x.id === a.usuario_id) ? `<button class="icone-btn" data-apagar="${a.id}" title="Apagar">${ic('lixo')}</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`
      : `<div class="card">${vazio('Nenhuma ausência lançada.', 'ausencia')}</div>`;
    corpo.querySelectorAll('[data-apagar]').forEach((b) => b.onclick = async () => {
      if (!(await confirmar('Apagar esta ausência? Os dias voltam a contar na aderência.', { ok: 'Apagar', perigo: true }))) return;
      const { error: e2 } = await sb.from('rotina_ausencias').delete().eq('id', Number(b.dataset.apagar));
      if (e2) return toast(erroMsg(e2), 'erro');
      toast('Ausência apagada.'); buscar();
    });
  };
  alvo.querySelector('#as-filtro').onchange = buscar;
  alvo.querySelector('#as-novo').onclick = () => {
    const h = hojeSP();
    const m = abrirModal({
      titulo: 'Lançar ausência',
      corpo: `<div class="campo"><label>Pessoa</label><select class="input" id="as-u">${lideres.map((u) => `<option value="${u.id}">${esc(u.nome)} · ${esc(PERFIL_ROT[u.perfil] || '')}${u.base ? ' · ' + esc(u.base) : ''}</option>`).join('')}</select></div>
        <div class="linha-campos"><div class="campo"><label>De</label><input type="date" class="input" id="as-de" value="${h}"></div><div class="campo"><label>Até</label><input type="date" class="input" id="as-ate" value="${h}"></div></div>
        <div class="campo"><label>Motivo</label><select class="input" id="as-mot">${['Folga', 'Férias', 'Atestado', 'Treinamento', 'Outro'].map((x) => `<option>${x}</option>`).join('')}</select></div>
        <div class="campo"><label>Observação</label><input class="input" id="as-obs"></div>`,
      rodape: '<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="as-ok">Salvar</button>',
    });
    m.querySelector('#as-ok').onclick = async () => {
      const de = m.querySelector('#as-de').value; const ate = m.querySelector('#as-ate').value;
      if (!de || !ate || ate < de) return toast('Confira as datas.', 'erro');
      const { error } = await sb.from('rotina_ausencias').insert({ usuario_id: m.querySelector('#as-u').value, data_inicio: de, data_fim: ate, motivo: m.querySelector('#as-mot').value, observacao: m.querySelector('#as-obs').value.trim() || null, lancado_por: App.eu.email });
      if (error) return toast(erroMsg(error), 'erro');
      fecharModal(); toast('Ausência lançada.', 'ok'); buscar();
    };
  };
  await buscar();
};

/* ---------------- Administração ---------------- */
const stAdm = { aba: 'atividades', dia: 1 };

/* Configurar a Rotina (admin da Rotina): atividades, metas, armazenamento e histórico.
   Pessoas, pedidos de acesso e feriados ficam na Administração do portal (portal.js). */
Paginas.admin = async (alvo) => {
  const abas = [['atividades', 'Atividades', 'lista'], ['metas', 'Metas por pessoa', 'alvo'], ['espaco', 'Armazenamento', 'disco'], ['log', 'Histórico da Rotina', 'historico']];
  if (!abas.some(([k]) => k === stAdm.aba)) stAdm.aba = 'atividades';
  alvo.innerHTML = `
    <div class="pagina-cab"><div><h1>Configurar a Rotina</h1><p>Atividades e metas de líderes e controllers, espaço das evidências e histórico de alterações</p></div></div>
    <div class="abas">${abas.map(([k, r, i]) => `<button data-aba="${k}" class="${stAdm.aba === k ? 'ativo' : ''}">${ic(i)} ${r}</button>`).join('')}</div>
    <div id="ad-corpo"></div>`;
  alvo.querySelectorAll('.abas button').forEach((b) => b.onclick = () => { stAdm.aba = b.dataset.aba; Paginas.admin(alvo); });
  const corpo = alvo.querySelector('#ad-corpo');
  carregando(corpo);
  await carregarCadastros();
  await ({ atividades: admAtividades, metas: admMetas, espaco: admEspaco, log: admLog })[stAdm.aba](corpo, () => Paginas.admin(alvo));
};

function admAtividades(corpo, recarregar) {
  const filtros = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], ['mensal', 'Metas do mês'], ['todas', 'Todas']];
  stAdm.pub ||= 'todos';
  const lista = App.atividades.filter((a) => (stAdm.dia === 'todas' ? true : stAdm.dia === 'mensal' ? a.tipo === 'mensal' : a.tipo !== 'mensal' && a.dias_semana.includes(stAdm.dia))
      && (stAdm.pub === 'todos' || a.publico === stAdm.pub || a.publico === 'ambos'))
    .sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.ordem - b.ordem || a.id - b.id);
  const descDias = (a) => a.tipo === 'mensal' ? `Meta: ${a.meta_qtd ?? 'por pessoa'}${a.meta_ate_dia ? ` até o dia ${a.meta_ate_dia}` : ''}` : a.tipo === 'diaria' ? 'Todos os dias' : a.dias_semana.map((d) => DIAS_CURTO[d]).join(', ') + (a.tipo === 'quinzenal' ? ` · a cada 15 dias (ref. ${fmtData(a.data_referencia)})` : '');
  corpo.innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px">
      <div style="display:flex;gap:8px;flex-wrap:wrap"><div class="abas" style="margin:0">${filtros.map(([k, r]) => `<button data-dia="${k}" class="${String(stAdm.dia) === String(k) ? 'ativo' : ''}">${r}</button>`).join('')}</div>
        <div class="chave" style="align-self:center">${[['todos', 'Todos'], ['lider', 'Líder'], ['controller', 'Controller']].map(([k, r]) => `<button data-pub="${k}" class="${stAdm.pub === k ? 'ativo' : ''}">${r}</button>`).join('')}</div></div>
      <button class="btn btn-primario" id="a-nova">${ic('mais')} Nova atividade</button></div>
    <div class="small muted" style="margin-bottom:8px">${lista.filter((a) => a.ativa).length} ativa(s) · desativar encerra a atividade a partir de hoje sem apagar o histórico</div>
    <div class="card lista-ativ" style="padding:0">${lista.length ? lista.map((a, i) => `<div class="linha ${a.ativa ? '' : 'inativa'}">
      <div class="o">${i + 1}</div>
      <div class="t"><b>${esc(a.titulo)} <span class="chip ${a.publico === 'lider' ? '' : 'ouro'}">${{ lider: 'líder', controller: 'controller', ambos: 'líder e controller' }[a.publico] || 'líder'}</span> ${a.horario ? `<span class="chip">${esc(a.horario)}</span>` : ''} ${a.evidencia_obrigatoria ? `<span class="chip ouro">${ic('clipe')}evidência</span>` : ''}</b><span>${esc(TIPO_ROT[a.tipo])} · ${esc(descDias(a))} — ${esc(a.descricao || '')}</span></div>
      <label class="toggle" title="${a.ativa ? 'Ativa' : 'Inativa'}"><input type="checkbox" data-ativa="${a.id}" ${a.ativa ? 'checked' : ''}><span></span></label>
      <button class="icone-btn" data-editar="${a.id}" title="Editar">${ic('editar')}</button></div>`).join('') : vazio('Nenhuma atividade neste filtro.', 'lista')}</div>`;
  corpo.querySelectorAll('[data-dia]').forEach((b) => b.onclick = () => { stAdm.dia = /^\d$/.test(b.dataset.dia) ? Number(b.dataset.dia) : b.dataset.dia; admAtividades(corpo, recarregar); });
  corpo.querySelectorAll('[data-pub]').forEach((b) => b.onclick = () => { stAdm.pub = b.dataset.pub; admAtividades(corpo, recarregar); });
  corpo.querySelector('#a-nova').onclick = () => modalAtividade(null, recarregar);
  corpo.querySelectorAll('[data-editar]').forEach((b) => b.onclick = () => modalAtividade(App.atividades.find((a) => a.id === Number(b.dataset.editar)), recarregar));
  corpo.querySelectorAll('[data-ativa]').forEach((t) => t.onchange = async () => {
    const { error } = await sb.from('rotina_atividades').update({ ativa: t.checked }).eq('id', Number(t.dataset.ativa));
    if (error) { toast(erroMsg(error), 'erro'); t.checked = !t.checked; return; }
    toast(t.checked ? 'Atividade reativada.' : 'Atividade desativada a partir de hoje.'); recarregar();
  });
}

function modalAtividade(a, recarregar) {
  const nova = !a;
  a = a || { tipo: 'semanal', dias_semana: typeof stAdm.dia === 'number' ? [stAdm.dia] : [], evidencia_obrigatoria: false, ordem: 30, ativa: true, vigencia_inicio: hojeSP(), publico: stAdm.pub === 'controller' ? 'controller' : 'lider' };
  const m = abrirModal({
    titulo: nova ? 'Nova atividade' : 'Editar atividade',
    corpo: `<div class="campo"><label>Título</label><input class="input" id="a-tit" value="${esc(a.titulo || '')}"></div>
      <div class="campo"><label>Descrição (o que deve ser feito)</label><textarea class="input" id="a-desc">${esc(a.descricao || '')}</textarea></div>
      <div class="campo"><label>Vale para</label><select class="input" id="a-pub">${[['lider', 'Líder'], ['controller', 'Controller'], ['ambos', 'Líder e controller']].map(([k, r]) => `<option value="${k}" ${(a.publico || 'lider') === k ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="linha-campos"><div class="campo"><label>Tipo</label><select class="input" id="a-tipo">${Object.entries(TIPO_ROT).map(([k, v]) => `<option value="${k}" ${a.tipo === k ? 'selected' : ''}>${k === 'mensal' ? 'Meta do mês' : v}</option>`).join('')}</select></div>
        <div class="campo"><label>Horário (opcional)</label><input class="input" id="a-hor" value="${esc(a.horario || '')}" placeholder="08h00 às 08h15"></div></div>
      <div class="campo" id="a-bloco-dias"><label>Dias da semana</label><div class="dias-check">${[1, 2, 3, 4, 5].map((d) => `<label><input type="checkbox" value="${d}" ${a.dias_semana.includes(d) ? 'checked' : ''}>${DIAS_CURTO[d]}</label>`).join('')}</div></div>
      <div class="campo" id="a-bloco-quinz"><label>Data de uma ocorrência (as próximas são calculadas a cada 14 dias)</label><input type="date" class="input" id="a-ref" value="${a.data_referencia || ''}"></div>
      <div class="linha-campos" id="a-bloco-meta"><div class="campo"><label>Quantidade no mês (vazio = definir por pessoa)</label><input type="number" min="0" class="input" id="a-meta" value="${a.meta_qtd ?? ''}"></div>
        <div class="campo"><label>Prazo: até o dia (opcional)</label><input type="number" min="1" max="31" class="input" id="a-atedia" value="${a.meta_ate_dia ?? ''}"></div></div>
      <div class="linha-campos"><div class="campo"><label>Ordem na lista</label><input type="number" class="input" id="a-ordem" value="${a.ordem}"></div>
        <div class="campo"><label>Vale a partir de</label><input type="date" class="input" id="a-vig" value="${a.vigencia_inicio}"></div></div>
      <div class="campo"><label class="check"><input type="checkbox" id="a-evid" ${a.evidencia_obrigatoria ? 'checked' : ''}> Evidência obrigatória para concluir</label></div>`,
    rodape: `${nova ? '' : `<button class="btn btn-perigo" id="a-apagar" style="margin-right:auto">${ic('lixo')} Apagar</button>`}<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="a-ok">Salvar</button>`,
  });
  const tipo = m.querySelector('#a-tipo');
  const ajusta = () => {
    m.querySelector('#a-bloco-dias').classList.toggle('oculto', tipo.value === 'mensal' || tipo.value === 'diaria');
    m.querySelector('#a-bloco-quinz').classList.toggle('oculto', tipo.value !== 'quinzenal');
    m.querySelector('#a-bloco-meta').classList.toggle('oculto', tipo.value !== 'mensal');
  };
  tipo.onchange = ajusta; ajusta();
  m.querySelector('#a-ok').onclick = async () => {
    const t = tipo.value;
    const num = (id) => { const v = m.querySelector(id).value; return v === '' ? null : Number(v); };
    const reg = {
      titulo: m.querySelector('#a-tit').value.trim(), descricao: m.querySelector('#a-desc').value.trim() || null, tipo: t,
      horario: m.querySelector('#a-hor').value.trim() || null,
      dias_semana: t === 'mensal' ? [] : t === 'diaria' ? [1, 2, 3, 4, 5] : [...m.querySelectorAll('.dias-check input:checked')].map((i) => Number(i.value)),
      data_referencia: t === 'quinzenal' ? m.querySelector('#a-ref').value || null : null,
      meta_qtd: t === 'mensal' ? num('#a-meta') : null, meta_ate_dia: t === 'mensal' ? num('#a-atedia') : null,
      ordem: num('#a-ordem') ?? 100, vigencia_inicio: m.querySelector('#a-vig').value || hojeSP(),
      evidencia_obrigatoria: m.querySelector('#a-evid').checked,
      publico: m.querySelector('#a-pub').value,
    };
    if (!reg.titulo) return toast('Informe o título.', 'erro');
    if (t !== 'mensal' && !reg.dias_semana.length) return toast('Marque pelo menos um dia da semana.', 'erro');
    if (t === 'quinzenal' && !reg.data_referencia) return toast('Informe a data de uma ocorrência.', 'erro');
    if (t === 'quinzenal' && !reg.dias_semana.includes(diaSemana(reg.data_referencia))) return toast('A data de referência precisa cair num dos dias marcados.', 'erro');
    const q = nova ? sb.from('rotina_atividades').insert(reg) : sb.from('rotina_atividades').update(reg).eq('id', a.id);
    const { error } = await q;
    if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Atividade salva.', 'ok'); recarregar();
  };
  const ap = m.querySelector('#a-apagar');
  if (ap) ap.onclick = async () => {
    if (!(await confirmar('Apagar de vez esta atividade? Só é possível se ela nunca foi registrada. Se já tem histórico, desative.', { ok: 'Apagar', perigo: true }))) return;
    const { error } = await sb.from('rotina_atividades').delete().eq('id', a.id);
    if (error) return toast(erroMsg(error), 'erro');
    toast('Atividade apagada.'); recarregar();
  };
}

async function admMetas(corpo) {
  const metas = App.atividades.filter((a) => a.tipo === 'mensal' && a.ativa);
  const lideres = lideresVisiveis();
  const { data: ov, error } = await sb.from('rotina_metas_usuario').select('*');
  if (error) throw error;
  const val = (u, a) => ov.find((o) => o.usuario_id === u && o.atividade_id === a)?.meta_qtd ?? '';
  corpo.innerHTML = `<div class="alerta info" style="margin:0 0 14px">${ic('info')}<div>Deixe vazio para usar a meta padrão (mostrada em cinza). Use para metas que dependem da pessoa, como <b>Feedback individual = 50% do time</b>. “—” = a meta não vale para aquele perfil.</div></div>
    <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Pessoa</th>${metas.map((a) => `<th class="c">${esc(a.titulo)}</th>`).join('')}</tr></thead><tbody>
    ${lideres.map((u) => `<tr><td class="nowrap"><b>${esc(u.nome)}</b><div class="small muted">${esc(PERFIL_ROT[u.perfil] || '')} · ${esc(u.base || u.regional || '')}</div></td>${metas.map((a) => (a.publico === 'ambos' || a.publico === (u.perfil === 'controller' ? 'controller' : 'lider'))
      ? `<td class="c"><input type="number" min="0" class="input" style="width:76px;text-align:center" data-u="${u.id}" data-a="${a.id}" value="${val(u.id, a.id)}" placeholder="${a.meta_qtd ?? '?'}"></td>` : '<td class="c muted">—</td>').join('')}</tr>`).join('')}
    </tbody></table></div>
    <div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-primario" id="mt-ok">${ic('check')} Salvar metas</button></div>`;
  corpo.querySelector('#mt-ok').onclick = async () => {
    const ups = []; const dels = [];
    corpo.querySelectorAll('input[data-u]').forEach((i) => {
      const atual = val(i.dataset.u, Number(i.dataset.a));
      if (String(atual) === i.value) return;
      if (i.value === '') dels.push(i); else ups.push({ usuario_id: i.dataset.u, atividade_id: Number(i.dataset.a), meta_qtd: Number(i.value) });
    });
    try {
      if (ups.length) { const r = await sb.from('rotina_metas_usuario').upsert(ups, { onConflict: 'usuario_id,atividade_id' }); if (r.error) throw r.error; }
      for (const i of dels) { const r = await sb.from('rotina_metas_usuario').delete().eq('usuario_id', i.dataset.u).eq('atividade_id', Number(i.dataset.a)); if (r.error) throw r.error; }
      toast(ups.length + dels.length ? 'Metas salvas.' : 'Nada mudou.', 'ok');
      admMetas(corpo);
    } catch (e) { toast(erroMsg(e), 'erro'); }
  };
}

async function admEspaco(corpo) {
  const evs = await buscarTudo(() => sb.from('rotina_evidencias').select('id,caminho,tamanho,criado_em,arquivo_removido').order('id'));
  const ativos = evs.filter((e) => !e.arquivo_removido);
  const total = ativos.reduce((s, e) => s + (e.tamanho || 0), 0);
  const limite = 1024 * 1024 * 1024;
  const porMes = {};
  ativos.forEach((e) => { const k = e.criado_em.slice(0, 7); porMes[k] = (porMes[k] || 0) + (e.tamanho || 0); });
  corpo.innerHTML = `<div class="grade g2">
    <div class="card"><div class="card-tit">Espaço usado pelas evidências</div><div class="card-sub">O plano grátis do Supabase tem 1 GB de armazenamento no projeto (somando tudo que estiver nele).</div>
      <div class="kpi-val" style="font-size:30px;font-weight:800">${fmtBytes(total) || '0 KB'} <span class="small muted" style="font-weight:500">de ~1 GB · ${ativos.length} arquivos</span></div>
      <div class="trilho" style="height:10px;margin-top:10px"><div style="width:${Math.min(100, (total / limite) * 100)}%;--c:${total / limite > .8 ? '#D2453D' : total / limite > .6 ? '#D99A1E' : '#C8962E'}"></div></div>
      <div class="tabela-wrap mt"><table class="tabela"><thead><tr><th>Mês do envio</th><th class="r">Espaço</th></tr></thead><tbody>${Object.entries(porMes).sort().reverse().map(([k, v]) => `<tr><td>${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(0, 4)}</td><td class="r num">${fmtBytes(v)}</td></tr>`).join('') || '<tr><td colspan="2" class="muted">Nenhum arquivo.</td></tr>'}</tbody></table></div></div>
    <div class="card"><div class="card-tit">Apagamento automático</div><div class="card-sub">Os arquivos ficam guardados por <b>${DIAS_GUARDA} dias</b> (1 mês e 15 dias). Depois disso são apagados do armazenamento, mas o registro da atividade continua valendo.</div>
      <div class="alerta info" style="margin:0">${ic('info')}<div>A limpeza roda sozinha <b>uma vez por dia, quando um administrador abre o sistema</b>. O prazo fica em <code>js/config.js</code> (DIAS_GUARDA_EVIDENCIA).</div></div>
      <div id="ex-info" class="small muted mt"></div>
      <div class="mt"><button class="btn btn-perigo" id="ex-ok">${ic('lixo')} Apagar agora os vencidos</button></div></div></div>`;
  const vencidos = ativos.filter((e) => new Date(e.criado_em) < corteGuarda());
  corpo.querySelector('#ex-info').textContent = vencidos.length
    ? `${vencidos.length} arquivo(s) passaram de ${DIAS_GUARDA} dias · ${fmtBytes(vencidos.reduce((s, e) => s + (e.tamanho || 0), 0))} a liberar.`
    : `Nenhum arquivo passou de ${DIAS_GUARDA} dias.`;
  corpo.querySelector('#ex-ok').disabled = !vencidos.length;
  corpo.querySelector('#ex-ok').onclick = async (ev) => {
    if (!(await confirmar(`Apagar ${vencidos.length} arquivo(s) com mais de ${DIAS_GUARDA} dias? Os registros continuam valendo.`, { ok: 'Apagar', perigo: true }))) return;
    ev.target.disabled = true;
    try {
      await expurgarEvidencias(vencidos, (n, t) => { corpo.querySelector('#ex-info').textContent = `Apagados ${n} de ${t}...`; });
      toast('Arquivos vencidos apagados.', 'ok'); admEspaco(corpo);
    } catch (e) { toast(erroMsg(e), 'erro'); ev.target.disabled = false; }
  };
}

async function admLog(corpo) {
  const { data, error } = await sb.from('rotina_log').select('*').order('em', { ascending: false }).limit(500);
  if (error) throw error;
  const ents = [...new Set(data.map((l) => l.entidade))].sort();
  const pessoas = [...new Set(data.map((l) => l.usuario))].sort();
  corpo.innerHTML = `<div class="card"><div class="filtros">
      <div class="campo largo"><label>Usuário</label><select class="input" id="lg-u"><option value="">Todos</option>${pessoas.map((p) => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div class="campo"><label>Ação</label><select class="input" id="lg-a"><option value="">Todas</option><option>criou</option><option>alterou</option><option>apagou</option></select></div>
      <div class="campo"><label>O quê</label><select class="input" id="lg-e"><option value="">Tudo</option>${ents.map((e) => `<option>${esc(e)}</option>`).join('')}</select></div></div></div>
    <div id="lg-lista" class="mt"></div><div class="small muted mt-s">Mostrando as últimas 500 ações.</div>`;
  const desenhar = () => {
    const u = corpo.querySelector('#lg-u').value; const a = corpo.querySelector('#lg-a').value; const e = corpo.querySelector('#lg-e').value;
    const lista = data.filter((l) => (!u || l.usuario === u) && (!a || l.acao === a) && (!e || l.entidade === e));
    corpo.querySelector('#lg-lista').innerHTML = lista.length ? `<div class="tabela-wrap"><table class="tabela"><thead><tr><th>Quando</th><th>Usuário</th><th>Ação</th><th>O quê</th><th>Id</th><th></th></tr></thead><tbody>
      ${lista.map((l) => `<tr><td class="nowrap small">${fmtDataHora(l.em)}</td><td class="small">${esc(l.usuario)}</td><td>${esc(l.acao)}</td><td>${esc(l.entidade)}</td><td class="small muted">${esc(l.registro || '')}</td><td class="r"><button class="btn btn-peq" data-ver="${l.id}">Detalhe</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card">${vazio('Nenhuma ação registrada.', 'historico')}</div>`;
    corpo.querySelectorAll('[data-ver]').forEach((b) => b.onclick = () => { const l = data.find((x) => x.id === Number(b.dataset.ver)); abrirModal({ titulo: `${esc(l.acao)} · ${esc(l.entidade)}`, largo: true, corpo: `<pre class="json">${esc(JSON.stringify(l.detalhe, null, 2))}</pre>` }); });
  };
  corpo.querySelectorAll('select').forEach((s) => s.onchange = desenhar);
  desenhar();
}
