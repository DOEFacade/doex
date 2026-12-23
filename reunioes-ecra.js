/* DOE · Telemóvel — o ecrã das reuniões do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-comercial-v2.html): as linhas do Hoje (as do dia e as próximas) e as folhas de ver, marcar, mudar e
   cancelar. A lógica é a de reunioes.js (pura); comercial-ecra.js dá a ponte (`C`): a leitura, a ficha do orçamento e a folha do registo.
   Nenhum estilo novo (vld-, mvb-, mv-). Regras:
   - nada se dá por feito antes de o servidor aceitar: a linha diz «A guardar…» ou «A cancelar…», com Desfazer;
   - o que se escreveu e se desfez, ou foi recusado, volta à folha (o que segue na fila não: a folha seguinte abre em branco);
   - um formulário a meio só se fecha pela mão da pessoa. */
(function () {
  'use strict';
  var R = self.DoeMovelReunioes;
  if (!R) return;

  function criar(K, C) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    function novo() { return { aberta: '', visto: '', form: null, guardados: {} }; }   // guardados: o que se desfez, por reunião (ou proposta); o recusado lê-se da fila
    function hoje() { return K.hojeDia().dia; }
    function agora() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return z(d.getHours()) + ':' + z(d.getMinutes()); }
    function est(r) { return R.estado(r, K.fila(), K.contaId()); }
    function lista() { var d = C.doDia(); return (d && d.reunioes) || []; }
    function achar(id) { return lista().filter(function (r) { return r.id === id; })[0] || null; }
    function pode() { var d = C.dados(); return !!d && d.reunioesOk; }

    // ── As linhas ──
    function linha(r, e, fn, k) {
      var l = R.linha(r, hoje(), e), b = bt('mvb-linha vld-linha'), si = el('span', 'mvb-selo'), t = el('span', 'mvb-linha-t');
      b.setAttribute('data-reu', r.id); b.setAttribute('data-k', k || 'reu-' + r.id); b.setAttribute('aria-haspopup', 'dialog');
      si.setAttribute('aria-hidden', 'true'); si.appendChild(ic('cal')); b.appendChild(si); t.appendChild(el('b', null, l.titulo)); t.appendChild(el('small', l.alerta ? 'neg' : null, l.sub)); b.appendChild(t);
      if (l.pilula) b.appendChild(el('span', 'mvb-estado ' + l.corPilula, l.pilula));
      b.appendChild(ic('chev')); b.setAttribute('aria-label', ['Reunião', l.titulo, l.sub, l.pilula].filter(Boolean).join('. ')); b.addEventListener('click', fn); return b;
    }
    function linhaDe(r) { return linha(r, est(r), function () { abrir(r.id); }); }
    /** As linhas do dia, no Hoje: [{ id, titulo, sub, fn }]. Das que já passaram por registar, as `max` mais recentes. */
    function noDia(max) {
      var h = hoje(), a = agora(), l = R.doDia(lista(), h), antes = l.filter(function (r) { return r.data < h; }).slice(-max);
      return antes.concat(l.filter(function (r) { return r.data === h; })).map(function (r) { var x = R.linhaHoje(r, h, a), e = est(r); return { id: r.id, titulo: x.titulo, sub: (e === 'erro' ? 'não entrou · ' : (R.PILULA[e] ? R.PILULA[e] + ' · ' : '')) + x.sub, fn: function () { abrir(r.id); } }; });
    }
    /** «Próximas reuniões»: as primeiras `max` e, havendo mais, «Ver todas»; null sem nenhuma. */
    function proximas(max) {
      var l = R.aSeguir(lista(), hoje()), novas = R.aMarcar(K.fila(), K.contaId()); if (!l.length && !novas.length) return null;
      var s = C.cartao('com-reunioes', 'Próximas reuniões');
      if (l.length > max) { var v = bt('mvb-cartao-lk', 'Ver todas (' + l.length + ')'); v.id = 'b-reu-todas'; v.setAttribute('data-k', v.id); v.setAttribute('aria-haspopup', 'dialog'); v.addEventListener('click', abrirTodas); s.querySelector('.mvb-cartao-h').appendChild(v); }
      novas.forEach(function (r) { s.appendChild(linha(r, 'marcar', function () { K.toast('Ainda está a guardar: abre-se quando o servidor aceitar.'); })); });
      l.slice(0, max).forEach(function (r) { s.appendChild(linhaDe(r)); });
      return s;
    }
    function abrirTodas() {
      var f = K.folha({ b: true, alta: true, titulo: 'Próximas reuniões', corpo: function (cc) { R.aSeguir(lista(), hoje()).forEach(function (r) { cc.appendChild(linhaDe(r)); }); }, depois: function () { return $('b-reu-todas') || $('h-hola'); } });
      if (f) f.setAttribute('data-dono', 'com-reu-todas');
    }

    // ── A folha de uma reunião ──
    function dono(d) { var f = $('folha-casca'); return !!f && f.open && f.getAttribute('data-dono') === d; }
    function volta(id) { return function () { return $('b-com-re-' + id) || C.ORC.volta('data-reu', id)(); }; }
    function eu() { var d = C.dados(); return d ? d.eu.id : ''; }
    function aspeto(r) { return JSON.stringify([r, est(r), pode(), hoje(), R.passou(r, hoje(), agora())]); }
    function corpoReuniao(cc, r) {
      var e = est(r), q = R.doItem(r, K.fila(), K.contaId());
      if (e === 'erro') cc.appendChild(VA.pecas.faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'Não entrou'));
      VA.pecas.campos(cc, [['Com', r.com || '—'], ['Local', r.local || 'por definir'], ['Vai contigo', R.outros(r, eu()).join(', ') || 'ninguém']]).id = 'reu-campos';
      var x = r.prop && (C.achar(r.prop.id) || r.prop), p = x && self.DoeMovelOrcamentos.pessoa(x);
      if (p) { cc.appendChild(C.ORC.rotulo('Contacto')); cc.appendChild(C.ORC.linhaPessoa(p, 'r')); }
      var ns = [];
      if (R.PILULA[e]) ns.push(R.PILULA[e] + ' Quando o servidor aceitar, podes voltar a mexer.');
      else {
        if (!pode()) ns.push(C.dados().soLeitura ? 'A tua conta é só de leitura.' : 'Por agora, trata desta reunião no computador.');
        else if (!r.pode) ns.push('Só quem marcou a reunião, ou um gestor, a pode mudar ou cancelar.');
        if (pode() && !r.prop) ns.push('Não sei de que proposta é: regista o que se decidiu no computador, ou na proposta.');
      }
      ns.forEach(function (n, i) { var p = el('p', 'mv-folha-txt', n); p.id = 'reu-txt' + (i || ''); cc.appendChild(p); });
    }
    function peReuniao(pe, r) {
      var w = el('div', 'mvb-pilha'), e = est(r), l = [];
      if (pode() && !R.PILULA[e]) {
        var reg = r.prop ? ['b-reu-registar', 'Registar o que se decidiu', function () { C.abrirNota(C.achar(r.prop.id) || r.prop, { reuniao: r }); }] : null, mud = r.pode ? ['b-reu-mudar', 'Mudar dia, hora ou local', function () { abrirForm('mudar', r); }] : null;
        l = [reg, mud].filter(Boolean); if (r.pode) l.push(['b-reu-cancelar', 'Cancelar reunião', function () { abrirCancelar(r); }]);
      }
      if (!l.length) l = [['b-reu-fechar', 'Fechar', function () { K.fecharFolha(); }]];
      l.forEach(function (o, i) { var b = bt('mvb-btn' + (!i && o[0] !== 'b-reu-fechar' && o[0] !== 'b-reu-cancelar' ? ' pri' : ''), o[1]); b.id = o[0]; b.addEventListener('click', o[2]); w.appendChild(b); });
      pe.appendChild(w);
    }
    function abrir(id) {
      var r = achar(id); if (!r) { K.toast('Esta reunião já não está marcada.'); return; }
      S.aberta = id; S.visto = aspeto(r);
      var f = K.folha({ b: true, titulo: 'Reunião · ' + r.obra, sub: R.quando(r, hoje()),
        corpo: function (cc) { corpoReuniao(cc, r); }, pe: function (pe) { peReuniao(pe, r); }, depois: volta(id) });
      if (f) f.setAttribute('data-dono', 'com-reu:' + id);
    }
    /** A folha de uma reunião acompanha a leitura; um formulário a meio não se toca. */
    function redesenhar() {
      if (!S.aberta || !dono('com-reu:' + S.aberta)) return;
      var r = achar(S.aberta);
      if (!r) { K.fecharFolha(); K.toast(C.doDia() ? 'Esta reunião já não está por tratar: foi cancelada ou registada.' : 'O dia mudou: vê outra vez as reuniões.'); return; }
      if (aspeto(r) === S.visto) return;
      S.visto = aspeto(r);
      var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, foco = ae && (pe.contains(ae) || c.contains(ae)) ? ae.id : '';
      limpar(c); corpoReuniao(c, r); limpar(pe); peReuniao(pe, r);
      if (foco) K.A.focar($(foco) || $('fx-t'));
    }

    // ── Marcar e mudar: dia, hora, local e participantes ──
    /** x: a proposta (marcar) ou a reunião (mudar); o: { f: o que já estava escrito }. «Voltar» vai para a ficha de onde é. */
    function abrirForm(accao, x, o) {
      o = o || {};
      var ini = accao === 'mudar' ? R.deReuniao(x) : R.vazio(), g = o.f || S.guardados[accao + x.id] || R.recusado(accao, x, K.fila(), K.contaId());
      S.aberta = ''; S.form = { accao: accao, x: x, ini: ini, f: g ? JSON.parse(JSON.stringify(g)) : JSON.parse(JSON.stringify(ini)), volta: accao === 'mudar' ? function () { if (achar(x.id)) abrir(x.id); else K.fecharFolha(); } : function () { if (C.achar(x.id)) C.ORC.abrirFicha(x.id); else K.fecharFolha(); } };
      mostrarForm();
    }
    function campo(cc, id, rotulo, tipo, val, ao) {
      var lb = el('label', 'mv-lh', rotulo), i = el('input', 'mv-in'), er = el('p', 'mv-erro vld-erro', '');
      lb.htmlFor = i.id = id; i.type = tipo; i.value = val; er.id = id + '-erro'; er.setAttribute('role', 'alert'); er.hidden = true; i.setAttribute('aria-describedby', er.id);
      i.addEventListener('input', function () { ao(i.value); }); i.addEventListener('change', function () { ao(i.value); });
      cc.appendChild(lb); cc.appendChild(i); cc.appendChild(er); return i;
    }
    function mostrarForm() {
      var n = S.form; if (!n) return;
      var mudar = n.accao === 'mudar', f = K.folha({ b: true, alta: true, titulo: mudar ? 'Mudar reunião' : 'Marcar reunião', sub: R.titulo(n.x),
        corpo: function (cc) {
          campo(cc, 'c-reu-dia', 'Dia', 'date', n.f.data, function (v) { n.f.data = v; diz(); }).min = hoje();
          campo(cc, 'c-reu-hora', 'Hora', 'time', n.f.hora, function (v) { n.f.hora = v; diz(); });
          var l = campo(cc, 'c-reu-local', 'Local', 'text', n.f.local, function (v) { n.f.local = v; diz(); }); l.maxLength = R.LOCAL_MAX; l.placeholder = 'Opcional';
          if (colegas().length) { var h = C.ORC.rotulo('Quem vai contigo'), g = el('div', 'mv-chips envolve'); h.id = 'reu-p-t'; g.id = 'reu-p'; g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'reu-p-t'); cc.appendChild(h); cc.appendChild(g); }
          var ep = el('p', 'mv-erro vld-erro', ''); ep.id = 'reu-p-erro'; ep.setAttribute('role', 'alert'); ep.hidden = true; cc.appendChild(ep);
          var p = el('p', 'mv-folha-txt', ''); p.id = 'reu-form-txt'; cc.appendChild(p);
        },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', ''), v = bt('mvb-btn', 'Voltar'); b.id = 'b-reu-guardar'; v.id = 'b-reu-voltar';
          b.addEventListener('click', guardar); v.addEventListener('click', function () { if (porGuardar()) perguntarSair(); else sair(); }); w.appendChild(b); w.appendChild(v); pe.appendChild(w);
        },
        foco: function () { return $('fx-t'); }, depois: volta(n.x.id), segura: function () { if (!porGuardar()) return false; perguntarSair(); return true; } });
      if (f) f.setAttribute('data-dono', 'com-reu-form');
      pessoas(); diz();
    }
    /** Os colegas do Comercial e quem já lá estava (sem a própria pessoa nem quem a marcou): um toque põe e tira. */
    function colegas() { var n = S.form, d = C.dados(); return R.colegas(d ? d.gente : [], n.f).filter(function (p) { return p.id !== eu() && (n.accao !== 'mudar' || p.nome !== n.x.marcadaPor); }); }
    function pessoas() {
      var n = S.form, g = $('reu-p'); if (!n || !g) return;
      colegas().forEach(function (p) {
        var b = bt('mv-chip', p.nome), tem = function () { return n.f.participantes.some(function (y) { return y.id === p.id; }); }; b.setAttribute('data-p', p.id); b.setAttribute('aria-pressed', String(tem()));
        b.addEventListener('click', function () { n.f.participantes = tem() ? n.f.participantes.filter(function (y) { return y.id !== p.id; }) : n.f.participantes.concat({ id: p.id, nome: p.nome }); b.setAttribute('aria-pressed', String(tem())); diz(); }); g.appendChild(b);
      });
    }
    function diz() {
      var n = S.form; if (!n || !$('b-reu-guardar')) return;
      $('reu-form-txt').textContent = R.oQueAcontece(n.f, n.accao === 'mudar' ? n.x : null, eu()); $('b-reu-guardar').textContent = R.botao(n.f, hoje(), n.accao === 'mudar');
      if (n.tentou) mostrarErros();
    }
    /** Os erros à vista, e o primeiro campo com um (ou null). */
    function mostrarErros() {
      var e = R.erros(S.form.f, hoje()), primeiro = null;
      [['data', 'c-reu-dia'], ['hora', 'c-reu-hora'], ['local', 'c-reu-local'], ['participantes', 'reu-p']].forEach(function (o) { var p = $(o[1] + '-erro'); if (p) { p.textContent = e[o[0]]; p.hidden = !e[o[0]]; } if (e[o[0]] && !primeiro) primeiro = $(o[1]); });
      return primeiro;
    }
    function porGuardar() { var n = S.form; return !!n && !R.iguais(n.f, n.ini); }
    function sair() { var n = S.form; S.form = null; if (n && n.volta) n.volta(); else K.fecharFolha(); }
    function guardar() {
      var n = S.form; if (!n) return;
      n.tentou = true; var i = mostrarErros(); if (i) { (i.id === 'reu-p' ? i.firstChild : i).focus(); return; }
      if (n.accao === 'mudar' && R.iguais(n.f, n.ini)) { K.toast('Nada mudou nesta reunião.'); return; }
      if (n.accao === 'mudar' && R.PILULA[est(n.x)]) { K.toast('Esta reunião ainda está a ser guardada. Espera que siga.'); return; }
      var s0 = S, k = n.accao + n.x.id; S.form = null; delete S.guardados[k]; K.fecharFolha(); mandar(n.accao, n.x, n.f, function () { s0.guardados[k] = n.f; });
    }
    function mandar(accao, x, f, aoDesfazer) { VA.comando({ tipo: 'reuniao', accao: accao, item: Object.assign(R.itemDe(accao, x), { nome: f ? R.quando(f, hoje()) : '' }), f: f || null }, R.feito(accao), aoDesfazer); }
    function perguntarSair() {
      var f = K.folha({ b: true, titulo: 'Sair sem guardar?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se o que escreveste sobre a reunião.')); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), c = bt('mvb-btn pri', 'Continuar'), s = bt('mvb-btn', 'Sair sem guardar'); c.id = 'b-reu-continuar'; s.id = 'b-reu-sair';
          c.addEventListener('click', mostrarForm); s.addEventListener('click', function () { var n = S.form; S.form = null; if (n) delete S.guardados[n.accao + n.x.id]; K.fecharFolha(); }); w.appendChild(c); w.appendChild(s); pe.appendChild(w);
        } });
      if (f) f.setAttribute('data-dono', 'com-reu-sair');
    }

    // ── Cancelar: pergunta primeiro ──
    function abrirCancelar(r) {
      S.aberta = '';
      var f = K.folha({ b: true, titulo: 'Cancelar a reunião?', sub: R.titulo(r) + ' · ' + R.quando(r, hoje()), corpo: function (cc) { var p = el('p', 'mv-folha-txt', R.oQueCancela(r, eu())); p.id = 'reu-cancelar-txt'; cc.appendChild(p); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', 'Cancelar reunião'), v = bt('mvb-btn', 'Manter reunião'); b.id = 'b-reu-sim'; v.id = 'b-reu-manter';
          b.addEventListener('click', function () { if (R.PILULA[est(r)]) { K.toast('Esta reunião ainda está a ser guardada. Espera que siga.'); return; } K.fecharFolha(); mandar('cancelar', r, null); }); v.addEventListener('click', function () { abrir(r.id); }); w.appendChild(b); w.appendChild(v); pe.appendChild(w);
        }, depois: volta(r.id) });
      if (f) f.setAttribute('data-dono', 'com-reu-cancelar');
    }

    // ── O que o servidor disse (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      if (res.estado === 'entregue') { if (data && data.comercial) R.marcar(data.comercial, q); K.toast(R.entregue(q, hoje()), { ms: 6000 }); }
      else if (res.estado === 'parar') K.toast(q.campos.obra + ': ' + (q.erro || 'a reunião não entrou'), { ms: 6000 });
    }
    /** «Ver» uma reunião recusada: volta à folha com o que se tinha escrito, sobre a reunião de agora. */
    function verDaFila(q) {
      var c = q.campos; K.irHoje(); if (!C.dados()) return;
      var f = R.deCampos(c);
      if (c.accao === 'marcar') { if (pode()) abrirForm('marcar', C.achar(c.orcId + '|' + c.propId) || c.prop, { f: f }); return; }
      var r = achar(c.id); if (!r) { K.toast('Esta reunião já não está marcada. Podes apagar isto em «Por enviar».'); return; }
      if (c.accao === 'mudar' && r.pode && pode()) abrirForm('mudar', r, { f: f }); else abrir(r.id);
    }
    /** Todas as que há para tratar, para a Agenda (visitas-ecra.js): [{ r, est, nova }]. */
    function todas() { return lista().map(function (r) { return { r: r, est: est(r) }; }).concat(R.aMarcar(K.fila(), K.contaId()).map(function (r) { return { r: r, est: 'marcar', nova: true }; })); }
    var api = { todas: todas, pode: pode, noDia: noDia, proximas: proximas, abrir: abrir, abrirForm: abrirForm, redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S = novo(); } };
    VA.ligar('reuniao', api);
    return api;
  }
  self.DoeMovelReunioesEcra = { criar: criar };
}());
