/* DOE · Telemóvel — pedir para abrir o diário de uma obra, e abri-lo (27 dez 2026, protótipo aprovado pelo Pedro: «Onde as pessoas
   ficam presas», ponto 2): a lógica, sem DOM. UMD como propostas-datas.js (self.DoeMovelDiarioAbrir no browser, require em Node).
   O servidor (movelDiarioAbrir.js) diz, no `diario` de cada obra FECHADA do GET /movel/hoje, quem a abre (`quemAbre`), se esta conta a
   abre (`podeAbrir`) e a hora do pedido que ela já fez (`pedidoEm`); e, no campo `diarios` do GET /movel/validar, as obras com pedidos de
   que esta pessoa é Diretor de Obra ou gestor de projeto. Quem pede fá-lo da folha do diário fechado e dos 7 dias (casca.js); quem
   abre, do «Por validar» (a fila e o Desfazer são os dele) ou da mesma folha. Nenhuma regra de quem abre vive aqui. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'), require('./propostas-datas.js'));
  else raiz.DoeMovelDiarioAbrir = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal, raiz.DoeMovelDatas);
}(typeof self !== 'undefined' ? self : this, function (D, V, DT) {
  'use strict';
  if (!D || !V || !DT) return null;
  var ROTA = '/movel/diario/abertura', TIPO = 'diarios', PREFIXO = 'o-', TITULO = 'Abrir o diário';
  var A_PREPARAR = 'Abrir o diário pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var PARAR = ['SEM_PERMISSAO', 'OBRA_INVALIDA', 'JA_ABERTO', 'MUDOU', 'SEM_QUEM_ABRA'];
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function junta(l) { return l.filter(Boolean).join(' · '); }
  /** ['Ana', 'Marta'] → «Ana ou Marta» (com `e`: «Ana e Marta»). */
  function nomes(l, e) { l = lista(l).filter(txt); return l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + (e ? ' e ' : ' ou ') + l[l.length - 1]; }

  // ── Quem pede (o `diario` de uma obra fechada, do GET /movel/hoje) ──
  /** { quem:[nomes], pode, pedidoEm } ou null (o servidor não o diz: Edge ou SQL de antes; ou não há quem abra). */
  function abertura(dr) {
    if (!dr || dr.aberto !== false || !Array.isArray(dr.quemAbre)) return null;
    var q = dr.quemAbre.filter(txt), pode = dr.podeAbrir === true;
    return q.length || pode ? { quem: q, pode: pode, pedidoEm: txt(dr.pedidoEm) } : null;
  }
  /** «às 08:12» · «a 26 dez às 16:40». */
  function hora(iso, agora) { return DT.quando(iso, agora, true).replace(/^hoje /, ''); }
  /** «Pedido enviado às 08:12 a Ana Ribeiro e Marta Faria.» */
  function pedidoTxt(a, agora) { return junta1(['Pedido enviado', hora(a.pedidoEm, agora), a.quem.length ? 'a ' + nomes(a.quem, true) : '']) + '.'; }
  function junta1(l) { return l.filter(Boolean).join(' '); }
  function quemTxt(a) { return a.pode ? 'Podes abri-lo aqui.' : 'Quem o abre: ' + nomes(a.quem) + '.'; }
  /** O botão que esta conta tem, ou '' (já pediu). */
  function verbo(a) { return !a ? '' : a.pode ? 'Abrir o diário' : a.pedidoEm ? '' : 'Pedir para abrir'; }
  function enviar(deps, o) { return D.pedir(deps, 'POST', ROTA, { pedidoId: o.pedidoId, obra: o.obra, accao: o.accao }); }

  // ── Quem abre (o campo `diarios` do GET /movel/validar) ──
  function fundir(c) {
    var ls = lista(c && c.lista).map(function (x) {
      if (!x || !txt(x.id)) return null;
      var ps = lista(x.pedidos).filter(function (p) { return p && txt(p.nome); }).map(function (p) { return { nome: p.nome, em: txt(p.em) }; });
      var y = ps.length ? { id: x.id, codigo: txt(x.codigo), nomeObra: txt(x.nome) || txt(x.nomeObra), pedidos: ps } : null;
      if (y && x.comErro) y.comErro = true;
      return y;
    }).filter(Boolean);
    return ls.length ? { lista: ls } : null;
  }
  function paraGuardar(c) { return c && c.lista ? { lista: c.lista.map(function (x) { return { id: x.id, codigo: x.codigo, nome: x.nomeObra, pedidos: x.pedidos }; }) } : null; }
  function obra(x) { return junta([x.codigo, x.nomeObra]); }
  function quemPediu(x) { return nomes(x.pedidos.map(function (p) { return p.nome; }), true); }
  function titulo(x) { return junta([TITULO, x.codigo || x.nomeObra]); }
  function itens(c) {
    return c.lista.map(function (x) {
      var q = quemPediu(x) + (x.pedidos.length > 1 ? ' pedem' : ' pede');
      return { id: x.id, titulo: titulo(x), sub: junta([q, x.nomeObra]), curto: { t: TITULO, s: obra(x), v: '' }, alerta: false, x: x };
    });
  }
  /** Quem pediu e quando: [[nome, «hoje, 08:12»]]. */
  function pares(x, agora) { return x.pedidos.map(function (p) { return [p.nome, DT.quando(p.em, agora) || '—']; }); }
  /** `visto`: a hora do pedido mais recente que se viu (um «Abrir» que segue tarde não reabre o que entretanto se fechou). */
  function campos(x) { return { id: x.id, sub: obra(x), visto: x.pedidos.map(function (p) { return p.em; }).filter(Boolean).sort().pop() || '' }; }
  function corpo(q) { var c = q.campos || {}, b = { pedidoId: q.pedidoId, obra: c.id, accao: 'abrir' }; if (c.visto) b.visto = c.visto; return b; }
  function resposta(d) { return { repetido: !!(d && d.repetido), jaAberto: !!(d && d.jaAberto) }; }
  function feito(x) { return 'Diário aberto · ' + (x.codigo || x.nomeObra); }
  /** Só o que é próprio deste comando; o resto (rede, sessão) é a mensagem() de validar.js (null). */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'DIARIO_ABRIR_POR_INSTALAR' || c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (PARAR.indexOf(c) >= 0) return { accao: 'parar', code: c, details: null, texto: (e && e.message) || 'Não consegui abrir o diário.' };
    return null;
  }
  function entregue(q) { return q.titulo; }

  var api = { ROTA: ROTA, TIPO: TIPO, PREFIXO: PREFIXO, TITULO: TITULO, abertura: abertura, nomes: nomes, hora: hora, pedidoTxt: pedidoTxt, quemTxt: quemTxt, verbo: verbo, enviar: enviar, fundir: fundir, paraGuardar: paraGuardar,
    obra: obra, itens: itens, titulo: titulo, pares: pares, campos: campos, corpo: corpo, resposta: resposta, feito: feito, mensagem: mensagem, entregue: entregue, tituloFila: function () { return TITULO; }, mudou: function () { return ''; } };
  V.ligar(TIPO, TIPO, api);
  return api;
}));
