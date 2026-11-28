// Massa de dados criada no setup() de cada teste, antes da carga começar.
// As requisições de preparação levam tipo "preparacao" e não entram no cálculo dos SLOs.
import { criarConta, receberPix, campo } from './api.js';
import { gerarCpf } from './dados.js';

const TENTATIVAS_POR_CONTA = 3; // CPF aleatório pode, raramente, repetir um já cadastrado (HTTP 409)

/**
 * Cria `quantidade` contas e credita `saldoInicial` (centavos) em cada uma via webhook PIX.
 * Retorna a lista de ids. Falha cedo se a API não estiver respondendo como esperado.
 */
export function prepararContas(token, quantidade, saldoInicial, rotulo = 'carga') {
  const execucao = Date.now();
  const contas = [];

  for (let i = 0; i < quantidade; i += 1) {
    let conta;
    for (let tentativa = 1; tentativa <= TENTATIVAS_POR_CONTA && !conta; tentativa += 1) {
      const resposta = criarConta(token, `Cliente ${rotulo} ${i + 1}`, gerarCpf());
      if (resposta.status === 201) conta = campo(resposta, 'id');
      else if (resposta.status !== 409) {
        throw new Error(`Falha ao criar conta de teste: HTTP ${resposta.status} ${resposta.body}`);
      }
    }
    if (!conta) throw new Error('Não foi possível criar uma conta com CPF inédito.');

    const credito = receberPix(conta, saldoInicial, `massa-${rotulo}-${execucao}-${i}`, 'preparacao');
    if (credito.status !== 200) {
      throw new Error(`Falha ao creditar a conta de teste: HTTP ${credito.status} ${credito.body}`);
    }
    contas.push(conta);
  }
  return contas;
}
