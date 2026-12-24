/* DOE · Telemóvel — a planta da obra (24 dez 2026, protótipo aprovado pelo Pedro): o mapa em ecrã inteiro (v-planta), o cartão no
   Hoje, «Marcar na planta» ao registar, e o sítio nos formulários, nas listas e nas folhas dos trabalhos e dos bloqueios.
   O mapa é o do computador (planta-mapa.js, gerado); a lógica é planta.js; a casca dá-me o kit (`K`, casca.js › kitTf).
   - só aparece onde o servidor tem a planta e a obra tem desenhos (juntam-se no computador);
   - registar no sítio tocado funciona sem rede (a marca vai na fila com o registo); mudar o sítio de um que já existe pede rede;
   - os desenhos guardam-se neste telemóvel (base própria, por conta) e saem ao «Sair»;
   - o HTML do mapa leva os textos escapados e as posições em data-css: a CSP não aceita estilos escritos. */
(function () {
  'use strict';
  var P = self.DoeMovelPl, M = self.PobMapa, D = self.DoeMovelDiario;
  if (!P || !M || !D) return;
  var BASE = 'doe-movel-planta', LOJA = 'imagens';

  /** As imagens dos desenhos em disco. Sem base (modo privado), ficam só em memória. */
  function armazem() {
    var p = null;
    function db() {
      if (!p) p = new Promise(function (res) {
        if (typeof indexedDB === 'undefined') return res(null);
        var q; try { q = indexedDB.open(BASE, 1); } catch (e) { return res(null); }
        q.onupgradeneeded = function () { q.result.createObjectStore(LOJA); };
        q.onsuccess = function () { res(q.result); }; q.onerror = q.onblocked = function () { res(null); };
      });
      return p;
    }
    function tx(modo, fn) { return db().then(function (b) { if (!b) return null; return new Promise(function (res) { try { var t = b.transaction(LOJA, modo), q = fn(t.objectStore(LOJA)); t.oncomplete = function () { res(q ? q.result : null); }; t.onerror = t.onabort = function () { res(null); }; } catch (e) { res(null); } }); }); }
    return {
      ler: function (k) { return tx('readonly', function (s) { return s.get(k); }); }, chaves: function () { return tx('readonly', function (s) { return s.getAllKeys(); }).then(function (l) { return l || []; }); },
      guardar: function (k, v) { return tx('readwrite', function (s) { s.put(v, k); }); }, apagar: function (ks) { return tx('readwrite', function (s) { ks.forEach(function (k) { s.delete(k); }); }); }, limpar: function () { return tx('readwrite', function (s) { s.clear(); }); },
    };
  }

  function criar(K) {
    var novo = function () { return { ob: '', mapa: null, elOb: '', de: false, novo: false, voo: {}, lido: {}, urls: {}, fora: false, imgs: {}, aGuardar: {}, trazidas: {}, vistos: {}, d: {}, minhas: {} }; };
    var S = novo(), arm = armazem(), el = K.el, bt = K.bt, ic = K.ic, $ = function (id) { return document.getElementById(id); };

    // ── Os dados ──
    function copia(ob) { return P.de(K.cache(), ob); }
    function podeRegistar(ob) { return K.podeReg('tf', ob) || K.podeReg('bc', ob); }
    /** Os registos por enviar desta conta. Os sítios deles ficam em S.minhas até a planta se ler outra vez: um registo entregue sai da fila, e
        a marca dele não pode desaparecer do mapa entretanto. */
    function filaDe() {
      var l = K.fila().filter(function (q) { return (q.tipo === 'tf' || q.tipo === 'bc') && q.contaId === K.contaId() && q.estado !== 'entregue' && !K.apagar[q.id]; });
      l.forEach(naFila);
      return l;
    }
    function naFila(q) { if (q.accao === 'criar' && (q.tipo === 'tf' || q.tipo === 'bc') && q.campos && q.campos.marca) S.minhas[(q.tipo === 'bc' ? 'BC|' : 'TF|') + q.registoId] = { ob: q.obraId, m: q.campos.marca }; }
    /** Os sítios que registei nesta obra e que já saíram da fila (entregues, ou desfeitos): a próxima leitura traz os que ficaram. */
    function entregues(ob) { var f = {}; filaDe().forEach(function (q) { f[(q.tipo === 'bc' ? 'BC|' : 'TF|') + q.registoId] = true; }); return Object.keys(S.minhas).filter(function (k) { return S.minhas[k].ob === ob && !f[k]; }); }
    function dadosDe(ob) {
      var x = copia(ob); if (!x) return null;
      if (S.d[ob]) return S.d[ob];
      var te = K.tf(), be = K.bc();
      var fila = filaDe(), d = P.dados({ data: x.data, tfs: te && te.registosDe(ob), bcs: be && be.registosDe(ob), hoje: K.hojeDia().dia, podeRegistar: podeRegistar(ob), fila: fila });
      Object.keys(S.minhas).forEach(function (k) { if (S.minhas[k].ob === ob && !d.marcas[k]) d.marcas[k] = S.minhas[k].m; });
      return S.d[ob] = d;
    }
    function tem(ob) { var x = !S.fora && copia(ob); return !!(x && P.temPlantas(x.data)); }
    /** Lê a planta da obra (uma vez por minuto; forcar: já). Resolve com true se há desenhos. Nunca falha. */
    function ler(ob, forcar) {
      if (!ob || S.fora || !K.tem('trabalhos') || !K.temHojeMv() || !K.online() || !K.A.sessaoValida()) return Promise.resolve(tem(ob));
      if (S.voo[ob]) return forcar ? S.voo[ob].then(function () { return ler(ob, true); }) : S.voo[ob];
      if (!forcar && Date.now() - (S.lido[ob] || 0) < P.VALE) return Promise.resolve(tem(ob));
      var eu = S, conta = K.contaId(), saem = entregues(ob), antes = JSON.stringify((copia(ob) || {}).data || null);
      return S.voo[ob] = P.ler(K.deps(), ob).then(function (r) {
        delete eu.voo[ob];
        if (S !== eu || K.contaId() !== conta) return false;
        S.lido[ob] = Date.now();
        if (!r.ok) { if (P.porInstalar(r)) S.fora = true; if (S.fora || r.status === 403) { if (K.cache().pl) delete K.cache().pl[ob]; K.gravarCache(); redesenhar(); } return tem(ob); }
        S.urls[ob] = { em: Date.now(), u: P.urls(r.data) };
        saem.forEach(function (k) { delete S.minhas[k]; });
        P.guardar(K.cache(), ob, r.data); K.gravarCache(); podar(ob, r.data); guardarTodas(ob, r.data);
        if (JSON.stringify(copia(ob).data) !== antes) { redesenhar(); K.redesenharHoje(); }
        return tem(ob);
      });
    }
    /** Os trabalhos e os bloqueios da obra, se ainda não estão neste telemóvel. */
    function lerListas(ob, sempre) {
      var te = K.tf(), be = K.bc(), l = [];
      if (te && te.disponivel() && (sempre || !te.registosDe(ob))) l.push(te.lerDe(ob)); if (be && be.disponivel() && (sempre || !be.registosDe(ob))) l.push(be.lerDe(ob));
      return Promise.all(l);
    }

    // ── As imagens: as deste telemóvel primeiro ──
    function imagem(ob, p, n) {
      var k = K.contaId() + '|' + ob + '|' + p.id + '|' + n, eu = S;
      if (!S.imgs[k]) S.imgs[k] = arm.ler(k).then(async function (b) { b = b || await trazer(ob, p, n); return b && S === eu ? URL.createObjectURL(b) : ''; }).catch(function () { return ''; }).then(function (u) { if (!u) delete eu.imgs[k]; return u; });
      return S.imgs[k];
    }
    /** Os bytes de uma imagem, do servidor, que ficam guardados neste telemóvel; null se não vierem. */
    async function trazer(ob, p, n) {
      var eu = S, u = S.urls[ob], k = K.contaId() + '|' + ob + '|' + p.id + '|' + n;
      if (!u || Date.now() - u.em > P.VALE_URL) { await ler(ob, true); u = S.urls[ob]; }
      u = u && u.u[p.id + '|' + n]; if (!u || S !== eu) return null;
      var r = await fetch(u); if (!r.ok) return null;
      var b = await r.blob(); if (S !== eu) return null;
      arm.guardar(k, b); return b;
    }
    /** Com rede, guarda a imagem pequena de cada desenho em uso, uma de cada vez: a planta abre depois sem rede. */
    async function guardarTodas(ob, d) {
      var eu = S, pre = K.contaId() + '|' + ob + '|'; if (S.aGuardar[ob]) return; S.aGuardar[ob] = true;
      try {
        var ha = await arm.chaves(), l = d.plantas.filter(function (p) { return p.estado === 'ATIVA' && p.imagens.length && ha.indexOf(pre + p.id + '|' + p.imagens[0].n) < 0; });
        for (var i = 0; i < l.length && S === eu && K.online(); i++) { var n = l[i].imagens[0].n, k = pre + l[i].id + '|' + n; if (!S.imgs[k] && !S.trazidas[k] && await trazer(ob, l[i], n)) eu.trazidas[k] = true; }
      } catch (e) { /* fica para a próxima leitura */ } finally { delete eu.aGuardar[ob]; }
    }
    /** Saem deste telemóvel os desenhos que já não servem e os de outra conta. */
    function podar(ob, d) {
      var pre = K.contaId() + '|', vivas = {};
      d.plantas.forEach(function (p) { if (p.estado === 'ATIVA') vivas[p.id] = true; });
      arm.chaves().then(function (ks) { var fora = ks.filter(function (k) { if (k.indexOf(pre) !== 0) return true; var r = k.slice(pre.length); return r.indexOf(ob + '|') === 0 && !vivas[r.slice(ob.length + 1).replace(/\|\d+$/, '')]; }); if (fora.length) arm.apagar(fora); });
    }

    // ── O mapa (v-planta) ──
    /** o: { ver: a chave de um problema, marcar: 'novo' ou a chave, marca, issueId, daFolha }. */
    function abrir(ob, o) {
      o = o || {};
      if (!tem(ob)) { K.toast('Ainda não tenho a planta desta obra neste telemóvel.'); return; }
      if (o.marcar && o.marcar !== 'novo' && !K.online()) { K.toast('Mudar o sítio na planta precisa de rede.'); return; }
      S.ob = ob; S.de = !!o.marcar; S.novo = o.marcar === 'novo' && o.form ? o.form : null;
      if (S.mapa && S.elOb !== ob) largar();
      var velho = !!S.mapa;
      K.abrir('v-planta', false, !!o.daFolha);
      if (!S.mapa) return;
      if (o.marcar) S.mapa.marcar(o.marcar, o.marca || null, o.issueId || ''); else if (o.ver) S.mapa.ir(o.ver); else if (velho) { S.mapa.st.alvo = ''; S.mapa.st.q = ''; S.mapa.limpar(); }
      ler(ob); lerListas(ob, K.online());
      if (!K.online()) K.toast('Sem rede: a planta é a ' + D.textoDados(copia(ob).lidoEm, new Date()) + '.');
    }
    function largar() { S.mapa = null; S.elOb = ''; var v = $('v-planta'); if (v) K.limpar(v); }
    function desenhar() {
      var v = $('v-planta'), ob = S.ob; if (!v || !ob) return;
      if (!dadosDe(ob)) { K.voltar(); return; }
      if (!S.mapa || S.elOb !== ob) {
        K.limpar(v); var cx = el('div', 'pob-caixa-mv'), u = null; v.appendChild(cx); S.elOb = ob;
        S.mapa = M.criar(cx, { tipo: 'mv', dados: function () { return u = dadosDe(ob) || u; }, imagem: function (p, n) { return imagem(ob, p, n); }, semRede: function () { return !K.online(); }, info: function (t) { K.toast(t); }, voltar: function () { K.voltar(); },
          registar: function (m, id) { registar(ob, m, id); }, marcar: function (k) { if (k !== 'novo' && !K.online()) { K.toast('Mudar o sítio na planta precisa de rede.'); return; } S.de = false; S.novo = null; S.mapa.marcar(k); },
          marcado: function (k, m) { marcado(ob, k, m); }, cancelou: function () { S.novo = null; if (S.de) { S.de = false; K.voltar(); } else S.mapa.pintar(); }, abrir: function (k) { abrirProblema(ob, k); } });
      }
      if (entregues(ob).length) ler(ob, true);
      var d = dadosDe(ob), pin = S.mapa.st.pin, k = pin && !S.mapa.st.alvo && Object.keys(d.marcas).filter(function (x) { var m = d.marcas[x]; return x.slice(0, 4) !== 'LOC|' && m.plantaId === pin.plantaId && Math.abs(m.x - pin.x) < 1e-4 && Math.abs(m.y - pin.y) < 1e-4; })[0];
      if (k && d.probs.some(function (r) { return r.k === k; })) S.mapa.ir(k); else S.mapa.pintar();   // o que se acabou de registar ali já é um problema na planta
    }
    /** Mudou alguma coisa (a fila, uma leitura): o mapa redesenha-se onde está. */
    function redesenhar() { S.d = {}; filaDe(); if (S.mapa && K.vista() === 'v-planta' && K.A.vista() === 'v-planta' && tem(S.ob)) S.mapa.pintar(); }
    function abrirProblema(ob, k) { var id = k.slice(3); if (k.slice(0, 2) === 'TF') K.tf().abrirTrabalhoDe(ob, id); else K.bc().abrirBc(id, ob); }
    function registar(ob, m, id) {
      var o = { sitio: m, sitioLoc: id };
      if (K.podeReg('tf', ob)) K.tf().abrirForm(ob, o); else if (K.podeReg('bc', ob)) K.bc().abrirForm(ob, o);
    }
    function marcado(ob, k, m) {
      S.mapa.st.alvo = '';
      if (k !== 'novo') { gravar(ob, k, m); return; }
      var x = S.novo; S.novo = null; S.de = false; S.mapa.prender(m, M.localPerto(dadosDe(ob), M.sitio(dadosDe(ob), m)));
      if (x) { P.porSitio(x.f, dadosDe(ob), m); x.mudou(); K.voltar(); } else registar(ob, m);
    }
    /** Grava (m) ou tira (null) o sítio de um que já existe, com «Desfazer». */
    async function gravar(ob, k, m, desfaz) {
      var antes = dadosDe(ob).marcas[k] || null, eu = S, ped = String(K.novoId()).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 56), r = await P.comando(K.deps(), ob, k, m, ped);
      if (r.rede && S === eu && K.online()) r = await P.comando(K.deps(), ob, k, m, ped);   // o mesmo pedido: o servidor não grava duas vezes
      if (S !== eu) return;
      if (!r.ok) { K.toast(P.mensagem(r)); redesenhar(); return; }
      S.de = false; await ler(ob, true);
      if (S !== eu) return;
      if (S.mapa && S.elOb === ob && K.vista() === 'v-planta') { if (m) S.mapa.ir(k); else S.mapa.limpar(); }
      K.toast(desfaz ? 'Desfeito.' : !m ? 'A marca saiu da planta.' : antes ? 'Sítio mudado.' : 'Sítio marcado.', desfaz ? {} : { ms: 7000, desfazer: function () { gravar(ob, k, antes, true); } });
    }

    // ── No Hoje: o cartão da planta ──
    function cartaoHoje(ob) {
      ler(ob);
      if (!tem(ob)) return null;
      if (!S.vistos[ob]) { S.vistos[ob] = true; lerListas(ob).then(function () { S.d = {}; K.redesenharHoje(); }); }
      var d = dadosDe(ob), sec = el('section', 'mvb-cartao pob-ent'), b = bt('pob-ent-b'), tx = el('span', 'pob-ent-t'), t = el('span'), sub = P.textoResumo(P.resumo(d)), te = K.tf(), be = K.bc();
      if (!(te && te.registosDe(ob)) && !(be && be.registosDe(ob))) sub = 'Os problemas de cada local, piso a piso';   // ainda por ler: não se diz que não há
      sec.id = 'hd-planta'; b.id = 'hd-planta-b'; b.setAttribute('data-k', 'planta'); b.setAttribute('aria-label', 'Abrir a planta da obra. ' + sub);
      b.appendChild(mini(ob, d)); t.appendChild(el('b', null, 'Planta da obra')); t.appendChild(el('small', null, sub)); tx.appendChild(t); tx.appendChild(ic('chev')); b.appendChild(tx);
      b.addEventListener('click', function () { abrir(ob); });
      sec.appendChild(b); return sec;
    }
    /** Um bocado do desenho com mais problemas, com um ponto em cada um. */
    function mini(ob, d) {
      var cx = el('span', 'pob-mini'), ab = d.probs.filter(function (r) { return r.aberto && d.marcas[r.k]; }), melhor = null;
      cx.setAttribute('aria-hidden', 'true');
      M.pisos(d).concat(M.impl(d) || []).forEach(function (p) {
        var ps = ab.map(function (r) { var s = M.sitio(d, d.marcas[r.k]); if (!s || (p.tipo === 'PISO' && s.piso !== p.piso)) return null; var q = M.deMundo(p, s.w); return q.x >= 0 && q.y >= 0 && q.x <= 1 && q.y <= 1 ? { x: q.x, y: q.y, tom: r.tom } : null; }).filter(Boolean);
        if (!melhor || ps.length > melhor.ps.length) melhor = { p: p, ps: ps };
      });
      var p = melhor.p, a = p.acerto, ps = melhor.ps, xs = ps.map(function (q) { return q.x; }), ys = ps.map(function (q) { return q.y; });
      if (!ps.length) { xs = [a.a[0], a.b[0]]; ys = [a.a[1], a.b[1]]; }
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), larg = Math.min(1, Math.max((x1 - x0) * 1.5, (y1 - y0) * 4 * p.altura / p.largura, .3));
      var f = el('span', 'pob-mini-d'), im = el('img'); im.alt = '';
      f.style.width = 100 / larg + '%'; f.style.aspectRatio = p.largura + '/' + p.altura; f.style.transform = 'translate(' + -(x0 + x1) * 50 + '%,' + -(y0 + y1) * 50 + '%)';
      f.appendChild(im); ps.forEach(function (q) { var i = el('i', 'pob-t-' + (q.tom || 'nav')); i.style.left = q.x * 100 + '%'; i.style.top = q.y * 100 + '%'; f.appendChild(i); });
      cx.appendChild(f); if (p.imagens.length) imagem(ob, p, p.imagens[0].n).then(function (u) { if (u) im.src = u; });
      return cx;
    }
    function podeMarcar(ob) { return tem(ob) && dadosDe(ob).podeMarcar; }
    /** «Marcar na planta», em Registar: primeiro o sítio, depois o que falta. */
    function marcarNovo(ob) { abrir(ob, { marcar: 'novo' }); }

    // ── Nos formulários, nas listas e nas folhas ──
    function linha(tit, sub, fn, id) {
      var b = bt('mv-obra'), i = el('span', 'mv-obra-ic'), t = el('span', 'mv-obra-t'), a = el('span', 'mv-obra-acc'); b.id = id; b.setAttribute('data-k', id);
      i.appendChild(ic('pino')); b.appendChild(i); t.appendChild(el('span', 'mv-obra-n', tit)); t.appendChild(el('span', 'mv-obra-cod', sub)); b.appendChild(t); a.appendChild(ic('chev')); b.appendChild(a);
      b.addEventListener('click', fn); return b;
    }
    function link(txt, fn, k) { var b = bt('mv-link', txt); b.setAttribute('data-k', k); b.addEventListener('click', fn); return b; }
    function recorte(ob, m, rot, tom, fn) {
      var d = dadosDe(ob), h = M.recorteHtml(d, m, rot, tom); if (!h) return null;
      var b = bt('pob-rec'); b.setAttribute('aria-label', 'Ver na planta'); b.innerHTML = h; M.estilo(b); b.addEventListener('click', fn);
      var im = b.querySelector('[data-pob-im]'), p = M.planta(d, im.getAttribute('data-pob-im')); im.removeAttribute('data-pob-im');
      if (p && p.imagens.length) imagem(ob, p, p.imagens[p.imagens.length - 1].n).then(function (u) { if (u) im.src = u; });
      return b;
    }
    function onde(ob, m) { var d = dadosDe(ob); return (d && P.onde(d, m)) || 'marcado'; }
    function zonaForm(box, f, mudou) {
      var ob = f.obraId; if (!podeMarcar(ob)) return;
      var s = K.seccao('Na planta', 'Opcional', 'h-pl-form'), ir = function () { abrir(ob, { marcar: 'novo', marca: f.sitio && f.sitio.marca, issueId: f.loc && f.loc.issueId, form: { f: f, mudou: mudou } }); };
      if (!f.sitio) s.appendChild(linha('Marcar na planta', 'Mostra o sítio exato', ir, 'c-pl'));
      else {
        var r = recorte(ob, f.sitio.marca, 'aqui', '', ir), l = el('div', 'pob-form-l'); if (r) s.appendChild(r);
        l.appendChild(el('span', null, onde(ob, f.sitio.marca))); l.appendChild(link('Mudar', ir, 'pl-mudar'));
        l.appendChild(link('Tirar', function () { if (f.loc && f.loc.issueId === f.sitio.auto) f.loc = null; f.sitio = null; mudou(); }, 'pl-tirar')); s.appendChild(l);
      }
      box.appendChild(s);
    }
    function porSitio(f, m, id) { var d = dadosDe(f.obraId); if (d) P.porSitio(f, d, m, id); }
    /** Escolheu-se a Localização à mão; antes: o que lá estava, para o «Desfazer». */
    function localEscolhido(f, antes, mudou) {
      var d = dadosDe(f.obraId), s = f.sitio; if (!d || !P.deixaDeServir(f, d)) return;
      f.sitio = null; mudou();
      K.toast('A marca saiu da planta, porque o local é outro.', { ms: 7000, desfazer: function () { Object.assign(f, antes); f.sitio = s; mudou(); } });
    }
    function linhaVer(ob) { if (!tem(ob)) { return null; } var s = el('section', 'mv-sec'); s.appendChild(linha('Ver na planta', 'Onde está cada problema', function () { abrir(ob); }, 'b-pl-ver')); return s; }
    /** «Na planta», na folha de um trabalho ou de um bloqueio. rl: a linha rótulo · valor da folha. */
    function naFolha(cc, k, reg, rl) {
      var ob = reg.obraId; if (!tem(ob)) return;
      var d = dadosDe(ob), m = d.marcas[k], s = m && M.sitio(d, m), cá = K.vista() === 'v-planta', r = d.probs.filter(function (x) { return x.k === k; })[0], pode = r && r.aberto && d.podeMarcar && !reg.porEnviar;
      if (!s && !pode) return;
      cc.appendChild(rl('Na planta', s ? P.onde(d, m) : 'por marcar'));
      if (s && !cá && r) { var x = recorte(ob, m, r.curto, r.tom, function () { abrir(ob, { ver: k }); }); if (x) cc.appendChild(x); }
      if (pode) cc.appendChild(link(s ? 'Mudar o sítio na planta' : 'Marcar na planta', function () { if (cá) { K.fecharFolha(); S.de = false; S.mapa.marcar(k); } else abrir(ob, { marcar: k }); }, 'pl-marcar'));
    }
    function aoSair() { Object.keys(S.imgs).forEach(function (k) { S.imgs[k].then(function (u) { if (u && URL.revokeObjectURL) URL.revokeObjectURL(u); }); }); largar(); S = novo(); arm.limpar(); }

    return { VISTAS: ['v-planta'], ROTULO: { 'v-planta': 'Planta' }, TITULO: { 'v-planta': 'Planta da obra' }, tem: tem, ler: ler, abrir: abrir, desenhar: desenhar, redesenhar: redesenhar, naFila: naFila, viva: function () { return !!S.ob && tem(S.ob); },
      cartaoHoje: cartaoHoje, podeMarcar: podeMarcar, marcarNovo: marcarNovo, zonaForm: zonaForm, porSitio: porSitio, localEscolhido: localEscolhido, linhaVer: linhaVer, naFolha: naFolha, onde: onde, aoSair: aoSair, _estado: function () { return S; } };
  }
  self.DoeMovelPlEcra = { criar: criar };
}());
