/* DOE · Telemóvel — os ecrãs dos Pedidos de material (fatia 2b, entrega 1, 24 nov 2026): a lista da obra (Abertos ·
   Fechados, uma caixa por pedido com o estado de cada linha e a régua de 4 passos), o pedido aberto numa folha (decidir,
   linha a linha ou «Aceitar tudo», com o motivo da recusa em frases de um toque; receber, linha a linha ou «Recebi tudo o
   que chegou»; «Há um problema» com as frases; corrigir, tirar e repor o que se pediu; o histórico), o formulário «Pedir
   material» (obra, materiais com quantidade e unidade, «Pedidos antes nesta obra», «Preciso até», nota; «Vai para Nome, GP
   da obra») e, no Hoje, o bloco Material («N materiais por decidir» e «Chega hoje» estão em «Precisa de ti»). Desenho:
   docs/prototipos/DOEX-Movel-Material-Prototipo.html (validado pelo Pedro). A lógica é a de material.js; a casca dá-me o kit
   (`K`), o mesmo dos trabalhos. Regras: tudo o que vem do servidor entra por textContent; os botões são os do `pode` do
   servidor; cada acção é um COMANDO na fila da conta, as que têm Desfazer só seguem depois de o aviso acabar; sem rede ficam
   «por enviar». «A caminho» e a data marcam-se no computador (decisão P1/P2 do Pedro): aqui só se lêem. Sem fotos (P4).
   Entrega 2 (9 dez 2026; docs/prototipos/DOEX-Movel-Material-Entrega2-Prototipo.html, direcção B): com `entregas` no servidor,
   «Recebi» abre a folha da guia (1 a 4 páginas fotografadas, obrigatórias; fornecedor e n.º opcionais; «Está tudo bem?»),
   «Não há guia · só receber» é o recebi de antes, «Há um problema» leva até 2 fotos da linha, e há a ficha da Entrega (a
   imagem só para quem a tirou), «Juntar página» e «Tirar esta página» pelo `pode`. As peças novas são as mvb- (guia 13b). */
