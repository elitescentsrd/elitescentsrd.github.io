-- OFERTAS DEL 30 DE DICIEMBRE DE 2026 (solo hoy)
--
-- Qué hace (todo en una sola operación: si algo falla, no se cambia nada):
--   1. Pone EN OFERTA 74 perfumes hasta las 11:59 p. m. de hoy. El precio normal queda guardado como «Antes» y
--      la tienda lo devuelve sola al terminar (public.expire_offers, cada 5 minutos).
--   2. Lattafa Musamam Black Intense (#51) estaba «Agotado»: vuelve a estar disponible con su precio al día.
-- Si un perfume ya está en oferta o su precio no es el de hoy (lo cambiaste a mano), ese no se toca.
--
-- Este archivo NO trae costos. El precio de oferta es de contado (lo que ve el cliente); «hoy» es el de dos pagos (lo que
-- guarda la base).
--
-- Cómo usarlo: GitHub → Actions → «Aplicar script en Supabase» → este archivo (ensayar, luego aplicar).
-- DESHACER: cambia «false» por «true» en la línea marcada y vuelve a ejecutarlo.

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='original_price') then
    raise exception 'Falta la columna original_price (migración de ofertas). No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='offer_ends_at') then
    raise exception 'Falta la columna offer_ends_at. No se cambió nada.';
  end if;
end $$;

do $$
begin
  for intento in 1..80 loop
    begin lock table public.products in share row exclusive mode nowait; return;
    exception when lock_not_available then perform pg_sleep(0.25); end;
  end loop;
  raise exception 'La tienda está muy ocupada. Espera un minuto y vuelve a darle Run. No se cambió nada.';
end $$;

create temp table modo on commit drop as select false as deshacer;  -- ← DESHACER: cambia false por true
create temp table resumen (orden int, cambio text, hechos_ahora bigint, ya_estaban bigint, total bigint) on commit drop;

