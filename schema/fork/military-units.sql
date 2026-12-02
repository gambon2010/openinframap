-- Fork: the French Army's units found by name (spec 10.113, part D; web-backend
-- search/units.py: "2e REP", "1er RPIMa", "152 RI", "régiment de marche du Tchad"):
-- most barracks are named after a person, not their unit, so a unit is found through
-- its garrison town, at that town's main military site (a base first, else its largest
-- site in use).
--
-- The units and their garrisons: French Wikipedia's "Liste des unités de l'Armée de
-- terre française en activité", read 2026-12-02 (its first part verbatim, the rest from
-- a summary checked against known garrisons), each garrison the commune that holds it
-- (a camp's: Camp de La Valbonne in Béligneux, Canjuers in Montferrat, Auvours in
-- Champagné; Cran-Gevrier merged into Annecy); its training regiments, schools and the
-- units lent to other ministries not read yet. Headquarters, recruiting offices and
-- garrisons abroad or overseas left out (no site of this map is there).
--
-- After sites.sql (the sites) and extra.sql (the communes). Safe to run more than once.

CREATE EXTENSION IF NOT EXISTS unaccent;

DROP TABLE IF EXISTS military_unit;
CREATE TABLE military_unit (
    abbreviation text NOT NULL,     -- "2e REP"
    name text NOT NULL,             -- "2e régiment étranger de parachutistes"
    town text NOT NULL,             -- its garrison's commune, as INSEE names it
    department text NOT NULL,       -- the commune's département (towns share names)
    site_hint text                  -- words of its site's name, where known ("raffalli")
);
INSERT INTO military_unit (abbreviation, name, town, department, site_hint) VALUES
    -- Divisions and brigades (their headquarters).
    ('1re DIV', '1re division', 'Besançon', '25', NULL),
    ('3e DIV', '3e division', 'Marseille', '13', NULL),
    ('2e BB', '2e brigade blindée', 'Strasbourg', '67', NULL),
    ('4e BAC', '4e brigade d''aérocombat', 'Clermont-Ferrand', '63', NULL),
    ('6e BLB', '6e brigade légère blindée', 'Nîmes', '30', NULL),
    ('7e BB', '7e brigade blindée', 'Besançon', '25', NULL),
    ('9e BIMa', '9e brigade d''infanterie de marine', 'Poitiers', '86', NULL),
    ('11e BP', '11e brigade parachutiste', 'Balma', '31', NULL),
    ('19e BART', '19e brigade d''artillerie', 'Béligneux', '01', NULL),
    ('27e BIM', '27e brigade d''infanterie de montagne', 'Grenoble', '38', NULL),
    ('BRCE', 'Brigade de renseignement et cyber-électronique', 'Strasbourg', '67', NULL),
    ('BGen', 'Brigade du génie', 'Angers', '49', NULL),
    -- Infantry.
    ('1er RI', '1er régiment d''infanterie', 'Sarrebourg', '57', NULL),
    ('24e RI', '24e régiment d''infanterie', 'Versailles', '78', NULL),
    ('35e RI', '35e régiment d''infanterie', 'Belfort', '90', NULL),
    ('92e RI', '92e régiment d''infanterie', 'Clermont-Ferrand', '63', NULL),
    ('126e RI', '126e régiment d''infanterie', 'Brive-la-Gaillarde', '19', NULL),
    ('132e RIC', '132e régiment d''infanterie cynotechnique', 'Suippes', '51', NULL),
    ('152e RI', '152e régiment d''infanterie', 'Colmar', '68', 'walter'),
    ('1er RTir', '1er régiment de tirailleurs', 'Épinal', '88', NULL),
    ('16e BCP', '16e bataillon de chasseurs à pied', 'Bitche', '57', NULL),
    ('1er RCP', '1er régiment de chasseurs parachutistes', 'Pamiers', '09', NULL),
    ('7e BCA', '7e bataillon de chasseurs alpins', 'Varces-Allières-et-Risset', '38', NULL),
    ('13e BCA', '13e bataillon de chasseurs alpins', 'Barby', '73', NULL),
    ('27e BCA', '27e bataillon de chasseurs alpins', 'Annecy', '74', NULL),
    -- Troupes de marine.
    ('2e RIMa', '2e régiment d''infanterie de marine', 'Champagné', '72', NULL),
    ('3e RIMa', '3e régiment d''infanterie de marine', 'Vannes', '56', NULL),
    ('21e RIMa', '21e régiment d''infanterie de marine', 'Fréjus', '83', NULL),
    ('RMT', 'Régiment de marche du Tchad', 'Meyenheim', '68', NULL),
    ('1er RPIMa', '1er régiment de parachutistes d''infanterie de marine', 'Bayonne', '64', NULL),
    ('3e RPIMa', '3e régiment de parachutistes d''infanterie de marine', 'Carcassonne', '11', NULL),
    ('8e RPIMa', '8e régiment de parachutistes d''infanterie de marine', 'Castres', '81', NULL),
    ('1er RIMa', '1er régiment d''infanterie de marine', 'Angoulême', '16', NULL),
    ('RICM', 'Régiment d''infanterie chars de marine', 'Poitiers', '86', NULL),
    ('3e RAMa', '3e régiment d''artillerie de marine', 'Montferrat', '83', 'canjuers'),
    ('11e RAMa', '11e régiment d''artillerie de marine', 'Saint-Aubin-du-Cormier', '35', NULL),
    -- Foreign Legion.
    ('1er RE', '1er régiment étranger', 'Aubagne', '13', '1er regiment etranger'),
    ('2e REI', '2e régiment étranger d''infanterie', 'Nîmes', '30', NULL),
    ('13e DBLE', '13e demi-brigade de Légion étrangère', 'La Cavalerie', '12', 'larzac'),
    ('2e REP', '2e régiment étranger de parachutistes', 'Calvi', '2B', 'raffalli'),
    ('1er REC', '1er régiment étranger de cavalerie', 'Marseille', '13', 'carpiagne'),
    ('1er REG', '1er régiment étranger de génie', 'Laudun-l''Ardoise', '30', NULL),
    ('2e REG', '2e régiment étranger de génie', 'Saint-Christol', '84', 'saint-christol'),
    -- Cavalry, armour, helicopters.
    ('1er RCh', '1er régiment de chasseurs', 'Thierville-sur-Meuse', '55', NULL),
    ('1er RS', '1er régiment de spahis', 'Valence', '26', NULL),
    ('2e RD', '2e régiment de dragons', 'Fontevraud-l''Abbaye', '49', NULL),
    ('2e RH', '2e régiment de hussards', 'Haguenau', '67', 'estienne'),
    ('3e RH', '3e régiment de hussards', 'Metz', '57', NULL),
    ('4e RCh', '4e régiment de chasseurs', 'Gap', '05', NULL),
    ('5e RD', '5e régiment de dragons', 'Mailly-le-Camp', '10', 'mailly'),
    ('12e RC', '12e régiment de cuirassiers', 'Olivet', '45', NULL),
    ('501e RCC', '501e régiment de chars de combat', 'Mourmelon-le-Grand', '51', NULL),
    ('1er RHP', '1er régiment de hussards parachutistes', 'Tarbes', '65', NULL),
    ('13e RDP', '13e régiment de dragons parachutistes', 'Martignas-sur-Jalle', '33', NULL),
    ('1er RHC', '1er régiment d''hélicoptères de combat', 'Phalsbourg', '57', 'phalsbourg'),
    ('3e RHC', '3e régiment d''hélicoptères de combat', 'Étain', '55', 'etain'),
    ('4e RHFS', '4e régiment d''hélicoptères des forces spéciales', 'Uzein', '64', NULL),
    ('5e RHC', '5e régiment d''hélicoptères de combat', 'Uzein', '64', NULL),
    ('GAAT', 'Groupe avions de l''Armée de terre', 'Saint-Jacques-de-la-Lande', '35', NULL),
    -- Artillery.
    ('1er RA', '1er régiment d''artillerie', 'Bourogne', '90', NULL),
    ('28e GG', '28e groupe géographique', 'Haguenau', '67', NULL),
    ('40e RA', '40e régiment d''artillerie', 'Suippes', '51', NULL),
    ('54e RA', '54e régiment d''artillerie', 'Hyères', '83', NULL),
    ('61e RA', '61e régiment d''artillerie', 'Chaumont', '52', NULL),
    ('68e RAA', '68e régiment d''artillerie d''Afrique', 'Béligneux', '01', 'valbonne'),
    ('93e RAM', '93e régiment d''artillerie de montagne', 'Varces-Allières-et-Risset', '38', NULL),
    ('35e RAP', '35e régiment d''artillerie parachutiste', 'Tarbes', '65', NULL),
    -- Signals and electronic warfare.
    ('8e RT', '8e régiment de transmissions', 'Suresnes', '92', 'mont-valerien'),
    ('28e RT', '28e régiment de transmissions', 'Issoire', '63', NULL),
    ('40e RT', '40e régiment de transmissions', 'Thionville', '57', NULL),
    ('41e RT', '41e régiment de transmissions', 'Douai', '59', NULL),
    ('44e RT', '44e régiment de transmissions', 'Mutzig', '67', 'moussy'),
    ('48e RT', '48e régiment de transmissions', 'Agen', '47', NULL),
    ('53e RT', '53e régiment de transmissions', 'Lunéville', '54', NULL),
    ('54e RT', '54e régiment de transmissions', 'Haguenau', '67', NULL),
    ('Cyber', 'Régiment de cyberdéfense', 'Saint-Jacques-de-la-Lande', '35', NULL),
    ('785e CGE', '785e compagnie de guerre électronique', 'Saint-Jacques-de-la-Lande', '35', NULL),
    -- Engineers.
    ('3e RG', '3e régiment du génie', 'Charleville-Mézières', '08', NULL),
    ('6e RG', '6e régiment du génie', 'Angers', '49', NULL),
    ('13e RG', '13e régiment du génie', 'Valdahon', '25', 'valdahon'),
    ('19e RG', '19e régiment du génie', 'Besançon', '25', NULL),
    ('25e RGA', '25e régiment du génie de l''air', 'Istres', '13', NULL),
    ('31e RG', '31e régiment du génie', 'Castelsarrasin', '82', NULL),
    ('17e RGP', '17e régiment du génie parachutiste', 'Montauban', '82', NULL),
    -- Train, maintenance, support.
    ('121e RT', '121e régiment du train', 'Montlhéry', '91', NULL),
    ('503e RT', '503e régiment du train', 'Nîmes', '30', NULL),
    ('511e RT', '511e régiment du train', 'Auxonne', '21', NULL),
    ('515e RT', '515e régiment du train', 'Angoulême', '16', NULL),
    ('516e RT', '516e régiment du train', 'Toul', '54', NULL),
    ('519e RT', '519e régiment du train', 'Toulon', '83', NULL),
    ('1er RTP', '1er régiment du train parachutiste', 'Cugnaux', '31', NULL),
    ('14e RILP', '14e régiment d''infanterie et de logistique parachutiste', 'Toulouse', '31', NULL),
    ('2e RMAT', '2e régiment du matériel', 'Bruz', '35', NULL),
    ('3e RMAT', '3e régiment du matériel', 'Muret', '31', NULL),
    ('4e RMAT', '4e régiment du matériel', 'Nîmes', '30', NULL),
    ('6e RMAT', '6e régiment du matériel', 'Besançon', '25', NULL),
    ('7e RMAT', '7e régiment du matériel', 'Lyon', '69', NULL),
    ('8e RMAT', '8e régiment du matériel', 'Mourmelon-le-Grand', '51', NULL),
    ('12e BSMAT', '12e base de soutien du matériel', 'Neuvy-Pailloux', '36', NULL),
    ('13e BSMAT', '13e base de soutien du matériel', 'Clermont-Ferrand', '63', NULL),
    ('14e BSMAT', '14e base de soutien du matériel', 'Nouâtre', '37', NULL),
    ('9e RSAM', '9e régiment de soutien aéromobile', 'Montauban', '82', NULL),
    ('RMED', 'Régiment médical', 'Béligneux', '01', 'valbonne');

