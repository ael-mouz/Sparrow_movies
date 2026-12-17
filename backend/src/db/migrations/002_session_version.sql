-- bumped on password change / reset so every older session cookie stops working
ALTER TABLE users ADD COLUMN session_version int NOT NULL DEFAULT 0;
