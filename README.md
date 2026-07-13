# NexGrade — AI-Powered Collaborative Study Platform

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688.svg?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![Supabase](https://img.shields.io/badge/Database-Supabase-3ECF8E.svg?style=flat&logo=supabase)](https://supabase.com)
[![Google Gemini](https://img.shields.io/badge/AI-Google_Gemini-4285F4.svg?style=flat&logo=googlegemini)](https://aistudio.google.com/)
[![Deployed on Vercel](https://img.shields.io/badge/Frontend-Vercel-000000.svg?style=flat&logo=vercel)](https://nexgrade.online)
[![Deployed on Render](https://img.shields.io/badge/Backend-Render-46E3B7.svg?style=flat&logo=render)](https://nexgrade-api.onrender.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> 🌐 **Live at [nexgrade.online](https://nexgrade.online)**

NexGrade turns lecture PDFs into interactive study material. Upload a document, and the platform extracts the text and generates summaries, flashcards, quizzes, and a document-grounded Q&A assistant — in **English or Khmer**. Notes can stay private, be shared via a secure link, or be published to a public community feed for classmates to discover and star.

Built with a **premium Japanese minimalist aesthetic**, supporting dark/light themes, a Zen focus mode, and a built-in Pomodoro timer.

---

## Table of Contents

- [Live Deployment](#-live-deployment)
- [Key Features](#-key-features)
- [Technology Stack](#-technology-stack)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [Running Tests](#-running-tests)
- [API Reference](#-api-reference)
- [Security](#-security)
- [Known Limitations & Roadmap](#-known-limitations--roadmap)
- [License](#-license)

---

## 🌐 Live Deployment

| Service | URL |
|---|---|
| **Frontend** | https://nexgrade.online |
| **Backend API** | https://nexgrade-api.onrender.com |
| **API Docs (Swagger)** | https://nexgrade-api.onrender.com/docs |

---

## 🚀 Key Features

### 1. Smart PDF Extraction
- Upload text-based lecture notes and textbooks up to **100 MB**.
- Server-side text extraction using `pypdf`. (Scanned/image-only PDFs are not supported — no OCR step yet.)

### 2. Four Interactive AI Study Modes
Powered by a **Gemini model cascade** — the backend automatically tries the best available model and falls back to the next one on quota or availability errors, with a local rule-based engine as the final fallback so the app still works without an API key:

`gemini-2.5-flash → gemini-2.0-flash → gemini-flash-latest → gemini-2.0-flash-lite → gemini-2.5-flash-lite → local fallback`

| Mode | Description |
|---|---|
| 📋 **Smart Summary** | Structured breakdown covering key definitions, theories, relationships, and exam tips for the full document |
| 🗃️ **Flashcards** | Configurable deck size (6 / 12 / 18 / 24 cards), interactive flip-to-reveal cards for active recall |
| 📝 **Practice Quiz** | 10 multiple-choice questions testing comprehension, cause-effect reasoning, and concept application, with scoring |
| 💬 **Q&A Sandbox** | Document-grounded query engine — answers from the uploaded document first, then supplements with general knowledge |

### 3. Bilingual AI Output
- Every study mode can generate responses in **English or Khmer (ភាសាខ្មែរ)**, selectable at upload time and per-request.

### 4. Collaborative Community Feed
- Toggle document visibility: **Private**, **Public Feed**, or **Link Only**.
- Subject tag and course code filtering.
- Public profiles showing contributions and stars received.
- Tokenised private-share links for studying with friends.

### 5. User Accounts & Authentication
- Email/password registration and login via **Supabase Auth**.
- Persistent sessions using JWT tokens stored in `localStorage`.
- Guest mode for unauthenticated browsing.
- Admin role enforcement via a server-side `ADMIN_EMAIL` check (never client-side).

---

## 🛠️ Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Backend** | Python 3.11 + FastAPI | Async REST API |
| **AI Layer** | Google Gemini API (5-model cascade + local fallback) | Summaries, flashcards, quizzes, Q&A |
| **Database & Auth** | Supabase PostgreSQL + Supabase Auth | User accounts, documents, stars, Row-Level Security |
| **Storage** | Supabase Storage Buckets | PDF binary file uploads |
| **Frontend** | Vanilla HTML5 / CSS3 / JavaScript | Responsive single-page application (SPA), no build step |
| **Frontend Hosting** | Vercel | Auto-deploy from GitHub `main` branch |
| **Backend Hosting** | Render | Auto-deploy from GitHub `main` branch |
| **Custom Domain** | nexgrade.online (Namecheap) | Production domain for frontend & API |

---

## 📂 Project Structure

```text
study-center/
├── backend/
│   ├── migrations/            # Supabase PostgreSQL schema and RLS policies (run in order)
│   ├── services/
│   │   ├── ai_service.py      # Gemini model cascade + local fallback study engines
│   │   └── pdf_service.py     # pypdf text extraction
│   ├── config.py              # Environment configuration (CORS, Supabase, admin email)
│   ├── main.py                # FastAPI route definitions and middleware
│   ├── requirements.txt       # Version-pinned Python dependencies
│   ├── test_main.py           # Pytest suite (5 tests)
│   ├── .env.example           # Template for local environment variables
│   └── Procfile                # Render process definition
├── frontend/
│   ├── index.html             # SPA markup
│   ├── style.css              # Themes, layout, animations
│   └── app.js                 # Routing, API bindings, local caching
├── docs/
│   ├── api.md                 # Endpoint reference
│   ├── architecture.md        # System design and data flow
│   └── user_manual.md         # End-user walkthrough
└── Procfile                    # Root process definition (deployment)
```

---

## ⚡ Getting Started

### Prerequisites
- Python 3.11+
- A free [Supabase](https://supabase.com) project
- A free [Google AI Studio](https://aistudio.google.com/) API key (optional — the app runs on a local fallback without one)

### 1. Supabase Configuration
1. **Storage bucket** — in the Supabase dashboard, go to **Storage** and create a public bucket named `pdfs`.
2. **Database migrations** — in **SQL Editor**, run the files in `backend/migrations/` **in order**:
   1. `001_create_documents_table.sql`
   2. `002_full_proposal_features.sql`
   3. `003_secure_rls_and_triggers.sql`
   4. `004_fix_anon_rls_policies.sql`

### 2. Backend Setup
```bash
cd backend
python -m venv venv

# Activate the virtual environment
venv\Scripts\activate        # Windows
source venv/bin/activate     # macOS/Linux

pip install -r requirements.txt
```

Copy the example environment file and fill in your values:
```bash
copy .env.example .env       # Windows
cp .env.example .env         # macOS/Linux
```

```env
GEMINI_API_KEY=your_gemini_api_key       # optional — local fallback used if omitted
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_KEY=your-anon-public-key
ALLOWED_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
ADMIN_EMAIL=your-admin-email@domain.com
```

Start the API:
```bash
uvicorn main:app --reload
# API:     http://127.0.0.1:8000
# Swagger: http://127.0.0.1:8000/docs
```

### 3. Frontend Setup
Open `frontend/index.html` with VS Code's **Live Server** extension (binds to `http://127.0.0.1:5500`), or serve it directly:
```bash
cd frontend
python -m http.server 5500
```

### 4. Try It Out
- Sign up, or continue in guest mode.
- Upload a text-based lecture PDF.
- Pick a language (English or Khmer) and generate a summary, flashcards, a quiz, or ask a question.
- Set visibility to **Public Feed** to share it, or generate a **private link**.

---

## 🧪 Running Tests

```bash
cd backend
pytest -v
```

Expected: **5 passed**, covering the root, health check, features, AI status, and Supabase status endpoints.

---

## 📖 API Reference

Full endpoint documentation lives in [`docs/api.md`](docs/api.md), and interactive Swagger docs are available at `/docs` on any running instance. Main route groups:

| Prefix | Purpose |
|---|---|
| `/auth/*` | Signup, login, token verification |
| `/upload-pdf` | PDF upload and text extraction |
| `/documents/*` | Document library, AI generation, sharing, starring |
| `/feed` | Public community feed |
| `/profile` | Student profile management |
| `/ai/status`, `/supabase/status` | Service readiness checks |

See also [`docs/architecture.md`](docs/architecture.md) for the full data flow and database schema.

---

## 🔒 Security

- **CORS whitelisting** — only approved origins (`nexgrade.online`, Vercel preview URLs, localhost) are allowed.
- **URL parameter sanitisation** — the `?api=` query parameter is validated against a trusted hostname allowlist before use.
- **XSS protection** — dynamic document IDs and user content are HTML-escaped before rendering.
- **Row-Level Security (RLS)** — Supabase PostgreSQL policies ensure students can only modify their own documents.
- **Server-side admin check** — admin privileges are validated via the `ADMIN_EMAIL` environment variable, never trusted from the client.
- **JWT validation** — protected endpoints validate Bearer tokens via `supabase.auth.get_user()`.

---

## 🗺️ Known Limitations & Roadmap

- Scanned/image-only PDFs aren't supported — there's no OCR step yet.
- AI generation quality depends on Gemini API availability; the local fallback engine is intentionally simpler and meant for demos without a configured key.

Planned / potential improvements:
- OCR support for scanned lecture slides.
- Additional output languages beyond English and Khmer.
- Spaced-repetition scheduling for flashcards.

---

## 📄 License

MIT © 2026 NexGrade — Final Year Project. See [`LICENSE`](LICENSE) for the full text.
