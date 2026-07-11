# Study Center User Manual

## Run Locally

1. Start the backend:

```powershell
cd C:\Users\kimle\Documents\study-center\backend
venv\Scripts\activate
uvicorn main:app --reload
```

2. Open:

```text
C:\Users\kimle\Documents\study-center\frontend\index.html
```

## Basic Usage

1. Create an account or use guest demo mode.
2. Upload a text-based lecture PDF.
3. Select the uploaded document in Document Library.
4. Choose English or Khmer response language.
5. Generate Summary, Flashcards, Quiz, Q&A, or Assignment Helper output.
6. Set the document visibility to Public Feed if you want classmates to discover it.
7. Create a private link for direct sharing.
8. Star useful public documents from the Public Feed.

## Notes

- Scanned image PDFs are outside project scope because OCR is not included.
- Real Gemini output requires `GEMINI_API_KEY` in the backend `.env`.
- Without a Gemini key, the app uses a local fallback study engine for demos.
