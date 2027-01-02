insert into universities (name, full_name, city, color, website_url)
select n, 'Universidad de carga ' || n, 'Temuco', '#2563eb', 'https://example.test'
from unnest(array['UFRO', 'UCT', 'UAutónoma', 'UMayor', 'UST']) n;

insert into careers (university_id, external_code, name, area_code, vacantes, first_selected_score, cutoff_score, profile, weights, source_url)
select u.id, 'L' || i, 'Carrera ' || i, a.code, 50, 900, 500 + i % 300, 'Perfil de carga.',
       '{"nem":10,"ranking":20,"lectora":30,"matematica":40,"matematica2":0,"historia":0,"ciencias":0}', 'https://example.test'
from generate_series(1, 143) i
join (select id, row_number() over (order by name) - 1 as k from universities) u on u.k = i % 5
join (select code, row_number() over (order by code) - 1 as k from areas) a on a.k = i % 7;

insert into paes_dates (phase, title, date_start, date_end, date_label, status, icon, source_url)
select 'Fase ' || i, 'Fecha ' || i, current_date + i * 7, current_date + i * 7, 'Fecha ' || i, 'Programado', '-', 'https://example.test'
from generate_series(1, 11) i;
