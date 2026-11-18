#include "users.hpp"

#include <sodium.h>

#include <vector>
#include <array>
#include <filesystem>
#include <fstream>
#include <iterator>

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

std::string login_rate_key(const std::string& scope, const std::string& value) {
    return hash_token(scope + ":" + value);
}

bool login_scope_locked(Database& db, const std::string& key) {
    Statement q(db,
                "SELECT 1 FROM login_rate_limits "
                "WHERE scope_key = ? AND locked_until > datetime('now');");
    q.bind(1, key);
    return q.step();
}

void record_login_failure(Database& db, const std::string& key, int max_attempts) {
    Statement q(db,
                "INSERT INTO login_rate_limits "
                "(scope_key, failed_attempts, window_started_at, locked_until) "
                "VALUES (?, 1, datetime('now'), NULL) "
                "ON CONFLICT(scope_key) DO UPDATE SET "
                "failed_attempts = CASE "
                "  WHEN window_started_at <= datetime('now', '-15 minutes') THEN 1 "
                "  ELSE failed_attempts + 1 END, "
                "window_started_at = CASE "
                "  WHEN window_started_at <= datetime('now', '-15 minutes') THEN datetime('now') "
                "  ELSE window_started_at END, "
                "locked_until = CASE "
                "  WHEN (CASE WHEN window_started_at <= datetime('now', '-15 minutes') "
                "             THEN 1 ELSE failed_attempts + 1 END) >= ? "
                "  THEN datetime('now', '+15 minutes') ELSE NULL END;");
    q.bind(1, key).bind(2, static_cast<long long>(max_attempts)).run();
}

void clear_login_failures(Database& db, const std::string& email_key, const std::string& ip_key) {
    Statement q(db, "DELETE FROM login_rate_limits WHERE scope_key IN (?, ?);");
    q.bind(1, email_key).bind(2, ip_key).run();
}

json user_json(const AuthUser& u) {
    return json{{"id", u.id}, {"username", u.username}, {"email", u.email}, {"role", u.role}};
}

constexpr size_t kMaxResumeBytes = 5 * 1024 * 1024;
constexpr size_t kMaxPictureBytes = 2 * 1024 * 1024;

std::string random_suffix() {
    unsigned char bytes[12];
    randombytes_buf(bytes, sizeof bytes);
    return to_hex(bytes, sizeof bytes);
}

bool starts_with_bytes(const std::string& data, const std::vector<unsigned char>& signature) {
    if (data.size() < signature.size()) return false;
    for (size_t i = 0; i < signature.size(); ++i) {
        if (static_cast<unsigned char>(data[i]) != signature[i]) return false;
    }
    return true;
}

bool valid_pdf(const std::string& data) {
    return data.rfind("%PDF-", 0) == 0;
}

bool valid_docx(const std::string& data) {
    return data.size() >= 4 && static_cast<unsigned char>(data[0]) == 0x50 &&
           static_cast<unsigned char>(data[1]) == 0x4b &&
           (static_cast<unsigned char>(data[2]) == 0x03 || static_cast<unsigned char>(data[2]) == 0x05 ||
            static_cast<unsigned char>(data[2]) == 0x07) &&
           (static_cast<unsigned char>(data[3]) == 0x04 || static_cast<unsigned char>(data[3]) == 0x06 ||
            static_cast<unsigned char>(data[3]) == 0x08);
}

bool valid_picture(const std::string& data, const std::string& extension) {
    if (extension == ".png") {
        static const std::vector<unsigned char> signature{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a};
        return starts_with_bytes(data, signature);
    }
    if (extension == ".jpg" || extension == ".jpeg") {
        return data.size() >= 3 && static_cast<unsigned char>(data[0]) == 0xff &&
               static_cast<unsigned char>(data[1]) == 0xd8 && static_cast<unsigned char>(data[2]) == 0xff;
    }
    return false;
}

std::string stored_upload_path(const std::string& path, const std::string& category) {
    const std::string prefix = "uploads/" + category + "/";
    if (path.rfind(prefix, 0) != 0 || path.find("..") != std::string::npos) return {};
    return path;
}

void remove_old_upload(const std::string& old_path, const std::string& category) {
    const std::string safe_path = stored_upload_path(old_path, category);
    if (safe_path.empty()) return;
    std::error_code error;
    std::filesystem::remove(std::filesystem::path(APP_ROOT) / safe_path, error);
}

bool save_upload(const std::string& relative_path, const std::string& contents) {
    const std::filesystem::path destination = std::filesystem::path(APP_ROOT) / relative_path;
    std::error_code error;
    std::filesystem::create_directories(destination.parent_path(), error);
    if (error) return false;
    std::ofstream output(destination, std::ios::binary | std::ios::trunc);
    if (!output) return false;
    output.write(contents.data(), static_cast<std::streamsize>(contents.size()));
    return output.good();
}

