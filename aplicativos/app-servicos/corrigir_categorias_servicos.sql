-- Substitua SEU_STORE_ID somente no editor SQL do Supabase.
UPDATE store_products AS p
SET categoria = c.name
FROM store_categories AS c
WHERE p.store_id = 'SEU_STORE_ID'
  AND c.store_id = p.store_id
  AND p.categoria = c.id::text
  AND p.categoria IS DISTINCT FROM c.name
RETURNING p.nome, p.categoria;
