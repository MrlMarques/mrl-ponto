'use strict';
/* MRL Controle de Ponto — PWA + Google Sheets via Apps Script
   Privacidade: a área do funcionário só libera após o código pessoal válido
   e mostra apenas os dados dele. No modo real, a validação e o filtro são
   feitos no Apps Script (servidor); a lista da equipe nunca é baixada aqui. */

// URL do Apps Script publicado (/exec). Vazia = modo demonstração isolado.
var URL_PLANILHA = 'https://script.google.com/macros/s/AKfycbylo7yy1OSPvVL3aFZWTKGLQChGeOv5usYFULNk5fXD3vfIDTUysvkNuCkSPi0TMQrI/exec';

var DEMO = !URL_PLANILHA;
var TIPOS = [
  { tipo: 'entrada', rotulo: 'Entrada' },
  { tipo: 'almoco_inicio', rotulo: 'Saída p/ almoço' },
  { tipo: 'almoco_volta', rotulo: 'Volta do almoço' },
  { tipo: 'saida', rotulo: 'Saída' }
];

function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function hojeISO() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function mesAtual() { return hojeISO().slice(0, 7); }
function horaAgora() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function minDe(hora) { var p = String(hora || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
function fmtHoras(min) { var s = min < 0 ? '-' : ''; min = Math.abs(Math.round(min)); return s + Math.floor(min / 60) + 'h' + String(min % 60).padStart(2, '0'); }
function fmtData(iso) { var p = String(iso).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }

/* ================= dados de demonstração (isolados no navegador) ================= */
var db = null;
function seedDemo() {
  var funcs = [
    ['F001', 'Ana Paula Souza', '1001', 'Atendente', '08:00', '17:00', 60, 10],
    ['F002', 'Bruno Carvalho', '1002', 'Estoquista', '08:00', '17:00', 60, 10],
    ['F003', 'Carla Mendes', '1003', 'Caixa', '09:00', '18:00', 60, 10],
    ['F004', 'Diego Ferreira', '1004', 'Entregador', '08:30', '17:30', 60, 10],
    ['F005', 'Elisa Rocha', '1005', 'Vendedora', '09:00', '18:00', 60, 10],
    ['F006', 'Felipe Santos', '1006', 'Auxiliar', '07:30', '16:30', 60, 5],
    ['F007', 'Gabriela Lima', '1007', 'Atendente', '08:00', '17:00', 60, 10],
    ['F008', 'Henrique Alves', '1008', 'Gerente de loja', '08:00', '18:00', 60, 15]
  ].map(function (f) { return { id: f[0], nome: f[1], codigo: f[2], cargo: f[3], entrada: f[4], saida: f[5], almocoMin: f[6], toleranciaMin: f[7], ativo: 'sim' }; });
  var regs = [], n = 1, hoje = new Date();
  function rnd(seed) { var x = Math.sin(seed) * 10000; return x - Math.floor(x); }
  for (var d = 1; d <= hoje.getDate(); d++) {
    var dt = new Date(hoje.getFullYear(), hoje.getMonth(), d);
    if (dt.getDay() === 0 || dt.getDay() === 6) continue;
    var iso = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    funcs.forEach(function (f, i) {
      if (rnd(d * 31 + i * 7) < 0.06) return;
      var ent = minDe(f.entrada) + Math.round(rnd(d + i) * 24) - 6;
      var alm = 720 + Math.round(rnd(d * 3 + i) * 15) - 5;
      var volta = alm + 60 + Math.round(rnd(d * 5 + i) * 11) - 3;
      var sai = minDe(f.saida) + Math.round(rnd(d * 7 + i) * 40) - 5;
      [['entrada', ent], ['almoco_inicio', alm], ['almoco_volta', volta], ['saida', sai]].forEach(function (par) {
        if (d === hoje.getDate() && par[1] > hoje.getHours() * 60 + hoje.getMinutes()) return;
        regs.push({ id: 'R' + (n++), funcionarioId: f.id, data: iso, tipo: par[0], hora: String(Math.floor(par[1] / 60)).padStart(2, '0') + ':' + String(par[1] % 60).padStart(2, '0'), origem: 'funcionario', observacao: '' });
      });
    });
  }
  return {
    funcionarios: funcs, registros: regs,
    solicitacoes: [
      { id: 'S001', funcionarioId: 'F002', data: hojeISO(), tipo: 'justificativa', descricao: 'Atraso por trânsito na avenida principal.', status: 'pendente', criadoEm: hojeISO() },
      { id: 'S002', funcionarioId: 'F005', data: hojeISO(), tipo: 'ajuste', descricao: 'Esqueci de registrar a volta do almoço às 13:02.', status: 'pendente', criadoEm: hojeISO() },
      { id: 'S003', funcionarioId: 'F007', data: hojeISO(), tipo: 'justificativa', descricao: 'Consulta médica pela manhã, atestado em mãos.', status: 'pendente', criadoEm: hojeISO() }
    ],
    feriados: [
      { data: hoje.getFullYear() + '-12-25', descricao: 'Natal', tipo: 'feriado' },
      { data: (hoje.getFullYear() + 1) + '-01-01', descricao: 'Ano Novo', tipo: 'feriado' }
    ],
    config: { empresa: 'Comercial Horizonte', whatsapp: '5512991421077' }
  };
}
if (DEMO) db = seedDemo();

/* ================= comunicação ================= */
function apiGet(params) {
  var qs = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  return fetch(URL_PLANILHA + '?' + qs).then(function (r) { return r.json(); });
}
function apiPost(corpo) {
  return fetch(URL_PLANILHA, { method: 'POST', body: JSON.stringify(corpo) }).then(function (r) { return r.json(); });
}

/* ================= cálculos ================= */
function jornadaEsperada(f) { return minDe(f.saida) - minDe(f.entrada) - (Number(f.almocoMin) || 0); }
function registrosDe(registros, funcionarioId, data) {
  return registros.filter(function (r) { return r.funcionarioId === funcionarioId && r.data === data; });
}
function mapaDia(regs) { var m = {}; regs.forEach(function (r) { m[r.tipo] = r; }); return m; }
function minutosDia(m) {
  var total = 0;
  if (m.entrada && m.almoco_inicio) total += minDe(m.almoco_inicio.hora) - minDe(m.entrada.hora);
  if (m.almoco_volta && m.saida) total += minDe(m.saida.hora) - minDe(m.almoco_volta.hora);
  if (m.entrada && m.saida && !m.almoco_inicio) total = minDe(m.saida.hora) - minDe(m.entrada.hora);
  return Math.max(0, total);
}
function resumoMes(f, registros, feriados, mes) {
  var porData = {};
  registros.filter(function (r) { return r.funcionarioId === f.id && String(r.data).slice(0, 7) === mes; })
    .forEach(function (r) { (porData[r.data] = porData[r.data] || []).push(r); });
  var fer = {}; (feriados || []).forEach(function (x) { fer[x.data] = x; });
  var res = { dias: 0, minutos: 0, extras: 0, banco: 0, atrasos: 0, faltas: 0, linhas: [] };
  var ano = +mes.slice(0, 4), m = +mes.slice(5, 7), ultimo = new Date(ano, m, 0).getDate();
  for (var d = 1; d <= ultimo; d++) {
    var dt = new Date(ano, m - 1, d);
    var iso = mes + '-' + String(d).padStart(2, '0');
    var regs = porData[iso] || [], mapa = mapaDia(regs);
    var util = dt.getDay() !== 0 && dt.getDay() !== 6 && !fer[iso];
    var linha = { data: iso, mapa: mapa, minutos: minutosDia(mapa), situacao: '', tag: 'cinza' };
    if (regs.length) {
      res.dias++; res.minutos += linha.minutos;
      var saldo = linha.minutos - jornadaEsperada(f);
      if (mapa.saida) { res.banco += saldo; if (saldo > 0) res.extras += saldo; }
      if (mapa.entrada && minDe(mapa.entrada.hora) > minDe(f.entrada) + (Number(f.toleranciaMin) || 0)) {
        res.atrasos++; linha.situacao = 'Atraso'; linha.tag = 'vermelho';
      } else if (mapa.saida) { linha.situacao = 'Completo'; linha.tag = 'verde'; }
      else if (mapa.almoco_inicio && !mapa.almoco_volta) { linha.situacao = 'Em almoço'; linha.tag = 'dourado'; }
      else { linha.situacao = 'Trabalhando'; linha.tag = 'dourado'; }
    } else if (util && iso < hojeISO()) {
      res.faltas++; linha.situacao = 'Falta'; linha.tag = 'vermelho';
    } else if (fer[iso]) { linha.situacao = fer[iso].descricao; linha.tag = 'cinza'; }
    else if (!util) { linha.situacao = 'Fim de semana'; }
    else { linha.situacao = 'Hoje'; linha.tag = 'dourado'; }
    if (iso <= hojeISO()) res.linhas.push(linha);
  }
  return res;
}

/* ================= estado da sessão ================= */
var sessaoFuncionario = null; // {codigo, funcionario, registros, solicitacoes, feriados}
var sessaoGestor = null;      // {chave, funcionarios, registros, solicitacoes, feriados, config}

/* ================= navegação: página inicial, abas e menu lateral ================= */
function mostrarAba(qual) {
  $('abaInicio').classList.toggle('ativa', qual === 'inicio');
  $('abaFuncionario').classList.toggle('ativa', qual === 'funcionario');
  $('abaGestor').classList.toggle('ativa', qual === 'gestor');
  $('visaoInicio').classList.toggle('oculto', qual !== 'inicio');
  $('visaoFuncionario').classList.toggle('oculto', qual !== 'funcionario');
  $('visaoGestor').classList.toggle('oculto', qual !== 'gestor');
}
function irPara(destino) {
  fecharMenu();
  if (destino === 'como-funciona' || destino === 'precos') {
    mostrarAba('inicio');
    var alvo = $(destino === 'precos' ? 'precos' : 'comoFunciona');
    if (alvo) alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  mostrarAba(destino);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (destino === 'funcionario' && !sessaoFuncionario) setTimeout(function () { $('codigoAcesso').focus(); }, 350);
  if (destino === 'gestor' && !sessaoGestor) setTimeout(function () { $('senhaGestor').focus(); }, 350);
}
$('abaInicio').addEventListener('click', function () { irPara('inicio'); });
$('abaFuncionario').addEventListener('click', function () { irPara('funcionario'); });
$('abaGestor').addEventListener('click', function () { irPara('gestor'); });
Array.prototype.forEach.call(document.querySelectorAll('[data-ir]'), function (el) {
  el.addEventListener('click', function () { irPara(el.getAttribute('data-ir')); });
});

/* menu lateral (drawer) */
function abrirMenu() {
  $('menuLateral').classList.add('aberto');
  $('overlayMenu').classList.add('aberto');
  $('menuLateral').setAttribute('aria-hidden', 'false');
  $('btnMenu').setAttribute('aria-expanded', 'true');
  document.body.classList.add('menu-aberto');
  $('btnFecharMenu').focus();
}
function fecharMenu() {
  $('menuLateral').classList.remove('aberto');
  $('overlayMenu').classList.remove('aberto');
  $('menuLateral').setAttribute('aria-hidden', 'true');
  $('btnMenu').setAttribute('aria-expanded', 'false');
  document.body.classList.remove('menu-aberto');
}
$('btnMenu').addEventListener('click', abrirMenu);
$('btnFecharMenu').addEventListener('click', fecharMenu);
$('overlayMenu').addEventListener('click', fecharMenu);
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && $('menuLateral').classList.contains('aberto')) fecharMenu();
});

