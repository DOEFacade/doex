/* DOE · Telemóvel — «Propostas de datas» no «Por validar» (24 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-ocorrencias-datas.html, parte 2): a lógica, sem DOM. UMD como compras.js (self.DoeMovelDatas no browser, require em Node).
   O servidor (movelPropostasDatas.js) diz, no campo `datas` do GET /movel/validar e SÓ à Direção e à Administração, que propostas
   esperam por uma decisão, já em palavras; aqui só se escreve cada uma numa linha e numa folha e se leva a decisão (POST
   /movel/datas/decidir) na fila de «Por validar» (validar.js, ligar). Regras desta página:
   - nenhuma regra de quem decide nem do que se pode decidir aqui: é tudo do servidor;
   - as datas que mudam são as da proposta guardada no servidor; a página só diz «aprovar» ou «recusar», e porquê;
   - 409 MUDOU não é um erro a repetir: diz-se quem a decidiu, ou o que mudou, e a decisão sai da fila. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'));
  else raiz.DoeMovelDatas = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal);
}(typeof self !== 'undefined' ? self : this, function (D, V) {
  'use strict';
  if (!D || !V) return null;
  var ROTA = '/movel/datas/decidir', TITULO = 'Proposta de datas', PREFIXO = 'd-', TIPO = 'datas', MAX_MOTIVO = 500;   // LIMITES_DATAS.motivo (movelPropostasDatas.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  var A_PREPARAR = 'Decidir propostas de datas pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = {
    SEM_GESTOR: 'As propostas de datas decidem-se pela Direção ou pela Administração.',
    SO_NO_COMPUTADOR: 'Esta proposta decide-se no computador.',
    OP_NAO_ACEITA: 'O fim de fabrico não se aplica a uma OP cancelada. Fica pendente.',
    NAO_ENCONTRADO: 'Esta proposta já não existe.',
  };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : ''; }

  // ── A leitura ──
  function proposta(x) {
    if (!x || typeof x !== 'object' || !txt(x.id) || !txt(x.titulo)) return null;
    var ms = lista(x.mudancas).filter(function (m) { return m && txt(m.nome); }).map(function (m) { return { nome: m.nome, de: dia(m.de), para: dia(m.para) }; });
    if (!ms.length) return null;
    var c = x.choque && dia(x.choque.montagem) ? { quem: txt(x.choque.quem), montagem: x.choque.montagem } : null;
    return { id: x.id, tipo: txt(x.tipo), titulo: x.titulo, codigo: txt(x.codigo), assunto: txt(x.assunto), obra: txt(x.obra), dias: typeof x.dias === 'number' && isFinite(x.dias) ? x.dias : 0, diasVarios: x.diasVarios === true, mudancas: ms,
      soEntrega: x.soEntrega === true, ligadaAoPlano: x.ligadaAoPlano === true, quem: txt(x.quem), sector: txt(x.sector), em: txt(x.em), motivo: txt(x.motivo), nota: txt(x.nota), choque: c, naoAprova: txt(x.naoAprova) };
  }
  /** O campo `datas` como a página o usa, ou null (a conta não decide propostas, ou a Edge de antes). */
  function fundir(c) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.lista)) return null;
    var ls = c.lista.map(function (x) { var p = proposta(x); if (p && x.comErro) p.comErro = true; return p; }).filter(Boolean);
    return { comandos: c.comandos === true, porInstalar: c.porInstalar === true, lista: ls, total: Math.max(Number(c.total) || 0, ls.length), soNoComputador: Math.max(0, Math.floor(Number(c.soNoComputador)) || 0) };
  }
  function paraGuardar(c) { return c || null; }

  // ── As palavras ──
  /** A nota das que não se decidem aqui; '' = não há nenhuma. */
  function notaComputador(c) { var n = (c && c.soNoComputador) || 0; return !n ? '' : n === 1 ? 'Há 1 proposta de datas que só se decide no computador.' : 'Há ' + n + ' propostas de datas que só se decidem no computador.'; }
  function dias(x) { return x.dias ? (x.diasVarios ? 'até ' : '') + (x.dias > 0 ? '+' : '−') + Math.abs(x.dias) + (Math.abs(x.dias) === 1 ? ' dia' : ' dias') : ''; }
  function junta(l) { return l.filter(Boolean).join(' · '); }
  /** «Datas · Fabrico · +6 dias»: o título da folha e o da fila. */
  function titulo(x) { return junta([x.titulo, dias(x)]); }
  function sub(x) { return junta([x.assunto, x.obra]); }
  function curtoDe(x) { return { t: x.titulo, s: junta([x.codigo, x.obra]) || x.assunto, v: dias(x) }; }
  function data(d) { return d ? D.textoDiaMes(d) : 'sem data'; }
  /** O que muda: [[nome, «14 jan → 20 jan»]]. */
  function pares(x) { return x.mudancas.map(function (m) { return [m.nome, data(m.de) + ' → ' + data(m.para)]; }); }
  function efeito(x) {
    var n = x.mudancas.length;
    if (n > 1) return 'Se aprovares, mudam estas ' + n + ' datas de uma vez. Mais nenhuma se move.';
    if (x.tipo === 'purchase') return 'Se aprovares, muda só ' + (x.soEntrega ? 'a entrega' : 'esta data') + ' desta encomenda. As fases do assunto não se movem.';
    if (x.choque) return 'Se aprovares, muda só esta data. A Montagem não se move sozinha: acerta-a no computador.';
    if (x.ligadaAoPlano) return 'Se aprovares, muda esta data e a do documento do plano ligado a ela. Mais nenhuma se move.';
    return 'Se aprovares, muda só esta data. Mais nenhuma se move.';
  }
  var CHOQUE = { fabrico: 'O Fabrico passa a acabar', op: 'Esta OP passa a acabar', entrega: 'A entrega passa a ser' };
  /** O aviso âmbar: o fim que passa para depois do começo da Montagem. '' = não há. */
  function alerta(x) { return x.choque && CHOQUE[x.choque.quem] ? CHOQUE[x.choque.quem] + ' depois de a Montagem começar (' + data(x.choque.montagem) + ').' : ''; }
  function dois(n) { return (n < 10 ? '0' : '') + n; }
  /** «hoje, 08:30» · «23 dez, 16:10» (`liga`: «hoje às 09:42», «a 23 dez às 16:10»). '' sem hora válida. */
  function quando(iso, agora, liga) {
    var t = Date.parse(iso || ''); if (isNaN(t)) return '';
    var loc = function (z) { var y = new Date(z); return y.getFullYear() + '-' + dois(y.getMonth() + 1) + '-' + dois(y.getDate()); }, d = new Date(t), h = dois(d.getHours()) + ':' + dois(d.getMinutes()), eHoje = loc(t) === loc(agora || Date.now());
    return (eHoje ? 'hoje' : (liga ? 'a ' : '') + data(loc(t))) + (liga ? ' às ' : ', ') + h;
  }
  function quemPede(x, agora) {
    var p = [['Quem', junta([x.quem, x.sector]) || '—'], ['Quando', quando(x.em, agora) || '—'], ['Motivo', x.motivo || 'Não escreveu nenhum']];
    if (x.nota) p.push(['Nota', x.nota, true]);
    return p;
  }
  /** O formulário «Recusar com motivo»: as palavras deste tipo (validar-ecra.js, mostrarForm). */
  function recusa(x) {
    return { rotulo: 'Porquê recusas · ' + (x.quem || 'quem propôs') + ' vê-o', exemplo: 'Ex.: mantém 14 jan, a obra precisa a 18', nota: 'As datas ficam como estão. O ponto vai «por acertar» para a reunião da obra.' };
  }
  /** As linhas de «Por validar» (validar.js, itens). */
  function itens(c) { return c.lista.map(function (x) { return { id: x.id, titulo: titulo(x), sub: sub(x), curto: curtoDe(x), alerta: !!x.choque, x: x }; }); }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function campos(x, o) { return { id: x.id, accao: o.accao === 'recusar' ? 'recusar' : 'aprovar', motivo: o.accao === 'recusar' ? String(o.motivo || '').trim() : '', sub: curtoDe(x).s }; }
  function corpo(q) { var c = q.campos || {}, b = { pedidoId: q.pedidoId, id: c.id, accao: c.accao }; if (c.accao === 'recusar') b.motivo = c.motivo; return b; }
  function resposta(d) { return { repetido: !!(d && d.repetido), accao: txt(d && d.accao), datas: Number(d && d.datas) || 0 }; }
  function tituloFila(q) { return q.campos && q.campos.accao === 'recusar' ? 'Recusar' : 'Aprovar'; }
  function feito(x, accao) { return (accao === 'recusar' ? 'Recusado' : 'Aprovado') + ' · ' + junta([x.titulo, x.codigo]); }
  var DECISAO = { APPROVED: 'aprovou-a', REJECTED: 'recusou-a' };
  /** O 409 MUDOU em duas partes: [quem decidiu ou o que houve, o que isso quer dizer]. */
  function partes(actual, agora) {
    var a = actual || {}, nao = 'A tua decisão não entrou.';
    if (a.situacao === 'mudou') return ['Já não se pode aprovar', 'O plano mudou desde a proposta.'];
    if (a.situacao === 'decidida' && DECISAO[a.estado]) return [(a.por || 'Alguém') + ' ' + [DECISAO[a.estado], quando(a.em, agora, true)].filter(Boolean).join(' '), nao];
    if (a.situacao === 'substituida') return ['Foi substituída por outra proposta mais recente', nao];
    if (a.situacao === 'retirada') return ['Saiu sozinha: o plano mudou desde que foi feita', nao];
    return ['Esta proposta já não está à espera de decisão', nao];
  }
  /** A mesma coisa numa frase (o «Por enviar» e o aviso). */
  function mudou(actual) { return partes(actual).join('. '); }
  /** A folha que explica um 409 MUDOU: { titulo, forte, texto, cor, sec, pares, nota }. `q`: o comando que não entrou. */
  function desfecho(q, agora) {
    var a = (q.details && q.details.actual) || {}, campos1 = lista(a.campos), ficou = lista(a.ficou);
    if (a.situacao === 'mudou') {
      var p = [];
      campos1.forEach(function (m) { p.push([m.nome + ', na proposta', data(dia(m.proposta))], [m.nome + ', agora', data(dia(m.agora))], [campos1.length > 1 ? m.nome + ', pedida' : 'Data pedida', data(dia(m.pedida))]); });
      return { titulo: 'O plano mudou', cor: 'ama', forte: 'Já não se pode aprovar', texto: campos1.length > 1 ? 'Há datas que mudaram depois da proposta.' : 'A data mudou depois da proposta.', sec: '', pares: p,
        nota: 'A proposta saiu da lista' + (txt(a.quem) ? ' e o aviso seguiu para ' + a.quem : '') + '. Se ainda precisar, propõe outra vez.' };
    }
    var frase = partes(a, agora);
    return { titulo: a.situacao === 'decidida' ? 'Já decidida' : 'Já não está por decidir', cor: 'neu', forte: frase[0], texto: frase[1], sec: ficou.length ? 'Como ficou' : '',
      pares: ficou.map(function (m) { return [txt(m.nome), data(dia(m.data))]; }), nota: txt(a.nota) ? 'O motivo: ' + a.nota : '' };
  }
  /** Só o que é próprio deste comando; o resto (rede, sessão, 409 MUDOU) é a mensagem() de validar.js (null). */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'DATAS_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (MENSAGENS[c]) return { accao: 'parar', code: c, details: null, texto: (e && e.message) || MENSAGENS[c] };
    return null;
  }
  function entregue(q) { return tituloFila(q) === 'Recusar' ? 'Recusado · ' + q.titulo : 'Aprovado · ' + q.titulo; }

  var api = { ROTA: ROTA, TITULO: TITULO, PREFIXO: PREFIXO, TIPO: TIPO, MENSAGENS: MENSAGENS, MAX_MOTIVO: MAX_MOTIVO, fundir: fundir, paraGuardar: paraGuardar, notaComputador: notaComputador, itens: itens, titulo: titulo, sub: sub, dias: dias, pares: pares, efeito: efeito, alerta: alerta,
    quando: quando, quemPede: quemPede, recusa: recusa, feito: feito, desfecho: desfecho, campos: campos, corpo: corpo, resposta: resposta, tituloFila: tituloFila, mudou: mudou, mensagem: mensagem, entregue: entregue };
  V.ligar(TIPO, TIPO, api);
  return api;
}));
