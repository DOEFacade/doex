/* DOE · Telemóvel — «Propostas de datas» no «Por validar» (24 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-ocorrencias-datas.html, parte 2): o que a folha de uma proposta mostra e o que se diz quando a decisão não entra. A lógica
   é a de propostas-datas.js (pura); a linha, a folha, o motivo da recusa, a fila e o Desfazer são os de «Por validar»
   (validar-ecra.js, `K.VA`). Nenhum estilo novo. Regras:
   - tudo o que vem do servidor entra por textContent;
   - sem os comandos no servidor (falta o SQL) a proposta lê-se, sem botões, e diz-se porquê;
   - 409 MUDOU: a folha diz quem a decidiu ou o que mudou. Só se abre por cima do Hoje ou do «Por enviar» sem outra folha aberta;
     senão, um aviso com «Ver». O comando sai da fila quando a pessoa a vê. */
(function () {
  'use strict';
  var R = self.DoeMovelDatas;
  if (!R) return;

  function criar(K) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, P = VA.pecas, $ = function (id) { return document.getElementById(id); };
    function semComandos() { var d = VA.datas(); return !d || !d.comandos; }

    // ── A folha de uma proposta (validar-ecra.js, abrirItem) ──
    function corpo(cc, x) {
      var p = x.x, al = R.alerta(p);
      P.faixaErro(cc, x);
      if (!K.online() && !semComandos()) cc.appendChild(P.faixa('neu', 'semrede', 'Sem rede. Podes decidir: segue quando houver rede.'));
      if (p.naoAprova) cc.appendChild(P.faixa('ama', 'alerta', p.naoAprova));
      if (al) { var f = P.faixa('ama', 'alerta', al); f.id = 'pdt-choque'; cc.appendChild(f); }
      P.sec(cc, 'O que muda'); P.campos(cc, R.pares(p)).id = 'pdt-muda'; P.nota(cc, R.efeito(p), 'pdt-efeito');
      P.sec(cc, 'Quem pede'); P.campos(cc, R.quemPede(p, Date.now())).id = 'pdt-quem';
      if (semComandos()) P.nota(cc, VA.datas() && VA.datas().porInstalar ? 'Decidir pelo telemóvel ainda não está instalado no servidor: por agora, decide no computador.' : 'Não consegui saber agora se podes decidir aqui. Tenta daqui a pouco, ou decide no computador.', 'vld-n-instalar');
    }
    function pe(p, x) {
      var w = el('div', 'mvb-pilha'), nao = x.x.naoAprova, b = bt('mvb-btn pri'), r = bt('mvb-btn', 'Recusar com motivo');
      b.id = 'b-pdt-aprovar'; b.appendChild(ic('ok')); b.appendChild(document.createTextNode('Aprovar')); b.setAttribute('aria-disabled', nao ? 'true' : 'false');
      b.addEventListener('click', function () {
        if (nao) { K.toast(nao, { ms: 6000 }); return; }
        var y = VA.achar(x.k); K.fecharFolha(); if (!y) { K.toast('Isto já não está por validar.'); return; }
        VA.comando({ tipo: R.TIPO, item: y.x, accao: 'aprovar' }, R.feito(y.x, 'aprovar'));
      });
      r.id = 'b-pdt-recusar'; r.addEventListener('click', function () { VA.abrirForm({ tipo: 'rec', k: x.k, texto: '' }); });
      w.appendChild(b); w.appendChild(r); p.appendChild(w);
    }

    // ── O que o servidor disse (validar-ecra.js, aoResultado) ──
    function mostrar(q) {
      var d = R.desfecho(q, Date.now()), f = K.folha({ b: true, titulo: d.titulo, sub: [q.titulo, q.campos && q.campos.sub].filter(Boolean).join(' · '),
        corpo: function (cc) {
          cc.appendChild(P.faixa(d.cor, d.cor === 'ama' ? 'alerta' : 'ok', d.texto, d.forte));
          if (d.sec) P.sec(cc, d.sec);
          if (d.pares.length) P.campos(cc, d.pares).id = 'pdt-ficou';
          if (d.nota) P.nota(cc, d.nota, 'pdt-nota');
        },
        pe: function (p) { var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', 'Fechar'); b.id = 'b-pdt-fechar'; b.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(b); p.appendChild(w); } });
      if (f) f.setAttribute('data-dono', 'pdt-desfecho');
      K.tirarDaFila(q); K.apagarItem(q.id);   // a pessoa viu: não há nada para repetir
      VA.redesenharTudo();
    }
    function naFila(q) { return K.fila().indexOf(q) >= 0; }
    function aoResultado(q, res, data) {
      var c = res.estado === 'entregue' || q.code === 'MUDOU' || q.code === 'NAO_ENCONTRADO';
      if (c && data && data.datas) { var n = data.datas.lista.length; data.datas.lista = data.datas.lista.filter(function (x) { return R.PREFIXO + x.id !== q.registoId; }); data.datas.total -= n - data.datas.lista.length; }
      if (res.estado !== 'parar') return;
      if (q.code !== 'MUDOU') { K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 }); return; }
      var d = $('folha-casca'), livre = !(d && d.open) && (K.vista() === 'v-hoje' || K.vista() === 'v-fila') && K.A.vista() === K.vista();
      if (livre) mostrar(q);
      else K.toast(q.titulo + ': ' + q.erro, { ms: 8000, acao: { rot: 'Ver', fn: function () { if (naFila(q)) mostrar(q); } } });
    }
    function verDaFila(q) {
      if (q.code === 'MUDOU') { mostrar(q); return; }
      K.irHoje(); if (VA.achar(q.registoId)) VA.abrirItem(q.registoId); else K.toast('Já não está por validar.');
    }
    var api = { folha: { sub: R.sub, corpo: corpo, pe: pe, semComandos: semComandos }, recusa: R.recusa, feitoRecusar: function (x) { return R.feito(x, 'recusar'); }, redesenhar: function () {}, aoResultado: aoResultado, verDaFila: verDaFila };
    VA.ligar(R.TIPO, api);
    return api;
  }
  self.DoeMovelDatasEcra = { criar: criar };
}());
