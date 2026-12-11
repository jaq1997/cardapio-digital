-- ==========================================================================
-- CADASTRO INICIAL — SERVIÇOS DA TARÓLOGA (app-servicos)
-- Rode DEPOIS da supabase_servicos_migration.sql.
--
-- ANTES DE RODAR: troque SEU_STORE_ID (aparece uma vez, logo abaixo)
-- pelo id da loja dela (o auth.uid do login dela no Supabase).
--
-- PENDÊNCIAS (confirmar com ela):
--   • Preço da "Escolha de Caminhos" e da "Limpeza Espiritual de Mágoas"
--     → cadastradas como INATIVAS (não aparecem no site) até ter preço;
--       depois é só pôr o preço e ativar no admin
--   • As artes de Abertura de Caminhos (R$117) e Atrai Clientes (R$287)
--     mostram o preço antigo; no site vale o preço novo (R$137 e R$357)
--
-- Imagens: img_url fica vazio; depois de subir as artes no R2/Storage,
-- é só colar a URL de cada uma (os nomes de arquivo batem com o "slug").
-- ==========================================================================

DO $$
DECLARE
  v_store TEXT := 'SEU_STORE_ID';
BEGIN
  IF v_store = 'SEU_STORE_ID' THEN
    RAISE EXCEPTION 'Troque SEU_STORE_ID pelo id da loja antes de rodar';
  END IF;

  -- CATEGORIAS
  INSERT INTO store_categories (id, store_id, name, position) VALUES
    (v_store || '-tarot',      v_store, 'Tarot clássico',     1),
    (v_store || '-exu-pomba',  v_store, 'Exu & Pomba Gira',   2),
    (v_store || '-trabalhos',  v_store, 'Trabalhos espirituais', 3)
  ON CONFLICT (id) DO NOTHING;

  -- SERVIÇOS
  INSERT INTO store_products
    (id, store_id, nome, categoria, descricao, preco_grande, duracao_min, modo_atendimento, position, status)
  VALUES
    -- ---------- TIRAGENS: TAROT CLÁSSICO (agenda) ----------
    (v_store || '-cruz-celtica', v_store, 'Cruz Céltica', v_store || '-tarot',
     'Tiragem de 10 cartas para uma visão completa da situação: momento presente, obstáculos, influências passadas, futuro imediato e o desfecho.',
     45, 60, 'agenda', 1, 'ativo'),
    (v_store || '-esclarecimento', v_store, 'Esclarecimento', v_store || '-tarot',
     'Tiragem de 5 cartas para entender uma situação: como você a vê, como agir, o que você se recusa a ver e qual o propósito.',
     35, 60, 'agenda', 2, 'ativo'),
    (v_store || '-reconciliacao', v_store, 'Reconciliação', v_store || '-tarot',
     'Tiragem de 11 cartas: o motivo da separação, o sentimento de cada um, se existe outra pessoa e se tende a haver reconciliação.',
     40, 60, 'agenda', 3, 'ativo'),
    (v_store || '-templo-do-diabo', v_store, 'Templo do Diabo', v_store || '-tarot',
     'Tiragem de 6 cartas sobre fidelidade: traição, intenções, conversas pelas costas, pensamentos de término e se há outra pessoa.',
     60, 60, 'agenda', 4, 'ativo'),
    (v_store || '-escolha-de-caminhos', v_store, 'Escolha de Caminhos', v_store || '-tarot',
     'Tiragem de 8 cartas para comparar duas opções: o que favorece, o que precisa melhorar, a perspectiva e o conselho de cada caminho.',
     0, 60, 'agenda', 5, 'inativo'),

    -- ---------- TIRAGENS: EXU & POMBA GIRA (agenda) ----------
    (v_store || '-recados-da-pomba-gira', v_store, 'Recados da Pomba Gira', v_store || '-exu-pomba',
     'A mensagem da Pomba Gira para você agora: o que bloqueia seus caminhos, a energia ao seu redor, o amor e o conselho dela.',
     60, 60, 'agenda', 6, 'ativo'),
    (v_store || '-entre-encruzilhadas-e-rosas', v_store, 'Entre Encruzilhadas e Rosas', v_store || '-exu-pomba',
     'Tiragem de 5 cartas com recados, orientações e avisos de Exu e Pomba Gira, da palavra de cada um até a mensagem final.',
     45, 60, 'agenda', 7, 'ativo'),
    (v_store || '-caminhos-do-amor', v_store, 'Caminhos do Amor', v_store || '-exu-pomba',
     'O caminho da relação, se existe futuro entre vocês, as possibilidades, o que bloqueia o amor e a melhor atitude a tomar.',
     40, 60, 'agenda', 8, 'ativo'),
    (v_store || '-meus-dons-e-minha-magia', v_store, 'Meus Dons & Minha Magia', v_store || '-exu-pomba',
     'Descubra seus dons espirituais, seu dom mais forte, sua afinidade com a magia e o caminho espiritual com mais potencial.',
     55, 60, 'agenda', 9, 'ativo'),
    (v_store || '-pomba-gira-mudancas', v_store, 'Minha Pomba Gira Quer Quais Mudanças?', v_store || '-exu-pomba',
     'O que sua Pomba Gira quer que você mude, o que está te prejudicando, o que deixar para trás e como agir daqui em diante.',
     55, 60, 'agenda', 10, 'ativo'),
    (v_store || '-recado-do-meu-exu', v_store, 'Recado do Meu Exu', v_store || '-exu-pomba',
     'O recado do seu Exu: o que está te bloqueando, a atitude para abrir caminhos, o aprendizado do momento e a mensagem final.',
     55, 60, 'agenda', 11, 'ativo'),
    (v_store || '-palavra-da-pombagira', v_store, 'A Palavra da Pombagira', v_store || '-exu-pomba',
     'O que ela quer te dizer hoje, o conselho dela, o que bloqueia seu caminho, como recuperar seu poder e o que deixar para trás.',
     55, 60, 'agenda', 12, 'ativo'),
    (v_store || '-amor-futuro', v_store, 'Amor Futuro', v_store || '-exu-pomba',
     'Método espiritual para saber se você vai encontrar um amor, como será essa pessoa, quando chega e o que essa relação trará.',
     45, 60, 'agenda', 13, 'ativo'),
    (v_store || '-ha-algo-feito', v_store, 'Há Algo Feito?', v_store || '-exu-pomba',
     'Investiga se existe energia ou influência negativa, sua origem, a área da vida afetada e o caminho para afastá-la.',
     45, 60, 'agenda', 14, 'ativo'),

    -- ---------- TRABALHOS ESPIRITUAIS (direto no WhatsApp) ----------
    (v_store || '-corte-de-lacos', v_store, 'Corte de Laços', v_store || '-trabalhos',
     'Finalize o que te faz mal: corte tristeza, pobreza, pessoas tóxicas, amores do passado, inveja e energias negativas.',
     95, 60, 'whatsapp', 15, 'ativo'),
    (v_store || '-abertura-de-caminhos', v_store, 'Abertura de Caminhos', v_store || '-trabalhos',
     'Elimine bloqueios e abra caminhos na área que escolher: financeira, amorosa, espiritual, contra inveja, saúde ou estudos.',
     137, 60, 'whatsapp', 16, 'ativo'),
    (v_store || '-caldeirao-da-bruxa', v_store, 'O Caldeirão da Bruxa', v_store || '-trabalhos',
     'Devolve o mal, a inveja e as energias densas para quem enviou, enquanto limpa e protege seu campo energético.',
     197, 60, 'whatsapp', 17, 'ativo'),
    (v_store || '-atrai-clientes-no-abacaxi', v_store, 'Atrai Clientes no Abacaxi', v_store || '-trabalhos',
     'Trabalho de atração e prosperidade comercial: mais clientes, movimento nas vendas e crescimento do negócio.',
     357, 60, 'whatsapp', 18, 'ativo'),
    (v_store || '-pote-da-cigana', v_store, 'O Pote da Cigana', v_store || '-trabalhos',
     'Trabalho da Cigana para atrair o que te faz bem nas áreas amorosa, financeira e espiritual: prosperidade, paz e proteção.',
     297, 60, 'whatsapp', 19, 'ativo'),
    (v_store || '-limpeza-de-magoas', v_store, 'Limpeza Espiritual de Mágoas', v_store || '-trabalhos',
     'Para quem carrega mágoas, ressentimentos e decepções: trabalha o desapego, o perdão e traz mais leveza ao coração.',
     0, 60, 'whatsapp', 20, 'inativo'),
    (v_store || '-quebra-e-devolucao', v_store, 'Quebra e Devolução ao Remetente', v_store || '-trabalhos',
     'Ritual para desfazer e devolver demandas, invejas e energias negativas à origem, com limpeza dos caminhos e proteção.',
     267, 60, 'whatsapp', 21, 'ativo'),
    (v_store || '-metodo-do-sal', v_store, 'Método Feitiço do Sal', v_store || '-trabalhos',
     'Método espiritual simples e versátil para direcionar sua intenção à área que desejar: amorosa, financeira, espiritual, profissional ou pessoal. Pode ser feito a cada 15 dias.',
     150, 60, 'whatsapp', 22, 'ativo')
  ON CONFLICT (id) DO NOTHING;

  -- GRADE SEMANAL (seg: 10–13, 14–16, 19–22 · ter a sex: 10–13, 14–22)
  IF NOT EXISTS (SELECT 1 FROM store_availability WHERE store_id = v_store) THEN
    INSERT INTO store_availability (store_id, dia_semana, inicio, fim) VALUES
      (v_store, 1, '10:00', '13:00'), (v_store, 1, '14:00', '16:00'), (v_store, 1, '19:00', '22:00'),
      (v_store, 2, '10:00', '13:00'), (v_store, 2, '14:00', '22:00'),
      (v_store, 3, '10:00', '13:00'), (v_store, 3, '14:00', '22:00'),
      (v_store, 4, '10:00', '13:00'), (v_store, 4, '14:00', '22:00'),
      (v_store, 5, '10:00', '13:00'), (v_store, 5, '14:00', '22:00');
  END IF;
END $$;
