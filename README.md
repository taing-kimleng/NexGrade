# NexGrade — AI-Powered Collaborative Study Platform

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![Supabase](https://img.shields.io/badge/Database-Supabase-3ECF8E.svg?style=flat&logo=supabase)](https://supabase.com)
[![Google Gemini](https://img.shields.io/badge/AI-Google_Gemini-4285F4.svg?style=flat&logo=googlegemini)](https://aistudio.google.com/)
[![Deployed on Vercel](https://img.shields.io/badge/Frontend-Vercel-000000.svg?style=flat&logo=vercel)](https://nexgrade.online)
[![Deployed on Render](https://img.shields.io/badge/Backend-Render-46E3B7.svg?style=flat&logo=render)](https://nexgrade-api.onrender.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> 🌐 **Live at [nexgrade.online](https://nexgrade.online)**

An advanced web application built for university students to streamline PDF lecture extraction, generate interactive study tools, and share notes via a public community feed or secure private access links.

Designed with a **premium Japanese minimalist aesthetic** supporting both dark and light modes, Zen mode toggles, and Pomodoro focus timers.

---

## 🌐 Deployment

| Service | URL |
|---|---|
| **Frontend** | https://nexgrade.online |
| **Backend API** | https://nexgrade-api.onrender.com |
| **API Docs** | https://nexgrade-api.onrender.com/docs |

---

## 📂 Project Architecture & Directory Map

```text
study-center/
├── backend/                  # FastAPI Python REST API
│   ├── migrations/           # Supabase PostgreSQL schema and RLS policies
│   ├── services/             # Core logic layers
│   │   ├── ai_service.py     # Gemini model cascade & local fallback study engines
│   │   └── pdf_service.py    # PyPDF text extraction
│   ├── config.py             # Environment configurations (CORS, Admin keys)
│   ├── main.py               # REST route entry points and middleware
│   ├── requirements.txt      # Version-pinned Python dependencies
│   ├── test_main.py          # Backend Pytest suite (5 tests)
│   └── Procfile              # Production server start configuration
├── frontend/                 # Client SPA Application
│   ├── index.html            # Core mobile-responsive SPA markup
│   ├── style.css             # Layouts, themes, animations, micro-interactions
│   └── app.js                # Router guards, local storage cache, API bindings
└── README.md                 # Project documentation
```

---

## 🚀 Key Features

### 1. Smart PDF Extraction
- Upload text-based lecture notes and PDF textbooks up to **100 MB**.
- Processes documents server-side using `PyPDF` for secure structured text extraction.

### 2. Four Interactive AI Study Modes
Powered by a **Gemini model cascade** — automatically tries the best available model (gemini-2.5-flash → gemini-2.0-flash → gemini-flash-latest → lite variants), falling back to a local engine only if all models are unavailable.

| Mode | Description |
|---|---|
| 📋 **Smart Summary** | Claude-style structured layouts: key definitions, theories, relationships, and exam tips covering the full document |
| 🗃️ **Flashcards** | Customisable deck size (6 / 12 / 18 / 24 cards). Interactive flippable cards for active recall drilling |
| 📝 **Practice Quiz** | 10 comprehensive multiple-choice questions testing comprehension, cause-effect, and concept application with scoring |
| 💬 **Q&A Sandbox** | Document-grounded query engine that answers from the document first, then supplements with general knowledge |

### 3. Collaborative Community Feed
- Toggle document visibility: **Private**, **Public Feed**, or **Link Only**.
- Subject tag and course code filtering.
- Public profiles displaying contributions and stars received.
- Tokenised private sharing links for studying with friends.

### 4. User Accounts & Authentication
- Email/password registration and login via **Supabase Auth**.
- Persistent sessions with JWT tokens stored in `localStorage`.
- Guest mode for unauthenticated browsing.
- Admin role enforcement via server-side `ADMIN_EMAIL` check.

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Backend** | Python 3.11 + FastAPI | Async REST API |
| **AI Layer** | Google Gemini API (cascade: 2.5-flash → 2.0-flash → flash-latest → lite) | Summaries, flashcards, quizzes, Q&A |
| **Database & Auth** | Supabase PostgreSQL + Supabase Auth | User accounts, documents, stars, RLS |
| **Storage** | Supabase Storage Buckets | PDF binary file uploads |
| **Frontend** | Vanilla HTML5 / CSS3 / JavaScript | Responsive single-page application (SPA) |
| **Frontend Hosting** | Vercel | Auto-deploy from GitHub `main` branch |
| **Backend Hosting** | Render | Auto-deploy from GitHub `main` branch |
| **Custom Domain** | nexgrade.online (Namecheap) | Production domain for frontend & API |

---

## ⚡ Local Development Setup

### Step 1 — Supabase Configuration
1. **Create Storage Bucket**: In the Supabase dashboard → **Storage** → create a public bucket named `pdfs`.
2. **Run Database Migrations**: In Supabase → **SQL Editor**, run the files inside `backend/migrations/` in order:
   1. `001_create_documents_table.sql`
   2. `002_full_proposal_features.sql`
   3. `003_secure_rls_and_triggers.sql`
   4. `004_fix_anon_rls_policies.sql`

### Step 2 — Gemini API Key
- Get a free key at [Google AI Studio](https://aistudio.google.com/).

### Step 3 — Backend Server
```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS/Linux
pip install -r requirements.txt
```

Create `backend/.env`:
```env
GEMINI_API_KEY=your_gemini_api_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-anon-public-key
ALLOWED_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
ADMIN_EMAIL=your-admin-email@domain.com
```

Start the server:
```bash
uvicorn main:app --reload
# API available at http://127.0.0.1:8000
# Swagger docs at http://127.0.0.1:8000/docs
```

### Step 4 — Frontend
Open `frontend/index.html` with **VS Code Live Server** (binds on `http://127.0.0.1:5500`), or:
```bash
cd frontend
python -m http.server 5500
```

---

## 🧪 Running Tests

```bash
cd backend
pytest -v
```

Expected output: **5 passed** covering root, health, features, AI status, and Supabase status endpoints.

---

## 🔒 Security

- **CORS Whitelisting**: Only approved origins (`nexgrade.online`, Vercel preview URLs, localhost) are allowed.
- **URL Parameter Sanitisation**: `?api=` query parameter is validated against a trusted hostname list before storage.
- **XSS Protection**: All dynamic document IDs and user content are HTML-escaped before rendering.
- **Row-Level Security (RLS)**: Supabase PostgreSQL tables enforce ownership — students can only modify their own documents.
- **Server-Side Admin Check**: Admin privileges are validated server-side via `ADMIN_EMAIL` env var, never client-side.
- **JWT Validation**: All protected endpoints validate Bearer tokens via `supabase.auth.get_user()`.

---

## 📄 License

MIT © 2026 NexGrade — Final Year Project
