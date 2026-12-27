/* DOE · Telemóvel — o ecrã do separador «Tarefas» (S6, 11 dez 2026). Desenho: o protótipo validado pelo Pedro
   (docs/prototipos/DOEX-Telemovel-Perfil-Tarefas-Prototipo.html; fonte docs/prototipos/telemovel-perfis/tarefas.html), na
   direcção B «Marca» (herói petróleo com o logótipo, cartões sem filete, um só ponto de cor por linha; o detalhe numa folha).
   A lógica é a de tarefas.js (pura, testada em Node e contra o servidor real); a casca dá o kit (`K`). Regras:
   - tudo o que vem do servidor entra por textContent;
   - o separador só abre com a funcionalidade `tarefas` (Edge + SQL); a Edge de antes (403 TOKEN_DE_AMBITO, 404) deixa-o
     «Em breve» nesta abertura, sem pedir o login; a conta que o servidor recusa (só de telemóvel, externa, só leitura) perde-o;
   - os botões são os do `pode` do servidor; a página não tem segunda regra (o fim antes do início diz-se antes de enviar,
     com a mesma frase do servidor, que decide);
   - os comandos vão na fila única da casca (tipo 'tar', por conta, no IndexedDB), com Desfazer de 5 s (com o aviso à vista
     nada sai; «Tentar agora» tira o aviso); o que ainda não saiu retira-se em «Por enviar»; sem rede ficam «por
     enviar» e seguem sozinhos; 409 MUDOU mete a ficha de agora na lista, relê e diz porquê (o comando fica parado em «Por
     enviar», com o motivo);
   - a leitura é a pedido (ao abrir o separador, ao voltar a rede, ao tocar na data), com `?versao&hoje`, e a cópia fica na
     localStorage numa chave própria com a conta dentro (`doeMovel.tarefas`); a casca apaga-a ao sair e quando o telemóvel é
     desligado. */
