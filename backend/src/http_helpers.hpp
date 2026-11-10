#pragma once
// Small helpers shared by all route files.
#include <httplib.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <optional>
#include <string>

#include "database.hpp"

using json = nlohmann::json;

inline void reply(httplib::Response& res, int status, const json& body) {
    res.status = status;
    res.set_content(body.dump(), "application/json");
}

inline void reply_error(httplib::Response& res, int status, const std::string& message) {
    reply(res, status, json{{"error", message}});
}

// Parses the request body as a JSON object; sends a 400 and returns false if it isn't one.
inline bool parse_body(const httplib::Request& req, httplib::Response& res, json& out) {
    out = json::parse(req.body, nullptr, false);
    if (out.is_discarded() || !out.is_object()) {
        reply_error(res, 400, "Request body must be a JSON object");
        return false;
    }
    return true;
}

// "" if the field is missing or not a string.
inline std::string str_field(const json& j, const char* key) {
    auto it = j.find(key);
    return (it != j.end() && it->is_string()) ? it->get<std::string>() : std::string();
}

// nullopt if the field is missing or not a string (used for partial updates).
inline std::optional<std::string> opt_str_field(const json& j, const char* key) {
    auto it = j.find(key);
    if (it != j.end() && it->is_string()) return it->get<std::string>();
    return std::nullopt;
}

inline std::string trim(std::string s) {
    auto not_space = [](unsigned char c) { return !std::isspace(c); };
    s.erase(s.begin(), std::find_if(s.begin(), s.end(), not_space));
    s.erase(std::find_if(s.rbegin(), s.rend(), not_space).base(), s.end());
    return s;
}

inline std::string lowercase(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) { return std::tolower(c); });
    return s;
}

// "" becomes nullopt, so it is stored as NULL instead of an empty string.
inline std::optional<std::string> nonempty(const std::string& s) {
    if (s.empty()) return std::nullopt;
    return s;
}

inline std::string bearer_token(const httplib::Request& req) {
    const std::string header = req.get_header_value("Authorization");
    const std::string prefix = "Bearer ";
    return header.rfind(prefix, 0) == 0 ? header.substr(prefix.size()) : std::string();
}

// For routes like /api/listings/(\d+): the number captured by the first (...). 0 if invalid.
inline long long path_id(const httplib::Request& req) {
    try {
        return std::stoll(req.matches[1].str());
    } catch (...) {
        return 0;
    }
}

inline int int_param(const httplib::Request& req, const char* name, int fallback) {
    if (!req.has_param(name)) return fallback;
    try {
        return std::stoi(req.get_param_value(name));
    } catch (...) {
        return fallback;
    }
}

// Column value as JSON, with SQL NULL becoming JSON null.
inline json text_or_null(Statement& st, int col) {
    if (st.is_null(col)) return nullptr;
    return st.text(col);
}
