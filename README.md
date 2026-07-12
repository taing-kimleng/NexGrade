# Study Center — AI-Powered Collaborative Study Platform

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![Supabase](https://img.shields.io/badge/Database-Supabase-3ECF8E.svg?style=flat&logo=supabase)](https://supabase.com)
[![Google Gemini](https://img.shields.io/badge/AI-Google_Gemini-4285F4.svg?style=flat&logo=googlegemini)](https://aistudio.google.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

An advanced web application built for university students to streamline text-based PDF lecture extraction, generate interactive study tools, and share notes via a public community feed or secure private access links.

Designed with a **premium Japanese minimalist aesthetic** supporting both dark and light modes, Zen mode toggles, and Pomodoro focus timers.

---

## 📂 Project Architecture & Directory Map

```text
study-center/
├── backend/                  # FastAPI Python REST API
│   ├── migrations/           # Supabase PostgreSQL schema and RLS policies
│   ├── services/             # Core logic layers
│   │   ├── ai_service.py     # Gemini models & local fallback study engines
│   │   └── pdf_service.py    # PyPDF text extraction
│   ├── config.py             # Environment configurations (CORS, Admin keys)
│   ├── main.py               # REST route entry points and middleware
│   ├── requirements.txt      # Version-pinned Python dependencies
│   ├── test_main.py          # Backend Pytest suite
│   └── Procfile              # backend production server start configuration
├── frontend/                 # Client SPA Application
│   ├── index.html            # Core mobile-responsive SPA markup
│   ├── style.css             # Layouts, themes, animations, micro-interactions
│   └── app.js                # Router guards, local storage cache, API bindings
├── Procfile                  # root-level production server config
└── README.md                 # Project documentation
```

---

## 🚀 Key Features

### 1. Smart Text Extraction
- Upload text-based lecture notes and PDF textbooks up to 100MB.
- Processes documents locally on the server using `PyPDF` to extract structured texts securely.

### 2. Four Interactive Study Modes (Powered by Google Gemini Flash & Local Fallbacks)
- **📋 Smart Summary**: Structured Claude-style layouts highlighting key definitions, theories, relationships, and exam tips.
- **🗃️ Active Recall Flashcards**: Interactive flappable card decks for retention drilling.
- **📝 Practice Quizzes**: Comprehensive multiple-choice assessments with immediate feedback sounds and scoring.
- **💬 Q&A message Sandbox**: Grounded document-specific query sandbox translating markdown lists, tables, and bold highlights.
- **🛡️ Limit-Resilient Fallback**: Automatically fallbacks to local line-preserving keyword matching engines if the Gemini API key runs out of daily quota.

### 3. Collaborative Community Feed (GitHub-Inspired)
- Toggle document visibility between **Private**, **Public Feed**, or **Link Only** settings.
- Subject tagging and course code filtering.
- Public Profiles displaying contributions and stars received.
- Secure, tokenised private sharing links to study with friends.

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Backend** | Python 3.11 + FastAPI | Async REST API operations |
| **AI Layer** | Google Gemini API (`gemini-flash-latest`) | Deep learning summaries, quizzes, Q&A |
| **Database & Auth** | Supabase PostgreSQL | Secure user tables, document records, stars |
| **Storage** | Supabase Storage Buckets | PDF binary file uploads |
| **Frontend** | Vanilla HTML5 / CSS3 / JavaScript | Responsive single-page interface (SPA) |
| **Deployment** | Procfiles (Uvicorn Workers) | Render, Railway, or Heroku cloud integrations |

---

## ⚡ Setup & Local Run Guide

### Prerequisite 1: Supabase Configuration
1. **Create Storage Bucket**:
   - Navigate to the **Storage** tab in your Supabase dashboard.
   - Create a new public bucket named exactly: `pdfs`.
2. **Execute Database Schemas & Migrations**:
   - Open the **SQL Editor** in Supabase.
   - Run the migration files inside the `backend/migrations/` directory in order:
     1. `001_create_documents_table.sql`
     2. `002_full_proposal_features.sql`
     3. `003_secure_rls_and_triggers.sql` (Creates automatic user profiles on authentication and updates document star counters).
     4. `004_fix_anon_rls_policies.sql` (Ensures safe, anonymous access permissions for guest users).

### Prerequisite 2: Gemini API key
- Register a free API key on [Google AI Studio](https://aistudio.google.com/).

### Prerequisite 3: Start the Backend Server
1. Navigate to the backend folder:
   ```bash
   cd backend
   ```
2. Set up your Python virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate       # On Linux/MacOS
   venv\Scripts\activate          # On Windows
   ```
3. Install version-pinned libraries:
   ```bash
   pip install -r requirements.txt
   ```
4. Configure local variables inside `backend/.env` (use `backend/.env.example` as a template):
   ```env
   GEMINI_API_KEY=your_gemini_api_key
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_KEY=your-anon-public-key
   ALLOWED_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
   ADMIN_EMAIL=your-admin-email@domain.com
   ```
5. Launch the backend development server:
   ```bash
   uvicorn main:app --reload
   ```
   *The backend will boot on: `http://127.0.0.1:8000`*

### Prerequisite 4: Launch the Frontend Client
- Open `frontend/index.html` inside VS Code using the **Live Server** extension (typically binds on `http://127.0.0.1:5500`) or host locally:
  ```bash
  cd frontend
  python -m http.server 5500
  ```

---

## 🧪 Running Unit Tests
Verify API endpoints, validations, and health states locally using `pytest`:
```bash
cd backend
pytest -v
```

---

## 🔒 Production Hardening & Security Measures
- **URL Parameter Sanitization**: Query parameter checking prevents host redirection attacks (blocks exfiltration via `?api=`).
- **Client Sanitization**: Removed all hardcoded admin identifiers from client-side JS; admin roles are checked securely on the server via `ADMIN_EMAIL` variables.
- **XSS Protections**: Auto-escapes document IDs dynamically inside inline template literals (`onclick` event handlers).
- **Row-Level Security (RLS)**: PostgreSQL tables are locked down at the database level. Students can only update or delete documents they own.
