-- Fork: the families the map's shops and services are in (docs/plans/archive/place-cards.md), by
-- what a point of interest is (poi.sql: oim_poi_what). Those without one (schools,
-- companies, works of art...) are searched, not drawn. Run before poi.sql.

DROP TABLE IF EXISTS poi_family;
CREATE TABLE poi_family (what text PRIMARY KEY, family text NOT NULL);
INSERT INTO poi_family (family, what)
SELECT family, unnest(whats) FROM (VALUES
    ('food', ARRAY[
        'bakery', 'pastry', 'butcher', 'seafood', 'greengrocer', 'cheese', 'dairy', 'deli', 'farm', 'chocolate',
        'confectionery', 'alcohol', 'wine', 'winery', 'brewery', 'distillery', 'beverages', 'coffee', 'tea', 'frozen_food',
        'convenience', 'supermarket', 'grocery', 'food', 'general', 'health_food', 'honey', 'spices', 'pasta',
        'marketplace', 'caterer']),
    ('eat', ARRAY[
        'restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'biergarten', 'ice_cream', 'food_court', 'canteen',
        'nightclub', 'hookah_lounge']),
    ('service', ARRAY[
        'bank', 'post_office', 'post_depot', 'atm', 'bureau_de_change', 'money_transfer', 'hairdresser', 'beauty',
        'massage', 'tattoo', 'laundry', 'dry_cleaning', 'dressmaker', 'tailor', 'shoemaker', 'shoe_repair', 'locksmith',
        'key_cutter', 'pet_grooming', 'animal_boarding', 'veterinary', 'doctors', 'doctor', 'dentist',
        'physiotherapist', 'nurse', 'midwife', 'podiatrist', 'psychotherapist', 'speech_therapist', 'alternative',
        'estate_agent', 'insurance', 'employment_agency', 'travel_agency', 'travel_agent', 'notary', 'lawyer',
        'accountant', 'architect', 'financial', 'financial_advisor', 'driving_school', 'funeral_directors',
        'car_repair', 'motorcycle_repair', 'car_wash', 'car_rental', 'car_sharing', 'bicycle_rental', 'boat_rental',
        'vehicle_inspection', 'taxi', 'tool_hire', 'rental', 'storage_rental', 'moving_company', 'copyshop',
        'photographer', 'electronics_repair', 'repair', 'coworking', 'coworking_space', 'internet_cafe', 'toilets',
        'childcare', 'ticket']),
    ('stay', ARRAY[
        'hotel', 'motel', 'hostel', 'guest_house', 'apartment', 'chalet', 'camp_site', 'caravan_site', 'alpine_hut',
        'wilderness_hut', 'resort']),
    ('leisure', ARRAY[
        'cinema', 'theatre', 'museum', 'gallery', 'library', 'toy_library', 'arts_centre', 'community_centre',
        'events_venue', 'exhibition_centre', 'music_venue', 'casino', 'zoo', 'aquarium', 'theme_park', 'water_park',
        'sports_centre', 'sports_hall', 'fitness_centre', 'swimming_pool', 'stadium', 'golf_course', 'miniature_golf',
        'bowling_alley', 'ice_rink', 'horse_riding', 'escape_game', 'amusement_arcade', 'indoor_play',
        'trampoline_park', 'dance', 'dojo', 'sauna', 'public_bath', 'marina'])
) AS families (family, whats);

-- The family of a point of interest: its kind's, else any shop is a shop and any
-- craftsman a service. None for an empty shop. ("public.": a materialized view is made
-- without the usual search path.)
CREATE OR REPLACE FUNCTION oim_poi_family(what text, tags jsonb) RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE AS $$
    SELECT coalesce((SELECT f.family FROM public.poi_family f WHERE f.what = $1),
                    CASE WHEN tags ->> 'shop' NOT IN ('vacant', 'no') THEN 'shop'
                         WHEN tags ? 'craft' AND NOT tags ? 'shop' THEN 'service' END)
$$;
