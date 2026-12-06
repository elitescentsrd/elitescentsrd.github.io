-- PRECIOS NUEVOS · CATÁLOGO LA GRADA DEL 21 DE NOVIEMBRE — 6 de diciembre de 2026
--
-- Qué hace (todo en una sola operación: si algo falla, no se cambia nada):
--   1. Actualiza el precio de 64 perfumes con los costos del catálogo de La Grada del 21 de noviembre, usando tu
--      fórmula y la estrategia de cada perfume (la de siempre). Los que llegan a RD$7,000 o más quedan «Solo por
--      encargo» (regla de siempre, la aplica la base sola).
--   2. Guarda una copia de cómo estaban (private.precios_antes_lagrada_20261206), para poder deshacer.
--
-- Lo que cambiaste a mano en el panel se respeta: un precio solo se cambia si sigue igual al de hoy.
-- Este archivo NO trae costos (van en tu archivo privado). Los precios son a dos pagos (lo que guarda la base).
--
-- NO incluidos (revísalos a mano en el panel): multi-tamaño y saltos raros — Al Haramain Gold Edition, Diesel Plus Plus
-- Man. Te los paso aparte. (Mancera French Riviera SÍ va: es nicho caro de verdad, no era error.)
--
-- Cómo usarlo: GitHub → Actions → «Aplicar script en Supabase» → este archivo (primero «ensayar», luego «aplicar»).
-- O Supabase → SQL Editor → pega TODO → Run. La primera línea dice «-- PRECIOS NUEVOS» y la última «-- FIN».
-- Es seguro repetirlo. DESHACER: cambia «false» por «true» en la línea marcada y vuelve a ejecutarlo.

-- 0) Comprobaciones.
do $$
begin
  if to_regprocedure('private.is_store_admin()') is null then
    raise exception 'No existe private.is_store_admin(): aplica antes la migración de administrador. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='availability') then
    raise exception 'La tabla products no tiene la columna availability. No se cambió nada.';
  end if;
end $$;

-- 0b) Turno: aparta la tabla sin quedarse esperando.
do $$
begin
  for intento in 1..80 loop
    begin
      lock table public.products in share row exclusive mode nowait; return;
    exception when lock_not_available then perform pg_sleep(0.25);
    end;
  end loop;
  raise exception 'La tienda está muy ocupada. Espera un minuto y vuelve a darle Run. No se cambió nada.';
end $$;

create temp table modo on commit drop as select false as deshacer;  -- ← DESHACER: cambia false por true
create temp table resumen (orden int, cambio text, hechos_ahora bigint, ya_estaban bigint, total bigint) on commit drop;

