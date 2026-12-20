/**
 * MRL Controle de Ponto — ponte entre o PWA e a planilha Google (banco de dados)
 * MRL Marques | Sistemas sob medida para a sua empresa
 *
 * PRIVACIDADE: a área do funcionário valida o código pessoal NESTE servidor e
 * retorna somente os dados daquele funcionário. A lista completa da equipe e
 * os registros gerais só saem daqui para o painel do gestor, protegido pela
 * senha guardada na propriedade do script SENHA_PONTO (nunca no código do site).
 *
 * Controle interno de jornada. Não é relógio de ponto fiscal homologado
 * (Portaria 671).
 */

var ABAS = {
  funcionarios: 'Funcionarios',
  registros: 'Registros',
  solicitacoes: 'Solicitacoes',
  feriados: 'Feriados',
  configuracoes: 'Configuracoes'
};

var CABECALHOS = {
  Funcionarios: ['id', 'nome', 'codigo', 'cargo', 'entrada', 'saida', 'almocoMin', 'toleranciaMin', 'ativo'],
  Registros: ['id', 'funcionarioId', 'data', 'tipo', 'hora', 'origem', 'observacao'],
  Solicitacoes: ['id', 'funcionarioId', 'data', 'tipo', 'descricao', 'status', 'criadoEm'],
  Feriados: ['data', 'descricao', 'tipo'],
  Configuracoes: ['chave', 'valor']
};

var TIPOS_PONTO = ['entrada', 'almoco_inicio', 'almoco_volta', 'saida'];

/* ================= utilidades ================= */

