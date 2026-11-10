#pragma once
#include "database.hpp"
#include "http_helpers.hpp"

// The employer (user id) who owns a listing, or nullopt if no such listing.
// The caller must already hold the database lock.
std::optional<long long> listing_owner(Database& db, long long listing_id);

// browse/search (public), view one, create / edit / delete (employers, own listings only)
void register_listing_routes(httplib::Server& svr, Database& db);