/* ================= funcionário: portão de código ================= */
function entrarFuncionario() {
  var codigo = $('codigoAcesso').value.trim();
  $('erroFuncionario').textContent = '';
  if (!codigo) { $('erroFuncionario').textContent = 'Digite seu código pessoal.'; return; }
  if (DEMO) {
    var f = db.funcionarios.filter(function (x) { return x.codigo === codigo && x.ativo === 'sim'; })[0];
    if (!f) { $('erroFuncionario').textContent = 'Código inválido. Confira e tente novamente.'; return; }
    // Na demonstração, filtramos aqui; no modo real o servidor já devolve só os dados dele.
    sessaoFuncionario = {
      codigo: codigo, funcionario: f,
      registros: db.registros.filter(function (r) { return r.funcionarioId === f.id; }),
      solicitacoes: db.solicitacoes.filter(function (s) { return s.funcionarioId === f.id; }),
      feriados: db.feriados
    };
    abrirPainelFuncionario();
    return;
  }
  $('btnEntrarFuncionario').disabled = true;
  apiGet({ acao: 'funcionario', codigo: codigo, mes: mesAtual() }).then(function (r) {
    $('btnEntrarFuncionario').disabled = false;
    if (!r.ok) { $('erroFuncionario').textContent = 'Código inválido. Confira e tente novamente.'; return; }
    sessaoFuncionario = { codigo: codigo, funcionario: r.funcionario, registros: r.registros, solicitacoes: r.solicitacoes, feriados: r.feriados };
    if (r.empresa) { $('empresaNome').textContent = r.empresa; $('heroEmpresa').textContent = r.empresa; }
    abrirPainelFuncionario();
  }).catch(function () {
    $('btnEntrarFuncionario').disabled = false;
    $('erroFuncionario').textContent = 'Sem conexão com o servidor. Tente novamente.';
  });
}
$('btnEntrarFuncionario').addEventListener('click', entrarFuncionario);
$('codigoAcesso').addEventListener('keydown', function (e) { if (e.key === 'Enter') entrarFuncionario(); });

