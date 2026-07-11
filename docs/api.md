# Study Center API Reference

## Status

- `GET /`
- `GET /health`
- `GET /features`
- `GET /supabase/status`
- `GET /ai/status`

## Auth

- `POST /auth/signup`
- `POST /auth/login`
- `GET /profile`
- `PUT /profile`

## Documents

- `POST /upload-pdf`
- `GET /documents`
- `GET /documents/{document_id}`
- `PUT /documents/{document_id}/sharing`
- `POST /documents/{document_id}/private-link`
- `GET /shared/{share_token}`

## AI Study Modes

- `POST /documents/{document_id}/ai/summary`
- `POST /documents/{document_id}/ai/flashcards`
- `POST /documents/{document_id}/ai/quiz`
- `POST /documents/{document_id}/ai/qa`
- `POST /documents/{document_id}/ai/assignment`

Request body:

```json
{
  "language": "en",
  "question": "optional question",
  "assignment_question": "optional assignment prompt"
}
```

## Community

- `GET /feed`
- `POST /documents/{document_id}/star`
