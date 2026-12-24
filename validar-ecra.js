/* DOE · Telemóvel — o ecrã de «Por validar» (Diretor de Produção, entrega 1, 15 dez 2026). Desenho: o perfil «7 · Diretor de
   Produção» do protótipo aprovado pelo Pedro a 15 dez 2026 (movel-perfis/prototipo.html), na direcção B «Marca» (herói
   petróleo, cartões sem filete, um só ponto de cor por linha; o detalhe numa folha). A lógica é a de validar.js (pura, testada
   em Node e contra o servidor real); a casca dá o kit (`K`) e desenha o herói. Regras:
   - tudo o que vem do servidor entra por textContent;
   - só com a funcionalidade `validar` (Edge + SQL de 15 dez); a Edge de antes (403 TOKEN_DE_AMBITO, 404) deixa-o fora nesta
     abertura, sem pedir o login; a conta que o servidor recusa (só de telemóvel, externa, só leitura) perde-o;
   - numa conta sem obras o Hoje é «N por validar» (casca.js, desenharValidar) só se houver alguma coisa à espera ou se a
     conta aprova o nível 3 (`aprovaNivel3` do servidor; relevante()) — senão fica o Hoje de sempre; numa com obras (o perfil
     «Aprovador», 22 dez 2026), o mesmo cartão «Por validar» fixo no topo do Hoje (seccaoAprovador), com 3 linhas e «Ver tudo (N)», que some sem nada à espera (guarda o lugar enquanto se lê e durante o Desfazer);
   - a ordem dos fornecedores, o «mais barato» e o «proposta incompleta» são os do servidor (nada se compara aqui);
   - as decisões vão na fila única da casca (tipo 'val', por conta, no IndexedDB), com Desfazer de 5 s (com o aviso à vista
     nada sai); sem rede ficam «por enviar» e seguem sozinhas; 409 MUDOU relê e diz o que mudou; ACIMA_DO_SALDO pergunta
     outra vez e repete com acimaDoSaldoVisto;
   - a leitura é a pedido (com a do Hoje, ao voltar a rede, ao tocar na data) e a cópia fica na localStorage numa chave
     própria com a conta dentro (`doeMovel.validar`); a casca apaga-a ao sair e quando o telemóvel é desligado;
   - (entrega 2, 15 dez 2026) os Críticos: o retrato do computador que vem na mesma leitura (`criticos`, só a quem aprova o
     nível 3). No Hoje, «Assuntos críticos N» com as primeiras 5, «Ver todos» e «atualizado às HH:MM» (âmbar com mais de 1
     dia); sem retrato, «Ainda sem retrato do computador». A folha agrupa por obra; tocar numa linha mostra todos os motivos. */
