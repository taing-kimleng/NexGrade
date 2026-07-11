from io import BytesIO

from pypdf import PdfReader


def extract_pdf_text(file_bytes, filename):
    try:
        reader = PdfReader(BytesIO(file_bytes))
        pages = []

        for page in reader.pages:
            pages.append(page.extract_text() or "")

        extracted_text = "\n\n".join(text.strip() for text in pages if text.strip())

        return {
            "success": True,
            "filename": filename,
            "pages": len(reader.pages),
            "text": extracted_text,
        }
    except Exception:
        return {
            "success": False,
            "message": "The uploaded file could not be read as a valid PDF.",
        }
