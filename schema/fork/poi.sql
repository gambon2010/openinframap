-- Fork: points of interest (docs/plans/archive/poi-search.md): the named shops, restaurants,
-- offices... of osm_object (osm-objects.sql), for the search box and the map's shops and
-- services (search_poi; their families: poi-families.sql), and the list of what's inside a building (web-backend indoor/), which leave out the same
-- things. Run after osm-objects.sql, indoor.sql, extra.sql and poi-families.sql.

CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Made again from scratch: the search's table first (it reads the kinds' words), after
-- the map's view of it.
DROP VIEW IF EXISTS shop;
DROP MATERIALIZED VIEW IF EXISTS search_poi;

-- What a point of interest is: its first of these tags' value ("bakery", "toilets").
CREATE OR REPLACE FUNCTION oim_poi_what(tags jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT coalesce(tags ->> 'shop', tags ->> 'amenity', tags ->> 'office', tags ->> 'craft',
                    tags ->> 'healthcare', tags ->> 'tourism', tags ->> 'leisure', tags ->> 'vending')
$$;

-- "11 Boulevard du Fier"; some addresses name a place instead of a street. None for a
-- number alone, which says nothing.
CREATE OR REPLACE FUNCTION oim_poi_street_address(tags jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT concat_ws(' ', tags ->> 'addr:housenumber', street)
      FROM (SELECT coalesce(tags ->> 'addr:street', tags ->> 'addr:place') AS street) s
     WHERE street <> ''
$$;

-- Not listed nor searched: the furniture and fittings of a place, not what one goes
-- there for (the owner, 2026-11-23: lifts, waste baskets, outdoor seating, pickup
-- stations, waiting areas...), and car parks and information boards (2026-11-24).
CREATE OR REPLACE FUNCTION oim_poi_left_out(what text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT what = ANY(ARRAY[
        'elevator', 'escalator', 'waste_basket', 'recycling', 'bench', 'outdoor_seating',
        'waiting_area', 'parcel_locker', 'vending_machine', 'information', 'ticket_validator',
        'parking', 'parking_space', 'parking_entrance', 'bicycle_parking', 'shelter', 'pitch',
        'drinking_water', 'telephone', 'clock'])
$$;

-- The words for the commonest kinds (90% of France's points of interest), in French
-- and English: "boulangerie molsheim" and "bakery molsheim" both find Molsheim's.
DROP TABLE IF EXISTS poi_kind_word;
CREATE TABLE poi_kind_word (what text PRIMARY KEY, fr text NOT NULL, en text NOT NULL);
INSERT INTO poi_kind_word (what, fr, en) VALUES
    ('restaurant', 'restaurant', 'restaurant'), ('school', 'école', 'school'),
    ('place_of_worship', 'lieu de culte', 'place of worship'), ('clothes', 'vêtements', 'clothes shop'),
    ('hairdresser', 'coiffeur', 'hairdresser'), ('fast_food', 'restauration rapide', 'fast food'),
    ('townhall', 'mairie', 'town hall'), ('bakery', 'boulangerie', 'bakery'),
    ('convenience', 'supérette', 'convenience store'), ('company', 'entreprise', 'company'),
    ('bank', 'banque', 'bank'), ('community_centre', 'salle des fêtes', 'community centre'),
    ('sports_centre', 'centre sportif', 'sports centre'), ('bar', 'bar', 'bar'),
    ('estate_agent', 'agence immobilière', 'estate agent'), ('car_repair', 'garage', 'car repair'),
    ('social_facility', 'établissement social', 'social facility'), ('pharmacy', 'pharmacie', 'pharmacy'),
    ('park', 'parc', 'park'), ('post_office', 'bureau de poste', 'post office'),
    ('hotel', 'hôtel', 'hotel'), ('cafe', 'café', 'café'), ('supermarket', 'supermarché', 'supermarket'),
    ('artwork', 'œuvre d''art', 'artwork'), ('beauty', 'institut de beauté', 'beauty salon'),
    ('optician', 'opticien', 'optician'), ('doctors', 'médecin', 'doctor'),
    ('insurance', 'assurance', 'insurance'), ('car', 'concessionnaire', 'car dealer'),
    ('attraction', 'attraction', 'attraction'), ('butcher', 'boucherie', 'butcher'),
    ('camp_site', 'camping', 'camp site'), ('government', 'administration', 'government office'),
    ('guest_house', 'chambre d''hôtes', 'guest house'), ('library', 'bibliothèque', 'library'),
    ('florist', 'fleuriste', 'florist'), ('bicycle_rental', 'location de vélos', 'bicycle rental'),
    ('chalet', 'chalet', 'chalet'), ('association', 'association', 'association'),
    ('police', 'police', 'police'), ('kindergarten', 'école maternelle', 'kindergarten'),
    ('jewelry', 'bijouterie', 'jeweller'), ('fire_station', 'caserne de pompiers', 'fire station'),
    ('doityourself', 'bricolage', 'DIY store'), ('museum', 'musée', 'museum'),
    ('employment_agency', 'agence d''emploi', 'employment agency'), ('driving_school', 'auto-école', 'driving school'),
    ('shoes', 'chaussures', 'shoe shop'), ('apartment', 'appartement', 'holiday apartment'),
    ('alcohol', 'caviste', 'off-licence'), ('laundry', 'laverie', 'laundry'),
    ('newsagent', 'marchand de journaux', 'newsagent'), ('fitness_centre', 'salle de sport', 'gym'),
    ('furniture', 'meubles', 'furniture shop'), ('viewpoint', 'point de vue', 'viewpoint'),
    ('charging_station', 'borne de recharge', 'charging station'), ('books', 'librairie', 'bookshop'),
    ('fountain', 'fontaine', 'fountain'), ('tobacco', 'tabac', 'tobacconist'), ('pub', 'pub', 'pub'),
    ('interior_decoration', 'décoration', 'interior decoration'), ('bicycle', 'magasin de vélos', 'bicycle shop'),
    ('sports', 'articles de sport', 'sports shop'), ('farm', 'vente à la ferme', 'farm shop'),
    ('playground', 'aire de jeux', 'playground'), ('dentist', 'dentiste', 'dentist'),
    ('gas', 'gaz', 'gas'), ('caravan_site', 'aire de camping-cars', 'caravan site'),
    ('garden', 'jardin', 'garden'), ('variety_store', 'bazar', 'variety store'),
    ('greengrocer', 'primeur', 'greengrocer'), ('fuel', 'station-service', 'filling station'),
    ('deli', 'épicerie fine', 'deli'), ('gift', 'boutique de cadeaux', 'gift shop'),
    ('laboratory', 'laboratoire d''analyses', 'medical laboratory'),
    ('vehicle_inspection', 'contrôle technique', 'vehicle inspection'), ('veterinary', 'vétérinaire', 'vet'),
    ('wine', 'cave à vin', 'wine shop'), ('funeral_directors', 'pompes funèbres', 'funeral directors'),
    ('theatre', 'théâtre', 'theatre'), ('car_wash', 'station de lavage', 'car wash'),
    ('college', 'lycée', 'college'), ('garden_centre', 'jardinerie', 'garden centre'),
    ('marketplace', 'marché', 'marketplace'), ('sports_hall', 'gymnase', 'sports hall'),
    ('mobile_phone', 'téléphonie', 'mobile phone shop'), ('arts_centre', 'centre culturel', 'arts centre'),
    ('kitchen', 'cuisines', 'kitchen shop'), ('pastry', 'pâtisserie', 'patisserie'),
    ('hearing_aids', 'audioprothésiste', 'hearing aids'), ('cosmetics', 'parfumerie', 'cosmetics'),
    ('electronics', 'électronique', 'electronics shop'), ('hospital', 'hôpital', 'hospital'),
    ('atm', 'distributeur de billets', 'cash machine'), ('horse_riding', 'centre équestre', 'riding centre'),
    ('travel_agency', 'agence de voyages', 'travel agency'), ('chocolate', 'chocolatier', 'chocolate shop'),
    ('winery', 'domaine viticole', 'winery'), ('tattoo', 'tatoueur', 'tattoo parlour'),
    ('cheese', 'fromagerie', 'cheese shop'), ('gallery', 'galerie', 'gallery'),
    ('cinema', 'cinéma', 'cinema'), ('e-cigarette', 'cigarette électronique', 'vape shop'),
    ('car_rental', 'location de voitures', 'car rental'), ('accountant', 'expert-comptable', 'accountant'),
    ('public_bookcase', 'boîte à livres', 'public bookcase'), ('physiotherapist', 'kinésithérapeute', 'physiotherapist'),
    ('clinic', 'clinique', 'clinic'), ('computer', 'informatique', 'computer shop'),
    ('dry_cleaning', 'pressing', 'dry cleaner'), ('caterer', 'traiteur', 'caterer'),
    ('childcare', 'crèche', 'childcare'), ('university', 'université', 'university'),
    ('art', 'galerie d''art', 'art shop'), ('seafood', 'poissonnerie', 'fishmonger'),
    ('ice_cream', 'glacier', 'ice cream'), ('lavoir', 'lavoir', 'wash house'),
    ('toilets', 'toilettes', 'toilets'), ('nightclub', 'boîte de nuit', 'nightclub'),
    ('hostel', 'auberge de jeunesse', 'hostel'), ('swimming_pool', 'piscine', 'swimming pool'),
    -- Interiors' rooms, halls and corridors (indoor.sql), searched with them.
    ('room', 'salle', 'room'), ('area', 'espace', 'hall'), ('corridor', 'couloir', 'corridor');

-- The critical sites' kinds (sites.sql) in French and English, for "a kind near a
-- place" (search/nearby.py: "pharmacie près de Molsheim", "hospital near Colmar"),
-- read with the points of interest's (poi_kind_word). Not those no one looks for by
-- kind (silos, sirens, disused works).
DROP TABLE IF EXISTS site_kind_word;
CREATE TABLE site_kind_word (kind text NOT NULL, fr text NOT NULL, en text NOT NULL, PRIMARY KEY (kind, fr));
INSERT INTO site_kind_word (kind, fr, en) VALUES
    ('convenience', 'supérette', 'convenience store'), ('supermarket', 'supermarché', 'supermarket'),
    ('wholesale', 'grossiste', 'wholesaler'), ('fuel', 'station-service', 'petrol station'),
    ('townhall', 'mairie', 'town hall'), ('government', 'administration', 'government office'),
    ('university', 'université', 'university'), ('tax', 'impôts', 'tax office'),
    ('employment', 'france travail', 'job centre'), ('courthouse', 'tribunal', 'courthouse'),
    ('embassy', 'ambassade', 'embassy'), ('prefecture', 'préfecture', 'prefecture'),
    ('prison', 'prison', 'prison'), ('pharmacy', 'pharmacie', 'pharmacy'),
    ('fire_station', 'pompiers', 'fire station'), ('clinic', 'clinique', 'clinic'),
    ('hospital', 'hôpital', 'hospital'), ('ambulance', 'ambulances', 'ambulance station'),
    ('military_base', 'caserne', 'barracks'), ('military_range', 'camp militaire', 'training ground'),
    ('military_depot', 'dépôt militaire', 'military depot'), ('military_airfield', 'base aérienne', 'air base'),
    ('military_naval_base', 'base navale', 'naval base'), ('gendarmerie', 'gendarmerie', 'gendarmerie'),
    ('police_municipal', 'police municipale', 'municipal police'), ('police_national', 'commissariat', 'police station'),
    ('customs', 'douane', 'customs'), ('christian', 'église', 'church'), ('muslim', 'mosquée', 'mosque'),
    ('jewish', 'synagogue', 'synagogue'), ('airport', 'aéroport', 'airport'), ('port', 'port', 'port'),
    ('dam', 'barrage', 'dam'), ('landfill', 'déchetterie', 'landfill'),
    ('nursing_home', 'maison de retraite', 'nursing home'), ('nursing_home', 'ehpad', 'retirement home'),
    ('laboratory', 'laboratoire', 'laboratory'), ('health_centre', 'centre de santé', 'health centre'),
    ('health_centre', 'maison de santé', 'medical centre'), ('dialysis', 'dialyse', 'dialysis'),
    ('blood_donation', 'don du sang', 'blood donation');
-- A shelter's kind holds all its types.
INSERT INTO site_kind_word
SELECT kind, word.fr, word.en
  FROM (SELECT DISTINCT kind FROM site_feature WHERE category = 'shelter') shelter
       JOIN (VALUES ('', 'foyer', 'shelter'), ('', 'hébergement', 'housing'), ('asylum', 'cada', 'asylum centre'),
                    ('homeless', 'chrs', 'homeless shelter'), ('children', 'foyer de l''enfance', 'children''s home'),
                    ('residence', 'résidence sociale', 'social residence')) word (type, fr, en)
         ON shelter.kind LIKE '%' || word.type || '%';

-- What the search box finds of them: one row each, not the critical sites already
-- found as such (by their OpenStreetMap id), and the interiors' named rooms, halls and
-- corridors ("Salle 204", "Quai 3"; spec 10.104), each with its town (the commune it's
-- in, else the nearest town) and, inside an interior, its building and floor
-- (indoor.sql). Searched by name, name and town, and kind and town (search/pois.py).
CREATE MATERIALIZED VIEW search_poi AS
WITH kept AS (
    SELECT o.osm_id, o.name, o.tags, o.point, oim_poi_what(o.tags) AS what
      FROM osm_object o
     WHERE 'poi' = ANY(o."is") AND o.name <> ''
       -- An anti-join (hashed once): a condition around it would scan site_feature
       -- for each site (hours for France).
       -- (There too: a node and a way can have the same number.)
       AND NOT EXISTS (SELECT 1 FROM site_feature s
                        WHERE s.osm_id = oim_imposm_id(o.osm_id) AND s.geometry && o.point)
    UNION ALL
    -- A room by its name, else its number ("204"); not one that is also a point of
    -- interest (a shop mapped as a room: found as the shop).
    SELECT r.osm_id, coalesce(r.name, r.ref), r.tags, ST_PointOnSurface(r.geometry), r.kind
      FROM osm_indoor r
     WHERE r.kind IN ('room', 'area', 'corridor') AND coalesce(r.name, r.ref, '') <> ''
       AND NOT EXISTS (SELECT 1 FROM osm_object o WHERE o.osm_id = r.osm_id AND 'poi' = ANY(o."is"))
), placed AS (
    SELECT k.*, w.fr, w.en,
           -- "67", "2A": which public holidays it has (the frontend's core/opening-hours.ts).
           left(commune.code, 2) AS department,
           coalesce(commune.name,
                    (SELECT p.name FROM osm_place p
                      WHERE p.type IN ('city', 'town', 'village')
                        AND ST_DWithin(p.geometry, k.point, 10000 * oim_max_stretch())
                        AND ST_DWithin(p.geometry, k.point, oim_units(10000, k.point))
                      ORDER BY p.geometry <-> k.point LIMIT 1)) AS town,
           i.levels AS floor, b.name AS building
      FROM kept k
      LEFT JOIN LATERAL (SELECT c.name, c.code FROM extra.commune c
                          WHERE c.geometry && k.point AND ST_Intersects(c.geometry, k.point) LIMIT 1) commune ON true
      LEFT JOIN poi_kind_word w ON w.what = k.what
      LEFT JOIN osm_indoor i ON i.osm_id = k.osm_id AND i.level_given
      LEFT JOIN osm_building_name b ON b.building_id = i.building_id
     WHERE NOT oim_poi_left_out(k.what)
)
SELECT row_number() OVER () AS id, osm_id, name, what, fr, en, town, floor, building,
       -- Its card's details (only these: the tags whole were half the table).
       nullif(concat_ws(', ', oim_poi_street_address(tags),
                              nullif(concat_ws(' ', tags ->> 'addr:postcode', tags ->> 'addr:city'), '')), '') AS address,
       tags ->> 'opening_hours' AS opening_hours,
       coalesce(tags ->> 'phone', tags ->> 'contact:phone') AS phone,
       coalesce(tags ->> 'website', tags ->> 'contact:website', tags ->> 'url') AS website,
       department,
       -- When someone last looked that the hours are right; a general check of the
       -- place counts too. Only whole dates.
       substring(coalesce(tags ->> 'check_date:opening_hours', tags ->> 'check_date')
                 FROM '^\d{4}-\d{2}-\d{2}$') AS hours_checked,
       tags ->> 'cuisine' AS cuisine,
       tags ->> 'takeaway' AS takeaway,
       tags ->> 'delivery' AS delivery,
       tags ->> 'outdoor_seating' AS outdoor_seating,
       tags ->> 'wheelchair' AS wheelchair,
       tags ->> 'internet_access' AS internet_access,
       tags ->> 'payment:cash' AS cash,
       coalesce(tags ->> 'payment:cards', tags ->> 'payment:credit_cards', tags ->> 'payment:debit_cards') AS cards,
       oim_poi_family(what, tags) AS family,
       -- Drawn first, from further out: those people know.
       tags ?| ARRAY['opening_hours', 'website', 'contact:website', 'brand'] AS known,
       ST_Transform(point, 4326) AS geometry,
       lower(unaccent(name)) AS name_plain,
       lower(unaccent(name || ' ' || coalesce(town, ''))) AS name_town,
       -- "boulangerie molsheim", "bakery molsheim".
       lower(unaccent(concat_ws(' ', fr, en, town))) AS kind_town
  FROM placed;

CREATE INDEX search_poi_name ON search_poi (substr(name_plain, 1, 20) text_pattern_ops);
CREATE INDEX search_poi_name_words ON search_poi USING gin (name_plain gin_trgm_ops);
CREATE INDEX search_poi_name_town ON search_poi USING gin (name_town gin_trgm_ops);
CREATE INDEX search_poi_kind_town ON search_poi USING gin (kind_town gin_trgm_ops);
CREATE INDEX search_poi_geometry ON search_poi USING gist (geometry);
-- What's inside a building (web-backend indoor/) has their details.
CREATE INDEX search_poi_osm_id ON search_poi (osm_id);
-- The map's tiles (the view below), in their own projection.
CREATE INDEX search_poi_shop ON search_poi USING gist (ST_Transform(geometry, 3857)) WHERE family IS NOT NULL;
ANALYZE search_poi;

-- What the map draws as shops and services (tegola/layers.fork.yml), with all their card
-- shows: the kind in both languages, the rest named as the search's answers are.
CREATE VIEW shop AS
SELECT id, osm_id, name, what, fr AS kind_fr, en AS kind_en, family, known, town, floor, building, address,
       opening_hours, hours_checked, department, phone, website, cuisine, takeaway, delivery,
       outdoor_seating, wheelchair, internet_access, cash, cards,
       ST_Transform(geometry, 3857) AS geometry
  FROM search_poi
 WHERE family IS NOT NULL;
