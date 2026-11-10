// Minimal back end: register and log in users. SQLite for storage, libsodium for password hashing.
#include <httplib.h>
#include <nlohmann/json.hpp>
#include <sodium.h>
#include <sqlite3.h>

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>

using json = nlohmann::json;

// APP_ROOT is set by CMake to the backend folder, so file paths work from anywhere.
static const std::string kRoot = APP_ROOT;

static sqlite3* db = nullptr;
static std::mutex db_mutex;  // the server is multi-threaded; SQLite access goes through this lock

// ---------- Database helpers ----------

// Returns false if the email is already taken.
static bool add_user(const std::string& email, const std::string& hash) {
    std::lock_guard<std::mutex> lock(db_mutex);
    sqlite3_stmt* st;
    sqlite3_prepare_v2(db, "INSERT INTO users (email, password_hash) VALUES (?, ?);", -1, &st, nullptr);
    sqlite3_bind_text(st, 1, email.c_str(), -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(st, 2, hash.c_str(), -1, SQLITE_TRANSIENT);
    int rc = sqlite3_step(st);
    sqlite3_finalize(st);
    return rc == SQLITE_DONE;
}

// Returns false if no such user. Fills in the user's id and stored password hash.
static bool find_user(const std::string& email, long long& id, std::string& hash) {
    std::lock_guard<std::mutex> lock(db_mutex);
    sqlite3_stmt* st;
    sqlite3_prepare_v2(db, "SELECT id, password_hash FROM users WHERE email = ?;", -1, &st, nullptr);
    sqlite3_bind_text(st, 1, email.c_str(), -1, SQLITE_TRANSIENT);
    bool found = sqlite3_step(st) == SQLITE_ROW;
    if (found) {
        id = sqlite3_column_int64(st, 0);
        hash = reinterpret_cast<const char*>(sqlite3_column_text(st, 1));
    }
    sqlite3_finalize(st);
    return found;
}

// ---------- Small utilities ----------

static std::string get_string(const json& body, const char* key) {
    return (body.is_object() && body.contains(key) && body[key].is_string()) ? body[key].get<std::string>() : "";
}

static std::string lowercase(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return std::tolower(c); });
    return s;
}

static std::string env_or(const char* name, const std::string& fallback) {
    const char* v = std::getenv(name);
    return (v && *v) ? std::string(v) : fallback;
}

static void reply(httplib::Response& res, int status, const json& body) {
    res.status = status;
    res.set_content(body.dump(), "application/json");
}

// ---------- Main ----------

int main() {
    if (sodium_init() < 0) return 1;

    if (sqlite3_open((kRoot + "/app.db").c_str(), &db) != SQLITE_OK) {
        std::cerr << "Could not open app.db\n";
        return 1;
    }
    std::ifstream schema_file(kRoot + "/schema.sql");
    if (!schema_file) {
        std::cerr << "Could not find schema.sql in " << kRoot << "\n";
        return 1;
    }
    std::stringstream schema;
    schema << schema_file.rdbuf();
    char* err = nullptr;
    if (sqlite3_exec(db, schema.str().c_str(), nullptr, nullptr, &err) != SQLITE_OK) {
        std::cerr << "Schema error: " << err << "\n";
        return 1;
    }

    httplib::Server svr;
    svr.set_mount_point("/", kRoot + "/public");  // serves public/index.html at the home page

    // POST /api/register   body: {"email": "...", "password": "..."}
    svr.Post("/api/register", [](const httplib::Request& req, httplib::Response& res) {
        json body = json::parse(req.body, nullptr, false);
        std::string email = lowercase(get_string(body, "email"));
        std::string password = get_string(body, "password");

        if (email.find('@') == std::string::npos || password.size() < 8) {
            return reply(res, 400, {{"error", "Valid email and a password of 8+ characters required"}});
        }
        char hash[crypto_pwhash_STRBYTES];
        if (crypto_pwhash_str(hash, password.c_str(), password.size(), crypto_pwhash_OPSLIMIT_INTERACTIVE,
                              crypto_pwhash_MEMLIMIT_INTERACTIVE) != 0) {
            return reply(res, 500, {{"error", "Could not hash password"}});
        }
        if (!add_user(email, hash)) return reply(res, 409, {{"error", "Email already registered"}});
        reply(res, 201, {{"message", "Account created"}});
    });

    // POST /api/login   body: {"email": "...", "password": "..."}
    svr.Post("/api/login", [](const httplib::Request& req, httplib::Response& res) {
        json body = json::parse(req.body, nullptr, false);
        std::string email = lowercase(get_string(body, "email"));
        std::string password = get_string(body, "password");

        long long id;
        std::string hash;
        if (!find_user(email, id, hash) || crypto_pwhash_str_verify(hash.c_str(), password.c_str(), password.size()) != 0) {
            return reply(res, 401, {{"error", "Invalid email or password"}});
        }
        reply(res, 200, {{"message", "Login successful"}, {"user", {{"id", id}, {"email", email}}}
        });
    });

    // GET /api/jobs - temporary sample job listings
    svr.Get("/api/jobs", [](const httplib::Request&, httplib::Response& res) {
        json jobs = json::array({
            {
                {"id", 1},
                {"title", "Grocery Store Assistant"},
                {"employer", "Fresh Market"},
                {"location", "Little Rock, AR"},
                {"type", "Part-time"},
                {"description", "Help customers and restock store shelves."}
            },
            {
                {"id", 2},
                {"title", "Junior Web Developer"},
                {"employer", "Bright Apps"},
                {"location", "Remote"},
                {"type", "Full-time"},
                {"description", "Assist with building and maintaining websites."}
            },
            {
                {"id", 3},
                {"title", "Summer Camp Counselor"},
                {"employer", "Adventure Camp"},
                {"location", "Little Rock, AR"},
                {"type", "Seasonal"},
                {"description", "Help organize activities for younger campers."}
            }
        });

        reply(res, 200, {{"jobs", jobs}});
    });

    // Localhost only by default; the Codespaces config sets HOST=0.0.0.0 so port forwarding works.
    const std::string host = env_or("HOST", "127.0.0.1");
    const int port = std::stoi(env_or("PORT", "8080"));
    std::cout << "Running at http://" << host << ":" << port << std::endl;
    svr.listen(host, port);
}
