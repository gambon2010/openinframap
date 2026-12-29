-- Fork: the military sites whose kind is only likely, no source or photo confirming it.
-- The map shows them as "other military area" (site-overrides.sql), their details with
-- a note of what they may be (site_note: the map's words for each, modules/sites; sites.sql
-- puts it in the site's tags). The other columns: site-overrides.sql. Once
-- confirmed, a row moves to one of the other lists.
CREATE OR REPLACE VIEW site_override_likely (osm_id, name, site_note, since, why) AS VALUES
    (987153816::bigint, NULL::text, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (989095979::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (993298239::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (996312316::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (996319289::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (996676223::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (996676229::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (996701297::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (998207862::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (1032367562::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (1039424450::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.'),
    (1039910080::bigint, NULL, 'ammunition_depot', '2026-12-29'::date,
     'A few hectares kept clear inside an air base, mapped as a danger area, as at Bricy, whose ammunition shelters show; IGN blurs the photo.');
