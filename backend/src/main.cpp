// Startup and wiring only. Features live in users.cpp, listings.cpp and applications.cpp.
#include <httplib.h>
#include <sodium.h>

#include <cstdlib>
#include <exception>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

#include "applications.hpp"
#include "database.hpp"
#include "listings.hpp"
#include "users.hpp"

// APP_ROOT is set by CMake to the backend folder, so file paths work from anywhere.
static const std::string kRoot = APP_ROOT;

static std::string env_or(const char* name, const std::string& fallback) {
    const char* v = std::getenv(name);
    return (v && *v) ? std::string(v) : fallback;
}

// The first version of this project had a different users table. Catch that early with a clear message.
// Check whether an existing database uses the old account structure.
static void check_for_old_database(Database& db) {
    bool has_users = false;
    bool has_name = false;

    {
        Statement q(db,
            "SELECT 1 FROM sqlite_master "
            "WHERE type = 'table' AND name = 'users';");
        has_users = q.step();
    }

    if (has_users) {
        Statement q(db,
            "SELECT 1 FROM pragma_table_info('users') "
            "WHERE name = 'name';");
        has_name = q.step();
    }

    if (has_users && !has_name) {
        throw std::runtime_error(
            "Your app.db uses an outdated account structure. "
            "Back up or recreate backend/app.db before restarting the server.");
    }
}

int main() {
    try {
        if (sodium_init() < 0) throw std::runtime_error("libsodium failed to initialize");

        Database db(kRoot + "/app.db");
        check_for_old_database(db);

        std::ifstream schema_file(kRoot + "/schema.sql");
        if (!schema_file) throw std::runtime_error("Could not find schema.sql in " + kRoot);

        std::stringstream schema;
        schema << schema_file.rdbuf();
        db.exec(schema.str());

        // Automatically insert starter data when the server starts.
        std::ifstream seed_file(kRoot + "/seed.sql");
        if (!seed_file) throw std::runtime_error("Could not find seed.sql in " + kRoot);

        std::stringstream seed;
        seed << seed_file.rdbuf();
        db.exec(seed.str());

        std::cout << "Database schema and seed data initialized." << std::endl;

        httplib::Server svr;
        svr.set_payload_max_length(1024 * 1024);  // 1 MB request limit
        svr.set_exception_handler([](const httplib::Request&, httplib::Response& res, std::exception_ptr ep) {
            try {
                if (ep) {
                    std::rethrow_exception(ep);
                }
            }
            catch (const std::exception& e) {
                std::cerr << "Backend exception: " << e.what() << std::endl;
            }
            catch (...) {
                std::cerr << "Backend exception: Unknown error" << std::endl;
            }

            res.status = 500;
            res.set_content("{\"error\":\"Internal server error\"}", "application/json");
        });
        svr.set_mount_point("/", kRoot + "/public");  // serves public/index.html at the home page

        svr.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
            res.set_content("{\"status\":\"ok\"}", "application/json");
        });
        register_user_routes(svr, db);
        register_listing_routes(svr, db);
        register_application_routes(svr, db);

        // Localhost only by default; the Codespaces config sets HOST=0.0.0.0 so port forwarding works.
        const std::string host = env_or("HOST", "127.0.0.1");
        const int port = std::stoi(env_or("PORT", "8080"));
        std::cout << "Running at http://" << host << ":" << port << std::endl;
        if (!svr.listen(host, port)) throw std::runtime_error("Could not start server on port " + std::to_string(port));
    } catch (const std::exception& e) {
        std::cerr << "Fatal: " << e.what() << std::endl;
        return 1;
    }
    return 0;
}
