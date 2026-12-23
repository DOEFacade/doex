/* DOE · Telemóvel — o ecrã do perfil do Comercial (22 dez 2026, protótipo aprovado pelo Pedro: movel-perfis/prototipo-v2.html,
   «Comercial»; o Hoje leve é de prototipo-acertos.html, 23 dez). O Hoje (a saudação, a frase do dia do computador e duas linhas, os
   follow-ups e as propostas sem resposta, que abrem o separador na sua lista), o separador «Propostas» com as duas listas, a folha de uma proposta (ligar) e a folha «Nota de visita». A lógica é a de comercial.js (pura); a casca dá o kit
   (`K`), com as peças do herói em `K.hd`, e «Por validar» (validar-ecra.js, `K.VA`) dá a leitura, a fila e o Desfazer: aqui não há
   leitura nem fila próprias. Nenhum estilo novo (vld-, mvb-, mv-). Regras:
   - tudo o que vem do servidor entra por textContent; o número para marcar já vem só com algarismos (comercial.js confere-o);
   - quem é do Comercial decide-o o servidor (só a esses manda o campo `comercial`); sem ele, nada disto aparece;
   - o que se leu noutro dia não se mostra: «para hoje» só vale no dia da leitura;
   - a nota pede o próximo follow-up como no computador (comercial.js, `opcoes`): nada vem marcado, e o botão diz o que se vai gravar;
   - uma nota a meio nunca se perde por causa de uma leitura: a folha dela só se fecha pela mão da pessoa. */