function abrirPainelFuncionario() {
  $('portaoFuncionario').classList.add('oculto');
  $('painelFuncionario').classList.remove('oculto');
  $('solData').value = hojeISO();
  renderFuncionario();
}
$('btnSairFuncionario').addEventListener('click', function () {
  sessaoFuncionario = null;
  $('codigoAcesso').value = '';
  $('painelFuncionario').classList.add('oculto');
  $('portaoFuncionario').classList.remove('oculto');
  irPara('inicio');
});

function renderFuncionario() {
  var s = sessaoFuncionario, f = s.funcionario;
  $('saudacaoFuncionario').textContent = 'Olá, ' + f.nome.split(' ')[0] + '!';
  $('cargoFuncionario').textContent = f.nome + ' · ' + f.cargo + ' · jornada ' + f.entrada + ' às ' + f.saida;
  var hoje = hojeISO();
  var mapa = mapaDia(registrosDe(s.registros, f.id, hoje));
  var feitos = TIPOS.filter(function (t) { return mapa[t.tipo]; }).length;
  $('pontosHoje').innerHTML = TIPOS.map(function (t, i) {
    var reg = mapa[t.tipo];
    var classe = reg ? 'feito' : (i === feitos ? 'proximo' : '');
    var hora = reg ? reg.hora : (i === feitos ? 'Registrar' : '--:--');
    return '<button class="ponto ' + classe + '" data-tipo="' + t.tipo + '" ' + (reg || i !== feitos ? 'disabled' : '') + '>' +
      '<div class="rotulo">' + t.rotulo + '</div><div class="hora">' + hora + '</div></button>';
  }).join('');
  Array.prototype.forEach.call($('pontosHoje').querySelectorAll('.ponto.proximo'), function (b) {
    b.addEventListener('click', function () { registrarPonto(b.getAttribute('data-tipo')); });
  });
  var res = resumoMes(f, s.registros, s.feriados, mesAtual());
  $('kpiHorasMes').textContent = fmtHoras(res.minutos);
  $('kpiBanco').textContent = fmtHoras(res.banco);
  $('kpiExtras').textContent = fmtHoras(res.extras);
  $('kpiFaltas').textContent = res.faltas;
  $('historicoFuncionario').innerHTML = res.linhas.slice().reverse().map(function (l) {
    function h(t) { return l.mapa[t] ? l.mapa[t].hora : '—'; }
    return '<tr><td>' + fmtData(l.data) + '</td><td>' + h('entrada') + '</td><td>' + h('almoco_inicio') + '</td><td>' +
      h('almoco_volta') + '</td><td>' + h('saida') + '</td><td>' + (l.minutos ? fmtHoras(l.minutos) : '—') +
      '</td><td><span class="tag ' + l.tag + '">' + esc(l.situacao) + '</span></td></tr>';
  }).join('');
  $('minhasSolicitacoes').innerHTML = s.solicitacoes.length ? s.solicitacoes.slice().reverse().map(function (x) {
    var tag = x.status === 'aprovada' ? 'verde' : x.status === 'recusada' ? 'vermelho' : 'dourado';
    return '<div class="item-lista"><div><strong>' + (x.tipo === 'ajuste' ? 'Ajuste' : 'Justificativa') + '</strong> · ' + fmtData(x.data) +
      '<div class="muted">' + esc(x.descricao) + '</div></div><span class="tag ' + tag + '">' + esc(x.status) + '</span></div>';
  }).join('') : '<p class="muted">Nenhuma solicitação enviada.</p>';
}

function registrarPonto(tipo) {
  $('erroPonto').textContent = ''; $('msgPonto').textContent = '';
  var s = sessaoFuncionario;
  if (DEMO) {
    var reg = { id: 'R' + Date.now(), funcionarioId: s.funcionario.id, data: hojeISO(), tipo: tipo, hora: horaAgora(), origem: 'funcionario', observacao: '' };
    db.registros.push(reg); s.registros.push(reg);
    $('msgPonto').textContent = 'Ponto registrado às ' + reg.hora + '.';
    renderFuncionario();
    return;
  }
  apiPost({ acao: 'registrarPonto', codigo: s.codigo, tipo: tipo }).then(function (r) {
    if (!r.ok) { $('erroPonto').textContent = 'Não foi possível registrar. Atualize e tente novamente.'; return; }
    s.registros.push(r.registro);
    $('msgPonto').textContent = 'Ponto registrado às ' + r.registro.hora + ' (hora do servidor).';
    renderFuncionario();
  }).catch(function () { $('erroPonto').textContent = 'Sem conexão com o servidor.'; });
}

$('btnEnviarSolicitacao').addEventListener('click', function () {
  var s = sessaoFuncionario;
  var dados = { tipo: $('solTipo').value, data: $('solData').value || hojeISO(), descricao: $('solDescricao').value.trim() };
  if (!dados.descricao) { $('msgSolicitacao').textContent = 'Descreva o motivo antes de enviar.'; return; }
  function pronto(sol) {
    s.solicitacoes.push(sol);
    $('solDescricao').value = '';
    $('msgSolicitacao').textContent = 'Solicitação enviada para aprovação do gestor.';
    renderFuncionario();
  }
  if (DEMO) {
    var sol = { id: 'S' + Date.now(), funcionarioId: s.funcionario.id, data: dados.data, tipo: dados.tipo, descricao: dados.descricao, status: 'pendente', criadoEm: hojeISO() };
    db.solicitacoes.push(sol); pronto(sol); return;
  }
  apiPost({ acao: 'solicitar', codigo: s.codigo, tipo: dados.tipo, data: dados.data, descricao: dados.descricao })
    .then(function (r) { if (r.ok) pronto(r.solicitacao); else $('msgSolicitacao').textContent = 'Erro ao enviar. Tente novamente.'; })
    .catch(function () { $('msgSolicitacao').textContent = 'Sem conexão com o servidor.'; });
});

