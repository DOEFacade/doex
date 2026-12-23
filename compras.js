/* DOE · Telemóvel — o perfil das Compras (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «Compras»): a
   lógica, sem DOM. UMD como rh.js (self.DoeMovelCompras no browser, require em Node). O servidor (movelCompras.js) diz, no campo
   `compras` do GET /movel/validar e SÓ a quem é das Compras, que encomendas estão atrasadas, chegam hoje ou nos próximos 7 dias
   (a regra do computador, doeCompraEmAtraso) e que pedidos de material estão abertos; aqui só se escreve cada coisa numa linha e se
   leva «Confirmar data» (POST /movel/compras/data) na fila de «Por validar» (validar.js, ligar). Regras desta página:
   - nenhuma regra do que está atrasado ou por receber: é tudo do servidor, e só vale no dia em que foi lido;
   - a nova data de uma encomenda atrasada escolhe-a a pessoa: não se propõe nenhuma (é a que o fornecedor deu);
   - «confirmada» só quando o servidor o aceita; até lá a linha diz «A confirmar…» e a encomenda continua nas atrasadas;
   - os pedidos de material são só para ler: quem os trata é o gestor do projeto, no computador. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'));
  else raiz.DoeMovelCompras = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal);
}(typeof self !== 'undefined' ? self : this, function (D, V) {
  'use strict';
  if (!D || !V) return null;
  var ROTA = '/movel/compras/data', TITULO = 'Confirmar data', PREFIXO = 'c-', DIAS_MAX = 730;   // LIMITES_COMPRAS.diasMax (movelCompras.js)
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/, LISTAS = ['atrasadas', 'deHoje', 'semana'];
  var A_PREPARAR = 'Confirmar a data pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = {
    SEM_COMPRAS: 'Confirmar a data de uma encomenda é só para as Compras.',
    DATA_INVALIDA: 'A nova data de chegada tem de ser de hoje em diante.',
    NAO_ENCONTRADO: 'Esta encomenda já não existe.',
  };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : ''; }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }
  function utc(d) { return Date.parse(d + 'T00:00:00Z'); }

  // ── A leitura ──
  function oc(x) {
    if (!x || typeof x !== 'object' || !txt(x.id) || !dia(x.prevista)) return null;
    return { id: x.id, tipo: x.tipo === 'OSC' ? 'OSC' : 'OC', codigo: txt(x.codigo) || 'OC', fornecedor: txt(x.fornecedor), material: txt(x.material), obra: txt(x.obra), op: txt(x.op), prevista: x.prevista, confirmada: dia(x.confirmada), dias: num(x.dias), parcial: x.parcial === true };
  }
  function pedido(p) {
    if (!p || typeof p !== 'object' || !txt(p.texto)) return null;
    return { id: String(p.id || ''), texto: p.texto, mais: num(p.mais), obra: txt(p.obra), autor: txt(p.autor), precisoAte: dia(p.precisoAte), estado: txt(p.estado) };
  }
  /** O campo `compras` como a página o usa, ou null (a conta não é das Compras, ou a Edge de antes). `pedidos: null` = não se sabe. */
  function fundir(c) {
    if (!c || typeof c !== 'object' || !LISTAS.every(function (k) { return Array.isArray(c[k]); })) return null;
    var o = { hoje: dia(c.hoje), coordenador: c.coordenador === true, comandos: c.comandos === true, porInstalar: c.porInstalar === true, semData: num(c.semData) };
    LISTAS.forEach(function (k) { o[k] = c[k].map(oc).filter(Boolean); });
    o.nAtrasadas = Math.max(num(c.nAtrasadas), o.atrasadas.length); o.nHoje = Math.max(num(c.nHoje), o.deHoje.length); o.nSemana = Math.max(num(c.nSemana), o.semana.length);
    o.pedidos = Array.isArray(c.pedidos) ? c.pedidos.map(pedido).filter(Boolean) : null;
    o.nPedidos = o.pedidos ? Math.max(num(c.nPedidos), o.pedidos.length) : null; o.pedidosCortado = c.pedidosCortado === true;
    return o;
  }
  function paraGuardar(c) { return c || null; }
  function achar(c, id) { var r = null; if (c) LISTAS.forEach(function (k) { c[k].forEach(function (x) { if (x.id === id) r = x; }); }); return r; }
  /** Depois de o servidor aceitar: a encomenda muda de lista (e sai das atrasadas) sem esperar pela leitura. */
  function marcarConfirmada(c, id, r) {
    var x = achar(c, id), n = { atrasadas: 'nAtrasadas', deHoje: 'nHoje', semana: 'nSemana' };
    if (!x || !dia(r && r.prevista) || !c.hoje) return c;
    LISTAS.forEach(function (k) { if (c[k].indexOf(x) >= 0) { c[k] = c[k].filter(function (y) { return y !== x; }); c[n[k]]--; } });
    x.prevista = r.prevista; x.confirmada = dia(r.confirmada) || x.confirmada; x.dias = 0;
    var d = Math.round((utc(x.prevista) - utc(c.hoje)) / 864e5), k = d === 0 ? 'deHoje' : (d > 0 && d <= 7 ? 'semana' : '');
    if (k) { c[k].push(x); c[k].sort(function (a, b) { return a.prevista < b.prevista ? -1 : (a.prevista > b.prevista ? 1 : 0); }); c[n[k]]++; }
    return c;
  }

  // ── As palavras ──
  function titulo(x) { return [x.codigo, x.fornecedor].filter(Boolean).join(' · '); }
  function oQue(x) { return [x.material, x.obra].filter(Boolean).join(' · '); }
  function dias(n) { return n + (n === 1 ? ' dia' : ' dias'); }
  /** O estado de uma encomenda: 'enviar' (na fila), 'erro' (o servidor recusou), 'ler' (o servidor ainda não tem o comando) ou 'confirmar'. */
  function estado(c, x, fila, contaId) {
    var meus = lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.accao === 'data' && q.contaId === contaId && q.registoId === PREFIXO + x.id && q.estado !== 'entregue'; });
    if (meus.some(function (q) { return q.estado !== 'parado'; })) return 'enviar';
    if (!c.comandos) return 'ler';
    return meus.length ? 'erro' : 'confirmar';
  }
  /** A linha: { titulo, sub, cor, alerta, pilula, abre }. */
  function linha(x, est, hoje, nova) {
    var atr = x.prevista < hoje, q = atr ? 'atrasada ' + x.dias + ' d' : (x.prevista === hoje ? 'hoje' : D.textoDiaCurto(x.prevista));
    var sub = [oQue(x), q, x.parcial ? 'já veio parte' : '', !atr && x.confirmada ? 'confirmada' : ''].filter(Boolean).join(' · ');
    if (est === 'enviar') return { titulo: titulo(x), sub: (dia(nova) ? 'nova data ' + D.textoDiaCurto(nova) + ' · ' : '') + sub, cor: 'ama', alerta: false, pilula: 'A confirmar…', abre: false };
    return { titulo: titulo(x), sub: (est === 'erro' ? 'não entrou · ' : '') + sub, cor: atr || est === 'erro' ? 'neg' : (x.prevista === hoje ? 'pos' : ''), alerta: atr || est === 'erro', pilula: '', abre: true };
  }
  /** «OC atrasadas» (as palavras do protótipo); com uma ordem de subcontratação (OSC) no meio, «encomendas». */
  function nAtrasadas(n, soOc) { return n + (soOc ? ' OC' : (n === 1 ? ' encomenda' : ' encomendas')) + (n === 1 ? ' atrasada' : ' atrasadas'); }
  /** A frase do topo, a próxima ação: { antes, em, depois }; null = não se sabe (fica a saudação).
      o: { c (o campo do dia, ou null), estados (das atrasadas), pendentes (n.º de «Por validar»), certo } */
  function topo(o) {
    var c = o.c, conta = function (e) { return lista(o.estados).filter(function (x) { return x === e; }).length; }, p = o.pendentes || 0;
    if (c && c.nAtrasadas) {
      var env = conta('enviar'), n = c.nAtrasadas - env, soOc = c.atrasadas.every(function (x) { return x.tipo === 'OC'; });
      if (n > 0) return { antes: '', em: nAtrasadas(n, soOc), depois: c.comandos ? ': confirma a nova data' : ': confirma a data no computador' };
    }
    if (p) return { antes: 'Tens ', em: p + (p === 1 ? ' coisa' : ' coisas'), depois: ' para decidir' };
    return c && !c.nAtrasadas && !c.semData && o.certo ? { antes: 'Nada para fazer agora', em: '', depois: '' } : null;
  }
  function numero(c) { return c ? { n: String(c.nHoje), t: 'a chegar hoje', est: c.nAtrasadas ? c.nAtrasadas + (c.nAtrasadas === 1 ? ' atrasada' : ' atrasadas') : '', ocre: true } : { n: '–', t: 'a chegar hoje' }; }
  function nSemData(n) { return n + (n === 1 ? ' encomenda' : ' encomendas') + ' sem data prevista'; }
  /** O servidor respondeu sem os pedidos de material: o que se diz (tentar outra vez não resolve). */
  var SEM_PEDIDOS = ['Pedidos de material: vê-os no computador', 'O servidor ainda não os dá ao telemóvel'];
  function semData(n) { return n === 1 ? 'Há 1 encomenda sem data prevista: põe-na no computador.' : 'Há ' + n + ' encomendas sem data prevista: põe-nas no computador.'; }
  var PASSO = { PEDIDO: 'à espera do gestor', ACEITE: 'aceite', A_CAMINHO: 'a caminho' };
  function linhaPedido(p, hoje) {
    var tarde = p.precisoAte && p.precisoAte < hoje;
    return { titulo: [p.texto + (p.mais ? ' +' + p.mais : ''), p.obra].filter(Boolean).join(' · '), alerta: !!tarde,
      sub: [p.autor, p.precisoAte ? (tarde ? 'precisava até ' : 'para ') + D.textoDiaMes(p.precisoAte) : 'sem data', PASSO[p.estado] || ''].filter(Boolean).join(' · ') };
  }
  /** '' (serve) ou o porquê, com as palavras da folha. */
  function dataInvalida(d, hoje) {
    if (!dia(d)) return 'Escolhe a data que o fornecedor deu.';
    if (d < hoje) return MENSAGENS.DATA_INVALIDA;
    return (utc(d) - utc(hoje)) / 864e5 > DIAS_MAX ? 'Essa data está longe demais. Confirma o ano.' : '';
  }
  /** O que a folha diz que vai acontecer, pela data escolhida. */
  function oQueAcontece(x, d) {
    var q = d && d === x.prevista ? 'A data prevista fica a mesma' : 'A data prevista da ' + x.codigo + ' passa a ser ' + (d ? D.textoDiaCurto(d) : 'a que escolheres');
    return q + ' e a encomenda fica confirmada pelo fornecedor hoje. Quem abrir a obra no computador vê-a.';
  }
  function feito(x, d) { return 'A confirmar ' + x.codigo + ' para ' + D.textoDiaCurto(d); }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function campos(x, o) { return { id: x.id, data: o.data, visto: { prevista: x.prevista }, codigo: x.codigo }; }
  /** A data que ainda está na fila para esta encomenda, ou ''. */
  function dataNaFila(fila, contaId, x) { var q = lista(fila).filter(function (f) { return f && f.tipo === 'val' && f.accao === 'data' && f.contaId === contaId && f.registoId === PREFIXO + x.id && f.estado !== 'entregue'; })[0]; return (q && q.campos && q.campos.data) || ''; }
  function corpo(q) { var c = q.campos || {}; return { pedidoId: q.pedidoId, id: c.id, data: c.data, visto: { prevista: (c.visto && c.visto.prevista) || null } }; }
  function resposta(d) { return { repetido: !!(d && d.repetido), jaEstava: !!(d && d.jaEstava), codigo: txt(d && d.codigo), prevista: dia(d && d.prevista), confirmada: dia(d && d.confirmada) }; }
  /** O 409 MUDOU: a encomenda já não está como se viu. */
  function mudou(actual) {
    var a = actual || {};
    if (a.situacao === 'recebida') return 'Já foi recebida.';
    if (a.situacao === 'cancelada') return 'Foi cancelada.';
    if (a.situacao === 'por-receber' && dia(a.prevista)) return 'A data prevista mudou entretanto para ' + D.textoDiaCurto(a.prevista) + '. Vê outra vez antes de confirmar.';
    return 'Esta encomenda já não está por receber.';
  }
  /** Só o que é próprio deste comando; o resto (rede, sessão, 409) é a mensagem() de validar.js (null). */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'COMPRAS_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (MENSAGENS[c]) return { accao: 'parar', code: c, details: null, texto: (e && e.message) || MENSAGENS[c] };
    return null;
  }
  function entregue(q) { var r = q.resposta || {}, c = q.campos || {}; return 'Data confirmada · ' + (r.codigo || c.codigo || '') + ' · a obra vê ' + (c.visto && c.visto.prevista === c.data ? 'a data' : 'a nova data') + ' no computador'; }

  var api = { ROTA: ROTA, TITULO: TITULO, PREFIXO: PREFIXO, MENSAGENS: MENSAGENS, DIAS_MAX: DIAS_MAX, fundir: fundir, paraGuardar: paraGuardar, achar: achar, marcarConfirmada: marcarConfirmada,
    titulo: titulo, oQue: oQue, dias: dias, estado: estado, dataNaFila: dataNaFila, linha: linha, topo: topo, numero: numero, semData: semData, nSemData: nSemData, SEM_PEDIDOS: SEM_PEDIDOS, linhaPedido: linhaPedido, dataInvalida: dataInvalida, oQueAcontece: oQueAcontece, feito: feito,
    campos: campos, corpo: corpo, resposta: resposta, mudou: mudou, mensagem: mensagem, entregue: entregue };
  V.ligar('compras', 'data', api);
  return api;
}));
