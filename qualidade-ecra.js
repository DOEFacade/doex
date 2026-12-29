/* DOE · Telemóvel — o ecrã dos registos de qualidade da fábrica por OP e produto (28 dez 2026, protótipo aprovado pelo Pedro:
   qualidade/telemovel/index.html). As OP em fabrico (v-qualidade, e o Hoje de quem é da Qualidade), uma OP com o que o produto dela pede e a
   aprovação para expedição (v-qld-op), uma peça (v-qld-peca), a lista de um impresso (v-qld-lista), um registo com os momentos dele
   (v-qld-reg) e um momento (v-qld-mom), que é o mesmo ecrã para qualquer impresso. O que se pede e o que falta são as regras (QOP); a
   leitura, a fila e o envio são de qualidade.js. Regras:
   - tudo o que vem do servidor ou se escreve entra por textContent; quem regista o quê decide-o o servidor (403: não aparece nada);
   - o que está escrito e por guardar fica como rascunho desta conta (as fotografias só enquanto a página estiver aberta). */
(function () {
  'use strict';
  var R = self.DoeMovelQualidade, D = self.DoeMovelDiario, Q = R && R.Q;
  if (!R || !D) return;
  var MS_RELER = 60 * 1000, LS_RASC = 'doeMovel.qualidade.rasc', VISTAS = ['v-qualidade', 'v-qld-op', 'v-qld-peca', 'v-qld-lista', 'v-qld-reg', 'v-qld-mom'];
  var POR = { mat: ['peca', 'Materiais', 'Juntar material', 'Um material por linha'], tipo: ['tipo', 'Tipos de peça', 'Juntar tipo de peça', 'Um tipo por linha'] };

  function criar(K) {
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, pl = Q.pl, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    function novo() { return { lendo: false, fora: false, falhou: '', lidoMs: 0, copia: null, op: '', p: '', ld: '', d: '', r: '', m: null, mp: false, mot: {}, gravando: false, ped: null, fotos: {}, urls: [], mt: null, camara: null }; }
    function lsLer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsPor(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sem espaço: fica em memória */ } }

    // ── A cópia da conta e as regras com ela ──
    function dados() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia.data;
      var t = lsLer(R.LS), d = t ? R.deGuardado(t, conta) : null;
      S.copia = d ? { contaId: conta, data: d } : null; S.mt = null;
      return d;
    }
    function porDados(d) { S.copia = { contaId: K.contaId(), data: d }; S.mt = null; lsPor(R.LS, R.paraGuardar(K.contaId(), d)); }
    function apagarCopia() { S.copia = null; S.mt = null; lsPor(R.LS, ''); lsPor(LS_RASC, ''); }
    function minhas() { return K.fila().filter(function (q) { return q.tipo === 'qop' && q.contaId === K.contaId(); }); }
    /** As regras com o servidor e a fila, na OP que está à vista. */
    function M() {
      var d = dados(), dia, ch; if (!d) return null;
      dia = R.diaDe(Date.now() + d.desvio); ch = dia + '|' + minhas().map(function (q) { return q.id + (q.estado === 'parado' ? '!' : ''); }).join();
      if (!S.mt || S.mt.d !== d || S.mt.ch !== ch) S.mt = { d: d, ch: ch, r: R.motor(d, minhas(), Date.now()) };
      S.mt.r.em(S.op); return S.mt.r;
    }
    function ativo() { return !!K.sessao() && !S.fora; }
    /** O servidor deu registos a esta conta (uma cópia dela basta, sem rede). */
    function tem() { return ativo() && !!dados(); }
    /** É do controlo de qualidade: o Hoje dela são os registos. O operador e o armazém têm o seu Hoje, com um cartão. */
    function qualidade() { return tem() && dados().quem === Q.CQ; }
    function aSaber() { return ativo() && !dados() && S.lendo; }
    async function ler(forcar) {
      if (S.lendo) { if (forcar) S.outra = true; return; }   // a leitura em curso pode ser de antes: outra a seguir
      if (!ativo() || !K.online() || !K.A.sessaoValida()) return;
      if (!forcar && Date.now() - S.lidoMs < MS_RELER) return;
      var conta = K.contaId(), s0 = S, r;
      S.lendo = true;
      try { r = await R.ler(K.deps(), dados()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta
      S.lidoMs = Date.now();
      var d = r.ok ? R.fundir(r.data, dados(), Date.now()) : null;
      if (d) { S.falhou = ''; porDados(d); }
      else {
        var f = R.falha(r); S.falhou = f.texto || 'Sem rede.';
        if (f.tipo === 'fora') { S.fora = true; apagarCopia(); }
        else if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
      }
      K.desenharNav(); K.redesenharHoje(); redesenhar(true);
      if (S.outra) { S.outra = false; ler(true); }
    }
    /** Sai do ecrã uma só vez: até o recuo chegar, a leitura que entretanto acabe não o repete. */
    function voltar() { S.sai = K.vista(); K.voltar(); }
    /** deLeitura: um momento por guardar não se redesenha por baixo dos dedos. */
    function redesenhar(deLeitura) {
      var v = K.vista(); if (VISTAS.indexOf(v) < 0 || K.A.vista() !== v) return;
      if (S.sai === v) return;   // já vai a sair: o recuo do histórico chega depois
      if (!viva(v)) { K.irHoje(); return; }   // a OP saiu de fabrico: o que estava por baixo também já não existe
      if (deLeitura && v === 'v-qld-mom' && S.m && !S.m.ver) return;
      desenhar(v);
    }

    // ── Peças do ecrã ──
    function cartao(w, titulo, n, id) {
      var s = el('section', 'mvb-cartao'); if (id) s.id = id;
      if (titulo) { var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); if (n != null) h2.appendChild(el('span', 'mvb-contador', String(n))); h.appendChild(h2); s.appendChild(h); }
      w.appendChild(s); return s;
    }
    function frase(s, t) { s.appendChild(el('p', 'mv-nada vld-msg', t)); }
    function texto(s, t, solto) { s.appendChild(el('p', 'qld-txt' + (solto ? ' tl-s' : ''), t)); }
    function linha(s, k, titulo, sub, est, cor, fn) {
      var b = bt('mvb-linha so-t'), t = el('span', 'mvb-linha-t'); b.setAttribute('data-k', k);
      t.appendChild(el('b', null, titulo)); if (sub) t.appendChild(el('small', null, sub)); b.appendChild(t);
      if (est != null) b.appendChild(el('span', 'mvb-estado' + (cor ? ' ' + cor : ''), String(est)));
      b.appendChild(ic('chev')); b.addEventListener('click', fn); s.appendChild(b); return b;
    }
    function btn(cls, t, k, fn, icone) { var b = bt('mv-btn' + (cls ? ' ' + cls : '')); if (icone) b.appendChild(ic(icone)); b.appendChild(document.createTextNode(t)); b.setAttribute('data-k', k); b.addEventListener('click', fn); return b; }
    function pad(s, no) { var d = el('div', 'qld-pad'); d.appendChild(no); s.appendChild(d); return d; }
    function campos(l, bloco) { var w = el('div', 'mvb-campos'); l.forEach(function (x) { if (!x[1]) return; var c = el('div', 'mvb-campo' + (bloco ? ' trf-bloco' : '')); c.appendChild(el('span', null, x[0])); c.appendChild(el('b', null, x[1])); w.appendChild(c); }); return w; }
    function faixa(partes) { var f = el('div', 'mv-faixa'), t = el('div', 'mv-faixa-t'); f.appendChild(ic('alerta')); partes.forEach(function (x, i) { if (i && !x.b && !x.junto) t.appendChild(el('br')); t.appendChild(x.b ? el('b', null, x.b) : document.createTextNode(x.junto || x)); }); f.appendChild(t); return f; }
    function semRede(w) {
      if (K.online()) return;
      var n = minhas().filter(function (q) { return q.estado !== 'parado'; }).length, f = el('div', 'mv-faixa'), t = el('div', 'mv-faixa-t'); f.setAttribute('role', 'status'); f.appendChild(ic('semrede')); t.appendChild(el('b', null, 'Sem rede'));
      t.appendChild(document.createTextNode(' · ' + (n ? pl(n, 'registo guardado neste telemóvel. Segue', 'registos guardados neste telemóvel. Seguem') + ' quando houver rede.' : 'podes registar à mesma.'))); f.appendChild(t); w.appendChild(f);
    }
    /** Guarda o foco e a posição de quem está a tocar, desenha e repõe-nos. */
    function pintar(v, fn) {
      var sv = $(v), ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null, y = window.scrollY;
      limpar(sv); fn(sv);
      if (k) { var x = [].filter.call(sv.querySelectorAll('[data-k]'), function (e) { return e.getAttribute('data-k') === k; })[0]; if (x) x.focus({ preventScroll: true }); }
      if (K.vista() === v && window.scrollY !== y) window.scrollTo(0, y);
    }
    function folhaDe(sv, barra) { var c = el('div'), w = el('div', 'qld-corpo' + (barra ? ' com-barra' : '')); sv.appendChild(c); c.appendChild(w); return { c: c, w: w }; }
    function ir(v) { K.abrir(v); window.scrollTo(0, 0); }
    function quando(iso) {
      var d = dados(), x = new Date(iso); if (isNaN(x)) return '';
      var z = function (n) { return ('0' + n).slice(-2); }, dia = R.diaDe(+x), h = z(x.getHours()) + ':' + z(x.getMinutes());
      return dia === R.diaDe(Date.now() + (d ? d.desvio : 0)) ? h : D.textoDiaMes(dia) + ', ' + h;
    }
    function pessoa(e) { return e.nome || e.quem; }
    function nomeOp(o) { return 'OP ' + o.num; }
    function obraCurta(o) { var p = o.obra.split(' · '); return p[1] || p[0]; }
    function produto(o) { return Q.PROD[o.prod][0]; }
    /** O PIE da obra, se este impresso o segue. */
    function pieId(o) { return o.pie ? o.pie.id : undefined; }

    // ── As OP em fabrico (o Hoje da Qualidade, a vista v-qualidade e o cartão dos outros) ──
    /** As OP em que esta conta tem ou teve alguma coisa: [{ o, l (o que falta) }]. */
    function asOps() {
      var X = M(); if (!X) return [];
      return X.X.ops.map(function (x) { var o = X.op(x.n); return { o: o, l: X.meusDaOp(o), minha: X.pedidos(o).some(function (d) { return d.mom.some(X.meus); }) }; })
        .filter(function (x) { return x.l.length || (x.minha && !x.o.fim); });
    }
    function total(l) { return l.reduce(function (n, x) { return n + x.l.length; }, 0); }
    function corpoResumo(w) {
      var d = dados(), l = asOps(), s;
      s = cartao(w, 'Em fabrico', null, w.closest('#v-hoje') ? 'qld-ops-hoje' : 'qld-ops');
      if (!d) { if (S.lendo) K.VA.pecas.esqueleto(s); else frase(s, K.online() ? S.falhou || 'Ainda não consegui ler os registos.' : 'Sem rede. As OP aparecem quando houver rede.'); return; }
      if (!l.length) frase(s, 'Nenhuma OP em fabrico com registos teus.');
      l.forEach(function (x) {
        var o = x.o, n = x.l.length;
        linha(s, 'op-' + o.n, nomeOp(o) + ' · ' + (o.prod ? produto(o) : 'produto por dizer'), obraCurta(o) + ' · ' + (n ? 'a seguir: ' + x.l[0] : 'tudo registado'), n, n ? 'ama' : 'pos', function () { abrirOp(o.n); });
      });
      if (l.length) w.appendChild(btn('', 'Ler o código de uma peça', 'qld-ler', function () { lerCodigo('Ler o código de uma peça', abrirCodigo); }, 'cam'));
    }
    function desenharHoje(v) {
      var n = total(asOps()), h = K.hd.heroi(v, {});
      if (dados()) h.appendChild(K.hd.numero({ n: String(n), t: 'por fazer' }));
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true);
      if (K.VA.ativo() && K.VA.itens().length) w.appendChild(K.VA.seccao());   // quem também valida, valida aqui
      corpoResumo(w);
    }
    /** O cartão no Hoje do operador e do armazém: uma linha, com o que falta. */
    function cartaoHoje(w) {
      if (!tem() || qualidade()) return;
      var l = asOps(), n = total(l); if (!l.length) return;
      var p = l.filter(function (x) { return x.l.length; })[0], s = cartao(w, '', null, 'qld-hoje');
      linha(s, 'qld-hoje', 'Registos de qualidade', p ? nomeOp(p.o) + ' · ' + p.l[0] : 'Tudo registado', n, n ? 'ama' : 'pos', function () { ir('v-qualidade'); ler(false); });
    }
    function linhaMais(cc) {
      if (!tem()) return;
      var n = total(asOps()), b = K.linhaOp('ok', 'Registos de qualidade', n ? n + ' por fazer na fábrica' : 'As OP em fabrico'); b.setAttribute('data-reg', 'qualidade');
      b.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir('v-qualidade', false, true); }); cc.appendChild(b);
    }

    // ── Uma OP: o que se fabrica, os registos que se pedem, a aprovação e as peças ──
    function abrirOp(n) { S.op = n; S.mp = false; ir('v-qld-op'); ler(false); }
    function abrirPeca(p) { S.p = p; ir('v-qld-peca'); }
    function corpoOp(sv) {
      var X = M(), o = X.op(), cq = X.X.quem === Q.CQ, ds = X.pedidos(o), w = folhaDe(sv).w, s, c = el('div', 'tl-cp');
      semRede(w); texto(w, [o.obra, o.desc].filter(Boolean).join(' · '), true);
      c.appendChild(campos([['Produto', o.prod ? produto(o) : 'Por dizer'], ['Quantidade', o.prod ? pl(o.pecas.length, X.un(o, 1), X.un(o, 2)) : pl(o.pecas.length, 'peça', 'peças')], ['Regras', o.regra]])); w.appendChild(c);
      if (o.fora) texto(w, pl(o.fora, 'peça ficou', 'peças ficaram') + ' de fora: têm um código que não serve ou passam das ' + Q.LIM.pecas + ' por OP. Corrige-se na OP, no computador.');
      if (!o.prod || S.mp) {
        s = cartao(w, 'O que se fabrica nesta OP?', null, 'qld-prod');
        if (cq) {
          var ch = el('div', 'mv-chips envolve'); Object.keys(Q.PROD).forEach(function (k) { var b = bt('mv-chip', Q.PROD[k][0]); b.setAttribute('data-k', 'prod-' + k); b.setAttribute('aria-pressed', String(o.prod === k)); b.addEventListener('click', function () { if (meter({ d: 'op', r: o.n, m: 'prod', k: 'u', val: { p: k } }, 'Produto da OP', Q.PROD[k][0])) { S.mp = false; K.toast(Q.PROD[k][0] + ': vê os registos que se pedem'); redesenhar(); } }); ch.appendChild(b); });
          pad(s, ch).appendChild(el('p', 'qld-txt tl-s', 'É o produto que diz que registos se pedem.'));
        } else texto(s, 'Diz: Controlo de qualidade.');
        if (!o.prod) return;
      } else if (cq && o.posto && !X.EV.some(function (e) { return e.op === o.n && e.d !== 'op'; })) { var mu = el('div', 'tl-mu'); mu.appendChild(btn('ghost', 'Mudar o produto', 'qld-mudap', function () { S.mp = true; redesenhar(); })); w.appendChild(mu); }
      s = cartao(w, 'Registos a fazer', null, 'qld-fazer');
      ds.forEach(function (d) {
        var x = X.vai(o, d), f = X.meuFalta(o, d), fe = !x.mal && x.pede > 0 && x.feito >= x.pede, quem = d.mom.map(function (m) { return m.quem; }).filter(function (a, i, l) { return l.indexOf(a) === i; }).map(function (q, i) { return i ? Q.primeira(q) : q; }).join(' e ');
        linha(s, 'd-' + d.id, d.nome, x.t + (d.mom.some(X.meus) ? '' : ' · ' + quem), x.mal ? 'Por corrigir' : fe ? 'Feito' : f ? 'Por fazer' : x.meio ? 'A meio' : 'Por fazer', fe ? 'pos' : x.mal || f ? 'ama' : '', function () { abrirImpresso(d.id); });
      });
      if (!ds.some(function (d) { return d.por === 'peca'; })) texto(s, 'Ainda não há controlo final definido para este produto. Cria-se no computador, em Qualidade, com um registo por peça.');
      if (o.pecas.length) cartaoAprov(w, X, o, o.pecas);
      s = cartao(w, Q.maiuscula(X.un(o, 2)), o.pecas.length, 'qld-pecas');
      if (!o.pecas.length) texto(s, cq ? 'Esta OP não diz que peças são. Junta os números, para se registarem uma a uma.' : 'Esta OP ainda não diz que peças são. Diz: Controlo de qualidade.');
      var a = X.aprov(o); o.pecas.forEach(function (p) { var e = X.sit(o, a, p); linha(s, 'p-' + p, p, e[2], e[0], e[1], function () { abrirPeca(p); }); });
      if (cq) pad(s, btn('ghost', 'Juntar ' + X.un(o, 2), 'qld-juntar', function () { folhaJuntar('peca', 'Juntar ' + X.un(o, 2), 'Por exemplo: C.01-4559 a 4567, 4570'); }, 'mais')).classList.add('tl-j');
      percurso(w, X, X.evs('op', o.n));
    }
    function cartaoAprov(w, X, o, so) {
      var a = X.aprov(o), cq = X.X.quem === Q.CQ, fl = function (l) { return l.filter(function (p) { return so.indexOf(p) >= 0; }); }, pr = fl(a.pronto), ti = fl(a.tirado), sd = X.saidas(o), um = so.length === 1, s = cartao(w, 'Aprovação para expedição', null, 'qld-aprov');
      function cai(l, b, t) { if (l.length) pad(s, faixa([{ b: b + l.join(', ') + '.' }, { junto: ' ' + t }])); }
      cai(ti.filter(function (p) { return sd.indexOf(p) < 0; }), 'Não expedir: ', 'Já estava aprovado e mudou depois.'); cai(ti.filter(function (p) { return sd.indexOf(p) >= 0; }), 'Já saiu: ', 'O registo mudou depois. Avisa quem recebe na obra.');
      pad(s, campos([['Aprovado', fl(a.ok).join(', ')], ['Pronto a aprovar', pr.join(', ')]].concat(Object.keys(a.falta).map(function (k) { return [k, fl(a.falta[k]).join(', ')]; })), true));
      if (!cq || !pr.length) return;
      var no = X.avisosAprov(o, pr); if (no.length) pad(s, faixa(no));
      var b = btn('pri', S.gravando ? 'A aprovar…' : 'Aprovar para expedição' + (um ? '' : ' (' + pr.length + ')'), 'qld-aprovar', function () { aprovar(o, pr); }); b.disabled = S.gravando; pad(s, b);
      if (!K.online()) texto(s, 'Para aprovar é precisa rede.');
    }
    async function aprovar(o, l) {
      if (S.gravando) return;
      if (!K.online()) return K.toast('Sem rede: para aprovar é precisa rede.');
      if (minhas().some(function (q) { return q.estado !== 'parado' && !q.entrou; })) { K.drenar(true); return K.toast('Ainda há registos teus a seguir. Aprova quando tiverem seguido.', { ms: 6000 }); }
      var X = M(), a = X.aprov(X.op(o.n)), viu = {}, ch, s0 = S, r; l.forEach(function (p) { viu[p] = a.viu[p]; }); ch = JSON.stringify([o.n, viu]);
      if (!S.ped || S.ped.ch !== ch) S.ped = { ch: ch, id: K.novoId() };   // a resposta perdeu-se: o mesmo pedido outra vez
      S.gravando = true; redesenhar(); r = await R.aprovar(K.deps(), { id: S.ped.id, op: o.n, pecas: l, viu: viu });
      s0.gravando = false; if (S !== s0) return;
      if (r.ok) { S.ped = null; porDados(R.comEv(dados(), r.data.ev)); K.toast(pl(l.length, X.un(o, 1) + ' · aprovação registada', X.un(o, 2) + ' · aprovação registada')); }
      else { var m = R.mensagem(r); if (m.accao === 'login') { redesenhar(); return K.talvezLogin(m); } if (!r.rede && m.accao === 'parar') S.ped = null; K.toast(r.rede ? 'Sem rede: a aprovação não ficou registada. Tenta outra vez.' : m.accao === 'parar' ? m.texto : 'Não consegui aprovar. Tenta outra vez.', { ms: 8000 }); }
      redesenhar(); ler(true);
    }

    // ── Uma peça: os registos dela, a aprovação e o percurso ──
    function corpoPeca(sv) {
      var X = M(), o = X.op(), p = S.p, w = folhaDe(sv).w, s, C = X.colagens(o), cq = X.X.quem === Q.CQ;
      semRede(w); texto(w, nomeOp(o) + ' · ' + (o.prod ? produto(o) + ' · ' : '') + obraCurta(o), true);
      s = cartao(w, 'Registos a fazer', null, 'qld-fazer');
      X.pedidos(o).forEach(function (d) {
        if (d.por === 'folha') {
          var c = C[p], e = !c ? ['Por fazer', 'Por colar'] : c.st === 'mau' ? ['Por corrigir', 'Colagem por corrigir'] : c.st === 'cond' ? ['Por decidir', c.sarr ? 'Colado sem o arranque registado' : 'Colado com a preparação por corrigir'] : c.st === 'semEns' ? ['A meio', 'Falta o ensaio de aderência'] : c.ensMal ? ['Por corrigir', '«' + X.momL(d).t + '» por corrigir'] : ['Feito', ''];
          linha(s, 'd-' + d.id, d.nome, e[1], e[0], e[0] === 'Feito' ? 'pos' : 'ama', function () { S.d = d.id; S.r = c ? c.r : X.deHoje(); ir('v-qld-reg'); if (!c && X.pode(X.momM(d))) abrirMom(X.momM(d).id, '', p); });
        } else if (d.por === 'peca') {
          var r = o.n + '/' + p, u = X.velho(o, d, r, C) ? null : X.ult(d.id, r, d.mom[0].id), am = X.daAmostra(o, d, r);
          linha(s, 'd-' + d.id, d.nome, u ? quando(u.em) + ' · ' + pessoa(u) : am ? d.mom[0].quem : 'Fora da amostra: não é obrigatório', u ? (u.mal ? 'Por corrigir' : 'Feito') : am ? 'Por fazer' : 'Opcional', u && !u.mal ? 'pos' : u || am ? 'ama' : '', function () { abrirReg(d.id, r); });
        }
      });
      cartaoAprov(w, X, o, [p]);
      if (cq && !X.temRegisto(o, 'peca', p)) tirar(w, 'peca', p);
      percurso(w, X, X.percursoPeca(o, p));
    }
    /** Um número ou um nome escrito por engano sai da lista enquanto não tiver registos. */
    function tirar(w, k, t) { var d = el('div', 'tl-mu'); d.appendChild(btn('ghost', 'Foi engano: tirar da lista', 'qld-tirar', function () { if (meter({ d: 'op', r: S.op, m: 'lis', k: k, val: { menos: [t] } }, 'Lista da OP', 'Tirar ' + t)) { K.toast(t + ': tirado da lista'); voltar(); } })); w.appendChild(d); }
    /** Dentro de uma folha o aviso de sempre fica por trás dela: diz-se lá. */
    function avisoFolha(cc) { var p = el('p', 'mv-folha-txt'); p.id = 'qld-folha-aviso'; p.setAttribute('role', 'alert'); cc.appendChild(p); return function (t) { p.textContent = t; }; }
    function folhaJuntar(k, titulo, sub) {
      var inp, diz;
      K.folha({ titulo: titulo, sub: sub, b: true, segura: function () { return !!(inp && inp.value.trim()); }, foco: function () { return inp; },
        corpo: function (cc) { inp = el('textarea', 'mv-campo curto'); inp.rows = 3; inp.id = 'qld-nums'; inp.setAttribute('aria-label', titulo); cc.appendChild(inp); diz = avisoFolha(cc); },
        pe: function (p) {
          var w = el('div', 'mv-btns'); w.appendChild(btn('pri', 'Juntar', 'qld-juntar-ok', function () {
            var l, n, o = M().op();
            if (k === 'peca') { n = Q.lerPecas(inp.value); l = n.pecas; if (n.fora.length) return diz('Não percebi: ' + n.fora.slice(0, 3).join(', ') + '. Escreve, por exemplo, C.01-4559 a 4567.'); }
            else l = inp.value.split('\n').map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
            if (!l.length) return diz('Escreve o que se junta.');
            if (meter({ d: 'op', r: o.n, m: 'lis', k: k, val: { mais: l } }, titulo, l.join(', ').slice(0, 80))) { K.fecharFolha(); redesenhar(); }
          })); p.appendChild(w);
        } });
    }

    // ── A lista de um impresso ──
    function abrirImpresso(id) {
      var X = M(), o = X.op(), d = X.atual(id), l = X.regs(o, d);
      if (l.length === 1 && (d.por === 'folha' || d.por === 'op')) return abrirReg(id, l[0]);
      S.ld = id; ir('v-qld-lista');
    }
    function corpoLista(sv) {
      var X = M(), o = X.op(), d = X.atual(S.ld), x = X.vai(o, d), l = X.regs(o, d), w = folhaDe(sv).w, C = X.colagens(o), s;
      semRede(w); texto(w, nomeOp(o) + ' · ' + d.cod, true);
      if (X.porAmostra(o, d)) texto(w, (o.pie ? 'O PIE' : 'O modelo da DOE') + ' pede a 1.ª, uma em cada ' + X.passo(o, d) + ' e a última: ' + pl(x.pede, X.un(o, 1), X.un(o, 2)) + ' em ' + l.length + '. As outras podem registar-se à mesma.', true);
      s = cartao(w, d.por === 'folha' ? 'Folhas do dia' : d.por === 'peca' ? Q.maiuscula(X.un(o, 2)) : POR[d.por][1], l.length, 'qld-lista');
      if (!l.length) texto(s, 'Ainda não há nada nesta lista.');
      l.forEach(function (r) {
        var e = X.estado(d.id, r), a = e.comecou || temRasc(d.id, r), fe = !e.mal.length && !e.falta.length && !X.velho(o, d, r, C), op = !fe && !a && !X.daAmostra(o, d, r), n = !e.mal.length ? 0 : d.mom.reduce(function (t, m) { return t + X.chaves(d.id, r, m.id).reduce(function (q, k) { return q + (X.ult(d.id, r, m.id, k).fal || 0); }, 0); }, 0);
        linha(s, 'r-' + r, d.por === 'folha' ? X.rotR(d, r) : X.rl(r), n ? 'por preencher: ' + pl(n, 'campo', 'campos') : '', e.mal.length ? 'Por corrigir' : fe ? 'Conforme' : op ? 'Opcional' : a ? 'A meio' : 'Por fazer', fe ? 'pos' : op ? '' : 'ama', function () { abrirReg(d.id, r); });
      });
      if (POR[d.por] && X.X.quem === Q.CQ) pad(s, btn('ghost', POR[d.por][2], 'qld-juntar', function () { folhaJuntar(d.por, POR[d.por][2], POR[d.por][3]); }, 'mais')).classList.add('tl-j');
    }

    // ── Um registo: um momento por cartão ──
    /** Um registo de um só momento abre logo nele. */
    function abrirReg(id, r) {
      S.d = id; S.r = r; var X = M(), d = X.def(id, r);
      if (d.mom.length === 1 && !d.mom[0].rep) abrirMom(d.mom[0].id, X.chaves(id, r, d.mom[0].id)[0] || ''); else ir('v-qld-reg');
    }
    function corpoReg(sv) {
      var X = M(), o = X.op(), d = X.def(S.d, S.r), w = folhaDe(sv).w;
      semRede(w); texto(w, nomeOp(o) + ' · ' + d.cod + ' Rev. ' + ('0' + d.rev).slice(-2), true); texto(w, (d.por === 'folha' ? X.rotR(d, S.r) + '. ' : '') + d.um + '.', true);
      d.mom.forEach(function (m) {
        var ks = X.chaves(d.id, S.r, m.id), pode = X.pode(m), s = cartao(w, m.t, m.rep && ks.length ? ks.length : null, 'm-' + m.id), ra = temRasc(d.id, S.r, m.id, '');
        if (!ks.length) texto(s, m.qd + (X.meus(m) ? '' : ' · ' + m.quem));
        ks.slice().reverse().forEach(function (k) { var u = X.ult(d.id, S.r, m.id, k), h = quando(u.em) + (u.pe ? ' · por enviar' : ''); linha(s, 'k-' + k, m.rep ? u.rot : h, (m.rep ? h + ' · ' : '') + pessoa(u) + (u.mal ? ' · ' + X.dito(u).res : ''), u.mal ? (pode ? 'Por corrigir' : 'A corrigir') : 'Conforme', u.mal ? 'ama' : 'pos', function () { abrirMom(m.id, k); }); });
        if (pode && (m.rep || !ks.length)) pad(s, m.rep ? btn('ghost', (ra ? 'Continuar ' : 'Juntar ') + (m.um || 'registo'), 'm-' + m.id, function () { abrirMom(m.id, ''); }, 'mais') : btn(X.antes(d, S.r, m) || !X.meus(m) ? '' : 'pri', ra ? 'Continuar' : 'Registar', 'm-' + m.id, function () { abrirMom(m.id, ''); })).classList.toggle('tl-j', !!m.rep);
        if (m.lib) ensaiados(s, X, d, m, pode);
      });
      percurso(w, X, X.evs(S.d, S.r), d);
    }
    function ensaiados(s, X, d, m, pode) {
      var z = X.situacao(d, S.r), no = function (l) { return l.map(function (k) { return X.ult(d.id, S.r, z.M.id, k).rot; }).join(', '); }; if (!z.M) return;
      var t = [['Colagem conforme', no(z.pronto)], ['Sem ensaio', no(z.semEns)], ['Colados sem o arranque registado', no(z.cond.filter(function (k) { return z.sarr[k]; }))], ['Colados com a preparação por corrigir', no(z.cond.filter(function (k) { return !z.sarr[k]; }))], ['Por corrigir', no(z.mau)]];
      if (t.some(function (x) { return x[1]; })) pad(s, campos(t, true));
      if (!pode || !z.cond.length) return;
      var lb = el('label', 'tl-l', 'Aceitar ' + no(z.cond) + '?'), ta = el('textarea', 'mv-campo curto'), dv = pad(s, lb), ck = S.op + '|' + S.r, b; lb.htmlFor = ta.id = 'qld-mot'; ta.rows = 2; ta.maxLength = Q.LIM.nota; ta.placeholder = 'Porque se pode aceitar'; ta.value = S.mot[ck] || ''; ta.setAttribute('data-k', 'qld-mot');
      b = btn('', 'Aceitar com este motivo', 'qld-aceitar', function () { if (meter({ d: d.id, r: S.r, m: 'dec', k: 'u', nota: ta.value.trim(), pecas: z.cond, rev: d.rev, pie: pieId(X.op()) }, d.nome, 'Aceitar ' + no(z.cond))) { delete S.mot[ck]; K.toast('Aceite, com o motivo registado'); redesenhar(); } }); b.disabled = !ta.value.trim();
      ta.addEventListener('input', function () { S.mot[ck] = ta.value; b.disabled = !ta.value.trim(); }); dv.appendChild(ta); dv.appendChild(b); dv.appendChild(el('p', 'qld-txt tl-s', 'Sem isto, o módulo tem de ser colado de novo e dito no registo dele.'));
    }
    function percurso(w, X, l, d) {
      if (!l.length) return; var s = cartao(w, 'Percurso', null, 'qld-percurso');
      l.slice().reverse().slice(0, 60).forEach(function (e) {
        var t = X.dito(e), m = d && d.mom.filter(function (x) { return x.id === e.m; })[0], x = el('div', 'qld-lin'), a = el('span', 'qld-sel'), b = el('span'), fs = (e.fotos || []).filter(function (f) { return f.ok; });
        b.appendChild(el('b', null, (d || !t.nome || e.d === 'op' || e.m === 'dec' ? t.mt : t.nome) + (m && m.rep ? ' · ' + e.rot : ''))); b.appendChild(el('br'));
        b.appendChild(el('small', 'tl-m', quando(e.em) + ' · ' + pessoa(e) + ' · ' + t.res + (t.mud ? '. ' + t.mud : '') + (e.nota ? '. ' + e.nota : ''))); a.appendChild(b); x.appendChild(a);
        if (e.pe) x.appendChild(el('span', 'mvb-estado ama', 'por enviar'));
        else if (fs.length) { var v = bt('qld-ver', fs.length > 1 ? 'Fotografias' : 'Fotografia'); v.setAttribute('data-k', 'f-' + e.id); v.addEventListener('click', function () { folhaFotos(e, fs, t); }); x.appendChild(v); }
        s.appendChild(x);
      });
    }
    function folhaFotos(e, fs, t) {
      K.folha({ titulo: fs.length > 1 ? 'Fotografias' : 'Fotografia', sub: t.mt + ' · ' + quando(e.em), b: true, corpo: function (cc) {
        fs.forEach(function (f) { var c = el('div', null), s0 = S; c.appendChild(el('p', 'mv-folha-txt', 'A abrir…')); cc.appendChild(c);
          (async function () { try { var r = await R.verFoto(K.deps(), e.id, f.n), q = r.ok && await fetch(r.data.url), u; if (!q || !q.ok) throw new Error('foto'); u = URL.createObjectURL(await q.blob()); if (S !== s0) return URL.revokeObjectURL(u); S.urls.push(u); var im = el('img', 'qld-foto'); im.alt = 'Fotografia: ' + t.res; im.src = u; limpar(c); c.appendChild(im); } catch (x) { limpar(c); c.appendChild(el('p', 'mv-folha-txt', K.online() ? 'Não consegui abrir a fotografia.' : 'Sem rede: a fotografia não abre.')); } }());
        }); } });
    }

    // ── Os rascunhos desta conta: { <impresso|registo|momento|linha|OP>: o momento } ──
    function chR(v) { return [v.d, v.r, v.m, v.rk, v.op].join('|'); }
    function rascunhos() { var t = null; try { t = JSON.parse(lsLer(LS_RASC) || 'null'); } catch (e) { t = null; } return t && t.conta === String(K.contaId()) && t.q === 'op' && t.m && typeof t.m === 'object' ? t.m : {}; }
    function porRascunhos(m) { var ks = Object.keys(m); while (ks.length > 60) delete m[ks.shift()]; lsPor(LS_RASC, ks.length ? JSON.stringify({ q: 'op', conta: String(K.contaId()), m: m }) : ''); }
    function temRasc(d, r, m, k) { var m0 = rascunhos(); return m != null ? !!m0[[d, r, m, k, S.op].join('|')] : Object.keys(m0).some(function (c) { return c.indexOf(d + '|' + r + '|') === 0; }); }
    function rascunha() {
      var v = S.m, m, c; if (!v || v.ver) return; m = rascunhos(); c = chR(v);
      if (JSON.stringify(v.val) !== v.val0 || v.nota || v.col || v.mx || Object.keys(S.fotos[c] || {}).length) m[c] = v; else delete m[c];
      porRascunhos(m);
    }
    function tirarRascunho(c) { var m = rascunhos(); if (m[c]) { delete m[c]; porRascunhos(m); } delete S.fotos[c]; }
    function fotosDe(v) { var c = chR(v); return S.fotos[c] || (S.fotos[c] = {}); }

    // ── Um momento: o mesmo desenho para qualquer impresso ──
    /** k: a linha que já existe ('' uma nova). peca: a peça de uma linha nova, quando se vem dela. */
    function abrirMom(mid, k, peca) {
      var X = M(), o = X.op(), d = X.def(S.d, S.r), m = d.mom.filter(function (x) { return x.id === mid; })[0], u = k ? X.ult(S.d, S.r, mid, k) : null, ver = !X.pode(m), nv = !!u && !ver && X.velho(o, d, S.r), val = u && !nv ? Q.copia(u.val) : {}, its = Q.itens(m);
      var v = { op: S.op, d: S.d, r: S.r, m: mid, k: k || '', rk: k || peca || '', rev: d.rev, u: u ? u.id : '', val: val, nota: '', col: false, re: !!(u && u.mal) && !nv, nv: nv, pe: d.sai && !k ? X.podeSair(o) : [], ver: ver, pie: pieId(o) }, ra = ver ? null : rascunhos()[chR(v)];
      if (ra && ra.u === v.u && ra.rev === v.rev && ra.pie === v.pie) {
        var fs = fotosDe(v); its.forEach(function (i) { if (i.x.tp === 'foto' && ra.val[i.c] && !fs[i.c] && !(u && u.val[i.c])) delete ra.val[i.c]; });
        S.m = ra; ir('v-qld-mom'); return K.toast('Continua onde ficou');
      }
      if (!u && m.rep) { var a = X.evs(S.d, S.r, mid).slice(-1)[0]; if (a) its.forEach(function (i) { if (i.x.her && a.val[i.c]) val[i.c] = a.val[i.c]; }); }   // só o que a definição diz que se repete
      if (peca) its.forEach(function (i) { if (i.x.tp === 'cod') val[i.c] = peca; });
      delete S.fotos[chR(v)]; v.val0 = JSON.stringify(val); S.m = v; ir('v-qld-mom');
    }
    function ctx() {
      var X = M(), v = S.m, o = X.op(v.op), d = X.def(v.d, v.r), m = d.mom.filter(function (x) { return x.id === v.m; })[0], u = v.k ? X.ult(v.d, v.r, v.m, v.k) : null, fs = fotosDe(v), po = d.sai && !v.k ? X.podeSair(o) : [], hoje = X.X.hoje;
      v.pe = v.pe.filter(function (p) { return po.indexOf(p) >= 0; });
      var ve = Object.assign({}, v, { foto: !!fs[''] || !!(u && u.mal && u.foto) });
      return { X: X, v: v, o: o, d: d, m: m, u: u, fs: fs, po: po, hoje: hoje, c: Q.conta(m, v.val, hoje), b: R.barra(m, ve, hoje, { sai: d.sai, podem: po.length }), foto: ve.foto };
    }
    function mudou(tudo) { rascunha(); if (tudo) desenhar('v-qld-mom'); else acertar(); }
    /** Enquanto se escreve não se redesenha o campo: só o aviso dele, o cartão «corrigir» e o botão. */
    function acertar() {
      var x = ctx(), g = $('qld-guardar'), n = $('qld-aviso'), mau = $('qld-mau'); if (!g) return;
      n.textContent = x.b.aviso; g.textContent = x.b.rot; g.disabled = !x.b.ok; if (!!mau.firstChild !== !!x.c.x.length) { limpar(mau); cartaoMau(mau, x); }
    }
    function avisoDe(x, i, a) {
      var f = Q.fora(i.x, a, x.hoje);
      if (i.x.tp === 'data') return f ? 'Fora de validade' : '';
      if (i.x.tp === 'cod') return a && x.o.pecas.indexOf(Q.cod(a)) < 0 ? 'Não está nesta OP. Confirma o código.' : '';
      if (i.x.tp !== 'num') return ''; if (f && Q.num(a) == null) return 'Escreve um número';
      return (f ? 'Fora dos limites. ' : '') + Q.lim(i.x);
    }
    function campo(s, x, i) {
      var v = x.v, c = i.c, a = v.val[c], t = i.x.t, id = 'qf-' + c, d, lb, inp, b;
      function por(n) { if (v.val[c] === n) delete v.val[c]; else v.val[c] = n; mudou(true); }
      if (i.x.tp === 'ponto') {
        d = el('div', 'qld-lin' + (a === 'x' ? ' mau' : '')); lb = el('label', 'qld-sel'); inp = el('input'); inp.type = 'checkbox'; inp.checked = a === 'c'; inp.disabled = v.ver; inp.setAttribute('data-k', 'v-' + c); inp.addEventListener('change', function () { por('c'); }); lb.appendChild(inp); lb.appendChild(el('span', null, t)); d.appendChild(lb);
        [['x', 'Corrigir', 'Corrigir: ']].concat(i.x.nna ? [] : [['na', 'N/A', 'Não aplicável: ']]).forEach(function (p) { b = bt('qld-op', p[1]); b.setAttribute('data-op', p[0]); b.setAttribute('data-k', p[0] + '-' + c); b.setAttribute('aria-pressed', String(a === p[0])); b.setAttribute('aria-label', p[2] + t); b.disabled = v.ver; b.addEventListener('click', function () { por(p[0]); }); d.appendChild(b); });
        s.appendChild(d); return;
      }
      if (i.x.tp === 'foto') { fotografia(s, x, c, t); return; }
      d = el('div', 'tl-c'); lb = el(i.x.tp === 'esc' ? 'span' : 'label', 'tl-l', t + (i.x.op ? ' (se houver)' : '')); d.appendChild(lb); s.appendChild(d);
      if (i.x.tp === 'esc') { var ch = el('div', 'mv-chips envolve'); i.x.ops.forEach(function (o, n) { b = bt('mv-chip', o); b.setAttribute('data-k', 'e-' + c + '-' + n); b.setAttribute('aria-pressed', String(a === o)); b.disabled = v.ver; b.addEventListener('click', function () { por(o); }); ch.appendChild(b); }); d.appendChild(ch); return; }
      var w = el('span', 'tl-v'), av = el('small', 'tl-m', avisoDe(x, i, a)); lb.htmlFor = id; inp = el('input', 'mv-in'); inp.id = id; inp.type = i.x.tp === 'data' ? 'date' : 'text'; inp.autocomplete = 'off'; if (i.x.tp === 'num') inp.setAttribute('inputmode', i.x.min !== '' && i.x.min < 0 ? 'text' : 'decimal'); if (i.x.tp !== 'data') inp.maxLength = i.x.tp === 'cod' ? 40 : Q.LIM.texto;
      inp.value = a || ''; inp.disabled = v.ver || (i.x.tp === 'cod' && !!v.k); inp.setAttribute('data-k', 'i-' + c); d.classList.toggle('mau', Q.fora(i.x, a, x.hoje));
      function escrito() { if (inp.value) v.val[c] = inp.value; else delete v.val[c]; av.textContent = avisoDe(x, i, inp.value); d.classList.toggle('mau', Q.fora(i.x, inp.value, x.hoje)); mudou(false); }
      inp.addEventListener('input', escrito); w.appendChild(inp); if (i.x.un) w.appendChild(el('span', null, i.x.un)); d.appendChild(w);
      if (i.x.tp === 'cod' && !inp.disabled) { inp.placeholder = 'Escreve ou lê o código'; var cl = el('div', 'mv-chips envolve'); b = bt('mv-chip tl-ler'); b.appendChild(ic('cam')); b.appendChild(document.createTextNode('Ler código')); b.setAttribute('data-k', 'ler-' + c); b.addEventListener('click', function () { lerCodigo(t, function (cod) { var l = R.procurar(x.X, cod).filter(function (z) { return z.n === v.op; }); inp.value = l.length ? l[0].p : Q.cod(cod).slice(0, 40); escrito(); return true; }); }); cl.appendChild(b); d.appendChild(cl); }
      d.appendChild(av);
    }
    /** Uma fotografia: a de um campo, ou a do que está mal (c = ''). */
    function fotografia(s, x, c, t) {
      var v = x.v, f = x.fs[c], tem = !!f || (c ? !!v.val[c] : x.foto), d = el('div', 'qld-pad' + (c ? ' tl-j' : '')), lb = el('label', 'mv-btn ghost qld-foto-b'), inp = el('input'); s.appendChild(d);
      if (f) { var im = el('img', 'qld-foto'); im.alt = c ? t : 'A fotografia'; im.src = f.url; d.appendChild(im); }
      if (v.ver) { if (c) d.appendChild(el('p', 'qld-txt tl-s', t + (tem ? ': junta' : ': por juntar'))); return; }
      lb.appendChild(ic(tem ? 'ok' : 'cam')); lb.appendChild(el('span', null, S.prep === c ? 'A preparar…' : c ? t + (tem ? ' · junta' : '') : f ? 'Trocar a fotografia' : tem ? 'Já tem fotografia. Juntar outra' : 'Tirar fotografia'));
      inp.type = 'file'; inp.accept = 'image/*'; inp.id = 'qld-foto' + (c ? '-' + c : ''); inp.setAttribute('capture', 'environment'); inp.setAttribute('data-k', inp.id);
      inp.addEventListener('change', async function () {
        var file = inp.files && inp.files[0], y = null; if (!file || S.prep != null) return; S.prep = c; desenhar('v-qld-mom');
        try { y = await K.A.comprimir(file); } catch (e) { K.toast((e && e.message) || 'Não consegui abrir esta foto.'); }
        S.prep = null; if (y) { y.url = URL.createObjectURL(y.blob); S.urls.push(y.url); fotosDe(v)[c] = y; if (c) v.val[c] = 'sim'; }
        if (S.m === v) { rascunha(); if (K.vista() === 'v-qld-mom') desenhar('v-qld-mom'); }
      }); lb.appendChild(inp); d.appendChild(lb);
    }
    function cartaoMau(w, x) {
      if (!x.c.x.length || x.v.ver) return;
      var s = cartao(w, 'O que há para corrigir', null, 'qld-corrigir'), ta = el('textarea', 'mv-campo curto'); ta.rows = 2; ta.maxLength = Q.LIM.nota; ta.id = 'qld-nota'; ta.setAttribute('data-k', 'qld-nota'); ta.setAttribute('aria-label', 'O que está mal ou o que se fez'); ta.placeholder = 'O que está mal ou o que se fez'; ta.value = x.v.nota;
      ta.addEventListener('input', function () { x.v.nota = ta.value; mudou(false); }); pad(s, ta); fotografia(s, x, '', '');
    }
    function corpoMom(sv) {
      var x = ctx(), v = x.v, X = x.X, d = x.d, m = x.m, u = x.u, f = folhaDe(sv, !v.ver), w = f.w, s, a = v.k ? '' : X.antes(d, v.r, m) || X.antesPeca(x.o, d, v.r);
      semRede(w); texto(w, nomeOp(x.o) + ' · ' + d.nome + (v.ver ? ' · regista: ' + m.quem : ''), true);
      if (a && !v.ver) w.appendChild(faixa([a + ' Podes registar à mesma.']));
      if (v.re) { s = cartao(w, 'O que ficou por corrigir', null, 'qld-antes'); texto(s, X.dito(u).res.replace(/^Por corrigir: /, '')); if (u.nota) texto(s, u.nota); }
      if (d.sai && !v.k) {
        var sd = X.saidas(x.o), nx = x.o.pecas.filter(function (p) { return x.po.indexOf(p) < 0 && sd.indexOf(p) < 0; }); s = cartao(w, 'Peças que saem', x.po.length ? v.pe.length : null, 'qld-saem');
        x.po.forEach(function (p) { var l = el('div', 'qld-lin'), lb = el('label', 'qld-sel'), i = el('input'); i.type = 'checkbox'; i.checked = v.pe.indexOf(p) >= 0; i.disabled = v.ver; i.setAttribute('data-k', 's-' + p); i.addEventListener('change', function () { v.pe = i.checked ? v.pe.concat(p) : v.pe.filter(function (q) { return q !== p; }); v.mx = true; mudou(true); }); lb.appendChild(i); lb.appendChild(el('span', null, p)); l.appendChild(lb); s.appendChild(l); });
        if (nx.length || sd.length) pad(s, campos([['Não expedir: por aprovar', nx.join(', ')], ['Já saíram', sd.join(', ')]], true));
      } else if (d.sai) texto(cartao(w, 'Peças que saíram'), (u.pecas || []).join(', '));
      var its = Q.itens(m); m.g.forEach(function (g, n) { s = cartao(w, g[0], null, 'qld-g' + n); its.forEach(function (i) { if (i.g === n) campo(s, x, i); }); });
      if (v.k && !v.ver && X.momM(d) === m && X.momL(d)) { s = cartao(w, ''); var l = el('div', 'qld-lin'), lb = el('label', 'qld-sel'), i = el('input'); i.type = 'checkbox'; i.checked = v.col; i.setAttribute('data-k', 'qld-col'); i.addEventListener('change', function () { v.col = i.checked; mudou(true); }); lb.appendChild(i); lb.appendChild(el('span', null, 'Foi colado de novo')); l.appendChild(lb); s.appendChild(l); }
      var rs = x.c.f.filter(function (y) { return y.x.tp === 'ponto'; });
      function solto(b) { var q = el('div', 'tl-mu'); q.appendChild(b); w.appendChild(q); }
      if (!v.ver && rs.length > 1 && rs.length < x.c.pt) solto(btn('ghost', 'Os outros ' + rs.length + ' pontos estão conformes', 'qld-resto', function () { rs.forEach(function (y) { v.val[y.c] = 'c'; }); mudou(true); }, 'ok'));
      var mau = el('div'); mau.id = 'qld-mau'; w.appendChild(mau); cartaoMau(mau, x);
      if (v.k && !v.ver && (d.sai || its.some(function (y) { return y.x.tp === 'cod'; }))) solto(btn('ghost', d.sai ? 'Anular esta saída' : 'Anular: código errado', 'qld-anular', function () { if (meter({ d: v.d, r: v.r, m: v.m, k: v.k, nul: true }, d.nome, u.rot + ' · anular')) { tirarRascunho(chR(v)); K.toast(u.rot + ' · anulado'); voltar(); } }));
      if (!v.k && X.X.quem === Q.CQ && ['peca', 'mat', 'tipo'].indexOf(d.por) >= 0 && !X.temRegisto(x.o, d.por, X.rl(v.r))) tirar(w, d.por, X.rl(v.r));
      if (v.k && !m.rep) percurso(w, X, X.evs(v.d, v.r, v.m, v.k), d);
      if (v.ver) return;
      var br = el('div', 'qld-barra'), p = el('p', null, x.b.aviso), g = btn('pri', x.b.rot, 'qld-guardar', guardar); p.id = 'qld-aviso'; p.setAttribute('role', 'status'); g.id = 'qld-guardar'; g.disabled = !x.b.ok; br.appendChild(p); br.appendChild(g); f.c.appendChild(br);
    }
    function guardar() {
      if (S.sai === K.vista()) return;   // já gravou e vai a sair: um segundo toque não grava outra vez
      if (S.prep != null) return K.toast('A fotografia ainda está a preparar.');
      var x = ctx(), v = x.v, d = x.d, m = x.m, val, c = chR(v), rot, fs = [], kc; if (!x.b.ok) return;
      val = Q.copia(v.val); if (x.b.tudo) x.c.f.forEach(function (i) { val[i.c] = 'c'; });
      Object.keys(x.fs).forEach(function (k) { if (k ? val[k] === 'sim' : x.c.x.length) fs.push(Object.assign({ campo: k }, x.fs[k])); });
      var ev = meter({ d: v.d, r: v.r, m: v.m, k: v.k || (m.rep ? 'k' + K.novoId() : 'u'), val: val, nota: x.c.x.length ? v.nota.trim() : '', col: v.col, pecas: d.sai && !v.k ? v.pe : undefined, rev: v.rev, pie: v.pie }, d.nome, '', fs, v);
      if (!ev) return;
      tirarRascunho(c); kc = Q.itens(m).filter(function (i) { return i.x.tp === 'cod'; })[0];
      if (kc) { var mr = rascunhos(); Object.keys(mr).forEach(function (z) { var a = mr[z]; if (a.d === v.d && a.r === v.r && a.m === v.m && a.op === v.op && !a.k && Q.cod(a.val[kc.c]) === ev.rot) delete mr[z]; }); porRascunhos(mr); }
      rot = d.mom.length > 1 || m.rep ? ev.rot : d.por === 'op' ? d.nome : x.X.rl(v.r);
      K.toast(rot + (ev.mal ? ' · por corrigir' : ' · guardado') + (K.online() ? '' : ' neste telemóvel')); voltar();
    }

    // ── Escrever: as regras conferem, e o registo entra na fila ──
    /** q: o registo, sem id nem hora. titulo e resumo: como se lê em «Por enviar». Devolve o acontecimento, ou null (e diz porquê). */
    function meter(q, titulo, resumo, fotos, ras) {
      var X = M(), d = dados(), s = K.sessao(), agora = new Date(), fs = fotos || [], r, it, o = X.op(q.op || S.op);
      q = Object.assign({ id: K.novoId(), em: new Date(+agora + d.desvio).toISOString(), op: S.op, val: {}, nota: '' }, q);
      r = X.montar(Object.assign({}, q, { foto: fs.some(function (f) { return !f.campo; }), campos: fs.map(function (f) { return f.campo; }).filter(Boolean) }));
      if (r.erro) { K.toast(r.erro, { ms: 6000 }); return null; }
      it = R.item(q, r.ev, { contaId: K.contaId(), contaNome: s && s.nome, agora: agora, fotos: fs, ras: ras ? Q.copia(ras) : null, titulo: titulo + (o ? ' · ' + nomeOp(o) : ''), resumo: resumo || [r.ev.rot && r.ev.rot !== titulo ? r.ev.rot : '', q.d !== 'op' && /\//.test(q.r) && X.atual(q.d).por !== 'op' ? X.rl(q.r) : '', r.ev.mal ? 'por corrigir' : ''].filter(Boolean).join(' · ') });
      K.porNaFila(it); K.guardarItem(it); K.drenar(false);
      return r.ev;
    }
    function processar(q) { return R.processar(q, K.deps(), function (ev) { if (dados() && K.contaId() === q.contaId) porDados(R.comEv(dados(), ev)); }); }
    async function aoResultado(q, res) {
      if (K.contaId() !== q.contaId) return;
      if (res.estado === 'parar') K.toast(q.titulo + ': ' + q.erro, { ms: 8000 });
      if (res.estado === 'parar' || (res.estado === 'entregue' && !minhas().some(function (x) { return x !== q && x.estado === 'a-enviar'; }))) ler(true);
      K.redesenharHoje(); redesenhar(true);
    }
    /** Um registo recusado abre-se com o que tinha, para o acertar e mandar outra vez. */
    function reabrir(q) {
      var X = M(), v = q.ras; if (!X || !X.X.ops.some(function (o) { return o.n === q.corpo.op; })) return K.toast('Esta OP já não está em fabrico.');
      S.op = v.op; S.d = v.d; S.r = v.r; X = M(); v = Q.copia(v); v.rev = X.def(v.d, v.r).rev; v.pie = pieId(X.op()); v.u = v.k ? (X.ult(v.d, v.r, v.m, v.k) || {}).id || '' : ''; if (!v.u) v.k = ''; v.mx = true;
      var m = rascunhos(), c = chR(v); m[c] = v; porRascunhos(m); S.fotos[c] = {}; q.fotos.forEach(function (f) { if (!f.blob) return; var u = URL.createObjectURL(f.blob); S.urls.push(u); S.fotos[c][f.campo] = { blob: f.blob, tamanho: f.tamanho, sha256: f.sha256, tipo: f.tipo, url: u }; });
      K.tirarDaFila(q); K.apagarItem(q.id); abrirMom(v.m, v.k, v.k ? '' : v.rk);
    }
    function linhaFila(q, emCurso) {
      var parado = q.estado === 'parado', saiu = !parado && (emCurso || !!q.tentou), acoes;
      var est = parado ? (q.erro || 'Não entrou') : emCurso ? 'A enviar…' : S.fora ? 'O servidor não dá registos de qualidade a esta conta. Fica no telemóvel' : !K.A.sessaoValida() ? 'À espera de entrares' : !K.online() ? 'À espera de rede' : q.entrou ? 'Registado · falta a fotografia' : (q.erro || 'Na fila');
      acoes = parado ? [q.ras ? ['lapis', 'Abrir e acertar', function () { reabrir(q); }] : ['atual', 'Tentar de novo', function () { q.estado = 'a-enviar'; q.erro = ''; K.guardarItem(q); K.drenar(true); }]]
        : [['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } K.drenar(true); }]];
      return { ic: 'ok', titulo: q.titulo, resumo: q.resumo, estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado || !saiu || (S.fora && !emCurso) };
    }

    // ── Ler um código: a câmara, quando o telemóvel sabe ler códigos; escrever, sempre ──
    function pararCamara() { var c = S.camara; S.camara = null; if (c) { clearInterval(c.t); if (c.s) c.s.getTracks().forEach(function (x) { x.stop(); }); } }
    /** fn(código) devolve true quando o código serviu: a folha fecha. */
    function lerCodigo(titulo, fn) {
      var inp, vd, nota, diz; pararCamara();
      function usa(t) { if (!String(t || '').trim()) return diz('Escreve o código.'); K.fecharFolha(); pararCamara(); fn(t); }
      K.folha({ titulo: titulo, b: true, foco: function () { return self.BarcodeDetector ? $('fx-t') : inp; }, depois: pararCamara, corpo: function (cc) {
        vd = el('video', 'qld-video'); vd.muted = true; vd.setAttribute('playsinline', ''); vd.hidden = true; cc.appendChild(vd); nota = el('p', 'mv-folha-txt', self.BarcodeDetector ? 'A abrir a câmara…' : 'Este telemóvel não lê códigos pela câmara. Escreve o número da peça.'); cc.appendChild(nota);
        inp = el('input', 'mv-in'); inp.id = 'qld-cod'; inp.type = 'text'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', 'Código da peça'); inp.placeholder = 'Número da peça'; inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') usa(inp.value); }); cc.appendChild(inp); diz = avisoFolha(cc);
      }, pe: function (p) { var w = el('div', 'mv-btns'); w.appendChild(btn('pri', 'Usar este código', 'qld-cod-ok', function () { usa(inp.value); })); p.appendChild(w); } });
      if (!self.BarcodeDetector || !navigator.mediaDevices) return;
      var c = S.camara = { t: 0, s: null };
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(function (s) {
        if (S.camara !== c) return s.getTracks().forEach(function (x) { x.stop(); });
        c.s = s; vd.srcObject = s; vd.hidden = false; vd.play().catch(function () { /* o telemóvel pede um toque */ }); nota.textContent = 'Aponta ao código da peça, ou escreve o número.';
        var det = new self.BarcodeDetector(), ocupado = false; c.t = setInterval(function () { if (ocupado || S.camara !== c) return; ocupado = true; det.detect(vd).then(function (l) { ocupado = false; if (l.length && l[0].rawValue && S.camara === c) usa(l[0].rawValue); }, function () { ocupado = false; }); }, 300);
      }).catch(function () { if (S.camara === c) nota.textContent = 'Não consegui abrir a câmara. Escreve o número da peça.'; });
    }
    /** O código de uma peça abre-a, na OP dela. */
    function abrirCodigo(t) {
      var X = M(), l = X ? R.procurar(X, t) : [];
      if (!l.length) return K.toast(Q.cod(t).slice(0, 40) + ': não está em nenhuma OP em fabrico', { ms: 6000 });
      function vai(x) { S.op = x.n; S.mp = false; K.abrir('v-qld-op'); abrirPeca(x.p); }
      if (l.length === 1) return vai(l[0]);
      K.folha({ titulo: l[0].p, sub: 'Está em mais do que uma OP', b: true, corpo: function (cc) { l.forEach(function (x) { var o = X.op(x.n), b = K.linhaOp('lista', nomeOp(o), obraCurta(o)); b.setAttribute('data-k', 'cod-' + x.n); b.addEventListener('click', function () { K.A.fecharFolhas(true); vai(x); }); cc.appendChild(b); }); } });
    }

    // ── A casca ──
    function viva(v) {
      if (!tem()) return false; if (v === 'v-qualidade') return true;
      var X = M(), o = S.op && X.op(); if (!o) return false;
      return v === 'v-qld-op' || (v === 'v-qld-peca' ? o.pecas.indexOf(S.p) >= 0 : v === 'v-qld-lista' ? !!X.atual(S.ld) : v === 'v-qld-reg' ? !!(S.d && S.r && X.atual(S.d)) : !!(S.m && S.m.op === S.op && X.atual(S.m.d)));
    }
    function corpoVista(sv) { var w = folhaDe(sv).w; semRede(w); corpoResumo(w); ler(false); }
    function desenhar(v) { S.sai = ''; VISTAS.forEach(function (o) { if (o !== v && $(o).firstChild) limpar($(o)); }); if (viva(v)) pintar(v, { 'v-qualidade': corpoVista, 'v-qld-op': corpoOp, 'v-qld-peca': corpoPeca, 'v-qld-lista': corpoLista, 'v-qld-reg': corpoReg, 'v-qld-mom': corpoMom }[v]); }
    function titulo(v) {
      if (VISTAS.indexOf(v) < 1 || !viva(v)) return '';
      var X = M(), o = X.op(); if (v === 'v-qld-op') return nomeOp(o) + (o.prod ? ' · ' + produto(o) : ''); if (v === 'v-qld-peca') return S.p; if (v === 'v-qld-lista') return X.atual(S.ld).nome; if (v === 'v-qld-reg') return X.def(S.d, S.r).nome;
      var x = ctx(); return x.m.rep ? (x.u ? x.u.rot : 'Juntar ' + (x.m.um || 'registo')) : x.d.mom.length > 1 ? x.m.t : X.rl(x.v.r);
    }
    function aoSair() { pararCamara(); S.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* já saiu */ } }); S = novo(); VISTAS.forEach(function (v) { if ($(v)) limpar($(v)); }); }
    function aoMudarRede() { if (K.online()) ler(true); redesenhar(true); }
    return { VISTAS: VISTAS, ROTULO: { 'v-qualidade': 'Qualidade', 'v-qld-op': 'OP', 'v-qld-peca': 'Peça', 'v-qld-lista': 'Lista', 'v-qld-reg': 'Registo', 'v-qld-mom': 'Voltar' }, TITULO: { 'v-qualidade': 'Registos de qualidade' }, titulo: titulo, viva: viva, desenhar: desenhar, ativo: ativo, tem: tem, qualidade: qualidade, aSaber: aSaber, ler: ler,
      desenharHoje: desenharHoje, cartaoHoje: cartaoHoje, linhaMais: linhaMais, redesenhar: function () { redesenhar(true); }, disponivel: tem, retido: function () { return false; }, processar: processar, aoResultado: aoResultado, linhaFila: linhaFila, tituloItem: function (q) { return q.titulo; }, apagarCopia: apagarCopia, aoSair: aoSair, aoMudarRede: aoMudarRede };
  }
  self.DoeMovelQldEcra = { criar: criar };
}());
