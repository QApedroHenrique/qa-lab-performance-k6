-- Invariantes do dinheiro, conferidas no banco DEPOIS de toda a carga.
-- Desempenho bom com dado errado é falha: cada linha precisa terminar com 0 violações.
-- Usa agregação + junção (e não subconsulta por linha) porque, depois da carga, o livro-razão tem
-- centenas de milhares de lançamentos.

WITH
liquido_por_conta AS (
  SELECT conta_id, sum(CASE WHEN tipo = 'CREDITO' THEN valor ELSE -valor END) AS liquido
    FROM lancamentos GROUP BY conta_id
),
lancamentos_por_referencia AS (
  SELECT referencia_id, origem, tipo, count(*) AS quantidade
    FROM lancamentos GROUP BY referencia_id, origem, tipo
)
SELECT regra, violacoes FROM (
  -- 1. O saldo guardado na conta é exatamente o que o livro-razão diz
  SELECT 1 AS ordem, 'saldo da conta = créditos - débitos do livro-razão' AS regra, count(*) AS violacoes
    FROM contas c LEFT JOIN liquido_por_conta l ON l.conta_id = c.id
   WHERE c.saldo <> coalesce(l.liquido, 0)

  UNION ALL
  -- 2. Transferência e estorno só movem dinheiro: a soma dos saldos é a soma de tudo que entrou por PIX
  SELECT 2, 'soma dos saldos = soma dos PIX recebidos (nenhum centavo criado ou perdido)',
         CASE WHEN (SELECT coalesce(sum(saldo), 0) FROM contas)
                 = (SELECT coalesce(sum(valor), 0) FROM eventos_pix_recebidos) THEN 0 ELSE 1 END

  UNION ALL
  SELECT 3, 'nenhum saldo negativo', count(*) FROM contas WHERE saldo < 0

  UNION ALL
  -- 4. Cada transferência gerou exatamente 1 débito e 1 crédito
  SELECT 4, 'transferência = 1 débito + 1 crédito', count(*)
    FROM transferencias t
    LEFT JOIN lancamentos_por_referencia d
           ON d.referencia_id = t.id::text AND d.origem = 'TRANSFERENCIA' AND d.tipo = 'DEBITO'
    LEFT JOIN lancamentos_por_referencia c
           ON c.referencia_id = t.id::text AND c.origem = 'TRANSFERENCIA' AND c.tipo = 'CREDITO'
   WHERE coalesce(d.quantidade, 0) <> 1 OR coalesce(c.quantidade, 0) <> 1

  UNION ALL
  -- 5. Estornada tem 1 débito + 1 crédito de estorno; concluída não tem nenhum
  SELECT 5, 'estorno = 1 débito + 1 crédito (e só nas estornadas)', count(*)
    FROM transferencias t
    LEFT JOIN lancamentos_por_referencia d
           ON d.referencia_id = t.id::text AND d.origem = 'ESTORNO' AND d.tipo = 'DEBITO'
    LEFT JOIN lancamentos_por_referencia c
           ON c.referencia_id = t.id::text AND c.origem = 'ESTORNO' AND c.tipo = 'CREDITO'
   WHERE coalesce(d.quantidade, 0) <> (CASE WHEN t.status = 'ESTORNADA' THEN 1 ELSE 0 END)
      OR coalesce(c.quantidade, 0) <> (CASE WHEN t.status = 'ESTORNADA' THEN 1 ELSE 0 END)

  UNION ALL
  -- 6. Idempotência: toda chave concluída aponta para uma transferência que existe, e toda transferência
  --    criada dentro da janela de 24 h tem a sua chave (desde a API 1.2.0, chaves mais velhas expiram).
  SELECT 6, 'transferência ↔ chave de idempotência (janela de 24 h)',
         (SELECT count(*)
            FROM transferencias t
            LEFT JOIN chaves_idempotencia k ON k.corpo_resposta->>'id' = t.id::text
           WHERE k.chave IS NULL AND t.criada_em > now() - interval '24 hours')
       + (SELECT count(*)
            FROM chaves_idempotencia k
            LEFT JOIN transferencias t ON t.id::text = k.corpo_resposta->>'id'
           WHERE k.status_http = 201 AND t.id IS NULL)

  UNION ALL
  SELECT 7, 'nenhuma chave de idempotência sem resposta gravada', count(*)
    FROM chaves_idempotencia WHERE status_http IS NULL

  UNION ALL
  -- 8. Cada evento PIX creditou a conta exatamente uma vez (reenvio do provedor não duplica)
  SELECT 8, 'cada PIX recebido = 1 crédito', count(*)
    FROM eventos_pix_recebidos e
    LEFT JOIN lancamentos_por_referencia p
           ON p.referencia_id = e.evento_id AND p.origem = 'PIX_RECEBIDO' AND p.tipo = 'CREDITO'
   WHERE coalesce(p.quantidade, 0) <> 1
) AS verificacoes
ORDER BY ordem;
