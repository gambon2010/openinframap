-- The places whose satellite images are kept by date (satellite_dates/), shared by every
-- account. area: its squares ("2135-1408-1": x, y and how many across, at zoom 12). days:
-- those chosen; their images are files, those not there yet are left to download.
CREATE TABLE userdata.satellite_place (
    id serial PRIMARY KEY,
    name text NOT NULL,
    area text NOT NULL UNIQUE,
    days date[] NOT NULL DEFAULT '{}',
    made_by integer REFERENCES userdata.app_user (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
)
