CREATE TABLE IF NOT EXISTS competition (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS manager_accounts (team INTEGER PRIMARY KEY CHECK(team BETWEEN 1 AND 4), salt TEXT, password_hash TEXT, invite_hash TEXT, invite_expires INTEGER, generation TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_limits (account TEXT PRIMARY KEY, window INTEGER NOT NULL, attempts INTEGER NOT NULL);
