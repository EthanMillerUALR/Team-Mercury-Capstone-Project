#include "users.hpp"

#include <sodium.h>

#include <vector>

namespace {

constexpr const char* kSessionLength = "+7 days";

std::string to_hex(const unsigned char* data, size_t len) {
    std::vector<char> buf(len * 2 + 1);
    sodium_bin2hex(buf.data(), buf.size(), data, len);
    return std::string(buf.data());
}

std::string new_token() {
    unsigned char raw[32];
    randombytes_buf(raw, sizeof raw);
    return to_hex(raw, sizeof raw);
}

// Only the SHA-256 of a token is stored, so a leaked database can't be used to log in.
std::string hash_token(const std::string& token) {
    unsigned char digest[crypto_hash_sha256_BYTES];
    crypto_hash_sha256(digest, reinterpret_cast<const unsigned char*>(token.data()), token.size());
    return to_hex(digest, sizeof digest);
}


json user_json(const AuthUser& u) {
    return json{{"id", u.id}, {"name", u.name}, {"email", u.email}, {"role", u.role}};
}

}  // namespace

std::optional<AuthUser> current_user(Database& db, const httplib::Request& req) {
    const std::string token = bearer_token(req);
    if (token.empty()) return std::nullopt;

    auto lock = db.lock();
    Statement q(db,
                "SELECT u.id, u.name, u.email, u.role "
                "FROM sessions s JOIN users u ON u.id = s.user_id "
                "WHERE s.token_hash = ? AND s.expires_at > datetime('now');");
    q.bind(1, hash_token(token));
    if (!q.step()) return std::nullopt;
    return AuthUser{q.integer(0), q.text(1), q.text(2), q.text(3)};
}

std::optional<AuthUser> require_user(Database& db, const httplib::Request& req, httplib::Response& res) {
    auto user = current_user(db, req);
    if (!user) reply_error(res, 401, "Not logged in");
    return user;
}

std::optional<AuthUser> require_role(Database& db, const httplib::Request& req, httplib::Response& res,
                                     const std::string& role) {
    auto user = require_user(db, req, res);
    if (user && user->role != role) {
        reply_error(res, 403, "This action requires the " + role + " role");
        return std::nullopt;
    }
    return user;
}

