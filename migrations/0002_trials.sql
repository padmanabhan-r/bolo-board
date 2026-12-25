-- Short trials without signing in. `visitor` is a one-way code made from the network address and the day, so it cannot be
-- turned back into an address or matched with another day.
CREATE TABLE trials (day TEXT NOT NULL, visitor TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (day, visitor));
