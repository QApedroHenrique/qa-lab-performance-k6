-- Volume deixado pela bateria de testes: quantas linhas e quanto disco cada tabela ocupa.
-- Ajuda a ler o teste de resistência (tabela que só cresce deixa a API mais lenta com o tempo?).
ANALYZE; -- atualiza a contagem estimada de linhas (n_live_tup), que fica defasada depois de muita escrita

SELECT relname AS tabela,
       n_live_tup AS linhas,
       pg_size_pretty(pg_total_relation_size(relid)) AS tamanho_com_indices
  FROM pg_stat_user_tables
 ORDER BY pg_total_relation_size(relid) DESC;
