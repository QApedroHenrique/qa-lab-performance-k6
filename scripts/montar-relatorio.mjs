// Junta os resultados de todos os testes num relatório só:
//   relatorios/resumo.md   -> também vai para o resumo da execução no GitHub Actions
//   relatorios/index.html  -> página publicada no GitHub Pages (com links para os painéis do k6)
//   relatorios/resumo.json -> os mesmos números, para comparar execuções
// Uso: node scripts/montar-relatorio.mjs
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { SLO } from '../config/slos.js';

const PASTA = 'relatorios';
const ORDEM = ['smoke', 'carga', 'idempotencia-concorrente', 'conta-quente', 'pico', 'resistencia', 'estresse'];
const TITULOS = {
  smoke: 'Smoke',
  carga: 'Carga (pico esperado)',
  'idempotencia-concorrente': 'Idempotência sob concorrência',
  'conta-quente': 'Contenção (conta quente)',
  pico: 'Pico repentino (spike)',
  resistencia: 'Resistência (soak)',
  estresse: 'Estresse (escada até o limite)',
};

// ---------- leitura ----------
const lerJson = (nome) => (existsSync(`${PASTA}/${nome}`) ? JSON.parse(readFileSync(`${PASTA}/${nome}`, 'utf8')) : null);
function lerCsv(nome) {
  if (!existsSync(`${PASTA}/${nome}`)) return [];
  const [cabecalho, ...linhas] = readFileSync(`${PASTA}/${nome}`, 'utf8').trim().split(/\r?\n/);
  if (!cabecalho) return [];
  const colunas = cabecalho.split(',');
  return linhas.filter(Boolean).map((l) => {
    const valores = l.split(',');
    return Object.fromEntries(colunas.map((c, i) => [c, valores[i]]));
  });
}

const resultados = Object.fromEntries(ORDEM.map((t) => [t, lerJson(`${t}.json`)]).filter(([, r]) => r));
const linhaDoTempo = existsSync(`${PASTA}/linha-do-tempo.csv`)
  ? readFileSync(`${PASTA}/linha-do-tempo.csv`, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => {
      const [teste, inicio, fim, codigo] = l.split(',');
      return { teste, inicio: Number(inicio), fim: Number(fim), codigo: Number(codigo) };
    })
  : [];
// Coluna vazia (ex.: kernel sem /proc/pressure) vira NaN, não 0: "sem dado" não é "zero"
const recursos = lerCsv('recursos.csv').map((r) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === '' || v === undefined ? NaN : Number(v)])),
);
const invariantes = lerCsv('invariantes.csv');
const volume = lerCsv('volume.csv');

// ---------- utilidades ----------
const metrica = (r, nome) => r?.metrics?.[nome]?.values;
const dec = (v, casas) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const ms = (v) => (v === undefined || Number.isNaN(v) ? '—' : `${v < 10 ? dec(v, 1) : dec(v, 0)} ms`);
const pct = (v, casas = 2) => (v === undefined ? '—' : `${dec(v * 100, casas)}%`);
const num = (v) => (v === undefined ? '—' : Math.round(v).toLocaleString('pt-BR'));
const marca = (ok) => (ok ? '✅' : '❌');
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

function limitesReprovados(r) {
  return Object.entries(r.metrics)
    .flatMap(([nome, m]) => Object.entries(m.thresholds || {}).filter(([, t]) => !t.ok).map(([expr]) => `${nome}: ${expr}`));
}