function planilha_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function aba_(nome) {
  var ss = planilha_();
  var sh = ss.getSheetByName(nome);
  if (!sh) {
    sh = ss.insertSheet(nome);
    sh.getRange(1, 1, 1, CABECALHOS[nome].length).setValues([CABECALHOS[nome]]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function lerAba_(nome) {
  var sh = aba_(nome);
  var valores = sh.getDataRange().getValues();
  if (valores.length < 2) return [];
  var cab = valores[0].map(String);
  var saida = [];
  for (var i = 1; i < valores.length; i++) {
    var obj = { _linha: i + 1 };
    var vazio = true;
    for (var j = 0; j < cab.length; j++) {
      var v = valores[i][j];
      if (v instanceof Date) v = Utilities.formatDate(v, 'America/Sao_Paulo', cab[j] === 'data' || cab[j] === 'criadoEm' ? 'yyyy-MM-dd' : 'HH:mm');
      obj[cab[j]] = v;
      if (v !== '' && v !== null) vazio = false;
    }
    if (!vazio) saida.push(obj);
  }
  return saida;
}

function gravarLinha_(nome, obj) {
  var cab = CABECALHOS[nome];
  var linha = cab.map(function (c) { return obj[c] === undefined ? '' : obj[c]; });
  aba_(nome).appendRow(linha);
}

function atualizarLinha_(nome, numeroLinha, obj) {
  var cab = CABECALHOS[nome];
  var linha = cab.map(function (c) { return obj[c] === undefined ? '' : obj[c]; });
  aba_(nome).getRange(numeroLinha, 1, 1, cab.length).setValues([linha]);
}

function novoId_(prefixo) {
  return prefixo + Utilities.getUuid().slice(0, 8).toUpperCase();
}

function hoje_() {
  return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
}

function agoraHora_() {
  return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'HH:mm');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function config_() {
  var cfg = {};
  lerAba_(ABAS.configuracoes).forEach(function (l) { cfg[String(l.chave)] = String(l.valor); });
  return cfg;
}

function senhaGestorOk_(chave) {
  var senha = PropertiesService.getScriptProperties().getProperty('SENHA_PONTO');
  return !!senha && String(chave || '') === senha;
}

/** Localiza o funcionário pelo código pessoal. Retorna null se inválido/inativo. */
function funcionarioPorCodigo_(codigo) {
  codigo = String(codigo || '').trim();
  if (!codigo) return null;
  var lista = lerAba_(ABAS.funcionarios);
  for (var i = 0; i < lista.length; i++) {
    if (String(lista[i].codigo).trim() === codigo && String(lista[i].ativo).toLowerCase() === 'sim') {
      return lista[i];
    }
  }
  return null;
}

/** Versão pública do funcionário: nunca devolve o código de acesso. */
function funcionarioPublico_(f) {
  return {
    id: f.id, nome: f.nome, cargo: f.cargo, entrada: String(f.entrada),
    saida: String(f.saida), almocoMin: Number(f.almocoMin) || 60,
    toleranciaMin: Number(f.toleranciaMin) || 0, ativo: f.ativo
  };
}

function registrosDoMes_(mes, funcionarioId) {
  return lerAba_(ABAS.registros).filter(function (r) {
    if (String(r.data).slice(0, 7) !== mes) return false;
    if (funcionarioId && String(r.funcionarioId) !== String(funcionarioId)) return false;
    return true;
  }).map(function (r) {
    return { id: r.id, funcionarioId: r.funcionarioId, data: String(r.data), tipo: r.tipo, hora: String(r.hora), origem: r.origem, observacao: r.observacao || '' };
  });
}

function solicitacoes_(funcionarioId) {
  return lerAba_(ABAS.solicitacoes).filter(function (s) {
    return !funcionarioId || String(s.funcionarioId) === String(funcionarioId);
  }).map(function (s) {
    return { id: s.id, funcionarioId: s.funcionarioId, data: String(s.data), tipo: s.tipo, descricao: s.descricao, status: s.status, criadoEm: String(s.criadoEm) };
  });
}

function feriados_() {
  return lerAba_(ABAS.feriados).map(function (f) {
    return { data: String(f.data), descricao: f.descricao, tipo: f.tipo };
  });
}

/* ================= preparação (executar uma vez) ================= */

function prepararPlanilha() {
  Object.keys(ABAS).forEach(function (k) { aba_(ABAS[k]); });
  if (lerAba_(ABAS.funcionarios).length === 0) {
    [
      ['F001', 'Ana Paula Souza', '1001', 'Atendente', '08:00', '17:00', 60, 10, 'sim'],
      ['F002', 'Bruno Carvalho', '1002', 'Estoquista', '08:00', '17:00', 60, 10, 'sim'],
      ['F003', 'Carla Mendes', '1003', 'Caixa', '09:00', '18:00', 60, 10, 'sim'],
      ['F004', 'Diego Ferreira', '1004', 'Entregador', '08:30', '17:30', 60, 10, 'sim'],
      ['F005', 'Elisa Rocha', '1005', 'Vendedora', '09:00', '18:00', 60, 10, 'sim'],
      ['F006', 'Felipe Santos', '1006', 'Auxiliar', '07:30', '16:30', 60, 5, 'sim'],
      ['F007', 'Gabriela Lima', '1007', 'Atendente', '08:00', '17:00', 60, 10, 'sim'],
      ['F008', 'Henrique Alves', '1008', 'Gerente de loja', '08:00', '18:00', 60, 15, 'sim']
    ].forEach(function (l) {
      var obj = {};
      CABECALHOS.Funcionarios.forEach(function (c, i) { obj[c] = l[i]; });
      gravarLinha_(ABAS.funcionarios, obj);
    });
  }
  if (lerAba_(ABAS.configuracoes).length === 0) {
    gravarLinha_(ABAS.configuracoes, { chave: 'empresa', valor: 'Comercial Horizonte' });
    gravarLinha_(ABAS.configuracoes, { chave: 'whatsapp', valor: '5512991421077' });
  }
  return 'Planilha preparada.';
}

/* ================= GET ================= */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var acao = p.acao || '';
  var mes = p.mes || hoje_().slice(0, 7);

  if (acao === 'funcionario') {
    // Validação do código no servidor; retorna SÓ os dados deste funcionário.
    var f = funcionarioPorCodigo_(p.codigo);
    if (!f) return json_({ ok: false, erro: 'codigo_invalido' });
    return json_({
      ok: true,
      funcionario: funcionarioPublico_(f),
      registros: registrosDoMes_(mes, f.id),
      solicitacoes: solicitacoes_(f.id),
      feriados: feriados_(),
      empresa: config_().empresa || '',
      hoje: hoje_()
    });
  }

  if (acao === 'painel') {
    if (!senhaGestorOk_(p.chave)) return json_({ ok: false, erro: 'senha_incorreta' });
    return json_({
      ok: true,
      funcionarios: lerAba_(ABAS.funcionarios).map(function (x) {
        var pub = funcionarioPublico_(x);
        pub.codigo = String(x.codigo); // gestor precisa ver/gerenciar os códigos
        return pub;
      }),
      registros: registrosDoMes_(mes, null),
      solicitacoes: solicitacoes_(null),
      feriados: feriados_(),
      config: config_(),
      hoje: hoje_()
    });
  }

  return json_({ ok: true, servico: 'mrl-ponto' });
}

/* ================= POST ================= */

function doPost(e) {
  var corpo = {};
  try { corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { }
  var acao = corpo.acao || '';

  /* ---- ações do funcionário (código validado no servidor) ---- */
  if (acao === 'registrarPonto') {
    var f = funcionarioPorCodigo_(corpo.codigo);
    if (!f) return json_({ ok: false, erro: 'codigo_invalido' });
    if (TIPOS_PONTO.indexOf(corpo.tipo) === -1) return json_({ ok: false, erro: 'tipo_invalido' });
    var data = hoje_();
    var doDia = registrosDoMes_(data.slice(0, 7), f.id).filter(function (r) { return r.data === data; });
    var esperado = TIPOS_PONTO[doDia.length];
    if (corpo.tipo !== esperado) {
      return json_({ ok: false, erro: 'sequencia_invalida', esperado: esperado || null });
    }
    var registro = {
      id: novoId_('R'), funcionarioId: f.id, data: data, tipo: corpo.tipo,
      hora: agoraHora_(), origem: 'funcionario', observacao: ''
    };
    gravarLinha_(ABAS.registros, registro);
    return json_({ ok: true, registro: registro });
  }

  if (acao === 'solicitar') {
    var f2 = funcionarioPorCodigo_(corpo.codigo);
    if (!f2) return json_({ ok: false, erro: 'codigo_invalido' });
    if (['justificativa', 'ajuste'].indexOf(corpo.tipo) === -1) return json_({ ok: false, erro: 'tipo_invalido' });
    var sol = {
      id: novoId_('S'), funcionarioId: f2.id, data: String(corpo.data || hoje_()),
      tipo: corpo.tipo, descricao: String(corpo.descricao || '').slice(0, 500),
      status: 'pendente', criadoEm: hoje_()
    };
    gravarLinha_(ABAS.solicitacoes, sol);
    return json_({ ok: true, solicitacao: sol });
  }

  /* ---- ações do gestor (senha SENHA_PONTO) ---- */
  if (!senhaGestorOk_(corpo.chave)) return json_({ ok: false, erro: 'senha_incorreta' });

  if (acao === 'responderSolicitacao') {
    var lista = lerAba_(ABAS.solicitacoes);
    for (var i = 0; i < lista.length; i++) {
      if (String(lista[i].id) === String(corpo.id)) {
        lista[i].status = corpo.aprovada ? 'aprovada' : 'recusada';
        atualizarLinha_(ABAS.solicitacoes, lista[i]._linha, lista[i]);
        return json_({ ok: true });
      }
    }
    return json_({ ok: false, erro: 'nao_encontrada' });
  }

  if (acao === 'ajusteManual') {
    if (TIPOS_PONTO.indexOf(corpo.tipo) === -1) return json_({ ok: false, erro: 'tipo_invalido' });
    var reg = {
      id: novoId_('R'), funcionarioId: String(corpo.funcionarioId), data: String(corpo.data),
      tipo: corpo.tipo, hora: String(corpo.hora), origem: 'ajuste_gestor',
      observacao: String(corpo.observacao || 'Ajuste manual do gestor').slice(0, 300)
    };
    gravarLinha_(ABAS.registros, reg);
    return json_({ ok: true, registro: reg });
  }

  if (acao === 'salvarFuncionario') {
    var dados = corpo.funcionario || {};
    var funcs = lerAba_(ABAS.funcionarios);
    var existente = null;
    funcs.forEach(function (x) { if (String(x.id) === String(dados.id)) existente = x; });
    // código precisa ser único entre ativos
    var conflito = funcs.some(function (x) {
      return String(x.codigo).trim() === String(dados.codigo).trim() &&
        String(x.id) !== String(dados.id) && String(x.ativo).toLowerCase() === 'sim';
    });
    if (conflito) return json_({ ok: false, erro: 'codigo_em_uso' });
    var obj = {
      id: dados.id || novoId_('F'), nome: String(dados.nome || ''), codigo: String(dados.codigo || ''),
      cargo: String(dados.cargo || ''), entrada: String(dados.entrada || '08:00'),
      saida: String(dados.saida || '17:00'), almocoMin: Number(dados.almocoMin) || 60,
      toleranciaMin: Number(dados.toleranciaMin) || 0, ativo: dados.ativo || 'sim'
    };
    if (existente) atualizarLinha_(ABAS.funcionarios, existente._linha, obj);
    else gravarLinha_(ABAS.funcionarios, obj);
    return json_({ ok: true, funcionario: obj });
  }

  if (acao === 'salvarFeriado') {
    gravarLinha_(ABAS.feriados, {
      data: String(corpo.data), descricao: String(corpo.descricao || ''), tipo: String(corpo.tipo || 'feriado')
    });
    return json_({ ok: true });
  }

  if (acao === 'excluirFeriado') {
    var sh = aba_(ABAS.feriados);
    var fer = lerAba_(ABAS.feriados);
    for (var j = fer.length - 1; j >= 0; j--) {
      if (String(fer[j].data) === String(corpo.data)) sh.deleteRow(fer[j]._linha);
    }
    return json_({ ok: true });
  }

  if (acao === 'salvarConfig') {
    var cfgs = lerAba_(ABAS.configuracoes);
    var achou = null;
    cfgs.forEach(function (x) { if (String(x.chave) === String(corpo.chaveConfig)) achou = x; });
    var linha = { chave: String(corpo.chaveConfig), valor: String(corpo.valor || '') };
    if (achou) atualizarLinha_(ABAS.configuracoes, achou._linha, linha);
    else gravarLinha_(ABAS.configuracoes, linha);
    return json_({ ok: true });
  }

  return json_({ ok: false, erro: 'acao_desconhecida' });
}
