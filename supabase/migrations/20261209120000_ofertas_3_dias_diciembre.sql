-- OFERTAS 3 DÍAS (LA GRADA) — del 9 al 11 de diciembre de 2026
--
-- Qué hace (todo en una sola operación: si algo falla, no se cambia nada):
--   1. Pone EN OFERTA 28 perfumes: guarda el precio normal como «precio tachado» (original_price) y pone el
--      precio de oferta. Marca que la oferta vence el 11 de diciembre. Solo toca perfumes que NO estén ya en oferta.
--   2. Para QUITAR las ofertas después: cambia «false» por «true» en la línea del DESHACER y vuelve a ejecutarlo
--      (devuelve el precio normal y quita la oferta).
--
-- Este archivo NO trae costos (van en tu archivo privado). Los precios de oferta son de contado (lo que ve el cliente).
--
-- Cómo usarlo: GitHub → Actions → «Aplicar script en Supabase» → este archivo (ensayar, luego aplicar).
-- Primera línea «-- OFERTAS 3 DÍAS», última «-- FIN».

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

create temp table ofertas (id bigint primary key, nombre text not null, oferta text not null) on commit drop;
insert into ofertas (id, nombre, oferta) values
  (17, 'Afeef EDP Unisex', 'RD$3,450'),
  (31, 'Al Haramain Aqua Dubai', 'RD$3,150'),
  (47, 'Armaf Club de Nuit Women', 'RD$2,350'),
  (50, 'Armaf Club de Nuit Intense Men', 'RD$2,550'),
  (52, 'Armaf Club de Nuit Milestone', 'RD$2,850'),
  (53, 'Armaf Club de Nuit Sillage', 'RD$2,850'),
  (73, 'Armaf Odyssey Mandarin Sky', 'RD$2,550'),
  (78, 'Armaf Odyssey Toffee Coffee', 'RD$3,150'),
  (93, 'Lattafa Bade''e Al Oud Amethyst', 'RD$2,350'),
  (94, 'Lattafa Bade''e Al Oud For Glory', 'RD$2,350'),
  (157, 'Game of Spades Bid', 'RD$3,850'),
  (160, 'Game of Spades Boston', 'RD$3,850'),
  (164, 'Game of Spades Full House', 'RD$3,850'),
  (168, 'Game of Spades Moon', 'RD$3,850'),
  (178, 'Game of Spades Win', 'RD$3,850'),
  (183, 'Hayaati Black', 'RD$2,150'),
  (184, 'Hayaati Florence', 'RD$2,150'),
  (229, 'Lattafa Fakhar Men', 'RD$2,350'),
  (230, 'Lattafa Fakhar Women', 'RD$2,350'),
  (239, 'Lattafa Hayaati Gold', 'RD$2,150'),
  (317, 'Rasasi Hawas Ice', 'RD$3,050'),
  (319, 'Rasasi Hawas Atlantis', 'RD$2,850'),
  (321, 'Rasasi Hawas Malibu', 'RD$2,850'),
  (323, 'Rasasi Hawas Elixir Men', 'RD$2,850'),
  (408, 'Yara Tous', 'RD$2,250'),
  (424, 'Armaf Eter Arabian Sky', 'RD$3,650'),
  (426, 'Dumont Nitro Elixir Men', 'RD$2,850'),
  (427, 'Dumont Nitro Gold', 'RD$2,850');

-- APLICAR: guarda el precio normal como tachado y pone la oferta (solo si no está ya en oferta).
with hechos as (
  update public.products p
     set original_price = p.price, price = o.oferta,
         offer_label = '3 días de ofertas', offer_ends_at = timestamptz '2026-12-11 23:59:00-04', updated_at = now()
    from ofertas o, modo m
   where not m.deshacer and p.id=o.id and lower(p.name)=lower(o.nombre) and p.original_price is null and p.price <> o.oferta
  returning p.id)
insert into resumen select 1, 'Perfumes puestos en oferta', (select count(*) from hechos),
  (select count(*) from public.products p join ofertas o using(id), modo m where not m.deshacer and p.price=o.oferta and p.original_price is not null),
  (select count(*) from ofertas, modo m where not m.deshacer);

-- DESHACER: devuelve el precio normal y quita la oferta.
with hechos as (
  update public.products p
     set price = p.original_price, original_price = null, offer_label = null, offer_ends_at = null, updated_at = now()
    from ofertas o, modo m
   where m.deshacer and p.id=o.id and lower(p.name)=lower(o.nombre) and p.price=o.oferta and p.original_price is not null
  returning p.id)
insert into resumen select 2, 'Ofertas quitadas (deshacer)', (select count(*) from hechos),
  (select count(*) from public.products p join ofertas o using(id), modo m where m.deshacer and p.original_price is null),
  (select count(*) from ofertas, modo m where m.deshacer);

select cambio, hechos_ahora, ya_estaban, total-hechos_ahora-ya_estaban as sin_cambiar, total from resumen order by orden;

-- La primera vez verás 28 en «hechos_ahora». Repetir: en «ya_estaban».
-- FIN
