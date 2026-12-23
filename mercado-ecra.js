/* DOE · Telemóvel — os ecrãs do Market Place do Comercial (23 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-comercial-v2.html): a linha e a ficha de um projeto, «Registar contacto» e «Novo projeto». A lógica é a de mercado.js (pura);
   a lista é do separador «Orçamentos» (orcamentos-ecra.js, `C.ORC`). Nenhum estilo novo (vld-, mvb-, mv-). Regras:
   - nada se dá por feito antes de o servidor aceitar: a linha diz «A guardar…», com Desfazer;
   - o que se escreveu e se desfez, ou foi recusado, volta à folha (o que segue na fila não: a folha seguinte abre em branco); um formulário a meio só se fecha pela mão da pessoa. */
(function () {
  'use strict';
  var M = self.DoeMovelMercado, O = self.DoeMovelOrcamentos;
  if (!M || !O) return;

  function criar(K, C) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); }, S = novo();
    function novo() { return { aberta: '', visto: '', form: null, guardados: {}, n: 0 }; }   // guardados: o que se desfez, por projeto ('novo' = o projeto novo); o recusado lê-se da fila
    function hoje() { return C.hoje(); }
    function est(m) { return m.novo ? 'enviar' : M.estado(m, K.fila(), K.contaId()); }
    function achar(id) { var d = C.dados(); return ((d && d.mercado) || []).filter(function (m) { return m.id === id; })[0] || null; }
    function pode() { var d = C.dados(); return !!d && d.mercadoOk; }
    function porEntrar() { return M.porEntrar(K.fila(), K.contaId()); }

    function linha(m, k) {
      var e = est(m), h = hoje(), b = bt('mvb-linha so-t vld-linha'), t = el('span', 'mvb-linha-t'), px = M.proxima(m, h);
      b.setAttribute('data-mkt', m.id); b.setAttribute('data-est', e); b.setAttribute('data-k', (k === 'res' ? 'res' : 'mkt') + '-' + m.id); b.setAttribute('aria-haspopup', 'dialog');
      t.appendChild(el('b', null, m.nome)); t.appendChild(el('small', null, M.sub(m)));
      t.appendChild(e === 'erro' ? el('small', 'neg', 'O registo não entrou') : el('small', O.atrasada(m, h) ? 'neg' : null, px)); b.appendChild(t);
      if (e === 'enviar') b.appendChild(el('span', 'mvb-estado ama', 'A guardar…')); b.appendChild(ic('chev'));
      b.setAttribute('aria-label', [m.nome, M.sub(m), e === 'erro' ? 'O registo não entrou' : px, e === 'enviar' ? 'A guardar' : ''].filter(Boolean).join('. '));
      b.addEventListener('click', function () { if (m.novo) K.toast('Ainda está a guardar: abre-se quando o servidor aceitar.'); else abrir(m.id); });
      return b;
    }

    // ── A ficha ──
    function aspeto(m) { return JSON.stringify([m, est(m), pode(), hoje(), C.lido()]); }
    function corpoFicha(cc, m) {
      var e = est(m), h = hoje(), q = M.parado(m, K.fila(), K.contaId()), p = O.temAcao(m);
      if (e === 'erro') cc.appendChild(VA.pecas.faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'O registo não entrou'));
      C.dizLido(cc);
      C.ORC.campos(cc, [['Próxima ação', p ? M.acaoTxt(m) + (m.acaoData ? ' · ' + O.quando(m.acaoData, h) : '') : 'nenhuma marcada']].concat(p ? [['Quem faz', m.minha ? 'tu' : m.quem || 'por definir']] : []), 'mkt-acao');
      if (m.cts.length) { cc.appendChild(C.ORC.rotulo(m.cts.length > 1 ? 'Contactos' : 'Contacto')); m.cts.forEach(function (c, i) { cc.appendChild(C.ORC.linhaPessoa(c, 'm' + i)); }); }
      cc.appendChild(C.ORC.rotulo('Projeto'));
      C.ORC.campos(cc, [['Fase', M.fase(m)], ['Local', m.local || 'por saber'], ['Arquitetura', m.gabinete || 'por saber'], ['Promotor', m.promotor || 'por saber'], ['Responsável', C.souEu(m.resp) ? 'tu' : m.resp || 'por atribuir']], 'mkt-campos');
      if (!pode()) { var n = el('p', 'mv-folha-txt', C.dados().soLeitura ? 'A tua conta é só de leitura: não regista.' : 'Por agora, regista neste projeto no computador.'); n.id = 'mkt-txt'; cc.appendChild(n); }
      C.ORC.historico(cc, 'Histórico', 'm:' + m.id);
    }
    function peFicha(pe, m) {
      var e = est(m); if (!pode() || e === 'enviar') return;
      var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', e === 'erro' ? 'Rever o registo' : 'Registar contacto'); b.id = 'b-mkt-registar'; b.addEventListener('click', function () { abrirRegisto(m); }); w.appendChild(b); pe.appendChild(w);
    }
    function abrir(id) {
      var m = achar(id); if (!m) { K.toast('Este projeto já não está no radar. Vê-o no computador.'); return; }
      S.aberta = id; S.visto = aspeto(m);
      var f = K.folha({ b: true, alta: true, titulo: m.nome, sub: 'Market Place · ' + M.SITUACAO[m.situacao], corpo: function (cc) { corpoFicha(cc, m); }, pe: function (pe) { peFicha(pe, m); }, depois: C.ORC.volta('data-mkt', id) });
      if (f) f.setAttribute('data-dono', 'com-mkt:' + id);
      C.ORC.lerHistorico('m:' + id, { mkt: id });
    }
    function redesenhar() {
      if (!S.aberta || !C.ORC.dono('com-mkt:' + S.aberta)) return;
      var m = achar(S.aberta);
      if (!m) { K.fecharFolha(); K.toast('Este projeto já não está no radar.'); return; }
      if (aspeto(m) === S.visto) return;
      S.visto = aspeto(m);
      var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, y = c.scrollTop, foco = ae && (pe.contains(ae) || c.contains(ae)) ? ae.id || ae.getAttribute('data-k') : '';
      limpar(c); corpoFicha(c, m); limpar(pe); peFicha(pe, m); c.scrollTop = y;
      if (foco) K.A.focar($(foco) || $('fx-t'));
    }

    // ── Os formulários ──
    /** O que já estava escrito volta (Desfazer, ou recusado); o: { f }. */
    function abrirRegisto(m, o) {
      var q = M.parado(m, K.fila(), K.contaId()), eu = C.dados().eu, ini = M.vazioReg(m, hoje(), eu), g = (o && o.f) || S.guardados[m.id] || (q && q.campos.f);
      S.aberta = ''; S.form = { m: m, f: Object.assign({}, ini, g || {}), ini: ini, id: m.id }; if (q || (o && o.f) || !m.completa) S.form.f.px = '';   // recusado: escolhe-se outra vez, sobre a próxima ação de agora
      mostrar();
    }
    /** id: a linha da fila que se está a refazer (um projeto novo recusado). */
    function abrirNovo(o) {
      var ini = M.vazioNovo(), q = M.novoParado(K.fila(), K.contaId()), g = (o && o.f) || S.guardados.novo || (q && q.campos.f); S.aberta = '';   // recusado: guarda-se no lugar do que não entrou
      S.form = { m: null, f: Object.assign({}, ini, g || {}), ini: ini, id: (o && o.id) || (q && q.campos.id) || 'novo|' + Date.now() + (++S.n) }; mostrar();
    }
    function campo(cc, id, rotulo, tipo, k, ph, max) {
      var n = S.form, lb = el('label', 'mv-lh', rotulo), i = el(tipo === 'area' ? 'textarea' : 'input', tipo === 'area' ? 'mv-campo curto' : 'mv-in'); lb.htmlFor = i.id = id; if (tipo !== 'area') i.type = tipo; if (ph) i.placeholder = ph; if (max) i.maxLength = max;
      if (tipo === 'date') i.min = hoje(); else i.setAttribute('autocapitalize', 'sentences');
      i.value = n.f[k]; i.setAttribute('aria-describedby', id + '-erro'); var ao = function () { n.f[k] = i.value; if (n.tentou) erros(); }; i.addEventListener('input', ao); i.addEventListener('change', ao);
      cc.appendChild(lb); cc.appendChild(i); cc.appendChild(erro(id)); return i;
    }
    function erro(id) { var er = el('p', 'mv-erro vld-erro', ''); er.id = id + '-erro'; er.setAttribute('role', 'alert'); er.hidden = true; return er; }
    /** Um grupo de escolhas; `outra`: tocar na escolhida tira-a (a fase é opcional). */
    function escolhas(cc, id, titulo, l, k, ao, outra) {
      var n = S.form, g = el('div', 'mv-chips envolve'); g.id = id; g.setAttribute('role', 'group'); if (titulo) { var t = C.ORC.rotulo(titulo); t.id = id + '-t'; g.setAttribute('aria-labelledby', t.id); cc.appendChild(t); } else g.setAttribute('aria-label', 'Próxima ação');
      l.forEach(function (o) { var b = bt('mv-chip', o[1]); b.setAttribute('data-v', o[0]); b.setAttribute('aria-pressed', String(n.f[k] === o[0])); b.addEventListener('click', function () { n.f[k] = outra && n.f[k] === o[0] ? '' : o[0]; [].forEach.call(g.children, function (z) { z.setAttribute('aria-pressed', String(z.getAttribute('data-v') === n.f[k])); }); if (ao) ao(); if (n.tentou) erros(); }); g.appendChild(b); });
      cc.appendChild(g); return g;
    }
    function texto(cc, t, id) { var p = el('p', 'mv-folha-txt', t); if (id) p.id = id; cc.appendChild(p); return p; }
    function corpoRegisto(cc) {
      var n = S.form, m = n.m, eu = C.dados().eu, nova = el('div'), passa, muda = function () { nova.hidden = !M.pedeAcao(m, n.f); passa.hidden = !M.passa(m, n.f.tipo); };
      escolhas(cc, 'mkt-tipo', 'O que foi', M.TIPOS, 'tipo', function () { muda(); }); campo(cc, 'c-mkt-texto', 'O que se passou', 'area', 'texto', '', M.LIMITES.texto);
      cc.appendChild(C.ORC.rotulo('Próxima ação'));
      if (m.completa) { C.ORC.campos(cc, [['Agora', M.acaoTxt(m) + ' · ' + O.quando(m.acaoData, hoje())]], 'mkt-agora').style.marginBottom = 'var(--e3)'; escolhas(cc, 'mkt-px', '', [['manter', 'Manter'], ['mudar', 'Mudar']], 'px', function () { muda(); }); cc.appendChild(erro('mkt-px')); }
      else texto(cc, O.temAcao(m) ? 'A próxima ação deste projeto está incompleta. Marca-a para guardar.' : 'Este projeto ainda não tem próxima ação. Marca uma para guardar.', 'mkt-sem');
      campo(nova, 'c-mkt-acao', 'O que fazer', 'text', 'acao', 'Ex.: pedir reunião', M.LIMITES.acao); campo(nova, 'c-mkt-data', 'Para quando', 'date', 'data');
      escolhas(nova, 'mkt-quem', 'Quem faz', [[eu.id, 'Eu']].concat(C.dados().equipa.map(function (g) { return [g.id, g.nome]; })), 'quemId'); cc.appendChild(nova);
      passa = texto(cc, 'O projeto passa de «No radar» a «Contacto iniciado».', 'mkt-passa'); muda();
    }
    function corpoNovo(cc) {
      campo(cc, 'c-mkt-nome', 'Nome do projeto', 'text', 'nome', '', M.LIMITES.nome); campo(cc, 'c-mkt-local', 'Local', 'text', 'local', 'Opcional', M.LIMITES.local);
      escolhas(cc, 'mkt-fase', 'Fase do projeto (opcional)', M.FASES.slice(0, 3).reverse(), 'fase', null, true);
      campo(cc, 'c-mkt-origem', 'Como soubeste', 'text', 'origem', 'Opcional', M.LIMITES.origem); campo(cc, 'c-mkt-acao', 'Próxima ação', 'text', 'acao', 'Ex.: ligar ao gabinete', M.LIMITES.acao); campo(cc, 'c-mkt-data', 'Para quando', 'date', 'data');
      texto(cc, 'A próxima ação fica em teu nome. O resto completa-se no computador.');
    }
    function mostrar() {
      var n = S.form; if (!n) return;
      var f = K.folha({ b: true, alta: true, titulo: n.m ? 'Registar contacto' : 'Novo projeto', sub: n.m ? n.m.nome : 'Soubeste de uma obra que ainda não nos consultou? Guarda-a no Market Place.', corpo: n.m ? corpoRegisto : corpoNovo,
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', n.m ? 'Guardar' : 'Guardar no Market Place'); b.id = 'b-mkt-guardar'; b.addEventListener('click', guardar); w.appendChild(b);
          if (n.m) { var v = bt('mvb-btn', 'Voltar'); v.id = 'b-mkt-voltar'; v.addEventListener('click', function () { if (porGuardar()) perguntarSair(); else sair(); }); w.appendChild(v); }
          pe.appendChild(w);
        },
        foco: function () { return $('fx-t'); }, depois: C.ORC.volta('data-mkt', n.id), segura: function () { if (!porGuardar()) return false; perguntarSair(); return true; } });
      if (f) f.setAttribute('data-dono', 'com-mkt-form');
      if (n.tentou) erros();
    }
    /** Os erros à vista, e o primeiro campo com um (ou null). */
    function erros() {
      var n = S.form, e = n.m ? M.errosReg(n.m, n.f, hoje()) : M.errosNovo(n.f, hoje()), primeiro = null;
      [['nome', 'c-mkt-nome'], ['local', 'c-mkt-local'], ['origem', 'c-mkt-origem'], ['texto', 'c-mkt-texto'], ['px', 'mkt-px'], ['acao', 'c-mkt-acao'], ['data', 'c-mkt-data']].forEach(function (o) { var p = $(o[1] + '-erro'); if (p) { p.textContent = e[o[0]] || ''; p.hidden = !e[o[0]]; } if (e[o[0]] && !primeiro) primeiro = $(o[1]); });
      return primeiro;
    }
    function porGuardar() { var n = S.form; return !!n && ['nome', 'local', 'origem', 'texto', 'acao', 'data'].some(function (k) { return !!n.f[k] && String(n.f[k]).trim() !== String(n.ini[k] || ''); }); }
    function sair() { var n = S.form; S.form = null; if (n && n.m && achar(n.id)) abrir(n.id); else K.fecharFolha(); }
    function guardar() {
      var n = S.form; if (!n) return; n.tentou = true;
      var i = erros(); if (i) { (i.id === 'mkt-px' ? i.firstChild : i).focus(); return; }
      if (n.m && est(n.m) === 'enviar') { K.toast('Já há um registo deste projeto a ser guardado. Espera que siga e guarda este.'); return; }
      var s0 = S, k = n.m ? n.id : 'novo'; S.form = null; delete S.guardados[k]; K.fecharFolha();
      VA.comando({ tipo: 'mercado', accao: n.m ? 'registar' : M.NOVO, item: Object.assign({}, n.m || { id: n.id }, { nome: n.m ? n.m.nome : O.nome(n.f.nome.trim()) }), dia: hoje(), f: n.f }, 'A guardar…', function () { s0.guardados[k] = n.f; });
      if (!n.m) K.irPropostas('mkt');
    }
    function perguntarSair() {
      var f = K.folha({ b: true, titulo: 'Sair sem guardar?', corpo: function (cc) { texto(cc, 'Se saíres, perde-se o que escreveste.'); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), c = bt('mvb-btn pri', 'Continuar a escrever'), s = bt('mvb-btn', 'Sair sem guardar'); c.id = 'b-mkt-continuar'; s.id = 'b-mkt-sair';
          c.addEventListener('click', mostrar); s.addEventListener('click', function () { var n = S.form; S.form = null; if (n) delete S.guardados[n.m ? n.id : 'novo']; K.fecharFolha(); }); w.appendChild(c); w.appendChild(s); pe.appendChild(w);
        } });
      if (f) f.setAttribute('data-dono', 'com-mkt-sair');
    }

    // ── O que o servidor disse (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      var c = q.campos, com = data && data.comercial;
      if (res.estado === 'entregue') { C.ORC.esquecer('m:' + c.id); if (com) M.marcar(com, q); K.toast(M.entregue(q), { ms: 6000 }); }
      else if (res.estado === 'parar') { if (com && com.mercado) com.mercado.forEach(function (m) { if (m.id === c.id) M.comActual(m, (q.details || {}).actual); }); K.toast(M.nomeDe(q) + ': ' + (q.erro || 'o registo não entrou'), { ms: 6000 }); }
    }
    /** «Ver» um registo recusado: volta à folha com o que se tinha escrito, sobre o projeto de agora. */
    function verDaFila(q) {
      var c = q.campos; K.irHoje(); if (!C.dados()) return; if (!pode()) { K.toast('Por agora, trata disto no computador.'); return; }
      if (c.accao === M.NOVO) { abrirNovo({ f: c.f, id: c.id }); return; }
      abrirRegisto(achar(c.id) || M.comActual(Object.assign({}, c.projeto), (q.details || {}).actual), { f: c.f });
    }
    var api = { pode: pode, porEntrar: porEntrar, linha: linha, abrir: abrir, abrirNovo: abrirNovo, redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S = novo(); } };
    VA.ligar('mercado', api);
    return api;
  }
  self.DoeMovelMercadoEcra = { criar: criar };
}());