function analisarFase(r, fase) {
  const p = (tipo, est) => {
    const v = metrica(r, `http_req_duration{scenario:${fase.nome},tipo:${tipo}}`);
    return v?.count ? v[est] : undefined; // fase sem esse tipo de requisição: "—", não "0 ms"
  };
  const leituras = metrica(r, `http_req_duration{scenario:${fase.nome},tipo:leitura}`)?.count || 0;
  const escritas = metrica(r, `http_req_duration{scenario:${fase.nome},tipo:escrita}`)?.count || 0;
  const iteracoes = metrica(r, `iterations{scenario:${fase.nome}}`)?.count || 0;
  const descartadas = metrica(r, `dropped_iterations{scenario:${fase.nome}}`)?.count || 0;
  const erros = metrica(r, `http_req_failed{scenario:${fase.nome}}`)?.rate;
  const requisicoes = metrica(r, `http_reqs{scenario:${fase.nome}}`)?.count || 0;
  // A API recusa com 503 quando está no limite (RN-17): separado das demais falhas, que seriam pane
  const recusadas = metrica(r, `http_reqs{scenario:${fase.nome},status:503}`)?.count || 0;
  const outrosErros = requisicoes && erros !== undefined ? Math.max(0, erros * requisicoes - recusadas) / requisicoes : erros;
  const f = {
    nome: fase.nome,
    taxaAlvo: fase.taxa,
    taxaObtida: iteracoes / fase.duracaoS,
    leituraP95: p('leitura', 'p(95)'),
    leituraP99: p('leitura', 'p(99)'),
    escritaP95: p('escrita', 'p(95)'),
    escritaP99: p('escrita', 'p(99)'),
    erros,
    outrosErros,
    recusadas,
    taxaRecusa: requisicoes ? recusadas / requisicoes : 0,
    descartadas,
  };
  const dentro = (valor, limite, quantidade) => quantidade === 0 || (valor !== undefined && valor < limite);
  f.dentroDoSlo =
    dentro(f.leituraP95, SLO.leitura.p95, leituras) &&
    dentro(f.escritaP95, SLO.escrita.p95, escritas) &&
    (erros ?? 0) < SLO.taxaDeErros &&
    descartadas === 0;
  return f;
}

function recursosDoTeste(teste) {
  const janela = linhaDoTempo.find((l) => l.teste === teste);
  if (!janela) return null;
  const amostras = recursos.filter((a) => a.momento >= janela.inicio && a.momento <= janela.fim);
  if (!amostras.length) return null;
  const col = (c) => amostras.map((a) => a[c]).filter((v) => Number.isFinite(v));
  return {
    apiCpuMedia: media(col('api_cpu_pct')),
    apiCpuMax: Math.max(...col('api_cpu_pct')),
    apiMemInicio: col('api_memoria_mb')[0],
    apiMemMax: Math.max(...col('api_memoria_mb')),
    apiMemFim: col('api_memoria_mb').at(-1),
    pgCpuMedia: media(col('postgres_cpu_pct')),
    pgCpuMax: Math.max(...col('postgres_cpu_pct')),
    discoEsperaMax: col('disco_espera_pct').length ? Math.max(...col('disco_espera_pct')) : undefined,
    discoPressaoMax: col('disco_pressao_pct').length ? Math.max(...col('disco_pressao_pct')) : undefined,
  };
}

// ---------- montagem: cada seção vira markdown e HTML a partir dos mesmos dados ----------
const secoes = [];
const resumoJson = { gerado_em: new Date().toISOString(), ambiente: {}, testes: {}, invariantes: [], volume };
const tabela = (cabecalho, linhas) => ({ cabecalho, linhas });
const secao = (titulo, ...blocos) => secoes.push({ titulo, blocos });

const ambiente = {
  'API testada': process.env.API_REF ? `qa-lab-api-pagamentos @ ${process.env.API_REF.slice(0, 7)}` : 'local',
  'Versão do k6': process.env.K6_VERSION || '—',
  'Máquina': process.env.RUNNER_DESCRICAO || 'local',
  Execução: process.env.GITHUB_RUN_URL || '—',
};
resumoJson.ambiente = ambiente;

