/* DOE · Telemóvel — os ecrãs do armazém (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «Armazém»). O Hoje (o
   topo diz a próxima ação; «A chegar», «A enviar», «Material a reservar»), os separadores «Receber» e «Enviar», e os dois registos com a
   foto da guia: «Receber na fábrica» e «Enviar da fábrica» («Saiu»). A lógica é a de armazem.js (pura); a casca dá o kit (`K`), a fila e o
   envio. Nenhum estilo novo (vld-, mvb-, mv-). Regras:
   - tudo o que vem do servidor entra por textContent;
   - quem é do armazém decide-o o servidor; outra conta (403), ou a Edge de antes (404), fica com o Hoje de sempre, sem barulho;
   - o aviso logo a seguir ao toque diz «a registar» (com Desfazer); «Recebida» e «Saiu» só depois de o servidor aceitar;
   - o que se conferiu e fotografou fica em memória ao sair do ecrã, até se registar ou sair da conta. */
(function () {
  'use strict';
  var R = self.DoeMovelArmazem;
  if (!R) return;
  var MS_RELER = 60 * 1000, ESPERAS = [5000, 30000, 120000], PEDIDOS_NO_HOJE = 2;
  var SEGS = { chegar: [['hoje', 'Hoje'], ['amanha', 'Amanhã'], ['semana', 'Esta semana']], enviar: [['hoje', 'Hoje'], ['amanha', 'Amanhã']] };
  var VISTAS = ['v-receber', 'v-enviar', 'v-arm-oc', 'v-arm-pt', 'v-arm-pedidos'], BARRAS = { 'v-arm-oc': 'barra-arm-oc', 'v-arm-pt': 'barra-arm-pt', 'v-arm-pedidos': 'barra-arm-ped' };

  function criar(K) {
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var ADIAR = self.DOE_MOVEL_TF_ADIAR || 5000, S = novo(), retidos = {};
    function novo() { return { lendo: false, erro: '', falhou: false, fora: false, lidoMs: 0, falhas: 0, timer: null, copia: null, seg: { chegar: 'hoje', enviar: 'hoje' }, q: '', forms: {}, aberto: { 'v-arm-oc': '', 'v-arm-pt': '' }, sel: {}, enviando: false, urls: new Map() }; }

    // ── A cópia da conta e a leitura (o molde de operario-ecra.js) ──
    function lsApagar() { try { localStorage.removeItem(R.LS); } catch (e) { /* sem armazenamento */ } }
    function dados() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia.data;
      var t = null; try { t = localStorage.getItem(R.LS); } catch (e) { t = null; }
      var d = t ? R.deGuardado(t, conta) : null;
      if (t && !d) lsApagar();
      S.copia = d ? { contaId: conta, data: d } : null;
      return d;
    }
    function apagarCopia() { S.copia = null; lsApagar(); }
    function ativo() { var s = K.sessao(); return !!(s && s.soTelemovel) && !S.fora; }
    /** O servidor disse que esta conta é do armazém (uma cópia desta conta basta, sem rede). */
    function armazem() { return ativo() && !!dados(); }
    function aSaber() { return ativo() && !dados() && S.lendo; }
    /** Sem leitura: o que a página diz em vez de «não estás em nenhuma obra» ('' = sabe-se, ou ainda se está a ler). */
    function semLeitura() { return !ativo() || dados() || S.lendo || !S.falhou || !K.online() ? '' : (S.erro || 'Não consegui ler o que chega e o que sai.') + ' Para tentar já, toca na data.'; }
    function doDia() { var d = dados(); return d && d.hoje === K.hojeDia().dia ? d : null; }
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !ativo() || !K.online() || !K.A.sessaoValida()) return;
      if (!forcar && Date.now() - S.lidoMs < MS_RELER && dados()) return;
      var conta = K.contaId(), s0 = S, r;
      S.lendo = true; clearTimeout(S.timer);
      try { r = await R.ler(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta: esta leitura não é dela
      var d = r.ok ? R.fundir(r.data) : null;
      if (d) {
        S.copia = { contaId: conta, data: d }; S.erro = ''; S.falhou = false; S.falhas = 0; S.lidoMs = Date.now();
        var t = R.paraGuardar(conta, d); try { if (t) localStorage.setItem(R.LS, t); else lsApagar(); } catch (e) { /* sem espaço: fica em memória */ }
      } else {
        var f = R.falha(r); S.falhou = true;
        if (f.tipo === 'embreve') S.fora = true;
        else if (f.tipo === 'recusa') { apagarCopia(); S.fora = true; S.recusado = true; }
        else if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
        else S.erro = f.texto;
        if (f.tipo === 'repetir') { var ms = Math.max(ESPERAS[Math.min(S.falhas, ESPERAS.length - 1)], (f.retryAfter || 0) * 1000); S.falhas++; S.timer = setTimeout(function () { ler(true); }, ms); }
      }
      redesenhar();
      if (d) K.drenar(false);   // o que esperava por se saber que a conta é do armazém
      if (K.A.fabricaMudou) K.A.fabricaMudou();
    }
    function redesenhar() { K.desenharNav(); K.redesenharHoje(); var v = K.vista(); if (VISTAS.indexOf(v) >= 0 && K.A.vista() === v && armazem()) desenhar(v); }
    function fila() { return K.fila().filter(function (q) { return q.tipo === 'arm' && q.contaId === K.contaId(); }); }
    function aCaminho(id) { return R.aCaminho(K.fila(), K.contaId(), id); }

    // ── Peças ──
    function cartao(id, titulo, n) {
      var s = el('section', 'mvb-cartao vld-sec'); s.id = id;
      if (titulo) {
        var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); h2.id = id + '-t'; s.setAttribute('aria-labelledby', h2.id);
        if (n) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(n))); }
        h.appendChild(h2); s.appendChild(h);
      }
      return s;
    }
    function calmo(s, id, texto) {
      var p = el('p', 'mvb-linha hd-ti-calmo'), ci = el('span', 'mvb-selo pos'); p.id = id;
      ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); p.appendChild(ci); p.appendChild(el('span', 'mvb-linha-t', texto)); s.appendChild(p);
    }
    function linha(s, x, fn) {
      var b = fn ? bt('mvb-linha vld-linha') : el('div', 'mvb-linha'), si = el('span', 'mvb-selo' + (x.cor ? ' ' + x.cor : '')), t = el('span', 'mvb-linha-t');
      si.setAttribute('aria-hidden', 'true'); si.appendChild(ic(x.icone)); b.appendChild(si);
      t.appendChild(el('b', null, x.titulo)); if (x.sub) t.appendChild(el('small', x.alerta ? 'neg' : null, x.sub)); b.appendChild(t);
      if (x.pilula) b.appendChild(el('span', 'mvb-estado ama', x.pilula));
      if (x.k) b.setAttribute('data-k', x.k);
      if (fn) { b.appendChild(ic('chev')); b.addEventListener('click', fn); }
      s.appendChild(b); return b;
    }
    function verMais(s, id, texto, fn) {
      var b = bt('mvb-linha vld-crit-todos'); b.id = id; b.setAttribute('data-k', id); b.appendChild(el('span', 'mvb-linha-t', texto)); b.appendChild(ic('chev')); b.addEventListener('click', fn); s.appendChild(b);
    }
    function segmentos(s, qual, rotulo, depois) {
      var l = el('div', 'mvb-linha so-t'), t = el('span', 'mvb-linha-t'), g = el('div', 'mv-segm'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', rotulo);
      SEGS[qual].forEach(function (o) { var b = bt('', o[1]); b.setAttribute('aria-pressed', String(S.seg[qual] === o[0])); b.setAttribute('data-k', 'arm-' + qual + '-' + o[0]); b.addEventListener('click', function () { S.seg[qual] = o[0]; depois(); }); g.appendChild(b); });
      t.appendChild(g); l.appendChild(t); s.appendChild(l);
    }
    function semSaber(s) {
      if (S.lendo) { K.VA.pecas.esqueleto(s); return; }
      s.appendChild(el('p', 'mv-nada vld-msg', K.online() ? (S.erro || 'Não consegui ler o que chega e o que sai. Volta ao Hoje e toca na data para tentar outra vez.') : 'O que chega e o que sai aparece quando houver rede.'));
    }
    function linhaOc(s, x) { var h = K.hojeDia().dia, p = aCaminho(x.id); return linha(s, { icone: 'caixa', titulo: R.tituloOc(x), sub: R.subOc(x, h), pilula: p ? 'a registar' : '', k: 'arm-oc-' + x.id }, p ? null : function () { abrirForm('receber', x.id); }); }
    function linhaPt(s, x) {
      var h = K.hojeDia().dia, p = aCaminho(x.id);
      if (x.saiuAs) return linha(s, { icone: 'ok', cor: 'pos', titulo: R.tituloPt(x), sub: R.subPt(x, h), k: 'arm-pt-' + x.id });
      return linha(s, { icone: 'camiao', titulo: R.tituloPt(x), sub: R.subPt(x, h), alerta: !!x.dia && x.dia < h, pilula: p ? 'a registar' : '', k: 'arm-pt-' + x.id }, p ? null : function () { abrirForm('saiu', x.id); });
    }
    function linhaPed(s, p) { var x = R.linhaPedido(p, K.hojeDia().dia); linha(s, { icone: 'lista', cor: 'ama', titulo: x.titulo, sub: x.sub }); }
    function porTratar(l) { return l.filter(function (x) { return !aCaminho(x.id); }).length; }
    /** As OC atrasadas ainda por tratar, menos as que já vão a caminho. */
    function atrasadas(d) { return Math.max(0, d.nChegar.atrasadas - d.chegar.outras.filter(function (x) { return x.prevista && x.prevista < d.hoje && aCaminho(x.id); }).length); }
    function irProcurar() { K.irVista('v-receber'); var q = $('arm-q'); if (q) { K.A.focar(q); if (q.scrollIntoView) q.scrollIntoView({ block: 'center' }); } }
    /** Quantos faltam, contando os que não couberam na leitura. */
    function faltam(l, total) { return Math.max(0, total - l.length) + porTratar(l); }

    // ── O Hoje ──
    function desenharHoje(v) {
      var d = doDia(), parados = fila().filter(function (q) { return q.estado === 'parado'; }).length, ch = d ? faltam(d.chegar.hoje, d.nChegar.hoje) : 0, sa = d ? faltam(d.enviar.hoje, d.nEnviar.hoje) : 0;
      var h = K.hd.heroi(v, {}), t = R.topo({ d: d, chegam: ch, saem: sa, parados: parados, atrasadas: d ? atrasadas(d) : 0, responder: R.porResponder(d) });
      if (t) { var h1 = h.querySelector('#h-hola'); limpar(h1); if (t.antes) h1.appendChild(document.createTextNode(t.antes)); if (t.em) h1.appendChild(el('em', null, t.em)); if (t.depois) h1.appendChild(document.createTextNode(t.depois)); }
      if (d) h.appendChild(K.hd.numero({ n: String(ch), t: 'a chegar hoje', est: sa ? sa + ' a enviar' : '' }));
      var w0 = el('div', 'mvb-acoes hd-acoes');
      [['receber', 'caixa', 'Receber', function () { K.irVista('v-receber'); }], ['enviar', 'camiao', 'Enviar', function () { K.irVista('v-enviar'); }], ['ocorrencia', 'alerta', 'Ocorrência', function () { K.abrir('v-registo'); }]].forEach(function (a) {
        var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(a[1])); b.appendChild(sp); b.appendChild(document.createTextNode(a[2])); b.setAttribute('data-k', 'ac-' + a[0]); b.addEventListener('click', a[3]); w0.appendChild(b);
      });
      h.appendChild(w0);
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true);
      if (!d) { var s0 = cartao('arm-sem', 'A chegar e a enviar'); semSaber(s0); w.appendChild(s0); return; }
      w.appendChild(cartaoChegar(d)); w.appendChild(cartaoEnviar(d, 'arm-enviar', 'A enviar', K.redesenharHoje)); if (d.nPedidos) w.appendChild(cartaoPedidos(d));
    }
    function cartaoChegar(d) {
      var seg = S.seg.chegar, l = d.chegar[seg], at = atrasadas(d), s = cartao('arm-chegar', 'A chegar', faltam(l, d.nChegar[seg]));
      segmentos(s, 'chegar', 'Que dias', K.redesenharHoje);
      if (!l.length) calmo(s, 'arm-chegar-nada', seg === 'hoje' ? 'Nada a chegar hoje.' + (at || R.porResponder(d) ? '' : ' Está tudo em dia.') : 'Nada a chegar neste período.');
      l.forEach(function (x) { linhaOc(s, x); });
      if (d.nChegar[seg] > l.length) K.VA.pecas.nota(s, 'Há mais: procura-as em «Receber».');
      if (at) linha(s, { icone: 'alerta', cor: 'ama', titulo: R.pl(at, 'OC atrasada', 'OC atrasadas') + ' por receber', sub: 'Chegou alguma? Procura-a', k: 'arm-atrasadas' }, irProcurar);
      if (d.nChegar.outras) verMais(s, 'b-arm-outra', 'Chegou outra? Procura-a', irProcurar);
      return s;
    }
    function cartaoEnviar(d, id, titulo, depois) {
      var seg = S.seg.enviar, l = d.enviar[seg], s = cartao(id, titulo, titulo ? faltam(l, d.nEnviar[seg]) : 0); if (!titulo) s.setAttribute('aria-label', 'Transportes que saem da fábrica');
      segmentos(s, 'enviar', 'Que dia', depois);
      l.forEach(function (x) { linhaPt(s, x); });
      if (!l.length) calmo(s, id + '-nada', seg === 'hoje' ? (d.saidos.length ? 'Já saiu tudo.' : 'Nada a enviar hoje.') + (atrasadas(d) || d.ptAntigos || R.porResponder(d) ? '' : ' Está tudo em dia.') : 'Nada a enviar amanhã.');
      if (seg === 'hoje') d.saidos.forEach(function (x) { linhaPt(s, x); });
      if (d.nEnviar[seg] > l.length) K.VA.pecas.nota(s, 'Há mais no computador: aqui só os primeiros.');
      return s;
    }
    function cartaoPedidos(d) {
      var s = cartao('arm-ped', 'Material a reservar', d.nPedidos);
      d.pedidos.slice(0, PEDIDOS_NO_HOJE).forEach(function (p) { linhaPed(s, p); });
      var porResp = d.pedidos.filter(function (p) { return !p.resp; }).length;
      if (d.responde || d.nPedidos > PEDIDOS_NO_HOJE) verMais(s, 'b-arm-ped', d.responde ? (porResp ? 'Responder' : 'Ver a resposta') : 'Ver os ' + d.nPedidos + ' materiais', function () { K.abrir('v-arm-pedidos'); });
      return s;
    }

    // ── Os separadores e a lista do material a reservar ──
    function desenhar(v) {
      var sv = $(v); if (!sv || VISTAS.indexOf(v) < 0) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null, sel = k === 'arm-q' || (k && k.indexOf('arm-rq-') === 0) ? ae.selectionStart : null;
      limpar(sv);
      if (v === 'v-receber') desenharReceber(sv); else if (v === 'v-enviar') desenharEnviar(sv); else if (v === 'v-arm-pedidos') desenharPedidos(sv); else desenharForm(v, sv);
      if (k) { var x = sv.querySelector('[data-k="' + k + '"]'); if (x) { K.A.focar(x); if (sel != null) try { x.setSelectionRange(sel, sel); } catch (e) { /* nada */ } } }
    }
    function cabeca(sv, id, titulo, sub) {
      var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', titulo); h1.id = id; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab); sv.appendChild(el('p', 'mv-lead', sub));
    }
    function porInstalar(sv, d) { if (d && !d.comandos) K.VA.pecas.nota(sv, d.porInstalar ? 'Registar pelo telemóvel ainda não está instalado no servidor: por agora só dá para ver.' : 'Não consegui saber agora se dá para registar. Tenta daqui a pouco.', 'arm-porinst'); }
    function desenharReceber(sv) {
      var d = doDia(); cabeca(sv, 'arm-h1-r', 'Receber', 'toca na OC que chegou');
      var pilha = el('div', 'mvb-pilha'), s = cartao('arm-l-oc', 'Previstas para hoje', d ? faltam(d.chegar.hoje, d.nChegar.hoje) : 0); pilha.appendChild(s); sv.appendChild(pilha);
      if (!d) { semSaber(s); return; }
      if (!d.chegar.hoje.length) calmo(s, 'arm-l-oc-nada', 'Nada previsto para hoje.' + (atrasadas(d) || R.porResponder(d) ? '' : ' Está tudo em dia.'));
      d.chegar.hoje.forEach(function (x) { linhaOc(s, x); });
      var n = d.nChegar.amanha + d.nChegar.semana + d.nChegar.outras;
      if (n) {
        var o = cartao('arm-outra', 'Chegou outra?'), w = el('div', 'mv-pesq'), q = el('input', 'mv-in'), box = el('div'); box.id = 'arm-achadas';
        q.type = 'search'; q.id = 'arm-q'; q.value = S.q; q.placeholder = 'Número ou fornecedor'; q.setAttribute('aria-label', 'Procurar uma OC pelo número, fornecedor ou material'); q.setAttribute('data-k', 'arm-q'); q.autocomplete = 'off';
        var lq = el('div', 'mvb-linha so-t'), tq = el('span', 'mvb-linha-t'); w.appendChild(ic('proc')); w.appendChild(q); tq.appendChild(w); lq.appendChild(tq); o.appendChild(lq); o.appendChild(box); pilha.appendChild(o);
        var pintar = function () {
          limpar(box); var l = R.procurar(d, S.q);
          if (!S.q.trim()) { box.appendChild(el('p', 'mv-nada vld-msg', 'Escreve o que está na guia: ' + R.pl(n, 'OC está', 'OC estão') + ' por receber noutro dia ou sem data' + (atrasadas(d) ? ', ' + R.pl(atrasadas(d), 'atrasada', 'atrasadas') : '') + '.')); return; }
          if (!l.length) box.appendChild(el('p', 'mv-nada vld-msg', 'Nenhuma OC por receber com «' + S.q.trim() + '». Se a guia estiver certa, fala com as Compras.'));
          l.slice(0, 20).forEach(function (x) { linhaOc(box, x); });
          if (l.length > 20) K.VA.pecas.nota(box, 'Há mais ' + (l.length - 20) + ': escreve mais um pouco.');
        };
        q.addEventListener('input', function () { S.q = q.value; pintar(); }); pintar();
      }
      porInstalar(sv, d);
    }
    function desenharEnviar(sv) {
      var d = doDia(); cabeca(sv, 'arm-h1-e', 'Enviar', 'toca no PT que vai sair');
      if (!d) { var s = cartao('arm-l-pt', ''); semSaber(s); sv.appendChild(s); return; }
      sv.appendChild(cartaoEnviar(d, 'arm-l-pt', '', function () { desenhar('v-enviar'); }));
      if (d.ptAntigos) K.VA.pecas.nota(sv, R.pl(d.ptAntigos, 'PT devia', 'PT deviam') + ' ter saído há mais de uma semana e não ' + (d.ptAntigos === 1 ? 'aparece' : 'aparecem') + ' aqui: pergunta ao gestor do projeto.', 'arm-antigos');
      porInstalar(sv, d);
      K.VA.pecas.nota(sv, 'Os PT são feitos pela Gestão de Projeto. Falta um? Pede-o ao gestor do projeto.');
    }
    function desenharPedidos(sv) {
      var d = doDia(), resp = !!(d && d.responde), p = el('p', 'mv-lead', !d || resp ? 'A Gestão de Projeto pediu isto do stock para a obra. Diz o que há de cada um.' : 'A Gestão de Projeto pediu para reservar isto do stock. Quando estiver reservado, avisa-a: é ela que o confirma no computador.');
      p.tabIndex = -1; p.setAttribute('data-foco-inicial', ''); sv.appendChild(p);
      if (!d || !d.pedidos.length) {
        var s0 = cartao('arm-peds', 'Por responder', 0); sv.appendChild(s0);
        if (!d) semSaber(s0); else calmo(s0, 'arm-peds-nada', 'Nada por reservar. Está tudo em dia.');
        desenharBarraPedidos(); return;
      }
      var grupos = [], por = {};
      d.pedidos.forEach(function (x) { var n = R.nomeObra(x.obra) || 'Sem obra'; if (!por[n]) grupos.push(por[n] = { n: n, l: [] }); por[n].l.push(x); });
      grupos.forEach(function (g, i) {
        var s = cartao(i ? 'arm-peds-' + i : 'arm-peds', g.n, g.l.length); sv.appendChild(s);
        g.l.forEach(function (x) { if (resp && x.de > 0) pedido(s, x); else linhaPed(s, x); });
      });
      if (d.nPedidos > d.pedidos.length) K.VA.pecas.nota(sv, 'Há mais no computador: aqui só os primeiros.');
      desenharBarraPedidos();
    }
    function pedido(s, x) {
      linhaPed(s, x);
      var e = R.escolha(x, S.sel), l = el('div', 'mvb-linha so-t arm-resp'), t = el('span', 'mvb-linha-t'), g = el('div', 'mv-segm'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Há ' + (x.material || x.ref) + '?');
      [['HA', 'Há tudo'], ['PARTE', 'Há só…'], ['NAO', 'Não há']].forEach(function (o) {
        var b = bt('', o[1]); b.setAttribute('aria-pressed', String(!!e && e.r === o[0])); b.setAttribute('data-k', 'arm-r-' + x.id + '-' + o[0]);
        b.addEventListener('click', function () { var a = R.escolha(x, S.sel); S.sel[x.id] = { r: o[0], de: x.de, qtd: a && a.r === 'PARTE' ? a.qtd : '' }; desenhar('v-arm-pedidos'); });
        g.appendChild(b);
      });
      t.appendChild(g); l.appendChild(t); s.appendChild(l);
      if (!e || e.r !== 'PARTE') return;
      var lq = el('div', 'mvb-linha so-t arm-resp'), tq = el('span', 'mvb-linha-t'), inp = el('input', 'mv-in'); inp.type = 'text'; inp.setAttribute('inputmode', 'decimal'); inp.setAttribute('autocomplete', 'off');
      inp.setAttribute('aria-label', 'Quantas há, de ' + R.textoQtd(x.de)); inp.placeholder = 'Quantas há (de ' + R.textoQtd(x.de) + ')'; inp.setAttribute('data-k', 'arm-rq-' + x.id); inp.value = e.qtd || '';
      inp.addEventListener('input', function () { S.sel[x.id] = { r: 'PARTE', de: x.de, qtd: inp.value }; desenharBarraPedidos(); });
      tq.appendChild(inp); lq.appendChild(tq); s.appendChild(lq);
    }
    function desenharBarraPedidos() {
      var box = $('barra-arm-ped'); if (!box) return;
      limpar(box);
      var d = doDia(), ha = !!(d && d.responde && d.pedidos.length), barra = $('barra');
      if (barra && !$('v-arm-pedidos').hidden) barra.hidden = !ha;
      if (!ha) return;
      var rs = R.respostas(d.pedidos, S.sel), n = el('p', 'mv-barra-nota'), trava = S.enviando ? 'A enviar…' : !K.online() ? 'Sem rede: envia quando houver' : rs.incompletas ? 'Em «Há só…», diz quantas há (menos do que o pedido)' : !rs.lista.length ? 'Diz o que há de cada material' : '';
      n.appendChild(el('span', null, trava || 'As Compras e a GP veem a resposta')); if (trava) n.classList.add('falta'); box.appendChild(n);
      var b = bt('mv-btn pri', 'Enviar resposta' + (rs.lista.length ? ' (' + rs.lista.length + ')' : '')); b.id = 'b-arm-responder'; b.setAttribute('aria-disabled', String(!!trava));
      b.addEventListener('click', function () { if (!trava) enviarResposta(rs.lista); });
      box.appendChild(b); K.A.medirBarra();
    }
    async function enviarResposta(l) {
      if (S.enviando || !K.A.sessaoValida()) { if (!S.enviando) K.A.pedirLogin('Entra outra vez para enviar a resposta.'); return; }
      var s0 = S, conta = K.contaId(), r, foram = {}; l.forEach(function (x) { foram[x.id] = JSON.stringify(S.sel[x.id]); }); S.enviando = true; desenharBarraPedidos();
      try { r = await R.responder(K.deps(), l); } finally { s0.enviando = false; }
      if (S !== s0 || K.contaId() !== conta) return;
      if (r.ok) {
        l.forEach(function (x) { if (JSON.stringify(S.sel[x.id]) === foram[x.id]) delete S.sel[x.id]; }); S.lidoMs = 0;
        var m = Number(r.data && r.data.mudaram) || 0;
        K.toast(m ? 'O pedido mudou em ' + R.pl(m, 'material', 'materiais') + ': confere e responde outra vez' : 'Resposta enviada', { ms: 6000 });
        await ler(true);
      } else if (r.status === 401) K.A.pedirLogin('Entra outra vez para enviar a resposta.');
      else K.toast(r.rede ? 'Sem resposta do servidor: envia outra vez (não duplica)' : r.message || 'A resposta não seguiu. Tenta outra vez.', { ms: 8000 });
      redesenhar();
    }

    // ── «Receber na fábrica» e «Enviar da fábrica» ──
    function vistaDe(accao) { return accao === 'receber' ? 'v-arm-oc' : 'v-arm-pt'; }
    function abrirForm(accao, id) {
      var x = R.achar(doDia(), accao, id), v = vistaDe(accao);
      if (!x) { K.toast('Isto já não está por tratar.'); return; }
      if (S.forms[id]) R.actualizar(S.forms[id], x); else S.forms[id] = R.formNovo(accao, x);
      S.aberto[v] = id; K.abrir(v);
    }
    /** O formulário deste ecrã, com o que a última leitura diz; null se já não está por tratar. */
    function formDe(v) { var f = S.forms[S.aberto[v]], x = f && R.achar(doDia(), f.accao, f.id); return f ? (x ? R.actualizar(f, x) : f) : null; }
    /** Os ecrãs que se podem repor (o voltar do telemóvel): um registo só enquanto houver o que mostrar. */
    function viva(v) { return !BARRAS[v] || v === 'v-arm-pedidos' || !!S.forms[S.aberto[v]]; }
    function desenharForm(v, sv) {
      var f = formDe(v); if (!f) return;
      var x = f.x, h = K.hojeDia().dia, rec = f.accao === 'receber', t = el('h2', 'mv-h2', rec ? R.tituloOc(x) : R.tituloPt(x)); t.tabIndex = -1; t.setAttribute('data-foco-inicial', ''); sv.appendChild(t);
      var ob = x.obra ? [x.obra.nome, x.obra.codigo].filter(Boolean).join(' · ') : '', pares;
      if (rec) { pares = [['Material', x.material || 'sem descrição'], ['Para', [x.op, ob].filter(Boolean).join(' · ') || 'a encomenda não diz'], ['Previsto', R.quando(x.prevista, h)]]; if (x.parcial) pares.push(['Recebido', 'já veio parte']); }
      else pares = [[x.destino === 'osc' ? 'Para' : 'Obra', (x.destino === 'osc' ? 'subcontratado' + (ob ? ' · ' : '') : '') + ob || 'o PT não diz'], ['Saída', [R.quando(x.dia, h), x.hora].filter(Boolean).join(' · ')], [x.tipoVolumes === 'linhas' ? 'Linhas' : 'Volumes', String(x.nVolumes || 'o PT não diz')]];
      K.VA.pecas.campos(sv, pares).id = 'arm-campos-' + f.accao;
      if (rec) escolhaVeio(sv, f, v); else if (x.volumes.length) seccaoVolumes(sv, f, v); else K.VA.pecas.nota(sv, 'Este PT não diz o que leva: confere pela guia.', 'arm-semvol');
      seccaoFotos(sv, f, v); desenharBarra(v, f);
    }
    function seccao(sv, titulo, dir) { var s = el('section', 'mv-sec'), h = el('div', 'mv-sec-h'); h.appendChild(el('h2', null, titulo)); if (dir) h.appendChild(el('span', 'mv-sec-m', dir)); s.appendChild(h); sv.appendChild(s); return s; }
    function opcao(g, papel, k, titulo, sub, posta, fn) {
      var b = bt('mv-op'), t = el('span', 'mv-op-t'), r = el('span', 'mv-radio' + (papel === 'checkbox' ? ' mv-caixa' : '')); b.setAttribute('role', papel); b.setAttribute('aria-checked', String(posta)); b.setAttribute('data-k', k);
      t.appendChild(el('span', 'mv-op-l', titulo)); if (sub) t.appendChild(el('span', 'mv-op-d', sub)); b.appendChild(t); r.appendChild(ic('ok')); b.appendChild(r); b.addEventListener('click', fn); g.appendChild(b);
    }
    function escolhaVeio(sv, f, v) {
      var s = seccao(sv, 'O que veio?'), g = el('div', 'mv-grupo'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'O que veio?'); s.appendChild(g);
      opcao(g, 'radio', 'arm-tudo', 'Veio tudo', 'A OC fica recebida', f.parcial === false, function () { f.parcial = false; desenhar(v); });
      opcao(g, 'radio', 'arm-parte', 'Falta parte', 'A OC continua por receber', f.parcial === true, function () { f.parcial = true; desenhar(v); });
    }
    function seccaoVolumes(sv, f, v) {
      var l = f.x.volumes, s = seccao(sv, f.x.tipoVolumes === 'linhas' ? 'O que vai' : 'Volumes', R.conferidos(f) + ' de ' + l.length), g = el('div', 'mv-grupo'); s.appendChild(g);
      l.forEach(function (x, i) { opcao(g, 'checkbox', 'arm-vol-' + i, x.texto, x.sub, !!f.conf[i], function () { f.conf[i] = !f.conf[i]; desenhar(v); }); });
    }
    function urlDe(b) { var u = S.urls.get(b); if (!u && typeof URL !== 'undefined' && URL.createObjectURL) { try { u = URL.createObjectURL(b); S.urls.set(b, u); } catch (e) { u = ''; } } return u || ''; }
    function largarUrl(b) { var u = S.urls.get(b); if (u) { S.urls.delete(b); try { URL.revokeObjectURL(u); } catch (e) { /* nada */ } } }
    function botaoFoto(cls, nome, texto, rot, input, id, f) {
      var b = bt('mv-add' + (cls ? ' ' + cls : '')); b.appendChild(ic(nome)); b.appendChild(el('span', null, texto)); if (rot) b.setAttribute('aria-label', rot); b.id = id; b.setAttribute('data-k', id); b.disabled = f.aPreparar > 0;
      b.addEventListener('click', function () { S.alvo = f; var i = $(input); if (i) i.click(); }); return b;
    }
    function seccaoFotos(sv, f, v) {
      var s = seccao(sv, f.accao === 'receber' ? 'Foto da guia' : 'Foto da guia de saída');
      if (!f.fotos.length && !f.aPreparar) {
        var vz = el('div', 'mv-fotos-vazio'); vz.appendChild(botaoFoto('cam', 'cam', 'Tirar foto da guia', '', 'a-cam', 'b-arm-cam-' + f.accao, f)); vz.appendChild(botaoFoto('gal', 'gal', 'Galeria', 'Juntar a guia da galeria', 'a-gal', 'b-arm-gal-' + f.accao, f)); s.appendChild(vz);
      } else {
        var g = el('div', 'mv-fotos');
        f.fotos.forEach(function (x, i) {
          var cel = el('div', 'mv-foto'), img = el('img'), u = urlDe(x.blob), xb = bt('mv-foto-x'), sp = el('span'); img.alt = 'Página ' + (i + 1); if (u) img.src = u; cel.appendChild(img);
          xb.setAttribute('aria-label', 'Tirar a página ' + (i + 1)); xb.setAttribute('data-k', 'arm-fx-' + i); sp.appendChild(ic('x')); xb.appendChild(sp); xb.addEventListener('click', function () { largarUrl(x.blob); f.fotos.splice(i, 1); desenhar(v); }); cel.appendChild(xb);
          cel.appendChild(el('span', 'mv-foto-rot', 'Página ' + (i + 1))); g.appendChild(cel);
        });
        for (var k = 0; k < f.aPreparar; k++) { var pp = el('div', 'mv-foto prep'), pb = el('div', 'mv-pb'); pp.setAttribute('role', 'status'); pp.appendChild(el('span', 'pulsa', 'A preparar…')); pb.appendChild(el('i')); pp.appendChild(pb); g.appendChild(pp); }
        if (f.fotos.length + f.aPreparar < R.GUIAS) g.appendChild(botaoFoto('', 'mais', 'Página', 'Fotografar outra página', 'a-cam', 'b-arm-pag-' + f.accao, f));
        s.appendChild(g);
      }
      if (f.erroFoto) { var ef = el('p', 'mv-erro'); ef.setAttribute('role', 'alert'); ef.appendChild(ic('alerta')); ef.appendChild(el('span', null, f.erroFoto)); s.appendChild(ef); }
    }
    async function juntarFotos(files) {
      var l = [].slice.call(files || []), f = S.alvo, s0 = S; if (!l.length || !f || f.aPreparar) return;
      var v = vistaDe(f.accao), vivo = function () { return S === s0 && S.forms[f.id] === f; }, re = function () { if (vivo() && K.vista() === v && S.aberto[v] === f.id) desenhar(v); };
      var cabem = Math.max(0, R.GUIAS - f.fotos.length); f.erroFoto = l.length > cabem ? 'No máximo ' + R.GUIAS + ' páginas por guia.' : ''; l = l.slice(0, cabem); f.aPreparar = l.length; re();
      try {
        for (var i = 0; i < l.length; i++) {
          try { var x = await K.A.comprimir(l[i]); if (!vivo()) break; f.fotos.push(x); } catch (e) { f.erroFoto = (e && e.message) || 'Não consegui abrir esta foto.'; }
          f.aPreparar = l.length - i - 1; re();
        }
      } finally { f.aPreparar = 0; re(); }
    }
    function desenharBarra(v, f) {
      var box = $(BARRAS[v]); if (!box) return;
      limpar(box);
      var d = doDia(), x = R.achar(d, f.accao, f.id), n = el('p', 'mv-barra-nota'), falta = R.falta(f), trava = !d ? 'Sem a lista de hoje não consigo registar. Volta ao Hoje.' : !x ? 'Isto já não está por tratar. Volta atrás.' : aCaminho(f.id) ? 'Já está a ser registado.' : !d.comandos ? (d.porInstalar ? 'Registar ainda não está instalado no servidor' : 'Ainda não sei se dá para registar') : '';
      var icone = trava || (f.tentou && falta) ? 'alerta' : !falta && !K.online() ? 'semrede' : '';
      if (icone) n.appendChild(ic(icone));
      n.appendChild(el('span', null, trava || falta || (K.online() ? R.aSeguir(f) : 'Sem rede: fica guardado e segue sozinho')));
      if (trava || falta) n.classList.add('falta'); if (icone === 'alerta') n.classList.add('tentou');
      box.appendChild(n);
      var b = bt('mv-btn pri', f.accao === 'receber' ? 'Receber' : 'Saiu'); b.id = 'b-arm-ok-' + f.accao; b.setAttribute('aria-disabled', String(!!(trava || falta)));
      b.addEventListener('click', function () { if (trava || R.falta(f)) { f.tentou = true; desenharBarra(v, f); return; } registar(f); });
      box.appendChild(b); K.A.medirBarra();
    }

    // ── Registar: um item na fila da conta; com Desfazer, só segue depois de o aviso acabar ──
    function registar(f) {
      var s = K.sessao(), it = R.item(f, { contaId: K.contaId(), contaNome: s && s.nome, novoId: K.novoId, adiarMs: ADIAR });
      retidos[it.id] = f; delete S.forms[f.id];
      K.porNaFila(it); K.guardarItem(it); K.irHoje();
      K.toast(R.aRegistar(it) + (K.online() ? '' : ' · segue quando houver rede'), { ms: ADIAR, itemId: it.id,
        desfazer: function () { delete retidos[it.id]; K.tirarDaFila(it); K.apagarItem(it.id); S.forms[f.id] = f; redesenhar(); K.toast('Desfeito · não foi registado'); },
        aoFim: function () { if (soltar(it)) K.drenar(false); } });
      redesenhar();
    }
    /** O aviso acabou: o registo segue; os recusados da mesma OC ou PT saem (a pessoa decidiu outra vez). */
    function soltar(it) {
      var f = retidos[it.id]; delete retidos[it.id]; it.adiadoAte = '';
      if (K.fila().indexOf(it) < 0) return false;
      if (f) { f.fotos.forEach(function (x) { largarUrl(x.blob); }); fila().filter(function (q) { return q !== it && q.estado === 'parado' && !q.resposta && q.campos.registo === it.campos.registo; }).forEach(function (q) { K.tirarDaFila(q); K.apagarItem(q.id); }); }
      K.guardarItem(it); return true;
    }
    function retido(q) { return !!retidos[q.id]; }
    function disponivel() { var d = dados(); return armazem() && d.comandos; }
    function processar(q) { return R.processar(q, K.deps()); }
    async function aoResultado(q, res) {
      if (K.contaId() !== q.contaId) return;
      if (res.estado === 'entregue') K.toast(R.feito(q) + (q.avisos && q.avisos.length ? ' · ' + q.avisos[0] : ''), { ms: 6000 });
      else if (res.estado === 'parar') K.toast(R.tituloItem(q) + ': ' + (q.erro || 'não entrou'), { ms: 8000 });
      if (res.estado === 'entregue' || res.estado === 'parar') { S.lidoMs = 0; ler(true); }
      redesenhar();
    }
    function linhaFila(q, emCurso) {
      var parado = q.estado === 'parado', adiado = q.adiadoAte && q.adiadoAte > new Date().toISOString(), saiu = !parado && (emCurso || !!q.tentou);
      var est = parado ? (q.erro || 'Não entrou') : S.recusado && !emCurso ? 'O servidor não dá esta conta como do armazém: assim não segue. Podes apagá-lo' : S.fora && !emCurso ? 'O armazém está a ser atualizado no servidor. Fica no telemóvel: abre a app mais tarde' : emCurso ? 'A enviar…' : adiado ? 'Ainda dá para desfazer' : !K.A.sessaoValida() ? 'À espera de entrares' : !K.online() ? 'À espera de rede' : (q.resposta ? 'Registado · falta a foto da guia' : (q.erro || 'Na fila'));
      var acoes = [parado ? ['atual', 'Tentar de novo', function () { q.estado = 'a-enviar'; q.erro = ''; K.guardarItem(q); K.drenar(true); }]
        : ['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } if (retido(q)) { K.largarToastDe(q.id); soltar(q); } K.drenar(true); }]];
      return { ic: q.accao === 'receber' ? 'caixa' : 'camiao', titulo: R.tituloItem(q), resumo: R.resumoItem(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado || !saiu || (!!S.recusado && !emCurso) };   // com a conta fora do armazém nada o envia: não fica preso
    }

    // ── «+ Registar» e a ocorrência ──
    function abrirRegistar() {
      var d = dados();
      K.folha({ titulo: 'Registar', corpo: function (cc) {
        [['caixa', 'Receber na fábrica', 'Material que chegou · foto da guia', 'v-receber'], ['camiao', 'Enviar da fábrica', 'PT que sai para a obra · volumes e foto da guia', 'v-enviar'], ['alerta', 'Ocorrência', 'Algo errado na fábrica · vai para a triagem', 'v-registo']].forEach(function (o) {
          var b = K.linhaOp(o[0], o[1], o[2], o[3] === 'v-registo' && K.A.temRascunho() ? el('span', 'mv-rasc', 'Rascunho') : null); b.setAttribute('data-reg', o[3]);
          b.addEventListener('click', function () { K.A.fecharFolhas(true); if (o[3] === 'v-registo') K.abrir(o[3], false, true); else K.irVista(o[3]); }); cc.appendChild(b);
        });
        if (d && !d.registar) { var p = el('p', 'mv-folha-txt', 'O servidor ainda não recebe as ocorrências da fábrica: a tua fica guardada neste telemóvel e segue quando ele estiver pronto.'); p.id = 'arm-porinst-oc'; cc.appendChild(p); }
      } });
    }
    function fabrica() { return armazem() ? dados() : null; }

    ['a-cam', 'a-gal'].forEach(function (id) { var i = $(id); if (i) i.addEventListener('change', function (ev) { juntarFotos(ev.target.files).then(function () { ev.target.value = ''; }); }); });
    function aoSair() { clearTimeout(S.timer); S.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* nada */ } }); retidos = {}; S = novo(); }
    function aoMudarRede() { if (K.online()) ler(true); else redesenhar(); }
    var T = { 'v-receber': 'Receber', 'v-enviar': 'Enviar', 'v-arm-oc': 'Receber na fábrica', 'v-arm-pt': 'Enviar da fábrica', 'v-arm-pedidos': 'Material a reservar' };
    return { VISTAS: VISTAS, ROTULO: T, TITULO: T, ativo: ativo, armazem: armazem, aSaber: aSaber, semSaber: semLeitura, viva: viva, ler: ler, desenharHoje: desenharHoje, desenhar: desenhar, abrirRegistar: abrirRegistar, fabrica: fabrica, disponivel: disponivel, processar: processar, retido: retido, aoResultado: aoResultado,
      linhaFila: linhaFila, tituloItem: R.tituloItem, apagarCopia: apagarCopia, aoSair: aoSair, aoMudarRede: aoMudarRede };
  }
  self.DoeMovelArmEcra = { criar: criar };
}());