void send_stored_file(Database& db, const AuthUser& user, httplib::Response& res,
                      const std::string& category, bool download) {
    std::string relative_path;
    {
        auto lock = db.lock();
        const std::string sql = category == "pictures"
            ? "SELECT picture_path FROM profiles WHERE user_id = ?;"
            : "SELECT resume_path FROM applicants WHERE user_id = ?;";
        Statement q(db, sql);
        q.bind(1, user.id);
        if (q.step() && !q.is_null(0)) relative_path = q.text(0);
    }
    const std::string safe_path = stored_upload_path(relative_path, category);
    if (safe_path.empty()) return reply_error(res, 404, "File not found");

    const std::filesystem::path full_path = std::filesystem::path(APP_ROOT) / safe_path;
    std::ifstream input(full_path, std::ios::binary);
    if (!input) return reply_error(res, 404, "File not found");
    const std::string contents((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
    const std::string extension = full_path.extension().string();
    std::string content_type = "application/octet-stream";
    if (extension == ".pdf") content_type = "application/pdf";
    else if (extension == ".docx") content_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    else if (extension == ".png") content_type = "image/png";
    else if (extension == ".jpg" || extension == ".jpeg") content_type = "image/jpeg";

    res.set_content(contents, content_type);
    res.set_header("Cache-Control", "private, no-store");
    if (download) res.set_header("Content-Disposition", "attachment; filename=\"resume" + extension + "\"");
    res.set_header("X-Content-Type-Options", "nosniff");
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
    // Five failures per email or 25 failures per client IP in 15 minutes
    // trigger a 15-minute lockout.
    svr.Post("/api/login", [&db](const httplib::Request& req, httplib::Response& res) {
        json body;
        if (!parse_body(req, res, body)) return;

        const std::string email = lowercase(trim(str_field(body, "email")));
        const std::string password = str_field(body, "password");
        std::string client_ip = req.remote_addr.empty() ? "unknown" : req.remote_addr;
        if (client_ip == "127.0.0.1" || client_ip == "::1") {
            const std::string forwarded_for = req.get_header_value("X-Forwarded-For");
            if (!forwarded_for.empty()) {
                const size_t last_address = forwarded_for.rfind(',');
                const std::string forwarded_ip = trim(forwarded_for.substr(
                    last_address == std::string::npos ? 0 : last_address + 1));
                if (!forwarded_ip.empty()) client_ip = forwarded_ip;
            }
        }
        const bool has_distinct_client_ip = client_ip != "unknown" &&
            client_ip != "127.0.0.1" && client_ip != "::1";
        const std::string email_key = login_rate_key("email", email);
        const std::string ip_key = login_rate_key("ip", client_ip);

        AuthUser user{};
        std::string stored_hash;
        bool found = false;
        {
            auto lock = db.lock();
            if (login_scope_locked(db, email_key) ||
                (has_distinct_client_ip && login_scope_locked(db, ip_key))) {
                res.set_header("Retry-After", "900");
                return reply_error(res, 429, "Too many login attempts. Try again in 15 minutes.");
            }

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

        const bool password_valid = found &&
            crypto_pwhash_str_verify(stored_hash.c_str(), password.c_str(), password.size()) == 0;
        if (!password_valid) {
            auto lock = db.lock();
            record_login_failure(db, email_key, 5);
            // If no distinct client address is available (for example, local development),
            // skip the IP bucket rather than rate-limit every visitor together.
            if (has_distinct_client_ip) record_login_failure(db, ip_key, 25);
            // Report a lockout immediately when this failure reaches either threshold.
            if (login_scope_locked(db, email_key) ||
                (has_distinct_client_ip && login_scope_locked(db, ip_key))) {
                res.set_header("Retry-After", "900");
                return reply_error(res, 429, "Too many login attempts. Try again in 15 minutes.");
            }
            return reply_error(res, 401, "Invalid login or password");
        }

        const std::string token = new_token();
        {
            auto lock = db.lock();
            clear_login_failures(db, email_key, ip_key);
            db.exec("DELETE FROM sessions WHERE expires_at <= datetime('now');");  // tidy up old sessions
            Statement s(db, std::string("INSERT INTO sessions (token_hash, user_id, expires_at) ")
                            + "VALUES (?, ?, datetime('now', '" + kSessionLength + "'));" );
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
            Statement p(db, "SELECT birth_date, phone_number, location, picture_path FROM profiles WHERE user_id = ?;");
            p.bind(1, user->id);
            if (p.step()) {
                out["profile"] = json{
                                      {"birth_date", text_or_null(p, 0)},
                                      {"phone_number", text_or_null(p, 1)},
                                      {"location", text_or_null(p, 2)},
                                      {"picture_path", text_or_null(p, 3)}};
            }
        }
        if (user->role == "applicant") {
            Statement a(db, "SELECT preferred_job, resume_path FROM applicants WHERE user_id = ?;");
            a.bind(1, user->id);
            if (a.step()) out["applicant"] = json{{"preferred_job", text_or_null(a, 0)},
                                                   {"resume_path", text_or_null(a, 1)}};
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

    // Upload or replace the authenticated user's profile picture.
    svr.Post("/api/profile/picture", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_user(db, req, res);
        if (!user) return;
        if (!req.is_multipart_form_data() || !req.has_file("file"))
            return reply_error(res, 400, "Choose an image file to upload");
        const auto file = req.get_file_value("file");
        if (file.content.empty() || file.content.size() > kMaxPictureBytes)
            return reply_error(res, 400, "Profile pictures must be smaller than 2 MB");

        std::string extension = lowercase(std::filesystem::path(file.filename).extension().string());
        if (!valid_picture(file.content, extension))
            return reply_error(res, 400, "Profile pictures must be valid PNG, JPG, or JPEG images");

        const std::string relative_path = "uploads/pictures/" + std::to_string(user->id) + "_" + random_suffix() + extension;
        if (!save_upload(relative_path, file.content)) return reply_error(res, 500, "Could not save profile picture");

        std::string old_path;
        try {
            auto lock = db.lock();
            Statement q(db, "SELECT picture_path FROM profiles WHERE user_id = ?;");
            q.bind(1, user->id);
            if (q.step() && !q.is_null(0)) old_path = q.text(0);
            Statement update(db, "UPDATE profiles SET picture_path = ? WHERE user_id = ?;");
            update.bind(1, relative_path).bind(2, user->id).run();
        } catch (...) {
            std::error_code error;
            std::filesystem::remove(std::filesystem::path(APP_ROOT) / relative_path, error);
            throw;
        }
        remove_old_upload(old_path, "pictures");
        reply(res, 200, json{{"message", "Profile picture uploaded"}, {"picture_url", "/api/profile/picture"}});
    });

    // Upload or replace an applicant's resume.
    svr.Post("/api/profile/resume", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "applicant");
        if (!user) return;
        if (!req.is_multipart_form_data() || !req.has_file("file"))
            return reply_error(res, 400, "Choose a resume file to upload");
        const auto file = req.get_file_value("file");
        if (file.content.empty() || file.content.size() > kMaxResumeBytes)
            return reply_error(res, 400, "Resumes must be smaller than 5 MB");

        const std::string extension = lowercase(std::filesystem::path(file.filename).extension().string());
        if (!((extension == ".pdf" && valid_pdf(file.content)) ||
              (extension == ".docx" && valid_docx(file.content))))
            return reply_error(res, 400, "Resumes must be valid PDF or DOCX files");

        const std::string relative_path = "uploads/resumes/" + std::to_string(user->id) + "_" + random_suffix() + extension;
        if (!save_upload(relative_path, file.content)) return reply_error(res, 500, "Could not save resume");

        std::string old_path;
        try {
            auto lock = db.lock();
            Statement q(db, "SELECT resume_path FROM applicants WHERE user_id = ?;");
            q.bind(1, user->id);
            if (q.step() && !q.is_null(0)) old_path = q.text(0);
            Statement update(db, "UPDATE applicants SET resume_path = ? WHERE user_id = ?;");
            update.bind(1, relative_path).bind(2, user->id).run();
        } catch (...) {
            std::error_code error;
            std::filesystem::remove(std::filesystem::path(APP_ROOT) / relative_path, error);
            throw;
        }
        remove_old_upload(old_path, "resumes");
        reply(res, 200, json{{"message", "Resume uploaded"}, {"resume_url", "/api/profile/resume"}});
    });

    // Authenticated file retrieval keeps private resumes out of the public web directory.
    svr.Get("/api/profile/picture", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_user(db, req, res);
        if (user) send_stored_file(db, *user, res, "pictures", false);
    });
    svr.Get("/api/profile/resume", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "applicant");
        if (user) send_stored_file(db, *user, res, "resumes", true);
    });

    // Remove the current user's stored file and clear its database path.
    svr.Delete("/api/profile/picture", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_user(db, req, res);
        if (!user) return;
        std::string old_path;
        {
            auto lock = db.lock();
            Statement q(db, "SELECT picture_path FROM profiles WHERE user_id = ?;");
            q.bind(1, user->id);
            if (q.step() && !q.is_null(0)) old_path = q.text(0);
            Statement update(db, "UPDATE profiles SET picture_path = NULL WHERE user_id = ?;");
            update.bind(1, user->id).run();
        }
        remove_old_upload(old_path, "pictures");
        reply(res, 200, json{{"message", "Profile picture removed"}});
    });
    svr.Delete("/api/profile/resume", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "applicant");
        if (!user) return;
        std::string old_path;
        {
            auto lock = db.lock();
            Statement q(db, "SELECT resume_path FROM applicants WHERE user_id = ?;");
            q.bind(1, user->id);
            if (q.step() && !q.is_null(0)) old_path = q.text(0);
            Statement update(db, "UPDATE applicants SET resume_path = NULL WHERE user_id = ?;");
            update.bind(1, user->id).run();
        }
        remove_old_upload(old_path, "resumes");
        reply(res, 200, json{{"message", "Resume removed"}});
    });
}