/* ================= gestor ================= */
function entrarGestor() {
  var chave = $('senhaGestor').value;
  $('erroGestor').textContent = '';
  if (DEMO) {
    if (chave !== 'gestor') { $('erroGestor').textContent = 'Senha incorreta.'; return; }
    sessaoGestor = { chave: chave, funcionarios: db.funcionarios, registros: db.registros, solicitacoes: db.solicitacoes, feriados: db.feriados, config: db.config };
    abrirPainelGestor(); return;
  }
  $('btnEntrarGestor').disabled = true;
  apiGet({ acao: 'painel', chave: chave, mes: mesAtual() }).then(function (r) {
    $('btnEntrarGestor').disabled = false;
    if (!r.ok) { $('erroGestor').textContent = 'Senha incorreta.'; return; }
    sessaoGestor = { chave: chave, funcionarios: r.funcionarios, registros: r.registros, solicitacoes: r.solicitacoes, feriados: r.feriados, config: r.config || {} };
    if (r.config && r.config.empresa) { $('empresaNome').textContent = r.config.empresa; $('heroEmpresa').textContent = r.config.empresa; }
    abrirPainelGestor();
  }).catch(function () {
    $('btnEntrarGestor').disabled = false;
    $('erroGestor').textContent = 'Sem conexão com o servidor. Tente novamente.';
  });
}
$('btnEntrarGestor').addEventListener('click', entrarGestor);
$('senhaGestor').addEventListener('keydown', function (e) { if (e.key === 'Enter') entrarGestor(); });
$('btnSairGestor').addEventListener('click', function () {
  sessaoGestor = null; $('senhaGestor').value = '';
  $('painelGestor').classList.add('oculto');
  $('portaoGestor').classList.remove('oculto');
  irPara('inicio');
});

function abrirPainelGestor() {
  $('portaoGestor').classList.add('oculto');
  $('painelGestor').classList.remove('oculto');
  $('mesRelatorio').value = mesAtual();
  $('ajData').value = hojeISO();
  $('ferData').value = hojeISO();
  renderGestor();
}

function nomeFuncionario(id) {
  var f = sessaoGestor.funcionarios.filter(function (x) { return x.id === id; })[0];
  return f ? f.nome : id;
}

