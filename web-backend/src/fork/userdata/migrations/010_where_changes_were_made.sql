-- Where each change was made (docs/plans/peer-to-peer-layers.md): the installation, and
-- its number there. The same wherever the change goes, so one that comes back, or comes by
-- another computer, is known. The changes from before get an origin of their own: which
-- installation made them isn't known (an export may have brought them).
ALTER TABLE userdata.change ADD COLUMN origin uuid;
ALTER TABLE userdata.change ADD COLUMN origin_number bigint;
UPDATE userdata.change SET origin = before.origin, origin_number = id
  FROM (SELECT gen_random_uuid() AS origin) AS before;
ALTER TABLE userdata.change ALTER COLUMN origin SET NOT NULL;
ALTER TABLE userdata.change ALTER COLUMN origin_number SET NOT NULL;
CREATE UNIQUE INDEX change_origin ON userdata.change (origin, origin_number)
