-- How often the contact form has been used in the last day, to stop spam. Run it once on a new database.
-- It holds no messages, and visitors are stored as a code that can't be turned back into an address.
CREATE TABLE IF NOT EXISTS contact_sends (
  id       uuid        PRIMARY KEY,
  visitor  text        NOT NULL,
  sent_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contact_sends_time ON contact_sends (sent_at);
