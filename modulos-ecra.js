/* DOE · Telemóvel — os módulos montados no alçado: o ecrã (24 dez 2026, protótipo aprovado pelo Pedro). O cartão no Hoje, o alçado
   para marcar o que se montou e, logo a seguir, o registo de qualidade («Tudo conforme» ou «Tem um problema»).
   - só aparece onde o servidor tem os módulos e a obra tem alçados (preparam-se no computador);
   - marcar e registar funcionam sem rede (fila deste telemóvel, por conta); a fotografia precisa de rede. */
(function () {
  'use strict';
  var P = self.DoeMovelMd, D = self.DoeMovelDiario;
  if (!P || !D) return;
  var FILA = 'doe-movel-modulos:', RECUSADOS = 'doe-movel-modulos-recusados:';
  var MOTIVOS = { MUDOU: 'mudou entretanto', NAO_EXISTE: 'já não está no alçado', TRANSICAO_INVALIDA: 'já não está montado', SEM_PAPEL: 'não o podes mudar' };

  function criar(K) {
    var el = K.el, bt = K.bt, ic = K.ic, $ = function (id) { return document.getElementById(id); };
    var novo = function () { return { ob: '', al: '', sel: {}, dia: '', voo: {}, lido: {}, fora: false, aEnviar: false, ger: 0, blobs: {}, relogio: 0, semFoto: false }; };
    var S = novo();

    // ── A fila (localStorage, por conta) ──
    function filaDe() { try { var l = JSON.parse(localStorage.getItem(FILA + K.contaId()) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
    function gravarFila(l) { try { if (l.length) localStorage.setItem(FILA + K.contaId(), JSON.stringify(l)); else localStorage.removeItem(FILA + K.contaId()); return true; } catch (e) { return false; } }

    function recusadosDe() { try { var l = JSON.parse(localStorage.getItem(RECUSADOS + K.contaId()) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
    function gravarRecusados(l) { try { if (l.length) localStorage.setItem(RECUSADOS + K.contaId(), JSON.stringify(l.slice(-50))); else localStorage.removeItem(RECUSADOS + K.contaId()); } catch (e) { /* fica só o aviso */ } }
    /** O que o servidor não aceitou fica à vista até a pessoa dispensar. */
    function recusar(ob, lista, motivoDe) {
      var d = copia(ob), l = recusadosDe();
      lista.forEach(function (x) { var m = d && d.data.modulos.filter(function (y) { return y.id === x.id; })[0], ref = x.ref || (m && m.ref) || '?'; l = l.filter(function (y) { return y.ref !== ref; }); l.push({ ref: ref, motivo: motivoDe || MOTIVOS[x.motivo] || 'o servidor recusou' }); });
      gravarRecusados(l);
      // A cópia deste telemóvel está velha: relê-se já.
      var eu = S; S.lido[ob] = 0; setTimeout(function () { if (S === eu) ler(ob, true); }, 0);
      K.toast(lista.length === 1 ? 'Um registo de módulo não foi aceite.' : lista.length + ' registos de módulos não foram aceites.', { ms: 8000 });
    }

    function copia(ob) { return P.de(K.cache(), ob); }
    function dados(ob) { var x = copia(ob); return x ? P.comFila(x.data, filaDe()) : null; }
    function tem(ob) { var x = !S.fora && copia(ob); return !!(x && P.alcados(x.data).length); }
    function pode(ob) { var x = copia(ob); return !!(x && x.data.podeMarcar); }

    function ler(ob, forcar) {
      if (!ob || S.fora || !K.tem('trabalhos') || !K.temHojeMv() || !K.online() || !K.A.sessaoValida()) return Promise.resolve(tem(ob));
      if (S.voo[ob]) return forcar ? S.voo[ob].then(function () { return ler(ob, true); }) : S.voo[ob];
      if (!forcar && Date.now() - (S.lido[ob] || 0) < P.VALE) return Promise.resolve(tem(ob));
      var eu = S, conta = K.contaId(), antes = JSON.stringify((copia(ob) || {}).data || null), ger = 0;
      return S.voo[ob] = enviar().then(function () { ger = eu.ger; return P.ler(K.deps(), ob); }).then(function (r) {
        delete eu.voo[ob];
        // Saiu um registo enquanto se lia: esta leitura pode ser de antes dele. Lê-se outra vez.
        if (S === eu && r.ok && ger !== eu.ger) return ler(ob, true);
        if (S !== eu || K.contaId() !== conta) return false;
        S.lido[ob] = Date.now();
        if (!r.ok) { if (P.porInstalar(r)) S.fora = true; if (S.fora || r.status === 403) { if (K.cache().md) delete K.cache().md[ob]; K.gravarCache(); redesenhar(); K.redesenharHoje(); } return tem(ob); }
        P.guardar(K.cache(), ob, r.data); K.gravarCache();
        if (JSON.stringify(copia(ob).data) !== antes) { redesenhar(); K.redesenharHoje(); }
        return tem(ob);
      });
    }
    /** Aplica à cópia deste telemóvel o que o servidor devolveu. */
    function aplicar(ob, modulos) {
      var x = copia(ob); if (!x) return;
      (modulos || []).forEach(function (n) { x.data.modulos.forEach(function (m) { if (m.id === n.id) Object.assign(m, n); }); });
      K.gravarCache();
    }
    /** A fotografia de um registo, depois de o servidor o ter aceite. true se chegou. */
    async function mandarFoto(u, x) {
      try {
        var put = await fetch(u.uploadUrl, { method: 'PUT', headers: { 'Content-Type': x.tipo }, body: x.blob });
        return put.ok && (await D.pedir(K.deps(), 'POST', '/movel/modulos/foto', { id: u.id, n: u.n })).ok;
      } catch (e) { return false; }
    }
    /** Envia a fila, por ordem. O que o servidor recusar fica à vista; sem rede (ou servidor em baixo) tenta-se outra vez. */
    function enviar() {
      if (S.aEnviar) return S.aEnviar;
      var eu = S, conta = K.contaId();
      if (!filaDe().length || !K.online() || !K.A.sessaoValida()) return Promise.resolve();
      return S.aEnviar = (async function () {
        for (;;) {
          var q = filaDe()[0]; if (!q || S !== eu || K.contaId() !== conta) break;
          var ped = q.corpo.pedidoId, x = eu.blobs[ped], corpo = q.corpo;
          // A fotografia vive só em memória: se a página se fechou, o registo segue sem ela.
          if (corpo.fotos && !x) { corpo = Object.assign({}, corpo); delete corpo.fotos; K.toast('O problema segue sem a fotografia, porque a app foi fechada. Junta-a outra vez em «Alterar o registo».', { ms: 9000 }); }
          var r = await P.comando(K.deps(), corpo);
          if (S !== eu || K.contaId() !== conta) break;
          if (!r.ok && P.tentaDepois(r)) { if (!r.rede && r.status !== 401 && !eu.relogio) eu.relogio = setTimeout(function () { eu.relogio = 0; if (S === eu) enviarEMostrar(); }, 30000); break; }
          var u = r.ok && x ? (r.data.uploads || [])[0] : null;
          if (u && !(await mandarFoto(u, x))) K.toast('O problema ficou registado, mas a fotografia não seguiu.', { ms: 8000 });
          if (S !== eu || K.contaId() !== conta) break;
          delete eu.blobs[ped];
          gravarFila(filaDe().filter(function (y) { return y.corpo.pedidoId !== ped; }));
          eu.ger++;
          if (r.ok) { aplicar(corpo.obraId, r.data.modulos); if ((r.data.recusados || []).length) recusar(corpo.obraId, r.data.recusados); }
          else { eu.lido[corpo.obraId] = 0; recusar(corpo.obraId, corpo.ids.map(function (id) { return { id: id }; }), r.message || 'o servidor recusou'); }
        }
      })().finally(function () { eu.aEnviar = false; });
    }
    function enviarEMostrar() { return enviar().then(function () { redesenhar(); K.redesenharHoje(); }); }
    /** Põe um comando na fila (em lotes de 400) e manda-o já, se houver rede. blob: a fotografia, só em memória. */
    async function mandar(ob, campos, blob) {
      var de = campos.de || P.visto(dados(ob), campos.ids), l = filaDe();
      for (var i = 0; i < campos.ids.length; i += 400) {
        var ids = campos.ids.slice(i, i + 400), corpo = Object.assign({ pedidoId: K.novoId(), obraId: ob }, campos, { ids: ids, de: {} });
        ids.forEach(function (id) { if (de[id]) corpo.de[id] = de[id]; });
        if (blob) { corpo.fotos = [{ n: 1, tamanho: blob.tamanho, sha256: blob.sha256, tipo: blob.tipo }]; S.blobs[corpo.pedidoId] = blob; }
        l.push({ corpo: corpo });
      }
      if (!gravarFila(l)) { K.toast('Não consegui guardar neste telemóvel. Tenta outra vez.'); return false; }
      redesenhar(); K.redesenharHoje();
      await enviar(); redesenhar(); K.redesenharHoje();
      return true;
    }

    /** Os registos de uma vez (um por impresso do PIE): entram todos na fila antes de se esperar pela rede. */
    function registar(ob, l, mais, blob) { l.forEach(function (c) { mandar(ob, Object.assign({}, c, mais), blob); }); }

    // ── O ecrã do alçado (v-modulos) ──
    function abrir(ob) {
      if (!tem(ob)) { K.toast('Ainda não tenho o alçado desta obra neste telemóvel.'); return; }
      if (S.ob !== ob) { S.ob = ob; S.al = ''; S.sel = {}; }
      S.dia = K.hojeDia().dia;
      K.abrir('v-modulos'); ler(ob);
    }
    function alcadoDe(d) {
      var l = P.alcados(d), a = l.filter(function (x) { return x.id === S.al; })[0];
      if (!a) { var falta = {}; P.vivos(d).forEach(function (m) { if (m.estado === 'SEM_REGISTO') falta[m.alcadoId] = true; }); a = l.filter(function (x) { return falta[x.id]; })[0] || l[0]; }
      S.al = a ? a.id : ''; return a;
    }
    function chip(txt, on, fn, k) { var b = bt('mv-chip' + (on ? ' on' : ''), txt); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('data-k', k); b.addEventListener('click', fn); return b; }
    var SINAL = { por: '', falta: '?', ok: '✓', mau: '!' };
    function desenhar() {
      var v = $('v-modulos'), ob = S.ob; if (!v || !ob) return;
      var d = dados(ob); if (!d || !P.alcados(d).length) { K.voltar(); return; }
      var cxAntes = v.querySelector('.mdm-rolo'), x = cxAntes && cxAntes.getAttribute('data-al') === S.al ? cxAntes.scrollLeft : 0;
      var ae = document.activeElement, foco = ae && v.contains(ae) ? ae.getAttribute('data-k') : null;
      var a = alcadoDe(d), r = P.resumo(d), podeM = pode(ob);
      Object.keys(S.sel).forEach(function (id) { if (!d.modulos.some(function (m) { return m.id === id && m.estado === 'POR_MONTAR' && !m.retirado; })) delete S.sel[id]; });
      K.limpar(v);
      var c = el('div', 'mv-corpo'); v.appendChild(c);
      var cab = el('section', 'mv-sec'); cab.appendChild(el('p', 'mdm-res', P.textoResumo(r)));
      var pend = filaDe().length; if (pend) cab.appendChild(el('p', 'mdm-pend', pend === 1 ? '1 registo por enviar.' : pend + ' registos por enviar.'));
      var rec = recusadosDe();
      if (rec.length) {
        cab.appendChild(el('p', 'mdm-pend', 'Não foram aceites: ' + rec.map(function (x) { return x.ref + ' (' + x.motivo + ')'; }).join(', ') + '. Vê como estão e regista outra vez.'));
        var dp = bt('mv-link', 'Já vi'); dp.setAttribute('data-k', 'md-visto'); dp.addEventListener('click', function () { gravarRecusados([]); desenhar(); }); cab.appendChild(dp);
      }
      var als = P.alcados(d);
      if (als.length > 1) { var ch = el('div', 'mv-chips'); als.forEach(function (y) { ch.appendChild(chip(y.nome, y.id === a.id, function () { S.al = y.id; desenhar(); }, 'al-' + y.id)); }); cab.appendChild(ch); }
      cab.appendChild(el('p', 'mdm-leg', podeM ? 'Toca nos módulos que montaste. Um com «?» espera o registo.' : 'Toca num módulo para o ver.'));
      c.appendChild(cab);
      var rolo = el('div', 'mdm-rolo'); rolo.setAttribute('data-al', a.id);
      var t = el('table', 'mdm-grelha'), tb = el('tbody'); t.appendChild(tb); t.setAttribute('aria-label', 'Alçado ' + a.nome);
      P.grelha(d, a).forEach(function (l) {
        var tr = el('tr'), th = el('th', null, 'P' + l.piso); th.scope = 'row'; th.setAttribute('aria-label', 'Piso ' + l.piso); tr.appendChild(th);
        l.celulas.forEach(function (m) {
          var td = el('td'); tr.appendChild(td); if (!m) return;
          var g = P.grupo(m), b = bt('mdm-c mdm-' + g + (S.sel[m.id] ? ' sel' : '') + (m.porEnviar ? ' env' : ''));
          b.setAttribute('data-k', 'm-' + m.id); b.setAttribute('aria-label', m.ref + ', ' + P.ESTADOS[m.estado] + (S.sel[m.id] ? ', escolhido' : ''));
          if (g === 'por') b.setAttribute('aria-pressed', S.sel[m.id] ? 'true' : 'false');
          b.appendChild(el('small', null, m.tipo)); b.appendChild(el('b', null, m.numero)); b.appendChild(el('span', null, S.sel[m.id] ? '●' : SINAL[g]));
          b.addEventListener('click', function () { tocar(ob, m); }); td.appendChild(b);
        });
        tb.appendChild(tr);
      });
      rolo.appendChild(t); c.appendChild(rolo); rolo.scrollLeft = x;
      if (podeM) {
        var s = el('section', 'mv-sec'), l2 = bt('mv-link', 'Escrever os números'); l2.setAttribute('data-k', 'md-escrever'); l2.addEventListener('click', function () { folhaNumeros(ob); }); s.appendChild(l2); c.appendChild(s);
        var n = Object.keys(S.sel).length;
        if (n) {
          var barra = el('div', 'mdm-barra'), lab = el('label', 'mdm-dia', 'Montado a '), inp = el('input', 'mv-in'); inp.type = 'date'; inp.value = S.dia; inp.max = K.hojeDia().dia; inp.id = 'mdm-data'; inp.setAttribute('data-k', 'md-data');
          inp.addEventListener('change', function () { S.dia = inp.value; }); lab.appendChild(inp); barra.appendChild(lab);
          var ok = bt('mv-btn pri', n === 1 ? 'Marcar 1 como montado' : 'Marcar ' + n + ' como montados'); ok.setAttribute('data-k', 'md-marcar');
          ok.addEventListener('click', function () { marcar(ob, Object.keys(S.sel), S.dia); }); barra.appendChild(ok); c.appendChild(barra);
        }
      }
      if (foco) { var f = v.querySelector('[data-k="' + foco + '"]'); if (f) f.focus({ preventScroll: true }); }
    }
    function tocar(ob, m) {
      if (m.estado === 'POR_MONTAR') { if (!pode(ob)) return folhaModulo(ob, m); if (S.sel[m.id]) delete S.sel[m.id]; else S.sel[m.id] = true; return desenhar(); }
      if (m.estado === 'SEM_REGISTO' && pode(ob)) return folhaRegisto(ob, [m.id], false);
      folhaModulo(ob, m);
    }
    function marcar(ob, ids, dia) {
      var hoje = K.hojeDia().dia;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || dia > hoje) { K.toast('Escolhe o dia em que foi montado (até hoje).'); return; }
      S.sel = {};
      mandar(ob, { accao: 'marcar', ids: ids, data: dia });
      folhaRegisto(ob, ids, true);
    }

    // ── As folhas ──
    function refs(ob, ids) { var d = dados(ob), l = P.vivos(d).filter(function (m) { return ids.indexOf(m.id) >= 0; }).map(function (m) { return m.ref; }); return l.length > 6 ? l.slice(0, 6).join(', ') + ' e mais ' + (l.length - 6) : l.join(', '); }
    function btn(cls, txt, fn, k) { var b = bt('mv-btn' + (cls ? ' ' + cls : ''), txt); b.setAttribute('data-k', k); b.addEventListener('click', fn); return b; }
    /** «Tudo conforme» de um toque, ou o problema. acabado: acabou de se marcar (há «Desfazer»). */
    function folhaRegisto(ob, ids, acabado) {
      var d = dados(ob), de = P.visto(d, ids);   // o que se via ao abrir (os pontos do PIE também): o que outra pessoa fizer entretanto não se apaga
      K.folha({ titulo: 'Registo de qualidade', sub: (ids.length === 1 ? '1 módulo: ' : ids.length + ' módulos: ') + refs(ob, ids),
        corpo: function (cc) {
          P.pontosTexto(d, ids).forEach(function (t) { cc.appendChild(el('p', 'mdm-leg', t)); });
          if (acabado) { var u = bt('mv-link', 'Desfazer a marcação'); u.setAttribute('data-k', 'md-desfazer'); u.addEventListener('click', function () { K.fecharFolha(); mandar(ob, { accao: 'desmarcar', ids: ids, de: de }); K.toast('Marcação anulada.'); }); cc.appendChild(u); }
        },
        pe: function (p) {
          var w = el('div', 'mv-btns');
          w.appendChild(btn('pri', 'Tudo conforme', function () { K.fecharFolha(); registar(ob, P.registos(d, ids, ''), { de: de }); K.toast('Registado.'); }, 'md-ok'));
          w.appendChild(btn('', 'Tem um problema', function () { K.fecharFolha(); folhaProblema(ob, ids, de, d); }, 'md-mau'));
          w.appendChild(btn('', 'Fazer depois', function () { K.fecharFolha(); }, 'md-depois'));
          p.appendChild(w);
        } });
    }
    function folhaProblema(ob, ids, de, d) {
      var f = { ids: ids.length === 1 ? ids.slice() : [], tipo: '', nota: '', foto: null, ocupado: false };
      var lista = P.vivos(d).filter(function (m) { return ids.indexOf(m.id) >= 0; });
      function corpo(cc) {
        K.limpar(cc);
        if (lista.length > 1) {
          cc.appendChild(el('p', 'mdm-leg', 'Em quais? Os outros ficam conformes.'));
          var w = el('div', 'mv-chips'); lista.forEach(function (m) { w.appendChild(chip(m.ref, f.ids.indexOf(m.id) >= 0, function () { var i = f.ids.indexOf(m.id); if (i >= 0) f.ids.splice(i, 1); else f.ids.push(m.id); f.foto = null; corpo(cc); }, 'q-' + m.id)); }); cc.appendChild(w);
        }
        cc.appendChild(el('p', 'mdm-leg', 'O que se passa?'));
        var ch = el('div', 'mv-chips'); P.problemas(d).forEach(function (t) { ch.appendChild(chip(t, f.tipo === t, function () { f.tipo = t; corpo(cc); }, 'p-' + t)); }); cc.appendChild(ch);
        var ta = el('textarea', 'mv-campo'); ta.rows = 2; ta.maxLength = 500; ta.placeholder = 'Nota (se precisares)'; ta.setAttribute('aria-label', 'Nota'); ta.setAttribute('data-k', 'md-nota'); ta.value = f.nota; ta.addEventListener('input', function () { f.nota = ta.value; }); cc.appendChild(ta);
        if (f.ids.length === 1 && K.online()) {
          var lab = el('label', 'mv-link', f.foto ? 'Fotografia junta. Trocar' : 'Juntar fotografia'), inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.className = 'mv-so-leitor'; inp.id = 'mdm-foto'; inp.setAttribute('data-k', 'md-foto');
          inp.addEventListener('change', async function () { var file = inp.files && inp.files[0]; if (!file) return; f.ocupado = true; try { f.foto = await K.A.comprimir(file); } catch (e) { K.toast((e && e.message) || 'Não consegui abrir esta foto.'); } f.ocupado = false; corpo(cc); });
          lab.appendChild(inp); cc.appendChild(lab);
        }
      }
      K.folha({ titulo: 'Tem um problema', sub: refs(ob, ids), corpo: corpo, segura: function () { return !!(f.nota.trim() || f.foto); },
        pe: function (p) {
          var w = el('div', 'mv-btns');
          w.appendChild(btn('pri', 'Guardar o problema', function () {
            if (f.ocupado) return K.toast('A foto ainda está a preparar.');
            if (!f.ids.length) return K.toast('Escolhe em que módulos está o problema.');
            if (!f.tipo) return K.toast('Escolhe o que se passa.');
            K.fecharFolha(); gravarProblema(ob, ids, f, de, d);
          }, 'md-guardar'));
          p.appendChild(w);
        } });
    }
    function gravarProblema(ob, ids, f, de, d) {
      var resto = ids.filter(function (id) { return f.ids.indexOf(id) < 0; });
      var l = resto.length ? P.registos(d, resto, '') : [], maus = P.registos(d, f.ids, f.tipo);
      if (f.nota.trim()) maus.forEach(function (c) { c.nota = f.nota.trim(); });
      K.toast(f.foto && !K.online() ? 'Sem rede: segue quando houver. Não feches a app, ou a fotografia perde-se.' : 'Problema registado.', { ms: f.foto ? 6000 : 4000 });
      registar(ob, l, { de: de }); registar(ob, maus, { de: de }, f.foto);
    }
    function folhaModulo(ob, m) {
      var montado = m.estado !== 'POR_MONTAR';
      K.folha({ titulo: m.ref, sub: P.ESTADOS[m.estado],
        corpo: function (cc) {
          if (m.montadoEm) cc.appendChild(el('p', 'mdm-leg', 'Montado a ' + D.textoDiaMes(m.montadoEm)));
          if (m.problemaTipo) cc.appendChild(el('p', 'mdm-leg', m.problemaTipo + (m.problemaNota ? ': ' + m.problemaNota : '')));
          if (m.porEnviar) cc.appendChild(el('p', 'mdm-leg', 'Ainda por enviar.'));
        },
        pe: montado && pode(ob) && (m.estado !== 'SEM_REPARACAO' || (copia(ob) || { data: {} }).data.podeGerir) ? function (p) {
          var w = el('div', 'mv-btns');
          w.appendChild(btn('', 'Alterar o registo', function () { K.fecharFolha(); folhaRegisto(ob, [m.id], false); }, 'md-alterar'));
          w.appendChild(btn('', 'Afinal não está montado', function () { K.fecharFolha(); mandar(ob, { accao: 'desmarcar', ids: [m.id] }); K.toast('Marcação anulada.'); }, 'md-anular'));
          p.appendChild(w);
        } : null });
    }
    function folhaNumeros(ob) {
      var inp;
      K.folha({ titulo: 'Escrever os números', sub: 'Por exemplo: 2041 a 2045, 2050',
        corpo: function (cc) { inp = el('textarea', 'mv-campo'); inp.rows = 3; inp.id = 'mdm-nums'; inp.setAttribute('aria-label', 'Números dos módulos'); inp.setAttribute('data-k', 'md-nums'); cc.appendChild(inp); },
        pe: function (p) {
          var w = el('div', 'mv-btns');
          w.appendChild(btn('pri', 'Escolher', function () {
            var r = P.lerNumeros(inp.value, dados(ob));
            if (!r.ids.length && !r.fora.length && !r.jaEstavam.length) return K.toast('Escreve os números dos módulos.');
            K.fecharFolha();
            r.ids.forEach(function (id) { S.sel[id] = true; });
            if (r.ids.length) { var d = dados(ob), m = d.modulos.filter(function (y) { return y.id === r.ids[0]; })[0]; S.al = m.alcadoId; }
            desenhar();
            var av = []; if (r.fora.length) av.push('Não encontrei ' + r.fora.slice(0, 5).join(', ') + (r.fora.length > 5 ? '…' : '')); if (r.jaEstavam.length) av.push(r.jaEstavam.length + ' já ' + (r.jaEstavam.length === 1 ? 'estava montado' : 'estavam montados'));
            if (av.length) K.toast(av.join('. ') + '.', { ms: 8000 });
          }, 'md-escolher'));
          p.appendChild(w);
        } });
    }

    // ── No Hoje ──
    function cartaoHoje(ob) {
      ler(ob);
      if (!tem(ob)) return null;
      var r = P.resumo(dados(ob)), sec = el('section', 'mvb-cartao mdm-ent'), b = bt('mdm-ent-b'), t = el('span', 'mdm-ent-t');
      sec.id = 'hd-modulos'; b.setAttribute('data-k', 'modulos');
      t.appendChild(el('b', null, 'Módulos no alçado')); t.appendChild(el('small', r.falta ? 'mdm-falta' : null, P.textoResumo(r))); b.appendChild(t); b.appendChild(ic('chev'));
      b.addEventListener('click', function () { abrir(ob); });
      sec.appendChild(b); return sec;
    }
    function redesenhar() { if (S.ob && K.vista() === 'v-modulos' && K.A.vista() === 'v-modulos') desenhar(); }
    function aoSair() { clearTimeout(S.relogio); S = novo(); var v = $('v-modulos'); if (v) K.limpar(v); }
    if (self.addEventListener) self.addEventListener('online', function () { enviarEMostrar(); });

    return { VISTAS: ['v-modulos'], ROTULO: { 'v-modulos': 'Módulos' }, TITULO: { 'v-modulos': 'Módulos no alçado' }, tem: tem, ler: ler, abrir: abrir, desenhar: desenhar, redesenhar: redesenhar,
      viva: function () { return !!S.ob && tem(S.ob); }, cartaoHoje: cartaoHoje, aoSair: aoSair, enviar: enviarEMostrar, nPendentes: function () { return filaDe().length; }, _estado: function () { return S; }, _fila: filaDe };
  }
  self.DoeMovelMdEcra = { criar: criar };
}());
