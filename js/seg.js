/* =====================================================================
   Central de Manutenção — Planos de Segurança  (#/seg)
   PMS, Ciclo +10, Anjo da Guarda, Altas Horas e DSS: realizado x meta de
   cada pessoa, mês a mês. As três bases sobem pela aba "Atualizar bases".
   Nenhum dado fica neste arquivo: pessoas, metas e registros vêm do banco.
   ===================================================================== */
'use strict';

const SEG_ID = 'plano_seguranca';           // identificador do card na Central
const SEG_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEG_CARGO = { gerente: 'Gerente', executivo: 'Executivo', lider: 'Líder', outros: 'Técnico' };
const SEG_REG0 = ['Floriano', 'Picos', 'AT Sul', 'Gerência'];
const SEG_AREA0 = 'Manutenção Sul';
// regionais e áreas saem do cadastro: área nova aparece nos filtros assim que alguém dela é cadastrado
const segArea = (p) => p.area || SEG_AREA0;
const segAreas = () => [...new Set(SEG.d.pessoas.map(segArea))].sort((a, b) => a.localeCompare(b));
const segRegs = () => [...new Set([...SEG_REG0, ...SEG.d.pessoas.map((p) => p.regional)])];
const SEG_PLANO = {
  pms: { n: 'PMS', i: 'clipboard-check', d: 'Inspeções dinâmicas + estáticas registradas no PMS.' },
  ciclo: { n: 'Ciclo +10', i: 'repeat', d: 'Inspeções dinâmicas feitas dentro de cada ciclo: 1 a 10, 11 a 20 e 21 ao último dia. A meta do mês é a mesma do PMS.' },
  anjo: { n: 'Anjo da Guarda', i: 'shield-heart', d: 'Registros "Anjos da Guarda" do formulário Jornada de Segurança.' },
  altas: { n: 'Altas Horas', i: 'moon-stars', d: 'Registros "Altas Horas" da Jornada de Segurança, mais as inspeções dinâmicas do PMS feitas a partir das 19h por executivos e gerente (que também contam no Ciclo +10 e no PMS).' },
  dds: { n: 'DSS', i: 'messages', d: 'Diálogo Semanal de Segurança, mais os DSS lançados no PMS. O mesmo DSS lançado nos dois, no mesmo dia, conta uma vez só. Reprovado no PMS não conta.' },
};
const SEG_PLANOS = Object.keys(SEG_PLANO);
const SEG_FONTE = { pms: 'Ações PMS Realizadas', jornada: 'Jornada de Segurança', dds: 'Diálogo Semanal de Segurança' };
const SEG_NOITE = '19:00';                  // dinâmica a partir desta hora também é Altas Horas
const SEG = { d: null, ix: null, per: '', reg: '', cargo: '', eq: '', evo: 'media', mr: 'ciclo', cic: '', area: '', rep: { fora: [], txt: {} } };

/* ---------- visual próprio do módulo (entra uma vez) ---------- */
(function cssSeg() {
  if (document.getElementById('seg-css')) return;
  const s = document.createElement('style'); s.id = 'seg-css';
  s.textContent = `
  .splanos{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
  .splano{display:flex;flex-direction:column;text-align:left;font:inherit;color:inherit;cursor:pointer;padding:16px 16px 12px;transition:box-shadow .25s,transform .25s}
  .splano:hover{box-shadow:var(--shadow-up);transform:translateY(-2px)}
  .splano:focus-visible,.scel:focus-visible,.slk:focus-visible{outline:3px solid var(--sky);outline-offset:2px}
  .splano .t{display:flex;align-items:center;gap:7px;font-weight:700;font-size:13.5px;color:var(--navy)} .splano .t .ti{font-size:18px;color:var(--gold-dark)}
  .splano .v{font-size:34px;font-weight:800;letter-spacing:-.02em;line-height:1.1;margin-top:8px} .splano .p{font-size:12.5px;color:var(--ink-2)}
  .sbar{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:3px;margin-top:12px}
  .sbar .c{height:44px;display:flex;align-items:flex-end;background:var(--line-2);border-radius:3px;overflow:hidden} .sbar .c i{display:block;width:100%;min-height:2px}
  .sbar .l{font-size:10.5px;text-align:center;color:var(--ink-2);margin-top:3px} .sbar .on .l{font-weight:800;color:var(--navy)} .sbar .on .c{box-shadow:0 0 0 2px var(--navy)}
  .sb-ok{background:var(--ok)} .sb-warn{background:#E0A23A} .sb-bad{background:var(--bad)} .sb-na{background:#C5CFDA}
  .sc-ok{color:#17694A} .sc-warn{color:#8A5A10} .sc-bad{color:#9B2A1F} .sc-na{color:var(--ink-3)}
  .scel{display:inline-block;min-width:66px;border:0;border-radius:8px;padding:5px 8px;text-align:center;font:inherit;line-height:1.2;color:var(--ink)} .scel b{font-size:13.5px} .scel small{display:block;font-size:11px}
  .scel{position:relative} .sag{position:absolute;top:-8px;right:-12px;display:inline-flex;align-items:center;gap:1px;background:var(--navy);color:#fff;border-radius:9px;padding:2px 6px 2px 4px;font-size:11px;font-weight:700;line-height:1.1} .sag .ti{font-size:11px;color:var(--gold)} .sag.solto{position:static;margin-right:4px}
  .sf-ok{background:var(--ok-soft);color:#17694A} .sf-warn{background:var(--warn-soft);color:#8A5A10} .sf-bad{background:var(--bad-soft);color:#9B2A1F} .sf-na{background:#F3F5F8;color:#5E7084}
  .tw:has(.stab){max-height:none} .modal .stab td,.modal .stab th{padding:7px 5px}
  .stab td,.stab th{text-align:center} .stab td:first-child,.stab th:first-child{text-align:left;position:sticky;left:0;z-index:1;background:#fff} .stab th:first-child{z-index:2;background:#DCEBF8}
  .stab tr.tot td{background:#F1F5FA;font-weight:700}
  .slk{border:0;background:transparent;padding:0;font:inherit;font-weight:700;color:var(--navy);cursor:pointer;text-align:left} .slk:hover{text-decoration:underline}
  .sleg{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:var(--ink-2);margin-top:10px} .sleg i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:5px;vertical-align:-1px}
  .slin{display:grid;grid-template-columns:120px minmax(0,1fr) 46px;gap:10px;align-items:center;font-size:13px;margin-bottom:9px} .slin .tr{height:12px;border-radius:6px;background:var(--line-2);overflow:hidden} .slin .tr div{height:100%;border-radius:6px} .slin .v{text-align:right;font-weight:800}
  .saten{display:grid;gap:8px} .saten>div{display:grid;grid-template-columns:minmax(0,150px) minmax(0,1fr);gap:10px;font-size:13px;border-bottom:1px solid var(--line-2);padding-bottom:8px} .saten>div:last-child{border:0}
  .mr1{display:grid;grid-template-columns:minmax(280px,340px) minmax(0,1fr);gap:14px;margin-bottom:14px}
  .mrg{display:flex;flex-direction:column;background:linear-gradient(150deg,var(--navy-2),var(--navy) 60%,#1C507E);color:#fff;border:0} .mrg h3{font-size:15px} .mrg .cap{color:#C9DAEB;margin:0}
  .mrg svg{display:block;width:100%;max-width:290px;margin:6px auto 0} .mrg .arco{transition:stroke-dashoffset 1s var(--ease)}
  .mrn{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:auto;padding-top:12px;text-align:center} .mrn b{display:block;font-size:22px;line-height:1.1} .mrn span{font-size:12px;color:#C9DAEB}
  .mrb{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(76px,1fr);gap:10px;overflow-x:auto;padding-top:4px}
  .mrb>div{text-align:center;background:var(--surface-2);border-radius:12px;padding:10px 6px} .mrb .q{font-size:20px;font-weight:800} .mrb .n{font-size:12.5px;font-weight:700;color:var(--navy);line-height:1.2;min-height:30px;display:grid;place-items:center;margin-top:6px}
  .mrb .cols{height:150px;display:flex;align-items:flex-end;justify-content:center;gap:6px;margin-top:6px;border-bottom:2px solid var(--line)} .mrb .cols div{width:min(28px,40%);display:flex;flex-direction:column;justify-content:flex-end;height:100%;font-size:12.5px;font-weight:700} .mrb .cols i{display:block;border-radius:6px 6px 0 0;min-height:2px;animation:mrsobe .7s var(--ease) both;transform-origin:bottom}
  @keyframes mrsobe{from{transform:scaleY(0)}} @keyframes mrcresce{from{transform:scaleX(0)}}
  .mrp{display:grid;grid-template-columns:26px minmax(0,190px) minmax(0,1fr) 86px 62px 66px;gap:12px;align-items:center;padding:9px 2px;border-bottom:1px solid var(--line-2);font-size:13px} .mrp:last-child{border:0} .mrp.cab{font-size:12px;font-weight:700;color:var(--ink-2);padding-top:0} .mrp .r{text-align:right} .mrp>.ti{font-size:21px}
  .mrt{position:relative;height:22px;background:var(--line-2);border-radius:6px} .mrt i{position:absolute;left:0;top:0;bottom:0;border-radius:6px;animation:mrcresce .8s var(--ease) both;transform-origin:left} .mrt u{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-3px;border-radius:2px;background:var(--navy-2)}
  .mr3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px} .mr3 .mrt{height:14px;overflow:hidden} .mr3 small{display:block;font-size:12px;color:var(--ink-2);margin-top:3px}
  .mrc{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center} .mrc .sep{width:1px;height:24px;background:var(--line);margin:0 4px}
  @media(max-width:900px){.mr1{grid-template-columns:1fr}} @media(max-width:640px){.mrp{grid-template-columns:22px minmax(0,1fr) 50px 44px 60px;gap:6px 8px} .mrp>.mrt,.mrp>.mr3{grid-column:2/-1;grid-row:2} .mrp.cab{font-size:11px} .mrp.cab span:nth-child(3){display:none}}
  .srep{background:#fff;border-radius:16px;box-shadow:var(--shadow);overflow:hidden;color:var(--ink)}
  .srep header{display:flex;justify-content:space-between;align-items:center;gap:16px;background:linear-gradient(110deg,var(--navy-2),var(--navy) 60%,#1C507E);color:#fff;padding:16px 24px} .srep header h2{margin:0;font-size:24px;line-height:1.15} .srep header p{margin:3px 0 0;color:#C9DAEB;font-size:13.5px} .srep header .pq{text-align:right;font-size:13px;color:#C9DAEB} .srep header .pq b{display:block;color:var(--gold);font-size:21px}
  .srep .dn{padding:18px 24px 14px;display:grid;grid-template-columns:minmax(0,1fr);gap:18px} .srep h4{margin:0 0 9px;font-size:15px;color:var(--navy)}
  .rk{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px} .rk>div{background:var(--surface-2);border-radius:12px;padding:12px 14px} .rk>div:first-child{background:var(--navy-3);color:#fff} .rk b{display:block;font-size:30px;font-weight:800;line-height:1.1} .rk span{font-size:12.5px;color:var(--ink-2)} .rk>div:first-child span{color:#C9DAEB}
  .rg{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:8px} .rg>div{text-align:center;background:var(--surface-2);border-radius:12px;padding:10px 5px} .rg svg{display:block;width:100%;max-width:138px;margin:4px auto 0} .rg b{font-size:13.5px;color:var(--navy)} .rg small{display:block;font-size:12px;color:var(--ink-2)}
  .rd{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(17px,1fr);gap:3px;overflow-x:auto} .rd>div{text-align:center;font-size:11px;color:var(--ink-2)} .rd .c{height:112px;display:flex;flex-direction:column;justify-content:flex-end;font-weight:700;color:var(--ink)} .rd .c i{display:block} .rd .c i:first-of-type{border-radius:4px 4px 0 0} .rd .z{color:#B4C0CD}
  .r2{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:24px} .r2>div,.r1{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-content:start}
  .rp{display:grid;grid-template-columns:minmax(0,1fr) repeat(6,52px);gap:3px 5px;align-items:center;font-size:12.5px} .rp .h{font-size:11.5px;font-weight:700;color:var(--ink-2);text-align:center;line-height:1.15} .rp .k{text-align:center;border-radius:6px;padding:3px 0;font-weight:700} .rp .m{background:none}
  .rtx{background:var(--gold-soft);border-radius:12px;padding:12px 16px;font-size:14px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere} .srep footer{padding:0 24px 14px;font-size:12px;color:var(--ink-3)}
  .rcf{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:18px;margin-bottom:14px} .rcf textarea{min-height:104px}
  .srep.cheio{position:fixed;inset:0;display:grid;align-items:center;z-index:90;border-radius:0;overflow:auto;box-shadow:none} .srep.cheio .fol,.srep.papel .fol{width:1280px;margin:0 auto} .srep .sx{display:none} .srep.cheio .sx{display:grid;position:fixed;right:14px;bottom:14px;width:44px;height:44px;border-radius:50%;border:0;background:var(--navy);color:#fff;place-items:center;font-size:20px;cursor:pointer;opacity:.75}
  @media screen and (max-width:900px){.srep:not(.cheio) .r2,.rcf{grid-template-columns:minmax(0,1fr)}} @media screen and (max-width:640px){.srep:not(.cheio) .rk{grid-template-columns:1fr 1fr}.srep:not(.cheio) .rp{grid-template-columns:minmax(0,1fr) repeat(6,38px);font-size:11.5px}.srep:not(.cheio) .rp .h{font-size:10px;overflow-wrap:anywhere}.srep:not(.cheio) .dn,.srep:not(.cheio) header{padding:14px}.srep:not(.cheio) .rg{grid-template-columns:1fr 1fr}}
  @media print{@page{size:A4 landscape;margin:5mm} html:has(body.simpr){background:#fff} body.simpr>*:not(#app),body.simpr .topo,body.simpr main>*:not(#s-corpo),body.simpr #s-corpo>*:not(.srep){display:none!important} body.simpr,body.simpr main{padding:0!important;margin:0!important;max-width:none!important;background:#fff} body.simpr{height:auto;min-height:0} body.simpr #app,body.simpr main{display:block;min-height:0} body.simpr .srep{box-shadow:none;border-radius:0;height:195mm;overflow:hidden} body.simpr *{print-color-adjust:exact;-webkit-print-color-adjust:exact;animation:none!important}}
  .saviso{display:flex;gap:9px;align-items:flex-start;background:var(--gold-soft);color:#6B4B0E;border-radius:12px;padding:10px 14px;margin-bottom:14px;font-size:13px} .saviso .ti{font-size:18px}
  .smeta input{width:64px;text-align:center;padding:6px} .smeta .tri{display:inline-flex;gap:4px} .smeta .tri input{width:46px}
  @media(max-width:1100px){.splanos{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media(max-width:640px){.splanos{gap:10px}.splano{padding:12px}.splano .v{font-size:27px}.saten>div{grid-template-columns:1fr;gap:2px}.slin{grid-template-columns:84px minmax(0,1fr) 42px}.filtros{flex-wrap:wrap}}`;
  document.head.appendChild(s);
})();

