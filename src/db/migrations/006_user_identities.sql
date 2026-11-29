-- 006_user_identities.sql
-- Izaz: "Sign in with Google" (OpenID Connect) on top of the existing JWT login.
-- Google only proves who someone is; the Dosely account (role, doctor
-- registration, shop staff) must already exist — an ADMIN creates it.

-- A Google account linked to a Dosely user. One Google account per user,
-- and one user per Google account.
CREATE TABLE user_identities (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        bigint      NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  provider       text        NOT NULL CHECK (provider IN ('GOOGLE')),
  subject        text        NOT NULL CHECK (length(subject) BETWEEN 1 AND 255),  -- Google's stable user id ("sub")
  email          text,                                                            -- email Google gave at link time
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_identities_provider_subject_key UNIQUE (provider, subject),
  CONSTRAINT user_identities_user_provider_key UNIQUE (user_id, provider)
);
SELECT apply_conventions('user_identities');

-- One-time login attempts: state (CSRF), PKCE verifier and nonce, valid 10 minutes.
CREATE TABLE oauth_states (
  state          text        PRIMARY KEY CHECK (length(state) BETWEEN 20 AND 200),
  provider       text        NOT NULL CHECK (provider IN ('GOOGLE')),
  code_verifier  text        NOT NULL,
  nonce          text        NOT NULL,
  redirect_to    text,
  expires_at     timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  used_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX oauth_states_expires_idx ON oauth_states (expires_at);
SELECT apply_conventions('oauth_states', true);   -- old attempts may be deleted
