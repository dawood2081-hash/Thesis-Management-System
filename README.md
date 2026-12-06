# ThesisVault - Academic Thesis Management System

Final Year Project | Department of Computer Science  
The Islamia University of Bahawalpur (BS Computer Science, 2022-2026)

- **Student:** M. Dawood (`F22BDOCS1M01240`)
- **Supervisor:** Umer Farooq Shafi

---

## Overview

ThesisVault is a web-based thesis submission, review, evaluation, and archival portal built for university computer science departments. It replaces informal submissions (USB drives and email attachments) with a structured role-based workflow backed by Supabase PostgreSQL, Supabase Auth, and Supabase Storage.

### Roles & Capabilities

- **Student (`dashboard_student.html`):** Upload thesis PDFs with metadata, save drafts, submit for review, track version history, submit revisions, send supervisor requests, and run pre-submission originality checks.
- **Supervisor (`dashboard_supervisor.html`):** Review assigned theses, read abstracts, inspect PDFs in-browser, approve, reject, or request revisions with written feedback, and manage student supervision requests.
- **Evaluator (`dashboard_evaluator.html`):** Inspect theses, record quick decisions, or submit structured 100-mark rubric evaluations (Presentation, Documentation, Technical Work, Viva) with ratings and grades.
- **Admin (`dashboard_admin.html`):** Publish approved theses to the public repository, onboard faculty/evaluators/students, search all submissions, and print departmental analytics reports.
- **Public Visitor (`dashboard_public.html`):** Search and filter published theses by title, keyword, author, program, or year, read abstracts, and download PDFs without logging in.
- **Plagiarism / Originality Check (`plagiarism_check.html`):** Deterministic stylometric originality screening with optional Claude API endpoint configuration.

---

## Project Structure

```text
ThesisVault-New/
├── index.html                  # Redirects to login.html
├── login.html                  # Sign in and registration portal
├── dashboard_student.html      # Student workspace
├── dashboard_supervisor.html   # Supervisor review panel
├── dashboard_evaluator.html    # Evaluator rubric grading panel
├── dashboard_admin.html        # Admin publishing, users, and reports
├── dashboard_public.html       # Public thesis repository
├── plagiarism_check.html       # Pre-submission originality screener
├── vercel.json                 # Static rewrite rules for Vercel
├── css/
│   ├── base.css                # Tokens, typography, forms, buttons, modals
│   ├── layout.css              # Sidebar shell, tables, cards, print styles
│   ├── auth.css                # Login and registration layout
│   └── public.css              # Public repository layout
├── js/
│   ├── supabaseClient.js       # Shared Supabase configuration
│   ├── utils.js                # Escaping, badges, modals, toasts, navigation
│   ├── auth.js                 # Session checks and role-based route guards
│   ├── login.js                # Sign in and registration handlers
│   ├── student.js              # Student dashboard and revision logic
│   ├── supervisor.js           # Supervisor review and request workflows
│   ├── evaluator.js            # Rubric scoring and evaluation records
│   ├── admin.js                # Publishing, user management, and reports
│   ├── publicRepo.js           # Public search, filtering, and PDF links
│   └── plagiarism.js           # Stylometric analyzer and history
└── sql/
    └── schema.sql              # Tables, RLS policies, storage bucket, triggers
```

---

## Local Setup

1. Open the `ThesisVault-New` folder in a local static server (VS Code Live Server or `python -m http.server 8000`).
2. Update `js/supabaseClient.js` if pointing to a new Supabase project.
3. Run `sql/schema.sql` in the Supabase SQL Editor to create tables, Row-Level Security policies, the `theses` storage bucket, and the `handle_new_user` trigger.
4. Open `http://localhost:8000/login.html` to sign in or register accounts.

## Deployment (Vercel)

Deploy the `ThesisVault-New` directory as a static site on Vercel. The included `vercel.json` rewrites `/` to `/login.html` while serving all `css/` and `js/` assets directly.
