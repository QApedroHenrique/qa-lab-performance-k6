// IDEMPOTÊNCIA SOB CONCORRÊNCIA — o mesmo pedido de transferência chega 10 vezes AO MESMO TEMPO
// (o app do cliente repetiu por timeout, o usuário tocou duas vezes, o balanceador reenviou...).
// Pergunta: com tudo chegando junto, a API cria exatamente UMA transferência e debita UMA vez?
// Teste funcional que só aparece sob concorrência: um teste sequencial nunca veria a corrida.
//
// Cada usuário virtual tem o próprio par de contas, então a variação do saldo de origem só pode vir
// do seu próprio pedido: dá para conferir o débito exato.
import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Counter } from 'k6/metrics';
import { campo, consultarConta, obterToken, requisicaoDeTransferencia } from '../lib/api.js';
import { idUnico, inteiroAleatorio } from '../lib/dados.js';
import { prepararContas } from '../lib/massa.js';
import { gerarResumo } from '../lib/relatorio.js';
import { ESTATISTICAS } from '../config/slos.js';

const USUARIOS = Number(__ENV.USUARIOS || 10);
const PEDIDOS_POR_USUARIO = Number(__ENV.PEDIDOS || 20);
const COPIAS = Number(__ENV.COPIAS || 10); // cópias idênticas disparadas em paralelo

const transferenciasDuplicadas = new Counter('transferencias_duplicadas');
const debitosErrados = new Counter('debitos_errados');

export const options = {
  scenarios: {
    rajadas: {
      executor: 'per-vu-iterations',
      vus: USUARIOS,
      iterations: PEDIDOS_POR_USUARIO,
      maxDuration: '3m',
    },
  },
  batchPerHost: COPIAS, // as 10 cópias saem juntas, não em fila
  thresholds: {
    transferencias_duplicadas: ['count==0'],
    debitos_errados: ['count==0'],
    checks: ['rate==1'],
  },
  summaryTrendStats: ESTATISTICAS,
  setupTimeout: '2m',
};

export function setup() {
  const token = obterToken();
  const contas = prepararContas(token, USUARIOS * 2, 100000000, 'idempotencia');
  const pares = [];
  for (let i = 0; i < USUARIOS; i += 1) pares.push([contas[2 * i], contas[2 * i + 1]]);
  return { token, pares };
}

export default function ({ token, pares }) {
  const [origem, destino] = pares[exec.vu.idInTest - 1];
  const valor = inteiroAleatorio(100, 10000);
  const chave = idUnico('rajada');
  const pedido = requisicaoDeTransferencia(token, { origem, destino, valor }, chave);

  const saldoAntes = campo(consultarConta(token, origem), 'saldo');
  const respostas = http.batch(Array.from({ length: COPIAS }, () => pedido));
  const saldoDepois = campo(consultarConta(token, origem), 'saldo');

  const ids = new Set(respostas.map((r) => campo(r, 'id')));
  const originais = respostas.filter((r) => r.status === 201 && r.headers['Idempotency-Replayed'] !== 'true');

  if (ids.size > 1) transferenciasDuplicadas.add(ids.size - 1);
  if (saldoAntes - saldoDepois !== valor) debitosErrados.add(1);

  check(respostas, {
    'rajada: todas as cópias com HTTP 201': (rs) => rs.every((r) => r.status === 201),
    'rajada: todas devolvem a MESMA transferência': () => ids.size === 1,
    'rajada: só uma resposta é a original, as outras são repetição': () => originais.length === 1,
  });
  check(saldoDepois, { 'rajada: saldo debitado exatamente uma vez': (s) => saldoAntes - s === valor });
}

export const handleSummary = gerarResumo('idempotencia-concorrente', {
  usuarios: USUARIOS,
  pedidos: USUARIOS * PEDIDOS_POR_USUARIO,
  copias: COPIAS,
});
