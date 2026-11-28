// Cliente da API de pagamentos para o k6.
// Cada requisição leva duas tags:
//   name -> agrupa URLs com id variável numa linha só do relatório (ex.: "GET /contas/:id");
//   tipo -> "leitura" ou "escrita" (cada uma tem seu SLO) ou "preparacao" (massa de dados, fora do SLO).
import http from 'k6/http';
import crypto from 'k6/crypto';
import { BASE_URL, CLIENTE, SEGREDO_PIX } from '../config/ambiente.js';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function parametros(nome, tipo, token, extras = {}) {
  const headers = { ...JSON_HEADERS, ...extras };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { name: nome, tipo } };
}

export function obterToken() {
  const resposta = http.post(
    `${BASE_URL}/auth/token`,
    JSON.stringify(CLIENTE),
    parametros('POST /auth/token', 'preparacao'),
  );
  if (resposta.status !== 200) {
    throw new Error(`Não foi possível obter o token: HTTP ${resposta.status} ${resposta.body}`);
  }
  return resposta.json('access_token');
}

export function criarConta(token, nome, documento) {
  return http.post(
    `${BASE_URL}/contas`,
    JSON.stringify({ nome, documento }),
    parametros('POST /contas', 'preparacao', token),
  );
}

/** Assinatura HMAC do webhook PIX: "t=<timestamp>,v1=hmac_sha256(segredo, "<timestamp>.<corpo>")". */
export function assinarPix(corpo, timestamp = Math.floor(Date.now() / 1000)) {
  const hmac = crypto.hmac('sha256', SEGREDO_PIX, `${timestamp}.${corpo}`, 'hex');
  return `t=${timestamp},v1=${hmac}`;
}

/** Simula o provedor PIX avisando que a conta recebeu um PIX (credita a conta). */
export function receberPix(contaId, valor, eventoId, tipo = 'escrita') {
  const corpo = JSON.stringify({ evento_id: eventoId, tipo: 'pix.recebido', conta_id: contaId, valor });
  return http.post(
    `${BASE_URL}/webhooks/pix`,
    corpo,
    parametros('POST /webhooks/pix', tipo, null, { 'X-Assinatura': assinarPix(corpo) }),
  );
}

export function consultarConta(token, contaId) {
  return http.get(`${BASE_URL}/contas/${contaId}`, parametros('GET /contas/:id', 'leitura', token));
}

export function consultarExtrato(token, contaId, limite = 20) {
  return http.get(
    `${BASE_URL}/contas/${contaId}/extrato?limite=${limite}`,
    parametros('GET /contas/:id/extrato', 'leitura', token),
  );
}

/** Monta a requisição de transferência no formato de http.batch (para disparar cópias em paralelo). */
export function requisicaoDeTransferencia(token, { origem, destino, valor, descricao }, chave) {
  return {
    method: 'POST',
    url: `${BASE_URL}/transferencias`,
    body: JSON.stringify({ conta_origem_id: origem, conta_destino_id: destino, valor, descricao }),
    params: parametros('POST /transferencias', 'escrita', token, { 'Idempotency-Key': chave }),
  };
}

export function transferir(token, dados, chave) {
  const r = requisicaoDeTransferencia(token, dados, chave);
  return http.post(r.url, r.body, r.params);
}

export function estornar(token, transferenciaId) {
  return http.post(
    `${BASE_URL}/transferencias/${transferenciaId}/estorno`,
    null,
    parametros('POST /transferencias/:id/estorno', 'escrita', token),
  );
}

/** Lê um campo do corpo JSON sem quebrar a iteração se a resposta não for JSON (ex.: erro 502). */
export function campo(resposta, caminho) {
  try {
    return resposta.json(caminho);
  } catch {
    return undefined;
  }
}