-- 1) Precios que cambian. «antes» = precio de hoy (dos pagos). Si dice otra cosa (lo cambiaste a mano), no se toca.
create temp table cambios (id bigint primary key, nombre text not null, antes text not null, ahora text not null) on commit drop;
insert into cambios (id, nombre, antes, ahora) values
  (27, 'Al Haramain Dubai Night', 'RD$5,800', 'RD$4,450'),
  (31, 'Al Haramain Aqua Dubai', 'RD$4,450', 'RD$4,950'),
  (36, 'Ariana Grande Cloud', 'RD$4,850', 'RD$5,750'),
  (37, 'Ariana Grande Cloud Intense 2.0', 'RD$5,250', 'RD$5,750'),
  (54, 'Armaf Club de Nuit Untold', 'RD$3,650', 'RD$4,250'),
  (62, 'Armaf Odyssey Mandarin Elixir', 'RD$3,650', 'RD$4,250'),
  (65, 'Armaf Odyssey Artisto', 'RD$3,750', 'RD$4,450'),
  (75, 'Armaf Odyssey Montagne', 'RD$4,050', 'RD$3,550'),
  (87, 'Lattafa Asad', 'RD$2,950', 'RD$3,250'),
  (102, 'Bharara King', 'RD$5,150', 'RD$5,350'),
  (104, 'Bharara Rome Extradose', 'RD$3,000', 'RD$3,850'),
  (113, 'Calvin Klein Eternity Men', 'RD$4,250', 'RD$5,050'),
  (116, 'Calvin Klein One', 'RD$3,250', 'RD$3,750'),
  (128, 'Dior Sauvage EDP', 'RD$12,350', 'RD$12,150'),
  (144, 'Lattafa Eclaire', 'RD$3,050', 'RD$3,550'),
  (156, 'French Avenue Liquid Brun', 'RD$3,450', 'RD$4,050'),
  (157, 'Game of Spades Bid', 'RD$6,150', 'RD$6,050'),
  (159, 'Game of Spades Bonus', 'RD$5,650', 'RD$6,050'),
  (160, 'Game of Spades Boston', 'RD$5,650', 'RD$6,050'),
  (161, 'Game of Spades Diamond', 'RD$5,650', 'RD$6,050'),
  (163, 'Game of Spades Emerald', 'RD$5,650', 'RD$6,050'),
  (164, 'Game of Spades Full House', 'RD$5,650', 'RD$6,050'),
  (166, 'Game of Spades High Roller', 'RD$5,650', 'RD$6,050'),
  (167, 'Game of Spades King', 'RD$5,650', 'RD$6,050'),
  (168, 'Game of Spades Moon', 'RD$5,650', 'RD$6,050'),
  (169, 'Game of Spades No Limit', 'RD$5,650', 'RD$6,050'),
  (172, 'Game of Spades Rouge Extrait', 'RD$5,650', 'RD$6,050'),
  (174, 'Game of Spades Royale', 'RD$5,650', 'RD$6,050'),
  (177, 'Game of Spades Wildcard', 'RD$5,650', 'RD$6,050'),
  (178, 'Game of Spades Win', 'RD$5,650', 'RD$6,050'),
  (189, 'Paco Rabanne Invictus', 'RD$6,950', 'RD$7,850'),
  (190, 'Paco Rabanne Invictus Parfum', 'RD$6,950', 'RD$8,150'),
  (201, 'JPG Le Beau Le Parfum 4.2 EDP', 'RD$9,450', 'RD$10,650'),
  (221, 'Lattafa Asad Bourbon', 'RD$3,050', 'RD$3,550'),
  (233, 'Lattafa Give Me Gourmand Choco Overdose', 'RD$4,050', 'RD$3,550'),
  (236, 'Lattafa Give Me Gourmand Vanilla Freak', 'RD$4,050', 'RD$3,550'),
  (257, 'Lattafa Pride Art Of Universe', 'RD$4,450', 'RD$4,950'),
  (286, 'Mont Blanc Explorer EDP', 'RD$5,350', 'RD$6,450'),
  (291, 'Montale Paris Starry Nights', 'RD$6,950', 'RD$7,850'),
  (295, 'Moschino Toy Boy', 'RD$5,450', 'RD$5,250'),
  (298, 'Nautica Voyage', 'RD$2,650', 'RD$2,850'),
  (308, 'Paco One Million EDT Men', 'RD$6,350', 'RD$6,850'),
  (309, 'Paco Rabanne Phantom EDT Men', 'RD$6,950', 'RD$7,850'),
  (315, 'Prada Luna Rossa Ocean', 'RD$6,950', 'RD$8,050'),
  (317, 'Rasasi Hawas Ice', 'RD$4,450', 'RD$4,750'),
  (327, 'Rayhaan Elixir', 'RD$4,950', 'RD$3,550'),
  (340, 'Set - Yves Saint Laurent 2PCS', 'RD$6,950', 'RD$7,650'),
  (345, 'Set - Game Of Spades Full House', 'RD$6,150', 'RD$6,650'),
  (346, 'Set - Azzaro Wanted Eau De Parfum', 'RD$6,950', 'RD$7,650'),
  (355, 'Set - Game Of Spades Collection 3PCS', 'RD$5,550', 'RD$7,050'),
  (378, 'Emper Intenso', 'RD$3,250', 'RD$3,550'),
  (394, 'Versace Dylan Blue EDT', 'RD$6,550', 'RD$6,950'),
  (398, 'Versace Eros Energy EDP Men', 'RD$7,700', 'RD$6,850'),
  (419, 'Set - Game Of Spades Wildcard', 'RD$6,150', 'RD$6,650'),
  (424, 'Armaf Eter Arabian Sky', 'RD$4,750', 'RD$4,950'),
  (456, 'Rayhaan Tropical Vibe', 'RD$4,950', 'RD$4,450'),
  (473, 'Valentino Uomo Born In Roma EDT', 'RD$9,850', 'RD$8,750'),
  (478, 'Mancera French Riviera', 'RD$10,150', 'RD$34,550'),
  (507, 'Jimmy Choo I Want Choo Forever EDP', 'RD$6,950', 'RD$7,350'),
  (508, 'Moschino Toy 2 Gummy', 'RD$6,950', 'RD$7,450'),
  (509, 'Moschino Toy 2 Yummy', 'RD$6,950', 'RD$7,050'),
  (512, 'Paco Lady Million EDP Women', 'RD$6,950', 'RD$7,450'),
  (521, 'Game of Spades Bluff', 'RD$5,650', 'RD$6,050'),
  (523, 'Game of Spades Trick', 'RD$5,650', 'RD$6,050');

