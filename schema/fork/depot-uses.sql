-- Fork: what a depot is used for (docs/plans/archive/depots.md), read by depots.sql: from its
-- company's activity (a row per use here), or found by hand (depot-findings-*.sql). The
-- uses' words and icons: web/src/fork/modules/depots/.
--
-- An activity (NAF rév. 2 code) that doesn't tell isn't here: warehousing (52), carriers
-- (49), landlords (68), head offices (70)... The first pattern that matches counts.
DROP TABLE IF EXISTS depot_activity CASCADE;
CREATE TABLE depot_activity (rank serial PRIMARY KEY, use text NOT NULL, activities text NOT NULL);
INSERT INTO depot_activity (use, activities) VALUES
    ('farming', '^(0[1-3]|46\.(11|2|61))'),
    ('factory', '^(0[5-9]|1|2|3[0-3])'),
    ('supermarket', '^(46\.17A|47\.11)'),
    ('drinks', '^(46\.34|47\.25)'),
    ('food_cold', '^46\.39A'),
    ('food', '^(46\.(17|3)|47\.2|56)'),
    ('medical', '^(46\.46|47\.7[34])'),
    ('clothes', '^(46\.(16|4[12])|47\.(51|7[12]))'),
    ('dangerous', '^46\.(12|7(1|5))'),
    ('vehicles', '^45'),
    ('technology', '^(46\.(14|43|5|6[234]|69)|47\.(4|54))'),
    ('building', '^(4[23]|46\.(13|7[234])|47\.52)'),
    ('home', '^(46\.(15|4[4578]|49|65)|47\.(53|59|6|7[5678]|19))'),
    ('paper', '^(46\.66|58)'),
    ('parcels', '^(53|52\.29A)'),
    ('general', '^(46\.(18|19|76|77|90)|47\.(9|8))');

-- What was found by hand, a depot each, from its public documents, its operator's own
-- words, or the web.
DROP TABLE IF EXISTS depot_finding CASCADE;
CREATE TABLE depot_finding (
    depot bigint PRIMARY KEY,       -- extra.warehouse's aiot, or a company's SIRET
    use text NOT NULL,
    goods text,                     -- what's there, in short
    tenants text,                   -- who is there, when not the operator
    basis text NOT NULL,            -- document, words (its company's own, INPI), name, web
    why text,                       -- the sentence it comes from, as written
    said date,                      -- when
    url text
);