(function () {
  'use strict';
  var T = self.DoeMovelTar, D = self.DoeMovelDiario;
  if (!T || !D) return;
  var MS_RELER = 30 * 1000, ESPERAS = self.DOE_MOVEL_ESPERAS_LER || [5000, 30000, 120000];
  var VISTAS = ['v-tarefas'];
  var GRUPOS = [['atr', 'Atrasadas'], ['sem', 'Esta semana'], ['dep', 'Depois'], ['sp', 'Sem prazo'], ['rev', 'À espera de revisão ou validação']];

  function criar(K) {
    var ADIAR = self.DOE_MOVEL_TF_ADIAR || 5000;
    var S = novo();
    var el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var retidos = {};   // os comandos com o Desfazer à vista (a casca não os envia); fora do S: o aviso sobrevive a um aoSair
    function feriados() { return self.DOE_MOVEL_FERIADOS || {}; }
    function novo() { return { lendo: false, erro: '', fora: false, foraTexto: '', recusa: '', semLigacao: false, lidoMs: 0, falhas: 0, timer: null, ger: 0, copia: null, soMemoria: false, por: 'prazo', verDepois: false, aberto: '', form: null }; }

    // ── A cópia da conta (memória e localStorage, chave própria) ──
    function lsLer() { try { return localStorage.getItem(T.LS); } catch (e) { return null; } }
    function lsApagar() { try { localStorage.removeItem(T.LS); } catch (e) { /* sem armazenamento */ } }
    function copia() {
      var conta = K.contaId(); if (!conta) return null;
      if (S.copia && S.copia.contaId === conta) return S.copia;
      var t = lsLer(), c = t ? T.deGuardado(t, conta) : null;
      if (t && !c) lsApagar();   // de outra conta, ou estragada: sai do telemóvel
      S.copia = c ? { contaId: conta, data: c.data, lidoEm: c.lidoEm } : null;
      return S.copia;
    }
    function gravarLs(c) {
      var g = T.paraGuardar(c.contaId, c.data, c.lidoEm), ok = false;
      if (g) { try { localStorage.setItem(T.LS, g.texto); ok = true; } catch (e) { ok = false; } }
      if (!ok) lsApagar();   // não coube: fica só em memória (nunca uma cópia velha a fingir que é a de agora)
      S.soMemoria = !ok;
    }
    function guardar(data, lidoEm) { S.copia = { contaId: K.contaId(), data: data, lidoEm: lidoEm }; gravarLs(S.copia); }
    function apagarCopia() { S.copia = null; lsApagar(); }
    function dados() { var c = copia(); return c ? c.data : null; }
    /** O que se mostra: a cópia com os comandos por enviar por cima. */
    function dadosVista() { var d = dados(); return d ? T.comPendentes(d, K.fila(), K.contaId()) : null; }
    function achar(id) { var d = dadosVista(); return d ? (d.itens || []).filter(function (x) { return x.id === id; })[0] || null : null; }
    function hojeTel() { return K.hojeDia().dia; }
    function naVista() { return VISTAS.indexOf(K.vista()) >= 0; }
    function visivel() { return K.vista() === 'v-tarefas' && K.A.vista() === 'v-tarefas'; }

    // ── Quem tem Tarefas (o servidor decide; a casca junta o quemVe()) ──
    function disponivel() { return T.disponivel(K.funcs()); }
    function recusado() { return !!S.recusa && S.recusa !== 'SEM_PERFIL'; }
    function ativo() { return !S.fora && !recusado() && disponivel(); }

    // ── Leitura ──
    async function ler(forcar) {
      if (S.lendo || !K.sessao() || !ativo()) return;
      if (!K.online() || !K.A.sessaoValida()) { redesenhar(); return; }
      if (!forcar && Date.now() - S.lidoMs < MS_RELER && copia()) { redesenhar(); return; }
      var conta = K.contaId(), c0 = copia(), s0 = S, g0 = S.ger;
      S.lendo = true; clearTimeout(S.timer); redesenhar();
      var r;
      try { r = await T.lerTarefas(K.deps(), c0 && c0.data.versao, c0 && c0.data.hoje); } finally { s0.lendo = false; }
      if (S !== s0 || K.contaId() !== conta) return;   // saiu, ou entrou outra conta entretanto: esta leitura não é dela
      if (r.ok) {
        // um comando teve resposta enquanto se lia: esta leitura pode ser de antes dele. Não se aplica; lê-se outra vez
        // (é também o reler do 409, que não arrancava por já haver uma leitura em curso)
        if (S.ger !== g0) { S.lidoMs = 0; return ler(true); }
        var d = T.fundir(c0 && c0.data, r.data);
        if (d) guardar(d, r.data.lidoEm || new Date().toISOString());
        S.erro = ''; S.recusa = ''; S.semLigacao = false; S.falhas = 0; S.lidoMs = Date.now();
        if (!d) { S.lidoMs = 0; }   // «sem mudanças» sem cópia (apagada entretanto): a próxima leitura vem inteira
        redesenhar(); return;
      }
      var f = T.falha(r);
      if (f.tipo === 'rede') { S.semLigacao = K.online(); redesenhar(); return; }
      if (f.tipo === 'embreve') { S.fora = true; S.foraTexto = f.texto; sair(f.texto); return; }
      if (f.tipo === 'recusa') {
        apagarCopia(); S.recusa = f.code;
        if (f.tirar) { sair(f.texto); return; }
        S.erro = f.texto; K.desenharNav(); redesenhar(); return;
      }
      if (f.tipo === 'login') { K.talvezLogin({ accao: 'login', texto: f.texto, revogado: f.revogado }); return; }
      S.erro = f.texto;
      if (f.tipo === 'repetir') {
        var ms = Math.max(ESPERAS[Math.min(S.falhas, ESPERAS.length - 1)], (f.retryAfter || 0) * 1000); S.falhas++;
        S.timer = setTimeout(function () { if (naVista()) ler(true); }, ms);
      }
      redesenhar();
    }
    /** O servidor disse «não» (Em breve, ou a conta sem Tarefas): a barra muda já; quem estava nas Tarefas volta ao Hoje. */
    function sair(texto) {
      K.desenharNav();
      if (naVista()) { K.A.fecharFolhas(true); K.irHoje(); K.toast(texto, { ms: 6000 }); }
    }

    // ── O ecrã ──
    function redesenhar() { if (visivel()) desenhar(); redesenharFolha(); }
    function desenhar() {
      var v = $('v-tarefas'); if (!v) return;
      var ae = document.activeElement, dentro = !!(ae && ae !== v && v.contains(ae)), k = dentro ? ae.getAttribute('data-k') : null;
      var tmp = el('div'); desenharEm(tmp);
      v.className = 'mv-hoje mv-trf';
      limpar(v); while (tmp.firstChild) v.appendChild(tmp.firstChild);
      if (dentro) { var x = (k && v.querySelector('[data-k="' + k + '"]')) || $('tar-h1'); if (x && x !== document.activeElement) K.A.focar(x); }
    }
    function heroi(v, titulo, em) {
      var h = el('div', 'mvb-heroi hd-heroi'), barra = el('div', 'mvb-heroi-barra');
      var lg = el('img', 'hd-logo'); lg.src = 'logo-doex-escuro.png'; lg.alt = 'DOEX'; lg.width = 154; lg.height = 40; barra.appendChild(lg);
      var av = K.contaTopo ? K.contaTopo() : null; if (av) barra.appendChild(av);
      h.appendChild(barra);
      h.appendChild(linhaData());
      var h1 = el('h1', 'mvb-heroi-tit', titulo); h1.id = 'tar-h1'; h1.tabIndex = -1; h1.setAttribute('data-foco-inicial', '');
      if (em) { h1.appendChild(document.createTextNode(' ')); h1.appendChild(el('em', null, em)); }
      h.appendChild(h1);
      v.appendChild(h);
      return h;
    }
    /** A linha da data do herói (como a do Hoje): o dia e, só quando é anormal, o estado dos dados. Um toque relê. */
    function linhaData() {
      var c = copia(), d = el('p', 'mvb-heroi-data hd-data'), t = '', dd = c ? D.textoDados(c.lidoEm, new Date()) : '';
      if (S.lendo && !c) t = 'a ler…';
      else if (S.lendo) t = 'a atualizar…';
      else if (!K.online()) t = c ? 'sem rede · dados ' + dd : 'sem rede · ainda sem dados';
      else if (!K.A.sessaoValida()) t = c ? 'sessão acabada · dados ' + dd : 'sessão acabada';
      else if (S.semLigacao) t = c ? 'não atualizou · dados ' + dd : 'não atualizou';
      else if (c && /^de /.test(dd)) t = 'dados ' + dd;
      var txt = D.textoDiaLongo(hojeTel()), b = bt('hd-data-b');
      b.appendChild(document.createTextNode(txt));
      if (t) { b.appendChild(document.createTextNode(' · ')); b.appendChild(el('em', null, t)); }
      b.setAttribute('data-k', 'tar-data');
      b.setAttribute('aria-label', txt + (t ? ' · ' + t : '') + (K.online() && !K.A.sessaoValida() ? '. Tocar para entrar outra vez' : '. Tocar para atualizar'));
      b.addEventListener('click', function () {
        if (!K.online()) { K.toast('Sem rede. Fica o que já tinhas.'); return; }
        if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez para atualizar as tuas tarefas. O que tens por enviar fica guardado.'); return; }
        ler(true);
      });
      d.appendChild(b);
      return d;
    }
    function cartao(w, titulo, linhas, lk, id) {
      var s = el('section', 'mvb-cartao'); if (id) s.id = id;
      var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); h.appendChild(h2); if (lk) h.appendChild(lk); s.appendChild(h);
      (linhas || []).forEach(function (l) { s.appendChild(l); });
      w.appendChild(s); return s;
    }
    function nota(w, txt, id) { var p = el('p', 'trf-nota', txt); if (id) p.id = id; w.appendChild(p); return p; }
    function faixa(cls, nomeIc, texto, titulo) { var f = el('div', 'mv-faixa trf-faixa ' + (cls || '')); f.setAttribute('role', 'status'); f.appendChild(ic(nomeIc || 'alerta')); var t = el('span', 'mv-faixa-t'); if (titulo) { t.appendChild(el('b', null, titulo)); t.appendChild(document.createTextNode(' · ')); } t.appendChild(document.createTextNode(texto)); f.appendChild(t); return f; }
    function desenharEm(v) {
      var d = dadosVista(), ht = hojeTel();
      if (!d) {
        heroi(v, 'Tarefas');
        var w0 = el('div', 'mvb-sobe hd-corpo'); v.appendChild(w0);
        var c0 = el('section', 'mvb-cartao trf-cartao-p'); w0.appendChild(c0);
        if (S.erro) c0.appendChild(el('p', 'mv-nada', S.erro));
        else if (S.lendo || (K.online() && K.A.sessaoValida())) c0.appendChild(el('p', 'mv-nada', 'A ler as tuas tarefas…'));
        else if (!K.online()) c0.appendChild(el('p', 'mv-nada', 'Ainda não tenho as tuas tarefas neste telemóvel: aparecem quando houver rede.'));
        else {
          c0.appendChild(el('p', 'mv-nada', 'A sessão acabou. Entra outra vez para ver as tuas tarefas.'));
          var be = bt('mvb-btn pri', 'Entrar'); be.setAttribute('data-k', 'tar-entrar'); be.addEventListener('click', function () { K.A.pedirLogin('Entra outra vez para ver as tuas tarefas.'); }); c0.appendChild(be);
        }
        return;
      }
      var g = T.grupos(d.itens, ht), vivos = g.atr.length + g.sem.length + g.dep.length + g.sp.length, todos = vivos + g.rev.length + g.feita.length;
      var h;
      if (!todos) h = heroi(v, 'Nada à tua', 'espera');
      else {
        h = heroi(v, 'Tarefas');
        var n = el('p', 'mvb-heroi-num'), sp = el('span'); n.id = 'tar-num';
        n.appendChild(el('b', null, String(g.atr.length)));
        sp.appendChild(document.createTextNode(g.atr.length === 1 ? 'atrasada' : 'atrasadas')); sp.appendChild(el('br')); sp.appendChild(document.createTextNode('e ' + g.sem.length + ' até domingo'));
        n.appendChild(sp); h.appendChild(n);
        var seg = el('div', 'trf-hseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Mostrar');
        [['prazo', 'Por prazo'], ['obra', 'Por obra']].forEach(function (o) { var b = bt('', o[1]); b.setAttribute('aria-pressed', String(S.por === o[0])); b.setAttribute('data-k', 'tar-por-' + o[0]); b.addEventListener('click', function () { S.por = o[0]; desenhar(); }); seg.appendChild(b); });
        h.appendChild(seg);
      }
      var w = el('div', 'mvb-sobe hd-corpo trf-corpo'); v.appendChild(w);
      if (!K.online()) {
        var c = copia(), dd = c ? D.textoDados(c.lidoEm, new Date()) : '';
        var sr = el('section', 'mvb-cartao trf-cartao-p trf-semrede'); sr.id = 'tar-semrede'; sr.appendChild(ic('semrede'));
        sr.appendChild(el('span', null, 'Sem rede: mostro os dados ' + dd + '. O que fizeres fica guardado e envia-se depois.'));
        w.appendChild(sr);
      }
      if (S.erro) w.appendChild(faixa('ama', 'alerta', S.erro));
      if (!todos) {
        var cv = el('section', 'mvb-cartao trf-cartao-p'); cv.id = 'tar-vazio'; cv.appendChild(el('p', 'mv-nada', 'Quando uma fase ou uma tarefa for tua, aparece aqui.')); w.appendChild(cv);
        nota(w, 'Fases de que és responsável e tarefas tuas. Aprovações, férias e ocorrências continuam no Hoje.');
        return;
      }
      if (S.por === 'obra') {
        T.porObra(d.itens, ht).forEach(function (o, i) { cartao(w, o.obra ? (o.obra.nome || o.obra.codigo || 'Obra') : 'Sem obra', o.itens.map(function (x) { return linha(x, T.grupoDe(x, ht), true); }), null, 'tar-ob-' + i); });
      } else {
        GRUPOS.forEach(function (gr) {
          var l = g[gr[0]]; if (!l.length) return;
          if (gr[0] === 'dep') {
            var lk = bt('mvb-cartao-lk', S.verDepois ? 'Esconder' : 'Ver ' + l.length); lk.setAttribute('data-k', 'tar-ver-depois'); lk.setAttribute('aria-expanded', String(S.verDepois));
            lk.addEventListener('click', function () { S.verDepois = !S.verDepois; desenhar(); });
            cartao(w, gr[1], S.verDepois ? l.map(function (x) { return linha(x, 'dep'); }) : [], lk, 'tar-g-dep');
            return;
          }
          cartao(w, gr[1], l.map(function (x) { return linha(x, gr[0]); }), null, 'tar-g-' + gr[0]);
        });
      }
      if (g.feita.length) cartao(w, 'Concluídas hoje', g.feita.map(function (x) { return linha(x, 'feita'); }), null, 'tar-g-feita');
      if (d.truncado) nota(w, 'Mostro as primeiras ' + d.itens.length + '; há mais ' + d.truncado + ' no computador.');
      nota(w, 'Fases de que és responsável e tarefas tuas. Aprovações, férias e ocorrências continuam no Hoje.');
    }
    /** O valor à direita: o atraso (dias úteis, ou «venceu <dia>») ou o dia do fim. */
    function valor(x, g) {
      var f = T.dataDe(x), v;
      if (g === 'atr') {
        var a = T.atraso(x, hojeTel(), (dados() || {}).hoje); if (!a) return null;
        v = el('span', 'trf-v' + (a.n ? '' : ' venceu')); v.appendChild(el('b', null, a.curto)); v.appendChild(el('small', null, a.dia)); return v;
      }
      if ((g === 'sem' || g === 'dep') && f) { v = el('span', 'trf-v'); v.appendChild(el('b', null, D.textoDiaCurto(f))); return v; }
      return null;
    }
    function linha(x, g, semObra) {
      var que = x.tipo === 'fase' ? x.fase : 'Tarefa', pal = T.palavraLinha(x);
      if (x.comErro) pal = (pal ? pal + ' · ' : '') + 'não entrou'; else if (x.porEnviar) pal = (pal ? pal + ' · ' : '') + 'por enviar';
      var sub = [que, semObra ? '' : (x.obra && x.obra.nome) || '', pal].filter(Boolean).join(' · ');
      var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, x.titulo || '')); t.appendChild(el('small', x.comErro ? 'neg' : null, sub));
      var val = valor(x, g), abrir = function () { abrirItem(x.id); };
      if (x.tipo === 'tarefa') {
        var d = el('div', 'mvb-linha trf-linha'); d.setAttribute('data-tar', x.id);
        var feita = x.estado === 'DONE', pode = x.pode || {};
        if ((feita && pode.reabrir) || (!feita && pode.concluir)) {
          var c = bt('trf-circ' + (feita ? ' on' : '')); c.setAttribute('aria-label', (feita ? 'Reabrir: ' : 'Concluir: ') + (x.titulo || '')); c.setAttribute('data-k', 'tar-c-' + x.id);
          var cs = el('span'); if (feita) cs.appendChild(ic('ok')); c.appendChild(cs);
          c.addEventListener('click', function () { var y = achar(x.id); if (!y) return; if (y.estado === 'DONE') comando(y, 'reabrir', {}, 'Reaberta · ' + y.titulo); else comando(y, 'concluir', {}, 'Concluída · ' + y.titulo); });
          d.appendChild(c);
        } else { var vz = el('span', 'trf-circ vazio'); vz.setAttribute('aria-hidden', 'true'); vz.appendChild(el('span')); d.appendChild(vz); }
        var tq = bt('trf-toque'); tq.setAttribute('data-k', 'tar-' + x.id); tq.appendChild(t); tq.appendChild(val || ic('chev')); tq.addEventListener('click', abrir);
        d.appendChild(tq);
        return d;
      }
      var b = bt('mvb-linha'); b.setAttribute('data-k', 'tar-' + x.id); b.setAttribute('data-tar', x.id);
      var s = T.seloDe(x, g), se = el('span', 'mvb-selo' + (s.cls ? ' ' + s.cls : '')); se.setAttribute('aria-hidden', 'true'); se.appendChild(ic(s.ic)); b.appendChild(se);
      b.appendChild(t); b.appendChild(val || ic('chev'));
      b.addEventListener('click', abrir);
      return b;
    }

    // ── As folhas: o detalhe ──
    function pilula(t, cls, id) { var p = el('span', 'mvb-estado' + (cls ? ' ' + cls : ''), t); if (id) p.id = id; return p; }
    function sec(cc, t) { cc.appendChild(el('h3', 'trf-sec', t)); }
    function campos(cc, pares) {
      var w = el('div', 'mvb-campos');
      pares.forEach(function (p) { var c = el('div', 'mvb-campo' + (p[2] ? ' trf-bloco' : '')); c.appendChild(el('span', null, p[0])); c.appendChild(el('b', null, p[1])); w.appendChild(c); });
      cc.appendChild(w); return w;
    }
    function diaTxt(d) { return d ? D.textoDiaCurto(d) : '—'; }
    function subDe(x) { return x.tipo === 'fase' ? [x.fase, x.obra && x.obra.nome, x.produto, x.codigo].filter(Boolean).join(' · ') : 'Tarefa · ' + (x.de ? 'delegada por ' + x.de : 'criada por ti'); }
    function estados(cc, x) {
      var w = el('div', 'trf-estados'), e = x.tipo === 'fase' ? T.estadoFase(x) : T.estadoTarefa(x);
      w.appendChild(pilula(e.t, e.cls, 'tar-estado'));
      var g = T.grupoDe(x, hojeTel()), a = g === 'atr' ? T.atraso(x, hojeTel(), (dados() || {}).hoje) : null;
      if (a) w.appendChild(pilula(a.n ? 'Atrasada · ' + a.texto.replace(/ de atraso$/, '') : 'Venceu ' + a.texto.replace(/^venceu /, ''), 'neg', 'tar-atraso'));
      if (x.comErro) w.appendChild(pilula('Não entrou', 'neg')); else if (x.porEnviar) w.appendChild(pilula('Por enviar', 'ama'));
      cc.appendChild(w);
      if (x.porEnviar && !K.online()) cc.appendChild(faixa('ama', 'semrede', 'Guardado no telemóvel. Segue quando houver rede.'));
      if (x.comErro) { var q = itemDaFila(x.filaId); var f = faixa('neg', 'alerta', (q && q.erro) || 'O servidor não aceitou.', 'Não entrou'); var lk = bt('mv-faixa-b', 'Ver em «Por enviar»'); lk.addEventListener('click', function () { K.A.fecharFolhas(true); K.abrir('v-fila'); }); f.querySelector('.mv-faixa-t').appendChild(document.createElement('br')); f.querySelector('.mv-faixa-t').appendChild(lk); cc.appendChild(f); }
    }
    function corpoFase(cc, x) {
      var wf = x.estado && x.estado.wf, rev = wf === 'IN_REVIEW', mp = (x.pode && x.pode.motivoNao) || {};
      estados(cc, x);
      var tv = !rev ? T.trava(x) : null;
      if (tv) { sec(cc, 'O que a trava'); campos(cc, tv.linhas.map(function (p) { return [p[0], p[1], true]; })).id = 'tar-trava'; }
      if (x.seguraOutros && !rev) cc.appendChild(faixa('ama', 'alerta', 'Já devia ter arrancado o passo seguinte (' + x.seguraOutros + '), que espera por esta fase.', 'Está a segurar outros'));
      if (rev) {
        cc.appendChild(faixa('ama', 'relogio', 'Aprova ou devolve, no computador, quem é da Gestão de Projeto, Direção ou Administração. Não foi enviado nada ao cliente.', 'Para rever: ' + ((x.revisao && x.revisao.quemReve) || 'gestor da obra')));
        if (x.revisao && x.revisao.nota) { sec(cc, 'A tua nota'); campos(cc, [['Nota', x.revisao.nota, true]]); }
      }
      sec(cc, 'Datas');
      var pd = [['Início previsto', diaTxt(x.datas && x.datas.inicio)], ['Fim previsto', diaTxt(x.datas && x.datas.fim)]];
      if (x.proposta && x.proposta.fim) pd.push(['Fim proposto', D.textoDiaCurto(x.proposta.fim) + (x.proposta.desactualizada ? ' · o plano mudou depois' : ' · à espera de decisão')]);
      campos(cc, pd).id = 'tar-datas';
      if ((x.cadeia || []).length) {
        sec(cc, 'Cadeia');
        var cd = el('div', 'trf-cad'); x.cadeia.forEach(function (f) { cd.appendChild(el('span', f.esta ? 'eu' : (f.concluida ? 'ok' : ''), (f.concluida ? '✓ ' : '') + f.fase)); }); cc.appendChild(cd);
      }
      if ((x.movimentos || []).length) {
        sec(cc, 'Últimos movimentos');
        var ul = el('ul', 'mv-hist trf-hist');
        x.movimentos.forEach(function (m) { var li = el('li'); li.appendChild(el('b', null, m.texto || '')); var dm = T.diaDe(m.em); li.appendChild(el('small', null, [dm ? D.textoDiaCurto(dm) : '', m.por || ''].filter(Boolean).join(' · '))); ul.appendChild(li); });
        cc.appendChild(ul);
      }
      if (wf === 'PENDING') nota(cc, (x.estado.efectivo === 'IN_EXECUTION' ? 'A fase está em curso, mas não foi activada na fila de revisão (acontece quando arranca por um documento). ' : 'Esta fase ainda não foi activada. ') + 'Activar faz-se no computador (gestor de projeto, Direção ou Administração); só depois aparece «Dar por feita».', 'tar-n-pend');
      if (wf === 'REJECTED') nota(cc, 'Foi devolvida. Corrige e volta a dar por feita; não é preciso activar.');
      if (mp.darPorFeita === 'ATRIBUIDA_A_OUTRO') nota(cc, T.MENSAGENS.ATRIBUIDA_A_OUTRO);
      if (!rev) {
        if (mp.proporData === 'GP_DA_OBRA' || (x.gpDaObra && x.gpDaObra.eu)) nota(cc, 'És o Gestor de Projeto desta obra: as datas mudas no computador, onde as fases seguintes andam com elas e fica o registo.', 'tar-n-gp');
        else if (mp.proporData === 'GESTOR') nota(cc, 'Gravas as datas directamente no computador, onde as fases seguintes andam com elas e fica o registo.', 'tar-n-gp');
        else if (mp.proporData === 'FORA_DO_SECTOR' || mp.proporData === 'SEM_SECTOR') nota(cc, T.MENSAGENS[mp.proporData], 'tar-n-sector');
        else if (x.proposta && !x.proposta.desactualizada) nota(cc, 'Há uma proposta tua à espera. Enquanto não for decidida não se faz outra aqui.', 'tar-n-prop');
        else if (x.proposta && x.proposta.desactualizada) nota(cc, 'O plano mudou depois da tua proposta: já não se aplica. Podes propor outra.', 'tar-n-prop');
      }
      if (mp.darPorFeita === 'POR_INSTALAR') nota(cc, 'As acções pelo telemóvel ainda não estão instaladas no servidor: por agora, só se lê.');
      nota(cc, 'Estados, notas, documentos e responsável mudam-se no computador, na ficha da localização.');
    }
    function peFase(p, x) {
      var w = el('div', 'mvb-pilha'), pd = x.pode || {};
      if (pd.darPorFeita) {
        var discreto = !!(x.trava && x.trava.tipo === 'estado');
        var b = bt('mvb-btn' + (discreto ? '' : ' pri')); b.id = 'b-tar-feita'; b.appendChild(ic('ok')); b.appendChild(document.createTextNode(x.estado && x.estado.wf === 'REJECTED' ? 'Dar por feita outra vez' : 'Dar por feita'));
        b.addEventListener('click', function () { abrirForm({ tipo: 'feita', id: x.id, nota: '' }); }); w.appendChild(b);
      }
      if (pd.proporData) { var b2 = bt('mvb-btn'); b2.id = 'b-tar-propor'; b2.appendChild(ic('cal')); b2.appendChild(document.createTextNode('Propor nova data de fim')); b2.addEventListener('click', function () { abrirForm({ tipo: 'propor', id: x.id, fim: '', outro: false, motivo: null, nota: '' }); }); w.appendChild(b2); }
      p.appendChild(w);
    }
    function corpoTarefa(cc, x) {
      var s = K.sessao() || {};
      estados(cc, x);
      campos(cc, [['Prazo', x.prazo ? D.textoDiaCurto(x.prazo) : 'Sem prazo'], ['Responsável', s.nome || 'Tu'], ['Obra', (x.obra && x.obra.nome) || 'Sem obra']]).id = 'tar-campos';
      if ((x.subtarefas || []).length) { sec(cc, 'Subtarefas'); campos(cc, x.subtarefas.map(function (st) { return [st.titulo || '', st.feita ? 'Feita' : 'Por fazer']; })); }
      var pd = x.pode || {}, bs = el('div', 'trf-botoes');
      if (pd.mudarPrazo) bs.appendChild(link('cal', 'Mudar o prazo', 'b-tar-prazo', function () { abrirForm({ tipo: 'prazo', id: x.id, outro: false, data: '' }); }));
      if (pd.pedirValidacao) bs.appendChild(link('relogio', 'Pedir validação', 'b-tar-validar', function () { var y = achar(x.id); if (!y) return; K.fecharFolha(); comando(y, 'pedir-validacao', {}, 'À espera de validação · ' + y.titulo); }));
      if (bs.firstChild) cc.appendChild(bs);
      nota(cc, 'Comentar, delegar, editar e marcar subtarefas fazem-se no computador, em Tarefas.');
    }
    function peTarefa(p, x) {
      var w = el('div', 'mvb-pilha'), pd = x.pode || {};
      if (pd.concluir) { var b = bt('mvb-btn pri'); b.id = 'b-tar-concluir'; b.appendChild(ic('ok')); b.appendChild(document.createTextNode('Concluir')); b.addEventListener('click', function () { var y = achar(x.id); if (!y) return; K.fecharFolha(); comando(y, 'concluir', {}, 'Concluída · ' + y.titulo); }); w.appendChild(b); }
      if (pd.reabrir) { var r = bt('mvb-btn'); r.id = 'b-tar-reabrir'; r.appendChild(ic('atual')); r.appendChild(document.createTextNode('Reabrir')); r.addEventListener('click', function () { var y = achar(x.id); if (!y) return; K.fecharFolha(); comando(y, 'reabrir', {}, 'Reaberta · ' + y.titulo); }); w.appendChild(r); }
      p.appendChild(w);
    }
    function link(nomeIc, rot, id, fn) { var b = bt('trf-link'); b.id = id; b.appendChild(ic(nomeIc)); b.appendChild(el('span', null, rot)); b.appendChild(ic('chev')); b.addEventListener('click', fn); return b; }
    function temPe(x) { var pd = x.pode || {}; return x.tipo === 'fase' ? !!(pd.darPorFeita || pd.proporData) : !!(pd.concluir || pd.reabrir); }
    function abrirItem(id) { S.aberto = id; S.form = null; mostrarItem(); }
    function mostrarItem() {
      var x = achar(S.aberto); if (!x) return;
      var d = K.folha({ b: true, titulo: x.titulo || '', sub: subDe(x), corpo: function (cc) { if (x.tipo === 'fase') corpoFase(cc, x); else corpoTarefa(cc, x); },
        pe: temPe(x) ? function (p) { if (x.tipo === 'fase') peFase(p, x); else peTarefa(p, x); } : null });
      if (d) d.setAttribute('data-dono', 'tar:' + x.id);
    }
    function folhaDe(prefixo) { var d = $('folha-casca'); return d && d.open && String(d.getAttribute('data-dono') || '').indexOf(prefixo) === 0 ? d : null; }
    /** O detalhe aberto segue o que mudou (a leitura, um comando que entrou ou parou); se o item saiu da lista, fecha. */
    function redesenharFolha() {
      if (!folhaDe('tar:') || !S.aberto) return;
      var x = achar(S.aberto); if (!x) { K.fecharFolha(); return; }
      var c = $('fx-c'), top = c.scrollTop, p = $('fx-p');
      $('fx-t').textContent = x.titulo || ''; var s = $('fx-s'); s.textContent = subDe(x); s.hidden = !s.textContent;
      limpar(c); if (x.tipo === 'fase') corpoFase(c, x); else corpoTarefa(c, x); c.scrollTop = top;
      limpar(p); p.hidden = !temPe(x); if (temPe(x)) { if (x.tipo === 'fase') peFase(p, x); else peTarefa(p, x); }
      $('folha-casca').setAttribute('data-dono', 'tar:' + x.id);
    }

    // ── As folhas: agir (dar por feita, propor data, novo prazo) ──
    function abrirForm(f) { S.form = f; mostrarForm(); }
    function trabalhoForm(f) { return !!f && ((f.tipo === 'feita' && String(f.nota || '').trim()) || (f.tipo === 'propor' && (f.fim || f.motivo || String(f.nota || '').trim()))); }
    function mostrarForm() {
      var f = S.form; if (!f) return;
      var x = achar(f.id); if (!x) { S.form = null; K.fecharFolha(); return; }
      var o = { b: true, corpo: function (cc) { corpoForm(cc, f, x); }, pe: function (p) { peForm(p, f, x); }, segura: function () {
        if (!trabalhoForm(S.form)) return false;
        perguntarSair(); return true;
      } };
      if (f.tipo === 'feita') { o.titulo = 'Dar por feita'; o.sub = (x.fase ? x.fase + ' · ' : '') + x.titulo + '. Passa para revisão; não envia nada ao cliente.'; }
      else if (f.tipo === 'propor') { o.titulo = 'Propor nova data'; o.sub = x.titulo; o.alta = true; }
      else { o.titulo = 'Novo prazo'; o.sub = x.titulo; o.pe = null; }
      var d = K.folha(o); if (d) d.setAttribute('data-dono', 'tar-form:' + f.tipo);
    }
    function perguntarSair() {
      var f = S.form;
      var d = K.folha({ b: true, titulo: f.tipo === 'feita' ? 'Sair sem dar por feita?' : 'Sair sem enviar a proposta?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se o que escreveste ou escolheste aqui.')); },
        pe: function (p) {
          var w = el('div', 'mvb-pilha');
          var s = bt('mvb-btn', 'Sair sem enviar'); s.id = 'b-tar-sair-sim'; s.addEventListener('click', function () { S.form = null; K.fecharFolha(); }); w.appendChild(s);
          var n = bt('mvb-btn pri', 'Continuar'); n.id = 'b-tar-sair-nao'; n.addEventListener('click', mostrarForm); w.appendChild(n);
          p.appendChild(w);
        } });
      if (d) d.setAttribute('data-dono', 'tar-sair');
    }
    function redesenharForm() {
      if (!folhaDe('tar-form:') || !S.form) return;
      var c = $('fx-c'), ae = document.activeElement, k = ae && c.contains(ae) ? ae.getAttribute('data-k') : null, pos = ae && typeof ae.selectionStart === 'number' ? ae.selectionStart : null, top = c.scrollTop;
      var x = achar(S.form.id); if (!x) return;
      limpar(c); corpoForm(c, S.form, x); c.scrollTop = top; desenharPeForm();
      if (k) { var y = c.querySelector('[data-k="' + k + '"]'); if (y) { try { y.focus({ preventScroll: true }); } catch (e) { y.focus(); } if (pos != null && typeof y.setSelectionRange === 'function') try { y.setSelectionRange(pos, pos); } catch (e) { /* nada */ } } }
    }
    function desenharPeForm() { if (!folhaDe('tar-form:') || !S.form || S.form.tipo === 'prazo') return; var x = achar(S.form.id); if (!x) return; var pe = $('fx-p'); limpar(pe); peForm(pe, S.form, x); }
    function areaNota(id, k, rot, valor, aoMudar) {
      var lb = el('label', 'mv-lh', rot); lb.htmlFor = id;
      var ta = el('textarea', 'mv-campo curto'); ta.id = id; ta.setAttribute('data-k', k); ta.value = valor || ''; ta.maxLength = T.LIMITES.nota; ta.setAttribute('autocapitalize', 'sentences');
      ta.addEventListener('input', function () { aoMudar(ta.value); atualizarErros(); });
      return [lb, ta];
    }
    /** Os erros à vista sem redesenhar (a pessoa está a escrever): o da nota e o do fim, e o botão. */
    function atualizarErros() {
      var f = S.form; if (!f) return; var x = achar(f.id); if (!x) return;
      var en = $('tar-nota-erro'); if (en) { var t = T.notaInvalida(f.nota); en.textContent = t; en.hidden = !t; }
      var ef = $('tar-fim-erro'); if (ef) { var t2 = f.fim ? T.fimInvalido(f.fim, x) : ''; ef.textContent = t2; ef.hidden = !t2; }
      desenharPeForm();
    }
    function erroEl(id, t) { var p = el('p', 'mv-erro trf-erro', t || ''); p.id = id; p.setAttribute('role', 'alert'); p.hidden = !t; return p; }
    function corpoForm(cc, f, x) {
      if (f.tipo === 'feita') {
        if (x.trava && x.trava.tipo === 'estado') { var tv = T.trava(x); cc.appendChild(faixa('ama', 'alerta', (tv ? tv.titulo : 'Está bloqueada') + '. Confirma que está mesmo feita.')); }
        areaNota('c-tar-nota', 'tar-nota', 'Nota para quem revê · opcional', f.nota, function (v) { f.nota = v; }).forEach(function (e) { cc.appendChild(e); });
        cc.appendChild(erroEl('tar-nota-erro', T.notaInvalida(f.nota)));
        return;
      }
      if (f.tipo === 'propor') {
        campos(cc, [['Fase', x.fase || ''], ['Início previsto', diaTxt(x.datas && x.datas.inicio)], ['Fim previsto hoje', diaTxt(x.datas && x.datas.fim)]]);
        cc.appendChild(el('p', 'mv-lh', 'Novo fim'));
        var sug = T.sugestoesFim(x, hojeTel(), feriados()), ch = el('div', 'mv-chips envolve'); ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'Novo fim');
        sug.forEach(function (d) { var b = bt('mv-chip', D.textoDiaCurto(d)); b.setAttribute('aria-pressed', String(f.fim === d && !f.outro)); b.setAttribute('data-k', 'tar-fim-' + d); b.addEventListener('click', function () { f.fim = d; f.outro = false; redesenharForm(); }); ch.appendChild(b); });
        var bo = bt('mv-chip', 'Outro dia'); bo.setAttribute('aria-pressed', String(!!f.outro)); bo.setAttribute('data-k', 'tar-fim-outro'); bo.addEventListener('click', function () { f.outro = true; if (sug.indexOf(f.fim) >= 0) f.fim = ''; redesenharForm(); var i = $('c-tar-fim'); if (i) i.focus(); }); ch.appendChild(bo);
        cc.appendChild(ch);
        if (f.outro) {
          var lb = el('label', 'mv-lh', 'O dia'); lb.htmlFor = 'c-tar-fim'; cc.appendChild(lb);
          var inp = el('input', 'mv-in'); inp.type = 'date'; inp.id = 'c-tar-fim'; inp.setAttribute('data-k', 'tar-fim'); inp.value = f.fim || '';
          var mudou = function () { f.fim = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : ''; atualizarErros(); };
          inp.addEventListener('change', mudou); inp.addEventListener('input', mudou); cc.appendChild(inp);
        }
        cc.appendChild(erroEl('tar-fim-erro', f.fim ? T.fimInvalido(f.fim, x) : ''));
        cc.appendChild(el('p', 'mv-lh', 'Motivo · opcional'));
        var cm = el('div', 'mv-chips envolve'); cm.setAttribute('role', 'group'); cm.setAttribute('aria-label', 'Motivo');
        T.MOTIVOS.forEach(function (m) { var b = bt('mv-chip', m[1]); b.setAttribute('aria-pressed', String(f.motivo === m[0])); b.setAttribute('data-k', 'tar-mot-' + m[0]); b.addEventListener('click', function () { f.motivo = f.motivo === m[0] ? null : m[0]; redesenharForm(); }); cm.appendChild(b); });
        cc.appendChild(cm);
        areaNota('c-tar-pnota', 'tar-pnota', 'Nota para quem decide · opcional', f.nota, function (v) { f.nota = v; }).forEach(function (e) { cc.appendChild(e); });
        cc.appendChild(erroEl('tar-nota-erro', T.notaInvalida(f.nota)));
        nota(cc, 'Nada muda no plano agora. A Direção ou a Administração aprova ou rejeita no computador; o Gestor de Projeto da obra também pode mudar a data directamente.');
        return;
      }
      // o novo prazo de uma tarefa: um toque muda (com Desfazer)
      var hoje = hojeTel(), fer = feriados();
      T.sugestoesPrazo(hoje, x.prazo, fer).forEach(function (d) { cc.appendChild(opPrazo(x, d, D.textoDiaCurto(d), T.dicaPrazo(d, hoje, fer), 'tar-pz-' + d)); });
      if (x.prazo) cc.appendChild(opPrazo(x, null, 'Sem prazo', '', 'tar-pz-sem'));
      var lo = bt('mvb-linha so-t trf-op'); lo.setAttribute('data-k', 'tar-pz-outro'); lo.setAttribute('aria-expanded', String(!!f.outro));
      var tl = el('span', 'mvb-linha-t'); tl.appendChild(el('b', null, 'Outro dia')); lo.appendChild(tl); lo.appendChild(ic(f.outro ? 'chevB' : 'chev'));
      lo.addEventListener('click', function () { f.outro = !f.outro; redesenharForm(); var i = $('c-tar-prazo'); if (i) i.focus(); });
      cc.appendChild(lo);
      if (f.outro) {
        var ip = el('input', 'mv-in'); ip.type = 'date'; ip.id = 'c-tar-prazo'; ip.setAttribute('data-k', 'tar-prazo'); ip.setAttribute('aria-label', 'O novo prazo'); ip.value = f.data || '';
        var ok = bt('mvb-btn pri', 'Mudar o prazo'); ok.id = 'b-tar-prazo-ok';
        ip.addEventListener('change', function () { f.data = ip.value; });
        ok.addEventListener('click', function () { var v = /^\d{4}-\d{2}-\d{2}$/.test(ip.value) ? ip.value : ''; if (!v) { K.toast('Escolhe o dia.'); return; } escolherPrazo(x.id, v); });
        var wr = el('div', 'mvb-pilha trf-outro'); wr.appendChild(ip); wr.appendChild(ok); cc.appendChild(wr);
      }
    }
    function opPrazo(x, d, rot, dica, k) {
      var b = bt('mvb-linha so-t trf-op'); b.setAttribute('data-k', k);
      var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, rot)); if (dica) t.appendChild(el('small', null, dica)); b.appendChild(t);
      b.addEventListener('click', function () { escolherPrazo(x.id, d); });
      return b;
    }
    function escolherPrazo(id, d) {
      var y = achar(id); S.form = null; K.fecharFolha(); if (!y || !(y.pode && y.pode.mudarPrazo)) return;
      if ((y.prazo || null) === (d || null)) { K.toast('O prazo já é esse.'); return; }
      comando(y, 'mudar-prazo', { prazo: d }, d ? 'Prazo mudado para ' + D.textoDiaCurto(d) : 'Sem prazo');
    }
    function faltaForm(f, x) {
      if (f.tipo === 'feita') return T.notaInvalida(f.nota);
      return T.fimInvalido(f.fim, x) || T.notaInvalida(f.nota);
    }
    function peForm(p, f, x) {
      var falta = faltaForm(f, x), w = el('div', 'mvb-pilha');
      var b = bt('mvb-btn pri'); b.setAttribute('aria-disabled', falta ? 'true' : 'false');
      if (f.tipo === 'feita') { b.id = 'b-tar-feita-ok'; b.appendChild(ic('ok')); b.appendChild(document.createTextNode('Dar por feita')); }
      else { b.id = 'b-tar-propor-ok'; b.appendChild(document.createTextNode('Enviar proposta')); }
      b.addEventListener('click', function () { enviarForm(); });
      w.appendChild(b); p.appendChild(w);
    }
    function enviarForm() {
      var f = S.form; if (!f) return;
      var x = achar(f.id);
      if (!x) { S.form = null; K.fecharFolha(); K.toast('Isto já não está nas tuas tarefas.'); return; }
      var falta = faltaForm(f, x);
      if (falta) {   // a razão fica à vista, junto do campo (decisão do Pedro, 10 dez 2026)
        if (f.tipo === 'propor' && !f.fim) { var ef = $('tar-fim-erro'); if (ef) { ef.textContent = falta; ef.hidden = false; } }
        else atualizarErros();
        K.toast(falta); return;
      }
      if (f.tipo === 'feita') {
        if (!(x.pode && x.pode.darPorFeita)) { S.form = null; K.fecharFolha(); K.toast('Já não se pode dar por feita (mudou entretanto).'); return; }
        S.form = null; K.fecharFolha();
        comando(x, 'dar-por-feita', { nota: f.nota }, 'Dada por feita · passou para revisão');
        return;
      }
      if (!(x.pode && x.pode.proporData)) { S.form = null; K.fecharFolha(); K.toast('Já não se pode propor (mudou entretanto).'); return; }
      S.form = null; K.fecharFolha();
      comando(x, 'propor-data', { fim: f.fim, motivo: f.motivo, nota: f.nota }, 'Proposta enviada · o plano só muda se for aprovada');
    }

    // ── Os comandos: um item na fila da conta; com Desfazer, só segue depois de o aviso acabar ──
    function itemDaFila(id) { return id ? K.fila().filter(function (q) { return q.id === id; })[0] || null : null; }
    function tirarDaFila(it) { K.tirarDaFila(it); K.apagarItem(it.id); }
    function comando(x, accao, extra, texto) {
      var s = K.sessao() || {};
      var it = T.itemComando(Object.assign({ accao: accao, item: x, contaId: K.contaId(), contaNome: s.nome, novoId: K.novoId, adiarMs: ADIAR }, extra || {}));
      retidos[it.id] = true;
      K.porNaFila(it); K.guardarItem(it); redesenhar();
      K.toast(texto + (K.online() ? '' : ' · segue quando houver rede'), { ms: ADIAR, itemId: it.id,
        desfazer: function () { delete retidos[it.id]; tirarDaFila(it); redesenhar(); },
        aoFim: function () { if (soltar(it)) K.drenar(false); } });
    }
    /** O comando deixa de ter Desfazer (o aviso acabou, ou a pessoa tocou em «Tentar agora») e pode seguir. false se já não
        está na fila (retirado em «Por enviar»; se a pessoa se arrepender, volta sem espera). */
    function soltar(it) {
      var tinha = retidos[it.id];
      delete retidos[it.id]; it.adiadoAte = '';
      if (K.fila().indexOf(it) < 0) return false;
      // a pessoa viu o que mudou e decidiu outra vez: o que estava parado no mesmo item sai da fila
      if (tinha) K.fila().filter(function (q) { return q !== it && q.tipo === 'tar' && q.registoId === it.registoId && q.contaId === it.contaId && q.estado === 'parado'; }).forEach(tirarDaFila);
      K.guardarItem(it);
      return true;
    }
    function retido(q) { return !!retidos[q.id]; }
    // ── O envio (chamado pelo drenar da casca, item a item) ──
    function processar(q) { return T.processar(q, K.deps()); }
    async function aoResultado(q, res) {
      if (K.contaId() !== q.contaId) return;
      if (res.estado === 'entregue' || res.estado === 'parar') S.ger++;   // uma leitura em curso já não vale
      var c = copia();
      if (res.estado === 'entregue') { if (c && res.item) { T.aplicarItem(c.data, res.item); gravarLs(c); } }
      else if (res.estado === 'parar') {
        if (c && res.item) { T.aplicarItem(c.data, res.item); gravarLs(c); }
        else if (c && q.code === 'NAO_ENCONTRADO') { T.aplicarItem(c.data, null, q.registoId); gravarLs(c); }
        K.toast(q.titulo + ': ' + (q.erro || 'não entrou'), { ms: 6000 });
        if (q.code === 'MUDOU' || q.code === 'TRANSICAO_INVALIDA' || q.code === 'PROPOSTA_PENDENTE') { S.lidoMs = 0; ler(true); }   // 409: relê e diz porquê
      }
      redesenhar();
    }
    function linhaFila(q, emCurso) {
      var parado = q.estado === 'parado', adiado = q.adiadoAte && q.adiadoAte > new Date().toISOString();
      var saiu = !parado && (emCurso || !!q.tentou);   // já saiu (ou está a sair): não se apaga, pode já ter seguido
      var est = parado ? (q.erro || 'Não entrou') : (emCurso ? 'A enviar…' : (adiado ? 'Segue daqui a nada' : (!K.A.sessaoValida() ? 'À espera de entrares' : (!K.online() ? 'À espera de rede' : (q.erro || 'Na fila')))));
      if (saiu && !emCurso) est += ' · pode já ter seguido';
      var acoes = [];
      if (parado) acoes.push(['chev', 'Ver', function () { abrirDaFila(q.registoId); }]);
      else acoes.push(['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } K.largarToastDe(q.id); soltar(q); K.drenar(true); }]);
      return { ic: 'lista', titulo: T.tituloItem(q) + (q.obraNome ? ' · ' + q.obraNome : ''), resumo: T.resumoItem(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado || !saiu };
    }
    function abrirDaFila(id) { if (!ativo()) return; K.irTarefas(); if (achar(id)) abrirItem(id); }
    function aoSair() { clearTimeout(S.timer); S = novo(); }

    return {
      VISTAS: VISTAS, ROTULO: { 'v-tarefas': 'Tarefas' }, TITULO: { 'v-tarefas': 'Tarefas' },
      disponivel: disponivel, ativo: ativo, recusado: recusado, motivoFora: function () { return S.fora ? S.foraTexto : ''; },
      ler: ler, desenhar: function () { desenhar(); }, redesenhar: redesenhar, abrirItem: abrirItem,
      aoMudarRede: function () { S.semLigacao = false; if (naVista()) { if (K.online()) ler(true); else redesenhar(); } },
      processar: processar, aoResultado: aoResultado, linhaFila: linhaFila, retido: retido, tituloItem: T.tituloItem,
      aoSair: aoSair, apagarCopia: apagarCopia, _estado: function () { return S; },
    };
  }
  self.DoeMovelTarEcra = { criar: criar };
}());
