/* DOE · Telemóvel — o ecrã do perfil do Comercial (22 dez 2026; refeito a 23 dez pelo protótipo aprovado pelo Pedro: movel-perfis/
   prototipo-comercial-v2.html): o Hoje (o que há para hoje, os orçamentos em números, as próximas reuniões), os registos do «+», «De que
   orçamento?» e a folha de «Registar follow-up ou visita». O separador «Orçamentos», as fichas e os contactos são de orcamentos-ecra.js;
   o Market Place, de mercado-ecra.js; as reuniões, de reunioes-ecra.js; a Agenda das visitas, de visitas-ecra.js. A lógica é pura (comercial.js, orcamentos.js); a casca dá o kit
   (`K`), com as peças do herói em `K.hd`, e «Por validar» (validar-ecra.js, `K.VA`) dá a leitura, a fila e o Desfazer. Nenhum estilo
   novo (vld-, mvb-, mv-). Regras:
   - tudo o que vem do servidor entra por textContent;
   - quem é do Comercial decide-o o servidor (só a esses manda o campo `comercial`); sem ele, nada disto aparece;
   - «para hoje» (e as reuniões) só vale no dia da leitura; os orçamentos lidos noutro dia mostram-se, e diz-se de quando são;
   - a vermelho só o que é da própria pessoa e está atrasado;
   - o registo pede o próximo follow-up como no computador: nada vem marcado, e o botão diz o que se vai gravar;
   - um registo a meio nunca se perde por causa de uma leitura: a folha dele só se fecha pela mão da pessoa. */