-- A unit's abbreviation or a query as a key, however written ("2e REP", "2ème rep",
-- "2 REP", "1er RPIMa", "1 rpima": "2rep", "1rpima"): the number without its ending,
-- then the letters, lower case, without accents, spaces or dots.
CREATE OR REPLACE FUNCTION oim_unit_key(abbreviation text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(
               regexp_replace(lower(unaccent(abbreviation)), '^(\d+)\s*(e|er|re|eme|ere|nd|nde)\M', '\1'),
               '[\s.]', '', 'g')
$$;

-- The military sites a unit can be at: in use (not a disused fort, an office or a
-- recruiting centre).
CREATE OR REPLACE FUNCTION oim_garrison_kind_rank(kind text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
    SELECT array_position(ARRAY['military_base', 'military_airfield', 'military_naval_base',
                                'military_range', 'military_depot', 'military_school', 'military_area',
                                'military_radio', 'military_research', 'military_fort'], kind)
$$;

-- How far from its commune a unit's site can be when its name is known (a camp across
-- the boundary: Carpiagne, in Marseille and Aubagne; real metres).
CREATE OR REPLACE FUNCTION oim_garrison_reach() RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT 15000.0 $$;

-- Each unit at its garrison: the commune of its name in its département (France's
-- communes, extra.commune); its site where that's certain: the one its hint names
-- (near the commune), else the commune's only base (or only site in use). A town with
-- several (Marseille, Haguenau) names none: the unit is shown at the town, rather
-- than at a barracks that may not be its.
DROP TABLE IF EXISTS search_unit;
CREATE TABLE search_unit AS
WITH garrison AS (
    SELECT u.*, c.geometry AS commune
      FROM military_unit u
           JOIN extra.commune c
             ON lower(unaccent(c.name)) = lower(unaccent(u.town)) AND left(c.code, 2) = u.department
), in_use AS (
    SELECT g.abbreviation, f.name, f.kind, f.area, ST_PointOnSurface(f.geometry) AS point
      FROM garrison g
           JOIN site_feature f
             ON f.category = 'military' AND oim_garrison_kind_rank(f.kind) IS NOT NULL
            AND f.geometry && g.commune AND ST_Intersects(f.geometry, g.commune)
), hinted AS (
    SELECT DISTINCT ON (g.abbreviation) g.abbreviation, f.name, ST_PointOnSurface(f.geometry) AS point
      FROM garrison g
           JOIN site_feature f
             ON f.category = 'military' AND oim_garrison_kind_rank(f.kind) IS NOT NULL
            AND lower(unaccent(f.name)) LIKE '%' || g.site_hint || '%'
            AND ST_DWithin(f.geometry, g.commune, oim_garrison_reach() * oim_max_stretch())
            AND ST_DWithin(f.geometry, g.commune, oim_units(oim_garrison_reach(), g.commune))
     ORDER BY g.abbreviation, f.area DESC NULLS LAST
), alone AS (
    -- The commune's only base, else its only site in use.
    SELECT DISTINCT ON (abbreviation) abbreviation, name, point
      FROM in_use i
     WHERE (kind = 'military_base' AND 1 = (SELECT count(*) FROM in_use b
                                              WHERE b.abbreviation = i.abbreviation AND b.kind = 'military_base'))
        OR 1 = (SELECT count(*) FROM in_use a WHERE a.abbreviation = i.abbreviation)
     ORDER BY abbreviation, kind = 'military_base' DESC
)
SELECT g.abbreviation, g.name, g.town, coalesce(h.name, a.name) AS site,
       oim_unit_key(g.abbreviation) AS unit_key,
       lower(unaccent(g.name || ' ' || g.town)) AS words,
       ST_Transform(coalesce(h.point, a.point, ST_PointOnSurface(g.commune)), 4326) AS geometry
  FROM garrison g
       LEFT JOIN hinted h ON h.abbreviation = g.abbreviation
       LEFT JOIN alone a ON a.abbreviation = g.abbreviation;

CREATE INDEX search_unit_key ON search_unit (unit_key);
ANALYZE search_unit;
