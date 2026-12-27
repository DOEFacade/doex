/* DOE · Telemóvel — o ecrã dos registos de qualidade da fábrica (24 dez 2026, protótipo aprovado pelo Pedro: qualidade/fabrica.html). O Hoje
   de quem é da Qualidade e não tem obras suas; para os outros da Qualidade, a linha no «+». Três vistas: o que falta (v-qualidade), a lista de
   um impresso, a corrigir ou a verificar (v-qld-lista) e uma peça com os pontos do PIE (v-qld-peca). A lógica é a de qualidade.js. Regras:
   - tudo o que vem do servidor entra por textContent; quem é da Qualidade decide-o o servidor (403: não aparece nada, sem barulho);
   - guardar precisa de rede. Sem ela o que se marcou fica no ecrã (e neste telemóvel) e diz-se; o mesmo pedido nunca grava duas vezes;
   - um registo que não acabou de seguir (S.pend, por peça) fica como a pessoa o deixou, com a fotografia, e o botão manda o MESMO pedido: a
     versão do servidor não se compara com ele, porque a que mudou foi a dele;
   - as marcas guardam-se por peça, com a revisão do PIE em que foram dadas. */
(function () {
  'use strict';
  var R = self.DoeMovelQualidade, D = self.DoeMovelDiario;
  if (!R || !D) return;
  var MS_RELER = 60 * 1000, LS_OBRA = 'doeMovel.qualidade.obra', LS_RASC = 'doeMovel.qualidade.rasc', VISTAS = ['v-qualidade', 'v-qld-lista', 'v-qld-peca'];

  function criar(K) {
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    function novo() { return { lendo: false, fora: false, falhou: '', lidoMs: 0, copia: null, ob: '', lista: '', sel: {}, f: null, gravando: false, ped: null, pend: {}, urls: [] }; }
    function lsLer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsPor(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sem espaço: fica em memória */ } }

    // ── A cópia da conta ──
    function dados() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia.data;
      var t = lsLer(R.LS), d = t ? R.deGuardado(t, conta) : null;
      S.copia = d ? { contaId: conta, data: d } : null;
      return d;
    }
    function apagarCopia() { S.copia = null; lsPor(R.LS, ''); lsPor(LS_OBRA, ''); lsPor(LS_RASC, ''); }
    function ativo() { return !!K.sessao() && !S.fora; }
    /** O servidor disse que é da Qualidade (uma cópia desta conta basta, sem rede). */
    function qualidade() { return ativo() && !!dados(); }
    function aSaber() { return ativo() && !dados() && S.lendo; }

    async function ler(forcar) {
      if (S.lendo || !ativo() || !K.online() || !K.A.sessaoValida()) return;
      if (!forcar && Date.now() - S.lidoMs < MS_RELER) return;
      var conta = K.contaId(), s0 = S, r;
      S.lendo = true;
      try { r = await R.ler(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta
      S.lidoMs = Date.now();
      var d = r.ok ? R.fundir(r.data) : null;
      if (d) { S.copia = { contaId: conta, data: d }; S.falhou = ''; lsPor(R.LS, R.paraGuardar(conta, d)); }
      else {
        var f = R.falha(r); S.falhou = f.texto || 'Sem rede.';
        if (f.tipo === 'fora') { S.fora = true; apagarCopia(); }
        else if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
      }
      redesenhar(true);
    }
    /** deLeitura: a peça aberta com marcas por guardar não se redesenha por baixo dos dedos. */
    function redesenhar(deLeitura) {
      if (deLeitura) K.desenharNav();
      K.redesenharHoje();
      var v = K.vista(); if (VISTAS.indexOf(v) >= 0 && K.A.vista() === v) { if (VISTAS.indexOf(v) === 2 && !viva(v)) { K.voltar(); return; } desenhar(v); }
    }

    // ── Peças do ecrã ──
    function cartao(id, titulo, n) {
      var s = el('section', 'mvb-cartao'); s.id = id;
      if (titulo) { var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); if (n != null) h2.appendChild(el('span', 'mvb-contador', String(n))); h.appendChild(h2); s.appendChild(h); }
      return s;
    }
    function frase(s, t, id) { var p = el('p', 'mv-nada vld-msg', t); if (id) p.id = id; s.appendChild(p); return p; }
    function linha(s, k, titulo, sub, n, cor, fn) {
      var b = bt('mvb-linha so-t'), t = el('span', 'mvb-linha-t'); b.setAttribute('data-k', k);
      t.appendChild(el('b', null, titulo)); if (sub) t.appendChild(el('small', null, sub)); b.appendChild(t);
      if (n != null) b.appendChild(el('span', 'mvb-estado' + (cor ? ' ' + cor : ''), String(n)));
      b.appendChild(ic('chev')); b.addEventListener('click', fn); s.appendChild(b); return b;
    }
    function btn(cls, t, k, fn) { var b = bt('mv-btn' + (cls ? ' ' + cls : ''), t); b.setAttribute('data-k', k); b.addEventListener('click', fn); return b; }
    function obraAtual() {
      var d = dados(); if (!d || !d.obras.length) return null;
      var o = R.obraDe(d, S.ob || lsLer(LS_OBRA)) || d.obras.filter(function (x) { return R.faltaObra(x) > 0; })[0] || d.obras.filter(function (x) { return x.pie; })[0] || d.obras[0];
      S.ob = o.id; return o;
    }
    /** Guarda o foco e a posição de quem está a tocar, desenha e repõe-nos. */
    function pintar(v, fn) {
      var sv = $(v), ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null, y = window.scrollY;
      limpar(sv); fn(sv);
      if (k) { var x = [].filter.call(sv.querySelectorAll('[data-k]'), function (e) { return e.getAttribute('data-k') === k; })[0]; if (x) x.focus({ preventScroll: true }); }
      if (K.vista() === v && window.scrollY !== y) window.scrollTo(0, y);
    }

    // ── O que falta (o Hoje da Qualidade e a vista v-qualidade) ──
    function corpoResumo(w) {
      var d = dados(), o = obraAtual(), s;
      if (!d) { s = cartao('qld-vazio'); if (S.lendo) K.VA.pecas.esqueleto(s); else frase(s, K.online() ? S.falhou || 'Ainda não consegui ler os registos.' : 'Sem rede. O que falta aparece quando houver rede.', 'qld-nada'); w.appendChild(s); return; }
      if (!o) { s = cartao('qld-vazio'); frase(s, 'Nenhuma obra em curso tem PIE. Faz-se no computador, em Qualidade.', 'qld-nada'); w.appendChild(s); return; }
      if (d.obras.length > 1) {
        var ch = el('div', 'mv-chips envolve'); ch.id = 'qld-obras';
        d.obras.forEach(function (x) { var n = R.faltaObra(x), b = bt('mv-chip', (x.codigo || x.nome) + (n ? ' · ' + n : '')); b.setAttribute('data-k', 'ob-' + x.id); b.setAttribute('aria-pressed', String(x.id === o.id)); b.setAttribute('aria-label', x.nome + (n ? ', ' + n + ' por fazer' : ''));
          b.addEventListener('click', function () { S.ob = x.id; lsPor(LS_OBRA, x.id); redesenhar(); }); ch.appendChild(b); });
        var cc = el('section', 'mvb-cartao'), cp = el('div', 'qld-pad'); cp.style.paddingTop = 'var(--e4)'; cp.appendChild(ch); cc.appendChild(cp); w.appendChild(cc);
      }
      s = cartao('qld-fazer', o.nome || o.codigo);
      if (!K.online()) s.appendChild(el('p', 'qld-txt', 'Sem rede: é o que se sabia. Para guardar é precisa rede.'));
      if (!o.pie) frase(s, 'O cliente ainda não validou o PIE desta obra. Os registos aparecem quando o validar.', 'qld-sem-pie');
      else {
        if (!o.pie.impressos.length) frase(s, 'O PIE desta obra não pede registos na fábrica.', 'qld-sem-imp');
        o.pie.impressos.forEach(function (i) {
          var x = R.situacao(o, i.k), sub = R.pede(i.pc) + (x.total ? '' : R.eMaterial(i.k) ? ' · nada juntado' : ' · nenhuma peça juntada');
          linha(s, 'l-' + i.k, i.nome, i.cod + ' · ' + sub, x.falta, x.falta ? 'ama' : 'pos', function () { abrirLista(i.k); });
        });
      }
      [['CORRIGIR', 'A corrigir'], ['VERIFICAR', 'Verificar de novo']].forEach(function (e) {
        var l = R.comEstado(o, e[0]); if (!l.length && !o.pie) return;
        linha(s, 'l-' + e[0], e[1], l.length ? l.slice(0, 3).map(function (r) { return r.nome; }).join(', ') + (l.length > 3 ? ' e mais ' + (l.length - 3) : '') : 'Nada', l.length, l.length ? 'ama' : 'pos', function () { abrirLista(e[0]); });
      });
      if (o.pie) s.appendChild(el('p', 'qld-txt', 'PIE em vigor: ' + o.pie.revisao));
      w.appendChild(s);
      var fe = R.feitas(o);
      if (fe.length) { s = cartao('qld-feito', 'Feito hoje', fe.length); s.appendChild(el('p', 'qld-txt', 'Alterar não apaga: fica no percurso.')); fe.slice(0, 20).forEach(function (r) { linha(s, 'f-' + r.id, r.nome, R.subFeita(o, r), null, '', function () { abrirPeca(r.id); }); }); w.appendChild(s); }
    }
    function desenharHoje(v) {
      var d = dados(), n = R.faltaTotal(d), h = K.hd.heroi(v, {});
      if (d) h.appendChild(K.hd.numero({ n: String(n), t: n === 1 ? 'registo por fazer' : 'registos por fazer' }));
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true);
      if (K.VA.ativo() && K.VA.itens().length) w.appendChild(K.VA.seccao());   // quem também valida, valida aqui
      corpoResumo(w);
    }
    function linhaMais(cc) {
      if (!qualidade()) return;
      var n = R.faltaTotal(dados()), b = K.linhaOp('ok', 'Registos de qualidade', n ? R.pl(n, 'por fazer na fábrica', 'por fazer na fábrica') : 'As peças e o material da fábrica'); b.setAttribute('data-reg', 'qualidade');
      b.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir('v-qualidade', false, true); }); cc.appendChild(b);
    }

    // ── A lista de um impresso, a corrigir e a verificar ──
    function abrirLista(k) { S.lista = k; S.sel = {}; K.abrir('v-qld-lista'); ler(false); }
    function tituloLista() { if (S.lista === 'CORRIGIR') return 'A corrigir'; if (S.lista === 'VERIFICAR') return 'Verificar de novo'; var i = R.impressoDe(obraAtual(), S.lista); return i ? i.nome : 'Registos'; }
    function corpoLista(sv) {
      var o = obraAtual(), c = el('div'), w = el('div', 'qld-corpo'), s; sv.appendChild(c); c.appendChild(w); if (!o) return;
      if (S.lista === 'CORRIGIR' || S.lista === 'VERIFICAR') {
        var l = R.comEstado(o, S.lista); s = cartao('qld-lista', o.nome, l.length);
        if (!l.length) frase(s, S.lista === 'CORRIGIR' ? 'Nada por corrigir.' : 'Nada por verificar.');
        l.forEach(function (r) { if (S.lista === 'VERIFICAR') linha(s, 'p-' + r.id, r.nome, R.nomesMal(o, r) + (r.fotos ? '' : ' · falta a fotografia'), null, '', function () { abrirPeca(r.id); }); else s.appendChild(aCorrigir(o, r)); });
        w.appendChild(s); return;
      }
      var x = R.situacao(o, S.lista), mat = R.eMaterial(S.lista); s = cartao('qld-lista', 'Por fazer', x.pend.length);
      Object.keys(S.sel).forEach(function (id) { if (!x.pend.some(function (r) { return r.id === id; })) delete S.sel[id]; });
      var fr = R.fraseLista(x, S.lista); if (fr) s.appendChild(el('p', 'qld-txt', fr));
      if (!x.pend.length) frase(s, x.total ? 'Está tudo feito.' : mat ? 'Junta o que chegou ou o que se cortou, para o registares.' : 'Junta as peças que acabaram o fabrico, para as registares.', 'qld-nada');
      x.pend.forEach(function (r) {
        var d = el('div', 'qld-lin'), lb = el('label', 'qld-sel'), i = el('input'), t = el('span'); i.type = 'checkbox'; i.checked = !!S.sel[r.id]; i.setAttribute('data-k', 's-' + r.id); i.setAttribute('aria-label', 'Escolher ' + r.nome);
        i.addEventListener('change', function () { if (i.checked) S.sel[r.id] = true; else delete S.sel[r.id]; desenhar('v-qld-lista'); });
        t.appendChild(el('b', null, r.nome)); lb.appendChild(i); lb.appendChild(t); d.appendChild(lb);
        if (r.estado === 'INCOMPLETA') d.appendChild(el('span', 'mvb-estado ama', 'incompleta')); else if (x.pc < 100 && x.amostra[r.id]) d.appendChild(el('span', 'mvb-estado', 'amostra PIE'));
        var b = bt('qld-ver', 'Abrir'); b.setAttribute('data-k', 'a-' + r.id); b.setAttribute('aria-label', 'Abrir ' + r.nome); b.addEventListener('click', function () { abrirPeca(r.id); }); d.appendChild(b); s.appendChild(d);
      });
      var pj = el('div', 'qld-pad'), bj = btn('ghost', mat ? 'Juntar material' : 'Juntar peças', 'qld-juntar', function () { folhaJuntar(o, S.lista); }); bj.insertBefore(ic('mais'), bj.firstChild); pj.appendChild(bj); s.appendChild(pj);
      w.appendChild(s);
      if (x.pend.length) {
        w.classList.add('com-barra');
        var ns = Object.keys(S.sel).length, br = el('div', 'qld-barra'); br.appendChild(el('p', null, ns ? 'Para tirar um número escrito por engano, abre-o.' : 'Escolhe só algumas, se não estiverem todas conformes.'));
        var tc = btn('pri', ns ? 'Tudo conforme (' + ns + ')' : 'Tudo conforme · todas (' + x.pend.length + ')', 'qld-ok', function () { conformes(o, ns ? x.pend.filter(function (r) { return S.sel[r.id]; }) : x.pend); }); tc.disabled = S.gravando; br.appendChild(tc); c.appendChild(br);
      }
    }
    function aCorrigir(o, r) {
      var d = el('div', 'qld-corr'); d.appendChild(el('b', null, r.nome)); d.appendChild(el('p', null, R.nomesMal(o, r) + (r.fotos ? '' : ' · falta a fotografia: abre-a em «Alterar»')));
      var g = el('div', 'qld-corr-b'); d.appendChild(g);
      function op(t, k, fn) { var b = bt('qld-op', t); b.setAttribute('data-k', k + r.id); b.disabled = S.gravando; b.addEventListener('click', fn); g.appendChild(b); }
      op('Já está corrigido', 'c-', async function () { if (await mandar(o, { accao: 'corrigida', de: ver([r]) })) K.toast(r.nome + ': falta verificar de novo'); });
      op('Não tem reparação', 'n-', function () { confirmar('Não tem reparação?', r.nome + ' sai da lista «A corrigir» e fica «Sem reparação» no percurso.', 'Não tem reparação', async function () { if (await mandar(o, { accao: 'semreparacao', de: ver([r]) })) K.toast(r.nome + ': sem reparação'); }); });
      op('Alterar', 'a-', function () { abrirPeca(r.id); }); op('Percurso', 'h-', function () { folhaPercurso(r); });
      return d;
    }
    function confirmar(titulo, texto, rot, fn) {
      K.folha({ titulo: titulo, b: true, corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', texto)); }, pe: function (p) { var w = el('div', 'mv-btns'); w.appendChild(btn('pri', rot, 'qld-sim', function () { K.fecharFolha(); fn(); })); w.appendChild(btn('ghost', 'Voltar', 'qld-nao', function () { K.fecharFolha(); })); p.appendChild(w); } });
    }
    function ver(l) { var de = {}; l.forEach(function (r) { de[r.id] = r.versao; }); return de; }
    async function conformes(o, l) {
      if (S.gravando || !l.length) return;
      // Uma incompleta tem os pontos da revisão com que começou; as outras, os do PIE em vigor. «Tudo conforme» põe o visto no que falta.
      for (var i = 0, d, ok = ' · conforme'; i < l.length; i += R.POR_LOTE) {
        d = await mandar(o, { accao: 'registar', de: ver(l.slice(i, i + R.POR_LOTE)), pieId: o.pie ? o.pie.id : '', tudo: true });
        if (!d) return; if (d.estado !== 'CONFORME') ok = '';
      }
      S.sel = {}; K.toast(R.pl(l.length, 'registo guardado', 'registos guardados') + ok); redesenhar();
    }

    // ── Escrever ──
    function mensagem(r) { return r.rede ? 'Sem rede: o registo não acabou de seguir. Tenta outra vez quando houver.' : r.message || 'Não consegui guardar. Tenta outra vez.'; }
    /** Manda um comando e relê. A mesma coisa outra vez (resposta perdida, fotografia que não seguiu) leva o mesmo número de pedido.
        blob: a fotografia. f: a peça aberta, quando é ela que se regista: o pedido é dela e, enquanto não se souber o fim, fica em S.pend.
        Devolve os dados da resposta, ou null (e diz porquê). */
    async function mandar(o, campos, blob, f, r0) {
      if (S.gravando) return null;
      if (!K.online()) { K.toast('Sem rede: nada ficou guardado. O que marcaste fica aqui.', { ms: 6000 }); return null; }
      var s0 = S, de = f || S, corpo = Object.assign({ obraId: o.id }, campos), ch, r; if (blob) corpo.fotos = [{ n: 1, tamanho: blob.tamanho, sha256: blob.sha256, tipo: blob.tipo }];
      ch = JSON.stringify(corpo); if (!de.ped || de.ped.ch !== ch) de.ped = { ch: ch, id: K.novoId() };
      if (f) { f.pend = f.pend || { o: o, r: r0, entrou: false }; S.pend[f.id] = f; }
      corpo.pedidoId = de.ped.id; S.gravando = true; redesenhar();
      try {
        r = await R.comando(K.deps(), corpo);
        if (r.ok) for (var u of r.data.uploads || []) if (!(await mandarFoto(u, blob))) { if (f && f.pend) f.pend.entrou = true; r = { ok: false, entrou: true, message: 'O registo entrou, mas a fotografia não seguiu. Toca outra vez no botão para a enviar.' }; break; }
      } catch (e) { r = { ok: false, rede: true }; }
      s0.gravando = false; if (S !== s0) return null;
      if (r.ok) { de.ped = null; if (f) acabou(f); }
      else {
        if (f && r.status >= 400 && r.status < 500 && [401, 403, 408, 429].indexOf(r.status) < 0) acabou(f);   // recusado: nada entrou
        var fa = R.falha(r); if (fa.tipo === 'login') { redesenhar(); K.talvezLogin({ accao: 'login', texto: fa.texto, revogado: fa.revogado }); return null; }
        K.toast(mensagem(r), { ms: 8000 });
        if (!r.entrou && (!r.status || r.status >= 500 || r.rede)) { redesenhar(); return null; }
      }
      await relerJa(); redesenhar(); return r.ok ? r.data : null;
    }
    function acabou(f) { f.pend = null; if (S.pend[f.id] === f) delete S.pend[f.id]; }
    async function relerJa() { for (var i = 0; S.lendo && i < 100; i++) await new Promise(function (f) { setTimeout(f, 50); }); await ler(true); }
    async function mandarFoto(u, x) {
      try { var put = await fetch(u.uploadUrl, { method: 'PUT', headers: { 'Content-Type': x.tipo }, body: x.blob }); return put.ok && (await R.foto(K.deps(), u.id, u.n)).ok; } catch (e) { return false; }
    }
    function folhaJuntar(o, k) {
      var mat = R.eMaterial(k), inp;
      K.folha({ titulo: mat ? 'Juntar material' : 'Juntar peças', sub: mat ? 'Uma linha por registo. Por exemplo: Perfis lacados · guia 4411' : 'Por exemplo: C.01-4559 a 4567, 4570', b: true, segura: function () { return !!(inp && inp.value.trim()); }, foco: function () { return inp; },
        corpo: function (cc) { inp = el('textarea', 'mv-campo curto'); inp.rows = 3; inp.id = 'qld-nums'; inp.setAttribute('aria-label', mat ? 'O que chegou' : 'Números das peças'); cc.appendChild(inp); },
        pe: function (p) {
          var w = el('div', 'mv-btns'); w.appendChild(btn('pri', 'Juntar', 'qld-juntar-ok', async function () {
            var l, fora = [], campos = { accao: 'juntar', impresso: k };
            if (mat) { l = inp.value.split('\n').map(function (x) { return x.trim().replace(/\s+/g, ' '); }).filter(Boolean); fora = l.filter(function (x) { return x.length > 80; }); if (fora.length) return K.toast('Cada linha tem no máximo 80 caracteres.'); }
            else { var n = R.lerPecas(inp.value); l = n.pecas; fora = n.fora; }
            if (fora.length) return K.toast('Não percebi: ' + fora.slice(0, 3).join(', ') + '. Escreve, por exemplo, C.01-4559 a 4567.', { ms: 8000 });
            if (!l.length) return K.toast(mat ? 'Escreve o que chegou.' : 'Escreve os números das peças.');
            if (l.length > R.POR_LOTE) return K.toast('No máximo ' + R.POR_LOTE + ' de cada vez.');
            if (!S.jun || S.jun.t !== inp.value) S.jun = { t: inp.value, l: l.map(function (x) { return mat ? { id: K.novoId(), titulo: x } : { id: K.novoId(), tipo: x.tipo, numero: x.numero }; }) };   // os mesmos ids numa segunda tentativa
            campos[mat ? 'itens' : 'pecas'] = S.jun.l;
            var d = await mandar(o, campos); if (!d) return;
            S.jun = null; K.fecharFolha();
            if (d.jaEstavam.length) K.toast((d.ids.length ? R.pl(d.ids.length, 'juntada', 'juntadas') + '. ' : '') + (d.jaEstavam.length === 1 ? d.jaEstavam[0] + ' já cá estava' : d.jaEstavam.length + ' já cá estavam'), { ms: 6000 });   // o que entrou vê-se na lista; o aviso tapava o «Tudo conforme»
          })); p.appendChild(w);
        } });
    }

    // ── Uma peça ──
    function obraDoReg(id) { return (dados() || { obras: [] }).obras.filter(function (o) { return o.registos.some(function (r) { return r.id === id; }); })[0] || null; }
    function fichaNova(o, r, foto) { return { id: r.id, versao: r.versao, vis: R.marcasDe(r), nota: r.estado === 'CORRIGIR' ? r.nota : '', foto: foto || null, prep: false, pieId: o && o.pie ? o.pie.id : '', ped: null, pend: null, pieNovo: false }; }
    function abrirPeca(id) {
      var r = R.regDe(dados(), id), t; if (!r) return;
      S.f = S.pend[id];
      if (!S.f) {
        S.f = fichaNova(obraDoReg(id), r); t = rascunhos()[id];
        if (t && t.versao === r.versao && t.vis) { S.f.vis = t.vis; S.f.nota = String(t.nota || ''); if (t.pieId) S.f.pieId = String(t.pieId); }
      }
      K.abrir('v-qld-peca'); window.scrollTo(0, 0);
    }
    /** As marcas por guardar desta conta: { <id do registo>: { versao, vis, nota, pieId } }. */
    function rascunhos() { var t = null; try { t = JSON.parse(lsLer(LS_RASC) || 'null'); } catch (e) { t = null; } return t && t.conta === String(K.contaId()) && t.m && typeof t.m === 'object' ? t.m : {}; }
    function porRascunho(id, x) {
      var m = rascunhos(), d = dados(); if (x) m[id] = x; else delete m[id];
      if (d) Object.keys(m).forEach(function (k) { if (k !== id && !R.regDe(d, k)) delete m[k]; });   // peças que já saíram da lista
      lsPor(LS_RASC, Object.keys(m).length ? JSON.stringify({ conta: String(K.contaId()), m: m }) : '');
    }
    function rascunho() { var f = S.f; if (f) porRascunho(f.id, { versao: f.versao, vis: f.vis, nota: f.nota, pieId: f.pieId }); }
    /** Mudou alguma coisa: o que ia seguir já não é o que está à vista. */
    function mexeu(f) { if (f.pend) acabou(f); f.pieNovo = false; }
    function marcar(id, v) { var f = S.f; mexeu(f); if (f.vis[id] === v) delete f.vis[id]; else f.vis[id] = v; rascunho(); desenhar('v-qld-peca'); }
    /** O PIE mudou com a peça por começar: as marcas eram dos pontos da revisão anterior. A nota e a fotografia ficam. */
    function acertarPie(f, o, r) {
      if (!r || f.pend) return;
      if (R.pieMudou(o, r, f.pieId)) { if (Object.keys(f.vis).length) { f.vis = {}; f.pieNovo = true; porRascunho(f.id, null); } f.pieId = o.pie.id; }
      else if (!f.pieId && o && o.pie) f.pieId = o.pie.id;
    }
    function corpoPeca(sv) {
      var f = S.f, at = f && R.regDe(dados(), f.id), o = at && obraDoReg(at.id); if (f) acertarPie(f, o, at);
      // Com o registo por acabar de seguir vê-se a peça como estava quando se tocou no botão, não como o servidor já a tem.
      var r = f && f.pend ? f.pend.r : at, preso = !!(f && f.pend) && (S.gravando || f.pend.entrou || !at || at.versao !== f.versao); if (r && !o) o = f.pend && f.pend.o;
      var c = el('div'), w = el('div', 'qld-corpo com-barra'); sv.appendChild(c); c.appendChild(w); if (!r) return;
      var fi = R.ficha(o, r), imp = R.impressoDe(o, r.impresso), fab = !fi.re, tem = !!f.foto || (r.estado === 'CORRIGIR' && r.fotos > 0);
      var sb = el('p', 'qld-txt', [o.nome, fi.re ? 'Verificar de novo' : (imp ? imp.nome + ' (' + imp.cod + ')' : r.impresso), 'PIE ' + (r.pieRevisao || (o.pie ? o.pie.revisao : ''))].join(' · ')); sb.style.padding = '0'; w.appendChild(sb);
      if (r.versao !== f.versao) { var av = cartao('qld-mudou'); frase(av, 'Esta peça já foi registada entretanto.'); var pv = el('div', 'qld-pad'); pv.appendChild(btn('', 'Ver como está', 'qld-reabrir', function () { porRascunho(r.id, null); S.f = fichaNova(o, r, f.foto); desenhar('v-qld-peca'); })); av.appendChild(pv); w.appendChild(av); }
      if (preso && !S.gravando) { var pr = cartao('qld-seguir'); frase(pr, f.pend.entrou ? 'O registo entrou; a fotografia ainda não seguiu. Toca no botão para a enviar.' : 'Este registo ainda não acabou de seguir. Toca no botão para o acabar.'); w.appendChild(pr); }
      if (f.pieNovo) { var pn = cartao('qld-pie-novo'); frase(pn, 'O PIE desta obra mudou para a ' + (o.pie ? o.pie.revisao : 'revisão nova') + '. Tirei as marcas que tinhas: vê os pontos outra vez.'); w.appendChild(pn); }
      if (fi.re && r.nota) { var nr = cartao('qld-antes', 'O que estava mal'); nr.appendChild(el('p', 'qld-txt', r.nota)); w.appendChild(nr); }
      function ponto(s, id, texto) {
        var d = el('div', 'qld-lin' + (f.vis[id] === 'x' ? ' mau' : '')), out = id === R.OUTRO;
        if (out) d.appendChild(el('span', 'qld-sel', texto));
        else { var lb = el('label', 'qld-sel'), i = el('input'); i.type = 'checkbox'; i.checked = f.vis[id] === 'c'; i.setAttribute('data-k', 'v-' + id); i.disabled = preso; i.addEventListener('change', function () { marcar(id, 'c'); }); lb.appendChild(i); lb.appendChild(el('span', null, texto)); d.appendChild(lb); }
        var ops = [['x', 'Corrigir', 'Corrigir: ']]; if (fab && !out) ops.push(['na', 'N/A', 'Não aplicável: ']);
        ops.forEach(function (p) { var b = bt('qld-op', p[1]); b.setAttribute('data-op', p[0]); b.setAttribute('data-k', p[0] + '-' + id); b.setAttribute('aria-pressed', String(f.vis[id] === p[0])); b.setAttribute('aria-label', p[2] + texto); b.disabled = preso; b.addEventListener('click', function () { marcar(id, p[0]); }); d.appendChild(b); });
        s.appendChild(d);
      }
      R.grupos(fi.pontos).forEach(function (g, n) { var s = cartao('qld-g' + n, fi.re && !g.g ? 'O que foi corrigido' : g.g); g.l.forEach(function (p) { ponto(s, p.id, p.t); }); w.appendChild(s); });
      var so = cartao('qld-outra'); ponto(so, R.OUTRO, 'Outra coisa'); w.appendChild(so);
      var k = R.conta(fi, f.vis), fal = R.falta(f.vis, f.nota, tem), p;
      if (k.x) {
        var s2 = cartao('qld-corrigir', 'O que há para corrigir'), pd = el('div', 'qld-pad'), ta = el('textarea', 'mv-campo curto'), lab = el('label', 'mv-btn ghost qld-foto-b'), fi2 = el('input');
        ta.rows = 2; ta.maxLength = 500; ta.id = 'qld-nota'; ta.setAttribute('data-k', 'qld-nota'); ta.setAttribute('aria-label', 'Nota'); ta.placeholder = f.vis[R.OUTRO] === 'x' ? 'Escreve o que está mal' : 'Nota (se quiseres)'; ta.value = f.nota; ta.disabled = preso;
        ta.addEventListener('input', function () { mexeu(f); f.nota = ta.value; rascunho(); p.textContent = R.nota(fi, f.vis, R.falta(f.vis, f.nota, tem)); }); pd.appendChild(ta);
        if (f.foto) { var im = el('img', 'qld-foto'); im.alt = 'A fotografia'; im.src = f.foto.url; pd.appendChild(im); }
        lab.appendChild(ic('cam')); lab.appendChild(el('span', null, f.prep ? 'A preparar…' : f.foto ? 'Trocar a fotografia' : tem ? 'Já tem fotografia. Juntar outra' : 'Tirar fotografia')); fi2.type = 'file'; fi2.accept = 'image/*'; fi2.id = 'qld-foto'; fi2.setAttribute('capture', 'environment'); fi2.setAttribute('data-k', 'qld-foto'); fi2.disabled = preso;
        fi2.addEventListener('change', async function () {
          var file = fi2.files && fi2.files[0], x = null; if (!file) return; f.prep = true; desenhar('v-qld-peca');
          try { x = await K.A.comprimir(file); } catch (e) { K.toast((e && e.message) || 'Não consegui abrir esta foto.'); }
          f.prep = false; if (x) { x.url = URL.createObjectURL(x.blob); S.urls.push(x.url); mexeu(f); f.foto = x; } if (S.f === f && K.vista() === 'v-qld-peca') desenhar('v-qld-peca');
        }); lab.appendChild(fi2); pd.appendChild(lab); s2.appendChild(pd); w.appendChild(s2);
      }
      var hx = el('div', 'qld-corr-b'); w.appendChild(hx);
      function lk(t, kk, fn) { var b = bt('mv-link', t); b.setAttribute('data-k', kk); b.addEventListener('click', fn); hx.appendChild(b); }
      if (!at) { /* saiu da lista: só falta acabar de seguir */ } else if (at.estado !== 'POR_FAZER') lk('Percurso', 'qld-per', function () { folhaPercurso(at); });
      else lk('Foi engano: tirar da lista', 'qld-tirar', function () { confirmar('Tirar da lista?', r.nome + ' sai da lista. Só se tira o que ainda não tem registos.', 'Tirar', async function () { if (await mandar(o, { accao: 'retirar', de: ver([at]) })) { porRascunho(r.id, null); K.toast(r.nome + ': tirada da lista'); } }); });
      var br = el('div', 'qld-barra'); p = el('p', null, R.nota(fi, f.vis, fal)); p.id = 'qld-aviso'; p.setAttribute('role', 'status'); br.appendChild(p);
      var g = btn('pri', S.gravando ? 'A guardar…' : R.botao(fi, f.vis), 'qld-guardar', function () { guardar(o, r, fi, tem); }); g.disabled = S.gravando || r.versao !== f.versao; br.appendChild(g); c.appendChild(br);
    }
    async function guardar(o, r, fi, tem) {
      var f = S.f, fal = R.falta(f.vis, f.nota, tem); if (S.gravando) return;
      if (f.prep) return K.toast('A fotografia ainda está a preparar.');
      if (fal) return K.toast(fal + '.');
      var c = R.corpoRegistar(fi, f.vis, f.nota), x = R.conta(fi, f.vis).x; if (!x) delete c.nota;
      // O PIE que segue é o das marcas (f.pieId), nunca o que entrou entretanto. Os pontos e a versão ficam presos ao pedido (r0).
      var r0 = f.pend ? r : Object.assign({}, r, r.pieId ? {} : { pieId: f.pieId, pieRevisao: o.pie ? o.pie.revisao : '', exigidos: R.pontosDe(o, r) });
      var d = await mandar(o, Object.assign({ accao: 'registar', de: ver([r]), pieId: f.pieId || r.pieId }, c), x ? f.foto : null, f, r0);
      if (!d) return;
      porRascunho(f.id, null); K.toast(R.dito(r.nome, d.estado, fi, c));
      if (S.f === f) { S.f = null; if (K.vista() === 'v-qld-peca') K.voltar(); }
    }
    async function folhaPercurso(r) {
      K.folha({ titulo: r.nome, sub: 'Percurso na fábrica', b: true, alta: true, corpo: function (cc) {
        var cx = el('div'), s0 = S; cx.id = 'qld-percurso'; cx.appendChild(el('p', 'mv-folha-txt', 'A ler…')); cc.appendChild(cx);
        R.percurso(K.deps(), r.id).then(function (x) {
          if (S !== s0 || !document.contains(cx)) return; limpar(cx);
          if (!x.ok) { cx.appendChild(el('p', 'mv-folha-txt', x.rede ? 'Sem rede não consigo ler o percurso.' : x.message || 'Não consegui ler o percurso.')); return; }
          R.linhasPercurso(x.data.percurso).forEach(function (l) {
            var d = el('div', 'qld-per'); d.appendChild(el('b', null, l.titulo)); if (l.sub) d.appendChild(el('small', null, l.sub)); d.appendChild(el('small', null, [quando(l.em), l.quem].filter(Boolean).join(' · '))); cx.appendChild(d);
            l.fotos.forEach(async function (f) { try { var res = await fetch(f.url); if (!res.ok) return; var u = URL.createObjectURL(await res.blob()); S.urls.push(u); var im = el('img', 'qld-foto'); im.alt = 'Fotografia: ' + (l.sub || l.titulo); im.src = u; d.appendChild(im); } catch (e) { d.appendChild(el('small', null, 'Não consegui ler a fotografia.')); } });
          });
        });
      } });
    }
    function quando(iso) { var x = new Date(iso); if (isNaN(x)) return ''; var z = function (n) { return ('0' + n).slice(-2); }; return D.textoDiaMes(x.getFullYear() + '-' + z(x.getMonth() + 1) + '-' + z(x.getDate())) + ', ' + z(x.getHours()) + ':' + z(x.getMinutes()); }

    // ── A casca ──
    function viva(v) { return qualidade() && (v !== 'v-qld-lista' || !!S.lista) && (v !== 'v-qld-peca' || !!(S.f && (S.f.pend || R.regDe(dados(), S.f.id)))); }
    function desenhar(v) {
      if (v === 'v-qld-peca' && !viva(v)) return;
      pintar(v, v === 'v-qualidade' ? function (sv) { var c = el('div'), w = el('div', 'qld-corpo'); c.appendChild(w); sv.appendChild(c); corpoResumo(w); ler(false); } : v === 'v-qld-lista' ? corpoLista : corpoPeca);
    }
    function titulo(v) { return v === 'v-qld-lista' ? tituloLista() : v === 'v-qld-peca' ? ((S.f && (R.regDe(dados(), S.f.id) || (S.f.pend && S.f.pend.r))) || {}).nome || '' : ''; }
    function aoSair() { S.urls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* já saiu */ } }); S = novo(); VISTAS.forEach(function (v) { if ($(v)) limpar($(v)); }); }
    function aoMudarRede() { if (K.online()) ler(true); redesenhar(); }
    return { VISTAS: VISTAS, ROTULO: { 'v-qualidade': 'Qualidade', 'v-qld-lista': 'Lista', 'v-qld-peca': 'Peça' }, TITULO: { 'v-qualidade': 'Registos de qualidade' }, titulo: titulo, viva: viva, desenhar: desenhar, ativo: ativo, qualidade: qualidade, aSaber: aSaber, ler: ler,
      desenharHoje: desenharHoje, linhaMais: linhaMais, redesenhar: function () { var v = K.vista(); if (VISTAS.indexOf(v) >= 0 && K.A.vista() === v && viva(v)) desenhar(v); }, apagarCopia: apagarCopia, aoSair: aoSair, aoMudarRede: aoMudarRede };
  }
  self.DoeMovelQldEcra = { criar: criar };
}());