-- Copia de respaldo (solo la primera vez, solo los que se van a cambiar).
create table if not exists private.precios_antes_lagrada_20261206 (
  id bigint primary key, price text not null, availability text not null, guardado timestamptz not null default now());
revoke all on private.precios_antes_lagrada_20261206 from public, anon, authenticated;
insert into private.precios_antes_lagrada_20261206 (id, price, availability)
select p.id, p.price, p.availability from public.products p join cambios c using (id), modo m
 where not m.deshacer and lower(p.name)=lower(c.nombre) and p.price=c.antes
on conflict (id) do nothing;

-- Aplicar: cambia el precio (la base pone «encargo» sola si llega a RD$7,000).
with hechos as (
  update public.products p set price=c.ahora, updated_at=now()
    from cambios c, modo m
   where not m.deshacer and p.id=c.id and lower(p.name)=lower(c.nombre) and p.price=c.antes
  returning p.id)
insert into resumen select 1, 'Precios actualizados', (select count(*) from hechos),
  (select count(*) from public.products p join cambios c using (id), modo m where not m.deshacer and p.price=c.ahora),
  (select count(*) from cambios, modo m where not m.deshacer);

-- Deshacer: devuelve precio y disponibilidad de antes (solo donde el precio sigue siendo el que puso este archivo).
with hechos as (
  update public.products p set price=b.price, availability=b.availability, updated_at=now()
    from cambios c join private.precios_antes_lagrada_20261206 b using (id), modo m
   where m.deshacer and p.id=c.id and lower(p.name)=lower(c.nombre) and p.price=c.ahora
  returning p.id)
insert into resumen select 2, 'Precios devueltos (deshacer)', (select count(*) from hechos),
  (select count(*) from public.products p join cambios c using (id), modo m where m.deshacer and p.price=c.antes),
  (select count(*) from cambios, modo m where m.deshacer);

-- 2) Resultado. «sin_cambiar» = no se tocaron (ya estaban o el precio de hoy es distinto al esperado).
select cambio, hechos_ahora, ya_estaban, total-hechos_ahora-ya_estaban as sin_cambiar, total
  from (
    select orden,cambio,hechos_ahora,ya_estaban,total from resumen
    union all
    select 3, 'No se tocó #'||c.id||' '||c.nombre||': '||
      case when p.id is null then 'ya no está' when lower(p.name)<>lower(c.nombre) then 'se llama «'||p.name||'»'
           else 'dice '||p.price||' y se esperaba '||c.antes end, null,null,null
      from cambios c left join public.products p using (id), modo m
     where not m.deshacer and (p.id is null or lower(p.name)<>lower(c.nombre) or (p.price<>c.antes and p.price<>c.ahora))
  ) r order by orden, cambio;

-- La primera vez verás los 64 en «hechos_ahora». Si lo repites: en «ya_estaban».
-- FIN