(function () {
  'use strict';
  var R = self.DoeMovelComercial, V = self.DoeMovelVal;
  if (!R || !V) return;
  var VALIDAR_NO_HOJE = 3;

  function criar(K) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo();
    var VISTAS = ['v-propostas'];
    function novo() { return { aberta: '', visto: '', nota: null, textos: {}, sec: '' }; }   // sec: a lista que vem primeiro em «Propostas» ('sr': as sem resposta; senão, os follow-ups); textos: { texto, px } do que se escreveu e se desfez (volta à folha)

    function dados() { return VA.comercial(); }
    /** A conta é do Comercial: o servidor mandou-lhe o campo `comercial` (uma cópia desta conta basta, sem rede). */
    function ativo() { return !!dados(); }
    function hoje() { return K.hojeDia().dia; }
    /** Os dados do dia, ou null: uma leitura de ontem não diz o que é para hoje. */
    function doDia() { var d = dados(); return d && d.hoje === hoje() ? d : null; }
    function est(x) { return R.estado(x, K.fila(), K.contaId()); }
    function naFila(x) { return R.textoNaFila(K.fila(), K.contaId(), x); }
    function proxNaFila(x) { return R.proximoNaFila(K.fila(), K.contaId(), x); }
    function achar(id) { return R.achar(doDia(), id); }
    function podeAnotar() { var d = dados(); return !!d && d.comandos; }

    // ── Peças ──
    function cartao(id, titulo, n) {
      var s = el('section', 'mvb-cartao vld-sec'), h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); s.id = id; h2.id = id + '-t';
      s.setAttribute('aria-labelledby', h2.id);
      if (n) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(n))); }
      h.appendChild(h2); s.appendChild(h);
      return s;
    }
    function calmo(s, id, texto) {
      var p = el('p', 'mvb-linha hd-ti-calmo'), ci = el('span', 'mvb-selo pos'); p.id = id;
      ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); p.appendChild(ci);
      p.appendChild(el('span', 'mvb-linha-t', texto)); s.appendChild(p);
    }
    /** Uma linha: `tipo` 'f' (follow-up) ou 'p' (proposta sem resposta); `fn` por omissão abre a folha da proposta. */
    function linha(x, tipo, fn, k) {
      var e = est(x), d = dados(), l = tipo === 'f' ? R.linhaFollow(x, e, naFila(x), proxNaFila(x)) : R.linhaProposta(x, e, naFila(x), d.ambito === 'todos', proxNaFila(x));
      var b = bt('mvb-linha vld-linha'), si = el('span', 'mvb-selo' + (l.cor ? ' ' + l.cor : '')), t = el('span', 'mvb-linha-t');
      b.setAttribute('data-prop', x.id); b.setAttribute('data-est', e); b.setAttribute('data-k', (k || 'com-' + tipo) + '-' + x.id); b.setAttribute('aria-haspopup', 'dialog');
      si.setAttribute('aria-hidden', 'true'); si.appendChild(ic(l.icone)); b.appendChild(si);
      t.appendChild(el('b', null, l.titulo)); t.appendChild(el('small', l.alerta ? 'neg' : null, l.sub)); b.appendChild(t);
      if (l.pilula) b.appendChild(el('span', 'mvb-estado ' + l.corPilula, l.pilula));
      b.appendChild(ic('chev'));
      b.setAttribute('aria-label', [l.titulo, l.sub, l.falada || (e === 'enviar' ? l.pilula : '')].filter(Boolean).join('. '));
      b.addEventListener('click', fn || function () { abrirProposta(x.id); });
      return b;
    }
    /** Um follow-up no separador: o botão do telefone liga num toque, o resto abre a folha (a peça das Tarefas, .trf-linha). */
    function linhaFollow(x) {
      var b = linha(x, 'f'); if (!x.tel || !R.deFalar(x)) return b;
      var w = el('div', 'mvb-linha trf-linha'), a = ligacao('mv-passo', x); a.appendChild(ic('tel')); a.setAttribute('data-k', 'com-tel-' + x.id);
      b.className = 'trf-toque'; b.removeChild(b.firstChild); w.appendChild(a); w.appendChild(b); return w;
    }
    /** Não se sabe (a leitura é de outro dia, ou não chegou): a ler, ou o porquê. */
    function semSaber(s, oQue, noHoje) {
      if (VA.lendo()) { VA.pecas.esqueleto(s); return; }
      s.appendChild(el('p', 'mv-nada vld-msg', K.online() ? (VA.erro() || 'Não consegui ler ' + oQue + '. ' + (noHoje ? 'Toca na data para tentar outra vez.' : 'Para tentar outra vez, volta ao Hoje e toca na data.')) : (oQue.charAt(0).toUpperCase() + oQue.slice(1)) + ' de hoje: aparecem quando houver rede.'));
    }
    function ligacao(cls, x, rot) { var a = el('a', cls); a.href = 'tel:' + x.tel; a.setAttribute('aria-label', rot || 'Ligar a ' + (R.pessoa(x) || x.obra)); return a; }

    // ── O Hoje ──
    function desenharHoje(v) {
      var d = doDia(), val = VA.itens(), h = K.hd.heroi(v, {}), frase = self.DOE_MOVEL_FRASE_DO_DIA ? self.DOE_MOVEL_FRASE_DO_DIA(hoje()) : '';
      if (frase) { var pf = el('p', 'mvb-heroi-sub', frase); pf.id = 'com-frase'; h.appendChild(pf); }
      var w0 = el('div', 'mvb-acoes hd-acoes'), acao = function (k, nome, rot, fn) {
        var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(nome)); b.appendChild(sp); b.appendChild(document.createTextNode(rot)); b.setAttribute('data-k', 'ac-' + k); b.setAttribute('data-reg', k); b.addEventListener('click', fn); w0.appendChild(b);
      };
      if (podeAnotar()) acao('nota', 'lapis', 'Anotar visita', abrirEscolha);
      if (val.length) acao('validar', 'ok', 'Validar', function () { VA.abrirPrimeiro(); });
      var crit = VA.temCriticos();   // quem é do Comercial e aprova o nível 3 dos mapas não perde os Críticos
      if (crit) acao('criticos', 'critico', 'Críticos', function () { VA.abrirCriticos(); });
      if (w0.firstChild) h.appendChild(w0);
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true); paradas(w);
      w.appendChild(cartaoResumo(d));
      if (val.length) w.appendChild(VA.seccao(VALIDAR_NO_HOJE, {}));
      if (crit) w.appendChild(VA.seccaoCriticos());
    }
    /** As duas linhas do Hoje: quantos são, e o toque abre «Propostas» nessa lista. */
    function cartaoResumo(d) {
      var s = el('section', 'mvb-cartao vld-sec'), r = R.resumoHoje(d); s.id = 'com-resumo'; s.setAttribute('aria-label', 'Follow-ups e propostas');
      if (!r.fu && !r.sr) { semSaber(s, 'os follow-ups e as propostas', true); return s; }
      [['fu', 'tel', 'os follow-ups'], ['sr', 'guia', 'as propostas']].forEach(function (o) {
        var x = r[o[0]]; if (!x) { semSaber(s, o[2], true); return; }
        var b = bt('mvb-linha vld-linha'), si = el('span', 'mvb-selo'), t = el('span', 'mvb-linha-t'); b.id = 'b-com-' + o[0]; b.setAttribute('data-k', b.id);
        si.setAttribute('aria-hidden', 'true'); si.appendChild(ic(o[1])); b.appendChild(si);
        t.appendChild(el('b', null, x.titulo)); if (x.sub) t.appendChild(el('small', x.neg ? 'neg' : null, x.sub)); b.appendChild(t); b.appendChild(ic('chev'));
        b.addEventListener('click', function () { K.irPropostas(o[0]); }); s.appendChild(b);
      });
      return s;
    }
    /** As notas que o servidor recusou, à vista mesmo que a proposta já não venha nas listas (arquivada): o texto não se perde calado. */
    function paradas(w) {
      K.fila().filter(function (q) { return q.tipo === 'val' && q.accao === 'nota' && q.contaId === K.contaId() && q.estado === 'parado'; }).forEach(function (q) {
        var f = VA.pecas.faixa('neg', 'alerta', q.erro || 'o servidor não aceitou', 'A nota de ' + q.campos.obra + ' não entrou'), t = f.querySelector('.mv-faixa-t'), b = bt('mv-faixa-b', 'Ver a nota');
        b.setAttribute('data-k', 'com-parada-' + q.id); b.addEventListener('click', function () { verDaFila(q); }); t.appendChild(document.createElement('br')); t.appendChild(b); w.appendChild(f);
      });
    }

    // ── O separador «Propostas»: as duas listas, a que se tocou primeiro ──
    function abrirEm(sec) { S.sec = sec || ''; }
    function cartaoFollow(d) {
      var fs = d && d.followups, s = cartao('com-follow', 'Follow-ups de hoje', fs ? d.nFollowups : 0);
      if (!fs) { semSaber(s, 'os follow-ups'); return s; }
      if (!fs.length) calmo(s, 'com-follow-nada', 'Nenhum follow-up para hoje: está tudo em dia.');
      fs.forEach(function (x) { s.appendChild(linhaFollow(x)); });
      if (d.nFollowups > fs.length) VA.pecas.nota(s, 'Há mais no computador: aqui só os primeiros.');
      return s;
    }
    function cartaoPropostas(d) {
      var ps = d && d.semResposta, s = cartao('com-lista', 'Propostas sem resposta', ps ? d.nSemResposta : 0);
      if (!ps) { semSaber(s, 'as propostas'); return s; }
      if (!ps.length) calmo(s, 'com-lista-nada', 'Nenhuma proposta à espera de resposta: está tudo em dia.');
      ps.forEach(function (x) { s.appendChild(linha(x, 'p')); });
      if (d.nSemResposta > ps.length) VA.pecas.nota(s, 'Há mais no computador: aqui só as primeiras.');
      return s;
    }
    function desenhar(v) {
      var sv = $(v); if (!sv || VISTAS.indexOf(v) < 0) return;
      var ae = document.activeElement, k = ae && sv.contains(ae) ? ae.getAttribute('data-k') : null;
      limpar(sv);
      var d = doDia(), cab = el('div', 'mv-hcab'), hl = el('div', 'mv-hcab-l'), h1 = el('h1', 'mv-hola', 'Propostas'), ls = [cartaoFollow(d), cartaoPropostas(d)]; h1.id = 'com-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      hl.appendChild(h1); cab.appendChild(hl); sv.appendChild(cab);
      // só se diz o que há para tocar: o telefone, só com um à vista; sem linhas, nada
      var fs = (d && d.followups) || [], tel = fs.some(function (x) { return x.tel && R.deFalar(x); }), faz = podeAnotar() ? 'anotar' : 'ver';
      if (fs.length || (d && d.semResposta || []).length) sv.appendChild(el('p', 'mv-lead', tel ? 'Toca no telefone para ligar, ou na linha para ' + faz : 'Toca na linha para ' + faz));
      var w = el('div', 'mvb-sobe hd-corpo'); w.style.marginTop = '0';   // o intervalo entre cartões do Hoje, sem o herói (como no protótipo)
      (S.sec === 'sr' ? ls.reverse() : ls).forEach(function (s) { w.appendChild(s); }); sv.appendChild(w);
      if (d && R.deQuem(d)) VA.pecas.nota(sv, R.deQuem(d), 'com-de-quem');
      VA.pecas.nota(sv, 'Estados e valores: no computador.');
      if (k) { var x = [].filter.call(sv.querySelectorAll('[data-k]'), function (y) { return y.getAttribute('data-k') === k; })[0]; if (x) K.A.focar(x); }
    }

    // ── A folha de uma proposta: quem é, o número e «Nota de visita» ──
    function dono(d) { var f = $('folha-casca'); return f && f.open && f.getAttribute('data-dono') === d ? f : null; }
    function folhaAberta() { return S.aberta ? dono('com-prop:' + S.aberta) : null; }
    /** O que a folha mostra: só se redesenha quando isto muda. */
    function aspeto(x) { return JSON.stringify([x, est(x), naFila(x), podeAnotar(), dados().porInstalar, hoje()]); }
    function erroDaFila(x) { var q = K.fila().filter(function (y) { return y.tipo === 'val' && y.registoId === R.PREFIXO + x.id && y.estado === 'parado'; })[0]; return (q && q.erro) || 'O servidor não aceitou.'; }
    function corpoProposta(cc, x) {
      var e = est(x), pares = [];
      if (e === 'erro') cc.appendChild(VA.pecas.faixa('neg', 'alerta', erroDaFila(x), 'A nota não entrou'));
      if (x.contacto) pares.push(['Contacto', x.contacto]);
      if (x.cliente) pares.push(['Cliente', x.cliente]);
      pares.push(['Telefone', x.telTexto || x.tel || '—']); pares.push(['Proposta', R.daProposta(x)]);
      if (x.acaoData) pares.push(['Follow-up', (x.acao ? x.acao + ' · ' : '') + K.textoDiaCurto(x.acaoData)]);
      else if (R.accaoTexto(x.prox)) pares.push(['Próxima ação', (x.prox.acao || 'marcada') + (x.prox.data ? ' · ' + K.textoDiaCurto(x.prox.data) : '')]);
      if (x.quem && !x.minha) pares.push(['Quem trata', x.quem]);
      var t = naFila(x); if (t) pares.push([e === 'enviar' ? 'Nota a guardar' : 'A nota que não entrou', t, true]);
      if (proxNaFila(x)) pares.push(['Também a guardar', proxNaFila(x)]);
      VA.pecas.campos(cc, pares).id = 'com-campos';
      var ns = [];
      if (!x.tel) ns.push(x.telTexto ? 'Este telefone não está escrito como um número só: corrige-o na ficha do contacto, no computador.' : 'Sem telefone na ficha do contacto: põe-no no computador e fica aqui.');
      if (x.falado) ns.push('Já tem um contacto registado hoje.');
      if (!podeAnotar()) ns.push(dados().soLeitura ? 'A tua conta é só de leitura: não grava notas.' : (dados().porInstalar ? 'Anotar visitas pelo telemóvel ainda não está instalado no servidor: por agora, regista no computador.' : 'Não consegui saber agora se a nota pode ser gravada. Tenta daqui a pouco, ou regista no computador.'));
      ns.forEach(function (n, i) { var p = el('p', 'mv-folha-txt', n); p.id = 'com-txt' + (i || ''); cc.appendChild(p); });
    }
    function peProposta(pe, x) {
      var w = el('div', 'mvb-pilha'), e = est(x), a;
      if (x.tel) { a = ligacao('mvb-btn pri', x); a.id = 'b-com-ligar'; a.appendChild(document.createTextNode('Ligar' + (R.pessoa(x) ? ' a ' + R.pessoa(x) : ''))); w.appendChild(a); }
      if (podeAnotar() && e !== 'enviar') { var n = bt('mvb-btn' + (x.tel ? '' : ' pri'), e === 'erro' ? 'Rever a nota' : 'Nota de visita'); n.id = 'b-com-nota'; n.addEventListener('click', function () { abrirNota(x, { volta: true }); }); w.appendChild(n); }
      if (!w.firstChild) { var f = bt('mvb-btn', 'Fechar'); f.id = 'b-com-fechar'; f.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(f); }
      pe.appendChild(w);
    }
    /** Ao fechar, o foco volta à linha de onde se veio (ou ao título do ecrã). */
    function volta(vista, id) { return function () { return [].filter.call(document.querySelectorAll('#' + vista + ' [data-prop]'), function (b) { return b.getAttribute('data-prop') === id; })[0] || $(vista === 'v-propostas' ? 'com-h1' : 'h-hola'); }; }
    function abrirProposta(id) {
      var x = achar(id); if (!x) { K.toast('Esta proposta já não aparece nestas listas. Vê-a no computador.'); return; }
      S.aberta = id; S.visto = aspeto(x);
      var f = K.folha({ b: true, titulo: R.pessoa(x) || x.obra, sub: [R.pessoa(x) ? x.obra : '', x.acaoData ? 'follow-up' : '', x.acaoData ? R.quando(x) : ''].filter(Boolean).join(' · '),
        corpo: function (cc) { corpoProposta(cc, x); }, pe: function (pe) { peProposta(pe, x); }, depois: volta(K.vista(), id) });
      if (f) f.setAttribute('data-dono', 'com-prop:' + id);
    }

    // ── «Nota de visita»: de quem é, e o que ficou combinado ──
    /** De que proposta é a visita: os follow-ups primeiro, e as que estão sem resposta. */
    function abrirEscolha() {
      var d = doDia(), ls = R.todas(d).filter(function (x) { return est(x) !== 'enviar'; });
      if (!podeAnotar()) { K.toast('Por agora, regista a visita no computador.'); return; }
      if (ls.length === 1 && d.nFollowups + d.nSemResposta === 1) { abrirNota(ls[0], {}); return; }
      var f = K.folha({ b: true, alta: ls.length > 6, titulo: 'Nota de visita', sub: ls.length ? 'De que proposta foi a visita?' : '',
        corpo: function (cc) {
          ls.forEach(function (x) { cc.appendChild(linha(x, x.acaoData ? 'f' : 'p', function () { abrirNota(x, {}); }, 'com-e')); });
          var p = el('p', 'mv-folha-txt', ls.length ? 'De outra proposta: regista a visita no computador.' : (d && d.followups ? 'Não há follow-ups para hoje nem propostas à espera de resposta. Regista a visita no computador.' : (K.online() ? 'Ainda não consegui ler as propostas de hoje. Tenta daqui a pouco.' : 'Sem rede não vejo as propostas de hoje. Regista a visita quando houver rede, ou no computador.'))); p.id = 'com-escolha-txt'; cc.appendChild(p);
        } });
      if (f) f.setAttribute('data-dono', 'com-escolha');
    }
    /** o: { volta (veio da folha da proposta), texto }. Depois de uma recusa volta o texto e a escolha faz-se outra vez. */
    function abrirNota(x, o) {
      var des = est(x) !== 'erro' && S.textos[x.id], guardado = o.texto != null ? o.texto : (des ? des.texto : (est(x) === 'erro' ? naFila(x) : '')), c = doDia(), d = { hoje: hoje(), datas: c ? c.datas : {} };
      S.aberta = ''; S.nota = { x: x, d: d, px: R.escolhaValida(x, d, des && o.texto == null ? des.px : null), volta: !!o.volta, texto: guardado, inicial: guardado, vista: K.vista() }; mostrarNota();
    }
    function mostrarNota() {
      var n = S.nota; if (!n) return;
      var f = K.folha({ b: true, titulo: 'Nota de visita', sub: R.titulo(n.x),
        corpo: function (cc) {
          var lb = el('label', 'mv-lh', 'O que ficou combinado'), ta = el('textarea', 'mv-campo curto'), er = el('p', 'mv-erro vld-erro', ''), p = el('p', 'mv-folha-txt', ''); lb.htmlFor = ta.id = 'c-com-nota';
          ta.maxLength = R.TEXTO_MAX; ta.value = n.texto; ta.setAttribute('autocapitalize', 'sentences'); ta.setAttribute('aria-describedby', 'com-nota-erro com-nota-txt');
          ta.addEventListener('input', function () { n.texto = ta.value; if (!er.hidden) erroNota(); });
          er.id = 'com-nota-erro'; er.setAttribute('role', 'alert'); er.hidden = true; p.id = 'com-nota-txt';
          cc.appendChild(lb); cc.appendChild(ta); cc.appendChild(er); if (n.x.pede) corpoProximo(cc, n); cc.appendChild(p);
        },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', R.botao(n.x, n.d, n.px)), v = bt('mvb-btn', n.volta ? 'Voltar' : 'Agora não'); b.id = 'b-com-guardar'; v.id = 'b-com-voltar';
          b.addEventListener('click', guardarNota);
          v.addEventListener('click', function () { if (porGuardar()) { perguntarSair(); return; } sairDaNota(); });
          w.appendChild(b); w.appendChild(v); pe.appendChild(w);
        },
        foco: function () { return $('c-com-nota'); }, depois: volta(n.vista, n.x.id),
        segura: function () { if (!porGuardar()) return false; perguntarSair(); return true; } });
      if (f) f.setAttribute('data-dono', 'com-nota');
      dizNota();
    }
    /** «Quando é o próximo follow-up?»: as escolhas do computador. Mudar de escolha não redesenha a folha (o texto e o foco ficam). */
    function corpoProximo(cc, n) {
      var h = el('p', 'mv-lh', 'Quando é o próximo follow-up?'), g = el('div', 'mv-chips envolve'), a = R.accaoTexto(n.x.prox), lb = el('label', 'mv-lh', 'Data do próximo follow-up'), inp = el('input', 'mv-in'), er = el('p', 'mv-erro vld-erro', '');
      h.id = 'com-fu-t'; g.id = 'com-fu'; g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'com-fu-t'); g.setAttribute('aria-describedby', 'com-fu-erro');
      R.opcoes(n.x, n.d).forEach(function (o) {
        var b = bt('mv-chip', o[1]); b.setAttribute('data-fu', o[0]); b.setAttribute('aria-pressed', String(n.px.k === o[0]));
        b.addEventListener('click', function () { n.px.k = o[0]; dizNota(); if (!er.hidden) erroProximo(); if (o[0] === 'data') inp.focus(); }); g.appendChild(b);
      });
      inp.type = 'date'; inp.id = 'c-com-fu'; lb.htmlFor = inp.id; lb.id = 'com-fu-l'; inp.min = n.d.hoje; inp.value = n.px.data; inp.setAttribute('aria-describedby', 'com-fu-erro');
      var mudou = function () { n.px.data = inp.value; dizNota(); if (!er.hidden) erroProximo(); }; inp.addEventListener('change', mudou); inp.addEventListener('input', mudou);
      er.id = 'com-fu-erro'; er.setAttribute('role', 'alert'); er.hidden = true;
      cc.appendChild(h); if (a) { var ag = el('p', 'mv-folha-txt', 'Agora: ' + a + (n.x.prox.quem ? ', de ' + n.x.prox.quem : '')); ag.id = 'com-fu-agora'; cc.appendChild(ag); }
      cc.appendChild(g); cc.appendChild(lb); cc.appendChild(inp); cc.appendChild(er);
    }
    /** O que a escolha muda na folha: o que está marcado, o campo da data, a frase e o botão. */
    function dizNota() {
      var n = S.nota, g = $('com-fu'); if (!n) return;
      if (g) { [].forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-fu') === n.px.k)); }); $('c-com-fu').hidden = $('com-fu-l').hidden = n.px.k !== 'data'; }
      if ($('com-nota-txt')) $('com-nota-txt').textContent = R.oQueAcontece(n.x, n.d, n.px);
      if ($('b-com-guardar')) $('b-com-guardar').textContent = R.botao(n.x, n.d, n.px);
    }
    function erroProximo() { var n = S.nota, m = R.proximoInvalido(n.x, { hoje: hoje(), datas: n.d.datas }, n.px), er = $('com-fu-erro'); if (er) { er.textContent = m; er.hidden = !m; } return m; }
    function porGuardar() { return !!S.nota && !!S.nota.texto.trim() && S.nota.texto !== S.nota.inicial; }
    function sairDaNota() { var n = S.nota; S.nota = null; if (n && n.volta && achar(n.x.id)) abrirProposta(n.x.id); else K.fecharFolha(); }
    function erroNota() { var m = R.textoInvalido(S.nota.texto), er = $('com-nota-erro'); if (er) { er.textContent = m; er.hidden = !m; } return m; }
    function guardarNota() {
      var n = S.nota; if (!n) return;
      var mt = erroNota(), mp = erroProximo(), i = mt ? $('c-com-nota') : (mp ? $(n.px.k === 'data' ? 'c-com-fu' : 'com-fu') : null);
      if (mt || mp) { if (i) (i.id === 'com-fu' ? i.firstChild : i).focus(); return; }
      if (est(n.x) === 'enviar') { K.toast('Já há uma nota desta proposta a ser guardada. Espera que siga e guarda esta.'); return; }
      S.nota = null; S.textos[n.x.id] = { texto: n.texto, px: n.px }; K.fecharFolha();
      var prox = R.proximoDe(n.x, n.d, n.px), rs = R.resumoProximo({ proximo: prox });
      VA.comando({ tipo: 'nota', item: Object.assign({}, n.x, { nome: '«' + R.curto(n.texto, 80) + '»' + (rs ? ' · ' + rs : '') }), dia: hoje(), texto: n.texto, proximo: prox }, R.feito(n.x) + (rs ? ' · ' + rs : ''));
    }
    function perguntarSair() {
      var f = K.folha({ b: true, titulo: 'Sair sem guardar?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se a nota que escreveste e o próximo follow-up fica por marcar.')); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), c = bt('mvb-btn pri', 'Continuar a escrever'), s = bt('mvb-btn', 'Sair sem guardar'); c.id = 'b-com-continuar'; s.id = 'b-com-sair';
          c.addEventListener('click', mostrarNota); s.addEventListener('click', function () { S.nota = null; K.fecharFolha(); }); w.appendChild(c); w.appendChild(s); pe.appendChild(w);
        } });
      if (f) f.setAttribute('data-dono', 'com-sair');
    }

    /** A folha de uma proposta acompanha a leitura; a da nota não se toca (há texto a meio). */
    function redesenharFolha() {
      if (!folhaAberta()) return;
      var x = achar(S.aberta);
      if (!x) { K.fecharFolha(); K.toast(doDia() ? 'Esta proposta já não está nestas listas: vê-a no computador.' : 'O dia mudou: vê outra vez o que é para hoje.'); return; }
      if (aspeto(x) === S.visto) return;
      S.visto = aspeto(x);
      var c = $('fx-c'), pe = $('fx-p'), ae = document.activeElement, foco = ae && (pe.contains(ae) || c.contains(ae)) ? ae.id : '';
      limpar(c); corpoProposta(c, x); limpar(pe); peProposta(pe, x);
      if (foco) K.A.focar($(foco) || $('fx-t'));
    }
    function redesenhar() { var v = K.vista(); if (VISTAS.indexOf(v) >= 0 && K.A.vista() === v) { if (ativo()) desenhar(v); } redesenharFolha(); }

    // ── O que o servidor disse a uma nota (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      var id = String(q.registoId).slice(R.PREFIXO.length);
      if (res.estado === 'entregue') { delete S.textos[id]; if (data && data.comercial) R.marcarNota(data.comercial, id, q.resposta); K.toast(R.entregue(q), { ms: 6000 }); }
      else if (res.estado === 'parar') { if (data && data.comercial) R.marcarActual(data.comercial, id, (q.details || {}).actual); K.toast(q.campos.obra + ': ' + (q.erro || 'a nota não entrou'), { ms: 6000 }); }
    }
    /** «Ver» uma nota parada em «Por enviar»: o texto volta à folha, mesmo que a proposta já não venha na leitura. */
    function verDaFila(q) { K.irHoje(); var x = achar(String(q.registoId).slice(R.PREFIXO.length)) || R.daFila(q); if (x && dados()) abrirNota(x, { texto: q.campos.texto }); }

    var api = { VISTAS: VISTAS, ROTULO: { 'v-propostas': 'Propostas' }, TITULO: { 'v-propostas': 'Propostas' }, ativo: ativo, desenharHoje: desenharHoje, desenhar: desenhar, abrirEm: abrirEm, abrirProposta: abrirProposta, podeAnotar: podeAnotar, abrirEscolha: abrirEscolha,
      redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S = novo(); } };
    VA.ligar('nota', api);
    return api;
  }
  self.DoeMovelComercialEcra = { criar: criar };
}());
