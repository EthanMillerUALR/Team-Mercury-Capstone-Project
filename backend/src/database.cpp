#include "database.hpp"

Database::Database(const std::string& path) {
    if (sqlite3_open(path.c_str(), &db_) != SQLITE_OK) {
        std::string msg = db_ ? sqlite3_errmsg(db_) : "out of memory";
        sqlite3_close(db_);
        throw std::runtime_error("Cannot open database: " + msg);
    }
    exec("PRAGMA foreign_keys = ON;");  // SQLite ignores foreign keys unless this is set
}

Database::~Database() { sqlite3_close(db_); }

void Database::exec(const std::string& sql) {
    char* err = nullptr;
    if (sqlite3_exec(db_, sql.c_str(), nullptr, nullptr, &err) != SQLITE_OK) {
        std::string msg = err ? err : "unknown error";
        sqlite3_free(err);
        throw std::runtime_error("SQL error: " + msg);
    }
}

Statement::Statement(Database& db, const std::string& sql) : db_(db.handle()) {
    if (sqlite3_prepare_v2(db_, sql.c_str(), -1, &stmt_, nullptr) != SQLITE_OK) {
        throw std::runtime_error(std::string("Prepare failed: ") + sqlite3_errmsg(db_));
    }
}

Statement::~Statement() { sqlite3_finalize(stmt_); }

Statement& Statement::bind(int idx, const std::string& value) {
    sqlite3_bind_text(stmt_, idx, value.c_str(), static_cast<int>(value.size()), SQLITE_TRANSIENT);
    return *this;
}

Statement& Statement::bind(int idx, long long value) {
    sqlite3_bind_int64(stmt_, idx, value);
    return *this;
}

Statement& Statement::bind_opt(int idx, const std::optional<std::string>& value) {
    if (value) {
        bind(idx, *value);
    } else {
        sqlite3_bind_null(stmt_, idx);
    }
    return *this;
}

bool Statement::step() {
    int rc = sqlite3_step(stmt_);
    if (rc == SQLITE_ROW) return true;
    if (rc == SQLITE_DONE) return false;
    throw std::runtime_error(std::string("Step failed: ") + sqlite3_errmsg(db_));
}

void Statement::run() { step(); }

std::string Statement::text(int col) {
    const unsigned char* p = sqlite3_column_text(stmt_, col);
    return p ? reinterpret_cast<const char*>(p) : "";
}

long long Statement::integer(int col) { return sqlite3_column_int64(stmt_, col); }

bool Statement::is_null(int col) { return sqlite3_column_type(stmt_, col) == SQLITE_NULL; }
