// minimal back end: register and log in users. SQLite for storage, libsodium for password hashing
#include <httplib.h>
#include <nlohmann/json.hpp>
#include <sodium.h>
#include <sqlite3.h>

#include <algorithm>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>

using json = nlohmann::json;

static sqlite3* db = nullptr;
static std::mutex db_mutex;  // the server is multi-threaded and SQLite access goes through this lock

//  database helpers 

// returns false if the email is already taken.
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

// returns false for no user found and fills in the user's id and stored password hash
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

//  small utility functions

static std::string get_string(const json& body, const char* key) {
    return (body.is_object() && body.contains(key) && body[key].is_string()) ? body[key].get<std::string>() : "";
}

static std::string lowercase(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return std::tolower(c); });
    return s;
}

static void reply(httplib::Response& res, int status, const json& body) {
    res.status = status;
    res.set_content(body.dump(), "application/json");
}

//  Main 

int main() {
    if (sodium_init() < 0) return 1;

    if (sqlite3_open("app.db", &db) != SQLITE_OK) {
        std::cerr << "Could not open app.db\n";
        return 1;
    }
    std::ifstream schema_file("schema.sql");
    std::stringstream schema;
    schema << schema_file.rdbuf();
    char* err = nullptr;
    if (sqlite3_exec(db, schema.str().c_str(), nullptr, nullptr, &err) != SQLITE_OK) {
        std::cerr << "Schema error: " << err << "\n(run the server from the repo root)\n";
        return 1;
    }

    httplib::Server svr;
    svr.set_mount_point("/", "public");  // serves public/index.html at http://localhost:8080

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
        reply(res, 200, {{"message", "Login successful"}, {"user", {{"id", id}, {"email", email}}}});
    });

    std::cout << "Running at http://127.0.0.1:8080\n";
    svr.listen("127.0.0.1", 8080);
}