create temp table ofertas (id bigint primary key, nombre text not null, hoy text not null, oferta text not null) on commit drop;
insert into ofertas (id, nombre, hoy, oferta) values
  (1, '212 Sexy EDT Men', 'RD$5,550', 'RD$4,550'),
  (7, '360 Red EDP Women', 'RD$3,850', 'RD$3,150'),
  (8, '360 Red EDP Men', 'RD$3,850', 'RD$3,150'),
  (28, 'Al Haramain Gold Edition', 'RD$3,850 / RD$4,650', 'RD$3,250 / RD$4,050'),
  (31, 'Al Haramain Aqua Dubai', 'RD$4,450', 'RD$3,650'),
  (47, 'Armaf Club de Nuit Women', 'RD$3,350', 'RD$2,750'),
  (48, 'Armaf Club de Nuit Blue Iconic', 'RD$4,250', 'RD$3,550'),
  (52, 'Armaf Club de Nuit Milestone', 'RD$3,950', 'RD$3,250'),
  (54, 'Armaf Club de Nuit Untold', 'RD$3,650', 'RD$3,150'),
  (55, 'Armaf Club de Nuit Urban Elixir', 'RD$4,250', 'RD$3,550'),
  (62, 'Armaf Odyssey Mandarin Elixir', 'RD$3,650', 'RD$2,950'),
  (64, 'Armaf Odyssey Aqua', 'RD$3,550', 'RD$2,950'),
  (65, 'Armaf Odyssey Artisto', 'RD$3,750', 'RD$3,050'),
  (67, 'Armaf Odyssey Black Forest', 'RD$4,450', 'RD$3,650'),
  (68, 'Armaf Odyssey Candee Woman', 'RD$3,550', 'RD$2,850'),
  (73, 'Armaf Odyssey Mandarin Sky', 'RD$3,350', 'RD$2,750'),
  (75, 'Armaf Odyssey Montagne', 'RD$4,050', 'RD$3,550'),
  (78, 'Armaf Odyssey Toffee Coffee', 'RD$4,450', 'RD$3,650'),
  (86, 'Lattafa Asad Elixir', 'RD$3,950', 'RD$3,250'),
  (113, 'Calvin Klein Eternity Men', 'RD$4,250', 'RD$3,550'),
  (114, 'Calvin Klein Eternity Women', 'RD$4,950', 'RD$4,050'),
  (115, 'Calvin Klein Obsession', 'RD$3,350', 'RD$2,950'),
  (116, 'Calvin Klein One', 'RD$3,250', 'RD$2,750'),
  (152, 'French Avenue Aether Extrait', 'RD$4,450', 'RD$3,650'),
  (156, 'French Avenue Liquid Brun', 'RD$3,450', 'RD$2,950'),
  (157, 'Game of Spades Bid', 'RD$6,150', 'RD$5,050'),
  (162, 'Game of Spades Double Bonus', 'RD$6,050', 'RD$4,950'),
  (168, 'Game of Spades Moon', 'RD$5,650', 'RD$4,550'),
  (178, 'Game of Spades Win', 'RD$5,650', 'RD$4,550'),
  (180, 'Game of Spades All-In', 'RD$6,050', 'RD$4,950'),
  (196, 'Issey Miyake Sport', 'RD$5,250', 'RD$4,350'),
  (200, 'JPG Le Beau 4.2 EDT Men', 'RD$8,750', 'RD$7,350'),
  (201, 'JPG Le Beau Le Parfum 4.2 EDP', 'RD$9,450', 'RD$8,050'),
  (204, 'JPG Le Male Elixir 2.5 EDP Men', 'RD$8,950', 'RD$7,550'),
  (205, 'JPG Le Male Elixir 4.2 EDP Men', 'RD$9,050', 'RD$7,650'),
  (211, 'Lattafa Khamrah', 'RD$3,350', 'RD$2,750'),
  (213, 'Lattafa Khamrah Qahw', 'RD$3,350', 'RD$2,750'),
  (221, 'Lattafa Asad Bourbon', 'RD$3,050', 'RD$2,550'),
  (252, 'Lattafa Pride Peace Love', 'RD$3,850', 'RD$3,150'),
  (257, 'Lattafa Pride Art Of Universe', 'RD$4,450', 'RD$3,850'),
  (270, 'Lattafa Rave Now', 'RD$3,050', 'RD$2,550'),
  (274, 'Lattafa Teriaq', 'RD$3,750', 'RD$3,050'),
  (293, 'Moschino Toy 2 Bubble Gum', 'RD$5,250', 'RD$4,350'),
  (308, 'Paco One Million EDT Men', 'RD$6,350', 'RD$5,250'),
  (336, 'Set Armaf Club De Nuit Intense 4 Piece Gift', 'RD$5,150', 'RD$4,250'),
  (338, 'Set - Armaf Odyssey Limoni 4PCS', 'RD$4,950', 'RD$4,050'),
  (346, 'Set - Azzaro Wanted Eau De Parfum', 'RD$6,950', 'RD$5,750'),
  (355, 'Set - Game Of Spades Collection 3PCS', 'RD$5,550', 'RD$4,550'),
  (390, 'Valentino Donna Women EDP', 'RD$8,750', 'RD$7,350'),
  (396, 'Versace Eros Eu De Parfum Men', 'RD$6,950', 'RD$5,750'),
  (398, 'Versace Eros Energy EDP Men', 'RD$7,700', 'RD$6,450'),
  (405, 'Yara Elixir EDP', 'RD$4,450', 'RD$3,650'),
  (406, 'Yara Moi', 'RD$2,850', 'RD$2,350'),
  (407, 'Yara Rosado', 'RD$2,850', 'RD$2,350'),
  (408, 'Yara Tous', 'RD$3,050', 'RD$2,550'),
  (422, 'Armaf Club de Nuit Elite', 'RD$5,150', 'RD$4,250'),
  (425, 'Bharara Mast Rome Pink pour Vanille', 'RD$3,850', 'RD$3,150'),
  (436, 'Lattafa Al Noble Ameer', 'RD$3,350', 'RD$2,750'),
  (437, 'Lattafa Al Noble Safeer', 'RD$3,350', 'RD$2,750'),
  (440, 'Lattafa Bade''e Al Oud Black Exposed', 'RD$4,950', 'RD$4,050'),
  (445, 'Lattafa Pride Amethyst', 'RD$4,950', 'RD$4,050'),
  (447, 'Lattafa Pride Love in Paris', 'RD$4,250', 'RD$3,550'),
  (448, 'Lattafa Pride New York The City of Dreams', 'RD$4,250', 'RD$3,550'),
  (454, 'Rayhaan Azul', 'RD$4,050', 'RD$3,350'),
  (464, '212 NYC EDT Men', 'RD$6,750', 'RD$5,550'),
  (470, 'JPG Le Male Pride Edition EDT Men', 'RD$9,050', 'RD$7,650'),
  (472, '360 For Men EDT', 'RD$3,850', 'RD$3,150'),
  (484, 'Set Dolce & Gabbana Light Blue Women 2PCS', 'RD$6,950', 'RD$5,750'),
  (486, 'Set Game of Spades Collection II 3PCS', 'RD$6,950', 'RD$5,750'),
  (508, 'Moschino Toy 2 Gummy', 'RD$6,950', 'RD$5,750'),
  (509, 'Moschino Toy 2 Yummy', 'RD$6,950', 'RD$5,750'),
  (523, 'Game of Spades Trick', 'RD$5,650', 'RD$4,550'),
  (524, 'Lattafa Fakhar Platin', 'RD$3,150', 'RD$2,650'),
  (536, 'Set Calvin Klein CK One 3PCS', 'RD$5,450', 'RD$4,550');

