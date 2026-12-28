-- Situations are never deleted (docs/plans/archive/situations.md): one removed is put
-- aside (removed_at, by whom) and can be brought back. Its author by account (the name
-- alone doesn't say who may rename or remove it), and the moment of the items' own dates
-- it shows (null: everything, whatever its dates).
ALTER TABLE userdata.situation ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE userdata.situation ADD COLUMN IF NOT EXISTS removed_by text;
ALTER TABLE userdata.situation ADD COLUMN IF NOT EXISTS moment timestamptz;
ALTER TABLE userdata.situation ADD COLUMN IF NOT EXISTS author_id integer
    REFERENCES userdata.app_user (id) ON DELETE SET NULL;
UPDATE userdata.situation AS s SET author_id = u.id
  FROM userdata.app_user AS u WHERE u.name = s.author AND s.author_id IS NULL;
