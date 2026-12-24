/* DOE · Telemóvel — o ecrã «As minhas ocorrências» (24 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-ocorrencias-datas.html,
   parte 1). A linha no fim do «+» de todos os perfis, a lista (`v-ocorrencias`: Minhas e, a quem o servidor as dá, Das obras ou Contigo) e a
   folha de uma. A lógica é a de ocorrencias.js (pura); a casca dá o kit (`K`), com as peças das folhas em `K.VA.pecas`. Nenhum estilo novo. Regras:
   - tudo o que vem do servidor entra por textContent; só se lê, nada se decide aqui;
   - a leitura é a pedido, ao abrir o ecrã; a cópia fica na localStorage, numa chave desta conta, e sai com a sessão;
   - as fotos lêem-se a pedido, com a folha aberta, e ficam só em memória. */
(function () {
  'use strict';
  var R = self.DoeMovelOcorrencias, D = self.DoeMovelDiario;
  if (!R || !D) return;
  var VISTA = 'v-ocorrencias', MS_RELER = 60 * 1000;

  function criar(K) {
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    function novo() { return { lendo: false, falha: null, lidoMs: 0, copia: null, seg: 'minhas', urls: {} }; }
    function hoje() { return K.hojeDia().dia; }

    // ── A cópia da conta ──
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
    function naVista() { return K.vista() === VISTA && K.A.vista() === VISTA; }

    // ── Leitura ──
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !K.online() || !K.A.sessaoValida()) return;
      if (!forcar && (S.falha || dados()) && Date.now() - S.lidoMs < MS_RELER) return;   // uma leitura falhada também espera: o redesenho não a repete sem fim
      var conta = K.contaId(), s0 = S, r;
      S.lendo = true;
      try { r = await R.ler(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta: esta leitura não é dela
      var d = r.ok ? R.fundir(r.data) : null;
      if (d) {
        S.copia = { contaId: conta, data: d }; S.falha = null; S.lidoMs = Date.now();
        var t = R.paraGuardar(conta, d); try { if (t) localStorage.setItem(R.LS, t); else lsApagar(); } catch (e) { lsApagar(); }
      } else {
        S.falha = R.falha(r); S.lidoMs = Date.now();
        if (S.falha.tipo === 'recusa') apagarCopia();
        if (S.falha.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: S.falha.texto, revogado: S.falha.revogado }); return; }
      }
      redesenhar();
    }

    // ── A linha no «+» ──
    function linhaMais(cc) {
      var b = K.linhaOp('lista', 'As minhas ocorrências', R.descMais(dados())); b.id = 'b-minhas-oc';
      b.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir(VISTA, false, true); }); cc.appendChild(b);
    }

    // ── A lista ──
    function cartao(id, titulo) {
      var s = el('section', 'mvb-cartao vld-sec'); s.id = id;
      if (titulo) { var h = el('div', 'mvb-cartao-h'); h.appendChild(el('h2', null, titulo)); s.appendChild(h); }
      return s;
    }
    function nada(s, id, texto) { var p = el('p', 'mv-nada vld-msg', texto); p.id = id; s.appendChild(p); }
    function tresLinhas(k, a, b, c, fn) {
      var x = bt('mvb-linha so-t vld-linha'), t = el('span', 'mvb-linha-t'); x.setAttribute('data-k', k);
      t.appendChild(el('b', 'mv-obra-n', a)); t.appendChild(el('small', null, b)); if (c) t.appendChild(el('small', null, c)); x.appendChild(t); x.appendChild(ic('chev')); x.addEventListener('click', fn); return x;
    }
    function linhaOc(o) { var l = R.linha(o, hoje()), b = tresLinhas('oc-' + o.id, l.titulo, l.estado, l.sub, function () { abrirOc(o.id); }); b.setAttribute('aria-haspopup', 'dialog'); return b; }
    function linhaPend(r) {
      var ob = K.obraDe(r.projectId), on = r.op ? r.op.rotulo : ob ? ob.nome : '';
      return tresLinhas('pend-' + r.id, String(r.texto || '').trim() || 'Sem descrição', r.parado ? 'Não entrou · toca para ver' : 'Por enviar · segue sozinha com rede', [on, R.quando(R.diaDoIso(r.capturadoEm || r.criadoEm), hoje())].filter(Boolean).join(' · '), function () { K.abrir('v-fila'); });
    }
    function lead(d) {
      var i = d ? R.idade(d, hoje()) : '';
      if (d && !K.online()) return 'Sem rede. É o que se sabia ' + i + '.';
      if (d && S.falha) return 'Não consegui ler agora. É o que se sabia ' + i + '.';
      return R.LEAD[S.seg];
    }
    function falhou(w) {
      var s = cartao('oc-erro'), b = bt('mvb-linha vld-linha'), si = el('span', 'mvb-selo ama'), t = el('span', 'mvb-linha-t'); b.setAttribute('data-k', 'tentar'); si.setAttribute('aria-hidden', 'true'); si.appendChild(ic('atual')); b.appendChild(si);
      t.appendChild(el('b', null, 'Não consegui ler. Toca para tentar')); b.appendChild(t); b.appendChild(ic('chev')); b.addEventListener('click', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez para veres as tuas ocorrências.'); return; } ler(true); redesenhar(); }); s.appendChild(b); w.appendChild(s);
    }
    function desenhar(v) {
      var sv = $(v); if (!sv || v !== VISTA) return;
      ler(false);
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null;
      limpar(sv); corpo(sv);
      var c = $('cab-t'); if (c && naVista()) c.textContent = R.titulo(dados());
      var x = k ? [].filter.call(sv.querySelectorAll('[data-k]'), function (y) { return y.getAttribute('data-k') === k; })[0] : null; if (x) K.A.focar(x);
    }
    function corpo(sv) {
      var d = dados(), w = el('div', 'vag mvb-sobe hd-corpo'), p, s, f = S.falha, pend = R.porEnviar(K.A.ocorrenciasPorEnviar().pend, d);
      if (d && d.vistas.indexOf(S.seg) < 0) S.seg = 'minhas';
      p = el('p', 'mv-lead', lead(d)); p.id = 'oc-lead'; p.tabIndex = -1; p.setAttribute('data-foco-inicial', ''); p.setAttribute('data-k', 'lead'); w.appendChild(p); sv.appendChild(w);
      if (d && f && K.online() && !S.lendo) falhou(w);
      if (d && d.vistas.length > 1) {
        var g = el('div', 'mv-segm'); g.id = 'oc-seg'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Quais');
        d.vistas.forEach(function (v) { var b = bt('', R.VISTA[v]); b.setAttribute('data-k', 'seg-' + v); b.setAttribute('aria-pressed', String(S.seg === v)); b.addEventListener('click', function () { S.seg = v; desenhar(VISTA); }); g.appendChild(b); });
        w.appendChild(g);
      }
      if (S.seg !== 'minhas') pend = [];
      if (!d) {
        if (pend.length) { s = cartao('oc-abertas', 'Por enviar'); pend.forEach(function (r) { s.appendChild(linhaPend(r)); }); w.appendChild(s); }
        if (S.lendo) { s = cartao('oc-lendo'); K.VA.pecas.esqueleto(s); w.appendChild(s); return; }
        if (f && (f.tipo === 'embreve' || f.tipo === 'recusa')) { s = cartao('oc-fora'); nada(s, 'oc-nada', f.texto); w.appendChild(s); return; }
        if (!K.online()) { s = cartao('oc-semrede'); nada(s, 'oc-nada', 'Sem rede não consigo ler as que já enviaste. Aparecem quando houver rede.'); w.appendChild(s); return; }
        falhou(w); return;
      }
      var l = R.separar(d, S.seg);
      if (!d.jaEnviou && d.vistas.length === 1 && !l.abertas.length && !l.fechadas.length && !pend.length) { s = cartao('oc-vazio'); nada(s, 'oc-nada', 'Ainda não enviaste nenhuma. Começa no «+».'); w.appendChild(s); return; }
      s = cartao('oc-abertas', 'Em aberto'); pend.forEach(function (r) { s.appendChild(linhaPend(r)); }); l.abertas.forEach(function (o) { s.appendChild(linhaOc(o)); });
      if (!pend.length && !l.abertas.length) nada(s, 'oc-nada', 'Nenhuma em aberto.');
      w.appendChild(s);
      if (l.fechadas.length) { s = cartao('oc-fechadas', 'Fechadas há pouco'); l.fechadas.forEach(function (o) { s.appendChild(linhaOc(o)); }); w.appendChild(s); }
      if (d.truncado) { p = el('p', 'mv-folha-txt', 'Há mais no computador: aqui só as mais recentes.'); p.id = 'oc-mais'; w.appendChild(p); }
    }

    // ── A folha de uma ocorrência ──
    /** O endereço local de uma foto, 'arquivada', 'rede' ou '' (não se conseguiu ler). */
    async function urlFoto(id, n) {
      var k = id + '|' + n, s0 = S; if (S.urls[k]) return S.urls[k];
      if (!K.online() || !K.A.sessaoValida()) return 'rede';
      var r = await R.urlFoto(K.deps(), id, n);
      if (!r.ok) { if (r.status === 410 && S === s0) S.urls[k] = 'arquivada'; return r.status === 410 ? 'arquivada' : r.rede ? 'rede' : ''; }
      try { var res = await fetch(r.data.url); if (!res.ok) return ''; var b = await res.blob(); if (S !== s0) return ''; S.urls[k] = URL.createObjectURL(b); return S.urls[k]; } catch (e) { return 'rede'; }
    }
    function fotos(cc, o) {
      if (!o.fotos.length) return;
      var g = el('div', 'mv-fotos'), nt = null, arq = 0; g.id = 'oc-fotos'; cc.appendChild(g);
      function diz(cel, t) { limpar(cel); cel.appendChild(el('span', 'mv-tf-mini mv-tf-foto', t)); }
      function arquivada(cel) { diz(cel, 'No arquivo da obra'); arq++; if (!nt) { nt = el('p', 'vld-nota'); nt.id = 'oc-foto-nota'; g.parentNode.insertBefore(nt, g.nextSibling); } nt.textContent = arq === 1 ? (o.fotos.length === 1 ? 'Esta foto já só se vê no computador.' : 'Uma das fotos já só se vê no computador.') : 'Estas fotos já só se veem no computador.'; }
      o.fotos.forEach(function (f, i) {
        var cel = el('div', 'mv-foto'); cel.setAttribute('data-foto', String(f.n)); g.appendChild(cel);
        if (f.estado === 'arquivo') { arquivada(cel); return; }
        if (f.estado === 'falta') { diz(cel, 'Ainda não chegou'); return; }
        diz(cel, 'A ler…');
        urlFoto(o.id, f.n).then(function (u) {
          if (!document.contains(cel)) return;   // a folha já é outra
          if (u === 'arquivada') { arquivada(cel); return; }
          if (!u || u === 'rede') { diz(cel, u ? 'Sem rede' : 'Não consegui ler'); return; }
          var im = el('img'); im.alt = 'Foto ' + (i + 1) + ' da ocorrência'; im.src = u; limpar(cel); cel.appendChild(im);
        });
      });
    }
    function abrirOc(id) {
      var d = dados(), o = d && d.ocorrencias.filter(function (x) { return x.id === id; })[0], h = hoje(); if (!o) return;
      var P = K.VA.pecas, sec = function (cc, t) { cc.appendChild(el('h3', 'vld-sec-h', t)); };
      K.folha({ titulo: 'Ocorrência ' + o.numero, sub: [R.onde(o), R.quando(R.diaDe(o), h)].filter(Boolean).join(' · '), b: true, alta: true,
        corpo: function (cc) {
          sec(cc, 'Em que ponto está'); P.campos(cc, R.ponto(o, h)).id = 'oc-ponto';
          sec(cc, 'O que foi decidido'); var x = R.decidido(o); if (x.length) P.campos(cc, x).id = 'oc-decidido'; else P.nota(cc, R.semDecisao(o), 'oc-sem-decisao');
          sec(cc, 'O que foi enviado'); fotos(cc, o); P.campos(cc, R.enviado(o, h, self.DOE_MOVEL_CLASSIF)).id = 'oc-enviado';
        },
        pe: function (pe) { var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', 'Fechar'); b.id = 'oc-fechar'; b.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(b); pe.appendChild(w); },
        depois: function () { return [].filter.call(document.querySelectorAll('#' + VISTA + ' [data-k]'), function (y) { return y.getAttribute('data-k') === 'oc-' + id; })[0] || $('oc-lead'); } });
    }

    function redesenhar() { if (naVista()) desenhar(VISTA); }
    function aoSair() { Object.keys(S.urls).forEach(function (k) { if (S.urls[k] !== 'arquivada') try { URL.revokeObjectURL(S.urls[k]); } catch (e) { /* nada */ } }); S = novo(); }
    return { VISTAS: [VISTA], ROTULO: { 'v-ocorrencias': 'Ocorrências' }, titulo: function () { return R.titulo(dados()); }, desenhar: desenhar, redesenhar: redesenhar, linhaMais: linhaMais, reler: function () { S.lidoMs = 0; redesenhar(); }, apagarCopia: apagarCopia, aoSair: aoSair };
  }
  self.DoeMovelOcorrenciasEcra = { criar: criar };
}());
