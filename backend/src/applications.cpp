#include "applications.hpp"

#include "listings.hpp"
#include "users.hpp"

#include <filesystem>
#include <fstream>
#include <iterator>

void register_application_routes(httplib::Server& svr, Database& db) {
    // POST /api/listings/<id>/apply   (applicants)
    svr.Post(R"(/api/listings/(\d+)/apply)", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "applicant");
        if (!user) return;
        const long long listing_id = path_id(req);

        auto lock = db.lock();
        if (!listing_owner(db, listing_id)) return reply_error(res, 404, "Listing not found");

        {
            Statement q(db, "SELECT 1 FROM applications WHERE applicant_id = ? AND job_listing_id = ?;");
            q.bind(1, user->id).bind(2, listing_id);
            if (q.step()) return reply_error(res, 409, "You already applied to this listing");
        }
        Statement st(db,
            "INSERT INTO applications (applicant_id, job_listing_id, status_updated_at) "
            "VALUES (?, ?, CURRENT_TIMESTAMP);");

        st.bind(1, user->id)
        .bind(2, listing_id)
        .run();
        reply(res, 201, json{{"id", db.last_insert_id()}, {"status", "submitted"}});
    });

    // GET /api/my/applications   (applicants)
    svr.Get("/api/my/applications", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "applicant");
        if (!user) return;

        auto lock = db.lock();
        Statement st(db,
                        "SELECT a.id, a.status, a.applied_at, a.status_updated_at, "
                        "l.id, l.title, e.company_name "
                        "FROM applications a "
                        "JOIN job_listings l ON l.id = a.job_listing_id "
                        "JOIN employers e ON e.user_id = l.employer_id "
                        "WHERE a.applicant_id = ? "
                        "ORDER BY a.status_updated_at DESC, a.id DESC;");
        st.bind(1, user->id);

        json items = json::array();
        while (st.step()) {
            items.push_back(json{{"application_id", st.integer(0)},
                        {"status", st.text(1)},
                        {"applied_at", st.text(2)},
                        {"status_updated_at", st.text(3)},
                        {"listing_id", st.integer(4)},
                        {"listing_title", st.text(5)},
                        {"company_name", st.text(6)}});
        }
        reply(res, 200, json{{"applications", items}});
    });

    // GET /api/listings/<id>/applications   (the employer who owns the listing)
    svr.Get(R"(/api/listings/(\d+)/applications)", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;
        const long long listing_id = path_id(req);

        auto lock = db.lock();
        auto owner = listing_owner(db, listing_id);
        if (!owner) return reply_error(res, 404, "Listing not found");
        if (*owner != user->id) return reply_error(res, 403, "You can only view applicants for your own listings");

        Statement st(db,
                     "SELECT a.id, a.status, a.applied_at, ap.user_id, u.name, u.email, ap.preferred_job, ap.resume_path "
                     "FROM applications a "
                     "JOIN applicants ap ON ap.user_id = a.applicant_id "
                     "JOIN profiles p ON p.user_id = a.applicant_id "
                     "JOIN users u ON u.id = a.applicant_id "
                     "WHERE a.job_listing_id = ? ORDER BY a.applied_at, a.id;");
        st.bind(1, listing_id);

        json items = json::array();
        while (st.step()) {
            items.push_back(json{{"application_id", st.integer(0)},
                                 {"status", st.text(1)},
                                 {"applied_at", st.text(2)},
                                 {"applicant_id", st.integer(3)},
                                 {"name", st.text(4)},
                                 {"email", st.text(5)},
                                 {"preferred_job", text_or_null(st, 6)},
                                 {"has_resume", !st.is_null(7)},
                                 {"resume_url", st.is_null(7) ? json(nullptr) : json("/api/applications/" + std::to_string(st.integer(0)) + "/resume")}});
        }
        reply(res, 200, json{{"applications", items}});
    });

    // GET /api/applications/<id>/resume
    // Only the employer who owns the job listing associated with this application
    // may download the applicant's private resume.
    svr.Get(R"(/api/applications/(\d+)/resume)", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;

        const long long application_id = path_id(req);
        std::string resume_path;
        {
            auto lock = db.lock();
            Statement q(db,
                        "SELECT l.employer_id, ap.resume_path "
                        "FROM applications a "
                        "JOIN job_listings l ON l.id = a.job_listing_id "
                        "JOIN applicants ap ON ap.user_id = a.applicant_id "
                        "WHERE a.id = ?;");
            q.bind(1, application_id);
            if (!q.step()) return reply_error(res, 404, "Application not found");
            if (q.integer(0) != user->id)
                return reply_error(res, 403, "You can only access resumes for your own listings");
            if (!q.is_null(1)) resume_path = q.text(1);
        }

        const std::string prefix = "uploads/resumes/";
        if (resume_path.rfind(prefix, 0) != 0 || resume_path.find("..") != std::string::npos)
            return reply_error(res, 404, "Resume not found");

        const std::filesystem::path full_path = std::filesystem::path(APP_ROOT) / resume_path;
        std::ifstream input(full_path, std::ios::binary);
        if (!input) return reply_error(res, 404, "Resume not found");

        const std::string contents((std::istreambuf_iterator<char>(input)), std::istreambuf_iterator<char>());
        const std::string extension = full_path.extension().string();
        std::string content_type = "application/octet-stream";
        if (extension == ".pdf") content_type = "application/pdf";
        else if (extension == ".docx")
            content_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

        res.set_content(contents, content_type);
        res.set_header("Content-Disposition", "attachment; filename=\"applicant-resume" + extension + "\"");
        res.set_header("Cache-Control", "private, no-store");
        res.set_header("X-Content-Type-Options", "nosniff");
    });

    // PUT /api/applications/<id>/status   (the employer who owns the listing)
    // body: {"status": "submitted" | "reviewed" | "accepted" | "rejected"}
    svr.Put(R"(/api/applications/(\d+)/status)", [&db](const httplib::Request& req, httplib::Response& res) {
        auto user = require_role(db, req, res, "employer");
        if (!user) return;
        json body;
        if (!parse_body(req, res, body)) return;
        const long long application_id = path_id(req);

        const std::string status = str_field(body, "status");
        if (status != "submitted" && status != "reviewed" && status != "accepted" && status != "rejected")
            return reply_error(res, 400, "Status must be submitted, reviewed, accepted, or rejected");

        auto lock = db.lock();
        {
            Statement q(db,
                        "SELECT l.employer_id FROM applications a "
                        "JOIN job_listings l ON l.id = a.job_listing_id WHERE a.id = ?;");
            q.bind(1, application_id);
            if (!q.step()) return reply_error(res, 404, "Application not found");
            if (q.integer(0) != user->id)
                return reply_error(res, 403, "You can only update applications for your own listings");
        }
        Statement st(db,
            "UPDATE applications "
            "SET status = ?, status_updated_at = CURRENT_TIMESTAMP "
            "WHERE id = ? AND status != ?;");

        st.bind(1, status)
        .bind(2, application_id)
        .bind(3, status)
        .run();
        reply(res, 200, json{{"message", "Status updated"}, {"status", status}});
    });
}
