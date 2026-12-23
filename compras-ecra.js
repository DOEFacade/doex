/* DOE · Telemóvel — o ecrã do perfil das Compras (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html,
   «Compras»). O Hoje (o topo diz a próxima ação; os cartões «A chegar e atrasadas», «Por validar» e «Pedidos de material»), o
   separador «A chegar» (atrasadas, hoje e os 7 dias a seguir), o ecrã «Pedidos de material» e a folha «Confirmar data». A lógica é
   a de compras.js (pura); a casca dá o kit (`K`), com as peças do herói em `K.hd`, e «Por validar» (validar-ecra.js, `K.VA`) dá a
   leitura, a fila e o Desfazer: aqui não há leitura nem fila próprias. Nenhum estilo novo (vld-, mvb-, mv-). Regras:
   - tudo o que vem do servidor entra por textContent;
   - quem é das Compras decide-o o servidor (só a esses manda o campo `compras`); sem ele, nada disto aparece;
   - «Validar» e «Por validar» são do Coordenador, ou de quem tenha mesmo alguma coisa à espera;
   - o que se leu noutro dia não se mostra: «atrasada» e «hoje» só valem no dia da leitura. */
(function () {
  'use strict';
  var R = self.DoeMovelCompras, V = self.DoeMovelVal;
  if (!R || !V) return;
  var ATRASADAS_NO_HOJE = 5, PEDIDOS_NO_HOJE = 2, VALIDAR_NO_HOJE = 3;

  function criar(K) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    var VISTAS = ['v-chegar', 'v-pedidos'];
    function novo() { return { seg: '', aberta: '', data: '', visto: '' }; }

    function dados() { return VA.compras(); }
    /** A conta é das Compras: o servidor mandou-lhe o campo `compras` (uma cópia desta conta basta, sem rede). */
    function ativo() { return !!dados(); }
    function hoje() { return K.hojeDia().dia; }
    /** Os dados do dia, ou null: uma leitura de ontem não diz o que está atrasado hoje. */
    function doDia() { var d = dados(); return d && d.hoje === hoje() ? d : null; }
    function est(x) { return R.estado(dados(), x, K.fila(), K.contaId()); }
    function achar(id) { return R.achar(doDia(), id); }
    function validaCoisas() { return dados().coordenador || VA.itens().length > 0; }

    // ── Peças ──
    function cartao(id, titulo, n) {
      var s = el('section', 'mvb-cartao vld-sec'); s.id = id;
      if (titulo) {
        s.setAttribute('aria-labelledby', id + '-t');
        var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); h2.id = id + '-t';
        if (n) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(n))); }
        h.appendChild(h2); s.appendChild(h);
      }
      return s;
    }
    function calmo(s, id, texto) {
      var p = el('p', 'mvb-linha hd-ti-calmo'), ci = el('span', 'mvb-selo pos'); p.id = id;
      ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); p.appendChild(ci);
      p.appendChild(el('span', 'mvb-linha-t', texto)); s.appendChild(p);
    }
    function selo(cor, nome) { var s = el('span', 'mvb-selo' + (cor ? ' ' + cor : '')); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(nome)); return s; }
    function verMais(s, id, texto, fn) {
      var b = bt('mvb-linha vld-crit-todos'); b.id = id; b.setAttribute('data-k', id); b.appendChild(el('span', 'mvb-linha-t', texto)); b.appendChild(ic('chev'));
      b.addEventListener('click', fn); s.appendChild(b);
    }
    function linhaOc(x) {
      var e = est(x), l = R.linha(x, e, hoje(), R.dataNaFila(K.fila(), K.contaId(), x)), b = l.abre ? bt('mvb-linha vld-linha') : el('div', 'mvb-linha'), t = el('span', 'mvb-linha-t');
      b.setAttribute('data-oc', x.id); b.setAttribute('data-est', e); b.appendChild(selo(l.cor, 'camiao'));
      t.appendChild(el('b', null, l.titulo)); t.appendChild(el('small', l.alerta ? 'neg' : null, l.sub)); b.appendChild(t);
      if (l.pilula) b.appendChild(el('span', 'mvb-estado ama', l.pilula));
      if (l.abre) {
        b.setAttribute('data-k', 'cmp-' + x.id); b.setAttribute('aria-haspopup', 'dialog'); b.appendChild(ic('chev'));
        b.setAttribute('aria-label', [l.titulo, l.sub, e === 'ler' ? 'Ver' : R.TITULO].join('. '));
        b.addEventListener('click', function () { abrirData(x.id); });
      }
      return b;
    }
    function linhaPedido(p) {
      var x = R.linhaPedido(p, hoje()), l = el('div', 'mvb-linha'), t = el('span', 'mvb-linha-t'); l.setAttribute('data-ped', p.id); l.appendChild(selo('ama', 'caixa'));
      t.appendChild(el('b', null, x.titulo)); t.appendChild(el('small', x.alerta ? 'neg' : null, x.sub)); l.appendChild(t);
      return l;
    }
    /** Não se sabe (a leitura é de outro dia, ou não chegou): a ler, ou o porquê. */
    function semSaber(s, oQue, noHoje) {
      if (VA.lendo()) { VA.pecas.esqueleto(s); return; }
      s.appendChild(el('p', 'mv-nada vld-msg', K.online() ? (VA.erro() || 'Não consegui ler ' + oQue + '. ' + (noHoje ? 'Toca na data para tentar outra vez.' : 'Para tentar outra vez, volta ao Hoje e toca na data.')) : (oQue.charAt(0).toUpperCase() + oQue.slice(1)) + ' de hoje: aparecem quando houver rede.'));
    }

    // ── O Hoje ──
    function desenharHoje(v) {
      var d = doDia(), n = VA.itens().length, val = validaCoisas(), t = R.topo({ c: d, estados: d ? d.atrasadas.map(est) : [], pendentes: n, certo: VA.certo() });
      var h = K.hd.heroi(v, {});
      if (t) { var h1 = h.querySelector('#h-hola'); limpar(h1); if (t.antes) h1.appendChild(document.createTextNode(t.antes)); if (t.em) h1.appendChild(el('em', null, t.em)); if (t.depois) h1.appendChild(document.createTextNode(t.depois)); }
      h.appendChild(K.hd.numero(R.numero(d)));
      var w0 = el('div', 'mvb-acoes hd-acoes'), acao = function (k, nome, rot, fn, ponto) {
        var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(nome)); if (ponto) sp.appendChild(el('i'));
        b.appendChild(sp); b.appendChild(document.createTextNode(rot)); b.setAttribute('data-k', 'ac-' + k); b.setAttribute('data-reg', k);
        if (ponto) b.setAttribute('aria-label', rot + ', ' + n + ' à espera');
        b.addEventListener('click', fn); w0.appendChild(b);
      };
      if (val) acao('validar', 'ok', 'Validar', function () { if (VA.itens().length) VA.abrirPrimeiro(); else K.toast(VA.certo() ? 'Nada por validar: está tudo em dia.' : 'Ainda não sei o que está por validar.'); }, n > 0);
      acao('chegar', 'camiao', 'Ver chegadas', function () { S.seg = ''; K.irChegar(); });
      acao('pedidos', 'caixa', 'Ver pedidos', function () { K.abrir('v-pedidos'); });
      var crit = VA.temCriticos();   // quem é das Compras e aprova o nível 3 dos mapas não perde os Críticos
      if (crit) acao('criticos', 'critico', 'Críticos', function () { VA.abrirCriticos(); });
      h.appendChild(w0);
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true);
      w.appendChild(cartaoChegar(d));
      w.appendChild(val ? VA.seccao(VALIDAR_NO_HOJE, { nada: 'Nada por validar: está tudo em dia.' }) : VA.avisosCartao());
      w.appendChild(cartaoPedidos(d));
      if (crit) w.appendChild(VA.seccaoCriticos());
    }
    function cartaoChegar(d) {
      var n = d ? d.nAtrasadas + d.nHoje : 0, s = cartao('cmp-chegar', 'A chegar e atrasadas', n);
      if (!d) { semSaber(s, 'as encomendas', true); return s; }
      if (!n) calmo(s, 'cmp-chegar-nada', 'Sem atrasos e nada a chegar hoje: está tudo em dia.');
      d.atrasadas.slice(0, ATRASADAS_NO_HOJE).concat(d.deHoje.slice(0, 1)).forEach(function (x) { s.appendChild(linhaOc(x)); });
      if (n > 1) verMais(s, 'b-cmp-chegar', 'Ver as ' + n + ' chegadas', function () { S.seg = d.nAtrasadas ? 'atrasadas' : 'deHoje'; K.irChegar(); });
      else if (d.nSemana) verMais(s, 'b-cmp-chegar', 'Ver os próximos 7 dias (' + d.nSemana + ')', function () { S.seg = 'semana'; K.irChegar(); });
      if (d.semData) VA.pecas.nota(s, R.semData(d.semData));
      return s;
    }
    function cartaoPedidos(d) {
      var ps = d && d.pedidos, s = cartao('cmp-ped', 'Pedidos de material', ps ? d.nPedidos : 0);
      if (!ps) { semSaber(s, 'os pedidos de material', true); return s; }
      if (!ps.length) { calmo(s, 'cmp-ped-nada', 'Nenhum pedido aberto: está tudo em dia.'); return s; }
      ps.slice(0, PEDIDOS_NO_HOJE).forEach(function (p) { s.appendChild(linhaPedido(p)); });
      if (d.nPedidos > PEDIDOS_NO_HOJE) verMais(s, 'b-cmp-ped', 'Ver os ' + d.nPedidos + ' pedidos', function () { K.abrir('v-pedidos'); });
      return s;
    }

    // ── O separador «A chegar» e o ecrã «Pedidos de material» ──
    function desenhar(v) {
      var sv = $(v); if (!sv || VISTAS.indexOf(v) < 0) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null;
      limpar(sv);
      if (v === 'v-chegar') desenharChegar(sv); else desenharPedidos(sv);
      if (k) { var x = sv.querySelector('[data-k="' + k + '"]'); if (x) K.A.focar(x); }
    }
    function desenharChegar(sv) {
      var d = doDia(), seg = S.seg || (d && !d.nAtrasadas ? 'deHoje' : 'atrasadas'), c = dados();
      var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', 'A chegar'); h1.id = 'cmp-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab);
      sv.appendChild(el('p', 'mv-lead', c && c.comandos ? 'toca numa encomenda para confirmar a data' : 'o que os fornecedores têm por entregar'));
      var s = cartao('cmp-lista', ''); s.setAttribute('aria-label', 'Encomendas por receber'); sv.appendChild(s);
      var l = el('div', 'mvb-linha so-t'), t = el('span', 'mvb-linha-t'), g = el('div', 'mv-segm'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Que encomendas');
      [['atrasadas', 'Atrasadas'], ['deHoje', 'Hoje'], ['semana', 'Semana']].forEach(function (o) {
        var b = bt('', o[1]); b.setAttribute('aria-pressed', String(seg === o[0])); b.setAttribute('data-k', 'cmp-seg-' + o[0]);
        b.addEventListener('click', function () { S.seg = o[0]; desenhar('v-chegar'); }); g.appendChild(b);
      });
      t.appendChild(g); l.appendChild(t); s.appendChild(l);
      if (!d) semSaber(s, 'as encomendas');
      else {
        var ls = d[seg], n = { atrasadas: d.nAtrasadas, deHoje: d.nHoje, semana: d.nSemana }[seg];
        if (!ls.length) calmo(s, 'cmp-lista-nada', { atrasadas: 'Sem atrasos: está tudo em dia.', deHoje: 'Nada a chegar hoje.', semana: 'Nada a chegar nos próximos 7 dias.' }[seg]);
        ls.forEach(function (x) { s.appendChild(linhaOc(x)); });
        if (n > ls.length) VA.pecas.nota(s, 'Há mais no computador: aqui só as primeiras.');
        if (d.semData) VA.pecas.nota(sv, R.semData(d.semData), 'cmp-sem-data');
      }
      VA.pecas.nota(sv, 'Consultas, encomendas novas e receções: no computador.');
    }
    function desenharPedidos(sv) {
      var d = doDia(), ps = d && d.pedidos;
      var p = el('p', 'mv-lead', 'Quem trata os pedidos é o gestor do projeto, no computador.'); p.tabIndex = -1; p.setAttribute('data-foco-inicial', ''); sv.appendChild(p);
      var s = cartao('cmp-peds', 'Das obras', ps ? d.nPedidos : 0); sv.appendChild(s);
      if (!ps) { semSaber(s, 'os pedidos de material'); return; }
      if (!ps.length) calmo(s, 'cmp-peds-nada', 'Nenhum pedido aberto: está tudo em dia.');
      ps.forEach(function (x) { s.appendChild(linhaPedido(x)); });
      if (d.pedidosCortado || d.nPedidos > ps.length) VA.pecas.nota(s, 'Há mais no computador: aqui só os primeiros.');
    }

    // ── A folha «Confirmar data» ──
    function folhaAberta() { var f = $('folha-casca'); return f && f.open && f.getAttribute('data-dono') === 'cmp-data:' + S.aberta ? f : null; }
    /** O que a folha mostra: só se redesenha quando isto muda (um redesenho a meio tirava o foco do campo da data). */
    function aspeto(x, e) { return [x.prevista, x.confirmada, e, dados().porInstalar, hoje()].join('|'); }
    function corpoData(cc, x, e) {
      if (e === 'erro') { var q = K.fila().filter(function (y) { return y.tipo === 'val' && y.registoId === R.PREFIXO + x.id && y.estado === 'parado'; })[0]; var fx = VA.pecas.faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'Não entrou'), lk = bt('mv-faixa-b', 'Ver em «Por enviar»'); lk.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir('v-fila'); }); fx.querySelector('.mv-faixa-t').appendChild(document.createElement('br')); fx.querySelector('.mv-faixa-t').appendChild(lk); cc.appendChild(fx); }
      var atr = x.prevista < hoje(), pares = [['Fornecedor', x.fornecedor || '—'], ['Prevista', K.textoDiaCurto(x.prevista)]];
      if (atr) pares.push(['Atraso', R.dias(x.dias)]);
      if (x.obra) pares.push(['Obra', x.obra]);
      if (x.confirmada) pares.push(['Confirmada a', K.textoDiaMes(x.confirmada)]);
      if (x.parcial) pares.push(['Recebido', 'já veio parte']);
      VA.pecas.campos(cc, pares).id = 'cmp-campos';
      var t = el('p', 'mv-folha-txt'); t.id = 'cmp-txt';
      if (e === 'ler') { t.textContent = dados().porInstalar ? 'Confirmar a data pelo telemóvel ainda não está instalado no servidor: por agora, confirma no computador.' : 'Não consegui saber agora se a data pode ser confirmada. Tenta daqui a pouco, ou confirma no computador.'; cc.appendChild(t); return; }
      var lb = el('label', 'mv-lh', 'Nova data de chegada'); lb.htmlFor = 'c-cmp-data'; cc.appendChild(lb);
      var inp = el('input', 'mv-in'); inp.type = 'date'; inp.id = 'c-cmp-data'; inp.min = hoje(); inp.required = true; inp.value = S.data; inp.setAttribute('aria-describedby', 'cmp-erro cmp-txt');
      var er = el('p', 'mv-erro', ''); er.id = 'cmp-erro'; er.setAttribute('role', 'alert'); er.hidden = true;
      var mudou = function () { S.data = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : ''; t.textContent = R.oQueAcontece(x, S.data); if (!er.hidden) erroData(); };
      inp.addEventListener('change', mudou); inp.addEventListener('input', mudou);
      cc.appendChild(inp); cc.appendChild(er); t.textContent = R.oQueAcontece(x, S.data); cc.appendChild(t);
    }
    /** Mostra (ou tira) o erro da data. → o erro. */
    function erroData() { var m = R.dataInvalida(S.data, hoje()), er = $('cmp-erro'); if (er) { er.textContent = m; er.hidden = !m; } return m; }
    function peData(pe, x, e) {
      var w = el('div', 'mvb-pilha'), b;
      if (e !== 'ler') {
        b = bt('mvb-btn pri', R.TITULO); b.id = 'b-cmp-ok';
        b.addEventListener('click', function () {
          if (erroData()) { var i = $('c-cmp-data'); if (i) i.focus(); return; }
          var y = achar(x.id), ey = y && est(y), data = S.data; S.aberta = ''; K.fecharFolha();
          if (!y || (ey !== 'confirmar' && ey !== 'erro')) { K.toast(ey === 'enviar' ? 'Esta data já está a ser confirmada.' : 'Esta encomenda já não está por receber.'); return; }
          VA.comando({ tipo: 'data', item: y, data: data }, R.feito(y, data));
        });
        w.appendChild(b);
      }
      var n = bt('mvb-btn', b ? 'Agora não' : 'Fechar'); n.id = 'b-cmp-nao'; n.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(n);
      pe.appendChild(w);
    }
    function abrirData(id) {
      var x = achar(id), e = x && est(x), daVista = K.vista();
      if (!x) { K.toast('Esta encomenda já não aparece nesta lista. Vê-a no computador.'); return; }
      if (e === 'enviar') { K.toast('Esta data já está a ser confirmada.'); return; }
      S.aberta = id; S.data = x.prevista < hoje() ? '' : x.prevista; S.visto = aspeto(x, e);   // atrasada: a data dá-a o fornecedor, não se propõe
      var f = K.folha({ b: true, titulo: R.titulo(x), sub: [x.material, x.op ? 'OP ' + x.op : ''].filter(Boolean).join(' · '),
        corpo: function (cc) { corpoData(cc, x, e); }, pe: function (pe) { peData(pe, x, e); },
        depois: function () { return document.querySelector('#' + daVista + ' [data-k="cmp-' + id + '"]') || $(daVista === 'v-chegar' ? 'cmp-h1' : 'h-hola'); } });
      if (f) f.setAttribute('data-dono', 'cmp-data:' + id);
    }
    /** A folha aberta acompanha a leitura: se a encomenda já não está por receber, fecha e diz porquê. */
    function redesenharFolha() {
      if (!folhaAberta()) return;
      var x = achar(S.aberta), e = x && est(x);
      if (!x || e === 'enviar') { K.fecharFolha(); K.toast(x ? 'Esta data já está a ser confirmada.' : (doDia() ? 'Esta encomenda já não está por receber nos próximos dias.' : 'O dia mudou: vê outra vez o que está por chegar.')); return; }
      if (aspeto(x, e) === S.visto) return;
      S.visto = aspeto(x, e);
      var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, foco = ae && (pe.contains(ae) || c.contains(ae)) ? ae.id : '';
      limpar(c); corpoData(c, x, e); limpar(pe); peData(pe, x, e);
      if (foco && $(foco)) K.A.focar($(foco));
    }
    function redesenhar() { var v = K.vista(); if (VISTAS.indexOf(v) >= 0 && K.A.vista() === v) { if (ativo()) desenhar(v); } redesenharFolha(); }

    // ── O que o servidor disse a um «Confirmar data» (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      if (res.estado === 'entregue') { if (data && data.compras) R.marcarConfirmada(data.compras, q.campos.id, q.resposta); K.toast(R.entregue(q), { ms: 6000 }); }
      else if (res.estado === 'parar') K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 });
    }
    function verDaFila(q) { K.irHoje(); if (achar(q.campos.id)) abrirData(q.campos.id); else K.toast('Esta encomenda já não aparece nesta lista (recebida, cancelada ou com data a mais de 7 dias). Vê-a no computador.', { ms: 6000 }); }

    var api = { VISTAS: VISTAS, ROTULO: { 'v-chegar': 'A chegar', 'v-pedidos': 'Pedidos de material' }, TITULO: { 'v-chegar': 'A chegar', 'v-pedidos': 'Pedidos de material' }, ativo: ativo, desenharHoje: desenharHoje, desenhar: desenhar, abrirData: abrirData,
      redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S = novo(); } };
    VA.ligar('data', api);
    return api;
  }
  self.DoeMovelComprasEcra = { criar: criar };
}());
