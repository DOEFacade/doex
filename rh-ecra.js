/* DOE · Telemóvel — o ecrã do perfil do RH (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html, «RH»).
   O Hoje (o topo diz a próxima ação; os cartões «Por confirmar», «Ausentes hoje» e «Férias paradas»), o separador «Ausências»
   (hoje e a semana) e a folha «Avisar a chefia». A lógica é a de rh.js (pura); a casca dá o kit (`K`), com as peças do herói em
   `K.hd`, e «Por validar» (validar-ecra.js, `K.VA`) dá a leitura, a fila e o Desfazer: aqui não há leitura nem fila próprias.
   Nenhum estilo novo: as classes são as de «Por validar» (vld-) e as da casca (mvb-, mv-). Regras:
   - tudo o que vem do servidor entra por textContent;
   - quem é do RH decide-o o servidor (só a esses manda o campo `rh`); sem ele, nada disto aparece;
   - avisar pede confirmação (a folha diz a quem vai e o que acontece) e tem Desfazer: com o aviso à vista nada sai;
   - sem rede não se sabe quem está ausente (não fica escrito no telemóvel) e diz-se. */
(function () {
  'use strict';
  var R = self.DoeMovelRh, V = self.DoeMovelVal;
  if (!R || !V) return;
  var NO_HOJE = 3;   // os ausentes que o Hoje mostra (protótipo)

  function criar(K) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = { seg: 'hoje', aberta: '' };
    var VISTAS = ['v-ausencias'];

    function dados() { return VA.rh(); }
    /** A conta é do RH: o servidor mandou-lhe o campo `rh` (uma cópia desta conta basta, sem rede). */
    function ativo() { return !!dados(); }
    function hoje() { return K.hojeDia().dia; }
    /** Os ausentes só valem no dia em que foram lidos: uma leitura de ontem não se mostra como «hoje». */
    function doDia(d) { return !!d && d.hoje === hoje(); }
    function ausentesDe(d) { return doDia(d) ? d.ausentes : null; }
    function est(p) { return R.estado(dados(), p, K.fila(), K.contaId(), hoje()); }
    function achar(id) { var d = dados(); return d ? d.paradas.filter(function (p) { return p.id === id; })[0] || null : null; }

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
    function selo(cor, nome) { var s = el('span', 'mvb-selo ' + cor); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(nome)); return s; }
    function linhaAusente(a) {
      var l = el('div', 'mvb-linha'), t = el('span', 'mvb-linha-t'); l.setAttribute('data-aus', a.id); l.appendChild(selo('', 'cal'));
      t.appendChild(el('b', null, a.nome)); t.appendChild(el('small', null, R.subAusente(a, hoje()))); l.appendChild(t);
      return l;
    }
    /** Os ausentes não se sabem (a cópia do telemóvel não os guarda): a ler, ou o porquê. */
    function semAusentes(s, noSeparador) {
      if (VA.lendo()) { VA.pecas.esqueleto(s); return; }
      s.appendChild(el('p', 'mv-nada vld-msg', K.online() ? (VA.erro() || 'Não consegui ler quem está ausente. ' + (noSeparador ? 'Para tentar outra vez, volta ao Hoje e toca na data.' : 'Toca na data para tentar outra vez.')) : 'Quem está ausente aparece quando houver rede.'));
    }

    // ── O Hoje ──
    function desenharHoje(v) {
      var d = dados(), itens = VA.itens(), t = R.topo({ itens: itens, estados: d.paradas.map(est), certo: VA.certo() });
      var h = K.hd.heroi(v, {});
      if (t) { var h1 = h.querySelector('#h-hola'); limpar(h1); if (t.antes) h1.appendChild(document.createTextNode(t.antes)); if (t.em) h1.appendChild(el('em', null, t.em)); if (t.depois) h1.appendChild(document.createTextNode(t.depois)); }
      h.appendChild(K.hd.numero(R.numero(doDia(d) ? d : null)));
      var w0 = el('div', 'mvb-acoes hd-acoes'), acao = function (k, nome, rot, fn, ponto) {
        var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(nome)); if (ponto) sp.appendChild(el('i'));
        b.appendChild(sp); b.appendChild(document.createTextNode(rot)); b.setAttribute('data-k', 'ac-' + k); b.setAttribute('data-reg', k);
        if (ponto) b.setAttribute('aria-label', rot + ', ' + itens.length + ' à espera');
        b.addEventListener('click', fn); w0.appendChild(b);
      };
      acao('ausencias', 'cal', 'Ver ausências', K.irAusencias);
      acao('confirmar', 'ok', 'Confirmar', function () { if (VA.itens().length) VA.abrirPrimeiro(); else K.toast(VA.certo() ? 'Nada por confirmar: está tudo em dia.' : 'Ainda não sei o que está por confirmar.'); }, itens.length > 0);
      var crit = VA.temCriticos();   // quem é do RH e aprova o nível 3 dos mapas não perde os Críticos
      if (crit) acao('criticos', 'critico', 'Críticos', function () { VA.abrirCriticos(); });
      if (K.hd.ocorrencia()) acao('ocorrencia', 'alerta', 'Ocorrência', function () { K.abrir('v-registo'); });
      h.appendChild(w0);
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true);
      w.appendChild(VA.seccao(0, { titulo: 'Por confirmar', nada: 'Nada por confirmar: está tudo em dia.' }));
      w.appendChild(cartaoAusentes(d));
      w.appendChild(cartaoParadas(d));
      if (crit) w.appendChild(VA.seccaoCriticos());
    }
    function cartaoAusentes(d) {
      var au = ausentesDe(d), s = cartao('rh-aus', 'Ausentes hoje', au ? d.nHoje || 0 : 0);
      if (!au) { semAusentes(s); return s; }
      if (!au.hoje.length) { calmo(s, 'rh-aus-nada', 'Ninguém ausente hoje.'); return s; }
      au.hoje.slice(0, NO_HOJE).forEach(function (a) { s.appendChild(linhaAusente(a)); });
      if (d.nHoje > NO_HOJE) {
        var b = bt('mvb-linha vld-crit-todos'); b.id = 'b-rh-aus'; b.setAttribute('data-k', 'rh-aus'); b.appendChild(el('span', 'mvb-linha-t', 'Ver os ' + d.nHoje + ' ausentes')); b.appendChild(ic('chev'));
        b.addEventListener('click', function () { S.seg = 'hoje'; K.irAusencias(); }); s.appendChild(b);
      }
      return s;
    }
    function cartaoParadas(d) {
      var s = cartao('rh-par', 'Férias paradas', d.nParadas);
      if (!d.paradas.length) { calmo(s, 'rh-par-nada', 'Nenhuma parada: as chefias estão em dia.'); return s; }
      d.paradas.forEach(function (p) {
        var e = est(p), x = R.linha(p, e), b = x.abre ? bt('mvb-linha vld-linha') : el('div', 'mvb-linha'), t = el('span', 'mvb-linha-t');
        b.setAttribute('data-parada', p.id); b.setAttribute('data-est', e); b.appendChild(selo(x.cor, 'cal'));
        t.appendChild(el('b', null, x.titulo)); t.appendChild(el('small', e === 'erro' ? 'neg' : (x.alerta ? 'vld-alerta' : null), x.sub)); b.appendChild(t);
        if (x.pilula) b.appendChild(el('span', 'mvb-estado ' + (x.cor === 'neg' ? 'ama' : x.cor), x.pilula));
        if (x.abre) {
          b.setAttribute('data-k', 'rh-p-' + p.id); b.setAttribute('aria-haspopup', 'dialog'); b.appendChild(ic('chev'));
          b.setAttribute('aria-label', [x.titulo, x.sub, x.pilula || 'Ver'].join('. '));
          b.addEventListener('click', function () { abrirAviso(p.id); });
        }
        s.appendChild(b);
      });
      if (d.nParadas > d.paradas.length) VA.pecas.nota(s, 'Há mais no computador: aqui só as primeiras.');
      VA.pecas.nota(s, d.comandos ? 'Quem decide é a chefia. «Avisar a chefia» manda-lhe o aviso.' : 'Quem decide é a chefia.');
      return s;
    }

    // ── O separador «Ausências» ──
    function desenhar(v) {
      if (v !== 'v-ausencias') return;
      var sv = $('v-ausencias'); if (!sv) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null, d = dados();
      limpar(sv);
      var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', 'Ausências'); h1.id = 'rh-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab);
      sv.appendChild(el('p', 'mv-lead', 'quem não está'));
      var s = cartao('rh-lista', ''); s.setAttribute('aria-label', 'Quem está ausente'); sv.appendChild(s);
      var l = el('div', 'mvb-linha so-t'), t = el('span', 'mvb-linha-t'), g = el('div', 'mv-segm'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Que dias');
      [['hoje', 'Hoje'], ['semana', R.rotuloSemana(doDia(d) ? d : null)]].forEach(function (o) {
        var b = bt('', o[1]); b.setAttribute('aria-pressed', String(S.seg === o[0])); b.setAttribute('data-k', 'rh-seg-' + o[0]);
        b.addEventListener('click', function () { S.seg = o[0]; desenhar('v-ausencias'); }); g.appendChild(b);
      });
      t.appendChild(g); l.appendChild(t); s.appendChild(l);
      var au = ausentesDe(d);
      if (!au) semAusentes(s, true);
      else {
        var ls = au[S.seg];
        if (!ls.length) calmo(s, 'rh-lista-nada', S.seg === 'hoje' ? 'Ninguém ausente hoje.' : 'Ninguém ausente nessa semana.');
        ls.forEach(function (a) { s.appendChild(linhaAusente(a)); });
        if (S.seg === 'hoje' && d.nHoje > ls.length) VA.pecas.nota(s, 'Há mais no computador: aqui só os primeiros.');
      }
      VA.pecas.nota(sv, 'Fichas e assiduidade: no computador.');
      if (k) { var x = sv.querySelector('[data-k="' + k + '"]'); if (x) K.A.focar(x); }
    }

    // ── A folha «Avisar a chefia» ──
    function folhaAberta() { var f = $('folha-casca'); return f && f.open && f.getAttribute('data-dono') === 'rh-avisar:' + S.aberta ? f : null; }
    function corpoAviso(cc, p, e) {
      if (e === 'erro') { var q = K.fila().filter(function (x) { return x.tipo === 'val' && x.registoId === 'a-' + p.id && x.estado === 'parado'; })[0]; cc.appendChild(VA.pecas.faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'Não entrou')); }
      var pares = [['Pedido de', p.nome], ['Datas', p.rotulo + ' · ' + V.intervalo(p.inicio, p.fim)], ['Parado na chefia', 'há ' + R.dias(p.dias)], [e === 'falar' ? 'Chefia' : 'Aviso para', p.chefia.nome]];
      if (p.avisadaEm) pares.push(['Último aviso', K.textoDiaMes(p.avisadaEm)]);
      VA.pecas.campos(cc, pares).id = 'rh-av-campos';
      var t = el('p', 'mv-folha-txt', e === 'falar' ? p.chefia.nome + ' não entra na aplicação: o aviso não lhe chegava. Fala com ' + p.chefia.nome + '.' : (e === 'ler' ? (dados().porInstalar ? 'Avisar a chefia pelo telemóvel ainda não está instalado no servidor: por agora, fala com ' + p.chefia.nome + '.' : 'Não consegui confirmar agora se o aviso pode sair. Tenta daqui a pouco, ou fala com ' + p.chefia.nome + '.') : R.oQueAcontece(p)));
      t.id = 'rh-av-txt'; cc.appendChild(t);
      if (p.chefia.ausenteHoje) VA.pecas.nota(cc, p.chefia.nome + ' está ausente hoje: pode só ver o aviso quando voltar.', 'rh-av-ausente');
    }
    function peAviso(pe, p, e) {
      var w = el('div', 'mvb-pilha'), b;
      if (e === 'avisar' || e === 'erro') {
        b = bt('mvb-btn pri', R.TITULO); b.id = 'b-rh-avisar';
        b.addEventListener('click', function () {
          var y = achar(p.id), ey = y && est(y); S.aberta = ''; K.fecharFolha();
          if (!y || (ey !== 'avisar' && ey !== 'erro')) { K.toast(ey === 'avisada' || ey === 'enviar' ? 'A chefia já foi avisada hoje.' : 'Este pedido já não está parado na chefia.'); return; }
          VA.comando({ tipo: 'avisar', item: y }, R.feito(y));
        });
        w.appendChild(b);
      } else if (e === 'falar' && p.chefia.tel.replace(/[^+0-9]/g, '')) {
        b = el('a', 'mvb-btn pri', 'Ligar a ' + p.chefia.nome); b.id = 'b-rh-ligar'; b.href = 'tel:' + p.chefia.tel.replace(/[^+0-9]/g, ''); w.appendChild(b);
      }
      var n = bt('mvb-btn', b ? 'Agora não' : 'Fechar'); n.id = 'b-rh-nao'; n.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(n);
      pe.appendChild(w);
    }
    function abrirAviso(id) {
      var p = achar(id), e = p && est(p);
      if (!p) { K.toast('Este pedido já não está parado na chefia.'); return; }
      S.aberta = id;
      var d = K.folha({ b: true, titulo: e === 'falar' ? 'Falar com a chefia' : R.TITULO, sub: p.rotulo + ' · ' + V.intervalo(p.inicio, p.fim) + ' · ' + p.nome,
        corpo: function (cc) { corpoAviso(cc, p, e); }, pe: function (pe) { peAviso(pe, p, e); },
        depois: function () { return document.querySelector('#v-hoje [data-k="rh-p-' + id + '"]') || $('h-hola'); } });
      if (d) d.setAttribute('data-dono', 'rh-avisar:' + id);
    }
    /** A folha aberta acompanha a leitura: se o pedido já não está parado (ou já foi avisado), fecha e diz porquê. */
    function redesenharFolha() {
      if (!folhaAberta()) return;
      var p = achar(S.aberta), e = p && est(p);
      if (!p || e === 'avisada' || e === 'enviar') { K.fecharFolha(); K.toast(p ? 'A chefia já foi avisada hoje.' : 'Este pedido já não está parado na chefia.'); return; }
      var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, foco = ae && pe.contains(ae) ? ae.id : '';
      limpar(c); corpoAviso(c, p, e); limpar(pe); peAviso(pe, p, e);
      if (foco && $(foco)) K.A.focar($(foco));
    }
    function redesenhar() { if (K.vista() === 'v-ausencias' && K.A.vista() === 'v-ausencias') desenhar('v-ausencias'); redesenharFolha(); }

    // ── O que o servidor disse a um «Avisar a chefia» (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      if (res.estado === 'entregue') {
        var r = q.resposta || {};
        if (data && data.rh) R.marcarAvisada(data.rh, q.campos.id, r.avisadaEm);
        K.toast(R.entregue(q), { ms: 6000 });
      } else if (res.estado === 'parar') K.toast(q.nome + ': ' + (q.erro || 'não entrou'), { ms: 6000 });
    }
    function verDaFila(q) { K.irHoje(); if (achar(q.campos.id)) abrirAviso(q.campos.id); else K.toast('Este pedido já não está parado na chefia.'); }

    var api = { VISTAS: VISTAS, ROTULO: { 'v-ausencias': 'Ausências' }, TITULO: { 'v-ausencias': 'Ausências' }, ativo: ativo, desenharHoje: desenharHoje, desenhar: desenhar, abrirAviso: abrirAviso,
      redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S.seg = 'hoje'; S.aberta = ''; } };
    VA.ligarRh(api);
    return api;
  }
  self.DoeMovelRhEcra = { criar: criar };
}());
