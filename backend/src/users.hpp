#pragma once
#include "database.hpp"
#include "http_helpers.hpp"

struct AuthUser {
    long long id;
    std::string username;
    std::string email;
    std::string role;  // "applicant" or "employer"
};

// These look up the logged-in user from the "Authorization: Bearer <token>" header.
// They take the database lock themselves, so call them BEFORE you take the lock.
std::optional<AuthUser> current_user(Database& db, const httplib::Request& req);
std::optional<AuthUser> require_user(Database& db, const httplib::Request& req, httplib::Response& res);  // sends 401
std::optional<AuthUser> require_role(Database& db, const httplib::Request& req, httplib::Response& res,
                                     const std::string& role);  // sends 401 or 403

// register, login, logout, me, profile update
void register_user_routes(httplib::Server& svr, Database& db);
