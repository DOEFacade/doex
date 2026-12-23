/* DOE · Telemóvel — as reuniões do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-comercial-v2.html): a lógica, sem DOM. UMD como comercial.js (self.DoeMovelReunioes no browser, require em Node). O servidor (movelReunioes.js)
   manda, no campo `comercial`, as reuniões da pessoa e quem se pode convidar; aqui escreve-se cada uma numa linha e leva-se marcar, mudar
   e cancelar (POST /movel/comercial/reuniao) na fila de «Por validar». «Registar o que se decidiu» é um registo de comercial.js, com
   `reuniaoId`. Regras desta página:
   - quem pode mudar ou cancelar (`pode`) diz-o o servidor, e confere-o outra vez;
   - o comando leva o que se via (`visto`): se a reunião já é outra coisa, o servidor recusa e a página diz a de agora;
   - «marcada», «mudada» e «cancelada» só quando o servidor aceita; até lá, «A marcar…», «A guardar…», «A cancelar…»;
   - «Marcar» precisa do SQL de 23 dez (`reunioesOk`); sem ele não há reuniões à vista, e a página di-lo a quem abre uma proposta. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'), require('./orcamentos.js'));
  else raiz.DoeMovelReunioes = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal, raiz.DoeMovelOrcamentos);
}(typeof self !== 'undefined' ? self : this, function (D, V, OR) {
  'use strict';
  if (!D || !V || !OR) return null;
  var ROTA = '/movel/comercial/reuniao', PREFIXO = 'r-', LOCAL_MAX = 80, PARTICIPANTES_MAX = 30;   // LIMITES_REUNIOES (movelReunioes.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/, RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
  var A_PREPARAR = 'Marcar reuniões pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = { SEM_COMERCIAL: 'Marcar reuniões aqui é só para o Comercial.', NAO_ENCONTRADO: 'Esta proposta já não existe no computador. A reunião não ficou marcada.', SEM_PERMISSAO: 'Só quem marcou a reunião, ou um gestor, a pode mudar ou cancelar.' };
  var PILULA = { marcar: 'A guardar…', mudar: 'A guardar…', cancelar: 'A cancelar…', registar: 'A guardar…' };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function visto(v) { v = v && typeof v === 'object' ? v : {}; return { data: txt(v.data), hora: txt(v.hora), local: txt(v.local), participantes: lista(v.participantes).map(String) }; }
  function gente(l) { return lista(l).filter(function (g) { return g && txt(g.id) && txt(g.nome); }).map(function (g) { return { id: g.id, nome: g.nome, com: g.com === true }; }); }

  // ── A leitura ──
  function reuniao(r, proposta) {
    if (!r || typeof r !== 'object' || !txt(r.id) || !RE_DIA.test(txt(r.data))) return null;
    return { id: r.id, orcId: txt(r.orcId), obra: OR.nome(txt(r.obra)) || 'Orçamento', com: txt(r.com), data: r.data, hora: RE_HORA.test(txt(r.hora)) ? r.hora : '', horaFim: RE_HORA.test(txt(r.horaFim)) ? r.horaFim : '', local: txt(r.local), participantes: gente(r.participantes),
      marcadaPor: txt(r.marcadaPor), minha: r.minha === true, pode: r.pode === true, visto: visto(r.visto), prop: proposta(r.prop) };
  }
  function ordenar(l) { return l.sort(function (a, b) { return (a.data + a.hora).localeCompare(b.data + b.hora) || a.id.localeCompare(b.id); }); }

  // ── As palavras ──
  /** «hoje às 11:00», «ter 29 dez às 10:00» */
  function quando(r, hoje) { return OR.dia(r.data, hoje) + (r.hora ? ' às ' + r.hora : ''); }
  function titulo(r) { return r.obra; }
  /** Já foi: o dia passou ou, hoje, passou da hora. */
  function passou(r, hoje, agora) { return r.data < hoje || (r.data === hoje && !!r.hora && r.hora < agora); }
  function linha(r, hoje, est) {
    var pend = PILULA[est] || '';
    return { titulo: r.obra, sub: (est === 'erro' ? 'não entrou · ' : '') + quando(r, hoje) + (r.com ? ' · ' + r.com : ''), alerta: est === 'erro', pilula: pend, corPilula: 'ama' };
  }
  /** As do dia da pessoa: as de hoje por hora e, antes, as que já passaram e ainda não se registaram. */
  function doDia(l, hoje) { return lista(l).filter(function (r) { return r.data <= hoje; }); }
  function aSeguir(l, hoje) { return lista(l).filter(function (r) { return r.data > hoje; }); }
  function linhaHoje(r, hoje, agora) {
    return r.data < hoje || passou(r, hoje, agora) ? { titulo: 'Reunião por registar', sub: r.obra + ' · ' + quando(r, hoje) } : { titulo: 'Reunião' + (r.hora ? ' às ' + r.hora : ' hoje'), sub: r.obra };
  }
  /** Quem mais lá está: quem a marcou e os convidados, sem a própria pessoa (`eu`). */
  function outros(r, eu) { return (r.minha || !r.marcadaPor ? [] : [r.marcadaPor]).concat(r.participantes.filter(function (p) { return p.id !== eu; }).map(function (p) { return p.nome; })); }
  function enumera(l) { return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; }

  // ── Marcar e mudar ──
  // f: { data, hora, local, participantes: [{ id, nome }] }
  function vazio() { return { data: '', hora: '', local: '', participantes: [] }; }
  function deReuniao(r) { return { data: r.data, hora: r.hora, local: r.local, participantes: r.participantes.map(function (p) { return { id: p.id, nome: p.nome }; }) }; }
  function iguais(a, b) { var i = function (x) { return JSON.stringify([x.data, x.hora, x.local.trim(), x.participantes.map(function (p) { return p.id; }).sort()]); }; return i(a) === i(b); }
  /** { data, hora, local, participantes }: o que falta em cada campo ('' = está bem). */
  function erros(f, hoje) {
    return { data: RE_DIA.test(f.data) && f.data >= hoje ? '' : 'Escolhe um dia de hoje em diante.', hora: RE_HORA.test(f.hora) ? '' : 'Escolhe a hora.', local: f.local.trim() ? V.textoInvalido(f.local, LOCAL_MAX, 'O local') : '',
      participantes: f.participantes.length > PARTICIPANTES_MAX ? 'No máximo ' + PARTICIPANTES_MAX + ' participantes.' : '' };
  }
  /** Quem se mostra para convidar: os colegas do Comercial e quem já lá estava. A ordem não muda ao escolher. */
  function colegas(todos, f) { var l = gente(todos).filter(function (g) { return g.com || f.participantes.some(function (p) { return p.id === g.id; }); }); return l.concat(f.participantes.filter(function (p) { return !l.some(function (g) { return g.id === p.id; }); })); }
  function botao(f, hoje, mudar) { return (mudar ? 'Guardar' : 'Marcar') + (RE_DIA.test(f.data) ? ' para ' + quando({ data: f.data, hora: RE_HORA.test(f.hora) ? f.hora : '' }, hoje) : ''); }
  function aviso(ns) { return ns.length ? ', e ' + enumera(ns) + (ns.length > 1 ? ' recebem' : ' recebe') + ' um aviso' : ''; }
  function oQueAcontece(f, r, eu) { return (r ? 'Muda no' : 'Entra no') + ' calendário do computador' + aviso(outros({ minha: !r || r.minha, marcadaPor: r ? r.marcadaPor : '', participantes: f.participantes }, eu)) + '. O cliente não recebe nada: combina com ele.'; }
  function oQueCancela(r, eu) { return 'Sai do calendário' + aviso(outros(r, eu)) + '. O cliente não recebe nada: avisa-o.'; }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  /** x: a proposta (marcar) ou a reunião (mudar, cancelar). O id da linha: 'novo|<proposta>' ou o da reunião. */
  function itemDe(accao, x) { return Object.assign({}, x, { id: accao === 'marcar' ? 'novo|' + x.id : x.id, propLinha: accao === 'marcar' ? x : null }); }
  function campos(x, o) {
    var f = o.f, c = { accao: o.accao, obra: x.obra, com: x.contacto || x.cliente || x.com || '' };
    if (o.accao === 'marcar') { c.orcId = x.propLinha.orcId; c.propId = x.propLinha.propId; c.prop = x.propLinha; } else { c.id = x.id; c.visto = x.visto; c.antes = x; }
    if (f) { c.data = f.data; c.hora = f.hora; c.local = f.local.trim(); c.participantes = f.participantes; }
    return c;
  }
  function corpo(q) {
    var c = q.campos || {}, b = { pedidoId: q.pedidoId, accao: c.accao };
    if (c.accao === 'marcar') { b.orcId = c.orcId; b.propId = c.propId; } else { b.id = c.id; b.visto = c.visto; }
    if (c.accao !== 'cancelar') { b.data = c.data; b.hora = c.hora; b.local = c.local; b.participantes = lista(c.participantes).map(function (p) { return p.id; }); }
    return b;
  }
  function resposta(d) { return { id: txt(d && d.id), data: txt(d && d.data), hora: txt(d && d.hora), horaFim: txt(d && d.horaFim), local: txt(d && d.local), visto: visto(d && d.visto), repetido: !!(d && d.repetido) }; }
  function mudou(actual, c) {
    var a = actual || {}, s = a.situacao, nada = c.accao === 'marcar' ? 'A reunião não ficou marcada.' : 'Nada mudou.';
    if (s === 'arquivado') return 'O orçamento foi arquivado no computador. ' + nada;
    if (s === 'fora') return 'Este cliente já saiu do projeto. ' + nada;
    if (s === 'cancelada') return 'Esta reunião já foi cancelada.';
    if (s === 'registada') return 'O que se decidiu nesta reunião já foi registado. ' + nada;
    if (s === 'reuniao' && a.reuniao && RE_DIA.test(a.reuniao.data)) return 'A reunião mudou entretanto: agora é ' + D.textoDiaCurto(a.reuniao.data) + (a.reuniao.hora ? ' às ' + a.reuniao.hora : '') + (a.reuniao.local ? ', ' + a.reuniao.local : '') + '. ' + nada + ' Vê outra vez e decide.';
    return 'A reunião mudou entretanto. ' + nada;
  }
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'COMERCIAL_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (MENSAGENS[c]) return { accao: 'parar', code: c, details: null, texto: MENSAGENS[c] };
    return null;
  }
  function entregue(q, hoje) {
    var c = q.campos || {}, r = q.resposta || {};
    if (c.accao === 'cancelar') return 'Reunião cancelada · avisa o cliente';
    return (c.accao === 'mudar' ? 'Reunião mudada · ' : 'Reunião marcada · ') + quando({ data: r.data || c.data, hora: r.hora || c.hora }, hoje);
  }
  function feito(accao) { return PILULA[accao]; }
  function tituloFila(q) { var a = q && q.campos && q.campos.accao; return a === 'mudar' ? 'Mudar reunião' : (a === 'cancelar' ? 'Cancelar reunião' : 'Marcar reunião'); }

  // ── A fila por cima da leitura ──
  function meus(fila, contaId) { return lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.contaId === contaId && q.estado !== 'entregue' && (q.accao === 'reuniao' || (q.accao === 'nota' && q.campos && q.campos.reuniaoId)); }); }
  /** O que se passa com uma reunião: '' | 'mudar' | 'cancelar' | 'registar' (por enviar) | 'erro'. */
  function estado(r, fila, contaId) {
    var m = meus(fila, contaId).filter(function (q) { return (q.accao === 'reuniao' ? q.campos.id : q.campos.reuniaoId) === r.id; }), v = m.filter(function (q) { return q.estado !== 'parado'; })[0];
    return v ? (v.accao === 'reuniao' ? v.campos.accao : 'registar') : (m.length ? 'erro' : '');
  }
  function doItem(r, fila, contaId) { return meus(fila, contaId).filter(function (q) { return q.estado === 'parado' && (q.accao === 'reuniao' ? q.campos.id : q.campos.reuniaoId) === r.id; })[0] || null; }
  /** O que se escreveu ao marcar (na proposta `x`) ou ao mudar (a reunião `x`) e o servidor recusou, ou null. */
  function recusado(accao, x, fila, contaId) {
    var q = meus(fila, contaId).filter(function (y) { var c = y.campos; return y.estado === 'parado' && y.accao === 'reuniao' && c.accao === accao && (accao === 'marcar' ? c.orcId + '|' + c.propId : c.id) === x.id; })[0];
    return q ? deCampos(q.campos) : null;
  }
  function deCampos(c) { return { data: c.data || '', hora: c.hora || '', local: c.local || '', participantes: c.participantes || [] }; }
  /** As que se estão a marcar (ainda não existem no servidor), para a lista dizer «A marcar…». */
  function aMarcar(fila, contaId) {
    return meus(fila, contaId).filter(function (q) { return q.accao === 'reuniao' && q.campos.accao === 'marcar' && q.estado !== 'parado'; })
      .map(function (q) { var c = q.campos; return { id: q.id, obra: c.obra, com: c.com, data: c.data, hora: c.hora, horaFim: '', local: c.local, participantes: lista(c.participantes) }; });
  }
  /** Depois de o servidor aceitar: a lista fica como ele a deixou, sem esperar pela leitura. */
  function marcar(c, q) {
    if (!c || !Array.isArray(c.reunioes)) return c;
    var k = q.campos, r = q.resposta || {}, dados = { data: r.data || k.data, hora: r.hora || k.hora, horaFim: r.horaFim || '', local: r.local || '', participantes: lista(k.participantes), visto: r.visto };
    if (k.accao === 'cancelar') c.reunioes = c.reunioes.filter(function (x) { return x.id !== k.id; });
    else if (k.accao === 'mudar') c.reunioes.forEach(function (x) { if (x.id === k.id) Object.assign(x, dados); });
    else if (r.id && !c.reunioes.some(function (x) { return x.id === r.id; })) c.reunioes.push(Object.assign({ id: r.id, orcId: k.orcId, obra: k.obra, com: k.com, marcadaPor: '', minha: true, pode: true, prop: k.prop }, dados));
    ordenar(c.reunioes); return c;
  }

  var api = { ROTA: ROTA, TITULO: 'Reunião', PREFIXO: PREFIXO, LOCAL_MAX: LOCAL_MAX, PILULA: PILULA, gente: gente, reuniao: reuniao, ordenar: ordenar, quando: quando, titulo: titulo, passou: passou, linha: linha, doDia: doDia, aSeguir: aSeguir, linhaHoje: linhaHoje, outros: outros, vazio: vazio, deReuniao: deReuniao, iguais: iguais,
    erros: erros, colegas: colegas, botao: botao, oQueAcontece: oQueAcontece, oQueCancela: oQueCancela, itemDe: itemDe, tituloFila: tituloFila, campos: campos, corpo: corpo, resposta: resposta, mudou: mudou, mensagem: mensagem, entregue: entregue, feito: feito, estado: estado, doItem: doItem, recusado: recusado, deCampos: deCampos, aMarcar: aMarcar, marcar: marcar };
  V.ligar('', 'reuniao', api);
  return api;
}));