(function () {
  'use strict';
  var R = self.DoeMovelComercial, O = self.DoeMovelOrcamentos, RE = self.DoeMovelReunioes, DI = self.DoeMovelDiario;
  if (!R || !O || !RE || !DI) return;
  var VALIDAR_NO_HOJE = 3, PROXIMAS = 2, POR_REGISTAR = 3;

  function criar(K) {
    var VA = K.VA, el = K.el, bt = K.bt, ic = K.ic, limpar = K.limpar, $ = function (id) { return document.getElementById(id); };
    var S = novo(), C = {}, ORC = null, REU = null, MK = null, VI = null;   // C: a ponte para os outros ecrãs do perfil
    function novo() { return { nota: null, textos: {} }; }   // textos: { texto, px, tipo } do que se escreveu e se desfez (volta à folha)

    function dados() { return VA.comercial(); }
    /** A conta é do Comercial: o servidor mandou-lhe o campo `comercial` (uma cópia desta conta basta, sem rede). */
    function ativo() { return !!dados(); }
    function hoje() { return K.hojeDia().dia; }
    /** Os dados do dia, ou null: uma leitura de ontem não diz o que é para hoje. As listas são de `dados()`. */
    function doDia() { var d = dados(); return d && d.hoje === hoje() ? d : null; }
    function est(x) { return R.estado(x, K.fila(), K.contaId()); }
    function achar(id) { return R.achar(dados(), id); }
    /** De quando são os dados, se forem de outro dia; '' se são de hoje. */
    function lido() { var t = dados() && !doDia() ? DI.textoDados(VA.lidoEm()) : ''; return !t ? '' : 'Dados ' + t + '. ' + (VA.lendo() ? 'A atualizar…' : (K.online() ? 'Ainda não consegui atualizar.' : 'Atualizam quando houver rede.')); }
    function dizLido(cc) { var t = lido(); if (t) VA.pecas.nota(cc, t).setAttribute('data-lido', ''); }
    function souEu(nome) { return R.souEu(dados(), nome); }
    function chave(x, r) { return x.id + (r ? '|' + r.id : ''); }
    function agenda() { return !!VI && VI.ha(); }   // com a Agenda, a visita regista-se nela, e aqui o que se passou num orçamento
    function rotuloNota() { return agenda() ? 'Registar follow-up ou reunião' : dados().reunioesOk ? R.TITULO : 'Registar visita'; }
    /** Os registos desta conta, no «+» e no Hoje: [[ícone, título, descrição, data-reg, fn, o rótulo curto]]. */
    function opcoes() {
      var l = [], d = dados(); if (!podeAnotar()) return l;
      l.push(['lapis', rotuloNota(), agenda() ? 'O que se passou num orçamento' : 'O que se passou e o próximo follow-up', 'nota', function () { abrirEscolha('registar'); }, 'Registar']);
      if (VI && VI.pode()) l.push(['cal', 'Marcar visita', 'Construtora, arquiteto, promotor ou formação', 'visita', function () { VI.abrirNova(); }, 'Visita']);
      if (REU && REU.pode()) l.push([agenda() ? 'guia' : 'cal', 'Marcar reunião', agenda() ? 'Sobre um orçamento' : 'Dia, hora, local e com quem', 'reuniao', function () { abrirEscolha('marcar'); }, 'Reunião']);
      if (d.mercadoOk) l.push(['obra', 'Novo projeto', 'Uma obra que ainda não nos consultou', 'projeto', function () { MK.abrirNovo(); }, 'Novo projeto']);
      return l;
    }
    function podeAnotar() { var d = dados(); return !!d && d.comandos; }

    // ── Peças ──
    function cartao(id, titulo) {
      var s = el('section', 'mvb-cartao vld-sec'), h = el('div', 'mvb-cartao-h'), h2 = el('h2', null, titulo); s.id = id; h2.id = id + '-t';
      s.setAttribute('aria-labelledby', h2.id); h.appendChild(h2); s.appendChild(h);
      return s;
    }
    function calmo(s, id, texto) {
      var p = el('p', 'mvb-linha hd-ti-calmo'), ci = el('span', 'mvb-selo pos'); p.id = id;
      ci.setAttribute('aria-hidden', 'true'); ci.appendChild(ic('ok')); p.appendChild(ci);
      p.appendChild(el('span', 'mvb-linha-t', texto)); s.appendChild(p);
    }
    /** Uma linha do Hoje, com selo; x: { id, icone, titulo, sub, neg, n, fn }. */
    function linhaHoje(x) {
      var b = bt('mvb-linha vld-linha'), si = el('span', 'mvb-selo' + (x.n != null ? ' neu' : '')), t = el('span', 'mvb-linha-t'); b.id = x.id; b.setAttribute('data-k', x.id);
      si.setAttribute('aria-hidden', 'true'); si.appendChild(ic(x.icone)); b.appendChild(si); t.appendChild(el('b', null, x.titulo)); if (x.sub) t.appendChild(el('small', x.neg ? 'neg' : null, x.sub)); b.appendChild(t);
      if (x.n != null) b.appendChild(el('span', 'mvb-linha-v', String(x.n))); b.appendChild(ic('chev')); b.addEventListener('click', x.fn); return b;
    }
    /** Não se sabe (a leitura é de outro dia, ou não chegou): a ler, ou o porquê. */
    function semSaber(s, oQue, noHoje) {
      if (VA.lendo()) { VA.pecas.esqueleto(s); return; }
      s.appendChild(el('p', 'mv-nada vld-msg', K.online() ? (VA.erro() || 'Não consegui ler ' + oQue + '. ' + (noHoje ? 'Toca na data para tentar outra vez.' : 'Para tentar outra vez, volta ao Hoje e toca na data.')) : 'Quando houver rede, vês aqui ' + oQue + '.'));
    }

    // ── O Hoje ──
    function desenharHoje(v) {
      var d = doDia(), val = VA.itens(), h = K.hd.heroi(v, {}), frase = self.DOE_MOVEL_FRASE_DO_DIA ? self.DOE_MOVEL_FRASE_DO_DIA(hoje()) : '';
      if (frase) { var pf = el('p', 'mvb-heroi-sub', frase); pf.id = 'com-frase'; h.appendChild(pf); }
      var w0 = el('div', 'mvb-acoes hd-acoes'), acao = function (k, nome, rot, fn) {
        var b = bt('mvb-acao'), sp = el('span'); sp.setAttribute('aria-hidden', 'true'); sp.appendChild(ic(nome)); b.appendChild(sp); b.appendChild(document.createTextNode(rot)); b.setAttribute('data-k', 'ac-' + k); b.setAttribute('data-reg', k); b.addEventListener('click', fn); w0.appendChild(b);
      };
      var ops = {}; opcoes().forEach(function (o) { ops[o[3]] = o; });
      ['nota', 'reuniao'].forEach(function (k) { if (ops[k]) acao(k, ops[k][0], ops[k][5], ops[k][4]); });
      acao('contactos', 'pessoa', 'Contactos', function () { K.irContactos(); });
      if (ops.projeto) acao('projeto', ops.projeto[0], ops.projeto[5], ops.projeto[4]);
      if (val.length) acao('validar', 'ok', 'Validar', function () { VA.abrirPrimeiro(); });
      var crit = VA.temCriticos();   // quem é do Comercial e aprova o nível 3 dos mapas não perde os Críticos
      if (crit) acao('criticos', 'critico', 'Críticos', function () { VA.abrirCriticos(); });
      if (w0.children.length > 4) w0.className += ' muitas';
      h.appendChild(w0);
      var w = K.hd.corpo(v); K.hd.erro(w); K.hd.faixas(w, true); paradas(w);
      if (!d) { var s = cartao('com-resumo', 'O teu dia'); semSaber(s, 'o teu dia', true); w.appendChild(s); var v0 = dados(); if (v0 && lido()) w.appendChild(cartaoNumeros(v0, O.resumo(v0))); }
      else { var r = O.resumo(d); w.appendChild(cartaoDia(d, r)); w.appendChild(cartaoNumeros(d, r)); var pr = agenda() ? VI.proximas(r.todos) : REU && REU.proximas(PROXIMAS); if (pr) w.appendChild(pr); }
      w.appendChild(val.length ? VA.seccao(VALIDAR_NO_HOJE, {}) : VA.avisosCartao());
      if (crit) w.appendChild(VA.seccaoCriticos());
    }
    /** «O teu dia» (ou o da equipa): os follow-ups, as reuniões e o Market Place. */
    function cartaoDia(d, r) {
      var s = cartao('com-resumo', r.todos ? 'O dia da equipa' : 'O teu dia'), n = 0, junta = function (x) { s.appendChild(linhaHoje(x)); n++; };
      if (!d.lista) { semSaber(s, 'os follow-ups', true); n++; }
      if (r.fu) junta({ id: 'b-com-fu', icone: 'tel', titulo: r.fu.titulo, sub: r.fu.sub, neg: r.fu.neg, fn: function () { K.irPropostas(r.todos ? 'todos' : 'meus', 'hoje'); } });
      (REU ? REU.noDia(POR_REGISTAR) : []).forEach(function (x) { junta({ id: 'b-com-re-' + x.id, icone: 'cal', titulo: x.titulo, sub: x.sub, fn: x.fn }); });
      (agenda() ? VI.noDia(POR_REGISTAR, r.todos) : []).forEach(function (x) { junta({ id: 'b-com-vi-' + x.id, icone: 'cal', titulo: x.titulo, sub: x.sub, fn: x.fn }); });
      if (r.mk) junta({ id: 'b-com-mk', icone: 'obra', titulo: r.mk.titulo, sub: r.mk.sub, neg: r.mk.neg, fn: function () { if (r.mk.id) MK.abrir(r.mk.id); else K.irPropostas('mkt', 'hoje'); } });
      if (!n) calmo(s, 'com-dia-nada', 'Nada marcado para hoje.');
      return s;
    }
    /** «Orçamentos»: quantos são, e o toque abre-os. Os números são os das listas (orcamentos.js). */
    function cartaoNumeros(d, r) {
      var s = cartao('com-numeros', 'Orçamentos'), junta = function (k, icone, titulo, sub, n, amb, fil) { s.appendChild(linhaHoje({ id: 'b-com-' + k, icone: icone, titulo: titulo, sub: sub, n: n, fn: function () { K.irPropostas(amb, fil); } })); };
      dizLido(s);
      if (!d.lista) semSaber(s, 'os orçamentos', true);
      else {
        if (r.temMeus) junta('meus', 'guia', 'Os meus em curso', '', r.meus, 'meus');
        junta('todos', 'lista', 'Todos em curso', r.semDono ? r.semDono + ' ainda sem responsável' : '', r.curso, 'todos');
        if (r.semResposta) junta('sr', 'relogio', 'Sem resposta do cliente', '', r.semResposta, r.todos ? 'todos' : 'meus', 'sr');
      }
      if (d.mercado) junta('mkt', 'obra', 'Market Place', 'Ainda não nos consultaram', r.mercado, 'mkt'); else semSaber(s, 'o Market Place', true);
      return s;
    }
    /** O que o servidor recusou (registos e reuniões), à vista mesmo que a proposta já não venha nas listas (arquivada): o texto não se perde calado. */
    function paradas(w) {
      K.fila().filter(function (q) { return q.tipo === 'val' && (q.accao === 'nota' || q.accao === 'reuniao' || q.accao === 'mercado' || q.accao === 'visita') && q.contaId === K.contaId() && q.estado === 'parado'; }).forEach(function (q) {
        var reu = q.accao === 'reuniao', vis = q.accao === 'visita', mkt = q.accao === 'mercado', de = mkt ? self.DoeMovelMercado.nomeDe(q) : q.campos.obra;
        var f = VA.pecas.faixa('neg', 'alerta', q.erro || 'o servidor não aceitou', (vis ? 'A visita a ' : reu ? 'A reunião de ' : 'O registo de ') + de + ' não entrou'), t = f.querySelector('.mv-faixa-t'), b = bt('mv-faixa-b', vis ? 'Ver a visita' : reu ? 'Ver a reunião' : 'Ver o registo');
        b.setAttribute('data-k', 'com-parada-' + q.id); b.addEventListener('click', function () { (mkt ? MK : vis ? VI : reu ? REU : api).verDaFila(q); }); t.appendChild(document.createElement('br')); t.appendChild(b); w.appendChild(f);
      });
    }

    // ── «Registar» e «Marcar reunião»: de que orçamento? ──
    /** Os meus primeiro, depois os da equipa, com pesquisa. `para`: 'registar' ou 'marcar'. */
    function abrirEscolha(para) {
      var m = para === 'marcar', d = dados(), ls = ((d && d.lista) || []).filter(function (x) { return O.emCurso(x) && x.propId && (m || est(x) !== 'enviar'); }).sort(function (a, b) { return a.obra.localeCompare(b.obra, 'pt') || a.cliente.localeCompare(b.cliente, 'pt'); });
      if (!podeAnotar() || (m && !(REU && REU.pode()))) { K.toast('Por agora, faz isto no computador.'); return; }
      var f = K.folha({ b: true, alta: true, titulo: m ? 'Marcar reunião' : rotuloNota(), sub: ls.length ? 'De que orçamento?' : '',
        corpo: function (cc) {
          var w = el('div'), pinta = function (q) {
            limpar(w); var l = ls.filter(function (x) { return O.achaOrc(x, q); });
            [['Os meus', l.filter(function (x) { return x.meu; })], ['Da equipa', l.filter(function (x) { return !x.meu; })]].forEach(function (g) {
              if (!g[1].length) return; w.appendChild(ORC.rotulo(g[0])); g[1].slice(0, ORC.RESULTADOS).forEach(function (x) { w.appendChild(ORC.linha(x, { est: true, curta: true, k: 'com-e', fn: function () { if (m) REU.abrirForm('marcar', x); else abrirNota(x, {}); } })); });
              if (g[1].length > ORC.RESULTADOS) VA.pecas.nota(w, 'Há mais ' + (g[1].length - ORC.RESULTADOS) + ': procura pelo nome.');
            });
            if (ls.length && !l.length) { var n = el('p', 'mv-vazio', ORC.SEM_NOME); n.id = 'com-e-nada'; w.appendChild(n); }
          };
          if (ls.length) { dizLido(cc); cc.appendChild(ORC.pesquisa('com-e-q', '', ORC.PROCURAR, pinta)); cc.appendChild(w); pinta(''); return; }
          var p = el('p', 'mv-folha-txt', d && d.lista ? 'Não há orçamentos em curso. Se falta algum, vê-o no computador.' : (K.online() ? 'Ainda não consegui ler os orçamentos de hoje. Tenta daqui a pouco.' : 'Sem rede não vejo os orçamentos de hoje. Tenta quando houver rede, ou no computador.')); p.id = 'com-escolha-txt'; cc.appendChild(p);
        } });
      if (f) f.setAttribute('data-dono', 'com-escolha');
    }
    // ── Registar: o que se passou e o próximo follow-up ──
    /** o: { texto, tipo, reuniao (o que se decidiu nela) }. «Voltar» vai para a ficha do orçamento (ou da reunião). Depois de
        uma recusa abre-se SEMPRE o que não entrou (guardar outro por cima apagava-o), e a escolha faz-se outra vez. */
    function abrirNota(x, o) {
      var q = o.texto == null && R.parada(K.fila(), K.contaId(), x); if (q) { rever(q, x, o.reuniao); return; }
      var des = S.textos[chave(x, o.reuniao)], guardado = o.texto != null ? o.texto : (des ? des.texto : ''), c = doDia(), d = { hoje: hoje(), datas: c ? c.datas : {} };
      var ts = R.tipos(dados()), t = o.reuniao ? 'REUNIAO' : (o.tipo || (des && des.tipo) || ts[0][0]); if (!ts.some(function (y) { return y[0] === t; })) t = ts[0][0];
      S.nota = { n: O.irmas(dados(), x).length, x: x, d: d, px: R.escolhaValida(x, d, des && o.texto == null ? des.px : null), tipo: t, tipos: o.reuniao ? [] : ts, reuniao: o.reuniao || null, texto: guardado, inicial: guardado,
        sair: o.reuniao ? function () { REU.abrir(o.reuniao.id); } : function () { if (achar(x.id)) ORC.abrirFicha(x.id); else K.fecharFolha(); } }; mostrarNota();
    }
    /** O registo recusado volta à folha com o texto, o tipo e a reunião dele; se a reunião já foi cancelada ou registada, fica um registo
        da proposta. `reuniao`: a reunião de onde se veio (se o que não entrou não é dela, diz-se). */
    function rever(q, x, reuniao) {
      var c = q.campos, r = /^reuniao-/.test((((q.details || {}).actual) || {}).situacao || '') ? null : c.reuniao, des = r || !c.reuniaoId ? S.textos[chave(x, r)] : null;
      if (reuniao && r && r.id === reuniao.id) r = reuniao; else if (reuniao) K.toast('Este registo da proposta não entrou: guarda-o primeiro, e depois o desta reunião.', { ms: 6000 });
      abrirNota(x, { texto: des ? des.texto : c.texto, tipo: des ? des.tipo : c.tipo, reuniao: r });
    }
    function mostrarNota() {
      var n = S.nota; if (!n) return;
      var f = K.folha({ b: true, alta: true, titulo: n.reuniao ? 'Registar a reunião' : rotuloNota(), sub: n.x.obra + ' · ' + (n.x.cliente || 'sem cliente'),
        corpo: function (cc) {
          var lb = el('label', 'mv-lh', R.tipoDe(n.tipo)[2]), ta = el('textarea', 'mv-campo curto'), er = el('p', 'mv-erro vld-erro', ''), p = el('p', 'mv-folha-txt', ''); lb.htmlFor = ta.id = 'c-com-nota';
          ta.maxLength = R.TEXTO_MAX; ta.value = n.texto; ta.setAttribute('autocapitalize', 'sentences'); ta.setAttribute('aria-describedby', 'com-nota-erro com-nota-txt');
          ta.addEventListener('input', function () { n.texto = ta.value; if (!er.hidden) erroNota(); });
          er.id = 'com-nota-erro'; er.setAttribute('role', 'alert'); er.hidden = true; p.id = 'com-nota-txt';
          lb.id = 'com-nota-l';
          if (n.tipos.length > 1) {
            var ht = el('p', 'mv-lh', 'O que foi'), g = el('div', 'mv-chips envolve'); ht.id = 'com-tipo-t'; g.id = 'com-tipo'; g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'com-tipo-t');
            n.tipos.forEach(function (y) { var b = bt('mv-chip', y[1]); b.setAttribute('data-tipo', y[0]); b.setAttribute('aria-pressed', String(n.tipo === y[0])); b.addEventListener('click', function () { n.tipo = y[0]; lb.textContent = y[2]; [].forEach.call(g.children, function (z) { z.setAttribute('aria-pressed', String(z === b)); }); }); g.appendChild(b); });
            cc.appendChild(ht); cc.appendChild(g);
          }
          cc.appendChild(lb); cc.appendChild(ta); cc.appendChild(er); if (n.x.pede) corpoProximo(cc, n); cc.appendChild(p);
        },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), b = bt('mvb-btn pri', R.botao(n.x, n.d, n.px)), v = bt('mvb-btn', 'Voltar'); b.id = 'b-com-guardar'; v.id = 'b-com-voltar';
          b.addEventListener('click', guardarNota);
          v.addEventListener('click', function () { if (porGuardar()) { perguntarSair(); return; } sairDaNota(); });
          w.appendChild(b); w.appendChild(v); pe.appendChild(w);
        },
        foco: function () { return $('c-com-nota'); }, depois: ORC.volta('data-prop', n.x.id),
        segura: function () { if (!porGuardar()) return false; perguntarSair(); return true; } });
      if (f) f.setAttribute('data-dono', 'com-nota');
      dizNota();
    }
    /** «Quando é o próximo follow-up?»: as escolhas do computador. Mudar de escolha não redesenha a folha (o texto e o foco ficam). */
    function corpoProximo(cc, n) {
      var h = el('p', 'mv-lh', 'Quando é o próximo follow-up?'), g = el('div', 'mv-chips envolve'), lb = el('label', 'mv-lh', 'Data do próximo follow-up'), inp = el('input', 'mv-in'), er = el('p', 'mv-erro vld-erro', '');
      h.id = 'com-fu-t'; g.id = 'com-fu'; g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'com-fu-t'); g.setAttribute('aria-describedby', 'com-fu-erro');
      R.opcoes(n.x, n.d).forEach(function (o) {
        var b = bt('mv-chip', o[1]); b.setAttribute('data-fu', o[0]); b.setAttribute('aria-pressed', String(n.px.k === o[0]));
        b.addEventListener('click', function () { n.px.k = o[0]; dizNota(); if (!er.hidden) erroProximo(); if (o[0] === 'data') inp.focus(); }); g.appendChild(b);
      });
      inp.type = 'date'; inp.id = 'c-com-fu'; lb.htmlFor = inp.id; lb.id = 'com-fu-l'; inp.min = n.d.hoje; inp.value = n.px.data; inp.setAttribute('aria-describedby', 'com-fu-erro');
      var mudou = function () { n.px.data = inp.value; dizNota(); if (!er.hidden) erroProximo(); }; inp.addEventListener('change', mudou); inp.addEventListener('input', mudou);
      er.id = 'com-fu-erro'; er.setAttribute('role', 'alert'); er.hidden = true;
      cc.appendChild(h); cc.appendChild(g); cc.appendChild(lb); cc.appendChild(inp); cc.appendChild(er);
    }
    /** O que a escolha muda na folha: o que está marcado, o campo da data, a frase e o botão. */
    function dizNota() {
      var n = S.nota, g = $('com-fu'); if (!n) return;
      if (g) { [].forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-fu') === n.px.k)); }); $('c-com-fu').hidden = $('com-fu-l').hidden = n.px.k !== 'data'; }
      if ($('com-nota-txt')) $('com-nota-txt').textContent = R.oQueAcontece(n.x, n.d, n.px, n.n, (dados() || { eu: {} }).eu.nome);
      if ($('b-com-guardar')) $('b-com-guardar').textContent = R.botao(n.x, n.d, n.px);
    }
    function erroProximo() { var n = S.nota, m = R.proximoInvalido(n.x, { hoje: hoje(), datas: n.d.datas }, n.px), er = $('com-fu-erro'); if (er) { er.textContent = m; er.hidden = !m; } return m; }
    function porGuardar() { return !!S.nota && !!S.nota.texto.trim() && S.nota.texto !== S.nota.inicial; }
    function sairDaNota() { var n = S.nota; S.nota = null; if (n && n.sair) n.sair(); else K.fecharFolha(); }
    function erroNota() { var m = R.textoInvalido(S.nota.texto), er = $('com-nota-erro'); if (er) { er.textContent = m; er.hidden = !m; } return m; }
    function guardarNota() {
      var n = S.nota; if (!n) return;
      var mt = erroNota(), mp = erroProximo(), i = mt ? $('c-com-nota') : (mp ? $(n.px.k === 'data' ? 'c-com-fu' : 'com-fu') : null);
      if (mt || mp) { if (i) (i.id === 'com-fu' ? i.firstChild : i).focus(); return; }
      if (est(n.x) === 'enviar') { K.toast('Já há um registo desta proposta a ser guardado. Espera que siga e guarda este.'); return; }
      S.nota = null; S.textos[chave(n.x, n.reuniao)] = { texto: n.texto, px: n.px, tipo: n.tipo }; K.fecharFolha();
      var prox = R.proximoDe(n.x, n.d, n.px), rs = R.resumoProximo({ proximo: prox });
      VA.comando({ tipo: 'nota', registo: n.tipo, reuniaoId: n.reuniao ? n.reuniao.id : '', reuniao: n.reuniao, item: Object.assign({}, n.x, { nome: '«' + R.curto(n.texto, 80) + '»' + (rs ? ' · ' + rs : '') }), dia: hoje(), texto: n.texto, proximo: prox }, 'A guardar…');
    }
    function perguntarSair() {
      var f = K.folha({ b: true, titulo: 'Sair sem guardar?', corpo: function (cc) { cc.appendChild(el('p', 'mv-folha-txt', 'Se saíres, perde-se o que escreveste e o próximo follow-up fica por marcar.')); },
        pe: function (pe) {
          var w = el('div', 'mvb-pilha'), c = bt('mvb-btn pri', 'Continuar a escrever'), s = bt('mvb-btn', 'Sair sem guardar'); c.id = 'b-com-continuar'; s.id = 'b-com-sair';
          c.addEventListener('click', mostrarNota); s.addEventListener('click', function () { S.nota = null; K.fecharFolha(); }); w.appendChild(c); w.appendChild(s); pe.appendChild(w);
        } });
      if (f) f.setAttribute('data-dono', 'com-sair');
    }

    function redesenhar() { if (ORC) ORC.redesenhar(); }

    // ── O que o servidor disse a uma nota (validar-ecra.js, aoResultado) ──
    function aoResultado(q, res, data) {
      var id = String(q.registoId).slice(R.PREFIXO.length);
      if (res.estado === 'entregue') { delete S.textos[id + (q.campos.reuniaoId ? '|' + q.campos.reuniaoId : '')]; if (data && data.comercial) R.marcarNota(data.comercial, id, q.resposta); ORC.esquecer('o:' + id); K.toast(R.entregue(q), { ms: 6000 }); }
      else if (res.estado === 'parar') { if (data && data.comercial) R.marcarActual(data.comercial, id, (q.details || {}).actual); K.toast(q.campos.obra + ': ' + (q.erro || 'o registo não entrou'), { ms: 6000 }); }
    }
    /** «Ver» um registo parado em «Por enviar»: o texto volta à folha, mesmo que a proposta já não venha na leitura; se a reunião dele já
        foi cancelada ou registada, fica um registo da proposta. */
    function verDaFila(q) { K.irHoje(); var x = achar(String(q.registoId).slice(R.PREFIXO.length)) || R.daFila(q); if (x && dados()) rever(q, x, null); }

    var ROT = { 'v-propostas': 'Orçamentos', 'v-contactos': 'Contactos', 'v-agenda': 'Agenda' };
    var api = { VISTAS: ['v-propostas', 'v-contactos', 'v-agenda'], temAgenda: function () { return ativo() && agenda(); }, ROTULO: ROT, TITULO: ROT, ativo: ativo, desenharHoje: desenharHoje, desenhar: function (v) { if (ativo()) (v === 'v-agenda' ? VI : ORC).desenhar(v); }, abrirEm: function (amb, fil) { ORC.abrirEm(amb, fil); }, abrirContactos: function () { ORC.abrirContactos(); }, podeAnotar: podeAnotar, opcoes: opcoes, abrirEscolha: abrirEscolha,
      redesenhar: redesenhar, aoResultado: aoResultado, verDaFila: verDaFila, aoSair: function () { S = novo(); ORC.aoSair(); if (REU) REU.aoSair(); if (MK) MK.aoSair(); if (VI) VI.aoSair(); } };
    VA.ligar('nota', api);
    Object.assign(C, { dados: dados, doDia: doDia, lido: lido, dizLido: dizLido, hoje: hoje, achar: achar, souEu: souEu, abrirNota: abrirNota, podeAnotar: podeAnotar, rotuloNota: rotuloNota, cartao: cartao, semSaber: semSaber, calmo: calmo });
    ORC = C.ORC = self.DoeMovelOrcamentosEcra.criar(K, C); REU = C.REU = self.DoeMovelReunioesEcra.criar(K, C); MK = C.MK = self.DoeMovelMercadoEcra.criar(K, C); VI = C.VI = self.DoeMovelVisitasEcra.criar(K, C);
    return api;
  }
  self.DoeMovelComercialEcra = { criar: criar };
}());
