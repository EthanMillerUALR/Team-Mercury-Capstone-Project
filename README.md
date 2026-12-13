# Team-Mercury-Capstone-Project
The capstone project for Team Mercury of Mr. Basu's class at UALR. Team members are Ethan Miller, Skylar Cagle, Benjamin Weisenfelder, and Abdulrahman Al-karakooly.
The application is designed to provide an accessible way for job seekers to discover employment opportunities and manage job applications. It also provides employers with tools to publish job listings, review applicants, and manage application statuses.

This project focuses on simplifying the employement application process, specifically for people who have limited previous work experience. 

# Features
Applicant Features:

Register and log into an applicant account.

Create and update personal profile information.

Upload and manage a profile picture.

Upload and manage a resume.

Search job listings using keywords and location.

Submit applications to available job listings.

View previously submitted applications.

Track application statuses.

Employer Features

Register and log into an employer account.

Create and manage company job listings.

Edit and delete owned job listings.

View applicants who submitted applications to owned listings.

Download applicant resumes.

Update application statuses.

Security Features

Password hashing using libsodium.

Session-based authentication using bearer tokens.

Role-based access control for applicants and employers.

Login rate limiting.

Private storage for uploaded resumes and profile pictures.

Employer ownership checks before accessing applicant resumes.

# Technology Stack

Backend - C++17

HTTP server - cpp-httplib

Database - MySQL

JSON processing - nlohmann/json

Cryptography - libsodium

Frontend - HTML, CSS, JavaScript

Build system - CMake

# Requirements

A C++17-compatible compiler.

CMake 3.16 or newer.

Git.

An internet connection for the initial CMake dependency downloads.

The project uses CMake FetchContent to retrieve its external dependencies during configuration.


# Installation and Setup

Clone or download the project repository.

Open a terminal in the project root directory.

Configure the backend build:

cmake -S backend -B backend/build

Build the backend:

cmake --build backend/build --config Release

# Running the Application

After building, start the backend executable.

On Windows:

.\backend\build\bin\backend.exe

On Linux or macOS:

./backend/build/bin/backend

By default, the application runs at:

http://localhost:8080

Open the address in a web browser to access the application.

The server can also be configured through environment variables:

HOST – server listening address. Defaults to 127.0.0.1.

PORT – server listening port. Defaults to 8080.

# Database

The database schema is located at:

backend/schema.sql

Sample job listings and demonstration employer records are provided in:

backend/seed.sql

The backend initializes the schema and sample data when the server starts. The database file is created at:

backend/app.db

# Project Structure
Team-Mercury-Capstone-Project/

backend/

  public/ - HTML, CSS, and JavaScript frontend
  
  src/ - C++ backend implementation
  
  schema.sqlDatabase - table definitions
  
  seed.sql - Demonstration data
  
  CMakeLists.txt - Backend build configuration
  
ProjectNotes.txt - development notes

README.md - Project documentation
