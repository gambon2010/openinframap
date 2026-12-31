-- The programs an AI model reaches the map by (Open WebUI, Claude Code: auth/programs.py):
-- an account of their own each, whose key opens /mcp and nothing else, and what it may do.
-- key_hash: null once its access is taken away (the account stays, for the history).
CREATE TABLE userdata.ai_program (
    user_id integer PRIMARY KEY REFERENCES userdata.app_user (id) ON DELETE CASCADE,
    made_by integer NOT NULL REFERENCES userdata.app_user (id) ON DELETE CASCADE,
    key_hash text UNIQUE,
    may_read boolean NOT NULL DEFAULT true,
    may_change boolean NOT NULL DEFAULT false,
    may_delete boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
)