function renderGestor() {
  var g = sessaoGestor, hoje = hojeISO(), mes = $('mesRelatorio').value || mesAtual();
  var ativos = g.funcionarios.filter(function (f) { return f.ativo === 'sim'; });
  var presentes = 0, almoco = 0, atrasos = 0;
  var buscaDia = ($('buscaDia').value || '').toLowerCase();
  var filtroDia = $('filtroSituacaoDia').value;
  var linhasDia = ativos.map(function (f) {
    var mapa = mapaDia(registrosDe(g.registros, f.id, hoje));
    var sit, tag, chave;
    if (!mapa.entrada) { sit = 'Sem registro'; tag = 'vermelho'; chave = 'sem'; }
    else if (mapa.saida) { sit = 'Saiu'; tag = 'cinza'; chave = 'saiu'; presentes++; }
    else if (mapa.almoco_inicio && !mapa.almoco_volta) { sit = 'Em almoço'; tag = 'dourado'; chave = 'almoco'; presentes++; almoco++; }
    else { sit = 'Trabalhando'; tag = 'verde'; chave = 'trabalhando'; presentes++; }
    var atraso = !!(mapa.entrada && minDe(mapa.entrada.hora) > minDe(f.entrada) + (Number(f.toleranciaMin) || 0));
    if (atraso) { atrasos++; sit += ' · atraso'; tag = 'vermelho'; }
    return { f: f, mapa: mapa, sit: sit, tag: tag, chave: chave, atraso: atraso, minutos: minutosDia(mapa) };
  });
  var filtradasDia = linhasDia.filter(function (x) {
    if (buscaDia && (x.f.nome + ' ' + x.f.cargo).toLowerCase().indexOf(buscaDia) === -1) return false;
    if (filtroDia === 'atraso') return x.atraso;
    if (filtroDia) return x.chave === filtroDia;
    return true;
  });
  $('visaoDia').innerHTML = filtradasDia.length ? filtradasDia.map(function (x) {
    function h(t) { return x.mapa[t] ? x.mapa[t].hora : '—'; }
    return '<tr><td>' + esc(x.f.nome) + '<div class="muted">' + esc(x.f.cargo) + '</div></td><td>' + x.f.entrada + '–' + x.f.saida + '</td><td>' + h('entrada') + '</td><td>' + h('almoco_inicio') + '</td><td>' + h('almoco_volta') + '</td><td>' + h('saida') + '</td><td>' + (x.minutos ? fmtHoras(x.minutos) : '—') + '</td><td><span class="tag ' + x.tag + '">' + x.sit + '</span></td></tr>';
  }).join('') : '<tr><td colspan="8" class="muted">Nenhum funcionário neste filtro.</td></tr>';
  var pendentes = g.solicitacoes.filter(function (s) { return s.status === 'pendente'; });
  $('kpiPresentes').textContent = presentes;
  $('kpiAlmoco').textContent = almoco;
  $('kpiAtrasos').textContent = atrasos;
  $('kpiPendentes').textContent = pendentes.length;

  var resumos = ativos.map(function (f) { return { f: f, res: resumoMes(f, g.registros, g.feriados, mes) }; });
  function barra(nome, valor, max, rotulo, classe) {
    return '<div class="barra-linha"><span>' + esc(nome) + '</span><div class="barra-fundo"><div class="barra ' + (classe || '') + '" style="width:' + Math.round(Math.abs(valor) / max * 100) + '%"></div></div><span>' + rotulo + '</span></div>';
  }
  var maxH = Math.max.apply(null, resumos.map(function (x) { return x.res.minutos; }).concat([1]));
  var maxA = Math.max.apply(null, resumos.map(function (x) { return x.res.atrasos; }).concat([1]));
  var maxF = Math.max.apply(null, resumos.map(function (x) { return x.res.faltas; }).concat([1]));
  var maxB = Math.max.apply(null, resumos.map(function (x) { return Math.abs(x.res.banco); }).concat([1]));
  $('graficoHoras').innerHTML = resumos.map(function (x) { return barra(x.f.nome.split(' ')[0], x.res.minutos, maxH, fmtHoras(x.res.minutos)); }).join('');
  $('graficoAtrasos').innerHTML = resumos.map(function (x) { return barra(x.f.nome.split(' ')[0], x.res.atrasos, maxA, x.res.atrasos, 'negativa'); }).join('');
  $('graficoFaltas').innerHTML = resumos.map(function (x) { return barra(x.f.nome.split(' ')[0], x.res.faltas, maxF, x.res.faltas, 'negativa'); }).join('');
  $('graficoBanco').innerHTML = resumos.map(function (x) { return barra(x.f.nome.split(' ')[0], x.res.banco, maxB, fmtHoras(x.res.banco), x.res.banco < 0 ? 'negativa' : ''); }).join('');
  var semana = [];
  for (var sd = 6; sd >= 0; sd--) {
    var dtS = new Date(); dtS.setDate(dtS.getDate() - sd);
    var isoS = dtS.getFullYear() + '-' + String(dtS.getMonth() + 1).padStart(2, '0') + '-' + String(dtS.getDate()).padStart(2, '0');
    var presentesS = ativos.filter(function (f) { return registrosDe(g.registros, f.id, isoS).some(function (r) { return r.tipo === 'entrada'; }); }).length;
    semana.push({ rotulo: fmtData(isoS).slice(0, 5), valor: presentesS });
  }
  $('graficoPresencaSemana').innerHTML = semana.map(function (x) { return barra(x.rotulo, x.valor, Math.max(ativos.length, 1), x.valor + '/' + ativos.length); }).join('');
  var tot = resumos.reduce(function (a, x) {
    a.minutos += x.res.minutos; a.extras += x.res.extras; a.banco += x.res.banco; a.faltas += x.res.faltas; a.atrasos += x.res.atrasos; a.dias += x.res.dias; return a;
  }, { minutos: 0, extras: 0, banco: 0, faltas: 0, atrasos: 0, dias: 0 });
  $('kpiEquipe').textContent = ativos.length;
  $('kpiPresenca').textContent = ativos.length ? Math.round(presentes / ativos.length * 100) + '%' : '0%';
  $('kpiHorasEquipe').textContent = fmtHoras(tot.minutos);
  $('kpiExtrasEquipe').textContent = fmtHoras(tot.extras);
  $('kpiBancoEquipe').textContent = fmtHoras(tot.banco);
  $('kpiFaltasMes').textContent = tot.faltas;
  var decisoes = g.solicitacoes.filter(function (s) { return s.status !== 'pendente'; }).slice(-5).reverse();
  $('listaDecisoes').innerHTML = decisoes.length ? decisoes.map(function (s) {
    return '<div class="item-lista"><div><strong>' + esc(nomeFuncionario(s.funcionarioId)) + '</strong> · ' + fmtData(s.data) +
      '<div class="muted">' + esc(s.descricao) + '</div></div><span class="tag ' + (s.status === 'aprovada' ? 'verde' : 'vermelho') + '">' + esc(s.status) + '</span></div>';
  }).join('') : '<p class="muted">Nenhuma decisão registrada ainda.</p>';
  if (document.activeElement !== $('cfgEmpresa')) $('cfgEmpresa').value = (g.config && g.config.empresa) || '';
  if (document.activeElement !== $('cfgWhatsapp')) $('cfgWhatsapp').value = (g.config && g.config.whatsapp) || '';

  $('listaAprovacoes').innerHTML = pendentes.length ? pendentes.map(function (s) {
    return '<div class="item-lista"><div><strong>' + esc(nomeFuncionario(s.funcionarioId)) + '</strong> · ' +
      (s.tipo === 'ajuste' ? 'Ajuste' : 'Justificativa') + ' · ' + fmtData(s.data) +
      '<div class="muted">' + esc(s.descricao) + '</div></div>' +
      '<div style="display:flex;gap:6px"><button class="btn pequeno" data-aprovar="' + s.id + '">Aprovar</button>' +
      '<button class="btn ghost pequeno" data-recusar="' + s.id + '">Recusar</button></div></div>';
  }).join('') : '<p class="muted">Nenhuma solicitação pendente.</p>';
  Array.prototype.forEach.call(document.querySelectorAll('[data-aprovar],[data-recusar]'), function (b) {
    b.addEventListener('click', function () {
      responderSolicitacao(b.getAttribute('data-aprovar') || b.getAttribute('data-recusar'), !!b.getAttribute('data-aprovar'));
    });
  });

  $('listaFuncionarios').innerHTML = g.funcionarios.map(function (f) {
    return '<div class="item-lista"><div><strong>' + esc(f.nome) + '</strong> <span class="tag ' + (f.ativo === 'sim' ? 'verde' : 'cinza') + '">' + (f.ativo === 'sim' ? 'ativo' : 'inativo') + '</span>' +
      '<div class="muted">' + esc(f.cargo) + ' · código ' + esc(f.codigo) + ' · ' + f.entrada + ' às ' + f.saida + ' · almoço ' + f.almocoMin + 'min · tolerância ' + f.toleranciaMin + 'min</div></div>' +
      '<button class="btn ghost pequeno" data-editar="' + f.id + '">Editar</button></div>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('[data-editar]'), function (b) {
    b.addEventListener('click', function () { editarFuncionario(b.getAttribute('data-editar')); });
  });
  $('ajFuncionario').innerHTML = ativos.map(function (f) { return '<option value="' + f.id + '">' + esc(f.nome) + '</option>'; }).join('');

  $('listaFeriados').innerHTML = g.feriados.length ? g.feriados.map(function (x) {
    return '<div class="item-lista"><div><strong>' + fmtData(x.data) + '</strong> · ' + esc(x.descricao) +
      ' <span class="tag cinza">' + esc(x.tipo) + '</span></div>' +
      '<button class="btn ghost pequeno" data-excluir-feriado="' + x.data + '">Excluir</button></div>';
  }).join('') : '<p class="muted">Nenhum feriado ou folga cadastrado.</p>';
  Array.prototype.forEach.call(document.querySelectorAll('[data-excluir-feriado]'), function (b) {
    b.addEventListener('click', function () { excluirFeriado(b.getAttribute('data-excluir-feriado')); });
  });

  var selFunc = $('filtroFuncionarioRel');
  var valorSel = selFunc.value;
  selFunc.innerHTML = '<option value="">Todos</option>' + ativos.map(function (f) { return '<option value="' + f.id + '">' + esc(f.nome) + '</option>'; }).join('');
  selFunc.value = valorSel;
  var filtrados = resumosRelatorio();
  $('relatorioMensal').innerHTML = filtrados.length ? filtrados.map(function (x) {
    return '<tr><td>' + esc(x.f.nome) + '<div class="muted">' + esc(x.f.cargo) + '</div></td><td>' + x.res.dias + '</td><td>' + fmtHoras(x.res.minutos) + '</td><td>' +
      fmtHoras(x.res.extras) + '</td><td>' + fmtHoras(x.res.banco) + '</td><td>' + x.res.atrasos + '</td><td>' + x.res.faltas + '</td></tr>';
  }).join('') : '<tr><td colspan="7" class="muted">Nenhum funcionário neste filtro.</td></tr>';
  var tf = filtrados.reduce(function (a, x) {
    a.dias += x.res.dias; a.minutos += x.res.minutos; a.extras += x.res.extras; a.banco += x.res.banco; a.atrasos += x.res.atrasos; a.faltas += x.res.faltas; return a;
  }, { dias: 0, minutos: 0, extras: 0, banco: 0, atrasos: 0, faltas: 0 });
  $('relatorioTotais').innerHTML = '<tr><td>Total (' + filtrados.length + ')</td><td>' + tf.dias + '</td><td>' + fmtHoras(tf.minutos) + '</td><td>' +
    fmtHoras(tf.extras) + '</td><td>' + fmtHoras(tf.banco) + '</td><td>' + tf.atrasos + '</td><td>' + tf.faltas + '</td></tr>';
}

