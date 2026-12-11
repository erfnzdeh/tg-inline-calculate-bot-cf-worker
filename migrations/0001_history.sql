CREATE TABLE history (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  expr    TEXT    NOT NULL,
  result  TEXT    NOT NULL,
  used_at INTEGER NOT NULL,
  UNIQUE (user_id, expr)
);

CREATE INDEX history_recent ON history (user_id, used_at DESC);
