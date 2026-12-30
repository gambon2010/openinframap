-- Layers between computers (docs/plans/peer-to-peer-layers.md, userdata/exchange/).
-- When a change was made, as every computer orders them: the clock's milliseconds, but
-- always after every change known when it was made. Those from before: when they were saved.
ALTER TABLE userdata.change ADD COLUMN stamp bigint;
UPDATE userdata.change AS c SET stamp = s.stamp
  FROM (SELECT c.id, max(floor(extract(epoch FROM s.saved_at) * 1000)::bigint - c.id)
                         OVER (ORDER BY c.id) + c.id AS stamp
          FROM userdata.change AS c JOIN userdata.save AS s ON s.id = c.save_id) AS s
 WHERE s.id = c.id;
ALTER TABLE userdata.change ALTER COLUMN stamp SET NOT NULL;
CREATE INDEX change_stamp ON userdata.change (stamp);
-- One made on another computer: before and after stay as they were there; what it gave
-- here, merged with what was known, is its outcome (null: nothing left).
ALTER TABLE userdata.change ADD COLUMN received boolean NOT NULL DEFAULT false;
ALTER TABLE userdata.change ADD COLUMN outcome jsonb;
CREATE INDEX change_feature ON userdata.change (feature_id);
CREATE INDEX change_layer_before ON userdata.change ((before->>'layer_id'));
CREATE INDEX change_layer_after ON userdata.change ((after->>'layer_id'));
-- Where a save's changes were made (null: here).
ALTER TABLE userdata.save ADD COLUMN origin uuid;

-- The computers heard of, by name: those linked, and those whose changes came by them.
CREATE TABLE userdata.installation (
    id uuid PRIMARY KEY,
    name text NOT NULL
);
-- Those linked with this one. own_id: the identity this computer had then; an export
-- opened on another computer brings links that aren't its own, and don't count there.
CREATE TABLE userdata.linked_installation (
    own_id uuid NOT NULL,
    id uuid NOT NULL,
    public_key bytea NOT NULL,
    -- Where it's reached (https://...); empty: by file only, or it comes to us.
    address text NOT NULL DEFAULT '',
    -- The two codes were compared.
    confirmed boolean NOT NULL DEFAULT false,
    linked_at timestamptz NOT NULL DEFAULT now(),
    last_heard timestamptz,
    -- The number of the last message read: what an older one says of its layers is past.
    last_message bigint NOT NULL DEFAULT 0,
    clock_ahead_seconds integer NOT NULL DEFAULT 0,
    -- Why the last exchange by the network failed (null: it didn't).
    trouble text,
    PRIMARY KEY (own_id, id)
);
CREATE SEQUENCE userdata.message_number;
-- A layer shared with a linked computer. gives: what it may do to ours (null: offered by
-- it, not accepted yet); gets: what it lets us do (null: it hasn't got it yet).
CREATE TABLE userdata.layer_link (
    own_id uuid NOT NULL,
    installation uuid NOT NULL,
    layer_id uuid NOT NULL,
    name text NOT NULL,
    gives text CHECK (gives IN ('view', 'modify')),
    gets text CHECK (gets IN ('view', 'modify')),
    -- It came from there.
    received boolean NOT NULL,
    refused boolean NOT NULL DEFAULT false,
    -- Whose it becomes here.
    accepted_by integer REFERENCES userdata.app_user (id) ON DELETE SET NULL,
    -- The last change it has from each computer: {"<installation>": number}.
    they_have jsonb NOT NULL DEFAULT '{}',
    PRIMARY KEY (own_id, installation, layer_id),
    FOREIGN KEY (own_id, installation) REFERENCES userdata.linked_installation (own_id, id)
        ON DELETE CASCADE
);
-- Fields two computers changed without knowing of each other: the later change stayed,
-- both values are kept for someone to check. kept, other: {"value": ...} ({}: not there).
CREATE TABLE userdata.to_check (
    id bigserial PRIMARY KEY,
    layer_id uuid NOT NULL,
    feature_id uuid,
    field text NOT NULL,
    kept jsonb NOT NULL,
    other jsonb NOT NULL,
    kept_by text,
    other_by text,
    found_at timestamptz NOT NULL DEFAULT now()
)