function resumosRelatorio() {
  var g = sessaoGestor, mes = $('mesRelatorio').value || mesAtual();
  var idFunc = $('filtroFuncionarioRel').value, sit = $('filtroSituacaoRel').value;
  return g.funcionarios.filter(function (f) { return f.ativo === 'sim' && (!idFunc || f.id === idFunc); })
    .map(function (f) { return { f: f, res: resumoMes(f, g.registros, g.feriados, mes) }; })
    .filter(function (x) {
      if (sit === 'atrasos') return x.res.atrasos > 0;
      if (sit === 'faltas') return x.res.faltas > 0;
      if (sit === 'extras') return x.res.extras > 0;
      if (sit === 'bancoNegativo') return x.res.banco < 0;
      if (sit === 'bancoPositivo') return x.res.banco > 0;
      return true;
    });
}
['buscaDia', 'filtroSituacaoDia', 'filtroFuncionarioRel', 'filtroSituacaoRel'].forEach(function (id) {
  $(id).addEventListener('input', function () { if (sessaoGestor) renderGestor(); });
  $(id).addEventListener('change', function () { if (sessaoGestor) renderGestor(); });
});
$('btnSalvarConfig').addEventListener('click', function () {
  var empresa = $('cfgEmpresa').value.trim(), whatsapp = $('cfgWhatsapp').value.replace(/\D/g, '');
  postGestor({ acao: 'salvarConfig', chaveConfig: 'empresa', valor: empresa }, function (r1) {
    if (!r1.ok) { $('msgConfig').textContent = 'Erro ao salvar.'; return; }
    postGestor({ acao: 'salvarConfig', chaveConfig: 'whatsapp', valor: whatsapp }, function (r2) {
      if (!r2.ok) { $('msgConfig').textContent = 'Erro ao salvar o WhatsApp.'; return; }
      sessaoGestor.config = sessaoGestor.config || {};
      sessaoGestor.config.empresa = empresa; sessaoGestor.config.whatsapp = whatsapp;
      if (empresa) { $('empresaNome').textContent = empresa; $('heroEmpresa').textContent = empresa; }
      $('msgConfig').textContent = 'Configurações salvas.';
    });
  });
});

function postGestor(corpo, pronto) {
  if (DEMO) { pronto({ ok: true }); return; }
  corpo.chave = sessaoGestor.chave;
  apiPost(corpo).then(pronto).catch(function () { alert('Sem conexão com o servidor.'); });
}

function responderSolicitacao(id, aprovada) {
  postGestor({ acao: 'responderSolicitacao', id: id, aprovada: aprovada }, function (r) {
    if (!r.ok) return;
    sessaoGestor.solicitacoes.forEach(function (s) { if (s.id === id) s.status = aprovada ? 'aprovada' : 'recusada'; });
    renderGestor();
  });
}

function editarFuncionario(id) {
  var f = sessaoGestor.funcionarios.filter(function (x) { return x.id === id; })[0];
  if (!f) return;
  $('tituloFormFuncionario').textContent = 'Editar funcionário';
  $('fId').value = f.id; $('fNome').value = f.nome; $('fCargo').value = f.cargo;
  $('fCodigo').value = f.codigo; $('fAtivo').value = f.ativo;
  $('fEntrada').value = f.entrada; $('fSaida').value = f.saida;
  $('fAlmoco').value = f.almocoMin; $('fTolerancia').value = f.toleranciaMin;
}
function limparFormFuncionario() {
  $('tituloFormFuncionario').textContent = 'Novo funcionário';
  ['fId', 'fNome', 'fCargo', 'fCodigo'].forEach(function (id) { $(id).value = ''; });
  $('fAtivo').value = 'sim'; $('fEntrada').value = '08:00'; $('fSaida').value = '17:00';
  $('fAlmoco').value = 60; $('fTolerancia').value = 10;
}
$('btnLimparFuncionario').addEventListener('click', limparFormFuncionario);
$('btnSalvarFuncionario').addEventListener('click', function () {
  $('erroFuncionarioGestor').textContent = ''; $('msgFuncionario').textContent = '';
  var f = {
    id: $('fId').value || '', nome: $('fNome').value.trim(), cargo: $('fCargo').value.trim(),
    codigo: $('fCodigo').value.trim(), ativo: $('fAtivo').value, entrada: $('fEntrada').value,
    saida: $('fSaida').value, almocoMin: Number($('fAlmoco').value) || 60, toleranciaMin: Number($('fTolerancia').value) || 0
  };
  if (!f.nome || !f.codigo) { $('erroFuncionarioGestor').textContent = 'Informe nome e código pessoal.'; return; }
  var conflito = sessaoGestor.funcionarios.some(function (x) { return x.codigo === f.codigo && x.id !== f.id && x.ativo === 'sim' && f.ativo === 'sim'; });
  if (conflito) { $('erroFuncionarioGestor').textContent = 'Este código já está em uso por outro funcionário ativo.'; return; }
  postGestor({ acao: 'salvarFuncionario', funcionario: f }, function (r) {
    if (!r.ok) { $('erroFuncionarioGestor').textContent = r.erro === 'codigo_em_uso' ? 'Este código já está em uso.' : 'Erro ao salvar.'; return; }
    var salvo = r.funcionario || f;
    if (!salvo.id) salvo.id = 'F' + Date.now();
    var i = sessaoGestor.funcionarios.findIndex(function (x) { return x.id === salvo.id; });
    if (i >= 0) sessaoGestor.funcionarios[i] = salvo; else sessaoGestor.funcionarios.push(salvo);
    $('msgFuncionario').textContent = 'Funcionário salvo.';
    limparFormFuncionario(); renderGestor();
  });
});