// Visão geral
const visao = ORDEM.filter((t) => resultados[t]).map((t) => {
  const r = resultados[t];
  const reprovados = limitesReprovados(r);
  resumoJson.testes[t] = {
    duracao_s: r.state.testRunDurationMs / 1000,
    requisicoes: metrica(r, 'http_reqs')?.count,
    erros: metrica(r, 'http_req_failed')?.rate,
    checks: metrica(r, 'checks')?.rate,
    limites_reprovados: reprovados,
  };
  return [
    TITULOS[t],
    `${dec(r.state.testRunDurationMs / 1000, r.state.testRunDurationMs < 10000 ? 1 : 0)} s`,
    num(metrica(r, 'http_reqs')?.count),
    pct(metrica(r, 'http_req_failed')?.rate),
    pct(metrica(r, 'checks')?.rate),
    reprovados.length ? `❌ ${reprovados.length} limite(s) violado(s)` : '✅',
    existsSync(`${PASTA}/${t}.html`) ? `[painel](${t}.html)` : '—',
  ];
});
secao(
  'Visão geral',
  { texto: `SLO: leitura p95 < ${SLO.leitura.p95} ms · escrita p95 < ${SLO.escrita.p95} ms · erros < ${pct(SLO.taxaDeErros, 0)}.` },
  tabela(['Teste', 'Duração', 'Requisições', 'Erros', 'Checks', 'Limites', 'Painel k6'], visao),
);

// Carga
const carga = resultados.carga;
if (carga) {
  const linhas = [
    ['Leitura', 'p95', ms(metrica(carga, 'http_req_duration{tipo:leitura}')?.['p(95)']), `< ${SLO.leitura.p95} ms`],
    ['Leitura', 'p99', ms(metrica(carga, 'http_req_duration{tipo:leitura}')?.['p(99)']), `< ${SLO.leitura.p99} ms`],
    ['Escrita', 'p95', ms(metrica(carga, 'http_req_duration{tipo:escrita}')?.['p(95)']), `< ${SLO.escrita.p95} ms`],
    ['Escrita', 'p99', ms(metrica(carga, 'http_req_duration{tipo:escrita}')?.['p(99)']), `< ${SLO.escrita.p99} ms`],
  ];
  const porEndpoint = Object.keys(carga.metrics)
    .filter((k) => k.startsWith('http_req_duration{name:'))
    .map((k) => {
      const v = carga.metrics[k].values;
      return [k.slice('http_req_duration{name:'.length, -1), num(v.count), ms(v.med), ms(v['p(95)']), ms(v['p(99)']), ms(v.max)];
    });
  resumoJson.testes.carga.slo = linhas;
  secao(
    TITULOS.carga,
    { texto: `Taxa: ${carga.contexto.taxa} operações/s por ${carga.contexto.patamar}, mix de 5 operações.` },
    tabela(['Tipo', 'Percentil', 'Medido', 'SLO'], linhas),
    tabela(['Endpoint', 'Requisições', 'Mediana', 'p95', 'p99', 'Máximo'], porEndpoint),
  );
}

