/* DOE · Telemóvel — a Agenda das visitas do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: comercial-relatorio-agenda/movel): a
   lógica, sem DOM. UMD como reunioes.js (self.DoeMovelVisitas no browser, require em Node). O servidor (movelVisitas.js) manda, no campo
   `comercial`, as visitas de todos (como no computador, Comercial › Agenda) e as empresas que se podem escolher; aqui contam-se, escrevem-se
   numa linha e leva-se marcar, mudar, registar como feita e anular (POST /movel/comercial/visita) na fila de «Por validar». Regras:
   - só conta para o ano a visita registada como feita; a que passou e não se registou fica «Por registar»;
   - as reuniões de orçamentos aparecem na Agenda, a cinzento, e não contam como visita;
   - quem pode mudar ou anular (`pode`) diz-o o servidor, e confere-o outra vez; o comando leva o que se via (`visto`);
   - nada se dá por feito antes de o servidor aceitar; sem o SQL dela (`visitasOk`) não há Agenda à vista. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'), require('./orcamentos.js'), require('./reunioes.js'));
  else raiz.DoeMovelVisitas = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal, raiz.DoeMovelOrcamentos, raiz.DoeMovelReunioes);
}(typeof self !== 'undefined' ? self : this, function (D, V, OR, RE) {
  'use strict';
  if (!D || !V || !OR || !RE) return null;
  var ROTA = '/movel/comercial/visita', PREFIXO = 'v-', TEMA_MAX = 120, NOTAS_MAX = 1000, FALOU_MAX = 2000, PESSOA_MAX = 80;   // LIMITES_VISITAS (movelVisitas.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/, RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
  /** As áreas do computador (CAG_AREAS): [chave, plural, o que se escolhe]. */
  var AREAS = [['CONSTRUTOR', 'Construtoras', 'Construtora'], ['ARQUITETO', 'Arquitetos', 'Gabinete'], ['PROMOTOR', 'Promotores', 'Promotor'], ['FORMACAO', 'Formação', 'Tema']];
  var MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  var A_PREPARAR = 'Marcar visitas pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = { SEM_COMERCIAL: 'Marcar visitas aqui é só para o Comercial.', SEM_PERMISSAO: 'Só quem marcou, quem vai ou a direção comercial muda esta visita.' };
  var PILULA = { marcar: 'A guardar…', mudar: 'A guardar…', anular: 'A anular…' };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function gente(l) { return lista(l).filter(function (g) { return g && txt(g.nome); }).map(function (g) { return { id: txt(g.id), nome: g.nome }; }); }
  function area(k) { return AREAS.filter(function (a) { return a[0] === k; })[0] || null; }
  function dois(n) { return (n < 10 ? '0' : '') + n; }

  // ── A leitura ──
  function visita(v) {
    if (!v || typeof v !== 'object' || !txt(v.id) || !area(v.area) || !RE_DIA.test(txt(v.data))) return null;
    return { id: v.id, area: v.area, empId: txt(v.empId), nome: txt(v.nome) || 'Visita', sitio: txt(v.sitio), data: v.data, hora: RE_HORA.test(txt(v.hora)) ? v.hora : '', quem: gente(v.quem), notas: txt(v.notas), feita: v.feita === true, com: gente(v.com), falou: txt(v.falou), pode: v.pode === true, visto: txt(v.visto) };
  }
  function ordenar(l) { return l.sort(function (a, b) { return (a.data + a.hora).localeCompare(b.data + b.hora) || a.id.localeCompare(b.id); }); }
  /** As visitas da leitura, ou null (não se conseguiu ler, ou o servidor ainda não as tem). */
  function ler(l) { return Array.isArray(l) ? ordenar(l.map(visita).filter(Boolean)) : null; }
  function empresas(l) { return lista(l).filter(function (e) { return e && txt(e.id) && txt(e.nome) && area(e.area); }).map(function (e) { return { id: e.id, area: e.area, nome: e.nome, sitio: txt(e.sitio), cts: gente(e.cts) }; }); }

  // ── As palavras e as contas ──
  /** 'F' feita, 'R' por registar (o dia passou), 'M' marcada (cagEstado). */
  function estadoDe(v, hoje) { return v.feita ? 'F' : v.data < hoje ? 'R' : 'M'; }
  function quando(v, hoje) { return OR.dia(v.data, hoje) + (v.hora ? ' às ' + v.hora : ''); }
  function feitas(l, ano, a) { return lista(l).filter(function (v) { return v.feita && v.data.slice(0, 4) === String(ano) && (!a || v.area === a); }).length; }
  function vai(v, eu) { return v.quem.some(function (q) { return q.id === eu; }); }
  function primeiro(n) { return n.split(' ')[0]; }
  function enumera(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; }
  function sub(v) { return v.area === 'FORMACAO' ? 'Formação' : [area(v.area)[1], v.sitio].filter(Boolean).join(' · '); }
  /** Uma linha: { titulo, sub, pilula, cor }. `comDia`: diz o dia (fora do calendário). `est`: o que se passa na fila. */
  function linha(v, hoje, o) {
    var e = estadoDe(v, hoje), t = o.comDia ? quando(v, hoje) : v.hora, p = PILULA[o.est] || '';
    return { titulo: v.nome, sub: [o.est === 'erro' ? 'não entrou' : '', t, v.area === 'FORMACAO' ? 'Formação' : v.sitio, vai(v, o.eu) || !v.quem.length ? '' : 'vai ' + enumera(v.quem.map(function (q) { return primeiro(q.nome); }))].filter(Boolean).join(' · '),
      alerta: o.est === 'erro', pilula: p || (e === 'R' ? 'Por registar' : e === 'F' ? 'Feita' : ''), cor: p || e === 'R' ? 'ama' : 'pos' };
  }
  function linhaHoje(v, hoje) { return { titulo: (v.area === 'FORMACAO' ? 'Formação: ' : 'Visita a ') + v.nome, sub: quando(v, hoje) + (estadoDe(v, hoje) === 'R' ? ' · por registar' : '') }; }
  function mes(ano, m) { return MESES[m] + ' ' + ano; }
  /** Os dias de um mês: [null (antes do dia 1)…, 'aaaa-mm-dd'…], a começar à segunda. */
  function dias(ano, m) { var l = [], i, n = new Date(ano, m + 1, 0).getDate(); for (i = (new Date(ano, m, 1).getDay() + 6) % 7; i > 0; i--) l.push(null); for (i = 1; i <= n; i++) l.push(ano + '-' + dois(m + 1) + '-' + dois(i)); return l; }
  function fimDeSemana(d) { var p = d.split('-'), g = new Date(+p[0], +p[1] - 1, +p[2]).getDay(); return g === 0 || g === 6; }

  // ── Marcar, mudar e registar ──
  // f: { area, empId, empNome, empSitio, tema, data, hora, quem: [{ id, nome }], notas, feita, com: [{ id, nome }], outra, falou }
  function vazio(eu, a, data, hoje) { return { area: a || 'CONSTRUTOR', empId: '', empNome: '', empSitio: '', tema: '', data: data || '', hora: '10:00', quem: [{ id: eu.id, nome: eu.nome }], notas: '', feita: !!data && data < hoje, com: [], outra: '', falou: '' }; }
  function deVisita(v) { var fo = v.area === 'FORMACAO'; return { area: v.area, empId: v.empId, empNome: fo ? '' : v.nome, empSitio: v.sitio, tema: fo ? v.nome : '', data: v.data, hora: v.hora, quem: gente(v.quem), notas: v.notas, feita: v.feita, com: gente(v.com), outra: '', falou: v.falou }; }
  /** Só vale como feita até hoje (cagGravar). */
  function eFeita(f, hoje) { return f.feita && RE_DIA.test(f.data) && f.data <= hoje; }
  function chave(n) { return OR.norm(n).replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Com quem se esteve, com a «outra pessoa» que ainda está no campo. */
  function comQuem(f) { var o = f.outra.replace(/\s+/g, ' ').trim(); return f.area === 'FORMACAO' ? [] : f.com.concat(o && !f.com.some(function (c) { return chave(c.nome) === chave(o); }) ? [{ id: '', nome: o }] : []); }
  /** Quem se mostra em «Com quem estiveste»: os contactos da empresa e quem já lá está. */
  function contactosDe(f, emps) { var e = lista(emps).filter(function (x) { return x.id === f.empId; })[0], l = e ? e.cts.slice() : []; return l.concat(f.com.filter(function (c) { return !l.some(function (x) { return chave(x.nome) === chave(c.nome); }); })); }
  function iguais(a, b) { var i = function (f) { var p = function (l) { return l.map(function (x) { return x.id || x.nome; }).sort(); }; return JSON.stringify([f.area, f.empId, f.tema.trim(), f.data, f.hora, p(f.quem), f.notas.trim(), f.feita, p(comQuem(f)), f.falou.trim()]); }; return i(a) === i(b); }
  /** O que se escreveu (`meu`, a partir de `ini`, a visita como se via) sobre a visita de agora: só vai o que a pessoa mudou; o que um colega
      mudou entretanto fica, e os textos que os dois mudaram juntam-se (_cagJuntarMudancas, comercial-agenda.js). Devolve um formulário novo. */
  function juntar(ini, meu, agora) {
    var r = Object.assign({}, agora), ids = function (l) { return l.map(function (x) { return x.id || x.nome; }); }, dif = function (a, b) { return JSON.stringify(a) !== JSON.stringify(b); };
    var emp = function (f) { return [f.area, f.empId, f.tema.trim()]; }, outra = dif(emp(ini), emp(meu)), tem = function (l, c) { return l.some(function (y) { return chave(y.nome) === chave(c.nome); }); };
    if (outra) ['area', 'empId', 'empNome', 'empSitio', 'tema'].forEach(function (k) { r[k] = meu[k]; });
    ['data', 'hora', 'feita'].forEach(function (k) { if (meu[k] !== ini[k]) r[k] = meu[k]; });
    [['notas', NOTAS_MAX], ['falou', FALOU_MAX]].forEach(function (o) {
      var k = o[0], m = meu[k].trim(), i = ini[k].trim(), a = agora[k].trim();
      if (m !== i) r[k] = a !== i && a !== m ? [a, m].filter(Boolean).join('\n\n').slice(0, o[1]) : meu[k];
    });
    var qi = ids(ini.quem), qm = ids(meu.quem);
    r.quem = agora.quem.filter(function (p) { return qi.indexOf(p.id) < 0 || qm.indexOf(p.id) >= 0; });
    r.quem = r.quem.concat(meu.quem.filter(function (p) { return qi.indexOf(p.id) < 0 && ids(r.quem).indexOf(p.id) < 0; }));
    var com = comQuem(meu);   // com a «outra pessoa» que ficou no campo
    if (outra) r.com = com;
    else { r.com = agora.com.filter(function (c) { return !tem(ini.com, c) || tem(com, c); }); r.com = r.com.concat(com.filter(function (c) { return !tem(ini.com, c) && !tem(r.com, c); })); }
    r.outra = ''; return r;
  }
  /** O que falta em cada campo ('' = está bem). */
  function erros(f, hoje) {
    var fo = f.area === 'FORMACAO', t = function (v, max, rot) { return v.trim() ? V.textoInvalido(v, max, rot) : ''; }, fe = eFeita(f, hoje);
    return { empresa: fo ? (f.tema.trim() ? t(f.tema, TEMA_MAX, 'O tema') : 'Escreve o tema.') : f.empId ? '' : f.area === 'ARQUITETO' ? 'Escolhe um gabinete da lista.' : 'Escolhe uma empresa da lista.', data: RE_DIA.test(f.data) ? '' : 'Escolhe o dia.',
      quem: f.quem.length ? '' : 'Escolhe quem vai.', com: fe ? t(f.outra, PESSOA_MAX, 'O nome') : '', falou: fe ? t(f.falou, FALOU_MAX, 'O texto') : '', notas: t(f.notas, NOTAS_MAX, 'As notas') };
  }
  function botao(f, hoje, antes) { return eFeita(f, hoje) && !(antes && antes.feita) ? 'Registar visita' : antes ? 'Guardar' : RE_DIA.test(f.data) ? (f.data < hoje ? 'Guardar por registar' : 'Marcar para ' + OR.dia(f.data, hoje)) : 'Marcar visita'; }
  function acha(l, a, q) { var n = OR.norm(q).trim(); return lista(l).filter(function (e) { return e.area === a && (!n || OR.norm(e.nome + ' ' + e.sitio).indexOf(n) >= 0); }); }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function titulo(x) { return x.nome; }
  function campos(x, o) {
    var f = o.f, c = { accao: o.accao, obra: x.nome };
    if (o.accao !== 'marcar') { c.id = x.id; c.visto = x.visto; c.antes = x; }
    if (f) { var fe = eFeita(f, o.hoje), fo = f.area === 'FORMACAO'; Object.assign(c, { area: f.area, empId: fo ? '' : f.empId, empNome: f.empNome, empSitio: f.empSitio, tema: fo ? f.tema.trim() : '', data: f.data, hora: f.hora, quem: f.quem, notas: f.notas.trim(), feita: fe, comQuem: comQuem(f), falou: f.falou.trim() }); }
    return c;
  }
  function deCampos(c) { return { area: c.area, empId: c.empId || '', empNome: c.empNome || '', empSitio: c.empSitio || '', tema: c.tema || '', data: c.data || '', hora: c.hora || '', quem: gente(c.quem), notas: c.notas || '', feita: c.feita === true, com: gente(c.comQuem), outra: '', falou: c.falou || '' }; }
  function corpo(q) {
    var c = q.campos || {}, b = { pedidoId: q.pedidoId.slice(0, 60), accao: c.accao };
    if (c.accao !== 'marcar') { b.id = c.id; b.visto = c.visto; }
    if (c.accao === 'anular') return b;
    b.area = c.area; if (c.area === 'FORMACAO') b.tema = c.tema; else b.clienteId = c.empId;
    b.data = c.data; b.hora = c.hora; b.quem = c.quem.map(function (p) { return p.id; }); b.notas = c.notas; b.feita = c.feita; b.comQuem = c.comQuem; b.falou = c.falou;
    return b;
  }
  function resposta(d) { return { id: txt(d && d.id), visita: visita(d && d.visita), repetido: !!(d && d.repetido) }; }
  function mudou(actual) { return (actual || {}).situacao === 'anulada' ? 'Esta visita já foi anulada.' : 'A visita mudou entretanto. Nada ficou gravado: vê outra vez e decide.'; }
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'COMERCIAL_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (MENSAGENS[c]) return { accao: 'parar', code: c, details: null, texto: MENSAGENS[c] };
    return null;
  }
  function entregue(q, hoje) {
    var c = q.campos;
    if (c.accao === 'anular') return 'Visita anulada';
    if (c.feita) return c.antes && c.antes.feita ? 'Visita mudada · ' + quando(c, hoje) : 'Visita registada · conta para ' + c.data.slice(0, 4);
    return c.data < hoje ? 'Fica por registar' : (c.accao === 'mudar' ? 'Visita mudada · ' : 'Visita marcada · ') + quando(c, hoje);
  }
  function feito(accao) { return PILULA[accao]; }
  function tituloFila(q) { var c = (q && q.campos) || {}; return c.accao === 'anular' ? 'Anular visita' : c.feita && !(c.antes && c.antes.feita) ? 'Registar visita' : c.accao === 'mudar' ? 'Mudar visita' : 'Marcar visita'; }

  // ── A fila por cima da leitura ──
  function meus(fila, contaId) { return lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.accao === 'visita' && q.contaId === contaId && q.estado !== 'entregue'; }); }
  /** O que se passa com uma visita: '' | 'marcar' | 'mudar' | 'anular' (por enviar) | 'erro'. */
  function estado(v, fila, contaId) { if (v.nova) return 'marcar'; var m = meus(fila, contaId).filter(function (q) { return q.campos.id === v.id; }), p = m.filter(function (q) { return q.estado !== 'parado'; })[0]; return p ? p.campos.accao : m.length ? 'erro' : ''; }
  function parado(v, fila, contaId) { return meus(fila, contaId).filter(function (q) { return q.estado === 'parado' && q.campos.id === v.id; })[0] || null; }
  /** As que se estão a marcar: ainda não existem no servidor, e já se vêem no dia delas. */
  function aMarcar(fila, contaId) {
    return meus(fila, contaId).filter(function (q) { return q.campos.accao === 'marcar' && q.estado !== 'parado'; })
      .map(function (q) { var c = q.campos; return Object.assign(visita({ id: q.id, area: c.area, empId: c.empId, nome: c.area === 'FORMACAO' ? c.tema : c.empNome, sitio: c.empSitio, data: c.data, hora: c.hora, quem: c.quem, notas: c.notas, feita: false }), { nova: true }); });
  }
  /** Depois de o servidor aceitar: a lista fica como ele a deixou, sem esperar pela leitura. */
  function marcar(c, q) {
    if (!c || !Array.isArray(c.visitas)) return c;
    var r = q.resposta || {}, id = q.campos.accao === 'marcar' ? r.id : q.campos.id;
    c.visitas = c.visitas.filter(function (v) { return v.id !== id; }); if (r.visita && q.campos.accao !== 'anular') c.visitas.push(r.visita);
    ordenar(c.visitas); return c;
  }

  var api = { ROTA: ROTA, TITULO: 'Visita', PREFIXO: PREFIXO, TEMA_MAX: TEMA_MAX, NOTAS_MAX: NOTAS_MAX, FALOU_MAX: FALOU_MAX, PESSOA_MAX: PESSOA_MAX, AREAS: AREAS, PILULA: PILULA, area: area, visita: visita, ler: ler, empresas: empresas, estadoDe: estadoDe, quando: quando, feitas: feitas, vai: vai, sub: sub, linha: linha, linhaHoje: linhaHoje,
    mes: mes, dias: dias, fimDeSemana: fimDeSemana, vazio: vazio, deVisita: deVisita, eFeita: eFeita, chave: chave, comQuem: comQuem, contactosDe: contactosDe, iguais: iguais, juntar: juntar, erros: erros, botao: botao, acha: acha, titulo: titulo, tituloFila: tituloFila, campos: campos, deCampos: deCampos, corpo: corpo, resposta: resposta, mudou: mudou, mensagem: mensagem,
    entregue: entregue, feito: feito, estado: estado, parado: parado, aMarcar: aMarcar, marcar: marcar };
  V.ligar('', 'visita', api);
  return api;
}));
