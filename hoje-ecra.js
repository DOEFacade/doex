/* DOE · Telemóvel — as peças do Hoje (23 dez 2026). Saíram de casca.js «Precisa de ti», «Nesta obra» e a folha «Diário por
   fazer», e juntaram-se as do «Hoje mais discreto», protótipo aprovado pelo Pedro (movel-perfis/prototipo-hoje-discreto.html).
   A regra, em todos os perfis: uma linha curta por aviso, o pormenor só depois de tocar, e o que o topo já diz não se repete.
   A lógica está em hoje.js; a casca dá o kit (`K`) e cada perfil usa estas peças por `K.hj()`. Regras:
   - tudo o que vem do servidor entra por textContent;
   - «Está tudo em dia» só com a leitura feita; se falhou, «Não consegui ler. Toca para tentar»;
   - uma folha de lista aberta (`lista`) acompanha as leituras e fecha quando já não há nada nela. */
(function () {
  'use strict';
  var D = self.DoeMovelDiario, H = self.DoeMovelHoje || null;

  function criar(K) {
    var A = K.A, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, junta = K.junta, folha = K.folha, fecharFolha = K.fecharFolha, toast = K.toast;
    var cache = K.cache, online = K.online, hojeDia = K.hojeDia, encarregado = K.encarregado, pendentesHoje = K.pendentesHoje, obrasTodas = K.obrasTodas, modeloDe = K.modeloDe, abrirDiario = K.abrirDiario;
    var $ = function (id) { return document.getElementById(id); };
    function TE() { return K.tf(); }
    function BE() { return K.bc(); }
    function ME() { return K.pm(); }
    function VA() { return K.val(); }

    // ── «Precisa de ti» (fatia 2 do Hoje 2026-11, 2 dez 2026; decisões do Pedro de 25 nov 2026; desde 7 dez 2026 logo abaixo do
    // herói, num cartão sem filete; o encarregado lê «À tua espera»). Uma linha por obra e por tipo (H.precisaDeTi, só com os
    // contadores do /movel/hoje); as 3 primeiras e, com mais, «Ver tudo», que abre a folha com todas, agrupadas por obra. Sem
    // nada, uma linha calma (só com certeza). Com várias obras, o nome da obra no pormenor. Tocar abre a lista que já existe
    // dessa obra. O diário por fazer não entra (está no herói). Nunca no Hoje da fatia 1 nem na conta externa. ──
    var TI_MAX = 3, tiFolha = null;   // tiFolha: { ctx, sig } da folha «Ver tudo» aberta (refaz-se num redesenho, nunca fecha)
    /** As linhas de «Precisa de ti» (o cartão e a folha contam as mesmas; desde 7 dez 2026 sem faixa de acção, nada fica de
        fora). Os comandos por enviar desta conta (pendentes) descontam-se: o que se acabou de decidir, receber ou confirmar
        sem rede não volta a pedir atenção com os números antigos. */
    function linhasTi(ms, diaCopia) {
      var ls = linhasTiObras(ms, diaCopia);   // «Por validar» já não entra aqui: é o cartão fixo do topo do Hoje (porValidarHd, perfil «Aprovador», 22 dez 2026)
      // ...mas «Nada à tua espera.» também não o pode contradizer nem dizer-se sem o saber: com o cartão «Por validar» à vista, ou
      // com a leitura dele por chegar ou falhada, a certeza cai; a caminho, o lugar fica reservado (um esqueleto) e a linha calma
      // entra no mesmo sítio quando a leitura diz que não há nada.
      var e = VA() && !encarregado() && !K.externa() && VA().estadoTi ? VA().estadoTi() : '';
      if (!e) return ls;
      var r = ls.slice(), reserva = e === 'lendo' && ls.certo && !ls.length;   // as marcas de `ls` não se escrevem: copia-se com as de agora
      Object.defineProperty(r, 'certo', { value: false }); Object.defineProperty(r, 'lendo', { value: ls.lendo || reserva });
      Object.defineProperty(r, 'porSaber', { value: reserva ? Math.max(ls.porSaber || 0, 1) : ls.porSaber });
      return r;
    }
    function linhasTiObras(ms, diaCopia) {
      var P = self.DoeMovelPm;
      return H.precisaDeTi(ms, { hoje: hojeDia().dia, encarregado: encarregado(), fora: [], pendentes: pendentesHoje(),
        // revisão de 3 dez 2026 (A): uma cópia de outro dia, sem rede, sem sessão, ou sem uma leitura bem-sucedida nesta abertura (a
        // última falhou: o sinal fraco da obra) nunca diz «Nada à tua espera»; uma releitura normal não mexe na marca (nada pisca)
        fresco: online() && A.sessaoValida() && K.leituraOk() && diaCopia === hojeDia().dia,
        abre: { trabalhos: !!(TE() && TE().disponivel()), cliente: !!(BE() && BE().disponivel()), material: !!(ME() && ME().disponivel()) },
        bc: function (id) { return BE() && BE().paraMim ? BE().paraMim(id, K.vista() === 'v-hoje') : null; },
        qtdUn: P && P.qtdUn ? function (ch) { return P.qtdUn(ch); } : null });
    }
    function tituloTi() { return encarregado() ? 'À tua espera' : 'Precisa de ti'; }
    /** ms: as obras à vista (todas, ou a de dentro); ctx: 'geral' ou o id da obra. Revisão de 2 dez 2026: «Nada à tua espera.»
        só quando a página SABE (H.precisaDeTi `certo`): sem rede, permissões por ler ou uma parte por chegar, a secção vazia
        não aparece. Enquanto as permissões dos bloqueios estão a caminho, o cartão reserva o lugar das linhas que podem vir
        (esqueleto) e entram todas de uma vez: nada salta debaixo do dedo. semCalma: há outra linha por fazer (os diários): «Nada à tua
        espera.» contradizia-a. */
    function precisaHd(ms, ctx, diaCopia, semCalma) {
      if (K.externa() || !H || !H.precisaDeTi) return null;
      var ls = linhasTi(ms, diaCopia), comObra = ctx === 'geral';
      if (!ls.lendo) refazerFolhaTi(ls, ctx);   // revisão de 3 dez 2026 (G): a folha aberta acompanha também quando as linhas acabam (com certeza ou sem ela)
      if (!ls.length && !ls.lendo && (!ls.certo || semCalma)) return null;
      var sec = el('section', 'mvb-cartao hd-ti-c'); sec.id = 'hd-ti'; sec.setAttribute('aria-labelledby', 'hd-ti-t');
      var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, tituloTi()); h2.id = 'hd-ti-t';
      if (!ls.lendo && ls.length) { h2.appendChild(document.createTextNode(' ')); h2.appendChild(el('span', 'mvb-contador', String(ls.length))); }
      h.appendChild(h2);
      if (!ls.lendo && ls.length > TI_MAX) {
        var vt = bt('mvb-cartao-lk', 'Ver tudo'); vt.id = 'b-ti-tudo'; vt.setAttribute('data-k', 'ti-tudo'); vt.setAttribute('aria-haspopup', 'dialog'); vt.setAttribute('aria-label', 'Ver tudo: ' + ls.length);
        vt.addEventListener('click', function () { folhaTi(ms, ctx, diaCopia); }); h.appendChild(vt);
      }
      sec.appendChild(h);
      if (ls.lendo) {   // o lugar das linhas que podem vir; o cartão não diz nada até saber
        sec.setAttribute('aria-busy', 'true');
        for (var i = 0; i < Math.min(TI_MAX, ls.length + ls.porSaber); i++) { var r = el('div', 'mvb-linha hd-ti-sk'), t = el('span', 'mvb-linha-t'); r.setAttribute('aria-hidden', 'true'); r.appendChild(el('i', 'mv-sk mvb-selo')); t.appendChild(el('i', 'mv-sk w50')); t.appendChild(el('i', 'mv-sk w30')); r.appendChild(t); sec.appendChild(r); }
      } else if (!ls.length) {
        var calmo = el('p', 'mvb-linha hd-ti-calmo'); calmo.id = 'hd-ti-nada';
        var ci = el('span', 'mvb-selo pos'); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); calmo.appendChild(ci);
        calmo.appendChild(el('span', 'mvb-linha-t', 'Nada à tua espera.')); sec.appendChild(calmo);
      } else ls.slice(0, TI_MAX).forEach(function (l) { sec.appendChild(linhaTi(l, comObra, false)); });
      return sec;
    }
    /** Uma linha: o selo com a cor e o ícone, o que é, a obra (com várias) ou há quanto tempo (dentro dela), a seta. Texto do
        servidor sempre por textContent (el). */
    function linhaTi(l, comObra, naFolha) {
      var b = l.abre ? bt('mvb-linha hd-ti') : el('div', 'mvb-linha hd-ti'); b.setAttribute('data-k', (naFolha ? 'f' : '') + l.k); b.setAttribute('data-ti', l.tipo); b.setAttribute('data-obra-ti', l.obraId);
      var ci = el('span', 'mvb-selo ' + l.cor); ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic(l.ic)); b.appendChild(ci);
      var obra = comObra && !l.semObra ? (l.nome || l.codigo) : '', tx = el('span', 'mvb-linha-t');
      // 23 dez 2026: só o que é e a obra; dentro da obra, há quantos dias ou quantos faltam (`curto`). O que não abre nada (o transporte) diz tudo
      var peq = !l.abre ? (obra ? obra + ' · ' : '') + l.sub : [obra || l.curto, l.mais].filter(Boolean).join(' · ');
      tx.appendChild(el('b', l.abre ? 'mv-obra-n' : null, l.titulo)); if (peq) tx.appendChild(el('small', null, peq)); b.appendChild(tx);
      if (!l.abre) return b;   // só informa (o PT que saiu da fábrica): sem destino, não se toca
      b.appendChild(ic('chev'));
      var alvo = { trabalhos: 'Abrir os trabalhos em falta', cliente: 'Abrir os bloqueios do cliente', material: l.pedidoId ? 'Abrir o pedido de material' : 'Abrir os pedidos de material' }[l.abre];
      b.setAttribute('aria-label', (obra ? obra + ': ' : '') + l.titulo + '. ' + l.sub + '. ' + alvo);
      b.addEventListener('click', function () { abrirTi(l, naFolha); });
      return b;
    }
    /** O pedido está neste telemóvel (abre sem rede)? */
    function pedidoNaCopia(id, ob) { var P = self.DoeMovelPm, x = P && P.listaDe ? P.listaDe(cache(), ob) : null; return !!(x && (x.data.pedidos || []).some(function (p) { return p.id === id; })); }
    /** O toque: a lista que já existe DESSA obra (os trabalhos, os bloqueios) ou, no material, o pedido (por decidir, chega
        hoje) ou a lista da obra (atrasados). Da folha, a folha fecha primeiro (o pedido abre-se no lugar dela). Sem rede e sem
        o pedido neste telemóvel, diz-se porquê (nunca um toque calado). */
    function abrirTi(l, naFolha) {
      if (l.abre === 'material' && l.pedidoId && ME()) {
        if (!online() && !pedidoNaCopia(l.pedidoId, l.obraId)) {
          // revisão de 3 dez 2026 (F): da folha, o fecho de sempre (A.fecharFolhas deixava o foco perdido no documento): o aviso vem
          // quando ela fechou (com ela aberta o #app fica inerte e o aviso não se ouvia, molde de desligarTelemoveis) e o foco
          // volta ao «Ver tudo» que se vê
          var aviso = function () { toast('Sem rede: o pedido abre quando houver rede.'); return focoTiTudo(); };
          var fc = $('folha-casca'); if (naFolha && fc && fc.hasAttribute('open')) fecharFolha(aviso); else aviso();
          return;
        }
        ME().abrirPedido(l.pedidoId, l.obraId); return;   // a folha do pedido toma o lugar desta
      }
      if (naFolha) { A.fecharFolhas(true); K.daFolha(true); }   // o ecrã fica no lugar da entrada da folha no histórico (o voltar dá o Hoje)
      if (l.abre === 'trabalhos' && TE()) TE().abrirLista(l.obraId);
      else if (l.abre === 'cliente' && BE()) BE().abrirLista(l.obraId);
      else if (l.abre === 'material' && ME()) ME().abrirLista(l.obraId);
      K.daFolha(false);
    }
    /** «Ver tudo»: a folha com todas as linhas, agrupadas por obra (nome · código), sem a obra em cada linha. */
    function corpoFolhaTi(cc, ls) {
      // sem linhas: «Nada à tua espera.» só com certeza (a mesma regra da secção); sem ela, diz-se que é o que este telemóvel sabe
      if (!ls.length) { var n = el('p', 'mv-folha-txt', ls.certo ? 'Nada à tua espera.' : 'Nada por agora, com o que este telemóvel sabe.'); n.id = 'fx-ti-nada'; cc.appendChild(n); return; }
      H.precisaPorObra(ls).forEach(function (o) {
        var w = el('div', 'hd-ti-ob'), h3 = el('h3', 'hd-ti-h', o.nome || o.codigo);
        if (o.nome && o.codigo) h3.appendChild(el('small', null, ' · ' + o.codigo));
        w.appendChild(h3);
        o.linhas.forEach(function (l) { w.appendChild(linhaTi(l, false, true)); });
        cc.appendChild(w);
      });
    }
    function sigTi(ls) { return (ls.certo ? '1' : '0') + '\u0003' + ls.map(function (l) { return [l.k, l.titulo, l.sub, l.valor, l.estado].join('\u0001'); }).join('\u0002'); }
    /** Ao fechar, o foco volta ao «Ver tudo» de AGORA (o Hoje pode ter-se redesenhado com a folha aberta: o botão de antes já
        não está no documento); sem ele, à saudação. */
    function focoTiTudo() { return document.querySelector('#v-hoje [data-k="ti-tudo"]') || $('h-hola'); }
    function folhaTi(ms, ctx, diaCopia) {
      var ls = linhasTi(ms, diaCopia);
      var d = folha({ titulo: tituloTi() + ' · ' + ls.length, alta: ls.length > 6, corpo: function (cc) { corpoFolhaTi(cc, ls); }, depois: focoTiTudo });
      if (d) d.setAttribute('data-dono', 'ti');
      tiFolha = { ctx: ctx, sig: sigTi(ls) };
    }
    /** Num redesenho do Hoje, a folha «Ver tudo» aberta fica aberta e acompanha os números (o foco e o rolar ficam). */
    function refazerFolhaTi(ls, ctx) {
      var d = $('folha-casca');
      if (!tiFolha || !d || !d.hasAttribute('open') || d.getAttribute('data-dono') !== 'ti' || tiFolha.ctx !== ctx) return;
      var sig = sigTi(ls);
      if (sig === tiFolha.sig) return;
      tiFolha.sig = sig;
      var cc = $('fx-c'), ae = document.activeElement, k = ae && cc.contains(ae) ? ae.getAttribute('data-k') : null, y = cc.scrollTop;
      limpar(cc); corpoFolhaTi(cc, ls); $('fx-t').textContent = tituloTi() + ' · ' + ls.length;
      cc.scrollTop = y;
      if (k) { var x = cc.querySelector('[data-k="' + k + '"]'); if (x) A.focar(x); }
    }
    /** «Nesta obra» (uma obra, ou dentro de uma das várias): os trabalhos em falta, os bloqueios do cliente e os pedidos de
        material da obra; um toque abre a lista (é a única porta delas no Hoje: o encarregado não as pode perder). Só os blocos
        que o servidor manda (a null quando a conta não os tem) e, no material, só com os ecrãs dele nesta página. */
    function nestaObraHd(m) {
      var ls = [];
      if (m.trabalhos) ls.push({ k: 'trabalhos', t: 'Trabalhos em falta', n: Number(m.trabalhos.abertos) || 0, fn: function () { if (TE() && TE().disponivel()) TE().abrirLista(m.id); else folhaTrabalhos(m.trabalhos, (m.nome || '') + (m.codigo ? ' · ' + m.codigo : ''), null); } });   // a lista por Localização; sem ela, os números
      if (m.cliente) ls.push({ k: 'cliente', t: 'Bloqueios do cliente', n: (Number(m.cliente.ativos) || 0) + (Number(m.cliente.resolvidosComTrabalhos) || 0), fn: function () {
        if (BE() && BE().disponivel()) { BE().abrirLista(m.id); return; }
        toast((BE() && BE().motivoFora()) || 'Os bloqueios do cliente vêem-se com ligação ao servidor.', { ms: 4000 });
      } });
      if (m.material && ME() && ME().disponivel()) ls.push({ k: 'material', t: 'Pedidos de material', s: 'por receber', n: Number(m.material.porReceber) || 0, fn: function () { ME().abrirLista(m.id); } });
      if (!ls.length) return null;
      var sec = el('section', 'mvb-cartao hd-nesta'); sec.id = 'hd-nesta'; sec.setAttribute('aria-labelledby', 'hd-nesta-t');
      var h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, 'Nesta obra'); h2.id = 'hd-nesta-t'; h.appendChild(h2); sec.appendChild(h);
      ls.forEach(function (x) {
        var b = bt('mvb-linha so-t'); b.id = 'hd-n-' + x.k; b.setAttribute('data-k', 'n-' + x.k);
        var tx = el('span', 'mvb-linha-t'); tx.appendChild(el('b', null, x.t)); if (x.s) tx.appendChild(el('small', null, x.s)); b.appendChild(tx);
        b.appendChild(el('span', 'mvb-linha-v', String(x.n))); b.appendChild(ic('chev'));
        b.setAttribute('aria-label', x.t + ': ' + x.n + (x.s ? ' ' + x.s : '') + '. Ver a lista');
        b.addEventListener('click', x.fn);
        sec.appendChild(b);
      });
      return sec;
    }
    /** Barra alta com os números dentro: atrasados, bloqueados (com trama), por fazer, por planear. */
    function barra20(segs) {
      var w = el('span', 'mv-b20'); w.setAttribute('role', 'img'); w.setAttribute('aria-label', segs.map(function (x) { return x[1] + ' ' + x[2]; }).join(', '));
      segs.forEach(function (x) { var i = el('i', x[0]); i.style.flex = String(x[1]); i.appendChild(el('b', null, String(x[1]))); w.appendChild(i); });
      return w;
    }
    /** A folha dos números de Trabalhos (só sem os ecrãs dos trabalhos): os números por estado (somam o do bloco) e, no
        Geral, por obra. O bloco Cliente abre sempre a lista dos bloqueios (bloqueios-ecra.js); a folha dele saiu (parte 3). */
    function linhaN(rot, n, cls, sub) {
      var d = el('div', 'mv-rl'), s = el('span', null, rot); if (sub) s.appendChild(el('small', null, sub)); d.appendChild(s);
      d.appendChild(el('b', cls || null, String(n))); return d;
    }
    function folhaNumeros(o) {
      folha({ titulo: o.titulo, sub: o.sub, corpo: function (cc) {
        cc.appendChild(linhaN(o.rotTotal, o.total, 'mv-rl-tot'));
        o.linhas.forEach(function (l) { cc.appendChild(linhaN(l.rot, l.n, l.n ? l.cls : '', l.sub)); });
        (o.extra || []).forEach(function (x) { cc.appendChild(x); });
        if (o.porObra && o.porObra.length > 1) { cc.appendChild(el('p', 'mv-lh', 'Por obra')); o.porObra.forEach(function (x) { cc.appendChild(linhaN(x.rot, x.n)); }); }
        cc.appendChild(el('p', 'mv-folha-txt', 'A lista chega na próxima versão.'));
      } });
    }
    function folhaTrabalhos(t, sub, ms) {
      var L = H.linhasTrabalhos(t);
      folhaNumeros({ titulo: 'Trabalhos em falta', sub: sub, rotTotal: 'Em falta', total: L.total, linhas: L.linhas,
        extra: [el('p', 'mv-lh', 'Esta semana'), linhaN('Feitos desde segunda', L.feitosSemana)],
        porObra: ms ? ms.map(function (m) { return { rot: m.codigo + ' · ' + m.nome, n: m.trabalhos ? m.trabalhos.abertos : 0 }; }) : null });
    }
    /** «Diário por fazer»: um toque em cada obra abre o diário dela (as mesmas obras que o número da faixa). */
    function folhaPorFazer(ids) {
      var ms = (obrasTodas() || []).filter(function (o) { return ids.indexOf(o.id) >= 0; }).map(modeloDe).filter(function (m) { return m.porFazer; });
      folha({ titulo: 'Diário por fazer', sub: 'Um toque em cada obra', corpo: function (cc) {
        ms.forEach(function (m) {
          var b = bt('mv-lo mv-lo-ir'); b.setAttribute('data-obra', m.id);
          var n = el('span', 'mv-lo-n', m.nome); n.appendChild(el('small', null, H.ultimoTexto(m)));
          junta(b, el('code', null, m.codigo), n, ic('chev'));
          b.addEventListener('click', function () { A.fecharFolhas(true); abrirDiario(m.id, false, true); });
          cc.appendChild(b);
        });
      } });
    }

    // ── O Hoje mais discreto: as linhas dos perfis ──
    /** Uma linha. x: { ic, cor (sem ela, neutra), t, s, sc (a classe do pormenor), k, folha (abre uma folha), fn (sem ela não se toca) } */
    function linha(x) {
      var b = x.fn ? bt('mvb-linha vld-linha') : el('div', 'mvb-linha'), s = el('span', 'mvb-selo ' + (x.cor || 'neu')), t = el('span', 'mvb-linha-t');
      s.setAttribute('aria-hidden', 'true'); s.appendChild(ic(x.ic)); b.appendChild(s);
      t.appendChild(el('b', x.fn ? 'mv-obra-n' : null, x.t)); if (x.s) t.appendChild(el('small', x.sc || null, x.s)); b.appendChild(t);
      if (x.k) { b.id = 'b-' + x.k; b.setAttribute('data-k', x.k); }
      if (x.fn) { if (x.folha) b.setAttribute('aria-haspopup', 'dialog'); b.appendChild(ic('chev')); b.addEventListener('click', x.fn); }
      return b;
    }
    function calmo(texto, id) {
      var p = el('p', 'mvb-linha hd-ti-calmo'), s = el('span', 'mvb-selo pos'); if (id) p.id = id;
      s.setAttribute('aria-hidden', 'true'); s.appendChild(ic('ok')); p.appendChild(s); p.appendChild(el('span', 'mvb-linha-t', texto)); return p;
    }
    function cartaoLinhas(id, ls) {
      var s = el('section', 'mvb-cartao vld-sec'); s.id = id; s.setAttribute('aria-label', 'Avisos');
      ls.forEach(function (x) { s.appendChild(x.nodeType ? x : linha(x)); }); return s;
    }
    /** O cartão de avisos de um perfil: uma linha por aviso e, no fim, as obras da pessoa. o: { id, linhas, dados (há dados do dia),
        certo, lendo, pede (o topo pede alguma coisa), acima (já há um cartão com avisos por cima), nada (a frase calma do perfil) }.
        → o cartão, ou null (nada a dizer). */
    function resumo(o) {
      var ls = o.linhas.slice(), n = ls.length;
      if (o.lendo && !o.certo) { if (!n && !o.acima) { var sk = cartaoLinhas(o.id, []); if (VA()) VA().pecas.esqueleto(sk); return sk; } }
      else if (!o.certo && (online() || !o.dados)) ls.push(online() ? { ic: 'atual', cor: 'ama', t: 'Não consegui ler. Toca para tentar', k: 'hj-tentar', fn: K.tentarLer } : { ic: 'semrede', t: 'Sem rede: aparece quando houver.' });
      else if (!n && !o.acima) ls.push(calmo(!o.certo ? 'Nada por agora, com o que este telemóvel sabe.' : o.nada || (o.pede ? 'Sem outros avisos' : 'Está tudo em dia'), 'hj-nada'));
      var ob = linhaObras(); if (ob) ls.push(ob);
      return ls.length ? cartaoLinhas(o.id, ls) : null;
    }
    /** O Hoje de várias obras sem nenhuma linha e sem certeza (precisaHd deu null): o que se sabe, em vez de um corpo vazio. o: { dia (o
        da cópia), falhou (a última leitura), lendo }. Lido com sucesso mas com uma parte que o servidor não dá: não se convida a tentar. */
    function semCerteza(o) {
      return resumo({ id: 'hd-avisos', linhas: [], dados: o.dia === hojeDia().dia, certo: online() && !o.falhou && !o.lendo, lendo: o.lendo && online() && !o.falhou, nada: 'Nada por agora, com o que este telemóvel sabe.' });
    }
    /** «2 obras tuas»: o caminho para as obras em quem as tem e não tem «Obras» na barra; null nos outros. */
    function linhaObras() { var n = K.obrasSemBarra(); return n ? { ic: 'obra', t: n === 1 ? '1 obra tua' : n + ' obras tuas', k: 'hj-obras', fn: K.irObras } : null; }
    /** «2 diários por fazer» (quem os faz e tem várias obras): abre a folha das obras em falta. */
    function diariosHd(pf) {
      return cartaoLinhas('hd-diarios', [{ ic: 'diario', t: pf.length + (pf.length === 1 ? ' diário por fazer' : ' diários por fazer'), k: 'hj-diarios', folha: true, fn: function () { folhaPorFazer(pf.map(function (m) { return m.id; })); } }]);
    }

    // ── As listas que uma linha abre ──
    var aberta = null;
    /** o: { id, titulo (), sub, corpo(cc) (devolve false quando já não há nada a mostrar), foco (o data-k da linha do Hoje) } */
    function lista(o) {
      var d = folha({ b: true, titulo: o.titulo(), sub: o.sub, corpo: function (cc) { o.corpo(cc); }, depois: function () { return document.querySelector('#v-hoje [data-k="' + o.foco + '"]') || $('h-hola'); } });
      if (d) d.setAttribute('data-dono', 'hj:' + o.id);
      aberta = o;
    }
    /** Num redesenho do Hoje, a lista aberta mostra o que há agora (o foco e o rolar ficam); sem nada, fecha. */
    function refazerLista() {
      var d = $('folha-casca'), o = aberta; if (!o || !d || !d.hasAttribute('open') || d.getAttribute('data-dono') !== 'hj:' + o.id) return;
      var cc = $('fx-c'), novo = el('div'); if (o.corpo(novo) === false) { aberta = null; fecharFolha(); return; }
      if (novo.textContent === cc.textContent) return;
      var ae = document.activeElement, k = ae && cc.contains(ae) ? ae.getAttribute('data-k') : null, y = cc.scrollTop;
      limpar(cc); while (novo.firstChild) cc.appendChild(novo.firstChild);
      $('fx-t').textContent = o.titulo(); cc.scrollTop = y;
      if (k) { var x = cc.querySelector('[data-k="' + k + '"]'); if (x) A.focar(x); }
    }

    return { precisaHd: precisaHd, nestaObraHd: nestaObraHd, barra20: barra20, folhaPorFazer: folhaPorFazer, diariosHd: diariosHd, linha: linha, calmo: calmo, cartao: cartaoLinhas, resumo: resumo, semCerteza: semCerteza, lista: lista, refazerLista: refazerLista };
  }
  self.DoeMovelHojeEcra = { criar: criar };
}());
