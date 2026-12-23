/* DOE · Telemóvel — os ecrãs dos orçamentos do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-comercial-v2.html): o separador «Orçamentos» (os meus, todos e o Market Place, com pesquisa e filtros), a ficha de um
   orçamento com o histórico, e os Contactos. A lógica é a de orcamentos.js (pura); comercial-ecra.js dá a ponte (`C`): a leitura e as
   folhas de registar, das reuniões e do Market Place. Nenhum estilo novo (vld-, mvb-, trf-, mv-). Regras:
   - tudo o que vem do servidor entra por textContent; o número para marcar já vem só com algarismos;
   - o histórico e os contactos pedem-se ao abrir e vivem só em memória: não ficam escritos no telemóvel;
   - as listas de outro dia mostram-se com a data da leitura; só o filtro «Para hoje» é do próprio dia;
   - o que chega depois de se ter saído (outra ficha, outra conta) não se desenha. */
(function () {
  'use strict';
  var O = self.DoeMovelOrcamentos, M = self.DoeMovelMercado, R = self.DoeMovelComercial, D = self.DoeMovelDiario;
  if (!O || !M || !R || !D) return;
  var POR_CARTAO = 60, RESULTADOS = 40, RELER_CONTACTOS = 10 * 60 * 1000, SEM_NOME = 'Nada com esse nome. Experimenta outra palavra.', PROCURAR = 'Procurar obra, cliente ou contacto';

  function criar(K, C) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var VISTAS = ['v-propostas', 'v-contactos'], S = novo();
    // amb: 'meus' | 'todos' | 'mkt'; fil: o filtro (orcamentos.js, grupos); mais: quantas linhas de cada cartão; hist: o histórico por ficha; ct: os contactos
    function novo() { return { amb: '', fil: '', q: '', qc: '', mais: {}, aberta: '', visto: '', pessoa: null, hist: {}, ct: { lista: null, erro: '', lendo: false, em: 0 } }; }
    function dados() { return C.dados(); }
    function hoje() { return C.hoje(); }
    function est(x) { return R.estado(x, K.fila(), K.contaId()); }

    // ── Peças ──
    /** Uma linha: a obra, o cliente e a próxima ação; à direita o valor e o envio (ou o estado). o: { est, curta, tel, k, fn }. */
    function linha(x, o) {
      o = o || {};
      var e = est(x), d = dados(), h = hoje(), fech = !O.emCurso(x), ns = O.irmas(d, x).length, tel = o.tel && x.tel, b = bt(tel ? 'trf-toque' : 'mvb-linha so-t vld-linha'), t = el('span', 'mvb-linha-t');
      var cli = (x.cliente || 'Sem cliente') + (ns > 1 ? ' · ' + ns + ' clientes' : ''), px = fech || o.curta ? '' : O.proxima(x, h), dir = o.est || fech ? O.estado(x) : (O.enviada(x) || 'por enviar');
      b.setAttribute('data-prop', x.id); b.setAttribute('data-est', e); b.setAttribute('data-k', (o.k || 'orc') + '-' + x.id); b.setAttribute('aria-haspopup', 'dialog');
      t.appendChild(el('b', null, x.obra)); t.appendChild(el('small', null, cli));
      if (e === 'erro') t.appendChild(el('small', 'neg', 'O registo não entrou')); else if (px) t.appendChild(el('small', O.atrasada(x, h) ? 'neg' : null, px));
      b.appendChild(t);
      if (e === 'enviar') b.appendChild(el('span', 'mvb-estado ama', 'A guardar…'));
      else { var v = el('span', 'trf-v'); v.appendChild(el('b', null, O.valor(x.valor) || 'sem valor')); v.appendChild(el('small', null, dir)); b.appendChild(v); }
      b.appendChild(ic('chev'));
      b.setAttribute('aria-label', [x.obra, cli, e === 'erro' ? 'O registo não entrou' : px, e === 'enviar' ? 'A guardar' : (O.valor(x.valor) || 'sem valor') + ', ' + dir].filter(Boolean).join('. '));
      b.addEventListener('click', o.fn || function () { abrirFicha(x.id); });
      if (!tel) return b;
      var w = el('div', 'mvb-linha trf-linha'); w.appendChild(botaoTel(O.pessoa(x) || { nome: x.obra, tel: x.tel }, 'tel-' + x.id)); w.appendChild(b); return w;
    }
    function botaoTel(p, k) { var a = el('a', 'mv-passo'); a.href = 'tel:' + p.tel; a.setAttribute('aria-label', 'Ligar a ' + p.nome); a.setAttribute('data-k', 'com-' + k); a.appendChild(ic('tel')); return a; }
    /** Uma pessoa: o telefone liga num toque; o resto abre a ficha dela. */
    function linhaPessoa(p, k) {
      var w = el('div', 'mvb-linha trf-linha'), b = bt('trf-toque'), t = el('span', 'mvb-linha-t');
      if (p.tel) w.appendChild(botaoTel(p, 'ct-tel-' + k)); else { var s = el('span', 'mv-tl-esp'); s.setAttribute('aria-hidden', 'true'); s.style.marginLeft = '0'; s.appendChild(ic('pessoa')); w.appendChild(s); }
      t.appendChild(el('b', null, p.nome)); if (O.subPessoa(p)) t.appendChild(el('small', null, O.subPessoa(p))); b.appendChild(t); b.appendChild(ic('chev'));
      b.setAttribute('data-k', 'com-ct-' + k); b.setAttribute('data-ct', k); b.setAttribute('aria-haspopup', 'dialog'); b.addEventListener('click', function () { abrirPessoa(p); }); w.appendChild(b); return w;
    }
    function rotulo(t) { return el('p', 'mv-lh', t); }
    function chip(texto, on, k, fn) { var b = bt('mv-chip', texto); if (on != null) b.setAttribute('aria-pressed', String(on)); b.setAttribute('data-k', 'chip-' + k); b.addEventListener('click', fn); return b; }
    function pesquisa(id, val, texto, ao) {
      var w = el('div', 'mv-pesq'), i = el('input', 'mv-in'); w.appendChild(ic('proc')); i.type = 'search'; i.id = id; i.setAttribute('data-k', id); i.placeholder = texto; i.setAttribute('aria-label', texto); i.autocomplete = 'off'; i.value = val;
      i.addEventListener('input', function () { ao(i.value); }); w.appendChild(i); return w;
    }
    /** Um cartão com as linhas, as primeiras de cada vez: «Ver mais» traz as seguintes. */
    function cartaoDe(id, titulo, l, fn) {
      var s = C.cartao(id, titulo), n = S.mais[id] || POR_CARTAO; l.slice(0, n).forEach(function (x) { s.appendChild(fn(x)); });
      if (l.length > n) { var b = bt('mvb-linha vld-crit-todos'); b.setAttribute('data-k', 'mais-' + id); b.appendChild(el('span', 'mvb-linha-t', 'Ver mais ' + Math.min(POR_CARTAO, l.length - n))); b.appendChild(ic('chev')); b.addEventListener('click', function () { S.mais[id] = n + POR_CARTAO; redesenharVista(); }); s.appendChild(b); }
      return s;
    }
    function vazio(id, texto) { var s = el('section', 'mvb-cartao vld-sec'); C.calmo(s, id, texto); return s; }

    // ── O separador «Orçamentos» ──
    /** amb: '' = onde esta pessoa abre («Os meus», ou «Todos»); fil: um filtro. */
    function abrirEm(amb, fil) { S.amb = amb || ''; S.fil = fil || ''; S.q = ''; S.mais = {}; }
    function ambito(d) { return S.amb && (S.amb !== 'meus' || O.temMeus(d)) ? S.amb : (O.todos(d) ? 'todos' : 'meus'); }
    function ir(amb, fil) { S.amb = amb; S.fil = fil || ''; S.mais = {}; desenhar('v-propostas'); window.scrollTo(0, 0); }
    function segmentos(d, amb) {
      var g = el('div', 'mv-segm'); g.id = 'orc-segm'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Que orçamentos');
      [['meus', 'Os meus'], ['todos', 'Todos'], ['mkt', 'Market Place']].forEach(function (x) {
        if (x[0] === 'meus' && !O.temMeus(d)) return;
        var b = bt('', x[1]); b.setAttribute('aria-pressed', String(amb === x[0])); b.setAttribute('data-amb', x[0]); b.setAttribute('data-k', 'segm-' + x[0]); b.addEventListener('click', function () { ir(x[0]); }); g.appendChild(b);
      });
      return g;
    }
    function filtros(d, amb) {
      var w = el('div', 'mv-chips envolve'), f = S.fil, limpa = function () { return chip('Limpar', null, 'limpar', function () { ir(amb); }); }, n; w.id = 'orc-filtros';
      if (amb === 'mkt') {
        n = C.doDia() ? O.mercadoHoje(d, O.todos(d)).length : 0;
        if (f) { w.appendChild(chip('Para hoje', true, 'hoje', function () { ir('mkt'); })); w.appendChild(limpa()); } else if (n) w.appendChild(chip('Para hoje · ' + n, false, 'hoje', function () { ir('mkt', 'hoje'); }));
        return w.firstChild ? w : null;
      }
      var ab = chip(f ? O.rotulo(f) : 'Estado: em curso', !!f, 'estado', function () { abrirFiltro(amb); }); ab.setAttribute('aria-haspopup', 'dialog'); w.appendChild(ab);
      if (f) { w.appendChild(limpa()); return w; }
      n = O.grupos(d, amb, 'semr')[0].linhas.length; if (n) w.appendChild(chip('Sem responsável · ' + n, false, 'semr', function () { ir('todos', 'semr'); }));
      return w;
    }
    function lista(w, d, amb) {
      var f = S.fil;
      if (amb === 'mkt') {
        if (!d.mercado) { var sm = C.cartao('orc-mkt', 'Market Place'); C.semSaber(sm, 'o Market Place'); w.appendChild(sm); return; }
        var gs = C.MK.porEntrar().concat(f ? O.mercadoHoje(d, O.todos(d)) : d.mercado), g = M.grupos(gs);
        g.forEach(function (x) { w.appendChild(cartaoDe('mkt-' + x.k, x.titulo + ' · ' + x.linhas.length, x.linhas, C.MK.linha)); });
        if (!g.length) w.appendChild(vazio('orc-nada', f ? 'Nenhuma ação do Market Place para hoje.' : 'Nenhum projeto no radar.')); return;
      }
      if (!d.lista) { var so = C.cartao('orc-lista', 'Orçamentos'); C.semSaber(so, 'os orçamentos'); w.appendChild(so); return; }
      var l = O.grupos(d, amb, f).filter(function (x) { return x.linhas.length; });
      l.forEach(function (x) { w.appendChild(cartaoDe('orc-' + x.k, x.titulo, x.linhas, function (y) { return linha(y, { tel: f === 'hoje', est: f === 'semr' }); })); });
      if (!l.length) w.appendChild(vazio('orc-nada', f === 'hoje' ? 'Nenhum follow-up para hoje.' : 'Nenhum orçamento aqui.'));
      if (d.semFechados && f && !O.CURSO.concat('hoje', 'sr', 'semr').some(function (e) { return e === f; })) VA.pecas.nota(w, 'Os fechados aparecem quando houver rede.');
    }
    function resultados(w, d, q) {
      var s = C.cartao('com-res', 'Resultados'), lo = (d.lista || []).filter(function (x) { return O.achaOrc(x, q); }), lm = (d.mercado || []).filter(function (m) { return M.acha(m, q); });
      lo.slice(0, RESULTADOS).forEach(function (x) { s.appendChild(linha(x, { est: true, k: 'res' })); }); lm.slice(0, RESULTADOS).forEach(function (m) { s.appendChild(C.MK.linha(m, 'res')); });
      if (!lo.length && !lm.length) s.appendChild(el('p', 'mv-nada vld-msg', SEM_NOME));
      if (lo.length > RESULTADOS || lm.length > RESULTADOS) VA.pecas.nota(s, 'Há mais: escreve mais um pouco do nome.');
      w.appendChild(s);
    }
    function cabecalho(sv, id, titulo) { var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', titulo); h1.id = id; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', ''); hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab); }
    function corpoVista() { var w = el('div', 'mvb-sobe hd-corpo'); w.style.marginTop = '0'; return w; }   // o intervalo entre cartões do Hoje, sem o herói (como no protótipo)
    function desenharOrcamentos(sv) {
      var d = dados(), res = el('div'), w = corpoVista(); if (S.fil === 'hoje' && !C.doDia()) S.fil = ''; cabecalho(sv, 'com-h1', 'Orçamentos');
      if (!d) { var s = C.cartao('orc-lista', 'Orçamentos'); C.semSaber(s, 'os orçamentos'); w.appendChild(s); sv.appendChild(w); return; }
      /** A escrever, só os resultados (em tudo); sem nada escrito, as listas. */
      var filtra = function () { limpar(res); w.hidden = !!S.q.trim(); res.hidden = !w.hidden; if (w.hidden) resultados(res, d, S.q); }, amb = ambito(d), fs = filtros(d, amb);
      sv.appendChild(pesquisa('com-q', S.q, PROCURAR, function (v) { S.q = v; filtra(); })); C.dizLido(sv); sv.appendChild(res);
      w.appendChild(segmentos(d, amb)); if (fs) w.appendChild(fs); lista(w, d, amb); sv.appendChild(w); filtra();
    }
    function abrirFiltro(amb) {
      var grupo = function (cc, t, l) { var g = el('div', 'mv-chips envolve'); l.forEach(function (o) { g.appendChild(chip(o[1], S.fil === o[0], 'f-' + (o[0] || 'todos'), function () { K.fecharFolha(); ir(amb, o[0]); })); }); cc.appendChild(rotulo(t)); cc.appendChild(g); }, e = function (k) { return [k, O.ESTADOS[k]]; };
      var f = K.folha({ b: true, titulo: 'Que orçamentos?', corpo: function (cc) {
        grupo(cc, 'Em curso', [['', 'Todos em curso']].concat(O.CURSO.map(e))); grupo(cc, 'A precisar de atenção', (C.doDia() ? [['hoje', O.FILTROS.hoje]] : []).concat([['sr', O.FILTROS.sr]], amb === 'todos' ? [['semr', O.FILTROS.semr]] : [])); grupo(cc, 'Terminados', [['fech', 'Todos os fechados']].concat(O.FECHO.map(e)));
      }, depois: function () { return document.querySelector('#v-propostas [data-k="chip-estado"]') || $('com-h1'); } });
      if (f) f.setAttribute('data-dono', 'com-filtro');
    }

    // ── O histórico: pede-se ao abrir a ficha ──
    /** ch: a chave da ficha; q: o que se pede ({ orc, prop } ou { mkt }). Já lido, mostra-se logo e lê-se outra vez. */
    async function lerHistorico(ch, q) {
      var s0 = S, h = S.hist[ch] || (S.hist[ch] = { lista: null, erro: '' });
      if (!K.online() || !K.A.sessaoValida()) { h.erro = 'O histórico aparece quando houver rede.'; pintarHistorico(ch); return; }
      h.erro = ''; var r = await D.pedir(K.deps(), 'GET', '/movel/comercial/historico?' + Object.keys(q).filter(function (k) { return q[k]; }).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&'));
      if (S !== s0) return;   // saiu, ou entrou outra conta
      if (r.ok && r.data && Array.isArray(r.data.historico)) h.lista = O.historico(r.data.historico, hoje()); else h.erro = 'Não consegui ler o histórico. Fecha e abre outra vez.';
      pintarHistorico(ch);
    }
    function pintarHistorico(ch) {
      var w = $('com-hist'), h = S.hist[ch]; if (!w || w.getAttribute('data-ch') !== ch) return; limpar(w); w.removeAttribute('aria-busy');
      if (h && h.lista) { if (!h.lista.length) { w.appendChild(el('p', 'mv-vazio', 'Ainda sem registos.')); return; } var ul = el('ul', 'mv-hist'); h.lista.forEach(function (x) { var li = el('li'); li.appendChild(el('b', null, x.t)); li.appendChild(el('small', null, x.sub)); ul.appendChild(li); }); w.appendChild(ul); return; }
      if (h && h.erro) { w.appendChild(el('p', 'mv-vazio', h.erro)); return; }
      VA.pecas.esqueleto(w);
    }
    function historico(cc, titulo, ch) { cc.appendChild(rotulo(titulo)); var w = el('div'); w.id = 'com-hist'; w.setAttribute('data-ch', ch); cc.appendChild(w); pintarHistorico(ch); }

    // ── A ficha de um orçamento ──
    function dono(k) { var f = $('folha-casca'); return !!f && f.open && f.getAttribute('data-dono') === k; }
    function campos(cc, pares, id) { var x = VA.pecas.campos(cc, pares); if (id) x.id = id; return x; }
    function aspeto(x) { return JSON.stringify([x, est(x), C.podeAnotar(), hoje(), C.lido(), O.irmas(dados(), x).map(function (y) { return [y.id, y.cliente]; })]); }
    function erroDaFila(x) { var q = R.parada(K.fila(), K.contaId(), x); return (q && q.erro) || 'O servidor não aceitou.'; }
    function corpoFicha(cc, x) {
      var e = est(x), d = dados(), h = hoje(), ir = O.irmas(d, x), c = O.emCurso(x), p = O.pessoa(x), t = R.textoNaFila(K.fila(), K.contaId(), x), pn = R.proximoNaFila(K.fila(), K.contaId(), x), quem = function (v) { return v || 'por atribuir'; };
      if (e === 'erro') cc.appendChild(VA.pecas.faixa('neg', 'alerta', erroDaFila(x), 'O registo não entrou'));
      C.dizLido(cc);
      if (ir.length > 1) {
        var g = el('div', 'mv-chips envolve'); g.id = 'orc-clientes'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Proposta de que cliente?'); g.style.marginBottom = 'var(--e3)';
        ir.forEach(function (y) { g.appendChild(chip(y.cliente || 'Sem cliente', y.id === x.id, 'cli-' + y.id, function () { if (y.id !== x.id) abrirFicha(y.id); })); }); cc.appendChild(rotulo('Proposta de que cliente?')); cc.appendChild(g);
      }
      if (c) campos(cc, [['Próxima ação', O.temAcao(x) ? O.oque(x) + (x.acaoData ? ' · ' + O.quando(x.acaoData, h) : '') : 'nenhuma marcada']].concat(O.temAcao(x) && x.quem ? [['Quem faz', x.minha ? 'tu' : x.quem]] : []).concat(t ? [[e === 'enviar' ? 'A guardar' : 'O que não entrou', t, true]] : []).concat(pn ? [['Também a guardar', pn]] : []), 'com-acao');
      if (p) { cc.appendChild(rotulo('Contacto')); cc.appendChild(linhaPessoa(p, 'f')); }
      cc.appendChild(rotulo('Proposta'));
      campos(cc, [['Cliente', x.cliente || 'por definir'], ['Estado', O.estado(x)], ['Valor', O.valor(x.valor) || 'por definir']].concat(c ? [['Enviada', O.enviada(x) || 'ainda não']] : []).concat([['Comercial', quem(x.com)], ['Orçamentista', quem(x.orc)]]), 'com-campos');
      var n = !c ? '' : (!x.propId ? 'Ainda não tem proposta: cria-a no computador para registar aqui.' : (C.podeAnotar() ? '' : (dados().soLeitura ? 'A tua conta é só de leitura: não regista.' : (dados().porInstalar ? 'Registar pelo telemóvel ainda não está instalado no servidor: por agora, regista no computador.' : 'Não consegui saber agora se dá para registar. Tenta daqui a pouco, ou regista no computador.'))));
      if (n) { var pt = el('p', 'mv-folha-txt', n); pt.id = 'com-txt'; cc.appendChild(pt); }
      historico(cc, ir.length > 1 && x.cliente ? 'Histórico com ' + x.cliente : 'Histórico', 'o:' + x.id);
    }
    function peFicha(pe, x) {
      var w = el('div', 'mvb-pilha'), e = est(x); if (!O.emCurso(x) || !x.propId) return;
      if (C.podeAnotar() && e !== 'enviar') { var n = bt('mvb-btn pri', e === 'erro' ? 'Rever o registo' : C.rotuloNota()); n.id = 'b-com-nota'; n.addEventListener('click', function () { C.abrirNota(x, {}); }); w.appendChild(n); }
      if (C.REU && C.REU.pode()) { var m = bt('mvb-btn', 'Marcar reunião'); m.id = 'b-com-reuniao'; m.addEventListener('click', function () { C.REU.abrirForm('marcar', x); }); w.appendChild(m); }
      if (w.firstChild) pe.appendChild(w);
    }
    function achar(id) { return R.achar(dados(), id); }
    /** Ao fechar, o foco volta à linha de onde se veio (ou ao título do ecrã). */
    function volta(attr, id) { return function () { return [].filter.call(document.querySelectorAll('#' + K.vista() + ' [' + attr + ']'), function (b) { return b.getAttribute(attr) === id && !b.closest('[hidden]'); })[0] || $(K.vista() === 'v-propostas' ? 'com-h1' : (K.vista() === 'v-contactos' ? 'ct-com-h1' : 'h-hola')); }; }
    function abrirFicha(id) {
      var x = achar(id); if (!x) { K.toast('Este orçamento já não aparece aqui. Vê-o no computador.'); return; }
      S.aberta = id; S.visto = aspeto(x);
      var f = K.folha({ b: true, alta: true, titulo: x.obra, sub: [x.numero, O.estado(x), O.irmas(dados(), x).length > 1 ? x.cliente : ''].filter(Boolean).join(' · '),
        corpo: function (cc) { corpoFicha(cc, x); }, pe: function (pe) { peFicha(pe, x); }, depois: volta('data-prop', id) });
      if (f) f.setAttribute('data-dono', 'com-orc:' + id);
      lerHistorico('o:' + id, { orc: x.orcId, prop: x.propId });
    }
    /** A ficha acompanha a leitura, sem perder o foco nem o que se está a ler. */
    function redesenharFolha() {
      if (!S.aberta || !dono('com-orc:' + S.aberta)) return;
      var x = achar(S.aberta);
      if (!x) { K.fecharFolha(); K.toast('Este orçamento já não aparece aqui: vê-o no computador.'); return; }
      if (aspeto(x) === S.visto) return;
      S.visto = aspeto(x);
      var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, y = c.scrollTop, foco = ae && (pe.contains(ae) || c.contains(ae)) ? ae.id || ae.getAttribute('data-k') : '';
      limpar(c); corpoFicha(c, x); limpar(pe); peFicha(pe, x); c.scrollTop = y;
      if (foco) K.A.focar($(foco) || [].filter.call(c.querySelectorAll('[data-k]'), function (z) { return z.getAttribute('data-k') === foco; })[0] || $('fx-t'));
    }
    /** Entrou um registo: o histórico dessa ficha relê-se quando se abrir. */
    function esquecer(ch) { delete S.hist[ch]; }

    // ── Os contactos ──
    function abrirPessoa(p) {
      var d = dados(), l = ((d && d.lista) || []).filter(function (x) { return p.id ? x.ctId === p.id : x.contacto === p.nome && x.cliente === p.empresa; });
      var f = K.folha({ b: true, alta: true, titulo: p.nome, sub: O.subPessoa(p), corpo: function (cc) {
        campos(cc, [['Telemóvel', p.telTexto || p.tel || 'por preencher']], 'ct-campos');
        if (!p.tel && p.telTexto) cc.appendChild(el('p', 'mv-folha-txt', 'Este telefone não está escrito como um número só: corrige-o na ficha do contacto, no computador.'));
        if (l.length) { cc.appendChild(rotulo('Orçamentos')); l.slice(0, RESULTADOS).forEach(function (x) { cc.appendChild(linha(x, { est: true, curta: true, k: 'ct' })); }); if (l.length > RESULTADOS) VA.pecas.nota(cc, 'Há mais: procura pelo nome em Orçamentos.'); }
      }, pe: function (pe) { if (!p.tel) return; var w = el('div', 'mvb-pilha'), a = el('a', 'mvb-btn pri'); a.href = 'tel:' + p.tel; a.id = 'b-com-ligar'; a.appendChild(ic('tel')); a.appendChild(document.createTextNode('Ligar a ' + p.nome)); w.appendChild(a); pe.appendChild(w); }, depois: volta('data-ct', p.id) });
      if (f) f.setAttribute('data-dono', 'com-ct');
    }
    async function lerContactos() {
      var s0 = S, t = S.ct; if (t.lendo || (t.lista && Date.now() - t.em < RELER_CONTACTOS)) return;
      if (!K.online() || !K.A.sessaoValida()) { if (!t.lista) t.erro = 'Os contactos aparecem quando houver rede.'; return; }
      t.lendo = true; t.erro = ''; var r = await D.pedir(K.deps(), 'GET', '/movel/comercial/contactos'); t.lendo = false;
      if (S !== s0) return;
      if (r.ok && r.data && Array.isArray(r.data.contactos)) { t.lista = r.data.contactos.map(O.contacto).filter(Boolean); t.em = Date.now(); } else if (!t.lista) t.erro = 'Não consegui ler os contactos. Volta ao Hoje e abre outra vez.';
      if (K.A.vista() === 'v-contactos') desenhar('v-contactos');
    }
    function desenharContactos(sv) {
      var t = S.ct; cabecalho(sv, 'ct-com-h1', 'Contactos'); if (!t.lista && !t.erro) lerContactos();
      var w = el('div'), pinta = function () {
        limpar(w); var s = el('section', 'mvb-cartao vld-sec'); s.id = 'ct-lista'; w.appendChild(s);
        if (!t.lista) { if (t.erro) s.appendChild(el('p', 'mv-nada vld-msg', t.erro)); else VA.pecas.esqueleto(s); return; }
        var l = t.lista.filter(function (p) { return O.acha(S.qc, [p.nome, p.empresa]); }), n = S.mais.ct || POR_CARTAO; l.slice(0, n).forEach(function (p) { s.appendChild(linhaPessoa(p, p.id)); });
        if (!l.length) s.appendChild(el('p', 'mv-nada vld-msg', S.qc.trim() ? 'Nenhum contacto com esse nome.' : 'Ainda não há contactos no computador.'));
        if (l.length > n) { var b = bt('mvb-linha vld-crit-todos'); b.setAttribute('data-k', 'mais-ct'); b.appendChild(el('span', 'mvb-linha-t', 'Ver mais ' + Math.min(POR_CARTAO, l.length - n))); b.appendChild(ic('chev')); b.addEventListener('click', function () { S.mais.ct = n + POR_CARTAO; redesenharVista(); }); s.appendChild(b); }
      };
      if (t.lista) sv.appendChild(pesquisa('ct-q', S.qc, 'Procurar pessoa ou empresa', function (v) { S.qc = v; S.mais.ct = 0; pinta(); })); sv.appendChild(w); pinta();
    }
    function abrirContactos() { S.qc = ''; S.mais.ct = 0; if (!S.ct.lista) S.ct.erro = ''; lerContactos(); }

    // ── As duas vistas: quem redesenha não tira o foco nem o cursor ──
    function desenhar(v) {
      var sv = $(v); if (!sv || VISTAS.indexOf(v) < 0) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null, cur = ae && ae.type === 'search' ? ae.selectionStart : null;
      limpar(sv); if (v === 'v-contactos') desenharContactos(sv); else desenharOrcamentos(sv);
      if (!k) return;
      var x = [].filter.call(sv.querySelectorAll('[data-k]'), function (y) { return y.getAttribute('data-k') === k; })[0];
      if (x) { K.A.focar(x); if (cur != null) try { x.setSelectionRange(cur, cur); } catch (e) { /* sem cursor */ } }
    }
    function redesenharVista() { var v = K.vista(); if (VISTAS.indexOf(v) >= 0 && K.A.vista() === v) desenhar(v); }
    function redesenhar() { redesenharVista(); redesenharFolha(); }

    return { VISTAS: VISTAS, abrirEm: abrirEm, abrirContactos: abrirContactos, desenhar: desenhar, redesenhar: redesenhar, linha: linha, linhaPessoa: linhaPessoa, rotulo: rotulo, pesquisa: pesquisa, campos: campos, historico: historico, lerHistorico: lerHistorico, esquecer: esquecer, volta: volta, dono: dono, abrirFicha: abrirFicha, RESULTADOS: RESULTADOS, SEM_NOME: SEM_NOME, PROCURAR: PROCURAR,
      aoSair: function () { S = novo(); } };
  }
  self.DoeMovelOrcamentosEcra = { criar: criar };
}());