(function () {
  'use strict';
  var P = self.DoeMovelPm, T = self.DoeMovelTf, D = self.DoeMovelDiario;
  if (!P || !T || !D) return;
  var ADIAR = self.DOE_MOVEL_TF_ADIAR || 5000;   // o Desfazer (o mesmo dos trabalhos; os testes encurtam-no)
  function pl(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

  function criar(K) {
    // entrega 2 (9 dez 2026): guia (a folha da guia aberta), ent/pag (a Entrega aberta e a página à vista), alvo (para onde vai
    // a foto que a câmara devolve), urls (as imagens lidas do servidor, em memória), semEnt (o servidor disse que não há entregas)
    var novo = function () { return { obra: '', filtro: 'abertos', lendo: false, erro: '', fora: '', form: null, sel: '', prob: null, guia: null, ent: '', pag: 0, alvo: '', lendoEnt: false, erroEnt: '', semEnt: false, urls: {}, pedidosUrl: {}, blobUrls: null }; };
    var S = novo(), lidosFaixa = {};
    var el = K.el, bt = K.bt, ic = K.ic, junta = K.junta, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    function hoje() { return K.hojeDia().dia; }
    function eu() { var s = K.sessao(); return { nome: (s && s.nome) || '' }; }
    function minhaFila() { return K.fila().filter(function (q) { return q.contaId === K.contaId() && q.estado !== 'entregue' && !K.apagar[q.id]; }); }
    function deps() {
      var dp = K.deps(), conta = K.contaId();
      dp.aoGravado = function (item, data) { if (K.contaId() !== conta || !data.registo) return; P.porRegisto(K.cache(), data.registo); K.gravarCache(); };
      return dp;
    }
    /** Pode entrar? A funcionalidade no servidor (Edge ∩ SQL), o Hoje novo a responder e o servidor sem ter dito «não» nesta
        abertura (uma conta que não vê os pedidos desta obra recebe-o na primeira leitura e a entrada sai). */
    function disponivel() { return K.tem('material') && K.temHojeMv() && !S.fora; }

    // ── Leitura ──
    async function lerLista(ob) {
      if (!ob || !K.A.sessaoValida() || !K.online()) { redesenharLista(); return false; }
      var conta = K.contaId();
      S.lendo = true; redesenharLista();
      try {
        var r = await P.lerLista(deps(), ob);
        if (K.contaId() !== conta) return false;
        if (r.ok) { P.guardarLista(K.cache(), ob, r.data); K.gravarCache(); S.erro = ''; return true; }
        return falhou(r);
      } finally { S.lendo = false; redesenharLista(); redesenharFolha(); if (K.vista() === 'v-pm-form') desenharForm(); }
    }
    function falhou(r) {
      var m = P.mensagemPm(r);
      if (r.code === 'TOKEN_DE_AMBITO') { S.fora = m.texto; S.erro = ''; return false; }
      if (K.talvezLogin(D.mensagemDiario(r))) return false;
      if (r.code === 'CONTA_EXTERNA' || r.code === 'MATERIAL_POR_INSTALAR') S.fora = m.texto;   // a entrada sai nesta abertura
      S.erro = r.rede ? '' : m.texto;
      return false;
    }
    function lista(ob) { var x = P.listaDe(K.cache(), ob); return x ? x : null; }
    function pedidos(ob) { var x = lista(ob || S.obra); return P.comPendentes(x ? (x.data.pedidos || []) : [], minhaFila(), ob || S.obra, hoje(), eu()); }
    function pedidoDe(id, ob) { return pedidos(ob).filter(function (p) { return p.id === id; })[0] || null; }
    function podeVisto(ob) { var x = lista(ob); return !!(x && x.data.podeVisto === true); }
    function podePedir(ob) { var x = lista(ob); return !(x && x.data.podePedir === false); }
    function pode(x, a) { return (x.pode || []).indexOf(a) >= 0; }

    // ── A régua de 4 passos (Pedido · Aceite · A caminho · Recebido) ──
    function regua(w) {
      var r = el('span', 'pm-reg' + (w.tom ? ' ' + w.tom : '')); r.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < 4; i++) r.appendChild(el('i', i <= w.passo ? 'f' : null));
      return r;
    }

    // ── A lista (v-pm) ──
    function abrirLista(ob, substituir) {
      if (!ob) return;
      S.obra = ob; S.filtro = 'abertos';
      K.abrir('v-pm', !!substituir);
      lerLista(ob); lerEnt(ob);
    }
    function redesenharLista() { if (K.vista() === 'v-pm' && K.A.vista() === 'v-pm') desenharLista(); }
    function desenharLista() {
      var v = $('v-pm'); if (!v) return;
      var ae = document.activeElement, k = ae && v.contains(ae) ? ae.getAttribute('data-k') : null;
      limpar(v);
      var o = K.obraDe(S.obra), x = lista(S.obra);
      var lead = el('p', 'mv-lead'); lead.tabIndex = -1; lead.setAttribute('data-foco-inicial', '');
      if (o) junta(lead, el('code', null, o.codigo || ''), ' · ' + o.nome);
      var est = S.lendo ? (x ? ' · a atualizar…' : ' · a ler…') : (x && (!K.online() || /^de /.test(D.textoDados(x.lidoEm, new Date()))) ? ' · dados ' + D.textoDados(x.lidoEm, new Date()) : '');
      if (est) lead.appendChild(document.createTextNode(est));
      v.appendChild(lead);
      if (S.erro) { var fe = el('div', 'mv-faixa ama'); fe.setAttribute('role', 'status'); fe.appendChild(ic('alerta')); fe.appendChild(el('span', 'mv-faixa-t', S.erro)); v.appendChild(fe); }
      desenharBarraLista();
      if (!x) { v.appendChild(el('p', 'mv-nada', S.lendo || (K.online() && K.A.sessaoValida()) ? 'A ler os pedidos de material desta obra…' : 'Ainda não tenho os pedidos de material desta obra neste telemóvel: aparecem quando houver rede.')); return; }
      var lst = pedidos(), s = P.contas(lst, hoje()), comEnt = entDisponivel();
      if (S.filtro === 'entregas' && !comEnt) S.filtro = 'abertos';
      var sec = el('section', 'mv-sec pri mv-tf-segm'), seg = el('div', 'mv-segm'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Estado');
      [['abertos', 'Abertos', s.abertos], ['fechados', 'Fechados', s.fechados]].concat(comEnt ? [['entregas', 'Entregas', entregas().length]] : []).forEach(function (f) {
        var b = bt('', f[1] + (f[2] ? ' · ' + f[2] : '')); b.setAttribute('aria-pressed', String(S.filtro === f[0])); b.setAttribute('data-k', 'f-' + f[0]);
        b.addEventListener('click', function () { S.filtro = f[0]; desenharLista(); }); seg.appendChild(b);
      });
      sec.appendChild(seg); v.appendChild(sec);
      if (S.filtro === 'entregas') { desenharEntregas(v); if (k) { var ye = v.querySelector('[data-k="' + k + '"]'); if (ye) K.A.focar(ye); } return; }
      var fl = P.filtrar(lst, S.filtro, hoje());
      if (!fl.length) v.appendChild(el('p', 'mv-nada', S.filtro === 'fechados' ? 'Nenhum pedido fechado nos últimos 30 dias.' : 'Sem pedidos de material por receber nesta obra.'));
      fl.forEach(function (p) { v.appendChild(caixaPedido(p)); });
      if (x.data.cortado) v.appendChild(el('p', 'mv-folha-txt', 'A mostrar ' + (x.data.pedidos || []).length + ' de ' + x.data.total + '. Os outros vêem-se no computador.'));
      if (k) { var y = v.querySelector('[data-k="' + k + '"]'); if (y) K.A.focar(y); }
    }
    function caixaPedido(p) {
      var x = lista(p.obraId), c = P.cabecalho(p, hoje(), x && x.data.paraQuem);
      var b = bt('pm-ped'); b.setAttribute('data-k', 'p-' + p.id); b.setAttribute('data-pm', p.id);
      var h = el('span', 'pm-ped-h'); h.appendChild(el('b', null, c.t)); h.appendChild(el('span', null, p.comErro ? 'não entrou' : (p.porEnviar ? 'por enviar' : c.ate))); b.appendChild(h);
      (p.linhas || []).forEach(function (l) { b.appendChild(linhaLista(p, l)); });
      b.setAttribute('aria-label', c.t + '. ' + (p.linhas || []).map(function (l) { var w = P.palavra(l, p, hoje()); return l.texto + ', ' + P.qtdUn(l) + ': ' + w.p; }).join('; ') + '. Abrir o pedido');
      b.addEventListener('click', function () { abrirPedido(p.id); });
      return b;
    }
    function linhaLista(p, l) {
      var w = P.palavra(l, p, hoje()), d = el('span', 'pm-l' + (l.estado === 'ANULADO' || (l.estado === 'RECUSADO' && !l.porVer) ? ' apagada' : ''));
      var n = el('span', 'pm-l-n', l.texto); n.appendChild(el('span', null, ' · ' + P.qtdUn(l))); d.appendChild(n);
      d.appendChild(el('span', 'pm-l-e ' + w.c, w.p));
      var s = el('span', 'pm-l-s'); if (w.passo >= 0) s.appendChild(regua(w)); s.appendChild(el('span', null, w.f)); d.appendChild(s);
      return d;
    }
    function desenharBarraLista() {
      var box = $('barra-pm-l'); if (!box) return;
      limpar(box);
      var x = lista(S.obra), livre = entLivreDisponivel(S.obra);
      if (x && x.data.podePedir === false && !livre) return;
      var dest = box;
      if (livre) { dest = el('div', 'mv-btns'); box.appendChild(dest); }   // dois botões: o grupo do kit (o principal primeiro, com o espaço entre eles)
      if (!(x && x.data.podePedir === false)) {
        var b = bt('mv-btn pri'); b.id = 'b-pm-pedir'; b.appendChild(ic('mais')); b.appendChild(document.createTextNode('Pedir material'));
        b.addEventListener('click', function () { abrirForm(S.obra, {}); }); dest.appendChild(b);
      }
      if (livre) {   // 10 dez 2026: a Entrega sem pedido (só a guia), ao lado do pedido
        var g = bt('mv-btn'); g.id = 'b-ent-livre'; g.appendChild(ic('guia')); g.appendChild(document.createTextNode('Registar entrega'));
        g.addEventListener('click', function () { abrirGuiaLivre(S.obra, true); }); dest.appendChild(g);   // no Material a obra vem fixada
      }
      K.A.medirBarra();
    }

    // ── O pedido aberto (a folha) ──
    /** manter (revisão de 9 dez 2026, C1): volta ao pedido com o problema que se estava a escrever (as fotos incluídas). */
    function abrirPedido(id, ob, manter) {
      if (ob && ob !== S.obra) { S.obra = ob; if (!lista(ob)) lerLista(ob); }
      var p = pedidoDe(id); if (!p) { if (ob) lerLista(ob).then(function () { if (pedidoDe(id)) abrirPedido(id); }); return; }
      if (!manter || S.sel !== id) S.prob = null;
      S.sel = id;
      var d = K.folha({ alta: true, titulo: tituloFolha(p), sub: subFolha(p), corpo: function (cc) { corpoPedido(cc, p); }, pe: function (pe) { pePedido(pe, p); }, segura: function () {
        // as fotos de um problema por guardar perdem-se ao fechar: pergunta-se (a nota sozinha é como na entrega 1)
        if (!trabalhoProb(S.prob)) return false;
        var lp = linhaDoProb();
        perguntarSair({ titulo: 'Sair sem guardar o problema?', texto: 'As fotos do problema' + (lp ? ' de «' + lp.texto + '»' : '') + ' ainda não foram guardadas: saem se fechares.', botao: 'Sair sem guardar', voltar: 'Voltar ao problema',
          sair: function () { S.prob = null; K.fecharFolha(); }, ficar: function () { abrirPedido(id, null, true); } });
        return true;
      } });
      if (d) d.setAttribute('data-dono', 'pm:' + id);
    }
    function tituloFolha(p) { var o = K.obraDe(p.obraId); return ((o && o.codigo) ? o.codigo + ' · ' : '') + 'pedido de ' + (p.dia === hoje() ? 'hoje' + (p.criadoEm ? ', ' + D.horaDe(p.criadoEm) : '') : D.textoDiaCurto(p.dia || hoje())); }
    function subFolha(p) {
      var partes = [];
      if (p.autor && p.autor.nome) partes.push(p.autor.eu ? 'Pediste tu' : 'De ' + p.autor.nome + (p.autor.soTelemovel ? ' (encarregado)' : ''));
      if (p.precisoAte) partes.push('preciso até ' + D.textoDiaCurto(p.precisoAte));
      var s = P.contas([p], hoje()); if (s.porReceber) partes.push(s.porReceber + ' por receber');
      return partes.join(' · ');
    }
    function redesenharFolha() {
      var d = $('folha-casca'); if (!d || !d.open || d.getAttribute('data-dono') !== 'pm:' + S.sel) return;
      var p = pedidoDe(S.sel), c = $('fx-c'), pe = $('fx-p'); if (!p || !c || !pe) return;
      $('fx-t').textContent = tituloFolha(p); var s = $('fx-s'); if (s) { s.textContent = subFolha(p); s.hidden = !s.textContent; }
      limpar(c); corpoPedido(c, p); limpar(pe); pePedido(pe, p);
    }
    function botao(cls, txt, fn, nomeIc) { var b = bt('mv-btn' + (cls ? ' ' + cls : '')); if (nomeIc) b.appendChild(ic(nomeIc)); b.appendChild(document.createTextNode(txt)); b.addEventListener('click', fn); return b; }
    function link(txt, nomeIc, fn) { var b = bt('mv-link'); if (nomeIc) b.appendChild(ic(nomeIc)); b.appendChild(document.createTextNode(txt)); b.addEventListener('click', fn); return b; }
    function corpoPedido(cc, p) {
      if (p.comErro) { var fe = el('p', 'mv-erro'); fe.setAttribute('role', 'alert'); fe.appendChild(ic('alerta')); fe.appendChild(el('span', null, p.comErro)); cc.appendChild(fe); }
      (p.linhas || []).forEach(function (l) { cc.appendChild(linhaFolha(p, l)); });
      if (p.nota) cc.appendChild(el('p', 'pm-nota', 'Nota: ' + p.nota));
      if (!p.porEnviar && pode(p, 'anular')) { var an = link('Anular o pedido', 'lixo', function () { var te = K.tf(); if (!te) return; te.folhaConfirmar({ titulo: 'Anular este pedido?', sub: P.cabecalho(p, hoje()).t, texto: 'Os materiais ainda por decidir saem do pedido. Podes repô-los durante 7 dias.', botao: 'Anular o pedido', fazer: function () { comando(p, 'anular', {}, 'Pedido anulado'); } }); }); an.id = 'b-pm-anular'; an.classList.add('mv-link-anular'); cc.appendChild(an); }
      var hs = (p.historico || []).slice().reverse();
      if (hs.length) {
        cc.appendChild(el('p', 'mv-lh', 'Histórico'));
        var ul = el('ul', 'mv-hist'), porN = {}; (p.linhas || []).forEach(function (l) { porN[l.n] = l.texto; });
        hs.forEach(function (x) { var li = el('li'); li.appendChild(el('b', null, P.nomeAccao(x.accao) + (x.n && porN[x.n] ? ' · ' + porN[x.n] : '') + (x.nome ? ' · ' + x.nome : '') + (x.motivo ? ' («' + x.motivo + '»)' : ''))); li.appendChild(el('small', null, T.diaDe(x.em) === hoje() ? 'hoje' + (x.em ? ', ' + D.horaDe(x.em) : '') : D.textoDiaMes(T.diaDe(x.em) || hoje()))); ul.appendChild(li); });
        cc.appendChild(ul);
      }
    }
    function linhaFolha(p, l) {
      var w = P.palavra(l, p, hoje()), d = el('div', 'pm-l' + (l.estado === 'ANULADO' || (l.estado === 'RECUSADO' && !l.porVer) || l.estado === 'CANCELADO' ? ' apagada' : '')); d.setAttribute('data-n', String(l.n));
      var n = el('span', 'pm-l-n', l.texto); n.appendChild(el('span', null, ' · ' + P.qtdUn(l))); d.appendChild(n);
      var dec = !p.porEnviar && (pode(l, 'aceitar') || pode(l, 'recusar'));
      if (dec) {   // decidir: ✕ recusa (com motivo), ✓ aceita
        var rd = el('span', 'pm-rds');
        if (pode(l, 'recusar')) { var no = bt('pm-rd nao'); no.appendChild(ic('x')); no.setAttribute('aria-label', 'Recusar ' + l.texto); no.setAttribute('data-k', 'rec-' + l.n); no.addEventListener('click', function () { folhaMotivo(p, l, 'recusar'); }); rd.appendChild(no); }
        if (pode(l, 'aceitar')) { var si = bt('pm-rd sim'); si.appendChild(ic('ok')); si.setAttribute('aria-label', 'Aceitar ' + l.texto); si.setAttribute('data-k', 'ace-' + l.n); si.addEventListener('click', function () { K.fecharFolha(); comando(p, 'aceitar', { linhas: [l.n] }, 'Aceite · ' + l.texto); }); rd.appendChild(si); }
        d.appendChild(rd);
      } else d.appendChild(el('span', 'pm-l-e ' + w.c, w.p));
      var s = el('span', 'pm-l-s'); if (w.passo >= 0) s.appendChild(regua(w)); s.appendChild(el('span', null, w.f));
      d.appendChild(s);
      var fs = P.fotosAtivas(l);   // entrega 2: as fotos do problema da linha (o ✕ só com o `tirar` do servidor: quem a tirou, antes de arquivada)
      if (fs.length) d.appendChild(grelhaServidor(fs, 'MAT', p.id, p.porEnviar ? null : function (f) { K.fecharFolha(); comando(p, 'foto-tirar', { n: f.n }, 'Foto tirada · ' + l.texto); }));
      if (p.porEnviar) return d;
      var acc = el('div', 'pm-acc');
      // 22 dez 2026: o recusado por ver (`porVer`: o servidor diz a quem) pede-se outra vez, já preenchido, ou dá-se por visto
      if (l.porVer && podeVisto(p.obraId)) {
        if (podePedir(p.obraId)) { var ov = botao('peq', 'Pedir outra vez', function () { abrirForm(p.obraId, { form: P.formOutraVez(p, l, hoje()) }); }); ov.setAttribute('data-k', 'outra-' + l.n); acc.appendChild(ov); }
        var vi = botao('peq ghost', 'Visto', function () { K.fecharFolha(); comando(p, 'visto', { n: l.n }, 'Visto · ' + l.texto); }); vi.setAttribute('data-k', 'visto-' + l.n); vi.setAttribute('aria-label', 'Visto: ' + l.texto); acc.appendChild(vi);
      }
      // entrega 2: com as entregas no servidor, «Recebi» abre a guia (a foto é obrigatória; «Não há guia · só receber» é o de antes)
      if (pode(l, 'recebi')) { var rb = botao('peq', 'Recebi', function () { if (entDisponivel()) { abrirGuia(p, [l]); return; } K.fecharFolha(); comando(p, 'recebi', { linhas: [l.n] }, 'Recebido · ' + l.texto); }, 'ok'); rb.setAttribute('data-k', 'recebi-' + l.n); acc.appendChild(rb); }
      var en = l.estado === 'RECEBIDO' && l.recebido && l.recebido.ent;
      if (en && en.id && entDisponivel()) { var vg = link('Ver a guia', 'guia', function () { abrirEnt(en.id, p.obraId); }); vg.setAttribute('data-k', 'guia-' + l.n); acc.appendChild(vg); }
      if (pode(l, 'problema')) { var pb = botao('peq ghost', 'Há um problema', function () { S.prob = S.prob && S.prob.n === l.n ? null : { n: l.n, tipo: (l.problema && l.problema.tipo) || '', nota: (l.problema && l.problema.nota) || '', fotos: [] }; redesenharFolha();
        // revisão (8): a 320 px ou com o texto grande a caixa abre abaixo da dobra; traz-se à vista (o Guardar incluído)
        var cx = document.querySelector('#fx-c .pm-prob'); pmTrazerAVista(cx, $('fx-c'));
        // 2.ª revisão (8): o foco vai para o campo da nota (o teclado abre já onde se escreve); as frases ficam por cima, à vista
        var cn = document.getElementById('c-pm-prob'); if (cx && cn && typeof cn.focus === 'function') cn.focus({ preventScroll: true }); }); pb.setAttribute('data-k', 'prob-' + l.n); pb.setAttribute('aria-expanded', String(!!(S.prob && S.prob.n === l.n))); acc.appendChild(pb); }
      if (pode(l, 'linha-editar')) { var ce = link('Corrigir', 'lapis', function () { folhaCorrigir(p, l); }); ce.setAttribute('data-k', 'corr-' + l.n); acc.appendChild(ce); }
      if (pode(l, 'linha-tirar')) { var ti = link('Tirar', 'lixo', function () { K.fecharFolha(); comando(p, 'linha-tirar', { n: l.n }, 'Tirado · ' + l.texto); }); ti.setAttribute('data-k', 'tirar-' + l.n); acc.appendChild(ti); }
      if (pode(l, 'linha-repor')) acc.appendChild(link('Repor', 'atual', function () { K.fecharFolha(); comando(p, 'linha-repor', { n: l.n }, 'Reposto · ' + l.texto); }));
      if (pode(l, 'cancelar')) { var cn = link('Cancelar · não vem', 'x', function () { folhaMotivo(p, l, 'cancelar'); }); cn.setAttribute('data-k', 'canc-' + l.n); acc.appendChild(cn); }
      if (pode(l, 'reabrir')) { var ra = l.estado === 'CANCELADO'; var rl = link(ra ? 'Reabrir (volta a Aceite)' : 'Reabrir a decisão', 'atual', function () { K.fecharFolha(); comando(p, 'reabrir', { n: l.n }, (ra ? 'Reaberto · ' : 'Decisão reaberta · ') + l.texto); }); rl.setAttribute('data-k', 'reab-' + l.n); acc.appendChild(rl); }
      if (pode(l, 'desfazer-rececao')) acc.appendChild(link('Desfazer a receção', 'atual', function () { K.fecharFolha(); comando(p, 'desfazer-rececao', { n: l.n }, 'Receção desfeita · ' + l.texto); }));
      if (acc.firstChild) d.appendChild(acc);
      if (S.prob && S.prob.n === l.n) d.appendChild(caixaProblema(p, l));
      return d;
    }
    /** Traz a caixa à vista rolando SÓ o corpo da folha (#fx-c): o scrollIntoView rolava também a folha (overflow:hidden) e
        deixava-a cortada a meio no Edge (2.ª revisão, 8; visto em captura). O fundo da caixa fica à vista; se não couber, o topo. */
    function pmTrazerAVista(cx, fc) {
      if (!cx || !fc || typeof cx.getBoundingClientRect !== 'function') return;
      var rb = cx.getBoundingClientRect(), rc = fc.getBoundingClientRect();
      if (rb.bottom > rc.bottom) fc.scrollTop += Math.min(rb.bottom - rc.bottom, Math.max(0, rb.top - rc.top));
    }
    // ── Revisão de 9 dez 2026 (C1, C2): o que cabe numa linha e o que se perde ao fechar ──
    var MSG_LINHA_CHEIA = 'Este material já tem ' + P.LIMITES_ENT.fotosLinha + ' fotos por arquivar. Regista o problema sem foto.';
    /** Quantas fotos ainda cabem no problema da linha: as 2 menos as que ela já tem por arquivar ou por enviar (`fotosAtivas`). */
    function cabeNaLinha(l) { return Math.max(0, P.LIMITES_ENT.fotosLinha - P.fotosAtivas(l).length); }
    function linhaDoProb() { var p = S.prob && pedidoDe(S.sel); return p ? (p.linhas || []).filter(function (x) { return x.n === S.prob.n; })[0] || null : null; }
    /** Um problema de linha com fotos (tiradas ou a preparar) por guardar. */
    function trabalhoProb(pr) { return !!pr && (((pr.fotos || []).length > 0) || (pr.aPreparar || 0) > 0); }
    /** O que a guia aberta perde se fechar: as páginas, as fotos do problema e o que se escreveu (→ '' se nada). */
    function trabalhoGuia(f) {
      if (!f) return '';
      var n = f.paginas.length + (f.aPreparar || 0), fp = (f.problemas || []).length, tx = ['fornecedor', 'guia', 'nota'].some(function (k) { return String(f[k] || '').trim(); }), ps = [];
      if (n) ps.push(pl(n, 'página', 'páginas')); if (fp) ps.push(pl(fp, 'foto do problema', 'fotos do problema')); if (tx) ps.push('o que escreveste');
      return ps.length > 1 ? ps.slice(0, -1).join(', ') + ' e ' + ps[ps.length - 1] : (ps[0] || '');
    }
    /** A pergunta antes de perder trabalho (o molde de confirmação da app: folhaConfirmar dos trabalhos, com «Voltar» ao lado).
        Tocar no véu, o Esc ou o «voltar» na pergunta é ficar. o: { titulo, texto, botao, voltar, sair, ficar }. */
    function perguntarSair(o) {
      var d = K.folha({ titulo: o.titulo, corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0', o.texto)); },
        pe: function (box) {
          var s = botao('neg', o.botao, function () { o.sair(); }); s.id = 'b-sair-sim';
          var f = botao('ghost', o.voltar, function () { o.ficar(); }); f.id = 'b-sair-nao';
          var w = el('div', 'mv-btns'); w.appendChild(s); w.appendChild(f); box.appendChild(w);
        }, segura: function () { o.ficar(); return true; } });
      if (d) d.setAttribute('data-dono', 'sair');
    }
    /** «Há um problema»: Chegou menos · Veio danificado · Veio errado + o que aconteceu (opcional). A linha fica por receber. */
    function caixaProblema(p, l) {
      var x = el('div', 'pm-prob'), ch = el('div', 'mv-chips'); ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'O problema');
      P.PROBLEMAS.forEach(function (pr) {
        var b = bt('mv-chip', pr[1]); b.setAttribute('aria-pressed', String(S.prob.tipo === pr[0])); b.setAttribute('data-k', 'pt-' + pr[0]);
        b.addEventListener('click', function () { S.prob.tipo = pr[0]; Array.prototype.forEach.call(ch.children, function (y) { y.setAttribute('aria-pressed', String(y === b)); }); var g = $('b-pm-prob'); if (g) g.setAttribute('aria-disabled', 'false'); });
        ch.appendChild(b);
      });
      x.appendChild(ch);
      var inp = el('input', 'mv-in'); inp.type = 'text'; inp.id = 'c-pm-prob'; inp.maxLength = P.LIMITES.nota; inp.placeholder = 'Ex.: vieram 16 m'; inp.value = S.prob.nota || ''; inp.setAttribute('aria-label', 'O que aconteceu (opcional)');
      inp.addEventListener('input', function () { S.prob.nota = inp.value; });
      x.appendChild(inp);
      if (entDisponivel()) {   // entrega 2: até 2 fotos da linha (só do telemóvel)
        // revisão de 9 dez 2026 (C2): as 2 contam com as que a linha já tem por arquivar ou por enviar (o servidor dava FOTOS_DEMAIS)
        var pr = S.prob; if (!pr.fotos) pr.fotos = [];
        pr.cabe = cabeNaLinha(l);
        if (!pr.cabe && !pr.fotos.length) x.appendChild(el('p', 'mv-fotos-nota', MSG_LINHA_CHEIA));
        else {
          x.appendChild(el('p', 'mv-lh', 'Fotos da linha · até ' + pr.cabe));
          x.appendChild(grelhaLocal(pr.fotos, pr.aPreparar || 0, pr.cabe, '', function (i) { pr.fotos.splice(i, 1); redesenharFolha(); }, botaoAdd('cam', 'cam', 'Foto', 'Fotografar o problema', 'm-cam', 'linha', 'b-pm-prob-cam', pr.aPreparar)));
        }
        erroFoto(x, pr);
      }
      x.appendChild(el('p', null, 'A linha fica por receber, com esta nota. A Gestão de Projeto e o Aprovisionamento vêem-na.'));
      // o «Guardar» vive no pé da folha (pePedido), sempre à vista acima do teclado (2.ª revisão, 8)
      return x;
    }
    function guardarProblema(p, l) {
      if (!S.prob || !S.prob.tipo) { K.toast('Escolhe o que aconteceu.', { ms: 2500 }); return; }
      var c = { n: l.n, tipo: S.prob.tipo }, nt = String(S.prob.nota || '').trim(); if (nt) c.nota = nt;
      var pg = P.avisoPerigoso('A nota', nt); if (pg) { K.toast(pg, { ms: 4000 }); return; }   // antes da fila (revisão, 14)
      if (S.prob.aPreparar) { K.toast('Espera: a foto ainda está a preparar.', { ms: 2500 }); return; }
      var fotos = entDisponivel() ? (S.prob.fotos || []).slice() : [];
      // C2: antes da fila, as que cabem na linha agora (outra pode ter chegado entretanto); o servidor recusava o comando inteiro
      var cabe = cabeNaLinha(l);
      if (fotos.length > cabe) { S.prob.erroFoto = cabe ? 'Este material já tem ' + pl(P.LIMITES_ENT.fotosLinha - cabe, 'foto', 'fotos') + ' por arquivar: só cabe mais ' + cabe + '. Tira uma.' : MSG_LINHA_CHEIA; K.toast(S.prob.erroFoto, { ms: 4000 }); redesenharFolha(); return; }
      S.prob = null; K.fecharFolha(); comando(p, 'problema', c, P.nomeProblema(c.tipo) + ' · ' + l.texto + (fotos.length ? ' · ' + pl(fotos.length, 'foto', 'fotos') : ''), { fotos: fotos });
    }
    function pePedido(pe, p) {
      // a escrever um problema (2.ª revisão, 8): o pé fica só com uma frase curta, para a caixa caber acima do teclado
      if (!p.porEnviar && S.prob) {
        var lp = (p.linhas || []).filter(function (x) { return x.n === S.prob.n; })[0];
        if (lp) {
          var g = botao('pri', 'Guardar o problema', function () { guardarProblema(p, lp); }, 'ok'); g.id = 'b-pm-prob'; g.setAttribute('aria-disabled', S.prob.tipo ? 'false' : 'true'); pe.appendChild(g);
          var fe = link('Cancelar', null, function () { S.prob = null; redesenharFolha(); }); fe.id = 'b-pm-prob-fechar'; pe.appendChild(fe);
          return;
        }
      }
      if (p.porEnviar) { pe.appendChild(el('p', 'mv-folha-txt mv-folha-txt-0', K.online() ? 'A enviar: as acções voltam quando o servidor responder.' : 'Por enviar: segue quando houver rede. As acções voltam depois.')); return; }
      var ac = (p.linhas || []).filter(function (l) { return pode(l, 'aceitar'); }), rc = (p.linhas || []).filter(function (l) { return pode(l, 'recebi') && !l.problema; });
      if (ac.length) { var a = botao('pri', ac.length > 1 ? 'Aceitar tudo (' + ac.length + ')' : 'Aceitar ' + ac[0].texto, function () { K.fecharFolha(); comando(p, 'aceitar', { linhas: ac.map(function (l) { return l.n; }) }, ac.length > 1 ? pl(ac.length, 'material aceite', 'materiais aceites') : 'Aceite · ' + ac[0].texto); }, 'ok'); a.id = 'b-pm-aceitar'; pe.appendChild(a); }
      else if (rc.length) { var r = botao('pri', 'Recebi tudo o que chegou (' + rc.length + ')', function () { if (entDisponivel()) { abrirGuia(p, rc); return; } K.fecharFolha(); comando(p, 'recebi', { linhas: rc.map(function (l) { return l.n; }) }, pl(rc.length, 'material recebido', 'materiais recebidos')); }, 'ok'); r.id = 'b-pm-recebi'; pe.appendChild(r); }
      var txt = ac.length ? '✕ numa linha pede o motivo. O Diretor de Obra vê o pedido, mas não decide.'
        : (rc.length ? 'Desfazer durante 5 s; depois, no próprio pedido.' : ((p.linhas || []).some(function (l) { return l.estado === 'ACEITE'; }) ? '«A caminho», a data e de onde vem marca-os a Gestão de Projeto, no computador.' : (P.aberto(p) ? 'À espera da decisão da Gestão de Projeto.' : 'Fechado.')));
      pe.appendChild(el('small', 'mv-folha-txt mv-folha-txt-0', txt));
    }
    /** Recusar (uma linha pedida) ou cancelar (uma aceite ou a caminho que não vem; revisão de 24 nov): o motivo em frases de um
        toque (o do protótipo) e, opcional, mais alguma coisa. O motivo é obrigatório nos dois. */
    function folhaMotivo(p, l, accao) {
      var canc = accao === 'cancelar', esc = { m: '', extra: '' };
      var pe = function (box) {
        var b = botao('neg', canc ? 'Cancelar a linha' : 'Recusar', function () {
          var outro = esc.m === 'Outro…', m = (outro ? String(esc.extra || '').trim() : esc.m + (String(esc.extra || '').trim() ? '. ' + String(esc.extra).trim() : '')).slice(0, P.LIMITES.motivo);
          if (!m) { K.toast(outro ? 'Escreve o motivo.' : 'Escolhe o motivo.', { ms: 2500 }); return; }
          var pg = P.avisoPerigoso('O motivo', m); if (pg) { K.toast(pg, { ms: 4000 }); return; }   // antes da fila (revisão, 14)
          K.fecharFolha(); comando(p, accao, { linhas: [l.n], motivo: m }, (canc ? 'Cancelado · ' : 'Recusado · ') + l.texto);
        }); b.id = canc ? 'b-pm-cancelar' : 'b-pm-recusar';
        var c = botao('ghost', canc ? 'Voltar' : 'Cancelar', function () { K.fecharFolha(); });
        var w = el('div', 'mv-btns'); w.appendChild(b); w.appendChild(c); box.appendChild(w);
      };
      var quem = p.autor && !p.autor.eu ? P.primeiro(p.autor.nome) + ' vê o motivo no pedido dele.' : 'Quem pediu vê o motivo no pedido.';
      K.folha({ titulo: (canc ? 'Cancelar «' : 'Recusar «') + l.texto + ' · ' + P.qtdUn(l) + '»?', sub: canc ? 'Para o que não vem. ' + quem + ' Reabre-se depois, se vier.' : quem, corpo: function (cc) {
        cc.appendChild(el('p', 'mv-lh', 'Porquê'));
        var ch = el('div', 'mv-chips'); ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'O motivo');
        (canc ? P.MOTIVOS_CANCELA : P.MOTIVOS_RECUSA).concat(['Outro…']).forEach(function (m, i) { var b = bt('mv-chip', m); b.setAttribute('aria-pressed', 'false'); b.setAttribute('data-k', 'mot-' + i); b.addEventListener('click', function () { esc.m = m; Array.prototype.forEach.call(ch.children, function (y) { y.setAttribute('aria-pressed', String(y === b)); }); }); ch.appendChild(b); });
        cc.appendChild(ch);
        cc.appendChild(el('p', 'mv-lh', 'Mais alguma coisa? · Opcional'));
        var inp = el('input', 'mv-in'); inp.type = 'text'; inp.id = 'c-pm-motivo'; inp.maxLength = P.LIMITES.motivo; inp.placeholder = 'Ex.: pede ao Rui, no contentor';
        inp.addEventListener('input', function () { esc.extra = inp.value; }); cc.appendChild(inp);
      }, pe: pe });
    }
    /** Corrigir uma linha ainda pedida: o material, a quantidade e a unidade (só o que mudou segue). */
    function folhaCorrigir(p, l) {
      var e = { texto: l.texto, qtd: P.textoQtd(l.quantidade), unidade: l.unidade };
      K.folha({ titulo: 'Corrigir o material', sub: P.cabecalho(p, hoje()).t, corpo: function (cc) {
        var t = el('input', 'mv-in'); t.type = 'text'; t.id = 'c-pm-corr-t'; t.value = e.texto; t.maxLength = P.LIMITES.texto; t.setAttribute('aria-label', 'O material'); t.addEventListener('input', function () { e.texto = t.value; }); cc.appendChild(t);
        var q = el('input', 'mv-in pm-qin'); q.type = 'text'; q.inputMode = 'decimal'; q.id = 'c-pm-corr-q'; q.value = e.qtd; q.setAttribute('aria-label', 'A quantidade'); q.addEventListener('input', function () { e.qtd = q.value; }); cc.appendChild(q);
        cc.appendChild(chipsUnidade(e.unidade, function (u) { e.unidade = u; }));
      }, pe: function (box) {
        var b = botao('pri', 'Guardar', function () {
          var c = { n: l.n }, txt = String(e.texto || '').trim().replace(/\s+/g, ' '), qn = P.lerQtd(e.qtd);
          if (!txt) { K.toast('Escreve o material.', { ms: 2500 }); return; }
          if (qn === null) { K.toast('A quantidade não é um número.', { ms: 2500 }); return; }
          var pg = P.avisoPerigoso('O material', txt); if (pg) { K.toast(pg, { ms: 4000 }); return; }   // antes da fila (revisão, 14)
          if (txt !== l.texto) c.texto = txt; if (qn !== Number(l.quantidade)) c.quantidade = qn; if (e.unidade !== l.unidade) c.unidade = e.unidade;
          K.fecharFolha(); if (Object.keys(c).length === 1) return;
          comando(p, 'linha-editar', c, 'Corrigido · ' + txt);
        }); b.id = 'b-pm-corr'; box.appendChild(b);
      } });
    }
    function chipsUnidade(atual, aoEscolher) {
      var ch = el('div', 'mv-chips'); ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'A unidade');
      P.UNIDADES.forEach(function (u) { var b = bt('mv-chip', P.unidade(u)); b.setAttribute('aria-pressed', String(u === atual)); b.setAttribute('data-k', 'un-' + u); b.addEventListener('click', function () { aoEscolher(u); Array.prototype.forEach.call(ch.children, function (y) { y.setAttribute('aria-pressed', String(y === b)); }); }); ch.appendChild(b); });
      return ch;
    }

    // ── Os comandos: um item na fila da conta; com Desfazer, só segue depois de o aviso acabar ──
    function base(p) { var x = lista(p.obraId); return x ? (x.data.pedidos || []).filter(function (y) { return y.id === p.id; })[0] || p : p; }
    function itemDe(p, accao, campos, o) { var s = K.sessao(); return P.itemComando(Object.assign({ accao: accao, pm: base(p), campos: campos, contaId: K.contaId(), contaNome: s && s.nome, novoId: K.novoId }, o || {})); }
    async function porNaFila(item) { K.porNaFila(item); await K.guardarItem(item); }
    function tirarDaFila(item) { K.tirarDaFila(item); K.apagarItem(item.id); }
    /** o (entrega 2): { fotos } no `problema` (as fotos da linha). */
    function comando(p, accao, campos, texto, o) {
      var it = itemDe(p, accao, campos, Object.assign({ adiarMs: ADIAR }, o || {}));
      porNaFila(it); redesenharLista(); K.redesenharHoje();
      comDesfazer(it, texto + (K.online() ? '' : ' · segue quando houver rede'));
    }
    /** O aviso com Desfazer (5 s): o comando só segue depois de ele acabar. */
    function comDesfazer(it, texto) {
      K.toast(texto, { ms: ADIAR,
        desfazer: function () { tirarDaFila(it); redesenharLista(); redesenharEnt(); K.redesenharHoje(); },
        aoFim: function () { if (K.fila().indexOf(it) < 0) return; it.adiadoAte = ''; K.guardarItem(it); K.soltarConflitos([it]); K.drenar(false); } });
    }

    // ══ Entrega 2 (9 dez 2026): a Entrega em obra com a foto da guia (desenho validado na direcção B:
    //    docs/prototipos/DOEX-Movel-Material-Entrega2-Prototipo.html; contrato: Movel-Material-Desenho.md, 12.14 e 12.15). Só
    //    com `entregas` nas funcionalidades (o servidor tem a Edge e o SQL); sem ela, o «Recebi» é o de antes. A guia nasce
    //    SÓ pelo «Recebi» de um pedido. A imagem da guia só a vê quem a tirou (`ver`); as outras contas lêem que existe. ══
    function entDisponivel() { return disponivel() && K.tem('entregas') && !S.semEnt; }
    /** A Entrega sem pedido (10 dez 2026): só com `entregas-livres` (o servidor tem o SQL de 10 dez e a Edge). Regista quem recebe
        ou pede material na obra (escrita e ver); quem não, recebe a LEITURA recusada (SEM_PAPEL ver, OBRA_INVALIDA), que se guarda
        por obra nesta abertura (S.semLivre). Sem leitura (sem rede), oferece-se e o servidor decide. */
    function entLivreDisponivel(ob) {
      if (!ob || !entDisponivel() || !K.tem('entregas-livres')) return false;   // sem obra (conta sem obras) não se oferece
      if (S.semLivre && S.semLivre[ob]) return false;
      var x = P.entregasDe(K.cache(), ob);
      return !(x && x.data && x.data.podeRegistarLivre === false);
    }
    function depsEnt() {
      var dp = K.deps(), conta = K.contaId();
      dp.aoGravado = function (item, data) {
        if (K.contaId() !== conta) return;
        if (data.registo) P.entPorRegisto(K.cache(), data.registo);
        (data.pedidos || []).forEach(function (x) { if (x && x.id && x.obraId) P.porRegisto(K.cache(), x); });   // as linhas recebidas, já com a guia
        K.gravarCache();
      };
      return dp;
    }
    async function lerEnt(ob) {
      if (!ob || !entDisponivel() || !K.A.sessaoValida() || !K.online()) return false;
      var conta = K.contaId(); S.lendoEnt = true;
      try {
        var r = await P.lerEntregas(depsEnt(), ob);
        if (K.contaId() !== conta) return false;
        if (r.ok) { P.guardarEntregas(K.cache(), ob, r.data); K.gravarCache(); if (S.semLivre) delete S.semLivre[ob]; if (ob === S.obra) S.erroEnt = ''; return true; }
        if (r.code === 'SEM_PAPEL' || r.code === 'OBRA_INVALIDA') { (S.semLivre = S.semLivre || {})[ob] = true; }   // esta conta não vê os pedidos desta obra
        if (r.code === 'ENTREGAS_POR_INSTALAR' || r.code === 'CONTA_EXTERNA' || r.code === 'TOKEN_DE_AMBITO') { S.semEnt = true; return false; }   // a guia sai nesta abertura; o «Recebi» volta ao de antes
        if (K.talvezLogin(D.mensagemDiario(r))) return false;
        if (ob === S.obra) S.erroEnt = r.rede ? '' : P.mensagemEnt(r).texto;   // o erro de outra obra (a escolha da guia) não vai para esta lista
        return false;
      } finally { S.lendoEnt = false; redesenharLista(); redesenharEnt(); if (S.guia && S.guia.f.obraId === ob) redesenharGuia(); }   // chegam os fornecedores e os transportes
    }
    function entregas(ob) { var o2 = ob || S.obra, x = P.entregasDe(K.cache(), o2); return P.comPendentesEnt(x ? (x.data.entregas || []) : [], minhaFila(), o2, hoje(), eu()); }
    function entDe(id, ob) { return entregas(ob).filter(function (e) { return e.id === id; })[0] || null; }
    function sugestoesObra(ob) { var x = P.entregasDe(K.cache(), ob); return x && x.data.sugestoes ? x.data.sugestoes.fornecedores || [] : []; }

    // ── As imagens: as deste telemóvel (os bytes ainda na fila) já; as do servidor a pedido (URL de 60 s), em memória ──
    function urlBlob(b) {
      if (!b) return '';
      if (!S.blobUrls) S.blobUrls = typeof Map === 'function' ? new Map() : null;
      var u = S.blobUrls ? S.blobUrls.get(b) : '';
      if (!u && typeof URL !== 'undefined' && URL.createObjectURL) { try { u = URL.createObjectURL(b); } catch (e) { u = ''; } if (u && S.blobUrls) S.blobUrls.set(b, u); }
      return u || '';
    }
    function blobLocal(id, n) { var b = null; K.fila().forEach(function (q) { if (q.contaId === K.contaId() && q.registoId === id && q.resposta && (q.tipo === 'ent' || q.tipo === 'pm')) (q.fotos || []).forEach(function (f) { if (f.n === n && f.blob) b = f.blob; }); }); return b; }
    /** → o URL da imagem, 'arquivada' (410: memoriza-se, já está nos documentos da obra), 'falhou' (o servidor recusou ou a
        leitura falhou: não se repete durante um minuto, a cada redesenho) ou '' (sem rede). O molde de trabalhos-ecra.js. */
    var MS_NAO_REPETIR = 60000;
    async function urlServidor(entidade, id, n) {
      var k = entidade + '|' + id + '|' + n; if (S.urls[k]) return S.urls[k];
      if (!S.falhas) S.falhas = {};
      if (S.falhas[k] && Date.now() - S.falhas[k] < MS_NAO_REPETIR) return 'falhou';
      if (!S.pedidosUrl[k]) S.pedidosUrl[k] = (async function () {
        if (!K.online() || !K.A.sessaoValida()) return '';
        var falha = function () { S.falhas[k] = Date.now(); return 'falhou'; };
        var r = await P.urlFotoEnt(deps(), entidade, id, n);
        if (!r.ok) { if (r.status === 410) { S.urls[k] = 'arquivada'; return 'arquivada'; } return r.rede ? '' : falha(); }
        try { var res = await fetch(r.data.url); if (!res.ok) return falha(); var u = urlBlob(await res.blob()); if (u) S.urls[k] = u; return u || falha(); } catch (e) { return K.online() ? falha() : ''; }
      }());
      try { return await S.pedidosUrl[k]; } finally { delete S.pedidosUrl[k]; }
    }
    /** Põe a imagem de uma foto num <img>: a local já, a do servidor quando chegar (nunca a de quem não a pode ver). Sem imagem,
        `caixa` (a célula da foto, a página grande) diz porquê, com as frases dos trabalhos (revisão de 9 dez 2026, P2). */
    function imagem(img, entidade, id, f, caixa) {
      var u = urlBlob(f._blob || (f.n > 0 ? blobLocal(id, f.n) : null));
      if (u) { img.src = u; return; }
      img.hidden = true;
      var ph = null, diz = function (t) { if (!caixa) return; if (!ph) { ph = el('span', 'mv-tf-foto'); caixa.insertBefore(ph, img.nextSibling); } ph.textContent = t; };
      var porque = function (x) { return x === 'arquivada' ? 'Nos documentos da obra' : (K.online() ? 'Não consegui ler a foto' : 'A foto vê-se com rede'); };
      if (f.ver === false) { diz('A imagem lê-se no computador'); return; }
      if (f.estado === 'arquivada') { diz('Nos documentos da obra'); return; }
      if (!(f.n > 0) || f.estado === 'por-enviar') { diz(f.local ? 'Por enviar' : 'Por enviar noutro telemóvel'); return; }
      var k = entidade + '|' + id + '|' + f.n, m = S.urls[k];
      if (m === 'arquivada') { diz(porque(m)); return; }
      if (m) { img.src = m; img.hidden = false; return; }
      if (!K.online() || !K.A.sessaoValida()) { diz(porque('')); return; }
      diz('A carregar a foto…');
      urlServidor(entidade, id, f.n).then(function (x) {
        if (x && x !== 'arquivada' && x !== 'falhou') { img.src = x; img.hidden = false; if (ph && ph.parentNode) ph.parentNode.removeChild(ph); }
        else diz(porque(x));
      });
    }
    function botaoAdd(cls, nomeIc, txt, rot, input, alvo, id, prep) {
      var b = bt('mv-add' + (cls ? ' ' + cls : '')); b.appendChild(ic(nomeIc)); b.appendChild(el('span', null, txt)); if (rot) b.setAttribute('aria-label', rot); if (id) b.id = id;
      b.disabled = (prep || 0) > 0; b.addEventListener('click', function () { S.alvo = alvo; var i = $(input); if (i) i.click(); });
      return b;
    }
    /** As fotos ainda por gravar (a guia aberta, o problema da linha): a miniatura, o ✕ e «Página k». */
    function grelhaLocal(lista, prep, max, rotulo, tirar, add) {
      var g = el('div', 'mv-fotos');
      lista.forEach(function (x, i) {
        var cel = el('div', 'mv-foto'), img = el('img'); img.alt = (rotulo || 'Foto') + ' ' + (i + 1); var u = urlBlob(x.blob); if (u) img.src = u; cel.appendChild(img);
        var xb = bt('mv-foto-x'); xb.setAttribute('aria-label', 'Tirar ' + (rotulo ? 'a página ' : 'a foto ') + (i + 1)); xb.setAttribute('data-k', 'fx-' + (rotulo ? 'p' : 'f') + (i + 1)); var sp = el('span'); sp.appendChild(ic('x')); xb.appendChild(sp);
        xb.addEventListener('click', function () { tirar(i); }); cel.appendChild(xb);
        if (rotulo) cel.appendChild(el('span', 'mv-foto-rot', rotulo + ' ' + (i + 1)));
        g.appendChild(cel);
      });
      for (var k = 0; k < prep; k++) { var pp = el('div', 'mv-foto prep'); pp.setAttribute('role', 'status'); pp.appendChild(el('span', 'pulsa', 'A preparar…')); var pb = el('div', 'mv-pb'); pb.appendChild(el('i')); pp.appendChild(pb); g.appendChild(pp); }
      if (lista.length + prep < max && add) g.appendChild(add);
      return g;
    }
    /** As fotos já gravadas de uma linha (MAT): a imagem e o ✕ só quando o servidor o dá. */
    function grelhaServidor(fs, entidade, id, tirar) {
      var g = el('div', 'mv-fotos');
      fs.forEach(function (f, i) {
        var cel = el('div', 'mv-foto'), img = el('img'); img.alt = 'Foto ' + (i + 1) + ' do problema'; cel.appendChild(img); imagem(img, entidade, id, f, cel);
        if (tirar && pode(f, 'tirar')) { var xb = bt('mv-foto-x'); xb.setAttribute('aria-label', 'Tirar a foto ' + (i + 1)); xb.setAttribute('data-k', 'fxs-' + f.n); var sp = el('span'); sp.appendChild(ic('x')); xb.appendChild(sp); xb.addEventListener('click', function () { tirar(f); }); cel.appendChild(xb); }
        if (f.estado === 'por-enviar' && !cel.querySelector('.mv-tf-foto')) cel.appendChild(el('span', 'mv-foto-rot', 'Por enviar'));   // sem imagem, a frase já o diz
        g.appendChild(cel);
      });
      return g;
    }
    function erroFoto(box, f) { if (!f || !f.erroFoto) return; var ef = el('p', 'mv-erro'); ef.setAttribute('role', 'alert'); ef.appendChild(ic('alerta')); ef.appendChild(el('span', null, f.erroFoto)); box.appendChild(ef); }
    /** A câmara (ou a galeria) devolveu fotos: vão para onde a pessoa tocou (S.alvo). Comprimidas uma a uma, como nos trabalhos. */
    async function juntarFotos(lista) {
      var files = Array.prototype.slice.call(lista || []), alvo = S.alvo; if (!files.length || !alvo) return;
      if (alvo === 'juntar') { await juntarPaginas(files); return; }
      var dono = alvo === 'linha' ? S.prob : (S.guia ? S.guia.f : null); if (!dono || dono.aPreparar) return;
      var arr = alvo === 'guia' ? 'paginas' : (alvo === 'prob' ? 'problemas' : 'fotos'), max = alvo === 'guia' ? P.LIMITES_ENT.guias : (alvo === 'prob' ? P.LIMITES_ENT.problemas : (typeof dono.cabe === 'number' ? dono.cabe : P.LIMITES_ENT.fotosLinha));
      if (!dono[arr]) dono[arr] = [];
      dono.erroFoto = '';
      var cabem = Math.max(0, max - dono[arr].length);
      if (files.length > cabem) dono.erroFoto = alvo === 'guia' ? 'No máximo ' + max + ' páginas por guia.' : (alvo === 'linha' && max < P.LIMITES_ENT.fotosLinha ? (max ? 'Este material já tem ' + pl(P.LIMITES_ENT.fotosLinha - max, 'foto', 'fotos') + ' por arquivar: só cabe mais ' + max + '.' : MSG_LINHA_CHEIA) : 'No máximo ' + max + ' fotos.');
      files = files.slice(0, cabem);
      var vivo = function () { return alvo === 'linha' ? S.prob === dono : !!(S.guia && S.guia.f === dono); };
      var re = function () { if (!vivo()) return; if (alvo === 'linha') redesenharFolha(); else redesenharGuia(); };
      dono.aPreparar = files.length; re();
      try {
        for (var i = 0; i < files.length; i++) {
          try { var x = await K.A.comprimir(files[i]); if (!vivo()) break; dono[arr].push(x); } catch (e) { dono.erroFoto = (e && e.message) || 'Não consegui abrir esta foto.'; }
          dono.aPreparar = files.length - i - 1; re();
        }
      } finally { dono.aPreparar = 0; re(); }
    }

    // ── A folha da guia («Recebi» com a foto da guia) ──
    function abrirGuia(p, ls) {
      if (!p || !(ls || []).length) return;
      if (trabalhoProb(S.prob)) {   // C1: a guia por cima de um problema com fotos por guardar deitava-as fora sem dizer
        var lp = linhaDoProb(), id = S.sel;
        perguntarSair({ titulo: 'Deixar o problema por guardar?', texto: 'As fotos do problema' + (lp ? ' de «' + lp.texto + '»' : '') + ' ainda não foram guardadas: saem se abrires a guia.', botao: 'Abrir a guia', voltar: 'Voltar ao problema',
          sair: function () { S.prob = null; abrirGuia(p, ls); }, ficar: function () { abrirPedido(id, null, true); } });
        return;
      }
      var f = P.formGuia({ obraId: p.obraId, linhas: ls.map(function (l) { return { pmId: p.id, n: l.n, texto: l.texto, quantidade: l.quantidade, unidade: l.unidade }; }) });
      S.guia = { f: f, p: p, ls: ls }; S.prob = null;
      lerEnt(p.obraId);   // as sugestões de fornecedor e os transportes por chegar (22 dez: sempre, para não oferecer um que já chegou)
      mostrarGuia();
    }
    /** A Entrega sem pedido (10 dez 2026): a mesma folha da guia, sem linhas. Entra pelo «+» e pelo «Registar entrega» do Material. */
    /** fixa (o ecrã Material): a obra vem da lista e não se troca; pelo «+» troca-se na própria folha (10 dez, decisão do Pedro). */
    function abrirGuiaLivre(ob, fixa) {
      if (!ob || !entLivreDisponivel(ob)) return;
      var f = P.formGuia({ obraId: ob, livre: true }); f.obraFixa = !!fixa;
      S.guia = { f: f, p: null, ls: [] }; S.prob = null;
      lerEnt(ob);   // idem
      mostrarGuia();
    }
    function tituloGuia(f) { return f.livre ? 'Entrega em obra' : 'A guia desta entrega'; }
    function subGuia(f) { return f.livre ? '' : P.subGuia(f.receber, !f.paginas.length); }   // sem pedido, a obra vai no corpo (com «Mudar»)
    /** A obra da Entrega sem pedido: o botão do formulário do pedido (mv-obra), com «Mudar» quando há mais de uma e não vem fixada. */
    function obraGuia(cc, f) {
      var o = K.obraDe(f.obraId), muda = !f.obraFixa && K.obrasReg('ent').length > 1;
      var bo = bt('mv-obra'); bo.id = 'c-ent-obra'; bo.setAttribute('data-k', 'obra');
      var oi = el('span', 'mv-obra-ic'); oi.appendChild(ic('obra')); bo.appendChild(oi);
      var tt = el('span', 'mv-obra-t'), oc = el('span', 'mv-obra-cod'); if (o && o.codigo) oc.appendChild(el('code', null, o.codigo)); tt.appendChild(oc); tt.appendChild(el('span', 'mv-obra-n', o ? o.nome : f.obraId));
      bo.appendChild(tt); bo.appendChild(el('span', 'mv-obra-acc', muda ? 'Mudar' : ''));
      if (muda) { bo.setAttribute('aria-label', 'Obra: ' + (o ? o.nome : '') + '. Mudar'); bo.addEventListener('click', folhaObraGuia); } else bo.disabled = true;
      cc.appendChild(bo);
    }
    /** «Escolher a obra» na mesma folha; fechar sem escolher volta à guia com tudo o que lá estava. Antes de aceitar uma obra ainda
        não lida, lê-se (com rede): se o servidor recusa a leitura, esta conta não regista ali e diz-se porquê; sem rede, escolhe-se
        e o servidor decide. */
    function folhaObraGuia() {
      var g = S.guia; if (!g) return;
      var d = K.folha({ titulo: 'Escolher a obra', alta: K.obrasReg('ent').length > 6, segura: function () { mostrarGuia(); return true; }, corpo: function (cc) {
        K.obrasReg('ent').forEach(function (o) {
          var b = bt('mv-lo'); b.setAttribute('aria-pressed', String(o.id === g.f.obraId)); b.setAttribute('data-obra', o.id); junta(b, el('code', null, o.codigo || ''), el('span', 'mv-lo-n', o.nome), ic('ok'));
          b.addEventListener('click', async function () {
            if (o.id !== g.f.obraId) {
              if (!P.entregasDe(K.cache(), o.id) && K.online() && !(S.semLivre && S.semLivre[o.id])) {
                b.setAttribute('aria-busy', 'true'); await lerEnt(o.id); b.removeAttribute('aria-busy');
                if (S.guia !== g) return;   // a guia fechou entretanto
              }
              if (!entLivreDisponivel(o.id)) { K.toast('Nesta obra não registas entregas sem pedido.', { ms: 3500 }); return; }
              g.f.obraId = o.id;
            }
            mostrarGuia();
          });
          cc.appendChild(b);
        });
      } });
      if (d) d.setAttribute('data-dono', 'ent-guia-obra');
    }
    /** A folha da guia (S.guia): ao abrir e ao voltar da pergunta «Sair sem registar?», com o que já lá estava. */
    function mostrarGuia() {
      var g = S.guia; if (!g) return;
      var d = K.folha({ b: true, alta: true, titulo: tituloGuia(g.f), sub: subGuia(g.f), corpo: corpoGuia, pe: peGuia, segura: function () {
        var perde = S.guia && trabalhoGuia(S.guia.f); if (!perde) return false;   // C1: sem nada por perder, fecha
        perguntarSair({ titulo: 'Sair sem registar a entrega?', texto: 'Se saíres, perde-se o que tens nesta guia: ' + perde + '.', botao: 'Sair sem registar', voltar: 'Continuar a guia',
          sair: function () { S.guia = null; K.fecharFolha(); }, ficar: mostrarGuia });
        return true;
      } });
      if (d) d.setAttribute('data-dono', 'ent-guia');
    }
    function guiaAberta() { var d = $('folha-casca'); return !!(d && d.open && d.getAttribute('data-dono') === 'ent-guia' && S.guia); }
    function redesenharGuia() {
      if (!guiaAberta()) return;
      var c = $('fx-c'), v = $('fx-s'), ae = document.activeElement, k = ae && c.contains(ae) ? ae.getAttribute('data-k') : null, pos = ae && typeof ae.selectionStart === 'number' ? ae.selectionStart : null, top = c.scrollTop;
      if (v) { v.textContent = subGuia(S.guia.f); v.hidden = !v.textContent; }
      limpar(c); corpoGuia(c); c.scrollTop = top; desenharPeGuia();
      if (k) { var y = c.querySelector('[data-k="' + k + '"]'); if (y) { try { y.focus({ preventScroll: true }); } catch (e) { y.focus(); } if (pos != null && typeof y.setSelectionRange === 'function') try { y.setSelectionRange(pos, pos); } catch (e) { /* nada */ } } }
    }
    function desenharPeGuia() { if (!guiaAberta()) return; var pe = $('fx-p'); limpar(pe); peGuia(pe); }
    function campoTexto(id, k, rot, valor, max, ph, aoMudar) {
      var lb = el('label', 'mv-lh', rot); lb.htmlFor = id;
      var i = el('input', 'mv-in'); i.type = 'text'; i.id = id; i.setAttribute('data-k', k); i.value = valor || ''; i.maxLength = max; i.placeholder = ph; i.setAttribute('autocapitalize', 'words');
      i.addEventListener('input', function () { aoMudar(i.value); desenharPeGuia(); });
      return [lb, i];
    }
    function corpoGuia(cc) {
      var g = S.guia; if (!g) return;
      var f = g.f, n = f.paginas.length, prep = f.aPreparar || 0, L = P.LIMITES_ENT;
      if (f.livre) obraGuia(cc, f);
      if (!n && !prep) {
        var vz = el('div', 'mv-fotos-vazio');
        vz.appendChild(botaoAdd('cam', 'cam', 'Fotografar a guia', '', 'm-cam', 'guia', 'b-ent-cam'));
        vz.appendChild(botaoAdd('gal', 'gal', 'Galeria', 'Juntar a guia da galeria', 'm-gal', 'guia', 'b-ent-gal'));
        cc.appendChild(vz);
        cc.appendChild(el('p', 'mv-fotos-nota', '1 a ' + L.guias + ' páginas. A guia é obrigatória para registar a entrega.'));
      } else cc.appendChild(grelhaLocal(f.paginas, prep, L.guias, 'Página', function (i) { f.paginas.splice(i, 1); redesenharGuia(); }, botaoAdd('', 'mais', 'Página', 'Fotografar outra página', 'm-cam', 'guia', 'b-ent-pag', prep)));
      erroFoto(cc, f);
      transporteGuia(cc, f);
      // o fornecedor e o n.º: opcionais, fechados até se tocar (o que se escreveu fica à vista)
      var aberto = !!(f.mais || String(f.fornecedor || '').trim() || String(f.guia || '').trim());
      var lk = link(aberto ? 'Fornecedor e n.º da guia' : 'Fornecedor e n.º da guia · opcional', aberto ? 'menos' : 'mais', function () { f.mais = !aberto; redesenharGuia(); var y = $('c-ent-forn'); if (y && f.mais) y.focus(); });
      lk.id = 'b-ent-mais'; lk.setAttribute('aria-expanded', String(aberto)); cc.appendChild(lk);
      if (aberto) {
        campoTexto('c-ent-forn', 'forn', 'Fornecedor', f.fornecedor, L.fornecedor, 'Ex.: Vidralux', function (v) { f.fornecedor = v; }).forEach(function (x) { cc.appendChild(x); });
        var sug = P.sugestoesFornecedor(g.ls, sugestoesObra(f.obraId), f);
        if (sug.length) {
          var sc = el('div', 'mv-chips envolve'); sc.setAttribute('role', 'group'); sc.setAttribute('aria-label', 'Fornecedores desta obra');
          sug.forEach(function (s, i) { var b = bt('mv-chip sug', s); b.setAttribute('data-k', 'forn-' + i); b.addEventListener('click', function () { f.fornecedor = s; redesenharGuia(); }); sc.appendChild(b); });
          cc.appendChild(sc);
        }
        campoTexto('c-ent-guia', 'nguia', 'N.º da guia', f.guia, L.guia, 'Ex.: GR 2026/1182', function (v) { f.guia = v; }).forEach(function (x) { cc.appendChild(x); });
      }
      if (!n) return;
      // está tudo bem? (Sim, ou uma das quatro frases, a nota e até 2 fotos do problema; a entrega regista-se na mesma)
      cc.appendChild(el('p', 'mv-lh', 'Está tudo bem?'));
      var seg = el('div', 'mv-segm'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Está tudo bem?');
      [[true, 'Sim', 'ok-sim'], [false, 'Há um problema', 'ok-nao']].forEach(function (o) { var b = bt('', o[1]); b.setAttribute('aria-pressed', String((f.ok !== false) === o[0])); b.setAttribute('data-k', o[2]); b.addEventListener('click', function () { f.ok = o[0]; redesenharGuia(); }); seg.appendChild(b); });
      cc.appendChild(seg);
      if (f.ok !== false) return;
      var ch = el('div', 'mv-chips envolve'); ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'O problema');
      P.FRASES_ENT.forEach(function (fr) {
        var b = bt('mv-chip', fr[1]); b.setAttribute('aria-pressed', String(f.frases.indexOf(fr[0]) >= 0)); b.setAttribute('data-k', 'fr-' + fr[0]);
        b.addEventListener('click', function () { var i = f.frases.indexOf(fr[0]); if (i >= 0) f.frases.splice(i, 1); else f.frases.push(fr[0]); b.setAttribute('aria-pressed', String(i < 0)); desenharPeGuia(); });
        ch.appendChild(b);
      });
      cc.appendChild(ch);
      var ta = el('textarea', 'mv-campo curto'); ta.id = 'c-ent-nota'; ta.setAttribute('data-k', 'nota'); ta.value = f.nota || ''; ta.maxLength = L.nota; ta.placeholder = 'O que aconteceu (opcional)'; ta.setAttribute('aria-label', 'O que aconteceu (opcional)');
      ta.addEventListener('input', function () { f.nota = ta.value; desenharPeGuia(); });
      cc.appendChild(ta);
      cc.appendChild(el('p', 'mv-lh', 'Fotos do problema · até ' + L.problemas));
      cc.appendChild(grelhaLocal(f.problemas, 0, L.problemas, '', function (i) { f.problemas.splice(i, 1); redesenharGuia(); }, botaoAdd('cam', 'cam', 'Foto', 'Fotografar o problema', 'm-cam', 'prob', 'b-ent-prob-cam', prep)));
    }
    /** «Que transporte é?» (22 dez 2026): os que faltam chegar a esta obra, nenhum escolhido; tocar outra vez tira. */
    function transporteGuia(cc, f) {
      var l = P.transportesDe(K.cache(), f.obraId);
      var lidas = P.entregasDe(K.cache(), f.obraId), sabe = !!(lidas && Array.isArray(lidas.data.transportes));   // uma leitura sem a lista não tira a escolha
      if (f.ptId && f.ptObra !== f.obraId) f.ptId = '';   // mudou a obra
      else if (f.ptId && sabe && !l.some(function (t) { return t.id === f.ptId; })) { f.ptId = ''; K.toast((f.ptNome || 'Esse transporte') + ' já não está por chegar: a guia segue sem transporte', { ms: 5000 }); }
      if (f.ptId && !l.length) l = [{ id: f.ptId, numero: f.ptNome }];
      if (!l.length) return;
      cc.appendChild(el('p', 'mv-lh', 'Que transporte é? · opcional'));
      var c = el('div', 'mv-chips envolve'); c.id = 'c-ent-pt'; c.setAttribute('role', 'group'); c.setAttribute('aria-label', 'Que transporte é?');
      l.forEach(function (t, i) {
        var b = bt('mv-chip', P.textoTransporte(t)); b.setAttribute('data-k', 'pt-' + i); b.setAttribute('data-pt', t.id); b.setAttribute('aria-pressed', String(f.ptId === t.id));
        b.addEventListener('click', function () { f.ptId = f.ptId === t.id ? '' : t.id; f.ptObra = f.obraId; f.ptNome = t.numero || ''; redesenharGuia(); }); c.appendChild(b);
      });
      cc.appendChild(c);
    }
    function peGuia(pe) {
      var g = S.guia; if (!g) return;
      var f = g.f, fl = P.faltaGuia(f), w = el('div', 'mvb-pilha');
      var b = bt('mvb-btn pri', fl ? fl.texto : 'Registar entrega'); b.id = 'b-ent-registar'; b.setAttribute('aria-disabled', fl ? 'true' : 'false'); b.addEventListener('click', registarEnt); w.appendChild(b);
      if (!f.livre && !f.paginas.length && !f.aPreparar) { var s = bt('mvb-btn', 'Não há guia · só receber'); s.id = 'b-ent-sem'; s.addEventListener('click', semGuia); w.appendChild(s); }
      pe.appendChild(w);
    }
    /** «Não há guia · só receber»: o «recebi» da entrega 1, com Desfazer. */
    function semGuia() {
      var g = S.guia; if (!g) return;
      S.guia = null; K.fecharFolha();
      comando(g.p, 'recebi', { linhas: g.ls.map(function (l) { return l.n; }) }, g.ls.length > 1 ? pl(g.ls.length, 'material recebido', 'materiais recebidos') : 'Recebido · ' + g.ls[0].texto);
    }
    var aRegistar = false;
    async function registarEnt() {
      var g = S.guia; if (!g || aRegistar) return;
      var f = g.f, fl = P.faltaGuia(f);
      if (fl) {
        if (fl.espera) return;
        K.toast(fl.campo === 'paginas' ? (f.livre ? 'Fotografa a guia: é obrigatória.' : 'Fotografa a guia: é obrigatória. Sem guia, toca em «Não há guia · só receber».') : fl.texto + '.', { ms: 3500 });
        var y = $(fl.campo === 'paginas' ? 'b-ent-cam' : (fl.campo === 'fornecedor' ? 'c-ent-forn' : (fl.campo === 'guia' ? 'c-ent-guia' : (fl.campo === 'nota' ? 'c-ent-nota' : 'fr-FALTA')))); if (y && typeof y.focus === 'function') y.focus();
        return;
      }
      if (f.livre && !entLivreDisponivel(f.obraId)) { K.toast('Nesta obra não registas entregas sem pedido. Muda a obra.', { ms: 3500 }); return; }
      aRegistar = true;
      try {
        var s = K.sessao(), c = P.camposEnt(f), n = (c.receber || []).length;
        var it = P.itemEnt({ accao: 'criar', ent: { id: P.novoIdEnt(K.novoId), obraId: f.obraId }, obraId: f.obraId, campos: c, fotos: P.fotosGuia(f), recebeu: f.receber,
          contaId: K.contaId(), contaNome: s && s.nome, novoId: K.novoId, adiarMs: ADIAR, resumo: P.tituloEnt(c) });
        await porNaFila(it);
        S.guia = null; K.fecharFolha(); redesenharLista(); K.redesenharHoje();
        comDesfazer(it, K.online() ? 'Entrega registada' + (n ? ' · ' + pl(n, 'material recebido', 'materiais recebidos') : '') : 'Entrega guardada no telemóvel');
        if (!K.A.sessaoValida()) K.A.pedirLogin('Guardado no telemóvel · entra outra vez para seguir.');
      } finally { aRegistar = false; }
    }

    // ── A lista das entregas da obra (o segmento «Entregas») e a ficha de uma Entrega ──
    function quandoEnt(e) { var d = e.dia || T.diaDe(e.criadoEm) || hoje(); return (d === hoje() ? 'hoje' : D.textoDiaCurto(d)) + (e.criadoEm ? ' às ' + D.horaDe(e.criadoEm) : ''); }
    function desenharEntregas(v) {
      var xe = P.entregasDe(K.cache(), S.obra), le = entregas();
      if (S.erroEnt) { var fe = el('div', 'mv-faixa ama'); fe.setAttribute('role', 'status'); fe.appendChild(ic('alerta')); fe.appendChild(el('span', 'mv-faixa-t', S.erroEnt)); v.appendChild(fe); }
      if (!le.length) { v.appendChild(el('p', 'mv-nada', xe ? 'Nenhuma entrega registada nos últimos 30 dias.' : (S.lendoEnt || K.online() ? 'A ler as entregas desta obra…' : 'Ainda não tenho as entregas desta obra neste telemóvel: aparecem quando houver rede.'))); return; }
      var cx = el('section', 'mvb-cartao'); cx.setAttribute('aria-label', 'Entregas desta obra');
      le.forEach(function (e) {
        var w = P.palavraEnt(e), ps = P.paginasDe(e).length, rc = e.recebeu || [];
        var b = bt('mvb-linha'); b.setAttribute('data-k', 'ent-' + e.id); b.setAttribute('data-ent', e.id);
        var se = el('span', 'mvb-selo neu'); se.appendChild(ic('guia')); b.appendChild(se);
        var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, P.tituloEnt(e)));
        t.appendChild(el('small', null, quandoEnt(e) + ' · ' + pl(ps, 'página', 'páginas') + (rc.length ? ' · recebeu ' + (rc[0].texto || 'material') + (rc.length > 1 ? ' e mais ' + (rc.length - 1) : '') : ' · sem pedido')));
        b.appendChild(t); b.appendChild(el('span', 'mvb-estado ' + w.c, w.p));
        b.addEventListener('click', function () { abrirEnt(e.id); });
        cx.appendChild(b);
      });
      v.appendChild(cx);
      if (xe && xe.data.cortado) v.appendChild(el('p', 'mv-folha-txt', 'A mostrar ' + (xe.data.entregas || []).length + ' de ' + xe.data.total + '. As outras vêem-se no computador.'));
    }
    function abrirEnt(id, ob) {
      if (ob && ob !== S.obra) S.obra = ob;
      var e = entDe(id);
      if (!e) {
        // revisão de 9 dez 2026 (P5): lida a lista e sem ela, é a verdade (fora das 200 ou dos 30 dias); sem rede, aparece depois
        lerEnt(S.obra).then(function (lida) { if (entDe(id)) { abrirEnt(id); return; }
          K.toast(lida ? 'Esta entrega já não está na lista do telemóvel. Vê-a no computador.' : (K.online() ? 'Não consegui ler as entregas desta obra. Tenta daqui a nada.' : 'Esta entrega ainda não está neste telemóvel: aparece quando houver rede.'), { ms: 3500 }); });
        return;
      }
      S.ent = id; S.pag = 0;
      var d = K.folha({ b: true, alta: true, titulo: P.tituloEnt(e), sub: subEnt(e), corpo: function (cc) { corpoEnt(cc, e); }, pe: function (pe) { peEnt(pe, e); } });
      if (d) d.setAttribute('data-dono', 'ent:' + id);
    }
    function subEnt(e) { var o = K.obraDe(e.obraId), nome = (o && o.nome) || e.obraNome || ''; return (nome ? nome + ' · ' : '') + quandoEnt(e) + ' · ' + (e.autor && e.autor.eu ? 'registada por ti' : 'por ' + ((e.autor && e.autor.nome) || 'outra conta')); }
    function redesenharEnt() {
      var d = $('folha-casca'); if (!d || !d.open || !S.ent || d.getAttribute('data-dono') !== 'ent:' + S.ent) return;
      var e = entDe(S.ent), c = $('fx-c'), pe = $('fx-p'); if (!e || !c || !pe) return;
      $('fx-t').textContent = P.tituloEnt(e); var s = $('fx-s'); if (s) { s.textContent = subEnt(e); s.hidden = !s.textContent; }
      var top = c.scrollTop; limpar(c); corpoEnt(c, e); c.scrollTop = top; limpar(pe); peEnt(pe, e);
    }
    function corpoEnt(cc, e) {
      if (e.comErro) { var fe = el('p', 'mv-erro'); fe.setAttribute('role', 'alert'); fe.appendChild(ic('alerta')); fe.appendChild(el('span', null, e.comErro)); cc.appendChild(fe); }
      var ps = P.paginasDe(e), ve = ps.some(function (f) { return f.ver !== false; });
      if (ps.length && ve) {
        if (S.pag >= ps.length) S.pag = ps.length - 1;
        var f = ps[S.pag], gd = el('div', 'mvb-guia'), img = el('img'); img.alt = 'Página ' + (S.pag + 1) + ' da guia'; gd.appendChild(img); imagem(img, 'ENT', e.id, f, gd);
        gd.appendChild(el('span', 'mv-foto-rot', 'Página ' + (S.pag + 1) + ' de ' + ps.length)); cc.appendChild(gd);
        var tira = el('div', 'mvb-pags');
        if (ps.length > 1) ps.forEach(function (x, i) {
          var b = bt('mvb-pag'); b.setAttribute('aria-pressed', String(i === S.pag)); b.setAttribute('aria-label', 'Página ' + (i + 1)); b.setAttribute('data-k', 'pag-' + (i + 1));
          var im = el('img'); im.alt = ''; imagem(im, 'ENT', e.id, x); b.appendChild(im);
          b.addEventListener('click', function () { S.pag = i; redesenharEnt(); }); tira.appendChild(b);
        });
        if (pode(f, 'tirar')) { var tl = link('Tirar esta página', 'lixo', function () { tirarPagina(e, f); }); tl.id = 'b-ent-tirar'; tira.appendChild(tl); }
        if (tira.firstChild) cc.appendChild(tira);
      } else if (ps.length) {   // a guia de outra conta: sabe-se que existe, sem a imagem (pode trazer preços)
        var cx = el('div', 'mvb-cartao'), ln = el('div', 'mvb-linha'), se = el('span', 'mvb-selo neu'); se.appendChild(ic('guia')); ln.appendChild(se);
        var t = el('span', 'mvb-linha-t'); t.appendChild(el('b', null, 'Guia registada por ' + ((e.autor && e.autor.nome) || 'outra conta'))); t.appendChild(el('small', null, pl(ps.length, 'página', 'páginas') + ' · a imagem lê-se no computador'));
        ln.appendChild(t); cx.appendChild(ln); cc.appendChild(cx);
      }
      if (pode(e, 'foto-juntar') && ps.length < P.LIMITES_ENT.guias) { var jl = link('Juntar página', 'mais', function () { S.alvo = 'juntar'; var i = $('m-cam'); if (i) i.click(); }); jl.id = 'b-ent-juntar'; cc.appendChild(jl); }
      var cs = el('div', 'mvb-campos'), campo = function (r, v) { var d = el('div', 'mvb-campo'); d.appendChild(el('span', null, r)); d.appendChild(el('b', null, v)); cs.appendChild(d); };
      if (e.fornecedor) campo('Fornecedor', e.fornecedor);
      if (e.guia) campo('N.º da guia', e.guia);
      if (e.transporte && e.transporte.numero) campo('Transporte', e.transporte.numero);
      campo('Está tudo bem?', e.ok !== false ? 'Sim' : ((e.frases || []).map(P.nomeFraseEnt).join(' · ') || 'Há um problema') + (e.nota ? ': ' + e.nota : ''));
      var rc = e.recebeu || [];
      if (!rc.length) campo('Pedido', 'Sem pedido');   // 10 dez 2026: registada só com a guia
      if (rc.length) campo('Recebeu', rc.map(function (x) { return P.textoRecebeu(x) + (x.resultado && x.resultado !== 'recebido' ? ' (não ficou recebido: ' + (P.NAO_RECEBIDO[x.resultado] || 'já tinha mudado') + ')' : ''); }).join('; '));
      if (P.problemasDe(e).length) campo('Fotos do problema', String(P.problemasDe(e).length));
      if (e.autor && e.autor.eu && ps.length) campo('Envio', P.envioEnt(e).texto);
      cc.appendChild(cs);
      cc.appendChild(el('p', 'mv-fotos-nota', ve ? 'Uma página sai enquanto não estiver arquivada; depois, só o gestor de projeto ou o Diretor de Obra a retiram.' : 'Uma guia pode trazer preços: no telemóvel só a vê quem a tirou. Viste o material e não está bem? Usa «Há um problema» na linha.'));
    }
    function peEnt(pe, e) {
      var w = el('div', 'mvb-pilha');
      if (e.porEnviar) w.appendChild(el('p', 'mv-fotos-nota', e.comErro ? 'Não entrou: vê em «Por enviar».' : (K.online() ? 'A enviar: as acções voltam quando o servidor responder.' : 'Por enviar: segue quando houver rede.')));
      var b = bt('mvb-btn', 'Fechar'); b.id = 'b-ent-fechar'; b.addEventListener('click', function () { K.fecharFolha(); }); w.appendChild(b);
      pe.appendChild(w);
    }
    function baseEnt(e) { var x = P.entregasDe(K.cache(), e.obraId); return x ? (x.data.entregas || []).filter(function (y) { return y.id === e.id; })[0] || e : e; }
    function itemEntDe(e, accao, campos, o) { var s = K.sessao(); return P.itemEnt(Object.assign({ accao: accao, ent: baseEnt(e), campos: campos, contaId: K.contaId(), contaNome: s && s.nome, novoId: K.novoId, resumo: P.tituloEnt(e) }, o || {})); }
    /** «Tirar esta página» (só com o `tirar` do servidor: quem a tirou, antes de arquivada, nunca a última). Com Desfazer. Para
        trocar uma página, junta-se a nova primeiro e tira-se a errada depois de a nova chegar. */
    function tirarPagina(e, f) {
      // revisão de 9 dez 2026 (P5): o segundo toque enquanto a folha fecha (200 ms) dava outro comando para a mesma página
      if (minhaFila().some(function (q) { return q.tipo === 'ent' && q.accao === 'foto-tirar' && q.registoId === e.id && q.campos && q.campos.n === f.n; })) return;
      var it = itemEntDe(e, 'foto-tirar', { n: f.n }, { adiarMs: ADIAR });
      porNaFila(it); K.fecharFolha(); redesenharLista();
      comDesfazer(it, 'Página tirada · ' + P.tituloEnt(e) + (K.online() ? '' : ' · segue quando houver rede'));
    }
    /** «Juntar página» (só com o `foto-juntar` do servidor: quem registou, até 7 dias). Segue já, sem Desfazer (tira-se com o ✕). */
    async function juntarPaginas(files) {
      S.alvo = '';
      var e = entDe(S.ent); if (!e) return;
      var cabe = Math.max(0, P.LIMITES_ENT.guias - P.paginasDe(e).length), fotos = [];
      if (!cabe) { K.toast('Esta guia já tem ' + P.LIMITES_ENT.guias + ' páginas, o máximo.', { ms: 3500 }); return; }
      for (var i = 0; i < Math.min(files.length, cabe); i++) { try { fotos.push(await K.A.comprimir(files[i])); } catch (er) { K.toast((er && er.message) || 'Não consegui abrir esta foto.', { ms: 3500 }); } }
      if (!fotos.length) return;
      var it = itemEntDe(e, 'foto-juntar', {}, { fotos: fotos });
      await porNaFila(it); redesenharEnt(); redesenharLista();
      K.toast(pl(fotos.length, 'página junta', 'páginas juntas') + (K.online() ? '' : ' · segue quando houver rede'), { ms: 3000 });
      K.drenar(true);
    }

    // ── O formulário (v-pm-form) ──
    function abrirForm(ob, o) {
      o = o || {};
      if (!ob) { K.toast(K.semObraTxt()); return; }
      S.form = o.form || P.formNovo({ obraId: ob }); S.form.uid = K.novoId(); S.form.conta = K.contaId();
      if (!lista(ob) || K.online()) lerLista(ob);   // para quem vai e os «Pedidos antes nesta obra»
      K.abrir('v-pm-form', !!o.substituir, !!o.daFolha);
    }
    function desenharForm() {
      var v = $('v-pm-form'); if (!v || !S.form) return;
      var ae = document.activeElement, k = ae && v.contains(ae) ? ae.getAttribute('data-k') : null, pos = ae && typeof ae.selectionStart === 'number' ? ae.selectionStart : null;
      limpar(v);
      var f = S.form, o = K.obraDe(f.obraId), x = lista(f.obraId);
      // a obra (Mudar abre a lista das minhas obras)
      var so = el('section', 'mv-sec pri'), bo = bt('mv-obra' + (o ? '' : ' vazia')); bo.id = 'c-obra-pm'; bo.setAttribute('data-k', 'obra');
      var oi = el('span', 'mv-obra-ic'); oi.appendChild(ic('obra')); bo.appendChild(oi);
      var tt = el('span', 'mv-obra-t'); if (o) { var oc = el('span', 'mv-obra-cod'); if (o.codigo) oc.appendChild(el('code', null, o.codigo)); tt.appendChild(oc); tt.appendChild(el('span', 'mv-obra-n', o.nome)); } else tt.appendChild(el('span', 'mv-obra-n', 'Escolher a obra'));
      bo.appendChild(tt); var oa = el('span', 'mv-obra-acc', K.obrasReg('pm').length > 1 ? 'Mudar' : ''); bo.appendChild(oa);
      if (K.obrasReg('pm').length > 1) bo.addEventListener('click', folhaObraForm); else bo.disabled = true;
      so.appendChild(bo); v.appendChild(so);
      // o que precisas
      var cheias = f.linhas.filter(function (l) { return String(l.texto || '').trim(); }).length;
      var sm = K.seccao('O que precisas', pl(Math.max(cheias, 1), 'material', 'materiais'), 'h-pm-mat');
      f.linhas.forEach(function (l, i) {
        var bx = el('div', 'pm-lin'); bx.setAttribute('data-i', String(i));
        var t = el('input', 'mv-in' + (f.tentou && i === 0 && !cheias ? ' tentou' : '')); t.type = 'text'; t.id = 'c-pm-t-' + i; t.setAttribute('data-k', 't-' + i); t.value = l.texto; t.maxLength = P.LIMITES.texto; t.placeholder = 'Ex.: silicone estrutural preto'; t.setAttribute('aria-label', 'Material ' + (i + 1)); t.setAttribute('autocapitalize', 'sentences');
        t.addEventListener('input', function () { l.texto = t.value; t.classList.remove('tentou'); desenharBarraForm(); });
        bx.appendChild(t);
        var qd = el('div', 'pm-qtd'), st = el('span', 'pm-step');
        var menos = bt('pm-st'); menos.appendChild(ic('menos')); menos.setAttribute('aria-label', 'Menos'); menos.setAttribute('data-k', 'm-' + i);
        var q = el('input', 'pm-qin'); q.type = 'text'; q.inputMode = 'decimal'; q.id = 'c-pm-q-' + i; q.setAttribute('data-k', 'q-' + i); q.value = l.qtd; q.setAttribute('aria-label', 'Quantidade de ' + (l.texto || 'material ' + (i + 1)));
        var mais = bt('pm-st'); mais.appendChild(ic('mais')); mais.setAttribute('aria-label', 'Mais'); mais.setAttribute('data-k', 'p-' + i);
        menos.addEventListener('click', function () { l.qtd = P.passoQtd(l.qtd, -1); q.value = l.qtd; desenharBarraForm(); });
        mais.addEventListener('click', function () { l.qtd = P.passoQtd(l.qtd, 1); q.value = l.qtd; desenharBarraForm(); });
        q.addEventListener('input', function () { l.qtd = q.value; desenharBarraForm(); });
        st.appendChild(menos); st.appendChild(q); st.appendChild(mais); qd.appendChild(st);
        var un = bt('mv-chip pm-un', P.unidade(l.unidade) + ' ▾'); un.setAttribute('aria-pressed', 'true'); un.setAttribute('data-k', 'u-' + i); un.setAttribute('aria-label', 'Unidade: ' + P.unidade(l.unidade) + '. Mudar');
        un.addEventListener('click', function () { K.folha({ titulo: 'Unidade', sub: l.texto || 'Material ' + (i + 1), corpo: function (cc) { cc.appendChild(chipsUnidade(l.unidade, function (u) { l.unidade = u; K.fecharFolha(); desenharForm(); })); } }); });
        qd.appendChild(un);
        if (f.linhas.length > 1) { var xb = bt('mv-link pm-tira'); xb.appendChild(ic('x')); xb.setAttribute('aria-label', 'Tirar o material ' + (i + 1)); xb.setAttribute('data-k', 'x-' + i); xb.addEventListener('click', function () { f.linhas.splice(i, 1); desenharForm(); }); qd.appendChild(xb); }
        else qd.appendChild(el('small', null, 'ou escreve o número'));
        bx.appendChild(qd); sm.appendChild(bx);
      });
      if (f.linhas.length < P.LIMITES.linhas) { var ac = link('Acrescentar material', 'mais', function () { var u = f.linhas[f.linhas.length - 1]; f.linhas.push(P.linhaNova(u && u.unidade)); desenharForm(); var y = $('c-pm-t-' + (f.linhas.length - 1)); if (y) y.focus(); }); ac.id = 'b-pm-mais'; sm.appendChild(ac); }
      var sug = P.sugestoes(x && x.data.sugestoes, f);
      if (sug.length) {
        sm.appendChild(el('p', 'mv-lh', 'Pedidos antes na ' + ((o && o.codigo) || 'obra')));
        var sc = el('div', 'mv-chips pm-fila'); sc.setAttribute('role', 'group'); sc.setAttribute('aria-label', 'Pedidos antes nesta obra');
        sug.forEach(function (s, i) { var b = bt('mv-chip sug', '+ ' + s.texto); b.setAttribute('data-k', 'sug-' + i); b.addEventListener('click', function () { P.juntarSugestao(f, s); desenharForm(); }); sc.appendChild(b); });
        sm.appendChild(sc);
      }
      v.appendChild(sm);
      // preciso até
      var ops = P.opcoesPreciso(hoje()), sp = K.seccao('Preciso até', f.precisoAte ? D.textoDiaCurto(f.precisoAte) : 'Opcional', 'h-pm-ate'), pc = el('div', 'mv-chips pm-fila'); pc.setAttribute('role', 'group'); pc.setAttribute('aria-label', 'Preciso até');
      ops.forEach(function (op) {
        var b = bt('mv-chip', op[1]); b.setAttribute('aria-pressed', String(f.precisoOp === op[0])); b.setAttribute('data-k', 'ate-' + op[0]);
        b.addEventListener('click', function () { if (f.precisoOp === op[0]) { f.precisoOp = ''; f.precisoAte = null; } else { f.precisoOp = op[0]; f.precisoAte = op[2] || (f.precisoOp === 'escolher' ? f.precisoAte : null); } desenharForm(); });
        pc.appendChild(b);
      });
      sp.appendChild(pc);
      if (f.precisoOp === 'escolher') { var di = el('input', 'mv-in'); di.type = 'date'; di.id = 'c-pm-ate'; di.setAttribute('data-k', 'ate-dia'); di.min = hoje(); di.value = f.precisoAte || ''; di.setAttribute('aria-label', 'O dia'); di.addEventListener('change', function () { f.precisoAte = T.RE_DIA.test(di.value) ? di.value : null; desenharForm(); }); sp.appendChild(di); }
      v.appendChild(sp);
      // a nota
      var sn = el('section', 'mv-sec'), hn = el('div', 'mv-sec-h'), ln = el('label', 'mv-h2', 'Nota'); ln.htmlFor = 'c-pm-nota'; hn.appendChild(ln); hn.appendChild(el('span', 'mv-sec-m', 'Opcional')); sn.appendChild(hn);
      var ta = el('textarea', 'mv-campo curto'); ta.id = 'c-pm-nota'; ta.setAttribute('data-k', 'nota'); ta.value = f.nota; ta.maxLength = P.LIMITES.nota; ta.placeholder = 'Para quê, onde descarregar'; ta.addEventListener('input', function () { f.nota = ta.value; desenharBarraForm(); });
      sn.appendChild(ta); v.appendChild(sn);
      if (k) { var y = v.querySelector('[data-k="' + k + '"]'); if (y) { K.A.focar(y); if (pos != null && typeof y.setSelectionRange === 'function') try { y.setSelectionRange(pos, pos); } catch (e) { /* nada */ } } }
      desenharBarraForm();
    }
    function folhaObraForm() {
      var f = S.form;
      K.folha({ titulo: 'Escolher a obra', alta: K.obrasReg('pm').length > 6, corpo: function (cc) {
        K.obrasReg('pm').forEach(function (o) {
          var b = bt('mv-lo'); b.setAttribute('aria-pressed', String(o.id === f.obraId)); junta(b, el('code', null, o.codigo || ''), el('span', 'mv-lo-n', o.nome), ic('ok'));
          b.addEventListener('click', function () { K.fecharFolha(); if (o.id === f.obraId) return; f.obraId = o.id; if (!lista(o.id)) lerLista(o.id); desenharForm(); });
          cc.appendChild(b);
        });
      } });
    }
    function desenharBarraForm() {
      var box = $('barra-pm'); if (!box || !S.form) return;
      limpar(box);
      var f = S.form, x = lista(f.obraId), o = K.obraDe(f.obraId), fl = P.faltaForm(f, !!o), nota = el('p', 'mv-barra-nota'), pq = x ? x.data.paraQuem : undefined;
      if (K.semArmazem()) { nota.appendChild(ic('alerta')); nota.appendChild(el('span', null, 'Neste telemóvel não consigo guardar: não feches esta página')); nota.classList.add('falta'); }
      else if (fl && f.tentou) { nota.appendChild(ic('alerta')); nota.appendChild(el('span', null, fl.texto)); nota.classList.add('falta', 'tentou'); }
      else if (!K.online()) { nota.appendChild(ic('semrede')); nota.appendChild(el('span', null, 'Sem rede: fica guardado e segue sozinho')); }
      else if (pq !== undefined) nota.appendChild(el('span', null, P.textoParaQuem(pq, o && o.codigo)));
      if (nota.firstChild) box.appendChild(nota);
      var n = f.linhas.filter(function (l) { return String(l.texto || '').trim(); }).length;
      var b = bt('mv-btn pri', fl ? fl.texto : 'Pedir ' + pl(n, 'material', 'materiais') + (pq && pq.nome ? ' a ' + P.primeiro(pq.nome) : '')); b.id = 'b-pm';
      b.setAttribute('aria-disabled', fl ? 'true' : 'false'); b.addEventListener('click', pedir); box.appendChild(b);
      K.A.medirBarra();
    }
    var aPedir = false;
    async function pedir() {
      var f = S.form; if (!f || aPedir) return;
      var fl = P.faltaForm(f, !!K.obraDe(f.obraId));
      if (fl) { f.tentou = true; desenharBarraForm(); if (fl.campo === 'obra') folhaObraForm(); else { var y = $(fl.campo === 'qtd' ? 'c-pm-q-' + (fl.i || 0) : (fl.campo === 'texto' ? 'c-pm-t-' + (fl.i || 0) : 'c-pm-ate')); if (y) y.focus(); } return; }
      aPedir = true;
      try {
        var s = K.sessao(), c = P.camposCriar(f);
        var item = P.itemComando({ accao: 'criar', pm: { id: P.novoIdPm(K.novoId), obraId: f.obraId }, obraId: f.obraId, campos: c, contaId: K.contaId(), contaNome: s && s.nome, novoId: K.novoId, resumo: c.linhas[0].texto });
        // «Pedir outra vez»: o recusado fica visto quando este pedido entrar (aoResultado); se mudou de obra, o pedido é outro e continua por ver
        var antigo = f.visto && (lista(f.obraId) ? lista(f.obraId).data.pedidos || [] : []).filter(function (p) { return p.id === f.visto.id; })[0];
        if (antigo && (antigo.linhas || []).some(function (l) { return l.n === f.visto.n && l.porVer; })) item.depoisVisto = { id: antigo.id, n: f.visto.n };
        await porNaFila(item);
        var ob = f.obraId; S.form = null;
        if (!K.A.sessaoValida()) { K.A.pedirLogin('Guardado no telemóvel · entra outra vez para seguir.'); }
        abrirLista(ob, true);
        K.toast((c.linhas.length > 1 ? pl(c.linhas.length, 'material pedido', 'materiais pedidos') : 'Pedido · ' + c.linhas[0].texto) + (K.online() ? '' : ' · segue quando houver rede'), { ms: 3500 });
        K.drenar(true);
      } finally { aPedir = false; }
    }

    // ── O envio (chamado pelo drenar da casca, item a item) ──
    function processar(q) { return q.tipo === 'ent' ? P.processarEnt(q, depsEnt()) : P.processarPm(q, deps()); }
    async function aoResultado(q, res) {
      if (q.tipo === 'ent') {   // entrega 2: a Entrega e os pedidos que ela recebeu entram na cópia; o que não ficou recebido diz-se
        if (q.resposta && K.contaId() === q.contaId) { if (q.registo) P.entPorRegisto(K.cache(), q.registo); (q.pedidos || []).forEach(function (x) { if (x && x.id && x.obraId) P.porRegisto(K.cache(), x); }); P.fotosChegaram(K.cache(), q); K.gravarCache(); }
        if (res.estado === 'entregue') { K.marcarReler(); if (q.avisos && q.avisos.length) K.toast(q.avisos[0], { ms: 5000 }); lerEnt(q.obraId); }
        redesenharLista(); redesenharFolha(); redesenharEnt(); K.redesenharHoje();
        return;
      }
      if (res.estado === 'entregue' && q.registo) {
        P.porRegisto(K.cache(), q.registo); P.fotosChegaram(K.cache(), q); K.gravarCache(); K.marcarReler();
        if (q.avisos && q.avisos.length) K.toast(q.avisos[0], { ms: 5000 });
      }
      if (res.estado === 'entregue' && q.depoisVisto && K.contaId() === q.contaId) {   // o pedido novo entrou: só agora o recusado fica visto
        var dv = q.depoisVisto, va = (lista(q.obraId) ? lista(q.obraId).data.pedidos || [] : []).filter(function (p) { return p.id === dv.id; })[0] || { id: dv.id, obraId: q.obraId };
        await porNaFila(itemDe(va, 'visto', { n: dv.n }, { resumo: ((va.linhas || []).filter(function (l) { return l.n === dv.n; })[0] || {}).texto || 'Material recusado' }));
      }
      if (res.estado === 'conflito') {   // o pedido relê-se; diz-se o que mudou e quem (o comando fica na fila, parado)
        await lerLista(q.obraId);
        var reg = (lista(q.obraId) ? (lista(q.obraId).data.pedidos || []) : []).filter(function (p) { return p.id === q.registoId; })[0];
        q.erro = P.textoConflito(reg); K.guardarItem(q);
        K.toast((q.resumo ? q.resumo + ': ' : '') + q.erro, { ms: 6000 });
      }
      redesenharLista(); redesenharFolha(); K.redesenharHoje();
    }
    function linhaFila(q, emCurso) {
      var o = K.obraDe(q.obraId), parado = q.estado === 'parado', adiado = q.adiadoAte && q.adiadoAte > new Date().toISOString();
      var est = parado ? (q.erro || 'Não entrou') : (emCurso ? 'A enviar…' : (adiado ? 'Segue daqui a nada' : (!K.A.sessaoValida() ? 'À espera de entrares' : (!K.online() ? 'À espera de rede' : (q.erro || 'Na fila')))));
      var acoes = [];
      if (parado && q.motivo === 'conflito') acoes.push(['chev', 'Ver o pedido', function () { abrirLista(q.obraId); }]);
      else if (parado && q.motivo !== 'dia-fechado' && q.motivo !== 'externa') acoes.push(['atual', 'Tentar de novo', function () { q.estado = 'a-enviar'; q.erro = ''; K.guardarItem(q); K.drenar(true); }]);
      else if (!parado) acoes.push(['atual', 'Tentar agora', function () { if (!K.A.sessaoValida()) { K.A.pedirLogin('Entra outra vez: o que tens por enviar segue logo a seguir.'); return; } q.adiadoAte = ''; K.drenar(true); }]);
      // entrega 2: «Entrega · Vidralux» / «Torre Alcântara · 10:05 · 2 páginas · recebe 1 material» (descritivo primeiro)
      if (q.tipo === 'ent') return { ic: 'guia', titulo: P.tituloItemEnt(q), resumo: (o && o.nome ? o.nome + ' · ' : '') + P.resumoEnt(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado };
      return { ic: 'caixa', titulo: P.tituloItem(q) + (o ? ' · ' + o.codigo : ''), resumo: P.resumoItem(q), estado: est, cls: parado ? 'neg' : null, acoes: acoes, apagar: parado };
    }

    // ── O Hoje: o bloco Material (a faixa de acção saiu do Hoje a 7 dez 2026: «Precisa de ti» mostra o mesmo) ──
    /** O bloco do mosaico a partir do `material` do Hoje (de uma obra, ou da soma): o número por receber e o percurso. */
    function bloco(mat) {
      if (!mat) return null;
      var n = Number(mat.porReceber) || 0;
      return { n: String(n), leg: n === 1 ? 'por receber' : 'por receber', est: Number(mat.atrasados) ? 'neg' : (Number(mat.porDecidir) ? 'ama' : ''),
        perc: [['', 'Pedido', Number(mat.porDecidir) || 0], ['ace', 'Aceite', Number(mat.aceites) || 0], ['cam', 'A caminho' + (Number(mat.chegaHoje) ? ' · ' + mat.chegaHoje + ' hoje' : ''), Number(mat.aCaminho) || 0], ['', 'Recebido', Number(mat.recebidosSemana) || 0]],
        aria: 'Material: ' + pl(n, 'material', 'materiais') + ' por receber' + (Number(mat.atrasados) ? ', ' + mat.atrasados + ' atrasado' + (Number(mat.atrasados) === 1 ? '' : 's') : '') + (Number(mat.porDecidir) ? ', ' + mat.porDecidir + ' por decidir' : '') + '. Ver os pedidos' };
    }
    function folhaObras(ms) {
      var l = (ms || []).filter(function (m) { return m.material; });
      if (l.length === 1) { abrirLista(l[0].id); return; }
      K.folha({ titulo: 'Material', sub: 'Escolhe a obra', corpo: function (cc) {
        l.forEach(function (m) {
          var b = bt('mv-lo mv-lo-ir'); b.setAttribute('data-obra', m.id);
          var n = el('span', 'mv-lo-n', m.nome), x = m.material, pc = [pl(Number(x.porReceber) || 0, 'por receber', 'por receber')];
          if (x.porDecidir) pc.push(x.porDecidir + ' por decidir'); if (x.atrasados) pc.push(x.atrasados + (Number(x.atrasados) === 1 ? ' atrasado' : ' atrasados'));
          n.appendChild(el('small', null, pc.join(' · ')));
          junta(b, el('code', null, m.codigo), n, ic('chev'));
          b.addEventListener('click', function () { K.A.fecharFolhas(true); abrirLista(m.id); });
          cc.appendChild(b);
        });
      } });
    }

    function aoSair() {
      if (S.blobUrls && typeof URL !== 'undefined' && URL.revokeObjectURL) S.blobUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) { /* nada */ } });
      lidosFaixa = {}; S = novo();
    }
    function ligar() {
      var on = function (id, fn) { var i = $(id); if (i) i.addEventListener('change', function (ev) { Promise.resolve(fn(ev.target.files)).then(function () { ev.target.value = ''; }); }); };
      on('m-cam', juntarFotos); on('m-gal', juntarFotos);   // entrega 2: as páginas da guia, as fotos do problema e «Juntar página»
    }

    return {
      VISTAS: ['v-pm', 'v-pm-form'], ROTULO: { 'v-pm': 'Material', 'v-pm-form': 'Pedir' }, TITULO: { 'v-pm': 'Material', 'v-pm-form': 'Pedir material' },
      disponivel: disponivel, motivoFora: function () { return S.fora; }, abrirLista: abrirLista, abrirForm: abrirForm, abrirPedido: abrirPedido, folhaObras: folhaObras,
      bloco: bloco,
      desenhar: function (v) { if (v === 'v-pm') desenharLista(); else if (v === 'v-pm-form') desenharForm(); },
      temForm: function () { return !!S.form; },
      processar: processar, aoResultado: aoResultado, linhaFila: linhaFila, redesenhar: function () { redesenharLista(); redesenharEnt(); },
      aoSair: aoSair, _estado: function () { return S; },
      entDisponivel: entDisponivel, entLivreDisponivel: entLivreDisponivel, abrirGuia: abrirGuia, abrirGuiaLivre: abrirGuiaLivre, abrirEnt: abrirEnt, ligar: ligar,   // entrega 2
    };
  }
  self.DoeMovelPmEcra = { criar: criar };
}());
