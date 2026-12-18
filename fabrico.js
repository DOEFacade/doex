/* DOE · Telemóvel — o chefe de equipa do Fabrico regista o dia da equipa (16 dez 2026, aprovado pelo Pedro: protótipo
   movel-chefe-equipa): a lógica, sem DOM. UMD como validar.js (self.DoeMovelFab no browser, require em Node), testada contra o
   servidor real (movel-fabrico-dom.test.js). O servidor (doe-backend/supabase/functions/api/fabricoChefe.js) diz o que esta
   conta vê (GET /movel/fabrico: os dias, os esperados, os ausentes, quem pode marcar, as OPs e o que já está registado, com as
   regras do computador e o retrato que o computador calcula) e escreve o registo (POST /movel/fabrico/registo e /anular) no
   MESMO sítio do computador (op.timeLogs, com `via: 'movel'`). Aqui só se monta o formulário, se dizem os avisos e se leva o
   comando pela fila. Regras desta página:
   - nenhuma regra de quem pode: as pessoas marcáveis, os setores e as OPs são as do servidor;
   - os avisos (horas noutro setor, horas por OP diferentes do total, sem quantidade) NÃO travam; o que o servidor recusa
     (mais de 24 h por pessoa no dia) diz-se antes e não se envia;
   - uma quantidade vazia é «não sei» e vai como null, nunca 0;
   - o dia já registado nesse setor (no computador ou no telemóvel) abre-se só para ver;
   - sem a lista de esperados do computador (16 dez 2026, `reserva` no setor do dia), regista-se na mesma: aparecem as pessoas
     da equipa, ninguém marcado, e marca-se quem esteve (o servidor só aceita a equipa);
   - um comando leva um pedidoId próprio, igual em cada tentativa; o registoId é o que o servidor vai dar ('fhm-' + pedidoId),
     por isso o «Anular» de um registo ainda por enviar tira-o da fila.
   Registar por equipa (18 dez 2026, entrega 2 do Diretor de Fabrico, fatia 3): o PROD_DIR e o PROD_RESP regista o dia de QUALQUER
   equipa ativa do Fabrico pelo MESMO formulário. A leitura é `GET /movel/fabrico?equipa=<id>` (o que o chefe dessa equipa veria,
   com `diretor: { equipaId, equipaNome, chefeNome }`); o comando é o do chefe com `equipaId` (o servidor decide: papel lido do
   estado, equipa ativa do Fabrico, autor sempre a conta do Diretor; `porEquipaId` no registo). Na fila vai o mesmo tipo 'fab', com
   `campos.equipaId`: cada equipa só vê os seus pendentes. A cópia vive noutra chave (`doeMovel.fabricoDir`), nunca na do chefe. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./diario.js'), require('./material.js'));
  else raiz.DoeMovelFab = fabrica(raiz.DoeMovelDiario, raiz.DoeMovelPm);
}(typeof self !== 'undefined' ? self : this, function (D, M) {
  'use strict';
  var ROTA = '/movel/fabrico', ROTA_REG = '/movel/fabrico/registo', ROTA_ANU = '/movel/fabrico/anular', FUNC = 'fabrico', LS = 'doeMovel.fabrico', LS_DIR = 'doeMovel.fabricoDir', LIMITE_COPIA = 400 * 1024;
  var LIMITES = { motivo: 200, horasLinha: 1000, feito: 10000000, linhas: 30, presentes: 60 };   // LIMITES_FABRICO (fabricoChefe.js)
  var EM_BREVE = 'Registar o dia pelo telemóvel chega em breve. Por agora, no computador.';
  var SEM_LISTA = 'Sem lista de esperados: marca quem esteve.';
  var A_PREPARAR = 'O registo do dia pelo telemóvel ainda está a ser preparado no servidor. Fica no telemóvel; tento mais tarde.';
  var RECUSA = {
    SEM_EQUIPA: 'Esta conta não chefia nenhuma equipa do Fabrico.',
    CONTA_EXTERNA: 'Esta conta é externa.',
    SEM_PERFIL: 'A tua conta não está ligada a nenhuma pessoa activa no DOE. Pede à administração.',
    PAPEL_SEM_ESCRITA: 'O teu papel (só leitura) não regista horas.',
  };
  var CODIGOS_RECUSA = Object.keys(RECUSA);
  var MENSAGENS = {
    JA_REGISTADO: 'Este dia já está registado neste setor.',
    PASSA_24H: 'Passaria de 24 h nesse dia.',
    MAIS_24H_PESSOA: 'Mais de 24 horas por pessoa num dia?',
    PESSOA: 'Há pessoas que não podes marcar neste setor.',
    OP: 'Uma das OPs já não está em curso.',
    OP_REPETIDA: 'A mesma OP aparece duas vezes.',
    SETOR: 'Só registas no setor da equipa.',
    EQUIPA_INVALIDA: 'Essa equipa já não está ativa no Fabrico.',
    SEM_PAPEL_FABRICO: 'Só o Diretor de Fabrico e o Responsável de Produção registam por outra equipa.',
    SEM_RETRATO: 'Falta a lista de quem estava esperado neste dia (vem do computador). Regista no computador.',
    FORA_DA_JANELA: 'No telemóvel registam-se só os últimos 7 dias úteis.',
    DIA_FUTURO: 'Esse dia ainda não chegou.',
    NAO_PODE_ANULAR: 'No telemóvel só anulas o que registaste, no próprio dia. Depois disso, no computador.',
    JA_ANULADO: 'Esse registo já estava anulado.',
    NAO_ENCONTRADO: 'Esse registo já não existe.',
    ID_EM_USO: 'Este pedido já tinha sido usado noutro. Apaga-o e faz outra vez.',
    ID_ALHEIO: 'Isso é de outra pessoa.',
    TEXTO_PERIGOSO: 'O texto tem uma parte que não posso gravar. Tira-a.',
  };
  var PARAR = ['JA_REGISTADO', 'PASSA_24H', 'MAIS_24H_PESSOA', 'PESSOA', 'OP', 'OP_REPETIDA', 'SETOR', 'SEM_RETRATO', 'FORA_DA_JANELA', 'DIA_FUTURO', 'NAO_PODE_ANULAR',
    'JA_ANULADO', 'NAO_ENCONTRADO', 'ID_EM_USO', 'ID_ALHEIO', 'TEXTO_PERIGOSO', 'EQUIPA_INVALIDA', 'SEM_PAPEL_FABRICO', 'VALIDATION_ERROR', 'FORBIDDEN', 'SEM_EQUIPA', 'CONTA_EXTERNA', 'SEM_PERFIL', 'PAPEL_SEM_ESCRITA'];

  function lista(v) { return Array.isArray(v) ? v : []; }
  function copia(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function uuid(novoId) { return String(novoId ? novoId() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, ''); }
  function novoPedidoId(novoId) { return ('fab-' + uuid(novoId)).slice(0, 64); }
  /** O registoId que o servidor dá a um pedido (registoIdDe, fabricoChefe.js). */
  function registoIdDe(pedidoId) { return ('fhm-' + pedidoId).slice(0, 80); }
  function arred(n) { return Math.round(n * 100) / 100; }
  /** «7,5» ou «7.5» → 7.5; vazio → null; outra coisa → NaN. */
  function num(v) { if (v == null) return null; var s = String(v).trim().replace(',', '.'); if (s === '') return null; var n = Number(s); return isFinite(n) ? n : NaN; }
  /** 7.5 → «7,5»; 40 → «40». */
  function h(n) { var r = arred(Number(n) || 0); return String(r).replace('.', ','); }

  // ── Quem tem o registo do dia ──
  function disponivel(funcs) { return lista(funcs).indexOf(FUNC) >= 0; }

  // ── A leitura ──
  function lerFabrico(deps, equipaId) { return D.pedir(deps, 'GET', equipaId ? ROTA + '?equipa=' + encodeURIComponent(equipaId) : ROTA); }
  /** O que fazer com uma leitura que falhou (a regra do «Por validar»). SEM_EQUIPA: a conta não é chefe (nada aparece, sem barulho). */
  function falha(r) {
    r = r || {};
    if (r.rede) return { tipo: 'rede', texto: r.online === false ? 'Sem rede.' : 'Não consegui falar com o servidor (rede fraca).' };
    var c = r.code || '';
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (r.status === 404 && !c)) return { tipo: 'embreve', texto: EM_BREVE, code: c };
    if (CODIGOS_RECUSA.indexOf(c) >= 0) return { tipo: 'recusa', texto: r.message || RECUSA[c], code: c, tirar: c !== 'SEM_PERFIL' };
    if (c === 'DEMASIADOS_PEDIDOS' || r.status === 429) { var s = (r.retryAfter > 0 ? r.retryAfter : 60); return { tipo: 'repetir', code: c || 'DEMASIADOS_PEDIDOS', retryAfter: s, texto: 'Demasiados pedidos seguidos. Volto a ler daqui a ' + D.textoEspera(s) + '.' }; }
    if (c === 'DB_INDISPONIVEL' || r.status >= 500 || r.status === 0) return { tipo: 'repetir', code: c, retryAfter: r.retryAfter || 0, texto: 'O servidor está ocupado. Volto a ler daqui a pouco.' };
    var m = D.mensagemDiario(r);
    if (m.accao === 'login') return { tipo: 'login', texto: m.texto, code: c, revogado: !!m.revogado };
    return { tipo: 'erro', code: c, texto: r.message || 'Não consegui ler o dia da equipa.' };
  }
  /** A cópia de uma leitura: só o que a página usa. null se a forma não se conhece. */
  function fundir(r) {
    if (!r || typeof r !== 'object' || !r.chefe || !Array.isArray(r.dias)) return null;
    var dr = r.diretor && typeof r.diretor === 'object' && typeof r.diretor.equipaId === 'string' && r.diretor.equipaId ? r.diretor : null;
    var out = { lidoEm: String(r.lidoEm || ''), hoje: String(r.hoje || ''), comandos: r.comandos === true, retrato: r.retrato || null, chefe: r.chefe, escolherSetor: r.escolherSetor === true,
      setores: lista(r.setores), dias: lista(r.dias).filter(function (d) { return d && typeof d.dia === 'string'; }), ops: lista(r.ops).filter(function (o) { return o && typeof o.id === 'string'; }) };
    if (dr) out.diretor = { id: String(dr.id || ''), equipaId: dr.equipaId, equipaNome: String(dr.equipaNome || dr.equipaId), chefeNome: String(dr.chefeNome || '') };
    return out;
  }
  function paraGuardar(contaId, data, limite) {
    var t = JSON.stringify({ contaId: String(contaId), data: data });
    return t.length <= (limite || LIMITE_COPIA) ? { texto: t } : null;
  }
  function deGuardado(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) && o.data && Array.isArray(o.data.dias) && o.data.chefe && !o.data.diretor ? { data: o.data } : null;
  }
  /** A cópia da última equipa lida pelo Diretor (chave própria): só vale para esta conta e traz `diretor` (a equipa). */
  function deGuardadoDir(texto, contaId) {
    var o = null; try { o = JSON.parse(texto || 'null'); } catch (e) { o = null; }
    return o && o.contaId === String(contaId) && o.data && Array.isArray(o.data.dias) && o.data.chefe && o.data.diretor && o.data.diretor.equipaId ? { data: o.data } : null;
  }
  /** O id da equipa de um registo em nome de outra (o Diretor): '' no do chefe. */
  function eqDe(d) { return d && d.diretor ? d.diretor.equipaId : ''; }
  /** «Lista de quem era esperado: atualizada às 18:05» (o retrato que o computador enviou; é o que o servidor tem). '' sem hora. */
  function retratoTxt(d, agora) {
    var t = Date.parse(d && d.retrato ? d.retrato.geradoEm : ''); if (isNaN(t)) return '';
    var x = new Date(t), a = agora || new Date(), hh = ('0' + x.getHours()).slice(-2) + ':' + ('0' + x.getMinutes()).slice(-2);
    var mesmo = x.getFullYear() === a.getFullYear() && x.getMonth() === a.getMonth() && x.getDate() === a.getDate();
    return 'Lista de quem era esperado, vinda do computador: atualizada ' + (mesmo ? 'às ' + hh : 'a ' + x.getDate() + '/' + (x.getMonth() + 1) + ' às ' + hh) + '.';
  }

  // ── O que a página mostra ──
  function setorDe(d, centroId) { return lista(d && d.setores).filter(function (s) { return s.centroId === centroId; })[0] || null; }
  function setorNome(d, centroId) { var s = setorDe(d, centroId); return s ? s.nome : 'Setor'; }
  function postoNome(d, centroId, postoId) { var s = setorDe(d, centroId), p = s ? lista(s.postos).filter(function (x) { return x.id === postoId; })[0] : null; return p ? p.nome : ''; }
  function opDe(d, id) { return lista(d && d.ops).filter(function (o) { return o.id === id; })[0] || null; }
  /** «OP 26-109 · PHX» */
  function tituloOp(o) { return o ? [o.rotulo || 'OP', o.obra].filter(Boolean).join(' · ') : 'OP'; }
  function diaDe(d, dia) { return lista(d && d.dias).filter(function (x) { return x.dia === dia; })[0] || null; }
  function celula(d, dia, centroId) { var x = diaDe(d, dia); return x ? lista(x.setores).filter(function (s) { return s.centroId === centroId; })[0] || null : null; }
  /** «Hoje» · «Ontem» · «Segunda, 15 dez» */
  function nomeDia(dia, hoje) {
    if (dia === hoje) return 'Hoje';
    var a = Date.parse(dia + 'T12:00:00Z'), b = Date.parse(hoje + 'T12:00:00Z');
    if (Math.round((b - a) / 86400000) === 1) return 'Ontem';
    return D.textoDiaLongo(dia);
  }
  /** A frase do herói: «Corte · equipa Corte A» (as equipas e os seus setores). */
  function subHeroi(d) {
    if (!d || !d.chefe) return '';
    var eqs = lista(d.chefe.equipas);
    if (d.chefe.semSetor) return eqs.map(function (e) { return 'equipa ' + e.nome; }).join(' · ') + ' · sem setor';
    var setores = []; eqs.forEach(function (e) { var n = setorNome(d, e.centroId); if (setores.indexOf(n) < 0) setores.push(n); });
    return setores.join(', ') + ' · ' + eqs.map(function (e) { return 'equipa ' + e.nome; }).join(', ');
  }
  /** Os comandos ainda não entregues desta conta. */
  function pendentes(fila, contaId, equipaId) { return lista(fila).filter(function (q) { return q && q.tipo === 'fab' && q.contaId === contaId && q.estado !== 'entregue' && ((q.campos && q.campos.equipaId) || '') === (equipaId || ''); }); }
  /** O setor do dia pode registar-se: com a lista do computador (o dia tem retrato) ou com a equipa de reserva do servidor. */
  function registavel(x, s) { return !!(x && s && (x.retrato || s.reserva === true)); }
  /** O dia e setor vêm sem a lista de esperados (a equipa de reserva do servidor). */
  function semLista(d, dia, centroId) { var c = celula(d, dia, centroId); return !!(c && c.reserva === true); }
  /** Na reserva (sem a lista do computador), o dia e setor é sugerido em «Por registar» só quando o servidor o diz (`sugerido`:
      hoje, ou um dia em que o setor já tem horas; revisão de 16 dez 2026). Um servidor de antes, sem o campo: só hoje. */
  function sugerido(d, x, s) { return s.reserva !== true || (s.sugerido === undefined ? x.dia === d.hoje : s.sugerido === true); }
  /** «Por registar»: cada dia e setor sem registo, com alguém esperado ou uma OP planeada (o mais recente primeiro); sem a lista
      do computador, só os sugeridos e com alguém na equipa (nunca dias × setores todos); uma equipa sem setor e sem onde ter
      registado tem uma linha só, «Hoje · escolhe o setor» (`escolherSetor`). Os por enviar saem daqui (vão para «Registado»,
      «por enviar»). [{ k, dia, centroId, titulo, sub, n, semLista }] */
  function porRegistar(d, fila, contaId) {
    if (!d) return [];
    var pend = {}; pendentes(fila, contaId, eqDe(d)).forEach(function (q) { if (q.accao === 'registo' && q.estado !== 'parado') pend[q.campos.dia + '|' + q.campos.centroId] = true; });
    var out = [];
    if (d.escolherSetor) {
      var xh = diaDe(d, d.hoje), sh = xh ? lista(xh.setores).filter(function (s) { return registavel(xh, s) && lista(s.outras).length; }) : [];
      var jaHoje = Object.keys(pend).some(function (k) { return k.indexOf(d.hoje + '|') === 0; }) || (xh && lista(xh.setores).some(function (s) { return s.registado; }));
      if (sh.length && !jaHoje) {
        var ne = lista(sh[0].outras).length;
        out.push({ k: 'pr-' + d.hoje + '-escolher', dia: d.hoje, centroId: sh[0].centroId, n: ne, semLista: true, escolherSetor: true,
          titulo: nomeDia(d.hoje, d.hoje) + ' · escolhe o setor', sub: 'equipa de ' + ne + ' · sem lista' });
      }
    }
    lista(d.dias).forEach(function (x) {
      lista(x.setores).forEach(function (s) {
        // sem o retrato desse dia e sem a equipa de reserva (o servidor de antes) não se sabe quem pode estar: fica de fora
        if (!registavel(x, s) || s.registado || pend[x.dia + '|' + s.centroId] || !sugerido(d, x, s)) return;
        var reserva = s.reserva === true, n = reserva ? lista(s.outras).length : lista(s.esperados).length;
        if (!n && (reserva || !lista(s.ops).length)) return;
        var ops = lista(s.ops).map(function (id) { var o = opDe(d, id); return o ? o.rotulo : ''; }).filter(Boolean);
        out.push({ k: 'pr-' + x.dia + '-' + s.centroId, dia: x.dia, centroId: s.centroId, n: n, semLista: reserva,
          titulo: nomeDia(x.dia, d.hoje) + ' · ' + setorNome(d, s.centroId),
          sub: [reserva ? 'equipa de ' + n + ' · sem lista' : n + (n === 1 ? ' esperado' : ' esperados')].concat(ops.slice(0, 3)).join(' · ') + (ops.length > 3 ? ' · +' + (ops.length - 3) : '') });
      });
    });
    return out;
  }
  /** «Que dia?» (o «+ Registar»): os dias e setores que se podem abrir. Com a lista do computador, ou numa equipa com setor, cada
      dia e setor; numa equipa sem setor na reserva, os setores sugeridos ou já com registos e, num dia sem nenhum, uma linha só
      para o dia que abre no primeiro setor (escolhe-se no formulário), nunca os setores todos. [{ k, dia, centroId, por, escolher }]
      (`por`: a entrada de «Por registar», ou null = já registado, abre para ver). */
  function diasRegistar(d, fila, contaId) {
    if (!d) return [];
    var pr = porRegistar(d, fila, contaId), out = [];
    var prDe = function (dia, cid) { return pr.filter(function (y) { return y.dia === dia && y.centroId === cid && !y.escolherSetor; })[0] || null; };
    lista(d.dias).forEach(function (x) {
      var cand = lista(x.setores).filter(function (s) { return registavel(x, s); });
      var soltos = d.chefe && d.chefe.semSetor ? cand.filter(function (s) { return s.reserva === true && !s.sugerido && !s.registado && !lista(s.registos).length; }) : [];
      cand.filter(function (s) { return soltos.indexOf(s) < 0; }).forEach(function (s) {
        out.push({ k: 'dia-' + x.dia + '-' + s.centroId, dia: x.dia, centroId: s.centroId, por: prDe(x.dia, s.centroId), escolher: false });
      });
      if (soltos.length && soltos.length === cand.length && lista(soltos[0].outras).length) {
        out.push({ k: 'dia-' + x.dia + '-escolher', dia: x.dia, centroId: soltos[0].centroId, escolher: true,
          por: { sub: 'equipa de ' + lista(soltos[0].outras).length + ' · sem lista · escolhe o setor' } });
      }
    });
    return out;
  }
  /** «Registado»: os registos dos dias (do computador ou do telemóvel) e os por enviar desta conta; o mais recente primeiro.
      [{ k, dia, centroId, registoId, titulo, sub, horas, via, podeAnular, porEnviar, parado, q, g }] */
  function registados(d, fila, contaId) {
    if (!d) return [];
    var out = [], anulando = {};
    pendentes(fila, contaId, eqDe(d)).forEach(function (q) { if (q.accao === 'anular' && q.estado !== 'parado') anulando[q.campos.registoId] = true; });
    pendentes(fila, contaId, eqDe(d)).forEach(function (q) {
      if (q.accao !== 'registo' || anulando[q.registoId]) return;
      var c = q.campos, tot = arred(lista(c.linhas).reduce(function (s, l) { return s + (Number(l.horas) || 0); }, 0));
      out.push({ k: 'rg-' + q.registoId, dia: c.dia, centroId: c.centroId, registoId: q.registoId, horas: tot, via: 'movel', porEnviar: q.estado !== 'parado', parado: q.estado === 'parado', q: q, daEquipa: true,
        titulo: nomeDia(c.dia, d.hoje) + ' · ' + setorNome(d, c.centroId) + (c.postoId && postoNome(d, c.centroId, c.postoId) ? ' › ' + postoNome(d, c.centroId, c.postoId) : ''),
        sub: [lista(c.presentesIds).length + ' pessoas'].concat(lista(c.linhas).map(function (l) { var o = opDe(d, l.opId); return (o ? o.rotulo : 'OP') + ' (' + h(l.horas) + ' h' + (l.feito != null ? ' · ' + h(l.feito) + ' ' + ((o && o.unidade) || 'un') : '') + ')'; })).join(' · ') });
    });
    lista(d.dias).forEach(function (x) {
      lista(x.setores).forEach(function (s) {
        lista(s.registos).forEach(function (g) {
          if (anulando[g.registoId]) return;
          // daEquipa: o registo é desta equipa (feito por esta conta, ou com gente em comum); o de outro chefe no mesmo setor não fecha o dia
          out.push({ k: 'rg-' + g.registoId, dia: x.dia, centroId: g.centroId || s.centroId, registoId: g.registoId, horas: g.horas, via: g.via, podeAnular: !!g.podeAnular, g: g, daEquipa: g.daEquipa !== false,
            titulo: nomeDia(x.dia, d.hoje) + ' · ' + setorNome(d, g.centroId || s.centroId) + (g.postoId && postoNome(d, g.centroId, g.postoId) ? ' › ' + postoNome(d, g.centroId, g.postoId) : ''),
            sub: [g.pessoas + (g.pessoas === 1 ? ' pessoa' : ' pessoas')].concat(lista(g.ops).map(function (o) { return o.rotulo + ' (' + h(o.horas) + ' h' + (o.feito != null ? ' · ' + h(o.feito) + ' ' + (o.unidade || 'un') : '') + ')'; })).join(' · ') });
        });
      });
    });
    var vistos = {};
    return out.filter(function (r) { if (vistos[r.k]) return false; vistos[r.k] = true; return true; })
      .sort(function (a, b) { return a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0; });
  }
  /** «As OPs da equipa»: as do setor (planeadas na janela ou já com registos) primeiro. [{ id, titulo, sub, estado }] */
  function opsDaEquipa(d) {
    return lista(d && d.ops).filter(function (o) { return o.doSetor; }).map(function (o) {
      var feito = o.feito != null ? h(o.feito) : '0';
      return { id: o.id, titulo: tituloOp(o), estado: o.estado || '', sub: [o.desc, o.total != null ? feito + ' de ' + h(o.total) + ' ' + (o.unidade || 'un') : (o.feito != null ? feito + ' ' + (o.unidade || 'un') + ' feitos' : '')].filter(Boolean).join(' · ') };
    });
  }

  // ── O formulário «Horas do dia» ──
  /** Os esperados de uma célula, com um posto escolhido só os desse posto (o lugar do quadro do computador, fhxCelula: quem
      tem lugar só no setor, sem posto, não é esperado num posto). */
  function esperadosNoPosto(cel, postoId) { return lista(cel && cel.esperados).filter(function (p) { return !postoId || p.postoId === postoId; }); }
  /** O formulário novo de um dia e setor: os esperados marcados; as OPs planeadas nesse dia (uma só leva as horas todas). */
  function novoForm(d, dia, centroId, postoId) {
    var cel = celula(d, dia, centroId), f = { dia: dia, centroId: centroId, postoId: postoId || '', presentes: {}, extra: [], linhas: [], sujo: false, equipaId: eqDe(d), equipaNome: d && d.diretor ? String(d.diretor.equipaNome || '') : '' };
    esperadosNoPosto(cel, f.postoId).forEach(function (p) { f.presentes[p.id] = true; });
    var ops = lista(cel && cel.ops).filter(function (id) { return !!opDe(d, id); });
    f.linhas = ops.map(function (id) { return { opId: id, horas: '', feito: '' }; });
    if (f.linhas.length === 1 && possivel(d, f) > 0) f.linhas[0].horas = h(possivel(d, f));   // sem ninguém marcado (sem lista), fica vazio
    return f;
  }
  /** Mudar o posto (ou tirá-lo): os esperados voltam a ser os desse posto; o que se juntou à mão fica. */
  function mudarPosto(d, f, postoId) {
    var cel = celula(d, f.dia, f.centroId);
    f.postoId = postoId || ''; f.presentes = {};
    esperadosNoPosto(cel, f.postoId).forEach(function (p) { f.presentes[p.id] = true; });
    f.extra.forEach(function (id) { f.presentes[id] = true; });
    f.sujo = true;
    return f;
  }
  /** As pessoas à vista: os esperados (do posto), os ausentes riscados e quem se juntou. [{ id, nome, fora, motivo, marcado }] */
  function pessoasForm(d, f) {
    var cel = celula(d, f.dia, f.centroId), out = [], vistos = {};
    var junta = function (id, nome, fora, motivo) { if (vistos[id]) return; vistos[id] = true; out.push({ id: id, nome: nome, fora: !!fora, motivo: motivo || '', marcado: !!f.presentes[id] }); };
    lista(cel && cel.esperados).forEach(function (p) { junta(p.id, p.nome); });   // todos os do setor à vista; o posto decide só quem vem marcado (um toque põe)
    lista(cel && cel.fora).forEach(function (p) { junta(p.id, p.nome, true, p.motivo); });
    if (cel && cel.reserva === true) lista(cel.outras).forEach(function (p) { junta(p.id, p.nome); });   // sem lista: a equipa à vista, ninguém marcado
    var todas = lista(cel && cel.esperados).concat(lista(cel && cel.outras), lista(cel && cel.fora));
    f.extra.concat(Object.keys(f.presentes)).forEach(function (id) { var p = todas.filter(function (x) { return x.id === id; })[0]; if (p) junta(p.id, p.nome); });
    return out;
  }
  /** Quem se pode juntar com «+ outra pessoa»: as outras pessoas que o servidor deixa marcar, sem as que já estão à vista. */
  function outrasPessoas(d, f) {
    var cel = celula(d, f.dia, f.centroId), vis = {};
    pessoasForm(d, f).forEach(function (p) { vis[p.id] = true; });
    return lista(cel && cel.esperados).concat(lista(cel && cel.outras)).filter(function (p) { return !vis[p.id]; })
      .sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome)); });
  }
  function presentesIds(d, f) { return pessoasForm(d, f).filter(function (p) { return p.marcado; }).map(function (p) { return p.id; }); }
  function horario(d, f) { var c = celula(d, f.dia, f.centroId); return c && Number(c.horario) > 0 ? Number(c.horario) : 8; }
  function possivel(d, f) { return arred(presentesIds(d, f).length * horario(d, f)); }
  function somaOps(f) { return arred(f.linhas.reduce(function (s, l) { var n = num(l.horas); return s + (n > 0 ? n : 0); }, 0)); }
  /** O que impede de enviar (vazio = pode). Os avisos não impedem. */
  function faltaForm(d, f) {
    var n = presentesIds(d, f).length;
    if (!n) return 'Marca quem esteve.';
    if (n > LIMITES.presentes) return 'No máximo ' + LIMITES.presentes + ' pessoas num registo.';
    var com = f.linhas.filter(function (l) { return l.opId || String(l.horas).trim() || String(l.feito).trim(); });
    if (!com.length) return 'Junta uma OP e as horas.';
    var vistas = {};
    for (var k = 0; k < com.length; k++) {
      var l = com[k], o = opDe(d, l.opId), hh = num(l.horas), ff = num(l.feito);
      if (!o) return 'Escolhe a OP de cada linha.';
      if (vistas[l.opId]) return 'A ' + o.rotulo + ' aparece duas vezes.';
      vistas[l.opId] = true;
      if (hh == null || isNaN(hh) || !(hh > 0)) return 'Indica as horas na ' + o.rotulo + '.';
      if (hh > LIMITES.horasLinha) return 'Horas a mais na ' + o.rotulo + '.';
      if (isNaN(ff) || (ff != null && (ff < 0 || ff > LIMITES.feito))) return 'A quantidade da ' + o.rotulo + ' tem de ser um número.';
    }
    if (somaOps(f) / n > 24) return 'Mais de 24 horas por pessoa num dia.';
    var x = diaDe(d, f.dia), passa = presentesIds(d, f).filter(function (id) { return jaNoDia(x, id) + somaOps(f) / n > 24.001; });
    if (passa.length) return 'Passaria de 24 h nesse dia: ' + passa.map(function (id) { return nomeDe(d, f, id); }).join(', ') + '.';
    if (lista(d.ops).length && f.linhas.length > LIMITES.linhas) return 'No máximo ' + LIMITES.linhas + ' OPs num registo.';
    return '';
  }
  function nomeDe(d, f, id) { var p = pessoasForm(d, f).filter(function (x) { return x.id === id; })[0]; return p ? p.nome : id; }
  /** As horas que a pessoa já tem nesse dia (todas, de todos os setores e da Montagem). */
  function jaNoDia(x, id) { return arred(lista(x && x.jaNoDia && x.jaNoDia[id]).reduce(function (s, r) { return s + (Number(r.h) || 0); }, 0)); }
  /** Os avisos que não travam: [{ k, titulo, texto }] (o protótipo: «O Rui já tem 4 h noutro setor neste dia», «Faltam 6 h por
      OP», «Sem quantidade na OP 26-109»). */
  function avisos(d, f) {
    var out = [], x = diaDe(d, f.dia), ids = presentesIds(d, f), n = ids.length, soma = somaOps(f);
    ids.forEach(function (id) {
      var noutro = lista(x && x.jaNoDia && x.jaNoDia[id]).filter(function (r) { return r.centroId !== f.centroId; });
      if (!noutro.length) return;
      var hn = arred(noutro.reduce(function (s, r) { return s + r.h; }, 0)), fica = arred(jaNoDia(x, id) + (n ? soma / n : 0));
      out.push({ k: 'outro-' + id, titulo: nomeDe(d, f, id).split(' ')[0] + ' já tem ' + h(hn) + ' h noutro setor neste dia',
        texto: 'Registadas ' + noutro.map(function (r) { return 'na ' + r.onde + (r.por ? ' por ' + r.por.split(' ')[0] : ''); }).join(', ') + ' · fica com ' + h(fica) + ' h. Confirma antes de enviar.' });
    });
    var pos = possivel(d, f);
    if (n && soma > 0 && Math.abs(soma - pos) > 0.05) {
      var dif = arred(Math.abs(pos - soma));
      out.push({ k: 'total', titulo: (soma < pos ? 'Faltam ' : 'Sobram ') + h(dif) + ' h por OP',
        texto: n + (n === 1 ? ' pessoa' : ' pessoas') + ' × ' + h(horario(d, f)) + ' h = ' + h(pos) + ' h · nas OPs ' + h(soma) + ' h. Envias assim ou ' + (soma < pos ? 'juntas uma OP.' : 'corriges as horas.') });
    }
    // O registo de outro chefe no mesmo setor (e posto) neste dia, sem ninguém em comum: não trava (duas equipas no mesmo setor).
    var cel = celula(d, f.dia, f.centroId), meu = d && d.chefe ? d.chefe.id : '', jaNomes = [];
    lista(cel && cel.registos).forEach(function (g) {
      if (g.por === meu || (eqDe(d) && g.equipaId === eqDe(d)) || (g.postoId && f.postoId && g.postoId !== f.postoId)) return;
      if (lista(g.presentes).some(function (p) { return ids.indexOf(p.id) >= 0; })) return;
      var nome = g.porNome || 'outra pessoa'; if (jaNomes.indexOf(nome) < 0) jaNomes.push(nome);
    });
    jaNomes.forEach(function (nome, i) {
      out.push({ k: 'outra-equipa-' + i, titulo: 'O ' + setorNome(d, f.centroId) + ' já tem um registo de ' + nome + ' neste dia', texto: 'É de outra equipa, sem ninguém em comum: não trava.' });
    });
    f.linhas.forEach(function (l) {
      var o = opDe(d, l.opId); if (!o || !(num(l.horas) > 0) || num(l.feito) != null) return;
      out.push({ k: 'feito-' + l.opId, titulo: 'Sem quantidade na ' + o.rotulo, texto: 'Fica «não sei», não conta como 0.' });
    });
    return out;
  }

  // ── Os comandos (a fila única da casca, tipo 'fab') ──
  /** o: { accao: 'registo', form, d } ou { accao: 'anular', registoId, motivo, titulo, equipaId? }; + contaId, contaNome, novoId, agora, adiarMs. */
  function itemComando(o) {
    var agora = o.agora || new Date(), pedidoId = novoPedidoId(o.novoId), campos, titulo, registoId;
    if (o.accao === 'registo') {
      var d = o.d, f = o.form;
      campos = { dia: f.dia, centroId: f.centroId, postoId: f.postoId || '', presentesIds: presentesIds(d, f),
        linhas: f.linhas.filter(function (l) { return l.opId && num(l.horas) > 0; }).map(function (l) { var ff = num(l.feito); return { opId: l.opId, horas: arred(num(l.horas)), feito: ff == null || isNaN(ff) ? null : arred(ff) }; }) };
      titulo = nomeDia(f.dia, d.hoje) + ' · ' + setorNome(d, f.centroId) + (f.postoId && postoNome(d, f.centroId, f.postoId) ? ' › ' + postoNome(d, f.centroId, f.postoId) : '');
      // o Diretor, em nome da equipa: SEMPRE a do formulário (nunca a de `dados()`, que pode já ser outra: o Desfazer volta a um formulário antigo)
      if (f.equipaId) {
        campos.equipaId = String(f.equipaId);
        campos.equipaNome = String(f.equipaNome || (eqDe(d) === f.equipaId ? d.diretor.equipaNome : '') || '');
        titulo += ' · equipa ' + campos.equipaNome;
      }
      registoId = registoIdDe(pedidoId);
    } else {
      campos = { registoId: o.registoId, motivo: String(o.motivo || '').trim() };
      if (o.equipaId) campos.equipaId = String(o.equipaId);   // só para a fila (cada equipa vê os seus); o servidor não o recebe
      titulo = o.titulo || 'Registo'; registoId = o.registoId;
    }
    return { id: 'q-' + uuid(o.novoId), tipo: 'fab', accao: o.accao, estado: 'a-enviar', contaId: String(o.contaId || ''), contaNome: String(o.contaNome || ''),
      registoId: registoId, titulo: titulo, campos: campos, pedidoId: pedidoId, criadoEm: agora.toISOString(),
      adiadoAte: o.adiarMs ? new Date(agora.getTime() + o.adiarMs).toISOString() : '', tentou: false, resposta: null, erro: '', code: '', details: null };
  }
  function corpoComando(q) {
    var c = q.campos || {};
    if (q.accao === 'registo') { var corpo = { pedidoId: q.pedidoId, dia: c.dia, centroId: c.centroId, postoId: c.postoId || '', presentesIds: c.presentesIds.slice(), linhas: copia(c.linhas) }; if (c.equipaId) corpo.equipaId = c.equipaId; return corpo; }
    return { pedidoId: q.pedidoId, registoId: c.registoId, motivo: c.motivo };
  }
  function rota(q) { return q.accao === 'registo' ? ROTA_REG : ROTA_ANU; }
  function totalItem(q) { return arred(lista(q.campos && q.campos.linhas).reduce(function (s, l) { return s + (Number(l.horas) || 0); }, 0)); }
  function tituloItem(q) { var eq = q.campos && q.campos.equipaNome ? ' da equipa ' + q.campos.equipaNome : ''; return q.accao === 'registo' ? 'Horas do dia' + eq + ' · ' + h(totalItem(q)) + ' h' : 'Anular as horas' + eq; }
  function resumoItem(q) { return q.titulo; }
  /** O que o servidor disse a um comando. → { accao: 'parar'|'repetir'|'login', texto, code, details, longo, recuada, retryAfter, rede } */
  function mensagem(e) {
    var c = (e && e.code) || '', s = (e && e.status) || 0, m = (e && e.message) || '', dt = (e && e.details) || {};
    if (e && e.rede) return D.mensagemDiario(e);
    if (c === 'TOKEN_DE_AMBITO' || c === 'ROUTE_NOT_FOUND' || c === 'NOT_FOUND' || (s === 404 && !c)) return { accao: 'repetir', longo: true, recuada: true, code: c, texto: A_PREPARAR };
    if (c === 'FABRICO_POR_INSTALAR' || c === 'FABRICO_DIR_POR_INSTALAR') return { accao: 'repetir', longo: true, code: c, texto: A_PREPARAR };
    if (c === 'JA_REGISTADO') return { accao: 'parar', code: c, details: copia(dt), texto: 'Este dia já foi registado' + (dt.via === 'movel' ? ' no telemóvel' : ' no computador') + (dt.por ? ' por ' + dt.por : '') + '.' };
    if (PARAR.indexOf(c) >= 0) return { accao: 'parar', code: c, details: copia(dt), texto: m || MENSAGENS[c] || RECUSA[c] || 'Não foi aceite.' };
    var x = D.mensagemDiario(e);
    if (x.accao === 'login' || x.accao === 'repetir') return x;
    if (s >= 500 || s === 429) return { accao: 'repetir', texto: 'O servidor está ocupado. Fica no telemóvel; tento outra vez.', retryAfter: (e && e.retryAfter) || 0 };
    return { accao: 'parar', code: c, details: copia(dt), texto: m || 'Não foi aceite.' };
  }
  /** Leva um comando ao servidor (chamado pelo drenar da casca). Repetir é seguro: o mesmo pedidoId.
      → { estado: 'entregue'|'pendente'|'parar'|'login'|'alheio', mensagem, resposta, code, rede, retryAfter, longo, revogado } */
  async function processar(item, deps) {
    if (deps.contaId && item.contaId && item.contaId !== deps.contaId()) return { estado: 'alheio', mensagem: 'Isto é de ' + (item.contaNome || 'outra conta') + '; só essa conta o pode enviar.' };
    if (deps.online && deps.online() === false) return { estado: 'pendente', rede: true, mensagem: D.mensagemDiario({ rede: true, online: false }).texto };
    item.tentou = true; await deps.guardar(item);
    var x = await D.pedir(deps, 'POST', rota(item), corpoComando(item));
    if (x.ok) {
      var dt = x.data || {};
      item.resposta = { repetido: !!dt.repetido, registoId: dt.registoId || item.registoId, horas: dt.horas != null ? dt.horas : null, anulados: dt.anulados || null };
      item.estado = 'entregue'; item.erro = ''; item.code = ''; item.details = null;
      await deps.guardar(item);
      return { estado: 'entregue', resposta: item.resposta };
    }
    var m = mensagem(x);
    if (m.accao === 'parar') { item.estado = 'parado'; item.erro = m.texto; item.code = m.code || ''; item.details = m.details || null; await deps.guardar(item); return { estado: 'parar', mensagem: m.texto, code: m.code }; }
    if (m.accao === 'login') { await deps.guardar(item); return { estado: 'login', mensagem: m.texto, revogado: !!m.revogado }; }
    item.erro = m.rede ? '' : (m.texto || ''); await deps.guardar(item);
    return { estado: 'pendente', mensagem: m.texto, rede: !!m.rede, retryAfter: m.retryAfter || 0, longo: !!m.longo, recuada: !!m.recuada };
  }
  /** O motivo de anular: '' (serve) ou o porquê. */
  function motivoInvalido(t) {
    var s = String(t || '').replace(/\r\n?/g, '\n').trim();
    if (!s) return 'Escreve porque anulas.';
    if (/[\u0000-\u0009\u000b-\u001f]/.test(s)) return 'O motivo tem caracteres que não são texto.';
    if (s.length > LIMITES.motivo) return 'O motivo tem no máximo ' + LIMITES.motivo + ' caracteres.';
    return M.avisoPerigoso('O motivo', s) || '';
  }

  return {
    ROTA: ROTA, ROTA_REG: ROTA_REG, ROTA_ANU: ROTA_ANU, FUNC: FUNC, LS: LS, LS_DIR: LS_DIR, LIMITES: LIMITES, RECUSA: RECUSA, MENSAGENS: MENSAGENS, EM_BREVE: EM_BREVE, SEM_LISTA: SEM_LISTA,
    registavel: registavel, semLista: semLista, sugerido: sugerido, diasRegistar: diasRegistar,
    disponivel: disponivel, lerFabrico: lerFabrico, falha: falha, fundir: fundir, paraGuardar: paraGuardar, deGuardado: deGuardado, deGuardadoDir: deGuardadoDir, eqDe: eqDe, retratoTxt: retratoTxt,
    setorNome: setorNome, postoNome: postoNome, setorDe: setorDe, opDe: opDe, tituloOp: tituloOp, diaDe: diaDe, celula: celula, nomeDia: nomeDia, subHeroi: subHeroi, h: h, num: num,
    porRegistar: porRegistar, registados: registados, opsDaEquipa: opsDaEquipa, pendentes: pendentes,
    novoForm: novoForm, mudarPosto: mudarPosto, pessoasForm: pessoasForm, outrasPessoas: outrasPessoas, presentesIds: presentesIds, horario: horario, possivel: possivel, somaOps: somaOps,
    faltaForm: faltaForm, avisos: avisos, jaNoDia: jaNoDia, registoIdDe: registoIdDe,
    itemComando: itemComando, corpoComando: corpoComando, rota: rota, tituloItem: tituloItem, resumoItem: resumoItem, totalItem: totalItem, mensagem: mensagem, processar: processar, motivoInvalido: motivoInvalido,
  };
}));
