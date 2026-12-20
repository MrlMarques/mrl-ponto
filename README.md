# MRL Controle de Ponto

Sistema de controle de ponto simples pelo celular, no padrão MRL Marques:
**PWA estático + Google Sheets via Apps Script**, sem mensalidade de plataforma.

> Controle interno de jornada. Não é relógio de ponto fiscal homologado (Portaria 671).

## Privacidade do funcionário

- A área do funcionário mostra apenas o campo de **código pessoal de acesso**.
- Histórico, banco de horas, justificativa, solicitação de ajuste e registro de
  ponto só são liberados após o código válido — e o funcionário vê **somente os
  próprios dados**. Não há busca nem lista de funcionários exposta.
- No modo real, a validação do código acontece no **Apps Script (servidor)**,
  que retorna só os dados daquele funcionário. A lista completa da equipe nunca
  é baixada para o navegador na área do funcionário.
- O painel do gestor é separado e protegido pela senha guardada na propriedade
  do script `SENHA_PONTO` (nunca no código do site).

## Funcionalidades

**Funcionário:** entrada, saída p/ almoço, volta e saída com um toque (hora do
servidor no modo real), histórico do mês, banco de horas, horas extras, faltas,
justificativa de falta/atraso e solicitação de ajuste.

**Gestor:** visão do dia, KPIs, gráficos de horas e atrasos, aprovações de
solicitações, ajuste manual marcado como ajuste, cadastro de funcionários com
código pessoal, escala/jornada/tolerância, feriados e folgas, relatório mensal
imprimível + CSV para a contabilidade e resumo do dia no WhatsApp.

## Estrutura

- `index.html` — interface (preto/amarelo MRL, mobile-first)
- `js/app.js` — lógica; `URL_PLANILHA` vazia = modo demonstração isolado no navegador
- `apps-script/Codigo.gs` — ponte com a planilha (colar no editor do Apps Script)
- `manifest.json`, `sw.js`, `icon.svg` — PWA instalável

## Planilha

**MRL Marques — Banco de Dados do Ponto** com as abas `Funcionarios`,
`Registros`, `Solicitacoes`, `Feriados` e `Configuracoes`, semeada com dados
fictícios da Comercial Horizonte (8 funcionários, códigos 1001–1008).

## Ativação do modo real

1. Abrir a planilha → Extensões → Apps Script.
2. Colar o conteúdo de `apps-script/Codigo.gs` no editor e salvar.
3. Configurações do projeto → Propriedades do script → adicionar
   `SENHA_PONTO` com a senha do gestor.
4. Executar `prepararPlanilha()` uma vez (autorizar o acesso).
5. Implantar → Nova implantação → App da Web: executar como você, acesso
   "Qualquer pessoa". Copiar a URL `/exec`.
6. Colar a URL em `URL_PLANILHA` no `js/app.js` e publicar o site
   (GitHub Pages). A partir daí o selo de demonstração some e os dados passam
   a ser os da planilha.

Em atualizações futuras do script, publicar como **nova versão da implantação
existente** para a URL `/exec` continuar a mesma.

## Demonstração

Sem `URL_PLANILHA`, o sistema roda isolado no navegador com dados fictícios:
código do funcionário `1001`, senha do gestor `gestor`. Nada é salvo de verdade.

---

**MRL Marques** · Sistemas sob medida para a sua empresa · WhatsApp (12) 99142-1077