(function () {
  'use strict';
  var V = self.DoeMovelVal, D = self.DoeMovelDiario;
  if (!V || !D) return;
  var MS_RELER = 30 * 1000, ESPERAS = self.DOE_MOVEL_ESPERAS_LER || [5000, 30000, 120000];

  function criar(K) {
    var ADIAR = self.DOE_MOVEL_TF_ADIAR || 5000;
    var S = novo();
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var PF = {};        // os ecrãs dos perfis, por comando (22 dez 2026): 'avisar' é o do RH (rh-ecra.js), 'data' o das Compras (compras-ecra.js); os comandos deles vão nesta fila e abrem a folha deles
    function doPerfil(q) { return Object.prototype.hasOwnProperty.call(PF, q.accao) ? PF[q.accao] : null; }
    function campoPerfil(k) { var d = ativo() ? dados() : null; return (d && d[k]) || null; }
    var retidos = {};   // os comandos com o Desfazer à vista (a casca não os envia)
    function novo() { return { lendo: false, erro: '', fora: false, foraTexto: '', recusa: '', semLigacao: false, lidoMs: 0, leu: false, falhas: 0, timer: null, ger: 0, copia: null, aberto: '', obs: null, form: null }; }

    // ── A cópia da conta (memória e localStorage, chave própria) ──
    // Os Críticos (entrega 2) vão numa chave à parte (V.LS_CRIT), com o seu tecto: um retrato grande nunca apaga a cópia dos
    // mapas e das férias. Sem a chave, a cópia fica sem `criticos` (= o servidor não o mandou).
    function lsLer(k) { try { return localStorage.getItem(k || V.LS); } catch (e) { return null; } }
    function lsApagar(k) { try { if (k) localStorage.removeItem(k); else { localStorage.removeItem(V.LS); localStorage.removeItem(V.LS_CRIT); } } catch (e) { /* sem armazenamento */ } }
    function lsGravar(k, g) { if (!g) return false; try { localStorage.setItem(k, g.texto); return true; } catch (e) { return false; } }
    function copia() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia;
      var t = lsLer(), c = t ? V.deGuardado(t, conta) : null;
      if (t && !c) lsApagar();
      if (c) {
        delete c.data.criticos;
        var tc = lsLer(V.LS_CRIT), cr = tc ? V.deGuardadoCriticos(tc, conta) : null;
        if (cr) c.data.criticos = cr.criticos; else if (tc) lsApagar(V.LS_CRIT);
      }
      S.copia = c ? { contaId: conta, data: c.data, lidoEm: c.lidoEm } : null;
      return S.copia;
    }
    function gravarLs(c) {
      if (!lsGravar(V.LS, V.paraGuardar(c.contaId, c.data, c.lidoEm))) { lsApagar(); return; }
      var temCrit = c.data && Object.prototype.hasOwnProperty.call(c.data, 'criticos');
      if (!temCrit || !lsGravar(V.LS_CRIT, V.paraGuardarCriticos(c.contaId, c.data.criticos))) lsApagar(V.LS_CRIT);
    }
    function guardar(data, lidoEm) { S.copia = { contaId: K.contaId(), data: data, lidoEm: lidoEm }; gravarLs(S.copia); }
    function apagarCopia() { S.copia = null; lsApagar(); }
    function dados() { var c = copia(); return c ? c.data : null; }
    function dadosVista() { var d = dados(); return d ? V.comPendentes(d, K.fila(), K.contaId()) : null; }
    function itens() { return V.itens(dadosVista()); }
    function achar(k) { return itens().filter(function (x) { return x.k === k; })[0] || null; }

    // ── Quem tem «Por validar» (o servidor decide) ──
    function disponivel() { return V.disponivel(K.funcs()); }
    function recusado() { return !!S.recusa && S.recusa !== 'SEM_PERFIL'; }
    function ativo() { return !S.fora && !recusado() && disponivel(); }
    /** A página SABE o que está por validar agora: leu nesta abertura, com rede e sessão (só então «Nada por validar.»). */
    function certo() { return S.leu && !S.semLigacao && K.online() && K.A.sessaoValida() && !!dados(); }

    // ── Leitura ──
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !ativo()) return;
      if (!K.online() || !K.A.sessaoValida()) { redesenhar(); return; }
      if (!forcar && Date.now() - S.lidoMs < MS_RELER && copia()) return;
      var conta = K.contaId(), s0 = S, g0 = S.ger;
      S.lendo = true; clearTimeout(S.timer); redesenhar();
      var r;
      try { r = await V.lerValidar(K.deps()); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta: esta leitura não é dela
      if (r.ok) {
        if (S.ger !== g0) { S.lidoMs = 0; return ler(true); }   // uma decisão teve resposta entretanto: lê-se outra vez
        var d = V.fundir(r.data);
        // Comercial: uma falha passageira (listas `null`) não apaga a lista boa do mesmo dia.
        var ant = copia() && copia().data && copia().data.comercial, novo = d && d.comercial;
        if (ant && novo && ant.hoje === novo.hoje) { if (novo.visitas == null) novo.empresas = ant.empresas; ['lista', 'mercado', 'reunioes', 'visitas'].forEach(function (k) { if (novo[k] == null) novo[k] = ant[k]; }); }
        if (d) guardar(d, d.lidoEm || new Date().toISOString());
        S.erro = ''; S.recusa = ''; S.semLigacao = false; S.falhas = 0; S.lidoMs = Date.now(); S.leu = true;
        redesenhar(); if (AV) AV.aoLer(); return;
      }
      var f = V.falha(r);
      if (f.tipo === 'rede') { S.semLigacao = K.online(); redesenhar(); return; }
      if (f.tipo === 'embreve') { S.fora = true; S.foraTexto = f.texto; redesenhar(); return; }
      if (f.tipo === 'recusa') { apagarCopia(); S.recusa = f.code; if (!f.tirar) S.erro = f.texto; redesenhar(); return; }
      if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
      S.erro = f.texto;
      if (f.tipo === 'repetir') {
        var ms = Math.max(ESPERAS[Math.min(S.falhas, ESPERAS.length - 1)], (f.retryAfter || 0) * 1000); S.falhas++;
        S.timer = setTimeout(function () { ler(true); }, ms);
      }
      redesenhar();
    }
    function redesenhar() { K.redesenharHoje(); if (K.redesenharObras) K.redesenharObras(); redesenharFolha(); redesenharCriticos(); Object.keys(PF).forEach(function (k) { PF[k].redesenhar(); }); }

    // ── O Hoje: o número, a secção «Por validar» e as linhas do «Precisa de ti» ──
    /** { n, t } do herói: «4 por validar»; sem saber, «–». */
    function numero() { var d = dadosVista(); return { n: d ? String(V.contagem(d)) : '–', t: 'por validar' }; }
    function linha(x, k) {
      var b = bt('mvb-linha so-t vld-linha'), z = x.curto; b.setAttribute('data-k', k || ('vld-' + x.k)); b.setAttribute('data-val', x.k);
      var t = el('span', 'mvb-linha-t'), sub = [x.comErro ? 'não entrou' : '', z.s].filter(Boolean).join(' · '); t.appendChild(el('b', 'mv-obra-n', z.t));
      if (sub) t.appendChild(el('small', x.comErro ? 'neg' : null, sub)); b.appendChild(t);
      if (z.v) b.appendChild(el('span', 'mv-sec-m', z.v));
      b.appendChild(ic('chev'));
      b.setAttribute('aria-label', x.titulo + '. ' + x.sub + (x.comErro ? '. Não entrou' : '') + '. Abrir para decidir');
      b.addEventListener('click', function () { abrirItem(x.k); });
      return b;
    }
    var NO_CARTAO = 3;
    function esqueleto(sec) {
      sec.setAttribute('aria-busy', 'true');
      for (var i = 0; i < 3; i++) { var r = el('div', 'mvb-linha hd-ti-sk'), t = el('span', 'mvb-linha-t'); r.setAttribute('aria-hidden', 'true'); r.appendChild(el('i', 'mv-sk mvb-selo')); t.appendChild(el('i', 'mv-sk w50')); t.appendChild(el('i', 'mv-sk w30')); r.appendChild(t); sec.appendChild(r); }
    }
    /** O cartão «Por validar» do Hoje: uma linha curta por coisa (23 dez 2026: o que é, o código e o valor; o resto ao abrir), o
        contador, e o que a página não sabe dito. Só as primeiras `max` (3) e «Ver tudo (N)» no cabeçalho, que abre a folha com todas.
        `o` (o RH, 22 dez 2026): { titulo, nada }, as palavras dele («Por confirmar»). */
    function seccao(max, o) {
      o = o || {}; max = max || NO_CARTAO; S.tituloSec = o.titulo || 'Por validar';
      var d = dadosVista(), ls = V.itens(d), mais = ls.length > max;
      var sec = el('section', 'mvb-cartao vld-sec'); sec.id = 'vld-sec'; sec.setAttribute('aria-labelledby', 'vld-sec-t');
      var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, o.titulo || 'Por validar'); h2.id = 'vld-sec-t';
      if (ls.length) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(ls.length))); }
      h.appendChild(h2);
      if (mais) {
        var vt = bt('mvb-cartao-lk', 'Ver tudo (' + ls.length + ')'); vt.id = 'b-vld-tudo'; vt.setAttribute('data-k', 'vld-tudo'); vt.setAttribute('aria-haspopup', 'dialog');
        vt.setAttribute('aria-label', 'Ver tudo (' + ls.length + '): ' + S.tituloSec); vt.addEventListener('click', abrirTodos); h.appendChild(vt);
      }
      sec.appendChild(h);
      if (!d) {
        if (S.erro) sec.appendChild(el('p', 'mv-nada vld-msg', S.erro));
        else if (S.fora) sec.appendChild(el('p', 'mv-nada vld-msg', S.foraTexto));
        else if (S.lendo || (K.online() && K.A.sessaoValida())) esqueleto(sec);
        else if (!K.online()) sec.appendChild(el('p', 'mv-nada vld-msg', 'Ainda não tenho neste telemóvel o que está por validar: aparece quando houver rede.'));
        else sec.appendChild(el('p', 'mv-nada vld-msg', 'A sessão acabou. Entra outra vez para ver o que está por validar.'));
        return sec;
      }
      if (S.erro) sec.appendChild(faixa('ama', 'alerta', S.erro));
      var soPc = d.datas && self.DoeMovelDatas ? self.DoeMovelDatas.notaComputador(d.datas) : '';   // com propostas só do computador, «Nada por validar.» não era verdade
      if (!ls.length && !soPc) {
        var calmo = el('p', 'mvb-linha hd-ti-calmo'); calmo.id = 'vld-nada';
        var ci = el('span', 'mvb-selo pos'); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); calmo.appendChild(ci);
        calmo.appendChild(el('span', 'mvb-linha-t', certo() ? (o.nada || 'Nada por validar.') : 'Nada por validar, com o que este telemóvel sabe.')); sec.appendChild(calmo);
      } else (mais ? ls.slice(0, max) : ls).forEach(function (x) { sec.appendChild(linha(x)); });
      if (d.truncado) sec.appendChild(el('p', 'vld-nota', 'Há mais no computador: aqui só os primeiros.'));
      if (soPc) nota(sec, soPc, 'vld-so-pc');
      return sec;
    }
    /** O cartão «Por validar» fixo do Hoje de uma conta COM obras (o perfil «Aprovador»: o Gestor de Projeto e o Diretor de
        Obra, 22 dez 2026): o mesmo cartão e as mesmas linhas do Diretor de Produção, por cima do «Precisa de ti», mas só as 3
        primeiras e «Ver tudo (N)» (a folha com todas). Só quando há alguma coisa à espera (a leitura é a do servidor, que só
        manda o que cabe a esta conta); sem nada, ou sem saber, não aparece (uma mensagem de «sem rede» em todas as contas que
        nunca validam seria ruído). Dois casos guardam o lugar para o ecrã não saltar: enquanto se lê pela primeira vez neste
        telemóvel (sem cópia), o esqueleto; e durante o Desfazer, o cartão fica mesmo que a última coisa já tenha saído. */
    function nRetidos() { return Object.keys(retidos).length; }
    function haCartao() { var d = dadosVista(); return !!d && (V.itens(d).length > 0 || nRetidos() > 0); }
    /** Uma leitura está por chegar (esta abertura ainda não leu, há rede e sessão, e nada a travou). */
    function aLer() { return ativo() && !S.leu && K.online() && K.A.sessaoValida() && !S.erro && !S.semLigacao && !S.recusa; }
    function seccaoAprovador() {
      if (!ativo()) return null;
      if (haCartao()) return seccao();
      if (!dados() && aLer()) return seccao();   // sem cópia: o esqueleto das 3 linhas (seccao() desenha-o sem dados)
      return null;
    }
    /** O que «Precisa de ti» sabe do «Por validar»: 'cartao' (há cartão à vista), 'lendo' (a leitura vem a caminho), 'saber'
        (sem leitura certa e sem uma a caminho: sem rede, falhou, a sessão acabou) ou '' (a página SABE que não há nada). Só
        com '' a linha calma «Nada à tua espera.» diz a verdade. */
    function estadoTi() {
      if (!ativo()) return '';
      if (haCartao()) return 'cartao';
      if (certo()) return '';
      return aLer() ? 'lendo' : 'saber';
    }

    // ── Os Críticos (entrega 2, 15 dez 2026): o «Retrato do computador» (validar.js, fundirCriticos) ──
    /** O retrato, ou null (sem retrato); undefined = esta conta não o recebe (não aprova o nível 3, ou a Edge de antes). */
    function criticos() { var d = dados(); return d ? d.criticos : undefined; }
    /** O Diretor de Produção tem «Críticos»: quem aprova o nível 3 (o servidor só lhe manda o campo a ele). */
    function temCriticos() { var d = dados(); return !!d && d.aprovaNivel3 === true; }
    function linhaCritico(x, k, aberta) {
      var b = bt('mvb-linha vld-linha vld-crit'); b.setAttribute('data-k', k); b.setAttribute('data-crit', x.issueId);
      // o vermelho (atrasada) tem outro ícone, além da cor e da palavra «Atrasada» no texto (subCritico)
      var s = el('span', 'mvb-selo ' + x.cor); s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(x.cor === 'neg' ? 'relogio' : 'critico')); b.appendChild(s);
      var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, V.tituloCritico(x)));
      if (aberta) { if (x.cor === 'neg') t.appendChild(el('small', null, 'Atrasada')); var ul = el('ul', 'vld-motivos vld-crit-m'); x.motivos.forEach(function (m) { ul.appendChild(el('li', null, m)); }); if (x.maisMotivos) ul.appendChild(el('li', null, '+' + x.maisMotivos + ' no computador')); t.appendChild(ul); }
      else t.appendChild(el('small', null, V.subCritico(x)));
      b.appendChild(t);
      return b;
    }
    /** A hora do retrato, a âmbar quando tem mais de 1 dia. */
    function notaHora(c, onde) {
      var h = V.idadeRetrato(c.geradoEm, new Date()); if (!h) return;
      var p = el('p', 'vld-nota vld-crit-hora' + (h.velho ? ' vld-velho' : ''), h.texto + (h.velho ? ' · o computador não o refaz há mais de 1 dia' : '')); p.id = onde + '-hora';
      return p;
    }
    /** «5 assuntos críticos · 4 atrasados»: uma linha no Hoje (23 dez 2026) que abre a folha por obra. Um retrato com mais de 1 dia
        diz de quando é; sem retrato, di-lo. */
    function seccaoCriticos() {
      var c = criticos(), HE = K.hj(), sec = HE.cartao('crit-sec', []); sec.setAttribute('aria-label', 'Assuntos críticos');
      if (!c) { var p0 = el('p', 'mv-nada vld-msg', 'Ainda sem retrato do computador.'); p0.id = 'crit-sem'; sec.appendChild(p0); return sec; }
      var h = V.idadeRetrato(c.geradoEm, new Date()), velho = h && h.velho ? h.texto : '', at = V.nAtrasados(c), sub = [at ? at + (at === 1 ? ' atrasado' : ' atrasados') : '', velho].filter(Boolean).join(' · ');
      if (!c.total && !velho) sec.appendChild(HE.calmo('Nada crítico.', 'crit-nada'));
      else sec.appendChild(HE.linha({ ic: 'critico', t: !c.total ? 'Nada crítico' : c.total === 1 ? '1 assunto crítico' : c.total + ' assuntos críticos', s: sub, sc: at ? 'neg' : 'vld-alerta', k: 'crit-todos', folha: true, fn: function () { abrirCriticos(); } }));
      return sec;
    }
    /** A folha dos Críticos, agrupada por obra: cada linha diz o primeiro motivo e «+N»; tocar abre-a com todos. `obraId`:
        só essa obra (das Obras). */
    function abrirCriticos(obraId) {
      var c = criticos();
      if (!c) { K.toast(c === null ? 'Ainda sem retrato do computador.' : 'Os críticos ainda não chegaram a este telemóvel.'); return; }
      S.crit = { obra: obraId || '', abertas: {} };
      var gs = V.criticosPorObra(c, obraId), o0 = gs[0] ? gs[0].obra : c.obras.filter(function (y) { return y.id === obraId; })[0];
      var d = K.folha({ b: true, alta: true, titulo: 'Assuntos críticos', sub: obraId && o0 ? [o0.codigo, o0.nome].filter(Boolean).join(' · ') : (c.total + (c.total === 1 ? ' localização' : ' localizações')),
        corpo: function (cc) { corpoCriticos(cc); },
        // as Obras podem ter sido redesenhadas com a folha aberta: o foco volta à linha de onde se abriu
        depois: obraId ? function () { return document.querySelector('#v-obras [data-k="crit-obra-' + obraId + '"]') || document.querySelector('#v-obras [data-k="obra-' + obraId + '"]') || $('ob-h1'); } : null });
      if (d) d.setAttribute('data-dono', 'crit:' + (obraId || ''));
    }
    function corpoCriticos(cc) {
      var c = criticos(), st = S.crit || { obra: '', abertas: {} };
      if (!c) return;
      var gs = V.criticosPorObra(c, st.obra);
      // o telemóvel só recebe os primeiros da lista: a obra pode ter críticos sem nenhum deles aqui
      var oc = !gs.length && c.truncado && st.obra ? c.obras.filter(function (y) { return y.id === st.obra; })[0] : null;
      if (!gs.length) { var n = el('p', 'mv-folha-txt', oc && oc.criticos ? (oc.criticos === 1 ? 'O crítico desta obra só se vê no computador.' : 'Os ' + oc.criticos + ' críticos desta obra só se veem no computador.') : 'Nada crítico' + (st.obra ? ' nesta obra.' : '.')); n.id = 'crit-f-nada'; cc.appendChild(n); }
      gs.forEach(function (g) {
        if (!st.obra) sec(cc, [g.obra.codigo, g.obra.nome].filter(Boolean).join(' · '));
        var w = el('div', 'mv-grupo vld-crit-g'); w.setAttribute('data-obra', g.obra.id);
        g.itens.forEach(function (x) {
          var ab = !!st.abertas[x.issueId], b = linhaCritico(x, 'cf-' + x.issueId, ab);
          if (V.nMotivos(x) > 1 || ab) {
            b.setAttribute('aria-expanded', String(ab));
            b.addEventListener('click', function () { st.abertas[x.issueId] = !st.abertas[x.issueId]; redesenharCriticos(); });
          } else b.setAttribute('aria-disabled', 'true');
          w.appendChild(b);
        });
        cc.appendChild(w);
      });
      if (c.truncado && !(oc && oc.criticos)) nota(cc, 'Há mais no computador: aqui só os primeiros.');
      var hr = notaHora(c, 'crit-f'); if (hr) cc.appendChild(hr);
    }
    function redesenharCriticos() {
      if (!folhaDe('crit:')) return;
      var cc = $('fx-c'), ae = document.activeElement, k = ae && cc.contains(ae) ? ae.getAttribute('data-k') : null, top = cc.scrollTop;
      limpar(cc); corpoCriticos(cc); cc.scrollTop = top;
      if (k) { var y = cc.querySelector('[data-k="' + k + '"]'); if (y) { try { y.focus({ preventScroll: true }); } catch (e) { y.focus(); } } }
    }
    /** A linha de estado de uma obra nas Obras do Diretor de Produção. → { texto, cor } ou null. */
    function estadoObra(obraId) { var c = criticos(); return c ? V.estadoObra(c, obraId) : null; }

    // ── As folhas ──
    function faixa(cls, nomeIc, texto, titulo) { var f = el('div', 'mv-faixa vld-faixa ' + (cls || '')); f.setAttribute('role', 'status'); f.appendChild(ic(nomeIc || 'alerta')); var t = el('span', 'mv-faixa-t'); if (titulo) { t.appendChild(el('b', null, titulo)); t.appendChild(document.createTextNode(' · ')); } t.appendChild(document.createTextNode(texto)); f.appendChild(t); return f; }
    function sec(cc, t) { cc.appendChild(el('h3', 'vld-sec-h', t)); }
    function campos(cc, pares) {
      var w = el('div', 'mvb-campos');
      pares.forEach(function (p) { var c = el('div', 'mvb-campo' + (p[2] ? ' vld-bloco' : '')); c.appendChild(el('span', null, p[0])); c.appendChild(el('b', null, p[1])); w.appendChild(c); });
      cc.appendChild(w); return w;
    }
    function nota(cc, txt, id) { var p = el('p', 'vld-nota', txt); if (id) p.id = id; cc.appendChild(p); return p; }
    function itemDaFila(id) { return id ? K.fila().filter(function (q) { return q.id === id; })[0] || null : null; }
    function faixaErro(cc, x) {
      if (!x.comErro) return;
      var q = itemDaFila(x.filaId), f = faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'Não entrou');
      var lk = bt('mv-faixa-b', 'Ver em «Por enviar»'); lk.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir('v-fila'); });
      f.querySelector('.mv-faixa-t').appendChild(document.createElement('br')); f.querySelector('.mv-faixa-t').appendChild(lk); cc.appendChild(f);
    }
    function semComandos() { var d = dados(); return !!d && d.comandos === false; }
    function subMapaFolha(m) {
      var quem = [m.submetidaPorNome, m.submetidaEm ? D.textoDiaMes(String(m.submetidaEm).slice(0, 10)) : ''].filter(Boolean).join(', ');
      return [m.obra && (m.obra.nome || m.obra.codigo), m.versaoN ? 'V' + m.versaoN : '', V.nivelTxt(m.nivelPendente) + (m.nivelRotulo ? ' (' + m.nivelRotulo + ')' : ''), quem ? 'de ' + quem : ''].filter(Boolean).join(' · ');
    }
    function transporte(f) { return f.transporteIncluido ? 'transporte incluído' : (f.transporteValor != null ? '+ ' + V.eur(f.transporteValor) + ' de transporte' : 'transporte à parte'); }
    /** Os fornecedores lado a lado, em linhas compactas, pela ordem do servidor (a do computador: o total nivelado); o
        adjudicado marcado; quem não cotou todas as peças diz «proposta incompleta» (o total dele não é comparável). */
    function fornecedores(cc, m) {
      var l = (m.fornecedores || []).slice();
      var w = el('div', 'vld-forn'); w.id = 'vld-forn';
      l.forEach(function (f) {
        var r = el('div', 'vld-f' + (f.adjudicado ? ' on' : '')), top = el('div', 'vld-f-l'), n = el('span', 'vld-f-n');
        if (f.adjudicado) n.appendChild(ic('ok'));
        n.appendChild(document.createTextNode(f.nome || '')); top.appendChild(n);
        top.appendChild(el('b', 'vld-f-v', f.total != null ? V.eur(f.total) : 'sem preço')); r.appendChild(top);
        r.appendChild(el('small', null, [f.adjudicado ? 'proposto' : '', f.completo === false ? 'proposta incompleta' : '', transporte(f), V.prazoTxt(f), f.condPagamento ? 'pag. ' + f.condPagamento : ''].filter(Boolean).join(' · ')));
        var or = V.origemTxt(f); if (or) { var os = el('small', 'vld-f-or' + (or.falta ? ' falta' : ''), or.texto); r.appendChild(os); }
        if (f.completo === false) r.setAttribute('data-incompleta', 'true');
        if (f.prazo && f.prazo.estado === 'falha') r.setAttribute('data-atrasa', 'true');
        if (f.adjudicado || f.completo === false) r.setAttribute('aria-label', f.nome + (f.adjudicado ? ', proposto' : '') + (f.completo === false ? ', proposta incompleta' : '') + ': ' + (f.total != null ? V.eur(f.total) : 'sem preço') + (or ? '. ' + or.texto : ''));
        w.appendChild(r);
      });
      cc.appendChild(w);
    }
    function corpoMapa(cc, x) {
      var m = x.x, adj = m.adjudicacao || {};
      faixaErro(cc, x);
      sec(cc, 'Fornecedores');
      fornecedores(cc, m);
      var pares = [['Objetivo (seco)', m.valorObjetivo != null ? V.eur(m.valorObjetivo) : '—'], ['Proposto', adj.valor != null ? V.eur(adj.valor) : '—']];
      var fs = V.faceSeco(m); if (fs) pares.push(['Face ao seco', fs.texto]);
      if (m.precisaEm) pares.push(['Precisa em obra', D.textoDiaMes(m.precisaEm)]);
      if (adj.modo === 'PARCIAL') (adj.porFornecedor || []).forEach(function (p) { pares.push([p.nome || 'Fornecedor', p.valor != null ? V.eur(p.valor) : '—']); });
      campos(cc, pares).id = 'vld-valores';
      if (m.justificacao) campos(cc, [['Justificação', m.justificacao, true]]).id = 'vld-just';
      if ((m.motivosJustificacao || []).length) {
        sec(cc, 'Motivos');
        var ul = el('ul', 'vld-motivos'); ul.id = 'vld-motivos'; m.motivosJustificacao.forEach(function (t) { ul.appendChild(el('li', null, t)); }); cc.appendChild(ul);
      }
      if (semComandos()) { nota(cc, 'Validar pelo telemóvel ainda não está instalado no servidor: por agora, valida no computador.', 'vld-n-instalar'); return; }
      // «Validar com observações»: uma opção aqui dentro, não um terceiro botão
      var o = S.obs && S.obs.k === x.k ? S.obs : null;
      var ch = bt('mv-chip vld-obs-b', 'Com observações'); ch.setAttribute('aria-pressed', String(!!(o && o.on))); ch.setAttribute('data-k', 'vld-obs'); ch.id = 'b-vld-obs';
      ch.addEventListener('click', function () { S.obs = { k: x.k, on: !(o && o.on), texto: (o && o.texto) || '' }; redesenharFolha(); var t = $('c-vld-obs'); if (t) t.focus(); });
      var w = el('div', 'mv-chips vld-obs'); w.appendChild(ch); cc.appendChild(w);
      if (o && o.on) {
        area(cc, 'c-vld-obs', 'vld-obs-t', 'As observações', o.texto, V.LIMITES.comentario, function (v) { o.texto = v; atualizarErro('vld-obs-erro', o.texto, V.LIMITES.comentario, 'As observações'); desenharPeMapa(x); });
        cc.appendChild(erroEl('vld-obs-erro', V.textoInvalido(o.texto, V.LIMITES.comentario, 'As observações')));
      }
      if (V.ate3De(m)) nota(cc, 'Aprovas o nível 3: validas até ao fim (os níveis abaixo ficam contigo).', 'vld-n-ate3');
    }
    function peMapa(p, x) {
      if (semComandos()) return;
      var o = S.obs && S.obs.k === x.k && S.obs.on ? S.obs : null, obsTxt = o ? String(o.texto || '').trim() : '';
      var w = el('div', 'mvb-pilha');
      var b = bt('mvb-btn pri'); b.id = 'b-vld-validar'; b.appendChild(ic('ok')); b.appendChild(document.createTextNode(o ? 'Validar com observações' : 'Validar'));
      var falta = o ? (obsTxt ? V.textoInvalido(obsTxt, V.LIMITES.comentario, 'As observações') : 'Escreve as observações (ou tira «Com observações»).') : '';
      b.setAttribute('aria-disabled', falta ? 'true' : 'false');
      b.addEventListener('click', function () {
        var y = achar(x.k); if (!y) { K.fecharFolha(); K.toast('Isto já não está por validar.'); return; }
        if (falta) { K.toast(falta); var e = $('vld-obs-erro'); if (e) { e.textContent = falta; e.hidden = false; } return; }
        S.obs = null; K.fecharFolha();
        comando({ tipo: 'mapa', item: y.x, estado: o ? 'APROVADO_OBS' : 'APROVADO', comentario: obsTxt, ate3: V.ate3De(y.x) }, (o ? 'Validado com observações · ' : 'Validado · ') + y.titulo);
      });
      w.appendChild(b);
      var dv = bt('mvb-btn'); dv.id = 'b-vld-devolver'; dv.appendChild(document.createTextNode('Devolver com motivo'));
      dv.addEventListener('click', function () { abrirForm({ tipo: 'dev', k: x.k, texto: '' }); });
      w.appendChild(dv);
      p.appendChild(w);
    }
    function desenharPeMapa(x) { var pe = $('fx-p'); if (!pe || !folhaDe('val:')) return; limpar(pe); peMapa(pe, x); }
    var PASSO = { DEPT: 'Chefia', RH: 'Confirmação final (RH)' };
    function corpoFerias(cc, x) {
      var f = x.x, n = Number(f.dias) || 0;
      if (x.paradoCode !== 'ACIMA_DO_SALDO') faixaErro(cc, x);   // parado por causa do saldo: a faixa do saldo diz tudo
      if (f.acimaDoSaldo || x.paradoCode === 'ACIMA_DO_SALDO') cc.appendChild(faixa('ama', 'alerta', 'Fica acima do saldo de férias' + (x.paradoDetalhe && x.paradoDetalhe.texto ? ' (' + x.paradoDetalhe.texto + ')' : '') + '.'));
      campos(cc, [['Pessoa', f.nome || '—'], ['Tipo', f.rotulo || 'Ausência'], ['De', f.inicio ? D.textoDiaCurto(f.inicio) : '—'], ['Até', f.fim ? D.textoDiaCurto(f.fim) : '—'],
        ['Dias', n + (n === 1 ? ' dia' : ' dias') + (f.tipo === 'FERIAS' ? ' úteis' : '')], ['Passo', PASSO[f.etapa] || f.etapa || '—']]).id = 'vld-aus';
      if (semComandos()) nota(cc, 'Decidir pelo telemóvel ainda não está instalado no servidor: por agora, decide no computador.', 'vld-n-instalar');
    }
    /** O aviso de uma aprovação: no passo do RH diz o que acontece a seguir (as férias ficam marcadas). */
    function feitoAprovar(y) { return V.passoRH(y.x) ? 'Confirmado · ' + (y.x.nome ? y.x.nome + ' · ' : '') + (y.x.tipo === 'FERIAS' ? 'férias marcadas' : y.titulo) : 'Aprovado · ' + y.titulo; }
    function precisaSaldo(x) { return !!(x.x.acimaDoSaldo || x.paradoCode === 'ACIMA_DO_SALDO'); }
    function peFerias(p, x) {
      if (semComandos()) return;
      var w = el('div', 'mvb-pilha');
      var b = bt('mvb-btn pri'); b.id = 'b-vld-aprovar'; b.appendChild(ic('ok')); b.appendChild(document.createTextNode(V.passoRH(x.x) ? 'Confirmar' : 'Aprovar'));   // o passo do RH é a confirmação final
      b.addEventListener('click', function () {
        var y = achar(x.k); if (!y) { K.fecharFolha(); K.toast('Isto já não está por decidir.'); return; }
        if (precisaSaldo(y)) { confirmarSaldo(y); return; }
        K.fecharFolha(); comando({ tipo: 'ferias', item: y.x, accao: 'aprovar' }, feitoAprovar(y));
      });
      w.appendChild(b);
      var r = bt('mvb-btn'); r.id = 'b-vld-recusar'; r.appendChild(document.createTextNode('Recusar com motivo'));
      r.addEventListener('click', function () { abrirForm({ tipo: 'rec', k: x.k, texto: '' }); });
      w.appendChild(r); p.appendChild(w);
    }
    /** ACIMA_DO_SALDO: pergunta-se (é o confirm() do computador) e o comando repete-se com acimaDoSaldoVisto. */
    function confirmarSaldo(x) {
      var det = x.paradoDetalhe && x.paradoDetalhe.texto ? ' (' + x.paradoDetalhe.texto + ')' : '';
      var d = K.folha({ b: true, titulo: 'Aprovar acima do saldo?', sub: x.titulo + (x.x.nome ? ' · ' + x.x.nome : ''),
        corpo: function (cc) { var t = el('p', 'mv-folha-txt', 'Fica acima do saldo de férias' + det + '. Aprovas na mesma?'); t.id = 'vld-saldo-txt'; cc.appendChild(t); },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var s = bt('mvb-btn pri', 'Aprovar na mesma'); s.id = 'b-vld-saldo-sim';
          s.addEventListener('click', function () { var y = achar(x.k); K.fecharFolha(); if (!y) { K.toast('Isto já não está por decidir.'); return; } comando({ tipo: 'ferias', item: y.x, accao: 'aprovar', acimaDoSaldoVisto: true }, feitoAprovar(y)); });
          var n = bt('mvb-btn', 'Voltar'); n.id = 'b-vld-saldo-nao'; n.addEventListener('click', function () { abrirItem(x.k); });
          w.appendChild(s); w.appendChild(n); p.appendChild(w);
        } });
      if (d) d.setAttribute('data-dono', 'val-saldo:' + x.k);
    }
    /** O que a folha de uma linha mostra: a do tipo dela (as propostas de datas, propostas-datas-ecra.js), a do mapa ou a das férias. */
    function folhaDoTipo(x) { return (PF[x.tipo] && PF[x.tipo].folha) || null; }
    function corpoDe(cc, x) { var f = folhaDoTipo(x); if (f) f.corpo(cc, x); else if (x.tipo === 'mapa') corpoMapa(cc, x); else corpoFerias(cc, x); }
    function peDe(p, x) { var f = folhaDoTipo(x); if (f) f.pe(p, x); else if (x.tipo === 'mapa') peMapa(p, x); else peFerias(p, x); }
    function semPe(x) { var f = folhaDoTipo(x); return f ? f.semComandos() : semComandos(); }
    function abrirItem(k) {
      var x = achar(k);
      if (!x) { K.toast('Isto já não está por validar.'); return; }
      S.aberto = k; S.form = null; if (S.obs && S.obs.k !== k) S.obs = null;
      var d = K.folha({ b: true, alta: x.tipo === 'mapa', titulo: x.titulo, sub: x.tipo === 'mapa' ? subMapaFolha(x.x) : (folhaDoTipo(x) ? folhaDoTipo(x).sub(x.x) : (x.x.nome || '')),
        corpo: function (cc) { corpoDe(cc, x); }, pe: semPe(x) ? null : function (p) { peDe(p, x); },
        segura: function () { if (!(S.obs && S.obs.k === k && S.obs.on && String(S.obs.texto || '').trim())) return false; perguntarSair(function () { abrirItem(k); }); return true; } });
      if (d) d.setAttribute('data-dono', 'val:' + k);
    }
    function abrirPrimeiro() { var l = itens(); if (!l.length) { K.toast(dadosVista() ? 'Nada por validar.' : 'Ainda não sei o que está por validar.'); return; } abrirItem(l[0].k); }
    /** «Ver tudo (N)» do cartão do Aprovador: a folha com todas as linhas (cada uma abre a folha da decisão, no lugar desta). */
    function corpoTodos(cc) {
      var ls = itens();
      if (!ls.length) { var n = el('p', 'mv-folha-txt', 'Nada por validar.'); n.id = 'vld-f-nada'; cc.appendChild(n); return; }
      ls.forEach(function (x) { cc.appendChild(linha(x, 'vt-' + x.k)); });
    }
    function abrirTodos() {
      var n = itens().length;
      var d = K.folha({ b: true, alta: n > 6, titulo: S.tituloSec + ' · ' + n, corpo: corpoTodos,
        depois: function () { return document.querySelector('#v-hoje [data-k="vld-tudo"]') || $('h-hola'); } });
      if (d) d.setAttribute('data-dono', 'val-todos');
    }
    function folhaDe(prefixo) { var d = $('folha-casca'); return d && d.open && String(d.getAttribute('data-dono') || '').indexOf(prefixo) === 0 ? d : null; }
    /** A folha aberta acompanha uma leitura ou um comando; se o que mostra saiu da lista, fecha e diz porquê. */
    function redesenharFolha() {
      if (folhaDe('val-todos')) {   // a folha de «Ver tudo (N)»: acompanha as decisões e as leituras; sem nada, fecha
        var ls = itens(), cl = $('fx-c'), ak = document.activeElement, kk = ak && cl.contains(ak) ? ak.getAttribute('data-k') : null, tp = cl.scrollTop;
        if (!ls.length) { K.fecharFolha(); return; }
        limpar(cl); corpoTodos(cl); $('fx-t').textContent = S.tituloSec + ' · ' + ls.length; cl.scrollTop = tp;
        if (kk) { var yy = cl.querySelector('[data-k="' + kk + '"]'); if (yy) { try { yy.focus({ preventScroll: true }); } catch (e) { yy.focus(); } } }
        return;
      }
      if (!folhaDe('val:') || !S.aberto) return;
      var x = achar(S.aberto); if (!x) { K.fecharFolha(); K.toast('Isto já não está por validar.'); return; }
      var c = $('fx-c'), ae = document.activeElement, k = ae && c.contains(ae) ? ae.getAttribute('data-k') : null, top = c.scrollTop, p = $('fx-p');
      limpar(c); corpoDe(c, x); c.scrollTop = top;
      limpar(p); p.hidden = semPe(x); if (!semPe(x)) peDe(p, x);
      if (k) { var y = c.querySelector('[data-k="' + k + '"]'); if (y) { try { y.focus({ preventScroll: true }); } catch (e) { y.focus(); } } }
    }

    // ── Devolver (mapa) e recusar (férias): o motivo é obrigatório ──
    function erroEl(id, t) { var p = el('p', 'mv-erro vld-erro', t || ''); p.id = id; p.setAttribute('role', 'alert'); p.hidden = !t; return p; }
    function atualizarErro(id, texto, max, rot) { var e = $(id); if (!e) return; var t = V.textoInvalido(texto, max, rot); e.textContent = t; e.hidden = !t; }
    function area(cc, id, k, rot, valor, max, aoMudar) {
      var lb = el('label', 'mv-lh', rot); lb.htmlFor = id;
      var ta = el('textarea', 'mv-campo curto'); ta.id = id; ta.setAttribute('data-k', k); ta.value = valor || ''; ta.maxLength = max; ta.setAttribute('autocapitalize', 'sentences');
      ta.addEventListener('input', function () { aoMudar(ta.value); });
      cc.appendChild(lb); cc.appendChild(ta);
    }
    function abrirForm(f) { S.form = f; mostrarForm(); }
    function maxForm(f) { return f.tipo === 'dev' ? V.LIMITES.comentario : V.LIMITES.nota; }
    function faltaForm(f) { var t = String(f.texto || '').trim(); if (!t) return f.tipo === 'dev' ? 'Escreve o motivo da devolução.' : 'Escreve o motivo da recusa.'; return V.textoInvalido(t, maxForm(f), 'O motivo'); }
    function mostrarForm() {
      var f = S.form; if (!f) return;
      var x = achar(f.k); if (!x) { S.form = null; K.fecharFolha(); K.toast('Isto já não está por validar.'); return; }
      var dev = f.tipo === 'dev', pt = PF[x.tipo] && PF[x.tipo].recusa ? PF[x.tipo].recusa(x.x) : null;   // pt: as palavras do tipo (propostas de datas)
      var d = K.folha({ b: true, titulo: dev ? 'Devolver com motivo' : 'Recusar com motivo', sub: x.titulo + (x.x.nome ? ' · ' + x.x.nome : ''),
        corpo: function (cc) {
          area(cc, 'c-vld-motivo', 'vld-motivo', pt ? pt.rotulo : (dev ? 'Porquê devolves · vai para quem submeteu' : 'Porquê recusas · a pessoa vê-o'), f.texto, maxForm(f), function (v) { f.texto = v; var e = $('vld-motivo-erro'); if (e && !e.hidden) atualizarErro('vld-motivo-erro', v, maxForm(f), 'O motivo'); desenharPeForm(); });
          cc.appendChild(erroEl('vld-motivo-erro', String(f.texto || '').trim() ? V.textoInvalido(f.texto, maxForm(f), 'O motivo') : ''));
          if (pt) { cc.querySelector('#c-vld-motivo').placeholder = pt.exemplo; nota(cc, pt.nota, 'vld-motivo-nota'); }
        },
        pe: function (p) { peForm(p, f); },
        foco: function () { return $('c-vld-motivo'); },
        segura: function () { if (!String((S.form || {}).texto || '').trim()) return false; perguntarSair(mostrarForm); return true; } });
      if (d) d.setAttribute('data-dono', 'val-form:' + f.tipo);
    }
    function peForm(p, f) {
      var falta = faltaForm(f), w = el('div', 'mvb-pilha');
      var b = bt('mvb-btn pri', f.tipo === 'dev' ? 'Devolver' : 'Recusar'); b.id = 'b-vld-motivo-ok'; b.setAttribute('aria-disabled', falta ? 'true' : 'false');
      b.addEventListener('click', enviarForm);
      var v = bt('mvb-btn', 'Voltar'); v.id = 'b-vld-motivo-voltar'; v.addEventListener('click', function () { var k = f.k; S.form = null; abrirItem(k); });
      w.appendChild(b); w.appendChild(v); p.appendChild(w);
    }
    function desenharPeForm() { if (!folhaDe('val-form:') || !S.form) return; var pe = $('fx-p'); limpar(pe); peForm(pe, S.form); }
    function enviarForm() {
      var f = S.form; if (!f) return;
      var x = achar(f.k); if (!x) { S.form = null; K.fecharFolha(); K.toast('Isto já não está por validar.'); return; }
      var falta = faltaForm(f);
      if (falta) { var e = $('vld-motivo-erro'); if (e) { e.textContent = falta; e.hidden = false; } K.toast(falta); return; }
      var t = String(f.texto).trim(); S.form = null; S.obs = null; K.fecharFolha();
      if (f.tipo === 'dev') comando({ tipo: 'mapa', item: x.x, estado: 'REJEITADO', comentario: t }, 'Devolvido · ' + x.titulo);
      else if (PF[x.tipo] && PF[x.tipo].recusa) comando({ tipo: x.tipo, item: x.x, accao: 'recusar', motivo: t }, PF[x.tipo].feitoRecusar(x.x));
      else comando({ tipo: 'ferias', item: x.x, accao: 'rejeitar', nota: t }, 'Recusado · ' + x.titulo);
    }
    function perguntarSair(continuar) {
      var d = K.folha({ b: true, titulo: 'Sair sem enviar?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se o que escreveste aqui.')); },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var s = bt('mvb-btn', 'Sair sem enviar'); s.id = 'b-vld-sair-sim'; s.addEventListener('click', function () { S.form = null; S.obs = null; K.fecharFolha(); }); w.appendChild(s);
          var n = bt('mvb-btn pri', 'Continuar'); n.id = 'b-vld-sair-nao'; n.addEventListener('click', continuar); w.appendChild(n);
          p.appendChild(w);
        } });
      if (d) d.setAttribute('data-dono', 'val-sair');
    }

    // ── As decisões: um item na fila da conta; com Desfazer, só segue depois de o aviso acabar ──
    function tirarDaFila(it) { K.tirarDaFila(it); K.apagarItem(it.id); }
    /** aoDesfazer: quem escreveu guarda o que se desfez (e só então: o que segue na fila já não é um rascunho).
        larga: o id de uma coisa parada que esta refaz com outro registo; sai da fila quando o Desfazer acaba. */
    function comando(o, texto, aoDesfazer, larga) {
      var s = K.sessao() || {};
      var it = V.itemComando(Object.assign({ contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR }, o));
      retidos[it.id] = larga || true;
      K.porNaFila(it); K.guardarItem(it); redesenhar();
      K.toast(texto + (K.online() ? '' : ' · segue quando houver rede'), { ms: ADIAR, itemId: it.id,
        desfazer: function () { delete retidos[it.id]; tirarDaFila(it); if (aoDesfazer) aoDesfazer(); redesenhar(); },
        aoFim: function () { if (soltar(it)) K.drenar(false); } });
    }
    /** O comando deixa de ter Desfazer e pode seguir; o que estava parado na mesma coisa sai (a pessoa decidiu outra vez). */
    function soltar(it) {
      var tinha = retidos[it.id];
      delete retidos[it.id]; it.adiadoAte = '';
      if (K.fila().indexOf(it) < 0) { if (tinha) redesenhar(); return false; }
      if (tinha) K.fila().filter(function (q) { return q !== it && q.tipo === 'val' && (q.registoId === it.registoId || q.id === tinha) && q.contaId === it.contaId && q.estado === 'parado'; }).forEach(tirarDaFila);
      K.guardarItem(it);
      if (tinha) redesenhar();   // o Desfazer acabou: o cartão que o esperava pode já sair
      return true;
    }
    function retido(q) { return !!retidos[q.id]; }
    function processar(q) { return V.processar(q, K.deps()); }
    async function aoResultado(q, res) {
      if (K.contaId() !== q.contaId) return;
      if (res.estado === 'entregue' || res.estado === 'parar') S.ger++;   // uma leitura em curso já não vale
      var c = copia();
      if (q.accao !== 'mapa' && q.accao !== 'ferias') { var pf = doPerfil(q); if (pf) pf.aoResultado(q, res, c ? c.data : null); if (c && res.estado === 'entregue') gravarLs(c); if (res.estado === 'entregue' || res.estado === 'parar') { S.lidoMs = 0; ler(true); } redesenhar(); return; }
      if (res.estado === 'entregue') {
        if (c) { V.tirar(c.data, q.registoId); gravarLs(c); }
        var r = q.resposta || {};
        if ((r.porFazer && r.porFazer.length) || r.decididos > 1) K.toast(V.textoEntregue(q), { ms: 8000 });
        S.lidoMs = 0; ler(true);
      } else if (res.estado === 'parar') {
        if (q.code === 'ACIMA_DO_SALDO') K.toast(q.titulo + ': fica acima do saldo.', { ms: 8000, acao: { rot: 'Rever', fn: function () { abrirItem(q.registoId); } } });
        else K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 });
        if (q.code === 'MUDOU' || q.code === 'NAO_ENCONTRADO' || q.code === 'SEM_DECISAO' || q.code === 'SEM_PERMISSAO') { S.lidoMs = 0; ler(true); }   // 409: relê
      }
      redesenhar();
    }
    function linhaFila(q, emCurso) {
      var parado = q.estado === 'parado', adiado = q.adiadoAte && q.adiadoAte > new Date().toISOString();
      var saiu = !parado && (emCurso || !!q.tentou);
      var est = parado ? (q.erro || 'Não entrou') : (emCurso ? 'A enviar…' : (adiado ? 'Segue daqui a nada' : (!K.A.sessaoValida() ? 'À espera de entrares' : (!K.online() ? 'À espera de rede' : (q.erro || 'Na fila')))));
      if (saiu && !emCurso) est += ' · pode já ter seguido';
      var acoes = [];
      if (parado) acoes.push(['chev', 'Ver', function () { var pf = doPerfil(q); if (pf) { pf.verDaFila(q); return; } K.irHoje(); if (achar(q.registoId)) abrirItem(q.registoId); else K.toast('Já não está por validar.'); }]);
      else acoes.push(['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } K.largarToastDe(q.id); soltar(q); K.drenar(true); }]);
      return { ic: 'ok', titulo: V.tituloItem(q), resumo: V.resumoItem(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado || !saiu };
    }
    function aoSair(saiu) { if (AV) AV.aoSair(saiu); clearTimeout(S.timer); S = novo(); }
    // Os avisos no telemóvel (23 dez 2026, avisos.js): o cartão entra por cima do «Por validar», em todos os Hoje que o têm.
    var AV = self.DoeMovelAvisos ? self.DoeMovelAvisos.criar(K, { dados: dados, itens: itens, abrirItem: abrirItem, ler: function () { ler(true); } }) : null;
    function comAvisos(sec) { var a = AV && ativo() ? AV.cartao() : null; if (!a || !sec) return a || sec; var f = document.createDocumentFragment(); f.appendChild(a); f.appendChild(sec); return f; }

    return {
      disponivel: disponivel, ativo: ativo, recusado: recusado, certo: certo,
      criticos: criticos, temCriticos: temCriticos, seccaoCriticos: seccaoCriticos, abrirCriticos: abrirCriticos, estadoObra: estadoObra,
      ler: ler, numero: numero, relevante: function () { return V.relevante(dados()); }, aprovaNivel3: function () { var d = dados(); return !!d && d.aprovaNivel3 === true; }, seccao: function (max, o) { return comAvisos(seccao(max, o)); }, seccaoAprovador: function () { return comAvisos(seccaoAprovador()); }, avisosCartao: function () { return comAvisos(null) || document.createDocumentFragment(); }, avisosConta: function () { return AV ? AV.seccaoConta() : null; }, estadoTi: estadoTi, abrirItem: abrirItem, abrirPrimeiro: abrirPrimeiro, redesenhar: redesenharFolha,
      aoMudarRede: function () { S.semLigacao = false; if (K.online() && ativo()) ler(true); else redesenhar(); },
      registar: function () { return campoPerfil('registar'); },   // o «+» por perfil (casca.js, permissoes)
      processar: processar, aoResultado: aoResultado, linhaFila: linhaFila, retido: retido, tituloItem: V.tituloItem,
      ligar: function (accao, x) { PF[accao] = x; }, ligarRh: function (x) { PF.avisar = x; }, rh: function () { return campoPerfil('rh'); }, compras: function () { return campoPerfil('compras'); }, comercial: function () { return campoPerfil('comercial'); }, datas: function () { return campoPerfil('datas'); }, itens: itens, achar: achar, abrirForm: abrirForm, redesenharTudo: redesenhar, comando: comando, lidoEm: function () { var c = copia(); return c ? c.lidoEm : ''; }, lendo: function () { return aLer() || S.lendo; }, erro: function () { return S.erro; },   // o perfil do RH (rh-ecra.js)
      pecas: { esqueleto: esqueleto, faixa: faixa, campos: campos, nota: nota, sec: sec, faixaErro: faixaErro },
      aoSair: aoSair, apagarCopia: apagarCopia, _estado: function () { return S; },
    };
  }
  self.DoeMovelValEcra = { criar: criar };
}());
