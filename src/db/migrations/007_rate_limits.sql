-- Rate limiting (Izaz): one row per limiter, caller and time window.
-- The caller key is a SHA-256 hash, so no IP address or email is stored.
CREATE TABLE rate_limit_hits (
  bucket       text        NOT NULL,
  key_hash     text        NOT NULL,
  window_start timestamptz NOT NULL,
  hits         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, key_hash, window_start)
);

-- Old windows are deleted now and then; this keeps that delete cheap.
CREATE INDEX rate_limit_hits_window_idx ON rate_limit_hits (window_start);
