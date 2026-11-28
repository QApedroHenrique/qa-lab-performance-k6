// Jornadas de uso da carteira digital. Cada uma é uma iteração do k6 e verifica a resposta,
// porque resposta rápida e errada não conta como sucesso.
import { check } from 'k6';
import {
  campo,
  consultarConta,
  consultarExtrato,
  estornar,
  receberPix,
  transferir,
} from './api.js';
import { escolher, escolherPar, idUnico, inteiroAleatorio } from './dados.js';

/**
 * Modelo de uso (workload model): proporção de cada operação no tráfego.
 * Premissas em docs/plano-de-performance.md, seção 4.
 */
export const MIX = {
  consultarSaldo: 0.45,
  verExtrato: 0.25,
  fazerTransferencia: 0.2,
  receberPixJornada: 0.08,
  transferirEEstornar: 0.02,
};

// Valores pequenos (R$ 1,00 a R$ 100,00) e saldo inicial alto: a carga nunca esbarra em saldo insuficiente,
// então qualquer recusa da API é erro de verdade, não regra de negócio.
const VALOR_MIN = 100;
const VALOR_MAX = 10000;

export function consultarSaldo(dados) {
  const resposta = consultarConta(dados.token, escolher(dados.contas));
  check(resposta, {
    'saldo: HTTP 200': (r) => r.status === 200,
    'saldo: valor inteiro e não negativo': (r) => Number.isInteger(campo(r, 'saldo')) && campo(r, 'saldo') >= 0,
  });
}

export function verExtrato(dados) {
  const resposta = consultarExtrato(dados.token, escolher(dados.contas));
  check(resposta, {
    'extrato: HTTP 200': (r) => r.status === 200,
    'extrato: lista de lançamentos': (r) => Array.isArray(campo(r, 'lancamentos')),
  });
}

/** Transferência entre duas contas aleatórias. Retorna a resposta para quem precisar do id. */
export function fazerTransferencia(dados, origemFixa) {
  const [origem, destino] = origemFixa
    ? [origemFixa, escolher(dados.destinos || dados.contas)]
    : escolherPar(dados.contas);
  const valor = inteiroAleatorio(VALOR_MIN, VALOR_MAX);
  const resposta = transferir(dados.token, { origem, destino, valor, descricao: 'teste de carga' }, idUnico('trf'));
  check(resposta, {
    'transferência: HTTP 201': (r) => r.status === 201,
    'transferência: valor e status corretos': (r) =>
      campo(r, 'valor') === valor && campo(r, 'status') === 'CONCLUIDA',
  });
  return resposta;
}

export function receberPixJornada(dados) {
  const resposta = receberPix(escolher(dados.contas), inteiroAleatorio(VALOR_MIN, VALOR_MAX), idUnico('pix'));
  check(resposta, {
    'pix: HTTP 200': (r) => r.status === 200,
    'pix: processado': (r) => campo(r, 'status') === 'PROCESSADO',
  });
}

export function transferirEEstornar(dados) {
  const transferencia = fazerTransferencia(dados);
  if (transferencia.status !== 201) return;
  const resposta = estornar(dados.token, campo(transferencia, 'id'));
  check(resposta, {
    'estorno: HTTP 200': (r) => r.status === 200,
    'estorno: status ESTORNADA': (r) => campo(r, 'status') === 'ESTORNADA',
  });
}

const JORNADAS = { consultarSaldo, verExtrato, fazerTransferencia, receberPixJornada, transferirEEstornar };
const ACUMULADO = Object.entries(MIX).reduce((lista, [nome, peso]) => {
  const anterior = lista.length ? lista[lista.length - 1][1] : 0;
  lista.push([nome, anterior + peso]);
  return lista;
}, []);

/** Sorteia uma jornada respeitando o MIX (usado nos testes de estresse, pico e resistência). */
export function jornadaMista(dados) {
  const sorteio = Math.random();
  const [nome] = ACUMULADO.find(([, limite]) => sorteio < limite) || ACUMULADO[ACUMULADO.length - 1];
  JORNADAS[nome](dados);
}

/** Cenários de taxa de chegada constante, um por jornada, nas proporções do MIX. */
export function cenariosDoMix({ taxaPorSegundo, estagios, maxVUs = 200 }) {
  const cenarios = {};
  for (const [jornada, peso] of Object.entries(MIX)) {
    const porMinuto = (taxa) => (taxa === 0 ? 0 : Math.max(1, Math.round(taxa * peso * 60)));
    cenarios[jornada] = {
      executor: 'ramping-arrival-rate',
      exec: jornada,
      startRate: 0,
      timeUnit: '1m',
      preAllocatedVUs: Math.max(2, Math.ceil(taxaPorSegundo * peso)),
      maxVUs,
      stages: estagios.map(({ duracao, fator }) => ({ duration: duracao, target: porMinuto(taxaPorSegundo * fator) })),
    };
  }
  return cenarios;
}
