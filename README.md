# Study Center - Production Setup & Deployment Guide

An AI-powered collaborative study platform that allows university students to upload lecture PDFs, extract text, generate interactive study tools (summaries, flashcards, quizzes, Q&A, assignments), and share notes via public feeds or private links.

## Project Structure

```text
study-center/
├── backend/            # FastAPI python backend
│   ├── migrations/     # Database migration scripts
│   ├── services/       # AI (Gemini) and PDF extraction services
│   ├── main.py         # Main entry point and routes
│   └── test_main.py    # Backend test suite
├── frontend/           # Vanilla HTML/CSS/JS frontend
│   ├── index.html      # Desktop and mobile UI
│   ├── style.css       # Layouts, themes, animations
│   └── app.js          # Core frontend routing and logic
└── README.md           # This document
```

---

## 1. Backend Setup & Local Running

1. **Navigate to backend folder**:
   ```bash
   cd backend
   ```

2. **Set up Python Virtual Environment**:
   ```bash
   python -m venv venv
   venv\Scripts\activate      # On Windows
   source venv/bin/activate   # On MacOS/Linux
   ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Environment Variables**:
   Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and configure:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   SUPABASE_URL=your_supabase_project_url_here
   SUPABASE_KEY=your_supabase_anon_public_key_here
   ```

5. **Start the API server**:
   ```bash
   uvicorn main:app --reload
   ```
   The backend will be available at: http://127.0.0.1:8000

---

## 2. Supabase Configuration (CRITICAL STEP)

To make the application fully production-ready, perform the following settings in your Supabase dashboard:

### A. Create Storage Bucket
1. Go to **Storage** in the Supabase Sidebar.
2. Click **New Bucket**.
3. Name it exactly: `pdfs`.
4. Make the bucket **Public** (so public URLs can read the PDFs).

### B. Run Database Migrations & Triggers
Go to **SQL Editor** in the Supabase Sidebar, click **New query**, paste and run the contents of the migration files in order:
1. Run `backend/migrations/001_create_documents_table.sql`.
2. Run `backend/migrations/002_full_proposal_features.sql`.
3. Run `backend/migrations/003_secure_rls_and_triggers.sql` (implements triggers for automatic profiles, star-counter synchronizations, and advanced Row-Level Security policies).

---

## 3. Gemini Setup

For real AI outputs (instead of local fallbacks), register a free key at [Google AI Studio](https://aistudio.google.com/) and paste it into your `backend/.env` file:
```env
GEMINI_API_KEY=AIzaSy...
```
The application uses the state-of-the-art `gemini-2.5-flash` model which supports structured JSON outputs to generate interactive cards and quiz widgets.

---

## 4. Frontend Local Development

Simply double-click `frontend/index.html` to open it in your browser, or host it locally using:
- **VS Code Live Server Extension** (port `5500`)
- **Python HTTP Server**:
  ```bash
  cd frontend
  python -m http.server 8080
  ```
  Then navigate to: http://localhost:8080

---

## 5. Security & Deployment Checklist

- **CORS Config**: When deploying the backend, update `allow_origins` in `backend/main.py` to match your production domain.
- **JWT Signature**: Backend calls `supabase.auth.get_user()` to verify the authorization header server-side, preventing token-spoofing attacks.
- **RLS Enforced**: RLS is fully enabled on all tables, preventing guest users or foreign users from deleting, reading, or modifying private materials.