$('btnAjusteManual').addEventListener('click', function () {
  var reg = {
    funcionarioId: $('ajFuncionario').value, tipo: $('ajTipo').value, data: $('ajData').value,
    hora: $('ajHora').value, observacao: $('ajObs').value.trim() || 'Ajuste manual do gestor'
  };
  if (!reg.data || !reg.hora) { $('msgAjuste').textContent = 'Informe data e hora do ajuste.'; return; }
  postGestor({ acao: 'ajusteManual', funcionarioId: reg.funcionarioId, tipo: reg.tipo, data: reg.data, hora: reg.hora, observacao: reg.observacao }, function (r) {
    if (!r.ok) { $('msgAjuste').textContent = 'Erro ao registrar ajuste.'; return; }
    sessaoGestor.registros.push(r.registro || { id: 'R' + Date.now(), funcionarioId: reg.funcionarioId, data: reg.data, tipo: reg.tipo, hora: reg.hora, origem: 'ajuste_gestor', observacao: reg.observacao });
    $('msgAjuste').textContent = 'Ajuste registrado e marcado como ajuste do gestor.';
    renderGestor();
  });
});

$('btnSalvarFeriado').addEventListener('click', function () {
  var fer = { data: $('ferData').value, descricao: $('ferDescricao').value.trim(), tipo: $('ferTipo').value };
  if (!fer.data || !fer.descricao) { $('msgFeriado').textContent = 'Informe data e descrição.'; return; }
  postGestor({ acao: 'salvarFeriado', data: fer.data, descricao: fer.descricao, tipo: fer.tipo }, function (r) {
    if (!r.ok) return;
    sessaoGestor.feriados.push(fer);
    $('ferDescricao').value = '';
    $('msgFeriado').textContent = 'Feriado/folga adicionado.';
    renderGestor();
  });
});
function excluirFeriado(data) {
  postGestor({ acao: 'excluirFeriado', data: data }, function (r) {
    if (!r.ok) return;
    sessaoGestor.feriados = sessaoGestor.feriados.filter(function (x) { return x.data !== data; });
    renderGestor();
  });
}

$('mesRelatorio').addEventListener('change', function () {
  var mes = $('mesRelatorio').value;
  if (DEMO || mes === mesAtual()) { renderGestor(); return; }
  apiGet({ acao: 'painel', chave: sessaoGestor.chave, mes: mes }).then(function (r) {
    if (r.ok) { sessaoGestor.registros = r.registros; renderGestor(); }
  });
});
function nomeMes(mes) {
  var nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return nomes[+mes.slice(5, 7) - 1] + ' de ' + mes.slice(0, 4);
}
function dadosRelatorio() {
  var mes = $('mesRelatorio').value || mesAtual();
  var itens = resumosRelatorio();
  var total = itens.reduce(function (a, x) {
    a.dias += x.res.dias; a.minutos += x.res.minutos; a.extras += x.res.extras; a.banco += x.res.banco; a.atrasos += x.res.atrasos; a.faltas += x.res.faltas; return a;
  }, { dias: 0, minutos: 0, extras: 0, banco: 0, atrasos: 0, faltas: 0 });
  return { mes: mes, itens: itens, total: total, empresa: (sessaoGestor.config && sessaoGestor.config.empresa) || 'Empresa' };
}
function montarFolhaImpressao() {
  var d = dadosRelatorio();
  $('folhaImpressao').innerHTML =
    '<h1>Relatório mensal de ponto — ' + esc(d.empresa) + '</h1>' +
    '<h2>' + nomeMes(d.mes) + ' · gerado em ' + fmtData(hojeISO()) + ' · MRL Marques</h2>' +
    '<table><thead><tr><th>Funcionário</th><th>Cargo</th><th>Dias</th><th>Horas</th><th>Extras</th><th>Banco de horas</th><th>Atrasos</th><th>Faltas</th></tr></thead><tbody>' +
    d.itens.map(function (x) {
      return '<tr><td>' + esc(x.f.nome) + '</td><td>' + esc(x.f.cargo) + '</td><td>' + x.res.dias + '</td><td>' + fmtHoras(x.res.minutos) +
        '</td><td>' + fmtHoras(x.res.extras) + '</td><td>' + fmtHoras(x.res.banco) + '</td><td>' + x.res.atrasos + '</td><td>' + x.res.faltas + '</td></tr>';
    }).join('') +
    '</tbody><tfoot><tr><td colspan="2">Total (' + d.itens.length + ' funcionários)</td><td>' + d.total.dias + '</td><td>' + fmtHoras(d.total.minutos) +
    '</td><td>' + fmtHoras(d.total.extras) + '</td><td>' + fmtHoras(d.total.banco) + '</td><td>' + d.total.atrasos + '</td><td>' + d.total.faltas + '</td></tr></tfoot></table>' +
    '<p class="rodape-folha">Controle interno de jornada — não é relógio de ponto fiscal homologado (Portaria 671). MRL Marques · Sistemas sob medida para a sua empresa.</p>';
  return d;
}
$('btnImprimir').addEventListener('click', function () {
  montarFolhaImpressao();
  $('msgRelatorio').textContent = 'Abrindo a folha do relatório para impressão…';
  setTimeout(function () { window.print(); }, 60);
});
window.addEventListener('afterprint', function () { $('msgRelatorio').textContent = ''; });

