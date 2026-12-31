-- Logging in doesn't tell capitals apart: neither do the accounts' names. Of those that only
-- differed by them, the first keeps its name.
UPDATE userdata.app_user AS u SET name = u.name || ' (' || u.id || ')'
 WHERE EXISTS (SELECT 1 FROM userdata.app_user AS first
                WHERE lower(first.name) = lower(u.name) AND first.id < u.id);
CREATE UNIQUE INDEX app_user_name_any_case ON userdata.app_user (lower(name));
