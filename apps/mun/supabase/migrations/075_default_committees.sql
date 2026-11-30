-- The four default committees (the list the site used to show when the table was
-- empty), as real rows so the delegate/chair forms, seat allocation and chairs all
-- use them. Decided 2026-11-30: "use the default committees". Edit them in
-- Admin → Committees. Inserted only when there are no committees yet, so it never
-- duplicates or overwrites anything. Safe to re-run.
INSERT INTO public.committees (name, description, topics, image_url, total_spots, countries, is_active)
SELECT v.name, v.description, v.topics, v.image_url, 20, '{}'::text[], true
FROM (VALUES
  ('United Nations General Assembly (UNGA)',
   'The main forum for international discussions, where all UN member states collaborate to address global issues.',
   ARRAY['Global Refugee Crisis', 'Humanitarian Aid'], '/images/committees/unga.png'),
  ('World Trade Organization (WTO)',
   'Oversees global trade rules, ensuring stability and fairness in international markets.',
   ARRAY['Trade Wars', 'Economic Sanctions'], '/images/committees/wto.jpg'),
  ('Economic and Social Council (ECOSOC)',
   'ECOSOC coordinates the work of the 14 UN specialized agencies, functional commissions and regional commissions.',
   ARRAY['Sustainable Development Goals', 'Digital Economy'], '/images/committees/ecosoc.avif'),
  ('Human Rights Council (HRC)',
   'Responsible for promoting and protecting human rights worldwide and addressing violations.',
   ARRAY['Modern Slavery', 'Global Supply Chain'], '/images/committees/HRC.png')
) AS v(name, description, topics, image_url)
WHERE NOT EXISTS (SELECT 1 FROM public.committees);
