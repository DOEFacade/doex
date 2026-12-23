/* DOE · Telemóvel — o ecrã da Agenda do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: comercial-relatorio-agenda/movel): o separador
   «Agenda» (as feitas do ano por área, o mês e a lista), as linhas do Hoje, e as folhas de ver, marcar, mudar, registar e anular uma
   visita. A lógica é a de visitas.js (pura); comercial-ecra.js dá a ponte (`C`). As peças são as da casca (vld-, mvb-, mv-); `vag-` só para o
   calendário e a cor das áreas. Regras:
   - nada se dá por feito antes de o servidor aceitar: a linha diz «A guardar…» ou «A anular…», com Desfazer;
   - o que se escreveu e se desfez, ou foi recusado, volta à folha; um formulário a meio só se fecha pela mão da pessoa. */
(function () {
  'use strict';
  var R = self.DoeMovelVisitas, RE = self.DoeMovelReunioes;
  if (!R || !RE) return;
  var VISTA = 'v-agenda', SEGUINTES = 3, POR_MES = 12, COR = { CONSTRUTOR: 'con', ARQUITETO: 'arq', PROMOTOR: 'pro', FORMACAO: 'for' };

  function criar(K, C) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    function novo() { return { aberta: '', visto: '', form: null, guardados: {}, cal: null, mais: {} }; }   // guardados: o que se desfez, por visita ('' = a marcar)
    function hoje() { return K.hojeDia().dia; }
    function eu() { var d = C.dados(); return d ? d.eu : { id: '', nome: '' }; }
    function ha() { var d = C.dados(); return !!d && d.visitasOk; }
    function pode() { return ha() && C.podeAnotar(); }
    function lidas() { var d = C.dados(); return ha() ? d.visitas : null; }
    function todas() { return (lidas() || []).concat(R.aMarcar(K.fila(), K.contaId())); }
    function achar(id) { return (lidas() || []).filter(function (v) { return v.id === id; })[0] || null; }
    function est(v) { return R.estado(v, K.fila(), K.contaId()); }
    function ocupada(v) { return !!R.PILULA[est(v)]; }
    function copiar(f) { return JSON.parse(JSON.stringify(f)); }
    function cal() { if (!S.cal) { var h = hoje(); S.cal = { ano: +h.slice(0, 4), mes: +h.slice(5, 7) - 1, dia: h, area: '', vista: 'mes' }; } return S.cal; }

    // ── As linhas ──
    function ponto(a) { var i = el('i', 'vag-p' + (a ? ' ' + COR[a] : '')); i.setAttribute('aria-hidden', 'true'); return i; }
    function linhaNo(a, l, k, fn) {
      var b = bt('mvb-linha so-t vld-linha'), t = el('span', 'mvb-linha-t'), n = el('b'); b.setAttribute('data-k', k); b.setAttribute('aria-haspopup', 'dialog');
      n.appendChild(ponto(a)); n.appendChild(document.createTextNode(l.titulo)); t.appendChild(n); t.appendChild(el('small', l.alerta ? 'neg' : null, l.sub)); b.appendChild(t);
      if (l.pilula) b.appendChild(el('span', 'mvb-estado ' + l.cor, l.pilula)); b.appendChild(ic('chev')); b.addEventListener('click', fn); return b;
    }
    function linha(v, comDia, k) {
      var b = linhaNo(v.area, R.linha(v, hoje(), { eu: eu().id, est: est(v), comDia: comDia }), (k || 'vis-') + v.id, function () { if (v.nova) K.toast('Ainda está a guardar: abre-se quando o servidor aceitar.'); else abrir(v.id); });
      b.setAttribute('data-vis', v.id); return b;
    }
    /** As visitas e as reuniões de orçamentos, por ordem: [{ data, hora, area ('' = reunião), v, no(comDia, k) }]. */
    function tudo(so) {
      var l = todas().filter(function (v) { return !so || so(v); }).map(function (v) { return { data: v.data, hora: v.hora, area: v.area, v: v, no: function (d, k) { return linha(v, d, k); } }; });
      (C.REU ? C.REU.todas() : []).forEach(function (x) {
        var r = x.r; l.push({ data: r.data, hora: r.hora, area: '', v: null, no: function (d, k) {
          var p = RE.PILULA[x.est] || ''; return linhaNo('', { titulo: r.obra, sub: [d ? RE.quando(r, hoje()) : r.hora, 'Reunião', r.com].filter(Boolean).join(' · '), pilula: p, cor: 'ama' }, (k || 'vis-') + 'r-' + r.id, function () { if (x.nova) K.toast('Ainda está a guardar: abre-se quando o servidor aceitar.'); else C.REU.abrir(r.id); }); } });
      });
      return l.sort(function (a, b) { return (a.data + a.hora).localeCompare(b.data + b.hora); });
    }
    function daPessoa(todos) { return function (v) { return todos || v.nova || R.vai(v, eu().id); }; }
    /** No Hoje: as de hoje e, das que já passaram, as `max` mais recentes por registar. */
    function noDia(max, todos) {
      var h = hoje(), l = todas().filter(daPessoa(todos)).filter(function (v) { return !v.feita && !v.nova && v.data <= h; }), antes = l.filter(function (v) { return v.data < h; }).slice(-max);
      return antes.concat(l.filter(function (v) { return v.data === h; })).map(function (v) { var x = R.linhaHoje(v, h), e = est(v); return { id: v.id, titulo: x.titulo, sub: (e === 'erro' ? 'não entrou · ' : R.PILULA[e] ? R.PILULA[e] + ' · ' : '') + x.sub, fn: function () { abrir(v.id); } }; });
    }
    /** «Próximas visitas e reuniões», no Hoje; null sem nenhuma. */
    function proximas(todos) {
      var h = hoje(), l = tudo(daPessoa(todos)).filter(function (x) { return x.data > h; }); if (!l.length) return null;
      var s = C.cartao('com-proximas', 'Próximas visitas e reuniões'), b = bt('mvb-cartao-lk', 'Agenda'); b.setAttribute('data-k', 'px-agenda'); b.addEventListener('click', function () { K.irAgenda(); }); s.querySelector('.mvb-cartao-h').appendChild(b);
      l.slice(0, SEGUINTES).forEach(function (x) { s.appendChild(x.no(true, 'px-')); }); return s;
    }

    // ── O separador ──
    function maiuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
    function muda(fn) { fn(cal()); desenhar(VISTA); }
    function desenhar(v) {
      var sv = $(v); if (!sv || v !== VISTA) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null;
      limpar(sv); corpoVista(sv);
      var x = k ? [].filter.call(sv.querySelectorAll('[data-k]'), function (y) { return y.getAttribute('data-k') === k; })[0] : null; if (x) K.A.focar(x);
    }
    function corpoVista(sv) {
      var cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', 'Agenda'), w = el('div', 'mvb-sobe hd-corpo vag'); h1.id = 'ag-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab); C.dizLido(sv); sv.appendChild(w);
      if (!lidas()) { var s = C.cartao('ag-nada', 'Visitas'); C.semSaber(s, 'as visitas'); w.appendChild(s); return; }
      var c = cal(), h = hoje(), l = tudo().filter(function (x) { return !c.area || x.area === c.area; }), n = R.feitas(lidas(), c.ano, c.area), p = el('p', 'vag-tot'); p.id = 'ag-tot';
      p.appendChild(el('b', null, String(n))); p.appendChild(document.createTextNode((n === 1 ? ' visita feita' : ' visitas feitas') + ' em ' + c.ano + (c.area ? ' · ' + R.area(c.area)[1] : ''))); w.appendChild(p);
      var g = el('div', 'vag-ar'); g.id = 'ag-areas'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Visitas feitas em ' + c.ano + ', por área');
      R.AREAS.forEach(function (a) { var b = bt('mv-chip'), sp = el('span'); b.setAttribute('data-k', 'ar-' + a[0]); b.setAttribute('aria-pressed', String(c.area === a[0])); sp.appendChild(ponto(a[0])); sp.appendChild(document.createTextNode(a[1])); b.appendChild(sp); b.appendChild(el('b', null, String(R.feitas(lidas(), c.ano, a[0])))); b.addEventListener('click', function () { muda(function (y) { y.area = y.area === a[0] ? '' : a[0]; }); }); g.appendChild(b); });
      w.appendChild(g);
      var sg = el('div', 'mv-segm'); sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', 'Vista'); [['mes', 'Mês'], ['lista', 'Lista']].forEach(function (o) { var b = bt('', o[1]); b.setAttribute('data-k', 'vi-' + o[0]); b.setAttribute('aria-pressed', String(c.vista === o[0])); b.addEventListener('click', function () { muda(function (y) { y.vista = o[0]; }); }); sg.appendChild(b); }); w.appendChild(sg);
      var pr = l.filter(function (x) { return x.v && !x.v.nova && R.estadoDe(x.v, h) === 'R'; }).reverse(), cr = null;
      if (pr.length) { cr = C.cartao('ag-registar', 'Já aconteceu?'); junta(cr, pr, 'reg', 'rg-'); }
      if (c.vista === 'lista') { if (cr) w.appendChild(cr); porMeses(w, l); } else { mes(w, c, h, l); if (cr) w.appendChild(cr); }
    }
    /** As linhas de um cartão, as primeiras de cada vez. */
    function junta(s, l, id, k) {
      var n = S.mais[id] || POR_MES; l.slice(0, n).forEach(function (x) { s.appendChild(x.no(true, k)); });
      if (l.length > n) { var b = bt('mvb-linha vld-crit-todos'); b.setAttribute('data-k', 'mais-' + id); b.appendChild(el('span', 'mvb-linha-t', 'Ver mais ' + Math.min(POR_MES, l.length - n))); b.appendChild(ic('chev')); b.addEventListener('click', function () { S.mais[id] = n + POR_MES; desenhar(VISTA); }); s.appendChild(b); }
    }
    function porMeses(w, l) {
      var m = {}, ks = []; l.slice().reverse().forEach(function (x) { var k = x.data.slice(0, 7); if (!m[k]) { m[k] = []; ks.push(k); } m[k].push(x); });
      ks.forEach(function (k) { var s = C.cartao('ag-m-' + k, R.mes(+k.slice(0, 4), +k.slice(5) - 1)); junta(s, m[k], k, 'li-'); w.appendChild(s); });
      if (!ks.length) { var v = el('section', 'mvb-cartao vld-sec'); C.calmo(v, 'ag-vazia', 'Ainda não há visitas aqui.'); w.appendChild(v); }
    }
    function seta(d, rot) { var b = bt('mv-icb' + (d < 0 ? ' vag-esq' : '')); b.setAttribute('aria-label', rot); b.setAttribute('data-k', 'mes' + d); b.appendChild(ic('chev')); b.addEventListener('click', function () { muda(function (c) { var x = new Date(c.ano, c.mes + d, 1), h = hoje(), k = R.dias(x.getFullYear(), x.getMonth()).filter(Boolean)[0]; c.ano = x.getFullYear(); c.mes = x.getMonth(); c.dia = h.slice(0, 7) === k.slice(0, 7) ? h : k; }); }); return b; }
    function mes(w, c, h, l) {
      var s = el('section', 'mvb-cartao vld-sec'), cb = el('div', 'vag-mh'), g = el('div', 'mv-pes-cal vag-cal'), fer = self.DOE_MOVEL_FERIADOS || {}, t = el('h2', null, R.mes(c.ano, c.mes)); s.id = 'ag-mes'; t.setAttribute('aria-live', 'polite');
      cb.appendChild(seta(-1, 'Mês anterior')); cb.appendChild(t); cb.appendChild(seta(1, 'Mês seguinte')); s.appendChild(cb);
      ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].forEach(function (x) { var b = el('b', null, x); b.setAttribute('aria-hidden', 'true'); g.appendChild(b); });
      R.dias(c.ano, c.mes).forEach(function (d) {
        if (!d) { g.appendChild(el('span')); return; }
        var e = l.filter(function (x) { return x.data === d; }), b = bt((fer[d] ? 'fer ' : R.fimDeSemana(d) ? 'fs ' : '') + (d === c.dia ? 'sel ' : '') + (d === h ? 'hj' : ''), String(+d.slice(8))), em = el('em'), vistas = {};
        b.setAttribute('data-k', 'd-' + d); b.setAttribute('data-dia', d); b.setAttribute('aria-pressed', String(d === c.dia)); if (d === h) b.setAttribute('aria-current', 'date');
        b.setAttribute('aria-label', (+d.slice(8)) + ' de ' + R.mes(c.ano, c.mes) + (fer[d] ? ', ' + fer[d] : '') + (e.length ? ', ' + e.length + (e.length === 1 ? ' marcação' : ' marcações') : ''));
        e.forEach(function (x) { if (!vistas[x.area || '-']) { vistas[x.area || '-'] = 1; em.appendChild(ponto(x.area)); } }); b.appendChild(em); b.addEventListener('click', function () { muda(function (y) { y.dia = d; }); }); g.appendChild(b);
      }); s.appendChild(g); w.appendChild(s);
      var dd = C.cartao('ag-dia', maiuscula(R.quando({ data: c.dia }, h))), no = l.filter(function (x) { return x.data === c.dia; });
      no.forEach(function (x) { dd.appendChild(x.no(false)); }); if (!no.length) dd.appendChild(el('p', 'mv-folha-txt', 'Sem visitas.'));
      if (pode()) { var b = bt('mvb-btn vag-mb'); b.id = 'b-ag-dia'; b.setAttribute('data-k', 'b-ag-dia'); b.appendChild(ic('mais')); b.appendChild(document.createTextNode(c.dia < h ? 'Registar visita neste dia' : 'Marcar visita neste dia')); b.addEventListener('click', function () { abrirNova(c.dia); }); dd.appendChild(b); }
      w.appendChild(dd);
      var sg = l.filter(function (x) { return x.data > h && x.data > c.dia; }).slice(0, SEGUINTES); if (sg.length) { var cs = C.cartao('ag-seguir', 'A seguir'); sg.forEach(function (x) { cs.appendChild(x.no(true, 'sg-')); }); w.appendChild(cs); }
    }

    // ── A folha de uma visita ──
    function dono(d) { var f = $('folha-casca'); return !!f && f.open && f.getAttribute('data-dono') === d; }
    function volta(id) { return function () { return $('b-com-vi-' + id) || [].filter.call(document.querySelectorAll('#' + K.vista() + ' [data-vis]'), function (b) { return b.getAttribute('data-vis') === id; })[0] || $(K.vista() === VISTA ? 'ag-h1' : 'h-hola'); }; }
    function aspeto(v) { return JSON.stringify([v, est(v), pode(), hoje()]); }
    function corpoVisita(cc, v) {
      var e = est(v), q = R.parado(v, K.fila(), K.contaId()), x = R.estadoDe(v, hoje()), quem = v.quem.map(function (p) { return p.id === eu().id ? 'tu' : p.nome; }).join(', ');
      if (e === 'erro') cc.appendChild(VA.pecas.faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'Não entrou'));
      VA.pecas.campos(cc, [['Quando', R.quando(v, hoje())], [x === 'F' ? 'Quem foi' : 'Quem vai', quem || '—'], ['Estado', x === 'F' ? 'feita' : x === 'R' ? 'por registar' : 'marcada']].concat(v.com.length ? [['Com quem', v.com.map(function (p) { return p.nome; }).join(', ')]] : [])).id = 'vis-campos';
      [['O que se falou', v.falou, 'vis-falou'], ['Notas', v.notas, 'vis-notas']].forEach(function (o) { if (!o[1]) return; cc.appendChild(C.ORC.rotulo(o[0])); var p = el('p', 'mv-folha-txt vag-txt', o[1]); p.id = o[2]; cc.appendChild(p); });
      var n = R.PILULA[e] ? R.PILULA[e] + ' Quando o servidor aceitar, podes voltar a mexer.' : !pode() ? (C.dados().soLeitura ? 'A tua conta é só de leitura.' : 'Por agora, trata desta visita no computador.') : !v.pode ? 'Só quem marcou, quem vai ou a direção comercial muda esta visita.' : '';
      if (n) { var t = el('p', 'mv-folha-txt', n); t.id = 'vis-txt'; cc.appendChild(t); }
    }
    function peVisita(pe, v) {
      var w = el('div', 'mvb-pilha'), l = [];
      if (pode() && v.pode && !ocupada(v)) {
        if (!v.feita && v.data <= hoje()) l.push(['b-vis-feita', 'Já foi feita', function () { abrirRegisto(v); }, true]);
        l.push(['b-vis-mudar', 'Mudar', function () { abrirForm(v); }], ['b-vis-anular', 'Anular visita', function () { abrirAnular(v); }]);
      } else l.push(['b-vis-fechar', 'Fechar', function () { K.fecharFolha(); }]);
      l.forEach(function (o) { var b = bt('mvb-btn' + (o[3] ? ' pri' : ''), o[1]); b.id = o[0]; b.addEventListener('click', o[2]); w.appendChild(b); }); pe.appendChild(w);
    }
    function abrir(id) {
      var v = achar(id); if (!v) { K.toast('Esta visita já não está na agenda.'); return; }
      S.aberta = id; S.visto = aspeto(v);
      var f = K.folha({ b: true, titulo: v.nome, sub: R.sub(v), corpo: function (cc) { corpoVisita(cc, v); }, pe: function (pe) { peVisita(pe, v); }, depois: volta(id) });
      if (f) f.setAttribute('data-dono', 'com-vis:' + id);
    }
    function redesenhar() {
      if (K.vista() === VISTA && K.A.vista() === VISTA) desenhar(VISTA);
      if (!S.aberta || !dono('com-vis:' + S.aberta)) return;
      var v = achar(S.aberta); if (!v) { K.fecharFolha(); K.toast('Esta visita já não está na agenda.'); return; }
      if (aspeto(v) === S.visto) return;
      S.visto = aspeto(v); var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, foco = ae && (pe.contains(ae) || c.contains(ae)) ? ae.id : '';
      limpar(c); corpoVisita(c, v); limpar(pe); peVisita(pe, v); if (foco) K.A.focar($(foco) || $('fx-t'));
    }

    // ── As peças dos formulários ──
    var CAMPOS = [['empresa', 'vis-emp'], ['data', 'c-vis-dia'], ['quem', 'vis-quem'], ['com', 'c-vis-outra'], ['falou', 'c-vis-falou'], ['notas', 'c-vis-notas']];
    function erroNo(id) { var e = el('p', 'mv-erro vld-erro', ''); e.id = id + '-erro'; e.setAttribute('role', 'alert'); e.hidden = true; return e; }
    function campo(cc, id, rot, tag, tipo, val, max, ao) {
      var lb = el('label', 'mv-lh', rot), i = el(tag, tag === 'textarea' ? 'mv-campo curto' : 'mv-in'); lb.htmlFor = i.id = id; if (tipo) i.type = tipo; if (max) i.maxLength = max; i.value = val; i.setAttribute('aria-describedby', id + '-erro');
      if (tag === 'textarea') i.setAttribute('autocapitalize', 'sentences'); i.addEventListener('input', function () { ao(i.value); }); if (tipo === 'date' || tipo === 'time') i.addEventListener('change', function () { ao(i.value); }); cc.appendChild(lb); cc.appendChild(i); return i;
    }
    /** Chips em que um toque põe e tira; `tem(p)`, `troca(p)`. */
    function chips(cc, id, rot, l, tem, troca) {
      var h = C.ORC.rotulo(rot), g = el('div', 'mv-chips envolve'); h.id = id + '-t'; g.id = id; g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', h.id); cc.appendChild(h); cc.appendChild(g);
      l.forEach(function (p) { var b = bt('mv-chip', p.nome); b.setAttribute('data-p', p.id || p.nome); b.setAttribute('aria-pressed', String(tem(p))); b.addEventListener('click', function () { troca(p); [].forEach.call(g.children, function (y, i) { y.setAttribute('aria-pressed', String(tem(l[i]))); }); }); g.appendChild(b); });
    }
    /** Com quem se esteve e o que se falou. */
    function conversa(cc) {
      var f = S.form.f, k = function (p) { return R.chave(p.nome); };
      if (f.area !== 'FORMACAO') {
        var l = R.contactosDe(f, C.dados().empresas), tem = function (p) { return f.com.some(function (c) { return k(c) === k(p); }); };
        chips(cc, 'vis-com', 'Com quem estiveste', l, tem, function (p) { f.com = tem(p) ? f.com.filter(function (c) { return k(c) !== k(p); }) : f.com.concat({ id: p.id, nome: p.nome }); });
        var o = el('input', 'mv-in vag-out'); o.id = 'c-vis-outra'; o.type = 'text'; o.maxLength = R.PESSOA_MAX; o.placeholder = 'Outra pessoa (nome)'; o.setAttribute('aria-label', 'Outra pessoa'); o.autocomplete = 'off'; o.value = f.outra; o.addEventListener('input', function () { f.outra = o.value; diz(); }); cc.appendChild(o); cc.appendChild(erroNo('c-vis-outra'));
      }
      campo(cc, 'c-vis-falou', 'O que se falou', 'textarea', '', f.falou, R.FALOU_MAX, function (v) { f.falou = v; diz(); }).placeholder = 'Escreve ou dita'; cc.appendChild(erroNo('c-vis-falou'));
    }
    function pinta(id, fn) { var w = $(id); if (w) { limpar(w); fn(w); } }

    // ── Marcar e mudar ──
    function abrirNova(data) { var c = cal(); abrirForm(null, { data: data || '', area: K.vista() === VISTA ? c.area : '' }); }
    /** v: a visita a mudar (null = marcar); o: { data, area, f: o que já estava escrito }. */
    function abrirForm(v, o) {
      o = o || {}; if (!pode()) { K.toast('Por agora, faz isto no computador.'); return; }
      var k = v ? v.id : o.larga || '', ini = v ? R.deVisita(v) : R.vazio(eu(), o.area, o.data, hoje()), novo = (S.guardados[''] || {}).f, g = o.f || (v ? retomado(v) : (!o.data || (novo || {}).data === o.data) && novo) || null;
      S.aberta = ''; S.form = { v: v, k: k, so: false, ini: ini, f: copiar(g || ini), escolheu: !!g, q: '', larga: o.larga || '' }; mostrar();
    }
    /** «Já foi feita»: só com quem se esteve e o que se falou; o resto da visita fica como está. */
    function abrirRegisto(v) {
      var ini = R.deVisita(v), g = retomado(v), f = g || copiar(ini), resto;
      ini.feita = f.feita = true; resto = Object.assign(copiar(f), { com: ini.com, outra: '', falou: ini.falou });
      if (!R.iguais(resto, ini)) { abrirForm(v, { f: f }); return; }   // o que se retoma mexe em mais do que esta folha mostra: vê-se tudo
      S.aberta = ''; S.form = { v: v, k: v.id, so: true, ini: ini, f: f, escolheu: true, q: '' }; mostrar();
    }
    /** O que se tinha escrito sobre esta visita e se desfez, ou foi recusado, posto sobre a visita de agora (R.juntar); null: nada. */
    function retomado(v) {
      var g = S.guardados[v.id], q = g ? null : R.parado(v, K.fila(), K.contaId());
      if (q && q.campos.accao === 'mudar') g = { f: R.deCampos(q.campos), v: q.campos.antes };
      return g ? R.juntar(R.deVisita(g.v || v), g.f, R.deVisita(v)) : null;
    }
    function mostrar() {
      var n = S.form; if (!n) return;
      var f = K.folha({ b: true, alta: true, titulo: n.so ? 'Registar a visita' : n.v ? 'Mudar visita' : 'Marcar visita', sub: n.so ? n.v.nome + ' · ' + R.quando(n.v, hoje()) : '',
        corpo: function (cc) { if (n.so) { conversaEm(cc); return; } corpoForm(cc); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', ''), x = bt('mvb-btn', 'Voltar'); b.id = 'b-vis-guardar'; x.id = 'b-vis-voltar'; b.addEventListener('click', guardar); x.addEventListener('click', function () { if (porGuardar()) perguntarSair(); else sair(); }); w.appendChild(b); w.appendChild(x); pe.appendChild(w);
        }, foco: function () { return $('fx-t'); }, depois: volta(n.k), segura: function () { if (!porGuardar()) return false; perguntarSair(); return true; } });
      if (f) f.setAttribute('data-dono', 'com-vis-form');
      diz();
    }
    function conversaEm(cc) { var w = el('div'); w.id = 'vis-conversa'; cc.appendChild(w); conversa(w); }
    function corpoForm(cc) {
      var n = S.form, f = n.f, d = C.dados();
      chips(cc, 'vis-area', 'Área', R.AREAS.map(function (a) { return { id: a[0], nome: a[1] }; }), function (p) { return f.area === p.id; }, function (p) { if (f.area === p.id) return; f.area = p.id; f.empId = f.empNome = f.empSitio = f.tema = ''; f.com = []; f.outra = ''; n.q = ''; pinta('vis-emp-w', empresa); pinta('vis-feita-w', feita); diz(); });
      var we = el('div'); we.id = 'vis-emp-w'; cc.appendChild(we); empresa(we);
      var dh = el('div', 'vag-dh'), a = el('div'), b = el('div'); dh.appendChild(a); dh.appendChild(b); cc.appendChild(dh); cc.appendChild(erroNo('c-vis-dia'));
      campo(a, 'c-vis-dia', 'Dia', 'input', 'date', f.data, 0, function (v) { if (v === f.data) return; f.data = v; if (!n.escolheu) f.feita = !!v && (v < hoje() || (v === hoje() && n.ini.feita)); pinta('vis-feita-w', feita); diz(); });
      campo(b, 'c-vis-hora', 'Hora', 'input', 'time', f.hora, 0, function (v) { f.hora = v; diz(); }).removeAttribute('aria-describedby');
      var meu = eu().id, dentro = R.vai({ quem: n.ini.quem }, meu), l = RE.colegas(d.gente, { participantes: f.quem }).filter(function (p) { return p.id !== meu; });
      if (l.length) chips(cc, 'vis-quem', dentro ? 'Quem vai contigo' : 'Quem vai', l, function (p) { return f.quem.some(function (q) { return q.id === p.id; }); }, function (p) { f.quem = f.quem.some(function (q) { return q.id === p.id; }) ? f.quem.filter(function (q) { return q.id !== p.id; }) : f.quem.concat({ id: p.id, nome: p.nome }); diz(); });
      cc.appendChild(erroNo('vis-quem'));
      var wf = el('div'); wf.id = 'vis-feita-w'; cc.appendChild(wf); feita(wf);
      campo(cc, 'c-vis-notas', 'Notas para a visita', 'textarea', '', f.notas, R.NOTAS_MAX, function (v) { f.notas = v; diz(); }).placeholder = 'Opcional'; cc.appendChild(erroNo('c-vis-notas'));
    }
    /** A empresa: a pesquisa na lista de Clientes ou, escolhida, a linha com «Trocar»; numa formação, o tema. */
    function empresa(w) {
      var n = S.form, f = n.f, a = R.area(f.area);
      if (f.area === 'FORMACAO') campo(w, 'vis-emp', a[2], 'input', 'text', f.tema, R.TEMA_MAX, function (v) { f.tema = v; diz(); });
      else if (f.empId) {
        w.appendChild(C.ORC.rotulo(a[2])); var x = el('div', 'vag-esc'), t = bt('mvb-cartao-lk', 'Trocar'); x.id = 'vis-emp'; x.appendChild(el('b', null, f.empNome)); x.appendChild(el('span', null, f.empSitio)); t.id = 'b-vis-trocar';
        t.addEventListener('click', function () { f.empId = f.empNome = f.empSitio = ''; f.com = []; f.outra = ''; pinta('vis-emp-w', empresa); pinta('vis-feita-w', feita); diz(); K.A.focar($('vis-emp')); }); x.appendChild(t); w.appendChild(x);
      } else {
        w.appendChild(C.ORC.rotulo(a[2])); var ls = el('div', 'vag-ls'), lista = function (q) {
          n.q = q; limpar(ls); var l = R.acha(C.dados().empresas, f.area, q);
          l.forEach(function (e) { var b = bt('mvb-linha so-t vld-linha'), s = el('span', 'mvb-linha-t'); b.setAttribute('data-emp', e.id); s.appendChild(el('b', null, e.nome)); if (e.sitio) s.appendChild(el('small', null, e.sitio)); b.appendChild(s); b.addEventListener('click', function () { f.empId = e.id; f.empNome = e.nome; f.empSitio = e.sitio; f.com = []; pinta('vis-emp-w', empresa); pinta('vis-feita-w', feita); diz(); K.A.focar($('b-vis-trocar')); }); ls.appendChild(b); });
          if (!l.length) { var p = el('p', 'mv-folha-txt', !C.dados().empresas.length ? 'Não consegui ler a lista de clientes. Volta a tentar daqui a pouco.' : (q.trim() ? 'Nada com esse nome nesta área.' : 'Ainda não há clientes nesta área.') + ' Se é cliente novo, cria-o em Clientes, no computador.'); p.id = 'vis-emp-nada'; ls.appendChild(p); }
        };
        w.appendChild(C.ORC.pesquisa('vis-emp', n.q, 'Procurar na lista de clientes', lista)); w.appendChild(ls); lista(n.q);
      }
      w.appendChild(erroNo('vis-emp'));
    }
    function feita(w) {
      var n = S.form, f = n.f; if (!f.data || f.data > hoje()) return;
      chips(w, 'vis-ja', 'Já aconteceu?', [{ id: 's', nome: 'Já foi feita' }, { id: 'n', nome: 'Ainda não' }], function (p) { return f.feita === (p.id === 's'); }, function (p) { n.escolheu = true; f.feita = p.id === 's'; pinta('vis-conversa', function (y) { if (f.feita) conversa(y); }); diz(); });
      var c = el('div'); c.id = 'vis-conversa'; w.appendChild(c); if (f.feita) conversa(c);
    }
    function diz() { var n = S.form, b = $('b-vis-guardar'); if (!n || !b) return; b.textContent = n.so ? 'Registar visita' : R.botao(n.f, hoje(), n.v); if (n.tentou) mostrarErros(); }
    /** Os erros à vista, e o primeiro campo com um (ou null). */
    function mostrarErros() {
      var e = R.erros(S.form.f, hoje()), primeiro = null;
      CAMPOS.forEach(function (o) { var p = $(o[1] + '-erro'); if (p) { p.textContent = e[o[0]]; p.hidden = !e[o[0]]; } if (e[o[0]] && !primeiro) primeiro = $(o[1]) || $('fx-t'); }); return primeiro;
    }
    function porGuardar() { var n = S.form; return !!n && !R.iguais(n.f, n.ini); }
    function sair() { var n = S.form; S.form = null; if (n && n.v && achar(n.v.id)) abrir(n.v.id); else K.fecharFolha(); }
    function guardar() {
      var n = S.form; if (!n) return;
      n.tentou = true; var i = mostrarErros(); if (i) { (i.id === 'vis-quem' ? i.firstChild : i).focus(); return; }
      if (n.v && !n.so && R.iguais(n.f, n.ini)) { K.toast('Nada mudou nesta visita.'); return; }
      if (n.v && ocupada(n.v)) { K.toast('Esta visita ainda está a ser guardada. Espera que siga.'); return; }
      var s0 = S, f = n.f; S.form = null; delete S.guardados[n.k]; K.fecharFolha();
      if (!n.so) { Object.assign(cal(), { ano: +f.data.slice(0, 4), mes: +f.data.slice(5, 7) - 1, dia: f.data, area: '', vista: 'mes' }); K.irAgenda(); }
      mandar(n.v ? 'mudar' : 'marcar', n.v, f, n.larga, function () { s0.guardados[n.k] = { f: R.deCampos(R.campos(n.v || { nome: '' }, { accao: 'mudar', f: f, hoje: hoje() })), v: n.v }; });
    }
    function mandar(accao, v, f, larga, aoDesfazer) {
      var nome = f ? (f.area === 'FORMACAO' ? f.tema.trim() : f.empNome) : v.nome, x = Object.assign({}, v || {}, { id: v ? v.id : 'nova|' + K.novoId() });
      if (!v) x.nome = nome; VA.comando({ tipo: 'visita', accao: accao, item: x, f: f || null, hoje: hoje() }, R.feito(accao), aoDesfazer, larga);
    }
    function perguntarSair() {
      var f = K.folha({ b: true, titulo: 'Sair sem guardar?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se o que escreveste sobre a visita.')); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), c = bt('mvb-btn pri', 'Continuar'), s = bt('mvb-btn', 'Sair sem guardar'); c.id = 'b-vis-continuar'; s.id = 'b-vis-sair';
          c.addEventListener('click', mostrar); s.addEventListener('click', function () { var n = S.form; S.form = null; if (n) delete S.guardados[n.k]; K.fecharFolha(); }); w.appendChild(c); w.appendChild(s); pe.appendChild(w);
        } });
      if (f) f.setAttribute('data-dono', 'com-vis-sair');
    }

    // ── Anular: pergunta primeiro ──
    function abrirAnular(v) {
      S.aberta = '';
      var f = K.folha({ b: true, titulo: 'Anular a visita?', sub: v.nome + ' · ' + R.quando(v, hoje()), corpo: function (cc) { var p = el('p', 'mv-folha-txt', 'Sai da agenda, aqui e no computador' + (v.feita ? ', e deixa de contar para o ano' : '') + '.'); p.id = 'vis-anular-txt'; cc.appendChild(p); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', 'Anular visita'), m = bt('mvb-btn', 'Manter visita'); b.id = 'b-vis-sim'; m.id = 'b-vis-manter';
          b.addEventListener('click', function () { if (ocupada(v)) { K.toast('Esta visita ainda está a ser guardada. Espera que siga.'); return; } K.fecharFolha(); mandar('anular', v, null); }); m.addEventListener('click', function () { abrir(v.id); }); w.appendChild(b); w.appendChild(m); pe.appendChild(w);
        }, depois: volta(v.id) });
      if (f) f.setAttribute('data-dono', 'com-vis-anular');
    }

    // ── O que o servidor disse (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      if (res.estado === 'entregue') { if (data && data.comercial) R.marcar(data.comercial, q); K.toast(R.entregue(q, hoje()), { ms: 6000 }); }
      else if (res.estado === 'parar') K.toast(q.campos.obra + ': ' + (q.erro || 'a visita não entrou'), { ms: 6000 });
    }
    /** «Ver» uma visita recusada: volta à folha com o que se tinha escrito, sobre a visita de agora. */
    function verDaFila(q) {
      var c = q.campos; K.irHoje(); if (!ha()) return;
      if (c.accao === 'marcar') { abrirForm(null, { f: (S.guardados[q.id] || {}).f || R.deCampos(c), larga: q.id }); return; }   // refeita, esta sai da fila (acabado o Desfazer)
      var v = achar(c.id); if (!v) { K.toast('Esta visita já não está na agenda. Podes apagar isto em «Por enviar».'); return; }
      if (c.accao === 'mudar' && v.pode && pode()) abrirForm(v); else abrir(v.id);
    }
    var api = { VISTA: VISTA, ha: ha, pode: pode, noDia: noDia, proximas: proximas, abrir: abrir, abrirNova: abrirNova, desenhar: desenhar, redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S = novo(); } };
    VA.ligar('visita', api);
    return api;
  }
  self.DoeMovelVisitasEcra = { criar: criar };
}());