/* PDF gerado no próprio aparelho, sem servidor e sem biblioteca externa */
function pdfEscapar(s) {
  return String(s).replace(/[\u2014\u2013]/g, '-').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function gerarPdfRelatorio() {
  var d = dadosRelatorio();
  var colunas = [
    { titulo: 'Funcionário', x: 36, valor: function (x) { return x.f.nome; } },
    { titulo: 'Cargo', x: 205, valor: function (x) { return x.f.cargo; } },
    { titulo: 'Dias', x: 330, valor: function (x) { return String(x.res.dias); } },
    { titulo: 'Horas', x: 375, valor: function (x) { return fmtHoras(x.res.minutos); } },
    { titulo: 'Extras', x: 440, valor: function (x) { return fmtHoras(x.res.extras); } },
    { titulo: 'Banco', x: 505, valor: function (x) { return fmtHoras(x.res.banco); } },
    { titulo: 'Atrasos', x: 575, valor: function (x) { return String(x.res.atrasos); } },
    { titulo: 'Faltas', x: 645, valor: function (x) { return String(x.res.faltas); } }
  ];
  var linhasTotal = { f: { nome: 'TOTAL (' + d.itens.length + ')', cargo: '' }, res: d.total };
  var paginas = [], atual = null, y = 0;
  function novaPagina() {
    atual = [];
    atual.push('0.96 0.77 0.09 rg 0 545 842 50 re f');
    atual.push('0 0 0 rg BT /F2 17 Tf 36 565 Td (' + pdfEscapar('Relatório mensal de ponto — ' + d.empresa) + ') Tj ET');
    atual.push('0.2 0.2 0.2 rg BT /F1 11 Tf 36 530 Td (' + pdfEscapar(nomeMes(d.mes) + ' · gerado em ' + fmtData(hojeISO()) + ' · MRL Marques') + ') Tj ET');
    atual.push('0 0 0 rg');
    colunas.forEach(function (c) { atual.push('BT /F2 10 Tf ' + c.x + ' 505 Td (' + pdfEscapar(c.titulo) + ') Tj ET'); });
    atual.push('0.96 0.77 0.09 RG 1.5 w 36 497 m 806 497 l S');
    y = 478;
    paginas.push(atual);
  }
  novaPagina();
  d.itens.concat([linhasTotal]).forEach(function (x, i) {
    if (y < 70) novaPagina();
    var fonte = i === d.itens.length ? '/F2' : '/F1';
    if (i === d.itens.length) atual.push('0.96 0.77 0.09 RG 1 w 36 ' + (y + 14) + ' m 806 ' + (y + 14) + ' l S');
    colunas.forEach(function (c) {
      atual.push('BT ' + fonte + ' 10 Tf ' + c.x + ' ' + y + ' Td (' + pdfEscapar(c.valor(x)) + ') Tj ET');
    });
    y -= 20;
  });
  atual.push('0.4 0.4 0.4 rg BT /F1 8 Tf 36 36 Td (' + pdfEscapar('Controle interno de jornada — não é relógio de ponto fiscal homologado (Portaria 671). MRL Marques.') + ') Tj ET');
  var objetos = [];
  objetos.push('<< /Type /Catalog /Pages 2 0 R >>');
  var kids = paginas.map(function (_, i) { return (5 + i * 2) + ' 0 R'; }).join(' ');
  objetos.push('<< /Type /Pages /Kids [' + kids + '] /Count ' + paginas.length + ' >>');
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  paginas.forEach(function (conteudo, i) {
    var stream = conteudo.join('\n');
    objetos.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
    objetos.push('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
  });
  var pdf = '%PDF-1.4\n', offsets = [];
  objetos.forEach(function (obj, i) {
    offsets.push(pdf.length);
    pdf += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n';
  });
  var xref = pdf.length;
  pdf += 'xref\n0 ' + (objetos.length + 1) + '\n0000000000 65535 f \n';
  offsets.forEach(function (o) { pdf += String(o).padStart(10, '0') + ' 00000 n \n'; });
  pdf += 'trailer\n<< /Size ' + (objetos.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  // WinAnsi: um byte por caractere (acentos do português cabem em latin-1)
  var bytes = new Uint8Array(pdf.length);
  for (var i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: 'application/pdf' });
}
$('btnPdf').addEventListener('click', function () {
  try {
    var blob = gerarPdfRelatorio();
    var nome = 'relatorio-ponto-' + ($('mesRelatorio').value || mesAtual()) + '.pdf';
    var arquivo = new File([blob], nome, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [arquivo] }) && /iPhone|iPad/.test(navigator.userAgent)) {
      navigator.share({ files: [arquivo], title: 'Relatório mensal de ponto' }).then(function () {
        $('msgRelatorio').textContent = 'PDF gerado: ' + nome;
      }).catch(function () { });
      return;
    }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    $('msgRelatorio').textContent = 'PDF gerado e baixado: ' + nome;
  } catch (e) {
    $('msgRelatorio').textContent = 'Não foi possível gerar o PDF neste aparelho. Use Imprimir e salve como PDF.';
  }
});
$('btnCsv').addEventListener('click', function () {
  var mes = $('mesRelatorio').value || mesAtual();
  var linhas = [['funcionario', 'cargo', 'dias', 'horas', 'extras', 'banco_horas', 'atrasos', 'faltas']];
  resumosRelatorio().forEach(function (x) {
    linhas.push([x.f.nome, x.f.cargo, x.res.dias, fmtHoras(x.res.minutos), fmtHoras(x.res.extras), fmtHoras(x.res.banco), x.res.atrasos, x.res.faltas]);
  });
  var csv = linhas.map(function (l) { return l.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'relatorio-ponto-' + mes + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

function textoResumo() {
  var g = sessaoGestor, hoje = hojeISO();
  var linhas = ['*Controle de Ponto — ' + fmtData(hoje) + '*', (g.config && g.config.empresa) || ''];
  g.funcionarios.filter(function (f) { return f.ativo === 'sim'; }).forEach(function (f) {
    var mapa = mapaDia(registrosDe(g.registros, f.id, hoje));
    var sit = !mapa.entrada ? 'sem registro' : mapa.saida ? 'saiu ' + mapa.saida.hora :
      (mapa.almoco_inicio && !mapa.almoco_volta) ? 'em almoço' : 'trabalhando desde ' + mapa.entrada.hora;
    linhas.push('• ' + f.nome + ': ' + sit);
  });
  var pend = g.solicitacoes.filter(function (s) { return s.status === 'pendente'; }).length;
  if (pend) linhas.push('', 'Solicitações pendentes: ' + pend);
  return linhas.join('\n');
}
$('btnResumoWhats').addEventListener('click', function () {
  var numero = (sessaoGestor.config && sessaoGestor.config.whatsapp) || '5512991421077';
  window.open('https://wa.me/' + numero + '?text=' + encodeURIComponent(textoResumo()), '_blank');
});
$('btnCopiarResumo').addEventListener('click', function () {
  var texto = textoResumo();
  if (navigator.clipboard) navigator.clipboard.writeText(texto).then(function () { $('msgResumo').textContent = 'Resumo copiado.'; });
  else $('msgResumo').textContent = texto;
});

/* ================= início ================= */
function tickRelogio() {
  var d = new Date();
  $('relogio').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
  $('dataHoje').textContent = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
tickRelogio();
setInterval(tickRelogio, 1000);

if (DEMO) {
  $('seloDemo').classList.remove('oculto');
  $('empresaNome').textContent = 'Comercial Horizonte';
  $('dicaDemo').textContent = 'Demonstração: use o código 1001 para testar como funcionário.';
  $('dicaDemo').classList.remove('oculto');
  $('dicaDemoGestor').textContent = 'Demonstração: senha do gestor é "gestor".';
  $('dicaDemoGestor').classList.remove('oculto');
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(function () { });
}
