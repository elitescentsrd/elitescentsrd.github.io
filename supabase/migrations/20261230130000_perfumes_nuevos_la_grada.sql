-- PERFUMES NUEVOS DE LA GRADA — 30 de diciembre de 2026
--
-- Qué hace (todo en una sola operación: si algo falla, no se cambia nada):
--   Agrega 63 perfumes que no estaban en la tienda (números 541 al 603): los del catálogo del 21 de noviembre y los
--   lanzamientos del 30 de diciembre. Los de RD$7,000 o más quedan «Solo por encargo». Salen sin notas hasta que las
--   escribas en el panel.
--
-- IMPORTANTE: las fotos están en img/productos/. Aplícalo DESPUÉS de que esta rama esté unida a main: el sitio exige
-- foto para cada perfume activo y, sin ellas, la página deja de publicarse.
--
-- Este archivo NO trae costos. Los precios son a dos pagos (lo que guarda la base); el público ve el de contado.
-- Si alguno de esos números ya está ocupado por otro perfume, se detiene sin cambiar nada. Es seguro repetirlo.
--
-- Cómo usarlo: GitHub → Actions → «Aplicar script en Supabase» → este archivo (ensayar, luego aplicar).
-- DESHACER: cambia «false» por «true» en la línea marcada y vuelve a ejecutarlo.

-- 0) Comprobaciones: si falta algo, se detiene con un mensaje claro y no cambia nada.
do $$
begin
  if to_regclass('public.products') is null then
    raise exception 'No existe la tabla public.products. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products' and column_name = 'brand') then
    raise exception 'La tabla products no tiene las columnas esperadas (brand). No se cambió nada.';
  end if;
end $$;

-- 0b) Turno: aparta la tabla unos segundos sin quedarse esperando. Si alguien está comprando en ese momento, suelta
--     todo, espera un instante y vuelve a intentar (así no choca: «deadlock detected»).
do $$
begin
  for intento in 1..80 loop
    begin
      lock table public.products in share row exclusive mode nowait;
      return;
    exception when lock_not_available then
      perform pg_sleep(0.25);
    end;
  end loop;
  raise exception 'La tienda está muy ocupada en este momento. Espera un minuto y vuelve a darle Run. No se cambió nada.';
end $$;

create temp table modo on commit drop as select false as deshacer;  -- ← DESHACER: cambia false por true
create temp table resumen (orden int, cambio text, hechos_ahora bigint, ya_estaban bigint, total bigint) on commit drop;

