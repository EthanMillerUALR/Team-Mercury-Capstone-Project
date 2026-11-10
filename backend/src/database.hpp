#pragma once
#include <sqlite3.h>

#include <mutex>
#include <optional>
#include <stdexcept>
#include <string>

// Owns the SQLite connection.
//
// The web server handles requests on several threads but we share ONE connection,
// so any code that touches the database must first hold the lock:
//     auto lock = db.lock();
// Never call a function that takes the lock itself (like require_user) while you hold it.
class Database {
public:
    explicit Database(const std::string& path);
    ~Database();
    Database(const Database&) = delete;
    Database& operator=(const Database&) = delete;

    void exec(const std::string& sql);  // run SQL that has no parameters
    sqlite3* handle() { return db_; }
    long long last_insert_id() const { return sqlite3_last_insert_rowid(db_); }
    std::unique_lock<std::mutex> lock() { return std::unique_lock<std::mutex>(mutex_); }

private:
    sqlite3* db_ = nullptr;
    std::mutex mutex_;
};

// Prepared statement. ALWAYS pass user input through bind(), never by joining strings
// into the SQL (that is how SQL injection happens).
// Bind positions (the ? marks) start at 1. Result columns start at 0.
class Statement {
public:
    Statement(Database& db, const std::string& sql);
    ~Statement();
    Statement(const Statement&) = delete;
    Statement& operator=(const Statement&) = delete;

    Statement& bind(int idx, const std::string& value);
    Statement& bind(int idx, long long value);
    Statement& bind_opt(int idx, const std::optional<std::string>& value);  // nullopt -> SQL NULL

    bool step();  // true if a row is ready, false when finished
    void run();   // for INSERT / UPDATE / DELETE

    std::string text(int col);
    long long integer(int col);
    bool is_null(int col);

private:
    sqlite3_stmt* stmt_ = nullptr;
    sqlite3* db_;
};

// BEGIN ... COMMIT. If commit() is never reached (an error is thrown), the destructor
// rolls everything back, so multi-table inserts are all-or-nothing.
class Transaction {
public:
    explicit Transaction(Database& db) : db_(db) { db_.exec("BEGIN;"); }
    ~Transaction() {
        if (!done_) {
            try { db_.exec("ROLLBACK;"); } catch (...) {}
        }
    }
    Transaction(const Transaction&) = delete;
    Transaction& operator=(const Transaction&) = delete;

    void commit() {
        db_.exec("COMMIT;");
        done_ = true;
    }

private:
    Database& db_;
    bool done_ = false;
};
