#include "listings.hpp"

#include "users.hpp"

namespace {

// Column order here must match listing_json() below.
const char* kListingSelect =
    "SELECT l.id, l.title, l.description, l.pay_rate, l.credentials, l.created_at, l.employer_id, "
    "e.company_name, e.company_location "
    "FROM job_listings l JOIN employers e ON e.user_id = l.employer_id ";

json listing_json(Statement& q) {
    return json{{"id", q.integer(0)},
                {"title", q.text(1)},
                {"description", q.text(2)},
                {"pay_rate", text_or_null(q, 3)},
                {"credentials", text_or_null(q, 4)},
                {"created_at", q.text(5)},
                {"employer_id", q.integer(6)},
                {"company_name", q.text(7)},
                {"company_location", text_or_null(q, 8)}};
}

}  // namespace

std::optional<long long> listing_owner(Database& db, long long listing_id) {
    Statement q(db, "SELECT employer_id FROM job_listings WHERE id = ?;");
    q.bind(1, listing_id);
    if (!q.step()) return std::nullopt;
    return q.integer(0);
}

void register_listing_routes(httplib::Server& svr, Database& db) {
    // GET /api/listings?q=word&location=town&page=1   (public, 20 per page, newest first)
    svr.Get("/api/listings", [&db](const httplib::Request& req, httplib::Response& res) {
        const std::string q = trim(req.get_param_value("q"));
        const std::string location = trim(req.get_param_value("location"));
        const int page = std::max(1, int_param(req, "page", 1));
        const long long per_page = 20;

        auto lock = db.lock();
        Statement st(db, std::string(kListingSelect) +
                             "WHERE (?1 = '' OR l.title LIKE '%' || ?1 || '%' OR l.description LIKE '%' || ?1 || '%') "
                             "AND (?2 = '' OR e.company_location LIKE '%' || ?2 || '%') "
                             "ORDER BY l.created_at DESC, l.id DESC LIMIT ?3 OFFSET ?4;");
        st.bind(1, q).bind(2, location).bind(3, per_page).bind(4, static_cast<long long>(page - 1) * per_page);

        json items = json::array();
        while (st.step()) items.push_back(listing_json(st));
        reply(res, 200, json{{"listings", items}, {"page", page}});
    });

    // GET /api/my/listings   (employers: only their own listings)
    svr.Get("/api/my/listings", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;

        auto lock = db.lock();
        Statement st(db, std::string(kListingSelect) +
                         "WHERE l.employer_id = ? ORDER BY l.created_at DESC, l.id DESC;");
        st.bind(1, user->id);
        json items = json::array();
        while (st.step()) items.push_back(listing_json(st));
        reply(res, 200, json{{"listings", items}});
    });

    // GET /api/listings/<id>   (public)
    svr.Get(R"(/api/listings/(\d+))", [&db](const httplib::Request& req, httplib::Response& res) {
        const long long id = path_id(req);

        auto lock = db.lock();
        Statement st(db, std::string(kListingSelect) + "WHERE l.id = ?;");
        st.bind(1, id);
        if (!st.step()) return reply_error(res, 404, "Listing not found");
        reply(res, 200, json{{"listing", listing_json(st)}});
    });

    // POST /api/listings   (employers)  body: title, description, optional pay_rate, credentials
    svr.Post("/api/listings", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;
        json body;
        if (!parse_body(req, res, body)) return;

        const std::string title = trim(str_field(body, "title"));
        const std::string description = trim(str_field(body, "description"));
        if (title.empty() || title.size() > 200)
            return reply_error(res, 400, "Title is required (max 200 characters)");
        if (description.empty() || description.size() > 10000)
            return reply_error(res, 400, "Description is required (max 10000 characters)");

        auto lock = db.lock();
        Statement st(db,
                     "INSERT INTO job_listings (employer_id, title, description, pay_rate, credentials) "
                     "VALUES (?, ?, ?, ?, ?);");
        st.bind(1, user->id)
            .bind(2, title)
            .bind(3, description)
            .bind_opt(4, nonempty(trim(str_field(body, "pay_rate"))))
            .bind_opt(5, nonempty(trim(str_field(body, "credentials"))))
            .run();
        reply(res, 201, json{{"id", db.last_insert_id()}});
    });

    // PUT /api/listings/<id>   (the employer who owns it)  change only the fields you send
    svr.Put(R"(/api/listings/(\d+))", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;
        json body;
        if (!parse_body(req, res, body)) return;
        const long long id = path_id(req);

        auto title = opt_str_field(body, "title");
        auto description = opt_str_field(body, "description");
        auto pay_rate = opt_str_field(body, "pay_rate");
        auto credentials = opt_str_field(body, "credentials");
        if (title) {
            *title = trim(*title);
            if (title->empty() || title->size() > 200) return reply_error(res, 400, "Title must be 1-200 characters");
        }
        if (description) {
            *description = trim(*description);
            if (description->empty() || description->size() > 10000)
                return reply_error(res, 400, "Description must be 1-10000 characters");
        }

        auto lock = db.lock();
        auto owner = listing_owner(db, id);
        if (!owner) return reply_error(res, 404, "Listing not found");
        if (*owner != user->id) return reply_error(res, 403, "You can only edit your own listings");

        Statement st(db,
                     "UPDATE job_listings SET title = COALESCE(?1, title), description = COALESCE(?2, description), "
                     "pay_rate = COALESCE(?3, pay_rate), credentials = COALESCE(?4, credentials) WHERE id = ?5;");
        st.bind_opt(1, title).bind_opt(2, description).bind_opt(3, pay_rate).bind_opt(4, credentials);
        st.bind(5, id).run();
        reply(res, 200, json{{"message", "Listing updated"}});
    });

    // DELETE /api/listings/<id>   (the employer who owns it; also removes its applications)
    svr.Delete(R"(/api/listings/(\d+))", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;
        const long long id = path_id(req);

        auto lock = db.lock();
        auto owner = listing_owner(db, id);
        if (!owner) return reply_error(res, 404, "Listing not found");
        if (*owner != user->id) return reply_error(res, 403, "You can only delete your own listings");

        Statement st(db, "DELETE FROM job_listings WHERE id = ?;");
        st.bind(1, id).run();
        reply(res, 200, json{{"message", "Listing deleted"}});
    });
}
