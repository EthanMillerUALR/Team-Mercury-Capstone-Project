#pragma once
#include "database.hpp"
#include "http_helpers.hpp"

// apply (applicants), list my applications (applicants),
// list applicants for my listing and change their status (employers)
void register_application_routes(httplib::Server& svr, Database& db);