/* =====================================================================
   Cálculo
   ===================================================================== */
const sYM = (iso) => String(iso).slice(0, 7);
const sFimMes = (ym) => { const [a, m] = ym.split('-').map(Number); return `${ym}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}`; };
const sCiclo = (iso) => { const d = Number(iso.slice(8, 10)); return d <= 10 ? 0 : d <= 20 ? 1 : 2; };
const sNomeMes = (ym) => `${SEG_MES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
const sSoma = (v) => (Array.isArray(v) ? v.reduce((a, x) => a + Number(x || 0), 0) : Number(v || 0));
// 100% só quando fechou mesmo; 99,6% não vira 100%
const sPct = (cump, meta) => (meta ? (cump >= meta ? 100 : Math.min(99, Math.round((100 * cump) / meta))) : null);
// grupo (cards, bases, regionais): total feito ÷ meta, pode passar de 100%. No Ciclo +10 soma o que cada pessoa fez dentro de cada ciclo
const sPctT = (real, meta) => (meta ? (real >= meta ? Math.round((100 * real) / meta) : Math.min(99, Math.round((100 * real) / meta))) : null);
const sFx = (p) => (p == null ? 'na' : p >= 100 ? 'ok' : p >= 70 ? 'warn' : 'bad');
const sFeito = (pl) => (pl === 'ciclo' ? 'no ciclo certo' : 'feitos');
const sTxt = (p) => (p == null ? '—' : p + '%');

const segDssPMS = (r) => r.fonte === 'pms' && ['DSS', 'DDS'].includes(norm(r.tipo));
const segAguarda = (r) => /^AGUARDANDO/.test(norm(r.status));
const segReprov = (r) => /^REPROVADO/.test(norm(r.status));
// DSS do PMS que já está no Diálogo Semanal: mesma pessoa, mesmo dia, um para um
function segMarcarDobra() {
  const n = {}; const k = (r) => r.pessoa + '|' + r.data;
  SEG.d.registros.forEach((r) => { if (r.fonte === 'dds') n[k(r)] = (n[k(r)] || 0) + 1; });
  SEG.d.registros.forEach((r) => { r.dobra = segDssPMS(r) && !segReprov(r) && n[k(r)] > 0; if (r.dobra) n[k(r)]--; });
}
// de qual plano cada registro faz parte
function segPlanosDo(r) {
  const t = norm(r.tipo);
  if (segReprov(r)) return [];               // reprovado não conta em plano nenhum
  if (r.fonte === 'pms') return t === 'INSPECAO DINAMICA' ? (r.hora && r.hora >= SEG_NOITE ? ['pms', 'ciclo', 'altas'] : ['pms', 'ciclo']) : t === 'INSPECAO ESTATICA' ? ['pms'] : segDssPMS(r) && !r.dobra ? ['dds'] : [];
  if (r.fonte === 'jornada') return /^ANJOS? DA GUARDA/.test(t) ? ['anjo'] : t === 'ALTAS HORAS' ? ['altas'] : [];
  return r.fonte === 'dds' ? ['dds'] : [];
}
function segIndexar() {
  const ix = {}; const ag = {};
  segMarcarDobra();
  SEG.d.registros.forEach((r) => segPlanosDo(r).forEach((pl) => {
    const c = (((ix[r.pessoa] ||= {})[pl] ||= {})[sYM(r.data)] ||= [0, 0, 0]);
    c[pl === 'ciclo' ? sCiclo(r.data) : 0]++;
    if (segAguarda(r)) (((ag[r.pessoa] ||= {})[pl] ||= {})[sYM(r.data)] ||= [0, 0, 0])[pl === 'ciclo' ? sCiclo(r.data) : 0]++;
  }));
  SEG.ix = ix; SEG.ag = ag;
  SEG.ate = SEG.d.registros.map((r) => r.data).concat((SEG.d.cargas || []).map((c) => c.ate).filter(Boolean)).filter((x) => x <= hojeISO()).sort().pop() || '';
  // meses com dado, do primeiro ao último
  const ms = [...new Set(SEG.d.registros.map((r) => sYM(r.data)))].filter((m) => m <= sYM(SEG.ate || '9999-12')).sort();
  SEG.meses = [];
  if (ms.length) { let [a, m] = ms[0].split('-').map(Number); const ult = ms[ms.length - 1]; for (;;) { const k = `${a}-${String(m).padStart(2, '0')}`; SEG.meses.push(k); if (k >= ult) break; if (++m > 12) { m = 1; a++; } } }
  if (!SEG.per || !segPeriodos().some((p) => p[0] === SEG.per)) SEG.per = [...SEG.meses].reverse().find((k) => !segParcial(k)) || SEG.meses[SEG.meses.length - 1] || '';
}
const segParcial = (ym) => sFimMes(ym) > SEG.ate;
const segFechados = (ano) => { const t = SEG.meses.filter((m) => m.startsWith(ano)); const f = t.filter((m) => !segParcial(m)); return f.length ? f : t; };
function segPeriodos() {
  const anos = [...new Set(SEG.meses.map((m) => m.slice(0, 4)))].reverse();
  return anos.flatMap((a) => { const f = segFechados(a); return [[a, `Ano de ${a} (${SEG_MES[+f[0].slice(5) - 1]} a ${SEG_MES[+f[f.length - 1].slice(5) - 1]})`], ...SEG.meses.filter((m) => m.startsWith(a)).reverse().map((m) => [m, sNomeMes(m) + (segParcial(m) ? ' · em andamento' : '')])]; });
}
const segMesesPer = () => (SEG.per.length === 4 ? segFechados(SEG.per) : [SEG.per]);
const segNomePer = () => (SEG.per.length === 4 ? segPeriodos().find((p) => p[0] === SEG.per)[1].toLowerCase() : sNomeMes(SEG.per));

const segNoTime = (p, ym) => (!p.inicio || p.inicio <= ym) && (!p.fim || ym <= p.fim);
const segCargo = (p, ym) => [...(p.cargos || [])].sort((a, b) => (a.de < b.de ? 1 : -1)).find((c) => c.de <= ym)?.cargo || [...(p.cargos || [])].sort((a, b) => (a.de < b.de ? -1 : 1))[0]?.cargo || 'outros';
const segUltMes = (p, ms) => [...ms].reverse().find((m) => segNoTime(p, m)) || ms[ms.length - 1];
function segMeta(pl, p, ym) {
  const m = SEG.d.metas[pl]; if (!m || !segNoTime(p, ym) || (m.desde && ym < m.desde)) return null;
  const v = m[segCargo(p, ym)]; return v == null || !sSoma(v) ? null : v;
}
// uma pessoa, um plano, um mês. val = o que vale para a meta: no Ciclo +10, só o feito dentro de cada ciclo
function segItem(pl, p, ym) {
  const c = SEG.ix[p.id]?.[pl]?.[ym] || [0, 0, 0]; const v = segMeta(pl, p, ym); const real = sSoma(c); const agc = SEG.ag[p.id]?.[pl]?.[ym] || [0, 0, 0]; const ag = sSoma(agc);
  if (v == null) return { ag, agc, val: real, meta: 0, real, cump: 0, c, m: null };
  const cump = Array.isArray(v) ? v.reduce((a, x, i) => a + Math.min(c[i], x), 0) : Math.min(real, v);
  return { ag, agc, val: Array.isArray(v) ? cump : real, meta: sSoma(v), real, cump, c, m: v, ciclos: Array.isArray(v) ? v.filter((x, i) => x && c[i] >= x).length : null };
}
// pct = aderência da pessoa (o excesso de um mês não cobre a falta de outro); tot = resultado do grupo
function segSoma(pl, ps, ms, so = null) {
  const t = { meta: 0, real: 0, cump: 0, fora: 0, ag: 0, val: 0 };
  ps.forEach((p) => ms.forEach((m) => { if (so && !so(p, m)) return; const x = segItem(pl, p, m); if (x.meta) { t.ag += x.ag; t.meta += x.meta; t.real += x.real; t.cump += x.cump; t.val += x.val; } else t.fora += x.real; }));
  t.pct = sPct(t.cump, t.meta); t.tot = sPctT(t.val, t.meta); return t;
}
// média do grupo: cada plano entra até 100%, para um não esconder o outro
const sMed = (v) => { const x = v.filter((q) => q != null).map((q) => Math.min(100, q)); return x.length ? Math.floor(x.reduce((a, q) => a + q, 0) / x.length) : null; };
const segMediaG = (ps, ms) => sMed(SEG_PLANOS.map((pl) => segSoma(pl, ps, ms).tot));
// aderência geral = média simples dos planos que têm meta
function segMedia(ps, ms) { const v = SEG_PLANOS.map((pl) => segSoma(pl, ps, ms).pct).filter((x) => x != null); return v.length ? Math.floor(v.reduce((a, x) => a + x, 0) / v.length) : null; }
function segPessoas() {
  const ms = segMesesPer(); const ult = SEG.meses[SEG.meses.length - 1];
  return SEG.d.pessoas.filter((p) => ms.some((m) => segNoTime(p, m)) && (!SEG.area || segArea(p) === SEG.area) && (!SEG.reg || p.regional === SEG.reg) && (!SEG.cargo || segCargo(p, segUltMes(p, ms)) === SEG.cargo) && (!SEG.eq || segNoTime(p, ult)));
}

/* =====================================================================
   Casca
   ===================================================================== */
async function segCarregar(forcar = false) {
  if (SEG.d && !forcar) return;
  const { data, error } = await sb.rpc('seg_ler'); if (error) throw error;
  SEG.d = data; segIndexar();
}
const segAdm = () => ehAdmin() || nivelDe(SEG_ID) === 'admin';   // a Conferência é só do administrador
const segImporta = () => segAdm() && !!SEG.d?.pode_importar;       // subir base também
const segNomeArea = () => { const a = SEG.area || (segAreas().length === 1 ? segAreas()[0] : ''); return a === SEG_AREA0 ? 'Gerência de Manutenção Sul' : a || 'Todas as áreas'; };
const segEdita = () => !!SEG.d?.pode_editar;
const segIr = (aba) => { const h = '#/seg/' + aba; if (location.hash === h || window.SEG_PREVIA) Rotas.seg($('#conteudo'), [aba]); else location.hash = h; };
const sOp = (lista, v) => lista.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');

Rotas.seg = async function seg(alvo, partes) {
  if (!nivelDe(SEG_ID)) { location.hash = '#/'; return; }
  await segCarregar(partes[1] === 'recarregar');
  const s = sistemaDe(SEG_ID); const tem = SEG.meses.length > 0;
  const abas = [['geral', 'layout-dashboard', 'Visão geral'], ['meta', 'target-arrow', 'Meta × Real'], ['evolucao', 'timeline', 'Mês a mês'], ['ciclo', 'repeat', 'PMS e Ciclo +10'], ['report', 'presentation', 'Report'], ...(segAdm() ? [['conferencia', 'zoom-check', 'Conferência']] : []), ['equipe', 'users', 'Equipe e metas']];
  if (segImporta()) abas.push(['atualizar', 'cloud-upload', 'Atualizar bases']);
  let aba = abas.some((a) => a[0] === partes[0]) ? partes[0] : 'geral';
  if (!tem && !['equipe', 'atualizar'].includes(aba)) aba = segImporta() ? 'atualizar' : 'geral';
  trilha([s?.nome || 'Planos de Segurança', abas.find((a) => a[0] === aba)[2]]);
  const ate = (f) => (SEG.d.cargas || []).find((c) => c.fonte === f)?.ate;
  const filtra = tem && !['equipe', 'atualizar'].includes(aba);
  alvo.innerHTML = `<div class="cab-modulo"><div class="logo" style="--cor:${esc(s?.cor || '#123552')}">${ic(s?.icone || 'shield-check')}</div>
      <div><h1>Planos de Segurança</h1><div class="sub">${segAreas().length === 1 ? esc(segNomeArea()) : `${segAreas().length} áreas`} · ${tem ? `PMS até ${diaMes(ate('pms') || SEG.ate)} · Jornada até ${diaMes(ate('jornada') || SEG.ate)} · DSS até ${diaMes(ate('dds') || SEG.ate)}` : 'nenhuma base enviada ainda'}</div></div></div>
    <div class="abas">${abas.map(([k, i, n]) => `<button class="aba ${k === aba ? 'on' : ''}" data-a="${k}">${ic(i)} ${n}</button>`).join('')}</div>
    ${filtra ? `<div class="filtros">
      ${aba === 'evolucao' ? '' : `<div class="campo"><label for="sper">Período</label><select class="input" id="sper">${sOp(segPeriodos(), SEG.per)}</select></div>`}
      ${segAreas().length > 1 ? `<div class="campo"><label for="sarea">Área</label><select class="input" id="sarea">${sOp([['', 'Todas'], ...segAreas().map((a) => [a, a])], SEG.area)}</select></div>` : ''}
      <div class="campo"><label for="sreg">Regional</label><select class="input" id="sreg">${sOp([['', 'Todas'], ...segRegs().map((r) => [r, r])], SEG.reg)}</select></div>
      <div class="campo"><label for="scar">Cargo</label><select class="input" id="scar">${sOp([['', 'Todos'], ...Object.entries(SEG_CARGO)], SEG.cargo)}</select></div>
      <div class="campo"><label for="seq">Equipe</label><select class="input" id="seq">${sOp([['', 'Todos do ano'], ['atual', 'Só a equipe atual']], SEG.eq)}</select></div></div>` : ''}
    <div id="s-corpo"></div>`;
  $('.abas', alvo).onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) segIr(b.dataset.a); };
  [['#sper', 'per'], ['#sarea', 'area'], ['#sreg', 'reg'], ['#scar', 'cargo'], ['#seq', 'eq']].forEach(([q, k]) => { const x = $(q, alvo); if (x) x.onchange = () => { SEG[k] = x.value; segIr(aba); }; });
  const corpo = $('#s-corpo', alvo);
  if (!tem && aba === 'geral') { corpo.innerHTML = `<div class="card">${vazio('Ainda não há dados. O administrador precisa subir as bases.', 'inbox')}</div>`; return; }
  await ({ geral: sGeral, meta: sMetaReal, report: sReport, evolucao: sEvolucao, ciclo: sCiclos, conferencia: sConferencia, equipe: sEquipe, atualizar: sAtualizar }[aba])(corpo);
  corpo.addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) segPessoa(b.dataset.p); });
};
const sAviso = () => (SEG.per.length === 7 && segParcial(SEG.per) ? `<div class="saviso">${ic('hourglass')}<span><b>${sNomeMes(SEG.per)} está em andamento</b>, com dados até ${dataBR(SEG.ate)}. A meta mostrada é a do mês inteiro.</span></div>` : '');
const sLeg = (extra = '') => `<div class="sleg"><span><i class="sb-ok"></i>Cumpriu a meta</span><span><i class="sb-warn"></i>70% a 99%</span><span><i class="sb-bad"></i>Abaixo de 70%</span><span><i class="sb-na"></i>Sem meta</span>${extra}</div>`;
const sNomeBt = (p, sub = '') => `<button class="slk" data-p="${esc(p.id)}">${esc(p.curto)}</button>${sub ? `<div class="small muted">${sub}</div>` : ''}`;
const sAg = (n) => (n ? `<span class="sag" title="${fmtN(n)} aguardando análise no PMS">${ic('hourglass')}${fmtN(n)}</span>` : '');
const sLegAg = (n) => (n ? `<span>${sAg(n).replace('class="sag"', 'class="sag solto"').replace(fmtN(n) + '</span>', 'n</span>')} Quantos aguardam análise no PMS. Já contam; saem se forem reprovados</span>` : '');
// ciclo e altas horas repetem inspeções do PMS: o total de verdade é PMS + DSS
const segAgTotal = (ps, ms) => segSoma('pms', ps, ms).ag + segSoma('dds', ps, ms).ag;
const sAvisoAg = (ps, ms) => { const n = segAgTotal(ps, ms); if (!n) return ''; const q = ps.map((p) => [p, segAgTotal([p], ms)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
  return `<div class="saviso">${ic('hourglass')}<span><b>${fmtN(n)} ${n > 1 ? 'registros aguardam' : 'registro aguarda'} análise no PMS.</b> Já contam na aderência, mas saem se forem reprovados. ${q.map(([p, k]) => `${esc(p.curto)} ${k}`).join(', ')}.</span></div>`; };
const sCel = (x) => (x.meta ? `<span class="scel sf-${sFx(sPct(x.cump, x.meta))}"><b>${sTxt(sPct(x.cump, x.meta))}</b><small>${fmtN(x.val)} de ${fmtN(x.meta)}</small>${sAg(x.ag)}</span>` : `<span class="scel sf-na">—</span>`);
const sSubPessoa = (p, ms) => { const u = segUltMes(p, ms); const saiu = p.fim && p.fim < SEG.meses[SEG.meses.length - 1]; return `${SEG_CARGO[segCargo(p, u)]} · ${esc(p.base)}${saiu ? ` · até ${sNomeMes(p.fim)}` : ''}`; };

/* =====================================================================
   1. Visão geral
   ===================================================================== */
function sGeral(corpo) {
  const ms = segMesesPer(); const ps = segPessoas(); const ano = SEG.per.slice(0, 4); const doAno = SEG.meses.filter((m) => m.startsWith(ano));
  const L = ps.map((p) => ({ p, c: Object.fromEntries(SEG_PLANOS.map((pl) => [pl, segSoma(pl, [p], ms)])), g: segMedia([p], ms) })).sort((a, b) => (b.g ?? -1) - (a.g ?? -1) || a.p.curto.localeCompare(b.p.curto));
  const T = Object.fromEntries(SEG_PLANOS.map((pl) => [pl, segSoma(pl, ps, ms)]));
  // quem não registrou nada num plano em que tinha meta
  const zero = L.map((l) => [l.p, SEG_PLANOS.filter((pl) => l.c[pl].meta && !l.c[pl].real)]).filter((x) => x[1].length);
  const grupo = (tit, chaves, filtro) => `<div class="card"><h3>${tit}</h3><div class="cap">Média dos planos com meta, cada um até 100%</div>${chaves.map(([k, n]) => { const q = filtro(k); return q == null ? '' : `<div class="slin"><b>${esc(n)}</b><div class="tr"><div class="sb-${sFx(q)}" style="width:${q}%"></div></div><span class="v sc-${sFx(q)}">${q}%</span></div>`; }).join('')}</div>`;
  // por cargo: vale o cargo que a pessoa tinha em cada mês
  const porCargo = (k) => { const v = SEG_PLANOS.map((pl) => segSoma(pl, ps, ms, (p, m) => segCargo(p, m) === k).tot); return sMed(v); };
  corpo.innerHTML = `${sAviso()}${sAvisoAg(ps, ms)}
    <div class="splanos">${SEG_PLANOS.map((pl) => { const t = T[pl]; return `<button class="card splano" data-plano="${pl}" title="${esc(SEG_PLANO[pl].d)}"><span class="t">${ic(SEG_PLANO[pl].i)} ${SEG_PLANO[pl].n}</span>
        <span class="v sc-${sFx(t.tot)}">${sTxt(t.tot)}</span><span class="p">${t.meta ? `${fmtN(t.val)} ${sFeito(pl)} · meta ${fmtN(t.meta)}` : 'sem meta no filtro'}</span>
        <span class="sbar">${doAno.map((m) => { const q = segSoma(pl, ps, [m]).tot; return `<span class="${m === SEG.per ? 'on' : ''}" title="${sNomeMes(m)}: ${sTxt(q)}"><span class="c"><i class="sb-${sFx(q)}" style="height:${Math.min(100, q ?? 0)}%"></i></span><span class="l" style="display:block">${SEG_MES[+m.slice(5) - 1][0]}</span></span>`; }).join('')}</span></button>`; }).join('')}</div>
    ${sLeg(sLegAg(segAgTotal(ps, ms)))}
    <div class="card" style="margin-top:16px"><div class="ferr" style="margin-bottom:6px"><div><h3>Aderência de cada pessoa · ${segNomePer()}</h3><div class="cap" style="margin:0">Clique no nome para ver o ano da pessoa</div></div>
      <span class="sp" style="display:flex;gap:6px;flex-wrap:wrap">${podeWhats() ? `<button class="btn btn-verde btn-mini" id="swh">${ic('brand-whatsapp')} Copiar para o WhatsApp</button>` : ''}${window.SEG_PREVIA ? '' : `<button class="btn btn-mini" id="sxl">${ic('file-spreadsheet')} Excel</button>`}</span></div>
      <div class="tw"><table class="stab"><thead><tr><th>Pessoa</th><th>Média</th>${SEG_PLANOS.map((pl) => `<th>${SEG_PLANO[pl].n}</th>`).join('')}</tr></thead><tbody>
      ${L.map((l) => `<tr><td>${sNomeBt(l.p, sSubPessoa(l.p, ms))}</td><td><b class="sc-${sFx(l.g)}" style="font-size:16px">${sTxt(l.g)}</b></td>${SEG_PLANOS.map((pl) => `<td>${sCel(l.c[pl])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="7">${vazio('Ninguém neste filtro.')}</td></tr>`}
      ${L.length ? `<tr class="tot"><td>Gerência</td><td>${sTxt(segMediaG(ps, ms))}</td>${SEG_PLANOS.map((pl) => `<td>${T[pl].meta ? `${sTxt(T[pl].tot)} · ${fmtN(T[pl].val)} de ${fmtN(T[pl].meta)}` : '—'}</td>`).join('')}</tr>` : ''}</tbody></table></div>
      <div class="small muted" style="margin-top:8px">No Ciclo +10 só conta o que foi feito dentro de cada ciclo.</div></div>
    <div class="grade g3" style="margin-top:14px">
      <div class="card"><h3>Sem nenhum registro</h3><div class="cap">Tinha meta em ${segNomePer()} e não registrou</div>${zero.length ? `<div class="saten">${zero.map(([p, v]) => `<div>${sNomeBt(p)}<span>${v.map((x) => SEG_PLANO[x].n).join(', ')}</span></div>`).join('')}</div>` : vazio('Todo mundo registrou algo em cada plano.', 'circle-check')}</div>
      ${grupo('Por cargo', Object.entries(SEG_CARGO), porCargo)}
      ${grupo('Por regional', segRegs().map((r) => [r, r]), (r) => segMediaG(ps.filter((p) => p.regional === r), ms))}</div>`;
  corpo.onclick = (e) => { const b = e.target.closest('[data-plano]'); if (b) { SEG.evo = b.dataset.plano; segIr('evolucao'); } };
  const w = $('#swh', corpo); if (w) w.onclick = async () => { const ok = await copiar(segTexto(L, T, ps, ms)); toast(ok ? 'Texto copiado. É só colar no grupo.' : 'Não consegui copiar.', ok ? 'ok' : 'erro'); };
  const x = $('#sxl', corpo); if (x) x.onclick = segExcel;
}
function segTexto(L, T, ps, ms) {
  const b = (q) => ({ ok: '🟢', warn: '🟡', bad: '🔴', na: '⚪' }[sFx(q)]);
  return `*Planos de Segurança · GM Sul · ${segNomePer()}*${SEG.per.length === 7 && segParcial(SEG.per) ? `\n_Em andamento, dados até ${dataBR(SEG.ate)}_` : ''}\n\n`
    + SEG_PLANOS.filter((pl) => T[pl].meta).map((pl) => `${b(T[pl].tot)} ${SEG_PLANO[pl].n}: *${sTxt(T[pl].tot)}* (${T[pl].val} ${sFeito(pl)}, meta ${T[pl].meta})`).join('\n')
    + (segAgTotal(ps, ms) ? `\n⏳ ${segAgTotal(ps, ms)} aguardando análise no PMS (já contados)` : '')
    + `\n\n*Aderência por pessoa*\n` + L.filter((l) => l.g != null).map((l) => `${b(l.g)} ${l.p.curto}: ${l.g}%`).join('\n');
}
function segExcel() {
  const linhas = [];
  SEG.d.pessoas.forEach((p) => SEG.meses.forEach((m) => { if (!segNoTime(p, m)) return; SEG_PLANOS.forEach((pl) => { const x = segItem(pl, p, m); if (x.meta) linhas.push({ Pessoa: p.nome, Cargo: SEG_CARGO[segCargo(p, m)], Base: p.base, Regional: p.regional, 'Mês': m, Plano: SEG_PLANO[pl].n, Meta: x.meta || '', Realizado: x.real, 'Conta para a meta': x.meta ? x.cump : '', 'Aderência %': sPct(x.cump, x.meta) ?? '' }); }); }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhas), 'Aderência'); XLSX.writeFile(wb, `Planos de seguranca ${hojeISO().replace(/-/g, '')}.xlsx`);
}

/* =====================================================================
   Meta × Real: velocímetro, colunas por base e barra de cada pessoa
   ===================================================================== */
// uma pessoa num plano, no período; cic = '' (mês inteiro) ou 0, 1, 2
function segMR(pl, p, ms, cic) {
  const t = { p, meta: 0, real: 0, cump: 0, ag: 0 }; const porCiclo = pl === 'ciclo' && (cic === '' || ms.length > 1);
  ms.forEach((m) => { const x = segItem(pl, p, m); if (!x.meta) return;
    if (pl === 'ciclo' && cic !== '') { t.meta += x.m[cic]; t.real += x.c[cic]; t.cump += Math.min(x.c[cic], x.m[cic]); t.ag += x.agc[cic]; } else { t.meta += x.meta; t.real += x.real; t.cump += x.cump; t.ag += x.ag; } });
  t.val = porCiclo ? t.cump : t.real; t.pct = sPct(t.cump, t.meta);
  t.desvio = t.cump < t.meta ? t.cump - t.meta : t.val - t.meta;   // o que falta, ou o que passou
  return t;
}
const segJunta = (L) => { const t = { meta: 0, real: 0, cump: 0, ag: 0, val: 0 }; L.forEach((x) => ['meta', 'real', 'cump', 'ag', 'val'].forEach((k) => { t[k] += x[k]; })); t.pct = sPctT(t.val, t.meta); return t; };
function sVeloc(q) {
  const qa = Math.min(100, q ?? 0);
  const comp = Math.PI * 100; const cor = { ok: '#4CC38A', warn: '#E7B95B', bad: '#F0605D', na: '#7FB8E8' }[sFx(q)];
  const a = Math.PI * (1 - 0.7); const pt = (r) => `${(120 + r * Math.cos(a)).toFixed(1)} ${(122 - r * Math.sin(a)).toFixed(1)}`;
  return `<svg viewBox="0 0 240 150" role="img" aria-label="Aderência de ${sTxt(q)}"><path d="M20 122A100 100 0 0 1 220 122" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="20" stroke-linecap="round"/>
    ${q ? `<path class="arco" d="M20 122A100 100 0 0 1 220 122" fill="none" stroke="${cor}" stroke-width="20" stroke-linecap="round" stroke-dasharray="${comp.toFixed(1)}" stroke-dashoffset="${comp.toFixed(1)}" data-ate="${(comp * (1 - qa / 100)).toFixed(1)}"/>` : ''}
    <path d="M${pt(86)}L${pt(114)}" stroke="#fff" stroke-width="2"/><text x="${(120 + 74 * Math.cos(a)).toFixed(0)}" y="${(126 - 74 * Math.sin(a)).toFixed(0)}" fill="#C9DAEB" font-size="11" text-anchor="middle">70%</text>
    <text x="120" y="118" fill="#fff" font-size="46" font-weight="800" text-anchor="middle">${sTxt(q)}</text><text x="20" y="147" fill="#C9DAEB" font-size="12" text-anchor="middle">0</text><text x="214" y="147" fill="#C9DAEB" font-size="12" text-anchor="middle">100%</text></svg>`;
}
function sMetaReal(corpo) {
  const pl = SEG.mr; const cic = pl === 'ciclo' ? SEG.cic : ''; const ms = segMesesPer(); const ps = segPessoas();
  const L = ps.map((p) => segMR(pl, p, ms, cic)).filter((x) => x.meta).sort((a, b) => a.pct - b.pct || a.desvio - b.desvio || a.p.curto.localeCompare(b.p.curto));
  const T = segJunta(L); const ok = L.filter((x) => x.pct >= 100).length; const falta = T.meta - T.cump;
  const G = [...new Set([...BASES, 'AT Sul', 'Gerência', ...SEG.d.pessoas.map((p) => p.base)])].map((b) => [b, segJunta(L.filter((x) => x.p.base === b))]).filter((x) => x[1].meta);
  const mxG = Math.max(1, ...G.flatMap(([, t]) => [t.meta, t.val])); const mxP = Math.max(1, ...L.flatMap((x) => [x.meta, x.val]));
  const nomeC = ['1º ciclo', '2º ciclo', '3º ciclo']; const onde = `${SEG_PLANO[pl].n}${cic !== '' ? ` · ${nomeC[cic]}` : ''} · ${segNomePer()}`;
  const tri = pl === 'ciclo' && cic === '';   // mês inteiro: uma barra para cada ciclo
  const pc = (c) => sTxt(segJunta(ps.map((p) => segMR('ciclo', p, ms, c))).pct);
  corpo.innerHTML = `${sAviso()}<div class="mrc">${SEG_PLANOS.map((k) => `<button class="fchip ${k === pl ? 'on' : ''}" data-mr="${k}">${SEG_PLANO[k].n}</button>`).join('')}
      ${pl === 'ciclo' ? `<span class="sep"></span>${[['', 'Mês inteiro'], [0, '1º ciclo'], [1, '2º ciclo'], [2, '3º ciclo']].map(([k, n]) => `<button class="fchip ${k === cic ? 'on' : ''}" data-cic="${k}">${SEG.per.length === 4 && k === '' ? 'Todos os ciclos' : n} · ${pc(k)}</button>`).join('')}` : ''}</div>
    ${L.length ? `<div class="mr1"><div class="card mrg"><h3>${SEG_PLANO[pl].n}</h3><div class="cap">${cic !== '' ? nomeC[cic] + ' · ' : ''}${segNomePer()}</div>${sVeloc(T.pct)}
        <div class="mrn"><div><b>${fmtN(T.val)}</b><span>${tri || (pl === 'ciclo' && ms.length > 1) ? 'no ciclo certo' : 'feitos'}</span></div><div><b>${fmtN(T.meta)}</b><span>meta</span></div><div><b>${ok} de ${L.length}</b><span>cumpriram</span></div></div></div>
      <div class="card"><h3>Por base</h3><div class="cap">${esc(SEG_PLANO[pl].n)}: meta e realizado de quem é da base</div><div class="mrb">${G.map(([b, t]) => `<div><div class="q sc-${sFx(t.pct)}">${sTxt(t.pct)}</div><div class="cols"><div>${t.meta}<i style="height:${(78 * t.meta) / mxG}%;background:#A9CBE8"></i></div><div>${t.val}<i style="height:${(78 * t.val) / mxG}%;background:var(--navy-3)"></i></div></div><div class="n">${esc(b)}</div></div>`).join('')}</div>
        <div class="sleg"><span><i style="background:#A9CBE8"></i>Meta</span><span><i style="background:var(--navy-3)"></i>${tri ? 'Feito no ciclo certo' : 'Realizado'}</span></div></div></div>
    <div class="card"><h3>Por pessoa · ${onde}</h3><div class="cap">Quem está mais longe da meta aparece primeiro. ${tri ? 'Cada barra é um ciclo do mês.' : 'O traço escuro marca a meta.'}</div>
      <div class="mrp cab"><span></span><span>Pessoa</span><span></span><span class="r">${tri ? 'No ciclo certo' : 'Feito / meta'}</span><span class="r">Desvio</span><span class="r">Aderência</span></div>
      ${L.map((x) => { const f = sFx(x.pct); return `<div class="mrp">${ic(f === 'ok' ? 'circle-check-filled' : f === 'warn' ? 'alert-circle-filled' : 'circle-x-filled', `style="color:var(--${f})"`)}<div>${sNomeBt(x.p, sSubPessoa(x.p, ms))}</div>
        ${tri ? `<div class="mr3">${[0, 1, 2].map((c) => { const y = segMR(pl, x.p, ms, c); return `<div title="${nomeC[c]}: ${y.real} de ${y.meta}"><div class="mrt"><i class="sb-${sFx(y.pct)}" style="width:${y.pct ?? 0}%"></i></div><small>${c + 1}º · <b>${y.real}</b> de ${y.meta}</small></div>`; }).join('')}</div>` : `<div class="mrt"><i class="sb-${f}" style="width:${(100 * x.val) / mxP}%"></i><u style="left:${(100 * x.meta) / mxP}%"></u></div>`}<div class="r"><b>${x.val}</b> / ${x.meta}</div><div class="r sc-${x.desvio < 0 ? 'bad' : 'ok'}"><b>${x.desvio > 0 ? '+' : x.desvio < 0 ? '−' : ''}${Math.abs(x.desvio)}</b></div><div class="r sc-${f}"><b>${sTxt(x.pct)}</b></div></div>`; }).join('')}
      ${sLeg(T.ag ? `<span>${T.ag} aguardando análise, já contados</span>` : '')}
      <div class="small muted" style="margin-top:8px">${falta ? `Faltaram ${fmtN(falta)} para cada um cumprir a sua meta.` : 'Todos cumpriram.'}</div></div>` : `<div class="card">${vazio('Ninguém tem meta deste plano no filtro.')}</div>`}`;
  corpo.onclick = (e) => { const b = e.target.closest('[data-mr],[data-cic]'); if (!b) return; if (b.dataset.mr) SEG.mr = b.dataset.mr; else SEG.cic = b.dataset.cic === '' ? '' : Number(b.dataset.cic); segIr('meta'); };
  requestAnimationFrame(() => requestAnimationFrame(() => { const a = $('.arco', corpo); if (a) a.style.strokeDashoffset = a.dataset.ate; }));
}

/* =====================================================================
   2. Mês a mês
   ===================================================================== */
function sEvolucao(corpo) {
  const ano = (SEG.per || SEG.meses[SEG.meses.length - 1]).slice(0, 4); const ms = SEG.meses.filter((m) => m.startsWith(ano)); const k = SEG.evo; const fe = segFechados(ano);
  const ult = SEG.meses[SEG.meses.length - 1];
  const ps = SEG.d.pessoas.filter((p) => ms.some((m) => segNoTime(p, m)) && (!SEG.area || segArea(p) === SEG.area) && (!SEG.reg || p.regional === SEG.reg) && (!SEG.cargo || segCargo(p, segUltMes(p, ms)) === SEG.cargo) && (!SEG.eq || segNoTime(p, ult)));
  const cel = (q, m, gr = false) => { if (k === 'media') { const v = gr ? segMediaG(q, [m]) : segMedia(q, [m]); return `<span class="scel sf-${sFx(v)}" style="min-width:52px"><b>${sTxt(v)}</b>${sAg(segAgTotal(q, [m]))}</span>`; }
    const x = gr ? segSoma(k, q, [m]) : segItem(k, q[0], m); const v = gr ? x.tot : sPct(x.cump, x.meta); return x.meta ? `<span class="scel sf-${sFx(v)}" style="min-width:52px"><b>${fmtN(x.val)}</b><small>de ${x.meta}</small>${sAg(x.ag)}</span>` : `<span class="scel sf-na" style="min-width:52px">—</span>`; };
  const anoP = (q) => (k === 'media' ? segMedia(q, fe) : segSoma(k, q, fe).pct); const anoG = k === 'media' ? segMediaG(ps, fe) : segSoma(k, ps, fe).tot;
  const L = ps.filter((p) => k === 'media' || ms.some((m) => segItem(k, p, m).meta)).sort((a, b) => (anoP([b]) ?? -1) - (anoP([a]) ?? -1));
  corpo.innerHTML = `<div class="filtro-chips" style="margin-bottom:12px">${[['media', 'Média dos planos'], ...SEG_PLANOS.map((p) => [p, SEG_PLANO[p].n])].map(([x, n]) => `<button class="fchip ${x === k ? 'on' : ''}" data-k="${x}">${n}</button>`).join('')}</div>
    <div class="card"><h3>${k === 'media' ? 'Média dos planos com meta' : SEG_PLANO[k].n} · ${ano}</h3><div class="cap">${k === 'media' ? 'Média simples da aderência em cada plano que tem meta para o cargo' : esc(SEG_PLANO[k].d)}</div>
    <div class="tw"><table class="stab"><thead><tr><th>Pessoa</th>${ms.map((m) => `<th>${SEG_MES[+m.slice(5) - 1]}${segParcial(m) ? '*' : ''}</th>`).join('')}<th>Ano</th></tr></thead><tbody>
    ${L.map((p) => `<tr><td>${sNomeBt(p, sSubPessoa(p, ms))}</td>${ms.map((m) => `<td>${segNoTime(p, m) ? cel([p], m) : ''}</td>`).join('')}<td><b class="sc-${sFx(anoP([p]))}">${sTxt(anoP([p]))}</b></td></tr>`).join('')}
    <tr class="tot"><td>Gerência</td>${ms.map((m) => `<td>${cel(ps, m, true)}</td>`).join('')}<td>${sTxt(anoG)}</td></tr></tbody></table></div>
    ${sLeg('<span>Vazio: fora do time no mês</span>' + sLegAg(segAgTotal(ps, ms)))}${ms.some(segParcial) ? `<div class="small muted" style="margin-top:6px">* Mês em andamento (dados até ${dataBR(SEG.ate)}). Não entra na coluna Ano.</div>` : ''}</div>`;
  $('.filtro-chips', corpo).onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) { SEG.evo = b.dataset.k; segIr('evolucao'); } };
}