-- 1) Los perfumes nuevos.
create temp table nuevos (
  id bigint primary key, name text not null, brand text not null, price text not null, size text not null,
  gender text not null, availability text not null
) on commit drop;
insert into nuevos (id, name, brand, price, size, gender, availability) values
  (541, 'Xerjoff X Lamborghini Avanguardia EDP', 'Xerjoff', 'RD$35,850', '100 ML', 'unisex', 'disponible'),
  (542, 'Xerjoff X Lamborghini Fierezza EDP', 'Xerjoff', 'RD$35,850', '100 ML', 'unisex', 'disponible'),
  (543, 'Xerjoff X Lamborghini Perseveranza EDP', 'Xerjoff', 'RD$35,850', '100 ML', 'unisex', 'disponible'),
  (544, 'Maison Francis Kurkdjian Baccarat Rouge 540 EDP', 'Maison Francis Kurkdjian', 'RD$31,650', '70 ML', 'unisex', 'disponible'),
  (545, 'Creed Green Irish Tweed EDP', 'Creed', 'RD$26,550', '100 ML', 'hombre', 'disponible'),
  (546, 'Initio Musk Therapy Extrait de Parfum', 'Initio', 'RD$19,850', '90 ML', 'unisex', 'disponible'),
  (547, 'Xerjoff 1861 Naxos EDP', 'Xerjoff', 'RD$16,850', '100 ML', 'unisex', 'disponible'),
  (548, 'Lorenzo Pazzaglia Tropikalys Karma Extrait de Parfum', 'Lorenzo Pazzaglia', 'RD$14,550', '50 ML', 'unisex', 'disponible'),
  (549, 'Lorenzo Pazzaglia Adam & Eve''s Dress Extrait de Parfum', 'Lorenzo Pazzaglia', 'RD$14,150', '50 ML', 'unisex', 'disponible'),
  (550, 'Lorenzo Pazzaglia Sex Sea Extrait de Parfum', 'Lorenzo Pazzaglia', 'RD$14,150', '50 ML', 'unisex', 'disponible'),
  (551, 'Chanel Chance EDP', 'Chanel', 'RD$12,650', '100 ML', 'mujer', 'disponible'),
  (552, 'Chanel Coco Mademoiselle EDP', 'Chanel', 'RD$12,350', '100 ML', 'mujer', 'disponible'),
  (553, 'YSL Libre Berry Crush EDP Women', 'Yves Saint Laurent', 'RD$11,450', '90 ML', 'mujer', 'disponible'),
  (554, 'Chanel Allure Homme Sport Cologne', 'Chanel', 'RD$11,250', '100 ML', 'hombre', 'disponible'),
  (555, 'Versace Yellow Diamond EDT Women', 'Versace', 'RD$10,150', '200 ML', 'mujer', 'disponible'),
  (556, 'Armani My Way EDP Women', 'Giorgio Armani', 'RD$9,750', '90 ML', 'mujer', 'disponible'),
  (557, 'Tom Ford Ombré Leather EDP', 'Tom Ford', 'RD$9,350', '50 ML', 'unisex', 'disponible'),
  (558, 'Paco Rabanne Fame In Love Parfum Elixir Women Refillable', 'Paco Rabanne', 'RD$8,950', '80 ML', 'mujer', 'disponible'),
  (559, 'Givenchy Gentleman Réserve Privée EDP Men', 'Givenchy', 'RD$8,150', '100 ML', 'hombre', 'disponible'),
  (560, 'Givenchy Gentleman Society Ambrée EDP Men', 'Givenchy', 'RD$7,850', '60 ML', 'hombre', 'disponible'),
  (561, 'Versace Crystal Noir EDT', 'Versace', 'RD$7,050', '90 ML', 'mujer', 'disponible'),
  (562, 'Dolce & Gabbana Pour Femme EDP Women', 'Dolce & Gabbana', 'RD$6,950', '100 ML', 'mujer', 'disponible'),
  (563, 'Hugo Boss Bottled Tonic EDT Men', 'Hugo Boss', 'RD$5,650', '100 ML', 'hombre', 'disponible'),
  (564, 'French Avenue Amber Empire', 'French Avenue', 'RD$4,850', '100 ML', 'unisex', 'disponible'),
  (565, 'Arabiyat Prestige Mahd Al Dhahab EDP', 'Arabiyat Prestige', 'RD$4,850', '100 ML', 'unisex', 'disponible'),
  (566, 'Hugo Boss In Motion EDT Men', 'Hugo Boss', 'RD$4,850', '100 ML', 'hombre', 'disponible'),
  (567, 'Bharara Rome Elixir Parfum Men', 'Bharara', 'RD$4,050', '100 ML', 'hombre', 'disponible'),
  (568, 'Bharara Rome My Spirit EDP Men', 'Bharara', 'RD$4,050', '100 ML', 'hombre', 'disponible'),
  (569, 'Bharara Rome La Bomba', 'Bharara', 'RD$3,850', '100 ML', 'unisex', 'disponible'),
  (570, 'Afnan Zimaya Mazaaj Infused EDP', 'Afnan', 'RD$3,550', '100 ML', 'unisex', 'disponible'),
  (571, 'Afnan 9 PM Pour Femme', 'Afnan', 'RD$3,550', '100 ML', 'mujer', 'disponible'),
  (572, 'Bharara Champagne Blue', 'Bharara', 'RD$3,150', '100 ML', 'unisex', 'disponible'),
  (573, 'Cuba Green EDT Men', 'Cuba', 'RD$2,050', '100 ML', 'hombre', 'disponible'),
  (574, 'Carolina Herrera La Bomba EDP', 'Carolina Herrera', 'RD$11,450', '80 ML', 'mujer', 'disponible'),
  (575, '212 VIP Rosé NY Rodeo Limited Edition EDP Women', 'Carolina Herrera', 'RD$8,650', '80 ML', 'mujer', 'disponible'),
  (576, 'Versace Dylan Blue Pour Femme EDP', 'Versace', 'RD$7,350', '100 ML', 'mujer', 'disponible'),
  (577, 'Armani Stronger With You Parfum', 'Giorgio Armani', 'RD$9,550', '100 ML', 'hombre', 'disponible'),
  (578, 'Valentino Donna Born In Roma Yellow Dream EDP', 'Valentino', 'RD$9,550', '100 ML', 'mujer', 'disponible'),
  (579, 'Paco Rabanne Phantom In Red Parfum Elixir Men', 'Paco Rabanne', 'RD$8,750', '100 ML', 'hombre', 'disponible'),
  (580, 'Nautica Voyage Sport', 'Nautica', 'RD$3,250', '100 ML', 'hombre', 'disponible'),
  (581, 'Lattafa Khamrah Mira EDP Women', 'Lattafa', 'RD$4,250', '100 ML', 'mujer', 'disponible'),
  (582, 'Barakkat Rouge 540 White EDP', 'Barakkat', 'RD$3,050', '100 ML', 'unisex', 'disponible'),
  (583, 'Armaf Odyssey Soda Pop', 'Armaf', 'RD$4,050', '100 ML', 'unisex', 'disponible'),
  (584, 'Armaf Odyssey Nexus', 'Armaf', 'RD$4,050', '100 ML', 'hombre', 'disponible'),
  (585, 'Armaf Odyssey Li''chi Lush', 'Armaf', 'RD$4,050', '100 ML', 'unisex', 'disponible'),
  (586, 'Armaf Odyssey French Kiss', 'Armaf', 'RD$4,050', '100 ML', 'unisex', 'disponible'),
  (587, 'Armaf Odyssey Mandarin Sky Vintage', 'Armaf', 'RD$3,250', '100 ML', 'hombre', 'disponible'),
  (588, 'Armaf Odyssey Diam Black', 'Armaf', 'RD$3,850', '100 ML', 'unisex', 'disponible'),
  (589, 'Armaf Odyssey Aqua Elixir', 'Armaf', 'RD$4,150', '100 ML', 'hombre', 'disponible'),
  (590, 'Armaf Odyssey Pink Venom', 'Armaf', 'RD$4,350', '100 ML', 'mujer', 'disponible'),
  (591, 'Set Lattafa Khamrah Collection 4PCS', 'Sets', 'RD$4,350', '4 x 25 ML', 'unisex', 'disponible'),
  (592, 'Lattafa Qimmah For Women', 'Lattafa', 'RD$2,550', '100 ML', 'mujer', 'disponible'),
  (593, 'Lattafa Asad Polar', 'Lattafa', 'RD$3,550', '100 ML', 'hombre', 'disponible'),
  (594, 'Armaf Club de Nuit Intense Overdose', 'Armaf', 'RD$3,750', '105 ML', 'hombre', 'disponible'),
  (595, 'Armaf Club de Nuit Bling', 'Armaf', 'RD$3,850', '105 ML', 'unisex', 'disponible'),
  (596, 'Al Haramain Aqua Dubai 100 ML', 'Al Haramain', 'RD$4,350', '100 ML', 'unisex', 'disponible'),
  (597, 'Set Lattafa Badee Al Oud Noble Blush 2PCS', 'Sets', 'RD$3,550', 'Set 2 piezas', 'mujer', 'disponible'),
  (598, '212 NYC EDT Women', 'Carolina Herrera', 'RD$4,750', '100 ML', 'mujer', 'disponible'),
  (599, 'Azzaro Wanted By Night EDP Men', 'Azzaro', 'RD$6,150', '100 ML', 'hombre', 'disponible'),
  (600, 'Gucci Guilty Pour Homme EDT', 'Gucci', 'RD$4,950', '', 'hombre', 'disponible'),
  (601, 'Polo Blue EDT Men', 'Ralph Lauren', 'RD$3,750', '40 ML', 'hombre', 'disponible'),
  (602, 'F by Ferragamo Black EDT Men', 'Salvatore Ferragamo', 'RD$4,250', '100 ML', 'hombre', 'disponible'),
  (603, 'Moschino Toy Boy 2', 'Moschino', 'RD$4,750', '100 ML', 'hombre', 'disponible');

