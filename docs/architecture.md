# Study Center Architecture

## Layers

- Frontend: plain HTML, CSS, JavaScript single-page app.
- Backend: FastAPI REST API.
- Database: Supabase PostgreSQL.
- Storage: Supabase Storage bucket `pdfs`.
- Auth: Supabase Auth.
- AI: Google Gemini API when configured, local fallback when missing.

## Core Flow

1. Student signs up or continues in demo mode.
2. Student uploads a text-based PDF up to 10MB.
3. Backend stores the PDF in Supabase Storage.
4. Backend extracts text with `pypdf`.
5. Backend stores metadata and extracted text in `documents`.
6. Student selects a document and generates study outputs.
7. Backend stores AI results in `ai_outputs`.
8. Student can share publicly, create a private link, or star public documents.

## Main Tables

- `documents`: uploaded PDFs, extracted text, visibility, tags, share tokens, stars.
- `profiles`: student profile information.
- `ai_outputs`: summaries, flashcards, quizzes, Q&A answers, assignment helper outputs.
- `document_stars`: star/upvote records.

## Main API Areas

- `/auth/*`: signup/login.
- `/upload-pdf`: PDF upload and extraction.
- `/documents/*`: dashboard, details, AI generation, sharing.
- `/feed`: public community feed.
- `/profile`: student profile.
- `/supabase/status` and `/ai/status`: readiness checks.
