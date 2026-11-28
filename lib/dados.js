// Geração de dados de teste. Todos os dados são FICTÍCIOS.
import exec from 'k6/execution';

export function inteiroAleatorio(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function escolher(lista) {
  return lista[Math.floor(Math.random() * lista.length)];
}

/** Dois itens diferentes da lista (origem e destino de uma transferência). */
export function escolherPar(lista) {
  const i = Math.floor(Math.random() * lista.length);
  let j = Math.floor(Math.random() * (lista.length - 1));
  if (j >= i) j += 1;
  return [lista[i], lista[j]];
}

function digitoVerificador(base) {
  const pesoInicial = base.length + 1;
  let soma = 0;
  for (let i = 0; i < base.length; i += 1) soma += Number(base[i]) * (pesoInicial - i);
  const resto = (soma * 10) % 11;
  return resto === 10 ? 0 : resto;
}

/** CPF fictício que passa no algoritmo dos dígitos verificadores, mas não pertence a ninguém. */
export function gerarCpf() {
  let base;
  do {
    base = String(inteiroAleatorio(0, 999999999)).padStart(9, '0');
  } while (/^(\d)\1{8}$/.test(base));
  const d1 = digitoVerificador(base);
  const d2 = digitoVerificador(base + d1);
  return `${base}${d1}${d2}`;
}

/**
 * Identificador único na execução (chave de idempotência, id de evento PIX).
 * Inclui o momento da execução para não colidir com dados de uma execução anterior no mesmo banco.
 */
export function idUnico(prefixo) {
  const vu = exec.vu.idInTest;
  const iteracao = exec.vu.iterationInInstance;
  return `${prefixo}-${Date.now()}-${vu}-${iteracao}-${inteiroAleatorio(0, 1e6)}`;
}
