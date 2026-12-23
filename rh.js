/* DOE · Telemóvel — o perfil do RH (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «RH»): a lógica,
   sem DOM. UMD como validar.js (self.DoeMovelRh no browser, require em Node). O servidor (movelRH.js) diz, no campo `rh` do
   GET /movel/validar e SÓ a quem é do departamento RH, quem está ausente (hoje e na semana) e que férias estão paradas na chefia,
   pela regra do computador (doeMrhSemDecisao); aqui só se escreve cada coisa numa linha e se leva «Avisar a chefia»
   (POST /movel/rh/avisar) na fila de «Por validar» (validar.js, ligarRh). Regras desta página:
   - nenhuma regra de quem está parado, ausente ou é a chefia: é tudo do servidor;
   - avisar não decide nada: a decisão continua a ser da chefia, e a folha di-lo;
   - quem está ausente NUNCA fica escrito no telemóvel (o tipo pode ser uma doença): sem rede não se sabe, e diz-se;
   - «avisada» só quando o servidor o aceita; até lá a linha diz «A avisar…». */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./validar.js'));
  else raiz.DoeMovelRh = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelVal);
}(typeof self !== 'undefined' ? self : this, function (D, V) {
  'use strict';
  if (!D || !V) return null;
  var ROTA = '/movel/rh/avisar', TITULO = 'Avisar a chefia';
  var RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
  var A_PREPARAR = 'Avisar a chefia pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var MENSAGENS = {
    SEM_RH: 'Avisar a chefia é só para os Recursos Humanos.',
    CHEFIA_SEM_APP: 'A chefia não entra na aplicação: o aviso não lhe chegava. Fala com ela.',
    NAO_ENCONTRADO: 'Este pedido já não existe.',
  };
  function lista(v) { return Array.isArray(v) ? v : []; }
  function txt(v) { return typeof v === 'string' ? v : ''; }
  function dia(v) { return typeof v === 'string' && RE_DIA.test(v) ? v : ''; }
  function num(v) { var n = Number(v); return isFinite(n) && n > 0 ? n : 0; }

  // ── A leitura ──
  function ausente(a) {
    if (!a || typeof a !== 'object' || !txt(a.nome)) return null;
    return { id: String(a.id || ''), nome: a.nome, rotulo: txt(a.rotulo) || 'Ausência', inicio: dia(a.inicio), fim: dia(a.fim), parcial: a.parcial === true, horas: txt(a.horas), pendente: a.pendente === true };
  }
  function parada(p) {
    var ch = p && p.chefia;
    if (!p || !txt(p.id) || !ch || !txt(ch.id) || !dia(p.desde)) return null;
    return { id: p.id, nome: txt(p.nome) || '?', rotulo: txt(p.rotulo) || 'Ausência', inicio: dia(p.inicio), fim: dia(p.fim), desde: p.desde, dias: num(p.dias), avisadaEm: dia(p.avisadaEm),
      chefia: { id: ch.id, nome: txt(ch.nome) || 'a chefia', semApp: ch.semApp === true, ausenteHoje: ch.ausenteHoje === true, tel: txt(ch.tel) } };
  }
  /** O campo `rh` como a página o usa, ou null (a conta não é do RH, ou a Edge de antes). `ausentes: null` = não se sabe (a
      cópia do telemóvel não os guarda). */
  function fundir(rh) {
    if (!rh || typeof rh !== 'object' || !Array.isArray(rh.paradas)) return null;
    var a = rh.ausentes && typeof rh.ausentes === 'object' ? rh.ausentes : null, ps = rh.paradas.map(parada).filter(Boolean);
    var hoje = a ? lista(a.hoje).map(ausente).filter(Boolean) : [];
    return { hoje: dia(rh.hoje), comandos: rh.comandos === true, porInstalar: rh.porInstalar === true, paradas: ps, nParadas: Math.max(num(rh.nParadas), ps.length), nHoje: a ? Math.max(num(rh.nHoje), hoje.length) : null,
      ausentes: a ? { hoje: hoje, semana: lista(a.semana).map(ausente).filter(Boolean), segunda: dia(a.segunda), sexta: dia(a.sexta) } : null };
  }
  /** O que se escreve no telemóvel: as paradas (o mesmo que a cópia das férias por validar já guarda), nunca os ausentes. */
  function paraGuardar(rh) { return rh ? Object.assign({}, rh, { ausentes: null, nHoje: null }) : null; }
  /** Depois de o servidor aceitar: a linha diz «avisada hoje» sem esperar pela leitura. */
  function marcarAvisada(rh, id, em) { if (rh) rh.paradas.forEach(function (p) { if (p.id === id && dia(em)) p.avisadaEm = em; }); return rh; }

  // ── As palavras ──
  function dias(n) { return n + (n === 1 ? ' dia útil' : ' dias úteis'); }
  /** «Férias · até 31 dez» · «Doença · hoje» · «Médico · hoje, 09:00–11:00» · «Férias · 23 a 24 dez · por aprovar». */
  function subAusente(a, hoje) {
    var q;
    if (a.inicio && a.inicio === a.fim) q = (a.inicio === hoje ? 'hoje' : D.textoDiaCurto(a.inicio)) + (a.parcial && a.horas ? ', ' + a.horas : '');
    else if (a.inicio && a.fim && a.inicio <= hoje && a.fim >= hoje) q = a.fim === hoje ? 'até hoje' : 'até ' + D.textoDiaMes(a.fim);
    else q = V.intervalo(a.inicio, a.fim);
    return [a.rotulo, q, a.pendente ? 'por aprovar' : ''].filter(Boolean).join(' · ');
  }
  /** A semana que o servidor mandou é a que corre ou, ao fim-de-semana, a que vem? */
  function rotuloSemana(rh) { return rh && rh.ausentes && rh.ausentes.segunda > rh.hoje ? 'Próxima semana' : 'Esta semana'; }
  /** O estado de uma parada: 'enviar' (na fila), 'erro' (o servidor recusou), 'avisada' (hoje), 'falar' (a chefia não entra na
      app), 'ler' (o servidor ainda não tem o comando) ou 'avisar'. `hoje`: o dia de agora (não o da leitura). */
  function estado(rh, p, fila, contaId, hoje) {
    var meus = lista(fila).filter(function (q) { return q && q.tipo === 'val' && q.accao === 'avisar' && q.contaId === contaId && q.registoId === 'a-' + p.id && q.estado !== 'entregue'; });
    if (meus.some(function (q) { return q.estado !== 'parado'; })) return 'enviar';
    if (p.avisadaEm && p.avisadaEm === hoje) return 'avisada';
    if (p.chefia.semApp) return 'falar';
    if (!rh.comandos) return 'ler';
    return meus.length ? 'erro' : 'avisar';
  }
  /** A linha: { titulo, sub, pilula, cor, alerta, abre }. */
  function linha(p, est) {
    var base = [p.rotulo, V.intervalo(p.inicio, p.fim)].filter(Boolean).join(' · '), ha = 'há ' + dias(p.dias) + ' na chefia';
    if (est === 'avisada') return { titulo: p.nome, sub: base + ' · chefia avisada hoje', pilula: 'Avisado', cor: 'pos', alerta: false, abre: false };
    if (est === 'enviar') return { titulo: p.nome, sub: base + ' · ' + ha, pilula: 'A avisar…', cor: 'ama', alerta: false, abre: false };
    var antes = p.avisadaEm ? ' · avisada a ' + D.textoDiaMes(p.avisadaEm) : '';
    return { titulo: p.nome, sub: (est === 'erro' ? 'não entrou · ' : '') + base + ' · ' + ha + antes, pilula: est === 'falar' ? 'Falar com a chefia' : (est === 'ler' ? '' : TITULO), cor: est === 'erro' ? 'neg' : 'ama', alerta: true, abre: true };
  }
  /** A frase do topo, a próxima ação: { antes, em, depois }; null = não se sabe (fica a saudação).
      o: { itens (V.itens), estados (de cada parada), certo } */
  function topo(o) {
    var n = lista(o.itens).length, conta = function (e) { return lista(o.estados).filter(function (x) { return x === e; }).length; };
    if (n) {
      var ferias = o.itens.every(function (x) { return x.tipo === 'ferias' && x.x && x.x.tipo === 'FERIAS'; });
      return { antes: 'Tens ', em: ferias ? (n === 1 ? '1 pedido de férias' : n + ' férias') : n + (n === 1 ? ' pedido' : ' pedidos'), depois: ' para confirmar' };
    }
    var a = conta('avisar') + conta('erro'), f = conta('falar'), l = conta('ler'), pp = function (k) { return k + (k === 1 ? ' pedido parado' : ' pedidos parados'); };
    if (a) return { antes: 'Avisa a chefia de ', em: pp(a), depois: '' };
    if (f) return { antes: 'Fala com a chefia de ', em: pp(f), depois: '' };
    if (l) return { antes: '', em: pp(l), depois: ' na chefia' };
    return o.certo ? { antes: 'Nada para fazer agora', em: '', depois: '' } : null;
  }
  function numero(rh) { var n = rh ? rh.nHoje : null; return { n: n == null ? '–' : String(n), t: n === 1 ? 'ausente hoje' : 'ausentes hoje' }; }
  /** O que a folha diz que vai acontecer (só as férias têm o passo da chefia: as faltas vão directas ao RH). */
  function oQueAcontece(p) { return 'Vai um aviso a ' + p.chefia.nome + ': as férias de ' + p.nome + ' esperam a decisão. Quem decide continua a ser a chefia.'; }
  function feito(p) { return 'A avisar ' + p.chefia.nome; }

  // ── O comando (na fila de «Por validar»; validar.js chama estas) ──
  function campos(p) { return { id: p.id, visto: { chefiaId: p.chefia.id, desde: p.desde }, chefiaNome: p.chefia.nome }; }
  function corpo(q) { var c = q.campos || {}; return { pedidoId: q.pedidoId, id: c.id, visto: { chefiaId: c.visto && c.visto.chefiaId, desde: c.visto && c.visto.desde } }; }
  function resposta(d) { return { repetido: !!(d && d.repetido), jaAvisada: !!(d && d.jaAvisada), avisadaEm: dia(d && d.avisadaEm), chefiaNome: txt(d && d.chefiaNome) }; }
  /** O 409 MUDOU: o pedido já não está parado nesta chefia. */
  function mudou(actual, c) {
    var a = actual || {};
    if (a.status === 'APPROVED') return 'Já foi aprovado.';
    if (a.status === 'REJECTED') return 'Já foi recusado.';
    if (a.status === 'CANCELLED') return 'Foi cancelado.';
    if (a.status === 'PENDING' && a.etapa === 'RH') return 'A chefia já aprovou; falta o RH.';
    if (a.chefiaNome && c && c.chefiaNome && a.chefiaNome !== c.chefiaNome) return 'A chefia agora é ' + a.chefiaNome + '. Vê outra vez antes de avisar.';
    return 'Este pedido mudou entretanto. Vê outra vez antes de avisar.';
  }
  /** Só o que é próprio do aviso; o resto (rede, sessão, 409) é a mensagem() de validar.js (null). */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0;
    if (e && e.rede) return null;
    if (c === 'RH_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (MENSAGENS[c]) return { accao: 'parar', code: c, details: null, texto: (e && e.message) || MENSAGENS[c] };
    return null;
  }
  function entregue(q) { var r = q.resposta || {}; return (r.jaAvisada ? 'A chefia já tinha sido avisada hoje' : 'Chefia avisada') + ' · ' + (r.chefiaNome || (q.campos || {}).chefiaNome || '') + (r.jaAvisada ? '' : ' vê o aviso no computador'); }

  var api = { ROTA: ROTA, TITULO: TITULO, MENSAGENS: MENSAGENS, fundir: fundir, paraGuardar: paraGuardar, marcarAvisada: marcarAvisada, dias: dias, subAusente: subAusente, rotuloSemana: rotuloSemana,
    estado: estado, linha: linha, topo: topo, numero: numero, oQueAcontece: oQueAcontece, feito: feito,
    campos: campos, corpo: corpo, resposta: resposta, mudou: mudou, mensagem: mensagem, entregue: entregue };
  V.ligarRh(api);
  return api;
}));