void register_user_routes(httplib::Server& svr, Database& db) {
    // POST /api/register
    // body: email, password, name, role ("applicant" or "employer"),
    //       optional: birth_date (YYYY-MM-DD), phone_number, location,
    //       applicants: preferred_job   employers: company_name (required), company_location
    svr.Post("/api/register", [&db](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parse_body(req, res, body)) return;

        const std::string email = lowercase(trim(str_field(body, "email")));
        const std::string password = str_field(body, "password");
        const std::string name = trim(str_field(body, "name"));
        const std::string role = str_field(body, "role");
        const std::string birth_date = trim(str_field(body, "birth_date"));
        const std::string company_name = trim(str_field(body, "company_name"));

        if (email.size() < 3 || email.size() > 254 || email.find('@') == std::string::npos)
            return reply_error(res, 400, "A valid email is required");
        if (password.size() < 8 || password.size() > 128)
            return reply_error(res, 400, "Password must be 8-128 characters");
        if (name.empty() || name.size() > 100)
            return reply_error(res, 400, "Name is required (max 100 characters)");
        if (role != "applicant" && role != "employer")
            return reply_error(res, 400, "Role must be 'applicant' or 'employer'");
        if (role == "employer" && company_name.empty())
            return reply_error(res, 400, "Employers must provide company_name");
        if (!birth_date.empty() && birth_date.size() != 10)
            return reply_error(res, 400, "birth_date must look like YYYY-MM-DD");

        // Hashing is slow on purpose, so do it before taking the database lock.
        char hash[crypto_pwhash_STRBYTES];
        if (crypto_pwhash_str(hash, password.c_str(), password.size(), crypto_pwhash_OPSLIMIT_INTERACTIVE,
                              crypto_pwhash_MEMLIMIT_INTERACTIVE) != 0) {
            return reply_error(res, 500, "Could not hash password");
        }

        auto lock = db.lock();

        {
            Statement q(db, "SELECT 1 FROM users WHERE email = ?;");
            q.bind(1, email);
            if (q.step()) return reply_error(res, 409, "Email already registered");
        }

        // One transaction: either the whole account is created, or nothing is.
        Transaction tx(db);
        long long user_id;
        {
            Statement u(db, "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?);");
            u.bind(1, name).bind(2, email).bind(3, std::string(hash)).bind(4, role).run();
            user_id = db.last_insert_id();
        }
        {
            Statement p(db,
                        "INSERT INTO profiles (user_id, birth_date, phone_number, location) "
                        "VALUES (?, ?, ?, ?);");
            p.bind(1, user_id)
                .bind_opt(2, nonempty(birth_date))
                .bind_opt(3, nonempty(trim(str_field(body, "phone_number"))))
                .bind_opt(4, nonempty(trim(str_field(body, "location"))))
                .run();
        }
        if (role == "applicant") {
            Statement a(db, "INSERT INTO applicants (user_id, preferred_job) VALUES (?, ?);");
            a.bind(1, user_id).bind_opt(2, nonempty(trim(str_field(body, "preferred_job")))).run();
        } else {
            Statement e(db, "INSERT INTO employers (user_id, company_name, company_location) VALUES (?, ?, ?);");
            e.bind(1, user_id)
                .bind(2, company_name)
                .bind_opt(3, nonempty(trim(str_field(body, "company_location"))))
                .run();
        }
        tx.commit();

        reply(res, 201, json{{"user", user_json(AuthUser{user_id, name, email, role})}});
    });

    // POST /api/login
    // body: email and password
    svr.Post("/api/login", [&db](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parse_body(req, res, body)) return;

        const std::string email = lowercase(trim(str_field(body, "email")));
        const std::string password = str_field(body, "password");

        AuthUser user{};
        std::string stored_hash;
        bool found = false;
        {
            auto lock = db.lock();
            Statement q(db,
                        "SELECT id, name, email, role, password_hash FROM users "
                        "WHERE email = ?;");
            q.bind(1, email);
            if (q.step()) {
                user = AuthUser{q.integer(0), q.text(1), q.text(2), q.text(3)};
                stored_hash = q.text(4);
                found = true;
            }
        }

        if (!found || crypto_pwhash_str_verify(stored_hash.c_str(), password.c_str(), password.size()) != 0) {
            return reply_error(res, 401, "Invalid login or password");
        }

        const std::string token = new_token();
        {
            auto lock = db.lock();
            db.exec("DELETE FROM sessions WHERE expires_at <= datetime('now');");  // tidy up old sessions
            Statement s(db, std::string("INSERT INTO sessions (token_hash, user_id, expires_at) "
                                        "VALUES (?, ?, datetime('now', '") + kSessionLength + "'));");
            s.bind(1, hash_token(token)).bind(2, user.id).run();
        }

        reply(res, 200, json{{"token", token}, {"user", user_json(user)}});
    });

    // POST /api/logout
    svr.Post("/api/logout", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_user(db, req, res);
        if (!user) return;

        auto lock = db.lock();
        Statement q(db, "DELETE FROM sessions WHERE token_hash = ?;");
        q.bind(1, hash_token(bearer_token(req))).run();
        reply(res, 200, json{{"message", "Logged out"}});
    });

    // GET /api/me : the logged-in user plus their profile and role details
    svr.Get("/api/me", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_user(db, req, res);
        if (!user) return;

        json out = {{"user", user_json(*user)}};

        auto lock = db.lock();
        {
            Statement p(db, "SELECT birth_date, phone_number, location FROM profiles WHERE user_id = ?;");
            p.bind(1, user->id);
            if (p.step()) {
                out["profile"] = json{
                                      {"birth_date", text_or_null(p, 0)},
                                      {"phone_number", text_or_null(p, 1)},
                                      {"location", text_or_null(p, 2)}};
            }
        }
        if (user->role == "applicant") {
            Statement a(db, "SELECT preferred_job FROM applicants WHERE user_id = ?;");
            a.bind(1, user->id);
            if (a.step()) out["applicant"] = json{{"preferred_job", text_or_null(a, 0)}};
        } else {
            Statement e(db, "SELECT company_name, company_location FROM employers WHERE user_id = ?;");
            e.bind(1, user->id);
            if (e.step()) {
                out["employer"] = json{{"company_name", e.text(0)}, {"company_location", text_or_null(e, 1)}};
            }
        }
        reply(res, 200, out);
    });

    // PUT /api/profile : change only the fields you send
    // any role: name, birth_date, phone_number, location
    // applicant: preferred_job    employer: company_name, company_location
    svr.Put("/api/profile", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_user(db, req, res);
        if (!user) return;
        json body;
        if (!parse_body(req, res, body)) return;

        auto name = opt_str_field(body, "name");
        auto birth_date = opt_str_field(body, "birth_date");
        auto phone_number = opt_str_field(body, "phone_number");
        auto location = opt_str_field(body, "location");
        auto preferred_job = opt_str_field(body, "preferred_job");
        auto company_name = opt_str_field(body, "company_name");
        auto company_location = opt_str_field(body, "company_location");

        if (name) {
            *name = trim(*name);
            if (name->empty() || name->size() > 100) return reply_error(res, 400, "Name must be 1-100 characters");
        }
        if (birth_date && !birth_date->empty() && birth_date->size() != 10)
            return reply_error(res, 400, "birth_date must look like YYYY-MM-DD");
        if (company_name) {
            *company_name = trim(*company_name);
            if (company_name->empty()) return reply_error(res, 400, "company_name cannot be empty");
        }

        auto lock = db.lock();
        Transaction tx(db);
        // Update the user's name in the users table.
        if (name) {
            Statement u(db, "UPDATE users SET name = ? WHERE id = ?;");
            u.bind(1, *name).bind(2, user->id).run();
        }

        // Update the remaining profile information.
        {
            Statement p(db,
                        "UPDATE profiles SET birth_date = COALESCE(?1, birth_date), "
                        "phone_number = COALESCE(?2, phone_number), "
                        "location = COALESCE(?3, location) "
                        "WHERE user_id = ?4;");
            p.bind_opt(1, birth_date)
                .bind_opt(2, phone_number)
                .bind_opt(3, location)
                .bind(4, user->id)
                .run();
        }
        if (user->role == "applicant") {
            Statement a(db, "UPDATE applicants SET preferred_job = COALESCE(?1, preferred_job) WHERE user_id = ?2;");
            a.bind_opt(1, preferred_job).bind(2, user->id).run();
        } else {
            Statement e(db,
                        "UPDATE employers SET company_name = COALESCE(?1, company_name), "
                        "company_location = COALESCE(?2, company_location) WHERE user_id = ?3;");
            e.bind_opt(1, company_name).bind_opt(2, company_location).bind(3, user->id).run();
        }
        tx.commit();

        reply(res, 200, json{{"message", "Profile updated"}});
    });
}
