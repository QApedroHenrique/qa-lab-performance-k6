// Fim de teste: mostra o resumo no terminal e grava o resultado completo em relatorios/<teste>.json,
// que o scripts/montar-relatorio.mjs transforma na página e no resumo do CI.
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

export function gerarResumo(teste, contexto = {}) {
  return (dados) => {
    // setup_data fica de fora: tem o token de acesso, e o relatório é publicado.
    const { setup_data: _, ...semSegredos } = dados;
    const resultado = { teste, contexto, ...semSegredos };
    return {
      stdout: textSummary(dados, { indent: ' ', enableColors: true }),
      [`relatorios/${teste}.json`]: JSON.stringify(resultado, null, 2),
    };
  };
}