/* =====================================================================
   3. PMS e Ciclo +10
   ===================================================================== */
function sCiclos(corpo) {
  const ps = segPessoas(); const ms = segMesesPer(); const est = (p, m) => segItem('pms', p, m).real - segItem('ciclo', p, m).real;
  if (SEG.per.length === 4) {
    corpo.innerHTML = `<div class="card"><h3>Ciclos cumpridos por mês · ${segNomePer()}</h3><div class="cap">Quantos dos 3 ciclos de cada mês a pessoa fechou com a meta</div><div class="tw"><table class="stab"><thead><tr><th>Pessoa</th>${ms.map((m) => `<th>${SEG_MES[+m.slice(5) - 1]}</th>`).join('')}<th>Ciclos cumpridos</th><th>Dinâmicas</th><th>Estáticas</th><th>PMS</th></tr></thead><tbody>
      ${ps.map((p) => { let ok = 0; let t = 0; let e = 0; const cs = ms.map((m) => { const x = segItem('ciclo', p, m); e += est(p, m); if (!x.meta) return `<td></td>`; const n = x.m.filter((v) => v).length; ok += x.ciclos; t += n; return `<td><span class="scel sf-${x.ciclos === n ? 'ok' : x.ciclos ? 'warn' : 'bad'}" style="min-width:42px"><b>${x.ciclos}</b>/${n}${sAg(x.ag)}</span></td>`; }).join('');
        return `<tr><td>${sNomeBt(p, sSubPessoa(p, ms))}</td>${cs}<td><b>${ok} de ${t}</b></td><td>${segSoma('ciclo', [p], ms).real}</td><td>${e}</td><td>${sCel(segSoma('pms', [p], ms))}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="sleg"><span><i class="sb-ok"></i>Todos os ciclos</span><span><i class="sb-warn"></i>Parte dos ciclos</span><span><i class="sb-bad"></i>Nenhum ciclo</span></div></div>`;
    return;
  }
  const m = SEG.per; const nome = ['1 a 10', '11 a 20', `21 a ${sFimMes(m).slice(8)}`]; const ini = ['01', '11', '21'];
  const tot = [0, 1, 2].map((i) => { let me = 0; let re = 0; let cu = 0; ps.forEach((p) => { const x = segItem('ciclo', p, m); if (x.meta) { me += x.m[i]; re += x.c[i]; cu += Math.min(x.c[i], x.m[i]); } }); return { meta: me, real: re, cump: cu }; });
  const futuro = (i) => `${m}-${ini[i]}` > SEG.ate;
  corpo.innerHTML = `${sAviso()}${sAvisoAg(ps, ms)}<div class="grade g3">${tot.map((t, i) => { const q = sPctT(t.real, t.meta); return `<div class="card kpi ${futuro(i) ? '' : { ok: 'ok', warn: 'warn', bad: 'bad', na: '' }[sFx(q)]}"><div class="lbl">${i + 1}º ciclo · ${nome[i]}</div><div class="val">${futuro(i) ? '—' : sTxt(q)}</div><div class="pe">${futuro(i) ? 'ainda não começou' : `${t.real} dinâmicas · meta ${t.meta}`}</div></div>`; }).join('')}</div>
    <div class="card" style="margin-top:14px"><h3>Ciclo +10 e PMS por pessoa · ${sNomeMes(m)}</h3><div class="cap">Ciclo +10: só dinâmicas, dentro de cada ciclo. PMS: dinâmicas e estáticas em qualquer dia do mês.</div><div class="tw"><table class="stab"><thead><tr><th>Pessoa</th>${nome.map((n, i) => `<th>${i + 1}º (${n})</th>`).join('')}<th>Ciclo +10</th><th>Estáticas</th><th>PMS</th></tr></thead><tbody>
    ${ps.map((p) => { const x = segItem('ciclo', p, m); const g = segItem('pms', p, m); return `<tr><td>${sNomeBt(p, sSubPessoa(p, ms))}</td>${[0, 1, 2].map((i) => `<td>${x.m?.[i] ? `<span class="scel sf-${x.c[i] >= x.m[i] ? 'ok' : futuro(i) ? 'na' : x.c[i] ? 'warn' : 'bad'}"><b>${x.c[i]}</b> de ${x.m[i]}${sAg(x.agc[i])}</span>` : '—'}</td>`).join('')}<td>${sCel(x)}</td><td>${est(p, m)}</td><td>${sCel(g)}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="sleg"><span><i class="sb-ok"></i>Ciclo cumprido</span><span><i class="sb-warn"></i>Fez parte</span><span><i class="sb-bad"></i>Não fez nenhuma</span></div></div>`;
}

/* =====================================================================
   Report: uma página para apresentar, com as partes que a pessoa escolher
   ===================================================================== */
const SEG_PARTES = { num: 'Números de inspeções', planos: 'Resultado por plano', reg: 'PMS por regional', dia: 'Inspeções por dia', pes: 'Aderência por pessoa', txt: 'Destaques' };
const segRepLer = () => { try { return JSON.parse(localStorage.getItem('central:seg-report')) || null; } catch { return null; } };
const segRepGuardar = () => { try { localStorage.setItem('central:seg-report', JSON.stringify(SEG.rep)); } catch { /* sem armazenamento */ } };
function sMeia(q) {
  const qa = Math.min(100, q ?? 0);
  const c = Math.PI * 50; const cor = { ok: '#1E8A5A', warn: '#E0A23A', bad: '#C0392B', na: '#C5CFDA' }[sFx(q)];
  return `<svg viewBox="0 0 120 68" role="img" aria-label="${sTxt(q)}"><path d="M10 60A50 50 0 0 1 110 60" fill="none" stroke="#DDE4EC" stroke-width="12" stroke-linecap="round"/>${q ? `<path d="M10 60A50 50 0 0 1 110 60" fill="none" stroke="${cor}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - qa / 100)).toFixed(1)}"/>` : ''}<text x="60" y="60" text-anchor="middle" font-size="24" font-weight="800" fill="#13263B">${sTxt(q)}</text></svg>`;
}
// frases prontas a partir dos números; a pessoa edita como quiser
function segDestaques(ps, ms) {
  const v = SEG_PLANOS.map((k) => [SEG_PLANO[k].n, segSoma(k, ps, ms)]).filter((x) => x[1].meta).sort((a, b) => b[1].tot - a[1].tot); if (!v.length) return '';
  const l = [`Melhor resultado: ${v[0][0]}, com ${v[0][1].tot}%. Maior atenção: ${v[v.length - 1][0]}, com ${v[v.length - 1][1].tot}%.`];
  const c = [0, 1, 2].map((i) => segJunta(ps.map((p) => segMR('ciclo', p, ms, i)))); if (c[0].meta) { const k = [0, 1, 2].sort((a, b) => c[a].pct - c[b].pct)[0]; l.push(`No Ciclo +10, o ciclo mais fraco foi o ${k + 1}º, com ${c[k].pct}%.`); }
  const z = ps.filter((p) => { const x = segSoma('pms', [p], ms); return x.meta && !x.real; }); if (z.length) l.push(`Sem inspeção no período: ${z.map((p) => p.curto).join(', ')}.`);
  const a = segAgTotal(ps, ms); if (a) l.push(`${a} ${a > 1 ? 'registros aguardam' : 'registro aguarda'} análise no PMS.`);
  return l.join('\n');
}
function sReport(corpo) {
  const g = segRepLer(); if (g && !SEG.rep.lido) SEG.rep = { fora: g.fora || [], txt: g.txt || {} }; SEG.rep.lido = true;
  const ps = segPessoas(); const ms = segMesesPer(); const set = new Set(ms); const id = new Set(ps.map((p) => p.id)); const tem = (k) => !SEG.rep.fora.includes(k);
  const chave = [SEG.per, SEG.area, SEG.reg, SEG.cargo].join('|'); const auto = segDestaques(ps, ms); const txt = SEG.rep.txt[chave] ?? auto;
  // inspeções do PMS: dinâmica, estática e as outras (agência, canteiro…); DSS e divulgação de acidentes não são inspeção
  const cls = (r) => { const t = norm(r.tipo); return t === 'INSPECAO DINAMICA' ? 0 : t === 'INSPECAO ESTATICA' ? 1 : /^(DSS|DDS|DIVULGACAO)/.test(t) ? -1 : 2; };
  const R = SEG.d.registros.filter((r) => r.fonte === 'pms' && id.has(r.pessoa) && set.has(sYM(r.data)) && !segReprov(r) && cls(r) >= 0);
  const n = [0, 0, 0]; R.forEach((r) => { n[cls(r)]++; }); const porMes = SEG.per.length === 4;
  const eixo = porMes ? ms : Array.from({ length: Number(sFimMes(SEG.per).slice(8)) }, (_, i) => `${SEG.per}-${String(i + 1).padStart(2, '0')}`);
  const D = Object.fromEntries(eixo.map((k) => [k, [0, 0, 0]])); R.forEach((r) => { const k = porMes ? sYM(r.data) : r.data; if (D[k]) D[k][cls(r)]++; });
  const mx = Math.max(1, ...eixo.map((k) => sSoma(D[k]))); const cor = ['var(--navy-3)', '#7FB8E8', '#E0A23A']; const nm = ['Dinâmicas', 'Estáticas', 'Outras'];
  const pms = segSoma('pms', ps, ms); const med = segMediaG(ps, ms); const semF = (d) => [0, 6].includes(new Date(d + 'T12:00').getDay());
  const regs = segRegs().map((x) => [x, segSoma('pms', ps.filter((p) => p.regional === x), ms)]).filter((x) => x[1].meta);
  const L = ps.map((p) => [p, segMedia([p], ms)]).filter((x) => x[1] != null).sort((a, b) => b[1] - a[1]);
  const filtro = [SEG.reg && 'Regional ' + SEG.reg, SEG.cargo && SEG_CARGO[SEG.cargo]].filter(Boolean).join(' · ');
  const bl = {
    num: `<div class="rk"><div><b>${sTxt(pms.tot)}</b><span>Resultado do PMS (meta ${fmtN(pms.meta)})</span></div><div><b>${fmtN(R.length)}</b><span>Inspeções no PMS</span></div>${nm.map((x, i) => `<div><b>${fmtN(n[i])}</b><span>${x}</span></div>`).join('')}</div>`,
    planos: `<div><h4>Resultado por plano</h4><div class="rg">${SEG_PLANOS.map((k) => { const t = segSoma(k, ps, ms); return t.meta ? `<div><b>${SEG_PLANO[k].n}</b>${sMeia(t.tot)}<small>${fmtN(t.val)} de ${fmtN(t.meta)}</small></div>` : ''; }).join('')}</div></div>`,
    reg: `<div><h4>PMS por regional</h4><div class="rg">${regs.map(([x, t]) => `<div><b>${esc(x)}</b>${sMeia(t.tot)}<small>${fmtN(t.real)} de ${fmtN(t.meta)}</small></div>`).join('')}</div></div>`,
    dia: `<div><h4>Inspeções por ${porMes ? 'mês' : 'dia'}</h4><div class="rd">${eixo.map((k) => { const t = sSoma(D[k]); return `<div title="${porMes ? sNomeMes(k) : dataBR(k)}: ${nm.map((x, i) => `${x} ${D[k][i]}`).join(', ')}"><div class="c">${t || ''}${[2, 1, 0].filter((i) => D[k][i]).map((i) => `<i style="height:${(86 * D[k][i]) / mx}px;background:${cor[i]}"></i>`).join('')}</div><span class="${!porMes && semF(k) ? 'z' : ''}">${porMes ? SEG_MES[+k.slice(5) - 1] : +k.slice(8)}</span></div>`; }).join('')}</div><div class="sleg">${nm.map((x, i) => (n[i] ? `<span><i style="background:${cor[i]}"></i>${x}</span>` : '')).join('')}</div></div>`,
    pes: `<div><h4>Aderência por pessoa</h4><div class="rp"><span></span><span class="h">Média</span>${SEG_PLANOS.map((k) => `<span class="h">${SEG_PLANO[k].n}</span>`).join('')}${L.map(([p, q]) => `<span><b>${esc(p.curto)}</b> <span class="muted">${SEG_CARGO[segCargo(p, segUltMes(p, ms))]}</span></span><span class="k m sc-${sFx(q)}">${q}%</span>${SEG_PLANOS.map((k) => { const y = segSoma(k, [p], ms).pct; return `<span class="k sf-${sFx(y)}">${sTxt(y)}</span>`; }).join('')}`).join('')}</div></div>`,
    txt: txt.trim() ? `<div><h4>Destaques</h4><div class="rtx">${esc(txt)}</div></div>` : '',
  };
  corpo.innerHTML = `<div class="card rcf"><div><h3>O que entra no report</h3><div class="cap">Os filtros de cima também valem aqui</div>${Object.entries(SEG_PARTES).map(([k, x]) => `<label class="check"><input type="checkbox" data-parte="${k}" ${tem(k) ? 'checked' : ''}> ${x}</label>`).join('')}</div>
      <div><div class="campo" style="margin:0"><label for="rtxt">Destaques (edite como quiser)</label><textarea class="input" id="rtxt" maxlength="900">${esc(txt)}</textarea></div><div class="ferr" style="margin:8px 0 0"><button class="link-btn" id="rauto">Voltar ao texto automático</button>
        <span class="sp" style="display:flex;gap:8px;flex-wrap:wrap">${window.SEG_PREVIA ? '' : `<button class="btn" id="rpdf">${ic('file-type-pdf')} Salvar em PDF</button>`}<button class="btn btn-primario" id="rap">${ic('presentation')} Apresentar</button></span></div></div></div>
    <div class="srep" id="srep"><button class="sx" id="rfe" aria-label="Fechar apresentação">${ic('x')}</button><div class="fol"><header><div><h2>Planos de Segurança</h2><p>${esc(segNomeArea())}${filtro ? ' · ' + esc(filtro) : ''}</p></div><div class="pq"><b>${esc(segNomePer().replace(/^./, (c) => c.toUpperCase()))}</b>${SEG.per.length === 7 && segParcial(SEG.per) ? 'em andamento, ' : ''}dados até ${dataBR(SEG.ate)}${med == null ? '' : ` · média dos planos ${med}%`}</div></header>
      <div class="dn">${tem('num') ? bl.num : ''}${(() => { const col = (ks) => ks.filter((k) => tem(k) && bl[k]).map((k) => bl[k]).join(''); const a = col(['planos', 'dia', 'txt']); const b = col(['reg', 'pes']); return a && b ? `<div class="r2"><div>${a}</div><div>${b}</div></div>` : `<div class="r1">${a || b}</div>`; })()}</div>
      <footer>Fonte: Ações PMS Realizadas, Jornada de Segurança e Diálogo Semanal de Segurança. No Ciclo +10 só conta o que foi feito dentro de cada ciclo.</footer></div></div>`;
  const rep = $('#srep', corpo); const fol = $('.fol', rep);
  $$('[data-parte]', corpo).forEach((c) => { c.onchange = () => { SEG.rep.fora = $$('[data-parte]', corpo).filter((x) => !x.checked).map((x) => x.dataset.parte); segRepGuardar(); segIr('report'); }; });
  $('#rtxt', corpo).onchange = (e) => { SEG.rep.txt[chave] = e.target.value; segRepGuardar(); segIr('report'); };
  $('#rauto', corpo).onclick = () => { delete SEG.rep.txt[chave]; segRepGuardar(); segIr('report'); };
  const caber = (w, h) => { fol.style.zoom = 1; fol.style.zoom = Math.max(0.3, Math.min(w / 1280, h / fol.scrollHeight)); };
  const fechar = () => { rep.classList.remove('cheio'); fol.style.zoom = ''; document.removeEventListener('keydown', tecla); document.removeEventListener('fullscreenchange', mudou); removeEventListener('resize', ajusta); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  const tecla = (e) => { if (e.key === 'Escape') fechar(); }; const mudou = () => { if (!document.fullscreenElement) fechar(); else ajusta(); }; const ajusta = () => (rep.isConnected ? caber(innerWidth, innerHeight) : fechar());
  $('#rap', corpo).onclick = () => { rep.classList.add('cheio'); ajusta(); document.addEventListener('keydown', tecla); document.addEventListener('fullscreenchange', mudou); addEventListener('resize', ajusta); rep.requestFullscreen?.().catch(() => { /* sem tela cheia: fica cobrindo a página */ }); };
  $('#rfe', corpo).onclick = fechar;
  const pdf = $('#rpdf', corpo); if (pdf) pdf.onclick = () => { const t0 = document.title; document.title = `Planos de Seguranca ${SEG.per}`; document.body.classList.add('simpr'); rep.classList.add('papel'); caber(1080, 730);
    addEventListener('afterprint', () => { document.title = t0; document.body.classList.remove('simpr'); rep.classList.remove('papel'); fol.style.zoom = ''; }, { once: true }); window.print(); };
}

/* =====================================================================
   4. Conferência: o que não entrou na conta e vale olhar
   ===================================================================== */
function sConferencia(corpo) {
  const ms = new Set(segMesesPer()); const ps = segPessoas(); const id = new Set(ps.map((p) => p.id)); const nome = Object.fromEntries(ps.map((p) => [p.id, p]));
  const R = SEG.d.registros.filter((r) => id.has(r.pessoa) && ms.has(sYM(r.data)));
  const ct = (p, f) => R.filter((r) => r.pessoa === p.id && f(r)).length;
  const dds = ps.map((p) => ({ p, of: ct(p, (r) => r.fonte === 'dds'), so: ct(p, (r) => segDssPMS(r) && !r.dobra && !segReprov(r)), dois: ct(p, (r) => r.dobra), rep: ct(p, (r) => segDssPMS(r) && segReprov(r)), jor: ct(p, (r) => r.fonte === 'jornada' && /^DDS/.test(norm(r.tipo))), meta: segSoma('dds', [p], [...ms]).meta })).filter((x) => x.so || x.dois || x.rep || x.jor);
  const vis = {}; const dup = R.filter((r) => r.fonte !== 'pms' && r.descr).filter((r) => { const k = [r.fonte, r.pessoa, r.data, norm(r.tipo), norm(r.descr)].join('|'); const ja = vis[k]; vis[k] = 1; return ja; });
  const st = R.filter((r) => r.fonte === 'pms' && (/^INSPECAO/.test(norm(r.tipo)) || segDssPMS(r)) && r.status && !/^APROVADO/.test(norm(r.status))); const porSt = {}; st.forEach((r) => { porSt[r.status] = (porSt[r.status] || 0) + 1; });
  const outros = {}; R.filter((r) => !segPlanosDo(r).length && !/^(DSS|DDS)/.test(norm(r.tipo))).forEach((r) => { const k = `${titulo(r.tipo)} (${SEG_FONTE[r.fonte]})`; outros[k] = (outros[k] || 0) + 1; });
  corpo.innerHTML = `${sAviso()}<div class="card"><h3>DSS lançado fora do Diálogo Semanal</h3><div class="cap">Os do PMS somam na meta. O que está nos dois lugares, no mesmo dia, conta uma vez só.</div>
      ${dds.length ? `<div class="tw"><table class="stab"><thead><tr><th>Pessoa</th><th>Meta</th><th>Diálogo Semanal</th><th>Só no PMS (somou)</th><th>Total que conta</th><th>Nos dois (não repete)</th><th>Reprovado no PMS (não conta)</th><th>Na Jornada (não conta)</th></tr></thead><tbody>${dds.map((x) => `<tr><td>${sNomeBt(x.p)}</td><td>${x.meta || '—'}</td><td>${x.of}</td><td>${x.so}</td><td><b>${x.of + x.so}</b></td><td>${x.dois}</td><td>${x.rep}</td><td>${x.jor}</td></tr>`).join('')}</tbody></table></div>` : vazio('Nenhum DSS fora do Diálogo Semanal neste período.', 'circle-check')}</div>
    <div class="grade g2" style="margin-top:14px"><div class="card"><h3>Possíveis lançamentos em dobro</h3><div class="cap">Mesma pessoa, mesmo dia, mesma descrição. Continuam contando até alguém corrigir na origem.</div>
      ${dup.length ? `<div class="saten">${dup.map((r) => `<div>${sNomeBt(nome[r.pessoa])}<span>${dataBR(r.data)} · ${r.fonte === 'dds' ? 'DSS' : esc(titulo(r.tipo))} · ${esc(r.descr)}</span></div>`).join('')}</div>` : vazio('Nenhum.', 'circle-check')}</div>
    <div class="card"><h3>Outros pontos</h3><div class="cap">Para saber o que está na base</div><div class="saten">
      <div><b>Situação no PMS</b><span>${Object.keys(porSt).length ? Object.entries(porSt).map(([k, n]) => `${fmtN(n)} "${esc(k)}" (${segReprov({ status: k }) ? 'não conta' : 'conta'})`).join(', ') + ', entre inspeções e DSS.' : 'Todas as inspeções e DSS aprovados.'}</span></div>
      <div><b>Fora dos 5 planos</b><span>${Object.entries(outros).map(([k, n]) => `${esc(k)}: ${n}`).join(' · ') || 'Nada.'}</span></div></div></div></div>`;
}

/* ---------- ficha da pessoa ---------- */
function segPessoa(id) {
  const p = SEG.d.pessoas.find((x) => x.id === id); if (!p) return;
  const ano = (SEG.per || SEG.meses[0]).slice(0, 4); const ms = SEG.meses.filter((m) => m.startsWith(ano)); const fe = segFechados(ano).filter((m) => segNoTime(p, m));
  const rs = SEG.d.registros.filter((r) => r.pessoa === id && segPlanosDo(r).length).sort((a, b) => (a.data < b.data ? 1 : -1)).slice(0, 12);
  const cg = [...(p.cargos || [])].sort((a, b) => (a.de < b.de ? -1 : 1)).map((c) => `${SEG_CARGO[c.cargo]} desde ${sNomeMes(c.de)}`).join(', ');
  abrirModal({ titulo: p.nome, icone: 'user-shield', largo: true, corpo: `<div class="small muted" style="margin-bottom:12px">${esc(p.base)} · ${cg}${p.fim ? ` · no time até ${sNomeMes(p.fim)}` : ''}${p.obs ? ` · ${esc(p.obs)}` : ''}</div>
    <div class="tw"><table class="stab"><thead><tr><th>Plano</th>${ms.map((m) => `<th>${SEG_MES[+m.slice(5) - 1]}${segParcial(m) ? '*' : ''}</th>`).join('')}<th>Ano</th></tr></thead><tbody>${SEG_PLANOS.map((pl) => { const t = segSoma(pl, [p], fe); return `<tr><td><b>${SEG_PLANO[pl].n}</b></td>${ms.map((m) => { const x = segItem(pl, p, m); return `<td>${!segNoTime(p, m) ? '' : `<span class="scel sf-${x.meta ? sFx(sPct(x.cump, x.meta)) : 'na'}" style="min-width:40px;padding:4px">${x.meta ? `<b>${x.val}</b><small>de ${x.meta}</small>${sAg(x.ag)}` : '—'}</span>`}</td>`; }).join('')}<td><b class="sc-${sFx(t.pct)}">${sTxt(t.pct)}</b></td></tr>`; }).join('')}</tbody></table></div>
    ${ms.some(segParcial) ? '<div class="small muted" style="margin-top:6px">* Em andamento, fora da coluna Ano.</div>' : ''}
    <h3 style="margin:16px 0 8px;font-size:14.5px">Últimos registros</h3><div class="saten">${rs.map((r) => `<div><b>${dataBR(r.data)}</b><span>${r.fonte === 'dds' ? 'DSS' : esc(titulo(r.tipo))}${r.hora ? ` · ${esc(r.hora)}` : ''}${r.fonte === 'pms' && segPlanosDo(r).includes('altas') && segMeta('altas', p, sYM(r.data)) != null ? ' <span class="tag t-blue">conta como Altas Horas</span>' : ''}${segAguarda(r) ? ' <span class="tag t-warn">Aguardando análise</span>' : ''}${r.descr ? ' · ' + esc(r.descr) : ''}</span></div>`).join('') || 'Nenhum.'}</div>` });
}

/* =====================================================================
   5. Equipe e metas
   ===================================================================== */
function sEquipe(corpo) {
  const ed = segEdita(); const M = SEG.d.metas; const ult = SEG.meses[SEG.meses.length - 1] || sYM(hojeISO());
  const ps = [...SEG.d.pessoas].sort((a, b) => Number(!segNoTime(a, ult)) - Number(!segNoTime(b, ult)) || a.nome.localeCompare(b.nome));
  const inp = (pl, c) => { const v = M[pl]?.[c]; if (pl === 'ciclo') return `<span class="tri">${[0, 1, 2].map((i) => `<input class="input" type="number" min="0" aria-label="${SEG_CARGO[c]}, ciclo ${i + 1}" data-m="${pl}.${c}.${i}" value="${v?.[i] ?? ''}" ${ed ? '' : 'disabled'}>`).join('')}</span>`; return `<input class="input" type="number" min="0" aria-label="${SEG_PLANO[pl].n}, ${SEG_CARGO[c]}" data-m="${pl}.${c}" value="${v ?? ''}" ${ed ? '' : 'disabled'}>`; };
  corpo.innerHTML = `<div class="card"><div class="ferr"><div><h3>Quem está no painel</h3><div class="cap" style="margin:0">A meta segue o cargo que a pessoa tinha em cada mês e só vale enquanto ela está no time</div></div>${ed ? `<button class="btn btn-mini" id="snovo" style="margin-left:auto">${ic('user-plus')} Nova pessoa</button>` : ''}</div>
      <div class="tw"><table><thead><tr><th>Pessoa</th><th>Base</th><th>Regional</th><th>Área</th><th>Cargo</th><th>No time</th><th>Observação</th></tr></thead><tbody>${ps.map((p) => `<tr class="${ed ? 'lin' : ''}" data-e="${esc(p.id)}"><td>${ed ? `<button class="slk">${esc(p.nome)}</button>` : `<b>${esc(p.nome)}</b>`}</td><td>${esc(p.base)}</td><td>${esc(p.regional)}</td><td>${esc(segArea(p))}</td><td>${(p.cargos || []).map((c, i) => (p.cargos.length > 1 ? `${SEG_CARGO[c.cargo]} desde ${sNomeMes(c.de)}` : SEG_CARGO[c.cargo])).join('<br>')}</td><td>${sNomeMes(p.inicio)} ${p.fim ? `a ${sNomeMes(p.fim)}` : '<span class="tag t-ok">atual</span>'}</td><td class="wrap small">${esc(p.obs || '')}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card smeta" style="margin-top:14px"><h3>Metas por mês</h3><div class="cap">Em branco = sem meta para o cargo. O Ciclo +10 tem uma meta para cada ciclo.</div>
      <div class="tw"><table class="stab"><thead><tr><th>Plano</th>${Object.values(SEG_CARGO).map((c) => `<th>${c}</th>`).join('')}<th>Vale desde</th></tr></thead><tbody>${SEG_PLANOS.map((pl) => `<tr><td><b>${SEG_PLANO[pl].n}</b></td>${Object.keys(SEG_CARGO).map((c) => `<td>${inp(pl, c)}</td>`).join('')}<td><input class="input" type="month" style="width:150px" aria-label="${SEG_PLANO[pl].n} vale desde" data-m="${pl}.desde" value="${esc(M[pl]?.desde || '')}" ${ed ? '' : 'disabled'}></td></tr>`).join('')}</tbody></table></div>
      ${ed ? `<div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-primario" id="smsalva">${ic('device-floppy')} Salvar metas</button></div>` : ''}</div>`;
  if (!ed) return;
  $('#snovo', corpo).onclick = () => segEditar(null);
  $('tbody', corpo).onclick = (e) => { const t = e.target.closest('[data-e]'); if (t) segEditar(SEG.d.pessoas.find((p) => p.id === t.dataset.e)); };
  $('#smsalva', corpo).onclick = async () => {
    const n = Object.fromEntries(SEG_PLANOS.map((p) => [p, {}]));
    $$('[data-m]', corpo).forEach((i) => { const [pl, c, k] = i.dataset.m.split('.'); if (c === 'desde') n[pl].desde = i.value || null; else if (k != null) (n[pl][c] ||= [0, 0, 0])[k] = Math.max(0, parseInt(i.value, 10) || 0); else n[pl][c] = i.value === '' ? null : Math.max(0, parseInt(i.value, 10) || 0); });
    const { error } = await sb.rpc('seg_salvar_metas', { p: n }); if (error) return toast(erroMsg(error), 'erro');
    toast('Metas salvas.'); await segCarregar(true); segIr('equipe');
  };
}
function segEditar(p) {
  const novo = !p; const base = { nome: '', curto: '', login: '', base: 'Floriano', regional: 'Floriano', cargos: [{ de: sYM(hojeISO()), cargo: 'outros' }], inicio: sYM(hojeISO()), fim: '', obs: '' }; const v = p || base;
  const lc = (c) => `<div class="linha2" data-c style="margin-bottom:8px"><select class="input" aria-label="Cargo">${sOp(Object.entries(SEG_CARGO), c?.cargo || 'outros')}</select><input class="input" type="month" aria-label="Desde" value="${esc(c?.de || '')}"></div>`;
  const m = abrirModal({ titulo: novo ? 'Nova pessoa' : p.nome, icone: 'user-edit', corpo: `
    <div class="campo"><label for="pn">Nome completo, como aparece no PMS</label><input class="input" id="pn" value="${esc(v.nome)}" ${novo ? '' : 'readonly'}></div>
    <div class="linha2"><div class="campo"><label for="pc">Nome curto</label><input class="input" id="pc" value="${esc(v.curto)}"></div><div class="campo"><label for="pl">E-mail, só a parte antes do @</label><input class="input" id="pl" value="${esc(v.login || '')}" placeholder="nome.sobrenome"></div></div>
    <div class="linha2"><div class="campo"><label for="pb">Base</label><input class="input" id="pb" list="pbl" value="${esc(v.base)}"><datalist id="pbl">${[...new Set([...BASES, 'AT Sul', 'Gerência', ...SEG.d.pessoas.map((x) => x.base)])].map((b) => `<option>${esc(b)}</option>`).join('')}</datalist></div><div class="campo"><label for="pr">Regional</label><input class="input" id="pr" list="prl" value="${esc(v.regional)}"><datalist id="prl">${segRegs().map((b) => `<option>${esc(b)}</option>`).join('')}</datalist></div></div>
    <div class="campo"><label for="pa">Área</label><input class="input" id="pa" list="pal" value="${esc(segArea(v))}"><datalist id="pal">${segAreas().map((b) => `<option>${esc(b)}</option>`).join('')}</datalist></div>
    <div class="linha2"><div class="campo"><label for="pi">No time desde</label><input class="input" type="month" id="pi" value="${esc(v.inicio || '')}"></div><div class="campo"><label for="pf">Último mês no time (vazio = continua)</label><input class="input" type="month" id="pf" value="${esc(v.fim || '')}"></div></div>
    <div class="campo"><label>Cargo e desde quando</label><div id="pcs">${v.cargos.map(lc).join('')}</div><button class="link-btn" id="pmais" style="align-self:flex-start">Mudou de cargo? Adicionar linha</button></div>
    <div class="campo"><label for="po">Observação</label><input class="input" id="po" maxlength="160" value="${esc(v.obs || '')}"></div>
    ${novo ? '<div class="small muted">Depois de salvar, um administrador precisa subir as três bases de novo para trazer os registros desta pessoa.</div>' : ''}`,
  rodape: `${!novo && segAdm() ? `<button class="btn btn-perigo" id="pdel" style="margin-right:auto">${ic('trash')} Excluir</button>` : ''}<button class="btn" data-fechar>Cancelar</button><button class="btn btn-primario" id="pok">Salvar</button>` });
  // excluir: só o administrador (o banco também confere)
  const del = $('#pdel', m); if (del) del.onclick = async () => {
    const n = SEG.d.registros.filter((r) => r.pessoa === p.id).length;
    if (!await confirmar(`Excluir <b>${esc(p.nome)}</b> do painel? ${n ? `${n > 1 ? `Os ${fmtN(n)} registros saem` : 'O registro sai'} de todos os meses e o resultado do ano muda.` : 'Não há registros no painel.'}<br><br>Se a pessoa só saiu da equipe, cancele e preencha <b>Último mês no time</b>: assim o histórico fica.`, { ok: 'Excluir', perigo: true })) return;
    const { error } = await sb.rpc('seg_excluir_pessoa', { p_id: p.id }); if (error) return toast(erroMsg(error), 'erro');
    toast('Pessoa excluída.'); await segCarregar(true); segIr('equipe');
  };
  $('#pmais', m).onclick = () => $('#pcs', m).insertAdjacentHTML('beforeend', lc());
  $('#pb', m).onchange = (e) => { if (REGIONAL_DA_BASE[e.target.value]) $('#pr', m).value = REGIONAL_DA_BASE[e.target.value]; };
  $('#pok', m).onclick = async () => {
    const g = (q) => $(q, m).value.trim(); const cargos = $$('[data-c]', m).map((l) => ({ cargo: $('select', l).value, de: $('input', l).value })).filter((c) => c.de);
    if (!g('#pn') || !g('#pi') || !g('#pb') || !g('#pr') || !cargos.length) return toast('Preencha nome, base, regional, início e cargo com o mês.', 'erro');
    if (g('#pf') && g('#pf') < g('#pi')) return toast('O último mês é antes do início.', 'erro');
    const d = { id: p?.id || norm(g('#pn')), nome: novo ? norm(g('#pn')) : p.nome, curto: g('#pc') || titulo(primeiro(g('#pn'))), login: g('#pl').toLowerCase().split('@')[0], base: g('#pb'), regional: g('#pr'), area: g('#pa') || SEG_AREA0, inicio: g('#pi'), fim: g('#pf') || null, cargos, obs: g('#po') };
    const { error } = await sb.rpc('seg_salvar_pessoa', { p: d }); if (error) return toast(erroMsg(error), 'erro');
    fecharModal(); toast('Pessoa salva.'); await segCarregar(true); segIr('equipe');
  };
}

/* =====================================================================
   6. Atualizar bases
   ===================================================================== */
function segCSV(t) {
  const cab = t.slice(0, t.indexOf('\n')); const sep = [';', '\t', ','].sort((a, b) => cab.split(b).length - cab.split(a).length)[0];
  const out = []; let l = []; let c = ''; let q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && c === '') q = true; else if (x === sep) { l.push(c); c = ''; } else if (x === '\n') { l.push(c.replace(/\r$/, '')); out.push(l); l = []; c = ''; } else c += x; }
  if (c || l.length) { l.push(c.replace(/\r$/, '')); out.push(l); } return out;
}
function segData(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 30000 && v < 80000 ? new Date(Math.round((v - 25569) * 86400) * 1000).toISOString().slice(0, 10) : null;
  const s = String(v).trim(); let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : null;
}
function segHora(v) {
  if (typeof v === 'number') { const m = Math.round((v % 1) * 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  const m = String(v || '').match(/(\d{1,2}):(\d{2})/); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}
async function segLerArquivo(f) {
  const buf = await f.arrayBuffer(); let abas;
  if (/\.csv$/i.test(f.name)) { let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1252').decode(buf); } abas = [['csv', segCSV(t.replace(/^\uFEFF/, ''))]]; } else {
    const wb = XLSX.read(buf, { type: 'array', cellDates: false, cellHTML: false, cellFormula: false }); abas = wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, blankrows: false, defval: null })]);
  }
  return segInterpretar(abas);
}
// reconhece a base pelas colunas, não pelo nome do arquivo
function segInterpretar(abas) {
  const ps = SEG.d.pessoas; const porNome = new Map(ps.map((p) => [norm(p.nome), p])); const porLogin = new Map(ps.filter((p) => p.login).map((p) => [p.login, p]));
  // quem lançou pelo e-mail, desde que o nome digitado não seja de outra pessoa
  const achar = (email, nomes) => { const ns = nomes.map(norm).filter(Boolean); const p = porLogin.get(String(email || '').trim().toLowerCase().split('@')[0]); const dig = ns[ns.length - 1] || '';
    if (p) { const tk = new Set(norm(p.nome).split(' ').filter((x) => x.length > 3)); if (!dig || dig.split(' ').some((x) => tk.has(x))) return p; }
    return porNome.get(dig) || (ns.length === 1 ? porNome.get(ns[0]) : null) || null; };
  let res = null; const novos = [];
  for (const [, L] of abas) {
    const cab = (L[0] || []).map(norm); const j = (re) => cab.findIndex((c) => re.test(c));
    if (cab.filter(Boolean).length === 1 && cab[0] === 'INSPETOR') { L.slice(1).forEach((l) => { const n = norm(l[0]); if (n && !porNome.has(n)) novos.push(n); }); continue; }
    let r = null;
    if (j(/^INSPETOR$/) >= 0 && j(/^ACAO$/) >= 0 && j(/^DATA E HORA$/) >= 0) {
      const c = { id: j(/^ID$/), n: j(/^INSPETOR$/), t: j(/^ACAO$/), d: j(/^DATA E HORA$/), s: j(/^STATUS$/) };
      r = { fonte: 'pms', ler: (l) => ({ id: l[c.id], p: porNome.get(norm(l[c.n])), tipo: l[c.t], data: segData(l[c.d]), hora: segHora(l[c.d]), status: l[c.s], descr: null }) };
    } else if (j(/^QUAL A ATIVIDADE A SER REGISTRADA/) >= 0) {
      const c = { id: j(/^ID$/), e: j(/^EMAIL$/), n: j(/^NOME$/), nc: j(/^NOME COMPLETO/), t: j(/^QUAL A ATIVIDADE/), d: j(/^DATA DA ACAO/), x: j(/^TEMA OU DESCRITIVO/), q: j(/QUAL EQUIPE INSPECIONADA/) };
      r = { fonte: 'jornada', ler: (l) => ({ id: l[c.id], p: achar(l[c.e], [l[c.n], l[c.nc]]), tipo: l[c.t], data: segData(l[c.d]), descr: [l[c.x], l[c.q]].filter(Boolean).join(' · ') }) };
    } else if (j(/^DATA DA REALIZACAO DO DSS/) >= 0 && j(/^EMAIL$/) >= 0) {
      const c = { id: j(/^(ID|COLUNA1)$/), e: j(/^EMAIL$/), n: j(/^NOME$/), nc: j(/^NOME COMPLETO/), d: j(/^DATA DA REALIZACAO/), x: j(/^QUAL O TEMA/), q: j(/^PARCEIRA ONDE/) };
      if (c.id >= 0) r = { fonte: 'dds', ler: (l) => ({ id: l[c.id], p: achar(l[c.e], [l[c.n], l[c.nc]]), tipo: 'DSS', data: segData(l[c.d]), descr: [l[c.x], l[c.q]].filter(Boolean).join(' · ') }) };
    }
    if (!r || (res && res.total >= L.length - 1)) continue;   // com duas abas iguais, vale a maior
    const hoje = hojeISO(); const linhas = []; let de = null; let ate = null; let total = 0; let semData = 0;
    L.slice(1).forEach((l) => { const x = r.ler(l); if (x.id == null || x.id === '') return; total++; if (!x.data) { semData++; return; } if (x.data < '2026-01-01') return;
      if (!de || x.data < de) de = x.data; if (x.data <= hoje && (!ate || x.data > ate)) ate = x.data;
      if (x.p) linhas.push({ id: String(x.id).trim(), pessoa: x.p.id, tipo: String(x.tipo || '').trim(), data: x.data, hora: x.hora || null, status: x.status || null, descr: x.descr ? String(x.descr).replace(/\s+/g, ' ').trim().slice(0, 90) : null }); });
    res = { fonte: r.fonte, linhas, de, ate, total, semData };
  }
  return res ? { ...res, novos } : null;
}
async function sAtualizar(corpo) {
  corpo.innerHTML = `<div class="grade g21"><div><div class="soltar" id="ssol" tabindex="0" role="button">${ic('cloud-upload')}<h3 style="margin:8px 0 4px;color:var(--navy)">Arraste as bases aqui</h3><div>Pode soltar as três de uma vez · .xlsx ou .csv</div></div><input type="file" id="sarq" accept=".xlsx,.xls,.csv" multiple hidden aria-label="Escolher bases"><div id="sprev" style="margin-top:14px"></div></div>
    <div class="card"><h3>Bases</h3><div class="cap">Cada uma é reconhecida pelas colunas</div><div class="saten">${Object.entries(SEG_FONTE).map(([k, n]) => { const c = (SEG.d.cargas || []).find((x) => x.fonte === k); return `<div><b>${n}</b><span>${c ? `${fmtN(c.linhas)} registros da equipe, até ${dataBR(c.ate)}${c.feita_em ? `<br>enviada em ${dataHoraBR(c.feita_em)}` : ''}` : 'ainda não enviada'}</span></div>`; }).join('')}</div>
      <div class="small muted" style="margin-top:12px">Só ficam guardados os registros de quem está em "Equipe e metas". O arquivo novo substitui o período que ele cobre: suba o export completo, sem filtro de pessoa.</div></div></div>`;
  const z = $('#ssol', corpo); const inp = $('#sarq', corpo); z.onclick = () => inp.click(); z.onkeydown = (e) => { if (e.key === 'Enter') inp.click(); };
  ['dragenter', 'dragover'].forEach((v) => z.addEventListener(v, (e) => { e.preventDefault(); z.classList.add('sobre'); })); ['dragleave', 'drop'].forEach((v) => z.addEventListener(v, (e) => { e.preventDefault(); z.classList.remove('sobre'); }));
  z.addEventListener('drop', (e) => ler([...e.dataTransfer.files])); inp.onchange = () => { ler([...inp.files]); inp.value = ''; };
  async function ler(fs) {
    const box = $('#sprev', corpo); if (!fs.length) return; box.innerHTML = '<div class="card">Lendo os arquivos…</div>'; const ok = {}; const ruim = [];
    for (const f of fs) { try { const r = await segLerArquivo(f); if (r) ok[r.fonte] = { ...r, arq: f.name }; else ruim.push(`${f.name}: não reconheci as colunas`); } catch (e) { ruim.push(`${f.name}: ${erroMsg(e)}`); } }
    const ks = Object.keys(ok); const novos = [...new Set(ks.flatMap((k) => ok[k].novos))];
    box.innerHTML = `${ruim.map((x) => `<div class="erro-box">${esc(x)}</div>`).join('')}${novos.length ? `<div class="saviso">${ic('user-question')}<span>Na aba auxiliar há gente que não está no cadastro: <b>${esc(novos.map(titulo).join(', '))}</b>. Cadastre em "Equipe e metas" e suba de novo para trazer os registros.</span></div>` : ''}
      ${ks.length ? `<div class="card"><div class="saten">${ks.map((k) => { const r = ok[k]; const antes = SEG.d.registros.filter((x) => x.fonte === k && x.data >= r.de && x.data <= r.ate).length; return `<div><b>${SEG_FONTE[k]}</b><span>${fmtN(r.linhas.length)} registros da equipe em ${fmtN(r.total)} linhas · ${dataBR(r.de)} a ${dataBR(r.ate)}${r.semData ? ` · ${r.semData} sem data` : ''}${r.linhas.length < antes ? `<br><b class="sc-bad">Hoje há ${fmtN(antes)} nesse período. O arquivo traz menos: confira se não saiu filtrado.</b>` : ''}</span></div>`; }).join('')}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="sno">Cancelar</button><button class="btn btn-primario" id="ssim">${ic('cloud-upload')} Atualizar painel</button></div></div>` : ''}`;
    if (!ks.length) return; $('#sno', box).onclick = () => { box.innerHTML = ''; };
    $('#ssim', box).onclick = async (e) => { const bt = e.currentTarget; bt.disabled = true; for (const k of ks) { const r = ok[k]; const { error } = await sb.rpc('seg_importar', { p_fonte: k, p_arquivo: r.arq, p_de: r.de, p_ate: r.ate, p_linhas: r.linhas }); if (error) { bt.disabled = false; return toast(`${SEG_FONTE[k]}: ${erroMsg(error)}`, 'erro'); } }
      SEG.per = ''; await segCarregar(true); toast('Painel atualizado.'); segIr('geral'); };
  }
}