// Testes por fase
for (const t of ['estresse', 'pico', 'resistencia', 'conta-quente']) {
  const r = resultados[t];
  if (!r) continue;
  const fases = r.contexto.fases.map((f) => analisarFase(r, f));
  resumoJson.testes[t].fases = fases;
  const linhas = fases.map((f) => [
    f.nome,
    `${f.taxaAlvo}/s`,
    `${dec(f.taxaObtida, 1)}/s`,
    ms(f.leituraP95),
    ms(f.escritaP95),
    ms(f.escritaP99),
    pct(f.taxaRecusa),
    pct(f.outrosErros),
    num(f.descartadas),
    marca(f.dentroDoSlo),
  ]);
  const blocos = [tabela(['Fase', 'Taxa alvo', 'Obtida', 'Leitura p95', 'Escrita p95', 'Escrita p99', 'Recusadas (503)', 'Outros erros', 'Descartadas', 'No SLO'], linhas)];

  if (t === 'estresse') {
    const dentro = fases.filter((f) => f.dentroDoSlo);
    const capacidade = dentro.length ? dentro[dentro.length - 1].taxaAlvo : 0;
    resumoJson.testes[t].capacidade_no_slo = capacidade;
    const conclusao =
      dentro.length === fases.length
        ? `**Todos os degraus ficaram dentro do SLO: a capacidade é maior que ${capacidade} operações/s** (aumente DEGRAUS para achar o limite).`
        : `**Maior degrau dentro do SLO: ${capacidade} operações/s.**`;
    blocos.unshift({ texto: `${conclusao} "Recusadas (503)" são a API se protegendo: no limite, ela responde na hora \`SERVICO_SOBRECARREGADO\` em vez de enfileirar. "Outros erros" seriam pane. "Descartadas" são operações que o k6 não conseguiu iniciar porque todas as anteriores ainda esperavam resposta: sinal de fila.` });
  }
  if (t === 'pico') {
    const [antes, , depois] = fases;
    const razao = depois.escritaP95 / antes.escritaP95;
    resumoJson.testes[t].recuperacao_escrita_p95 = razao;
    blocos.unshift({ texto: `Escrita p95 depois do pico ÷ antes do pico: **${dec(razao, 2)}×** (perto de 1 = a API voltou ao normal).` });
  }
  if (t === 'resistencia') {
    const razao = fases[2].escritaP95 / fases[0].escritaP95;
    resumoJson.testes[t].deriva_escrita_p95 = razao;
    blocos.unshift({ texto: `Escrita p95 da janela final ÷ janela inicial: **${dec(razao, 2)}×** (perto de 1 = sem degradação acumulada).` });
  }
  if (t === 'conta-quente') {
    const [dist, quente, cruz] = fases;
    const razao = quente.escritaP95 / dist.escritaP95;
    resumoJson.testes[t].custo_da_contencao_p95 = razao;
    blocos.unshift({ texto: `Transferência p95 com todos saindo da mesma conta ÷ contas distribuídas: **${dec(razao, 2)}×**. Transferências cruzadas (A→B e B→A juntas) com erro: **${pct(cruz.erros)}** (deadlock apareceria aqui).` });
  }
  secao(TITULOS[t], ...blocos);
}

// Idempotência
const idem = resultados['idempotencia-concorrente'];
if (idem) {
  const linhas = [
    ['Pedidos (cada um disparado em cópias simultâneas)', num(idem.contexto.pedidos)],
    ['Cópias por pedido', num(idem.contexto.copias)],
    ['Transferências duplicadas', num(metrica(idem, 'transferencias_duplicadas')?.count ?? 0)],
    ['Débitos errados (saldo ≠ um débito)', num(metrica(idem, 'debitos_errados')?.count ?? 0)],
    ['Checks', pct(metrica(idem, 'checks')?.rate)],
  ];
  secao(TITULOS['idempotencia-concorrente'], tabela(['Verificação', 'Resultado'], linhas));
}

// Invariantes
if (invariantes.length) {
  resumoJson.invariantes = invariantes;
  const violacoes = invariantes.reduce((s, i) => s + Number(i.violacoes), 0);
  secao(
    'Integridade do dinheiro depois de toda a carga (SQL)',
    { texto: violacoes === 0 ? '**Nenhuma violação:** nenhum centavo criado, perdido ou duplicado.' : `**${violacoes} violação(ões) encontrada(s).**` },
    tabela(['Regra', 'Violações', ''], invariantes.map((i) => [i.regra, i.violacoes, marca(Number(i.violacoes) === 0)])),
  );
}

