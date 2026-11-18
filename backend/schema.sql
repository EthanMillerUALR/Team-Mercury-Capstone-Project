-- Runs every time the server starts, so every statement uses IF NOT EXISTS.
-- Add new tables at the bottom. NOTE: IF NOT EXISTS will NOT change a table that
-- already exists. If you change an existing table while developing, delete
-- backend/app.db and restart (fine until real data exists).

-- Accounts (User Information)
CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,                 -- stored lowercase
    email         TEXT NOT NULL UNIQUE,                 -- stored lowercase
    password_hash TEXT NOT NULL,                        -- Argon2id hash, never the password
    role          TEXT NOT NULL CHECK (role IN ('applicant', 'employer')),
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Login sessions (an addition to the ER diagram: needed to know who is calling)
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,                        -- SHA-256 of the token; raw token never stored
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

-- Profile Information (one per user)
CREATE TABLE IF NOT EXISTS profiles (
    user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    birth_date   TEXT,                                  -- YYYY-MM-DD; age is calculated from this
    phone_number TEXT,
    location     TEXT,
    picture_path TEXT                                   -- path to an image file (uploads come later)
);

-- Applicant Role
CREATE TABLE IF NOT EXISTS applicants (
    user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    resume_path   TEXT,                                 -- path to a file (uploads come later)
    preferred_job TEXT
);

-- Employer Role
CREATE TABLE IF NOT EXISTS employers (
    user_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    company_name     TEXT NOT NULL,
    company_location TEXT
);

-- Job Listing Details + Job Description (merged)
CREATE TABLE IF NOT EXISTS job_listings (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    employer_id INTEGER NOT NULL REFERENCES employers(user_id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    description TEXT NOT NULL,
    pay_rate    TEXT,
    credentials TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Job Application (also replaces the Applicant List table)
CREATE TABLE IF NOT EXISTS applications (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    applicant_id   INTEGER NOT NULL REFERENCES applicants(user_id) ON DELETE CASCADE,
    job_listing_id INTEGER NOT NULL REFERENCES job_listings(id) ON DELETE CASCADE,
    status         TEXT NOT NULL DEFAULT 'submitted'
                   CHECK (status IN ('submitted', 'reviewed', 'accepted', 'rejected')),
    applied_at     TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (applicant_id, job_listing_id)               -- one application per person per job
);

-- Login throttling. Keys are SHA-256 hashes of normalized email/IP scope values.
CREATE TABLE IF NOT EXISTS login_rate_limits (
    scope_key         TEXT PRIMARY KEY,
    failed_attempts   INTEGER NOT NULL DEFAULT 0,
    window_started_at TEXT NOT NULL,
    locked_until      TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user         ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_job_listings_employer ON job_listings(employer_id);
CREATE INDEX IF NOT EXISTS idx_applications_listing  ON applications(job_listing_id);