do $$
begin
  if now() >= timestamptz '2026-12-30 23:59:00-04' and not (select deshacer from modo) then
    raise exception 'Estas ofertas eran solo para el 30 de diciembre y ya terminaron. No se cambió nada.';
  end if;
end $$;

-- APLICAR: el precio de hoy pasa a «Antes» y entra la oferta.
with hechos as (
  update public.products p
     set original_price = p.price, price = o.oferta,
         offer_label = 'Ofertas 30 de diciembre', offer_ends_at = timestamptz '2026-12-30 23:59:00-04', updated_at = now()
    from ofertas o, modo m
   where not m.deshacer and p.id = o.id and lower(p.name) = lower(o.nombre) and p.original_price is null and p.price = o.hoy
  returning p.id)
insert into resumen select 1, 'Perfumes puestos en oferta', (select count(*) from hechos),
  (select count(*) from public.products p join ofertas o using (id), modo m where not m.deshacer and p.price = o.oferta and p.original_price is not null),
  (select count(*) from ofertas, modo m where not m.deshacer);

with hechos as (
  update public.products p set price = 'RD$4,250', availability = 'disponible', updated_at = now()
    from modo m
   where not m.deshacer and p.id = 51 and lower(p.name) = 'lattafa musamam black intense' and p.original_price is null
     and p.price = 'RD$3,650' and p.availability = 'agotado'
  returning p.id)
insert into resumen select 2, 'Musamam Black Intense disponible otra vez', (select count(*) from hechos),
  (select count(*) from public.products p, modo m where not m.deshacer and p.id = 51 and p.price = 'RD$4,250' and p.availability = 'disponible'),
  (select count(*) from modo m where not m.deshacer);

-- DESHACER: devuelve el precio normal y quita la oferta.
with hechos as (
  update public.products p
     set price = p.original_price, original_price = null, offer_label = null, offer_ends_at = null, updated_at = now()
    from ofertas o, modo m
   where m.deshacer and p.id = o.id and p.price = o.oferta and p.original_price is not null and p.offer_label = 'Ofertas 30 de diciembre'
  returning p.id)
insert into resumen select 3, 'Ofertas quitadas (deshacer)', (select count(*) from hechos),
  (select count(*) from public.products p join ofertas o using (id), modo m where m.deshacer and p.original_price is null),
  (select count(*) from ofertas, modo m where m.deshacer);

with hechos as (
  update public.products p set price = 'RD$3,650', availability = 'agotado', updated_at = now()
    from modo m where m.deshacer and p.id = 51 and p.price = 'RD$4,250' and p.availability = 'disponible'
  returning p.id)
insert into resumen select 4, 'Musamam Black Intense vuelve a «Agotado» (deshacer)', (select count(*) from hechos),
  (select count(*) from public.products p, modo m where m.deshacer and p.id = 51 and p.availability = 'agotado'),
  (select count(*) from modo m where m.deshacer);

-- Resultado. «ya_estaban» = de una ejecución anterior; «sin_cambiar» = no se tocó (precio distinto o ya en otra oferta).
select cambio, hechos_ahora, ya_estaban, total - hechos_ahora - ya_estaban as sin_cambiar, total from resumen where total > 0 order by orden;
-- FIN
