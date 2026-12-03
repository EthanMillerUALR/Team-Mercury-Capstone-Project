
-- Mock data for testing job search.
-- These employer accounts cannot log in (placeholder password hashes).
-- Safe to run more than once without duplicating seeded listings.

-- ---------------------------------------------------------
-- 1. Mock employer accounts
-- ---------------------------------------------------------

INSERT OR IGNORE INTO users (name, email, password_hash, role) VALUES
  ('Mock Brewhouse Employer', 'mock_brewhouse@example.com', 'MOCK-NOT-A-REAL-HASH', 'employer'),
  ('Mock Greenleaf Employer', 'mock_greenleaf@example.com', 'MOCK-NOT-A-REAL-HASH', 'employer'),
  ('Mock TechHub Employer', 'mock_techhub@example.com', 'MOCK-NOT-A-REAL-HASH', 'employer');

-- ---------------------------------------------------------
-- 2. Mock profiles
-- ---------------------------------------------------------

INSERT OR IGNORE INTO profiles (user_id, birth_date, phone_number, location)
  SELECT id, NULL, NULL, NULL
  FROM users
  WHERE email IN (
    'mock_brewhouse@example.com',
    'mock_greenleaf@example.com',
    'mock_techhub@example.com'
  );

-- ---------------------------------------------------------
-- 3. Mock employer records
-- ---------------------------------------------------------

INSERT OR IGNORE INTO employers (user_id, company_name, company_location)
  SELECT id,
         CASE email
           WHEN 'mock_brewhouse@example.com' THEN 'Brewhouse Coffee'
           WHEN 'mock_greenleaf@example.com' THEN 'Greenleaf Landscaping'
           WHEN 'mock_techhub@example.com' THEN 'TechHub Repairs'
         END,
         CASE email
           WHEN 'mock_brewhouse@example.com' THEN 'Little Rock, AR'
           WHEN 'mock_greenleaf@example.com' THEN 'North Little Rock, AR'
           WHEN 'mock_techhub@example.com' THEN 'Benton, AR'
         END
  FROM users
  WHERE email IN (
    'mock_brewhouse@example.com',
    'mock_greenleaf@example.com',
    'mock_techhub@example.com'
  );

-- ---------------------------------------------------------
-- 4. Mock job listings
-- ---------------------------------------------------------

WITH v(email, title, description, pay_rate, credentials) AS (VALUES

  -- Brewhouse Coffee

  ('mock_brewhouse@example.com',
   'Barista',
   'Prepare coffee and other beverages, assist customers, and maintain a clean workspace. Training provided for new employees.',
   '$13/hr',
   'No previous experience required. Training provided.'),

  ('mock_brewhouse@example.com',
   'Shift Supervisor',
   'Help coordinate the morning crew, assist with opening and closing procedures, handle register operations, and support daily store operations.',
   '$16/hr',
   'Previous food service experience preferred. Leadership skills helpful.'),

  ('mock_brewhouse@example.com',
   'Delivery Driver',
   'Deliver catering orders to local customers and businesses. Help ensure orders arrive on time and in good condition.',
   '$12/hr + tips',
   'Valid drivers license, reliable transportation, and insurance required.'),

  -- Greenleaf Landscaping

  ('mock_greenleaf@example.com',
   'Landscaping Crew Member',
   'Assist with mowing, planting, yard cleanup, and basic landscaping tasks. Work outdoors as part of a small team.',
   '$15/hr',
   'No previous landscaping experience required. Willingness to work outdoors.'),

  ('mock_greenleaf@example.com',
   'Seasonal Groundskeeper',
   'Help maintain parks, sports fields, and outdoor facilities. Duties include mowing, cleanup, planting, and routine maintenance.',
   '$14/hr',
   'Seasonal position. Ability to perform physical outdoor work.'),

  ('mock_greenleaf@example.com',
   'Office Assistant',
   'Answer phones, schedule appointments, organize paperwork, and assist with basic office tasks.',
   '$14/hr',
   'Basic computer skills and communication skills helpful. Training provided.'),

  -- TechHub Repairs

  ('mock_techhub@example.com',
   'Phone Repair Technician',
   'Assist with repairing phones and other electronic devices. Learn how to replace screens, batteries, and other components.',
   '$17/hr',
   'Interest in electronics required. Training provided; previous repair experience not required.'),

  ('mock_techhub@example.com',
   'Customer Support Associate',
   'Help customers with questions about electronics, repairs, and services through phone and chat support.',
   '$15/hr',
   'Strong communication skills helpful. Part-time position.'),

  ('mock_techhub@example.com',
   'Junior Web Developer Intern',
   'Assist with website development using HTML, CSS, and JavaScript. Work with a team to improve website features and learn development practices.',
   '$18/hr',
   'Basic programming knowledge or relevant coursework. Internship position.'),

  ('mock_techhub@example.com',
   'Warehouse Associate',
   'Receive shipments, organize inventory, stock shelves, and prepare orders for customers.',
   '$14/hr',
   'No previous warehouse experience required. Training provided.')

)

INSERT INTO job_listings (employer_id, title, description, pay_rate, credentials)

SELECT e.user_id, v.title, v.description, v.pay_rate, v.credentials

FROM v
JOIN users u ON u.email = v.email
JOIN employers e ON e.user_id = u.id

WHERE NOT EXISTS (
  SELECT 1
  FROM job_listings l
  WHERE l.employer_id = e.user_id
    AND l.title = v.title
);