-- Si algún número ya está ocupado por otro perfume (con otro nombre), se detiene sin cambiar nada.
do $$
declare
  choque text;
begin
  select string_agg('#' || p.id || ' ' || p.name, ', ') into choque
    from public.products p join nuevos n using (id)
   where lower(p.name) <> lower(n.name);
  if choque is not null then
    raise exception 'Uno o más números ya están ocupados por otro perfume (%). No se cambió nada: avísame para ajustar el archivo.', choque;
  end if;
end $$;

-- 2) Agregar (o, si DESHACER, quitar).
with hechos as (
  insert into public.products (id, name, brand, price, size, gender, availability, notes_top, notes_heart, notes_base, sort_order, active)
  overriding system value
  select n.id, n.name, n.brand, n.price, n.size, n.gender, n.availability,
         array[]::text[], array[]::text[], array[]::text[],
         (select coalesce(max(sort_order), 0) from public.products) + row_number() over (order by n.id), true
    from nuevos n, modo m
   where not m.deshacer and not exists (select 1 from public.products p where p.id = n.id)
  returning id
)
insert into resumen
select 1, 'Perfumes nuevos agregados', (select count(*) from hechos),
       (select count(*) from public.products p join nuevos n using (id), modo m where not m.deshacer),
       (select count(*) from nuevos, modo m where not m.deshacer);

with hechos as (
  delete from public.products p
   using nuevos n, modo m
   where m.deshacer and p.id = n.id and lower(p.name) = lower(n.name)
  returning p.id
)
insert into resumen
select 1, 'Perfumes nuevos quitados (deshacer)', (select count(*) from hechos),
       (select count(*) from nuevos n, modo m where m.deshacer and not exists (select 1 from public.products p where p.id = n.id)),
       (select count(*) from nuevos, modo m where m.deshacer);

-- Que el panel siga numerando después del último perfume.
select setval(pg_get_serial_sequence('public.products', 'id'), greatest((select max(id) from public.products), 1));

-- 3) Resultado.
select cambio, hechos_ahora, ya_estaban, total - hechos_ahora - ya_estaban as sin_cambiar, total
  from resumen
 order by orden, cambio;

-- La primera vez verás «hechos_ahora = 63». Si lo repites: aparecen en «ya_estaban».
-- FIN
