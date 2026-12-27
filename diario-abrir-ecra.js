/* DOE · Telemóvel — «Abrir o diário» no «Por validar» do Diretor de Obra e do gestor de projeto (27 dez 2026): a folha de um pedido.
   A lógica é a de diario-abrir.js (pura); a linha, a fila e o Desfazer são os de «Por validar» (validar-ecra.js, `K.VA`). A folha de
   quem pede é da casca (folhaDiarioFechado). Nenhum estilo novo; tudo o que vem do servidor entra por textContent. */
(function () {
  'use strict';
  var R = self.DoeMovelDiarioAbrir;
  if (!R) return;

  function criar(K) {
    var VA = K.VA, el = K.el, bt = K.bt, P = VA.pecas;
    function corpo(cc, x) {
      P.faixaErro(cc, x);
      if (!K.online()) cc.appendChild(P.faixa('neu', 'semrede', 'Sem rede. Podes abrir: segue quando houver rede.'));
      P.sec(cc, 'Quem pede'); P.campos(cc, R.pares(x.x, Date.now())).id = 'dab-quem';
      P.nota(cc, 'Com o diário aberto, o telemóvel volta a pedir o registo do dia a quem está nesta obra. Fecha-se no computador, na ficha da obra.', 'dab-nota');
    }
    function pe(p, x) {
      var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', R.TITULO); b.id = 'b-dab-abrir';
      b.addEventListener('click', function () {
        var y = VA.achar(x.k); K.fecharFolha(); if (!y) { K.toast('Este diário já está aberto.'); return; }
        VA.comando({ tipo: R.TIPO, item: y.x }, R.feito(y.x));
      });
      w.appendChild(b); p.appendChild(w);
    }
    function aoResultado(q, res, data) {
      if ((res.estado === 'entregue' || q.code === 'JA_ABERTO' || q.code === 'MUDOU') && data && data.diarios) {
        data.diarios.lista = data.diarios.lista.filter(function (x) { return R.PREFIXO + x.id !== q.registoId; });
        if (!data.diarios.lista.length) delete data.diarios;
      }
      if (res.estado === 'entregue') { if (K.relerHoje) K.relerHoje(); return; }
      if (res.estado === 'parar') K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 });
    }
    function verDaFila(q) { K.irHoje(); if (VA.achar(q.registoId)) VA.abrirItem(q.registoId); else K.toast('Já não está por abrir.'); }
    var api = { folha: { sub: function (x) { return R.obra(x); }, corpo: corpo, pe: pe, semComandos: function () { return false; } }, redesenhar: function () {}, aoResultado: aoResultado, verDaFila: verDaFila };
    VA.ligar(R.TIPO, api);
    return api;
  }
  self.DoeMovelDiarioAbrirEcra = { criar: criar };
}());
