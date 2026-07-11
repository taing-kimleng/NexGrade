# Study Center API

Backend for Study Center, an AI-powered collaborative study platform for university students.

The current implementation includes Supabase Auth, PDF upload, Supabase Storage, PDF text extraction, Gemini-ready study modes, public/private sharing, stars, student profiles, Khmer/English response selection, and a plain HTML/CSS/JavaScript frontend.

## Run Backend Locally

Create a virtual environment:

```bash
python -m venv venv
```

Activate it on Windows:

```bash
venv\Scripts\activate
```

Activate it on Mac/Linux:

```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

If you only need the new Phase 3 PDF dependency:

```bash
pip install pypdf
```

Create your environment file:

```bash
copy .env.example .env
```

On Mac/Linux:

```bash
cp .env.example .env
```

Add your Supabase project URL and anon key to `.env`:

```env
SUPABASE_URL=your_supabase_url_here
SUPABASE_KEY=your_supabase_anon_key_here
```

The Gemini key is still optional:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

## Supabase Setup

Create or verify a public Supabase Storage bucket named:

```text
pdfs
```

Create or update the database by running these migrations in Supabase SQL Editor:

```text
backend/migrations/001_create_documents_table.sql
backend/migrations/002_full_proposal_features.sql
```

The migrations create or update:

- `documents`
- `profiles`
- `ai_outputs`
- `document_stars`
- public feed fields
- private share tokens
- storage policies for bucket `pdfs`

## Gemini Setup

The app works without a Gemini key by using a local fallback study engine for demos.

For real AI generation, add this to `.env`:

```env
GEMINI_API_KEY=your_real_gemini_api_key
```

Run the API:

```bash
uvicorn main:app --reload
```

Open:

- http://127.0.0.1:8000
- http://127.0.0.1:8000/docs
- http://127.0.0.1:8000/supabase/status
- http://127.0.0.1:8000/documents
- http://127.0.0.1:8000/feed

## Test Full App

Open `frontend/index.html` in your browser.

Test:

- account signup/login
- PDF upload and extraction
- the PDF is uploaded to Supabase Storage bucket `pdfs`
- a row is inserted into the `documents` table
- summary, flashcards, quiz, Q&A, and assignment helper
- public/private sharing
- public feed
- stars
- profile editing

If upload fails with a permission error, check your Supabase Storage and database policies for anon insert/upload access.
