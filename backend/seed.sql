-- Mock data for testing search. Safe to run more than once.
-- These accounts cannot log in (the password hash is a placeholder that never matches).

INSERT OR IGNORE INTO users (username, email, password_hash, role) VALUES
  ('mock_brewhouse', 'mock_brewhouse@example.com', 'MOCK-NOT-A-REAL-HASH', 'employer'),
  ('mock_greenleaf', 'mock_greenleaf@example.com', 'MOCK-NOT-A-REAL-HASH', 'employer'),
  ('mock_techhub',   'mock_techhub@example.com',   'MOCK-NOT-A-REAL-HASH', 'employer');

INSERT OR IGNORE INTO profiles (user_id, name)
  SELECT id, 'Mock Employer' FROM users WHERE username LIKE 'mock\_%' ESCAPE '\';

INSERT OR IGNORE INTO employers (user_id, company_name, company_location)
  SELECT id,
         CASE username WHEN 'mock_brewhouse' THEN 'Brewhouse Coffee'
                       WHEN 'mock_greenleaf' THEN 'Greenleaf Landscaping'
                       ELSE 'TechHub Repairs' END,
         CASE username WHEN 'mock_brewhouse' THEN 'Springfield'
                       WHEN 'mock_greenleaf' THEN 'Riverton'
                       ELSE 'Lakeside' END
  FROM users WHERE username LIKE 'mock\_%' ESCAPE '\';

WITH v(username, title, description, pay_rate, credentials) AS (VALUES
  ('mock_brewhouse', 'Barista', 'Make espresso drinks and keep the counter clean. Training provided.', '$13/hr', 'None required'),
  ('mock_brewhouse', 'Shift Supervisor', 'Lead the morning crew, handle opening and closing, count the register.', '$16/hr', '1 year food service'),
  ('mock_brewhouse', 'Delivery Driver', 'Deliver catering orders around town in your own vehicle.', '$12/hr + tips', 'Valid license, insurance'),
  ('mock_greenleaf', 'Landscaping Crew Member', 'Mowing, planting, and yard cleanup. Outdoor work, summer hours.', '$15/hr', 'None required'),
  ('mock_greenleaf', 'Seasonal Groundskeeper', 'Maintain parks and sports fields for the city. Part time.', '$14/hr', 'Able to lift 50 lbs'),
  ('mock_greenleaf', 'Office Assistant', 'Answer phones, schedule jobs, and send invoices.', '$14/hr', 'Basic computer skills'),
  ('mock_techhub', 'Phone Repair Technician', 'Replace screens and batteries. We will teach you the repair process.', '$17/hr', 'Interest in electronics'),
  ('mock_techhub', 'Customer Support Associate', 'Help customers by phone and chat. Part time, remote friendly.', '$15/hr', 'Strong communication'),
  ('mock_techhub', 'Junior Web Developer Intern', 'Help build our website using HTML, CSS, and JavaScript.', '$18/hr', 'CS coursework'),
  ('mock_techhub', 'Warehouse Associate', 'Receive shipments, shelve parts, and pack online orders.', '$14/hr', 'None required')
)
INSERT INTO job_listings (employer_id, title, description, pay_rate, credentials)
  SELECT u.id, v.title, v.description, v.pay_rate, v.credentials
  FROM v JOIN users u ON u.username = v.username
  WHERE NOT EXISTS (SELECT 1 FROM job_listings l WHERE l.employer_id = u.id AND l.title = v.title);