// Recursos
const linhasRecursos = ORDEM.map((t) => [t, recursosDoTeste(t)]).filter(([, r]) => r).map(([t, r]) => [
  TITULOS[t],
  `${r.apiCpuMedia.toFixed(0)}% / ${r.apiCpuMax.toFixed(0)}%`,
  `${r.apiMemInicio.toFixed(0)} → ${r.apiMemMax.toFixed(0)} → ${r.apiMemFim.toFixed(0)} MB`,
  `${r.pgCpuMedia.toFixed(0)}% / ${r.pgCpuMax.toFixed(0)}%`,
  r.discoEsperaMax === undefined ? '—' : `${dec(r.discoEsperaMax, 1)}%`,
  r.discoPressaoMax === undefined ? '—' : `${dec(r.discoPressaoMax, 1)}%`,
]);
if (linhasRecursos.length) {
  secao(
    'Uso de recursos durante cada teste',
    { texto: 'CPU como média / máximo das amostras de 5 s. 100% = um núcleo inteiro (a API Node usa um só thread). Memória da API: início → máximo → fim. Disco: pior amostra do % de CPU parado esperando disco (iowait) e do % de tempo com tarefa esperando I/O (pressão do kernel); valores altos indicam COMMIT esperando o disco.' },
    tabela(['Teste', 'CPU da API', 'Memória da API', 'CPU do Postgres', 'Espera por disco (máx)', 'Pressão de I/O (máx)'], linhasRecursos),
  );
}

if (volume.length) {
  secao('Volume no banco ao final', tabela(['Tabela', 'Linhas', 'Tamanho com índices'], volume.map((v) => [v.tabela, num(Number(v.linhas)), v.tamanho_com_indices])));
}

secao('Ambiente', tabela(['', ''], Object.entries(ambiente)));

// ---------- saída ----------
const escapar = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mdInline = (s) =>
  escapar(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');

const md = [`# Resultados de performance — API de Pagamentos`, ''];
const html = [];
for (const { titulo, blocos } of secoes) {
  md.push(`## ${titulo}`, '');
  html.push(`<h2>${escapar(titulo)}</h2>`);
  for (const b of blocos) {
    if (b.texto) {
      md.push(b.texto, '');
      html.push(`<p>${mdInline(b.texto)}</p>`);
    } else {
      md.push(`| ${b.cabecalho.join(' | ')} |`, `|${b.cabecalho.map(() => '---').join('|')}|`);
      b.linhas.forEach((l) => md.push(`| ${l.join(' | ')} |`));
      md.push('');
      html.push(
        `<table><thead><tr>${b.cabecalho.map((c) => `<th>${escapar(c)}</th>`).join('')}</tr></thead><tbody>` +
          b.linhas.map((l) => `<tr>${l.map((c) => `<td>${mdInline(c)}</td>`).join('')}</tr>`).join('') +
          '</tbody></table>',
      );
    }
  }
}

writeFileSync(`${PASTA}/resumo.md`, md.join('\n'));
writeFileSync(`${PASTA}/resumo.json`, JSON.stringify(resumoJson, null, 2));
writeFileSync(
  `${PASTA}/index.html`,
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Performance — API de Pagamentos</title>
<style>
:root{color-scheme:light dark;--borda:#8884;--fundo:#8881}
body{font:15px/1.5 system-ui,sans-serif;max-width:1000px;margin:2rem auto;padding:0 1rem}
h1{margin-bottom:.2rem}h2{margin-top:2.2rem;border-bottom:1px solid var(--borda);padding-bottom:.3rem}
table{border-collapse:collapse;width:100%;margin:.6rem 0;font-variant-numeric:tabular-nums}
th,td{border:1px solid var(--borda);padding:.35rem .6rem;text-align:left}th{background:var(--fundo)}
.sub{opacity:.75}
</style></head><body>
<h1>Resultados de performance — API de Pagamentos</h1>
<p class="sub">Gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} (horário de Brasília) ·
<a href="https://github.com/QApedroHenrique/qa-lab-performance-k6">código e plano de teste</a></p>
${html.join('\n')}
</body></html>`,
);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n'));
console.log(md.join('\n'));
