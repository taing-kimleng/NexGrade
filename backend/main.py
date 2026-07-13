from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, File, Form, Header, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from config import ALLOWED_ORIGINS, ADMIN_EMAIL
from services.ai_service import MODEL_CASCADE, generate_study_output, is_gemini_ready
from services.pdf_service import extract_pdf_text
from supabase_client import get_supabase


app = FastAPI(title="NexGrade API")
MAX_PDF_SIZE = 100 * 1024 * 1024
VALID_AI_MODES = {"summary", "flashcards", "quiz", "qa"}

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


class SignupRequest(BaseModel):
    email: str
    password: str
    full_name: str
    university: str | None = None
    major: str | None = None


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileRequest(BaseModel):
    full_name: str | None = None
    university: str | None = None
    major: str | None = None
    bio: str | None = None


class AIRequest(BaseModel):
    language: str = "en"
    question: str | None = None
    flashcard_count: int | None = 12


class TokenRequest(BaseModel):
    token: str


class ShareRequest(BaseModel):
    visibility: str = "private"
    subject_tag: str | None = None
    course_code: str | None = None


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def friendly_supabase_error(error):
    error_text = str(error)

    if "public.documents" in error_text or "schema cache" in error_text:
        return "The documents table is missing. Please run backend/migrations/001_create_documents_table.sql and 002_full_proposal_features.sql in Supabase."

    if "public.profiles" in error_text or "public.ai_outputs" in error_text or "public.document_stars" in error_text:
        return "Some proposal tables are missing. Please run backend/migrations/002_full_proposal_features.sql in Supabase."

    if "Bucket not found" in error_text or "bucket" in error_text.lower():
        return "The Supabase Storage bucket 'pdfs' is missing or not accessible. Please create the bucket and check storage policies."

    if "row-level security" in error_text.lower() or "violates row-level security" in error_text.lower():
        return "Supabase permissions blocked this request. Please check database or storage policies for anon access."

    if "timed out" in error_text.lower():
        return "Supabase request timed out. Check your internet connection, Supabase project status, and table policies."

    return str(error)


def get_token(authorization):
    if not authorization:
        return None

    if authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()

    return authorization.strip()


def get_user_id_from_token(authorization):
    token = get_token(authorization)

    if not token:
        return None

    try:
        supabase = get_supabase()
        if not supabase:
            return None
        # Call supabase.auth.get_user(token) which validates signature and details server-side
        response = supabase.auth.get_user(token)
        if response and response.user:
            return response.user.id
    except Exception:
        pass
    return None


def error_response(message: str, status_code: int = status.HTTP_400_BAD_REQUEST):
    return JSONResponse(
        status_code=status_code,
        content={"success": False, "message": message}
    )


def get_supabase_or_error():
    supabase = get_supabase()

    if supabase is None:
        return None, error_response(
            "Supabase credentials are missing. Please check your .env file.",
            status.HTTP_500_INTERNAL_SERVER_ERROR
        )

    return supabase, None





@app.get("/")
def read_root():
    return {
        "message": "NexGrade API is running",
        "status": "success",
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
    }


@app.get("/features")
def get_features():
    return [
        "PDF Upload",
        "Smart Summary",
        "Flashcard Generator",
        "Quiz Generator",
        "Ask Anything Q&A",
        "Public Feed",
        "Private Link Sharing",
        "Star System",
        "Student Profiles",
        "Khmer and English AI Responses",
    ]


@app.get("/ai/status")
def get_ai_status():
    return {
        "ai_provider": "Google Gemini API",
        "model": MODEL_CASCADE[0],
        "model_cascade": MODEL_CASCADE,
        "status": "Gemini active" if is_gemini_ready() else "Gemini key missing. Local fallback study engine is active for demos.",
    }


@app.get("/supabase/status")
def get_supabase_status():
    try:
        supabase = get_supabase()

        if supabase is None:
            return {
                "connected": False,
                "message": "Supabase credentials are missing. Please check your .env file.",
            }

        return {
            "connected": True,
            "message": "Supabase connection is ready",
            "database": "PostgreSQL",
            "auth": "Supabase Auth",
            "storage": "Supabase Storage",
        }
    except Exception:
        return {
            "connected": False,
            "message": "Supabase connection failed",
        }


@app.post("/auth/signup")
def signup(payload: SignupRequest):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        response = supabase.auth.sign_up(
            {
                "email": payload.email,
                "password": payload.password,
                "options": {
                    "data": {
                        "full_name": payload.full_name,
                        "university": payload.university or "",
                        "major": payload.major or "",
                    },
                    "email_redirect_to": "https://nexgrade-eta.vercel.app/",
                },
            }
        )

        user = response.user
        
        # Profile is automatically created by PostgreSQL trigger on auth.users insert.
        # We perform an upsert here only as a fallback if the trigger was not deployed.
        if user:
            try:
                supabase.table("profiles").upsert(
                    {
                        "id": user.id,
                        "full_name": payload.full_name,
                        "university": payload.university,
                        "major": payload.major,
                    }
                ).execute()
            except Exception:
                pass

        return {
            "success": True,
            "message": "Account created! Please check your email and click the confirmation link to activate your account.",
            "user": {"id": user.id, "email": user.email} if user else None,
        }
    except Exception as error:
        return error_response(f"Signup failed. {friendly_supabase_error(error)}")


@app.post("/auth/login")
def login(payload: LoginRequest):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        response = supabase.auth.sign_in_with_password(
            {
                "email": payload.email,
                "password": payload.password,
            }
        )

        full_name = ""
        try:
            profile_res = supabase.table("profiles").select("full_name").eq("id", response.user.id).limit(1).execute()
            if profile_res.data:
                full_name = profile_res.data[0].get("full_name") or ""
        except Exception:
            pass

        if not full_name:
            try:
                full_name = (response.user.user_metadata or {}).get("full_name") or ""
            except Exception:
                pass

        user_email = response.user.email or ""
        is_admin = user_email.lower() == ADMIN_EMAIL.lower()

        return {
            "success": True,
            "message": "Login successful",
            "access_token": response.session.access_token,
            "user": {
                "id": response.user.id,
                "email": response.user.email,
                "full_name": full_name,
                "is_admin": is_admin,
            },
        }
    except Exception as error:
        return error_response(f"Login failed. {friendly_supabase_error(error)}", status.HTTP_401_UNAUTHORIZED)


@app.post("/auth/verify-token")
def verify_token(payload: TokenRequest):
    """Validates a Supabase access_token (e.g., from email confirmation) and returns the user."""
    try:
        supabase, error = get_supabase_or_error()
        if error:
            return error

        response = supabase.auth.get_user(payload.token)
        if not response or not response.user:
            return error_response("Invalid or expired token.", status.HTTP_401_UNAUTHORIZED)

        user = response.user
        full_name = ""
        try:
            profile_res = supabase.table("profiles").select("full_name").eq("id", user.id).limit(1).execute()
            if profile_res.data:
                full_name = profile_res.data[0].get("full_name") or ""
        except Exception:
            pass

        if not full_name:
            full_name = (user.user_metadata or {}).get("full_name") or ""

        is_admin = (user.email or "").lower() == ADMIN_EMAIL.lower()

        return {
            "success": True,
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": full_name,
                "is_admin": is_admin,
            },
        }
    except Exception as error:
        return error_response(f"Token verification failed. {friendly_supabase_error(error)}", status.HTTP_401_UNAUTHORIZED)


@app.get("/profile")
def get_profile(authorization: str | None = Header(default=None)):
    try:
        user_id = get_user_id_from_token(authorization)

        if not user_id:
            return error_response("Please log in first.", status.HTTP_401_UNAUTHORIZED)

        supabase, error = get_supabase_or_error()

        if error:
            return error

        response = supabase.table("profiles").select("*").eq("id", user_id).limit(1).execute()
        profile = response.data[0] if response.data else None

        return {
            "success": True,
            "profile": profile,
        }
    except Exception as error:
        return error_response(f"Could not load profile. {friendly_supabase_error(error)}")


@app.put("/profile")
def update_profile(payload: ProfileRequest, authorization: str | None = Header(default=None)):
    try:
        user_id = get_user_id_from_token(authorization)

        if not user_id:
            return error_response("Please log in first.", status.HTTP_401_UNAUTHORIZED)

        supabase, error = get_supabase_or_error()

        if error:
            return error

        profile = payload.model_dump(exclude_none=True)
        profile["id"] = user_id
        response = supabase.table("profiles").upsert(profile).execute()

        return {
            "success": True,
            "profile": response.data[0] if response.data else profile,
        }
    except Exception as error:
        return error_response(f"Could not update profile. {friendly_supabase_error(error)}")


@app.post("/upload-pdf")
async def upload_pdf(
    file: UploadFile = File(...),
    subject_tag: str | None = Form(default=None),
    course_code: str | None = Form(default=None),
    visibility: str = Form(default="private"),
    language: str = Form(default="en"),
    authorization: str | None = Header(default=None),
    x_client_id: str | None = Header(default=None),
):
    try:
        if not file.filename:
            return error_response("Please choose a PDF file to upload.")

        filename = Path(file.filename).name

        if not filename.lower().endswith(".pdf"):
            return error_response("Only PDF files are allowed.")

        file_bytes = await file.read()

        if len(file_bytes) > MAX_PDF_SIZE:
            return error_response("PDF file is too large. Please upload a file smaller than 100MB.")

        if not file_bytes:
            return error_response("The uploaded PDF is empty.")

        supabase, error = get_supabase_or_error()

        if error:
            return error

        pdf_result = extract_pdf_text(file_bytes, filename)

        if not pdf_result["success"]:
            return error_response(pdf_result["message"])

        storage_path = f"lecture-notes/{uuid4()}-{filename}"

        supabase.storage.from_("pdfs").upload(
            storage_path,
            file_bytes,
            file_options={
                "content-type": "application/pdf",
            },
        )

        file_url = supabase.storage.from_("pdfs").get_public_url(storage_path)
        user_id = get_user_id_from_token(authorization)
        client_id = x_client_id or "anonymous-local-demo"

        insert_response = (
            supabase.table("documents")
            .insert(
                {
                    "title": filename,
                    "file_url": file_url,
                    "extracted_text": pdf_result["text"],
                    "visibility": visibility if visibility in {"private", "public"} else "private",
                    "created_at": now_iso(),
                    "updated_at": now_iso(),
                    "owner_id": user_id,
                    "client_id": None if user_id else client_id,
                    "subject_tag": subject_tag,
                    "course_code": course_code,
                    "language": language if language in {"en", "km"} else "en",
                    "star_count": 0,
                }
            )
            .execute()
        )

        document = insert_response.data[0] if insert_response.data else {}

        return {
            "success": True,
            "document_id": document.get("id"),
            "filename": filename,
            "pages": pdf_result["pages"],
            "characters": len(pdf_result["text"]),
            "file_url": file_url,
        }
    except Exception as error:
        return error_response(f"PDF upload failed. {friendly_supabase_error(error)}")


@app.get("/documents")
def get_documents(
    authorization: str | None = Header(default=None),
    x_client_id: str | None = Header(default=None),
):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        user_id = get_user_id_from_token(authorization)
        client_id = x_client_id or "anonymous-local-demo"

        # Fetch stars to calculate is_starred
        if user_id:
            stars_res = supabase.table("document_stars").select("document_id").eq("user_id", user_id).execute()
        else:
            stars_res = supabase.table("document_stars").select("document_id").eq("client_id", client_id).execute()

        starred_ids = {item["document_id"] for item in (stars_res.data or [])}

        query = supabase.table("documents").select("*")

        # Guest isolation: guests only see their client_id files; users see their own
        if user_id:
            query = query.eq("owner_id", user_id)
        else:
            query = query.is_("owner_id", "null").eq("client_id", client_id)

        response = query.order("created_at", desc=True).execute()
        
        docs = response.data or []
        for doc in docs:
            doc["is_starred"] = doc.get("id") in starred_ids

        return {
            "success": True,
            "documents": docs,
        }
    except Exception as error:
        return error_response(f"Could not load documents. {friendly_supabase_error(error)}")


@app.get("/documents/{document_id}")
def get_document(document_id: str, authorization: str | None = Header(default=None)):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        user_id = get_user_id_from_token(authorization)

        response = (
            supabase.table("documents")
            .select("*")
            .eq("id", document_id)
            .limit(1)
            .execute()
        )

        if not response.data:
            return error_response("Document not found.", status.HTTP_404_NOT_FOUND)

        doc = response.data[0]

        # Verify access permissions: private document only accessible by owner (unless shared via token)
        if doc.get("visibility") == "private" and doc.get("owner_id") != user_id and doc.get("share_token") is None:
            return error_response("Access denied. This document is private.", status.HTTP_403_FORBIDDEN)

        try:
            outputs = (
                supabase.table("ai_outputs")
                .select("*")
                .eq("document_id", document_id)
                .order("created_at", desc=True)
                .execute()
            )
            ai_outputs = outputs.data or []
        except Exception:
            ai_outputs = []

        return {
            "success": True,
            "document": doc,
            "ai_outputs": ai_outputs,
        }
    except Exception as error:
        return error_response(f"Could not load document. {friendly_supabase_error(error)}")


@app.post("/documents/{document_id}/ai/{mode}")
def generate_ai_output(document_id: str, mode: str, payload: AIRequest, authorization: str | None = Header(default=None)):
    try:
        if mode not in VALID_AI_MODES:
            return error_response("Unsupported AI study mode.")

        supabase, error = get_supabase_or_error()

        if error:
            return error

        doc_response = (
            supabase.table("documents")
            .select("id,title,extracted_text,visibility,owner_id,share_token")
            .eq("id", document_id)
            .limit(1)
            .execute()
        )

        if not doc_response.data:
            return error_response("Document not found.", status.HTTP_404_NOT_FOUND)

        doc = doc_response.data[0]
        user_id = get_user_id_from_token(authorization)

        # Check access permission
        if doc.get("visibility") == "private" and doc.get("owner_id") != user_id and doc.get("share_token") is None:
            return error_response("Access denied. This document is private.", status.HTTP_403_FORBIDDEN)

        text = doc.get("extracted_text") or ""

        if not text.strip():
            return error_response("This document has no extracted text to analyze.")

        ai_result = generate_study_output(
            mode=mode,
            text=text,
            language=payload.language,
            question=payload.question,
            flashcard_count=payload.flashcard_count,
        )

        save_response = (
            supabase.table("ai_outputs")
            .insert(
                {
                    "document_id": document_id,
                    "mode": mode,
                    "prompt": payload.question,
                    "output_text": ai_result["content"],
                    "provider": ai_result["provider"],
                    "model": ai_result["model"],
                    "language": payload.language,
                    "created_at": now_iso(),
                }
            )
            .execute()
        )

        return {
            "success": True,
            "mode": mode,
            "provider": ai_result["provider"],
            "model": ai_result["model"],
            "output": ai_result["content"],
            "saved": save_response.data[0] if save_response.data else None,
        }
    except Exception as error:
        return error_response(f"AI generation failed. {friendly_supabase_error(error)}")


@app.put("/documents/{document_id}/sharing")
def update_document_sharing(document_id: str, payload: ShareRequest, authorization: str | None = Header(default=None)):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        user_id = get_user_id_from_token(authorization)
        doc_check = supabase.table("documents").select("owner_id").eq("id", document_id).limit(1).execute()
        if not doc_check.data:
            return error_response("Document not found.", status.HTTP_404_NOT_FOUND)
        if doc_check.data[0].get("owner_id") != user_id:
            return error_response("Only the document owner can update sharing settings.", status.HTTP_403_FORBIDDEN)

        update_data = {
            "visibility": payload.visibility if payload.visibility in {"private", "public"} else "private",
            "subject_tag": payload.subject_tag,
            "course_code": payload.course_code,
            "updated_at": now_iso(),
        }

        response = (
            supabase.table("documents")
            .update(update_data)
            .eq("id", document_id)
            .execute()
        )

        return {
            "success": True,
            "document": response.data[0] if response.data else update_data,
        }
    except Exception as error:
        return error_response(f"Could not update sharing settings. {friendly_supabase_error(error)}")


@app.post("/documents/{document_id}/private-link")
def create_private_link(document_id: str, authorization: str | None = Header(default=None)):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        user_id = get_user_id_from_token(authorization)
        doc_check = supabase.table("documents").select("owner_id").eq("id", document_id).limit(1).execute()
        if not doc_check.data:
            return error_response("Document not found.", status.HTTP_404_NOT_FOUND)
        if doc_check.data[0].get("owner_id") != user_id:
            return error_response("Only the document owner can create private share links.", status.HTTP_403_FORBIDDEN)

        token = uuid4().hex
        response = (
            supabase.table("documents")
            .update(
                {
                    "share_token": token,
                    "updated_at": now_iso(),
                }
            )
            .eq("id", document_id)
            .execute()
        )

        if not response.data:
            return error_response("Document not found.", status.HTTP_404_NOT_FOUND)

        return {
            "success": True,
            "share_token": token,
            "share_path": f"#shared={token}",
        }
    except Exception as error:
        return error_response(f"Could not create private link. {friendly_supabase_error(error)}")


@app.get("/shared/{share_token}")
def get_shared_document(share_token: str):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        response = (
            supabase.table("documents")
            .select("*")
            .eq("share_token", share_token)
            .limit(1)
            .execute()
        )

        if not response.data:
            return error_response("Shared document not found.", status.HTTP_404_NOT_FOUND)

        return {
            "success": True,
            "document": response.data[0],
        }
    except Exception as error:
        return error_response(f"Could not load shared document. {friendly_supabase_error(error)}")


@app.get("/feed")
def get_public_feed(
    subject: str | None = None,
    course: str | None = None,
    authorization: str | None = Header(default=None),
    x_client_id: str | None = Header(default=None),
):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        user_id = get_user_id_from_token(authorization)
        client_id = x_client_id or "anonymous-local-demo"

        # Fetch stars to check is_starred
        if user_id:
            stars_res = supabase.table("document_stars").select("document_id").eq("user_id", user_id).execute()
        else:
            stars_res = supabase.table("document_stars").select("document_id").eq("client_id", client_id).execute()

        starred_ids = {item["document_id"] for item in (stars_res.data or [])}

        # Relational select joins public profile for full name and university
        query = (
            supabase.table("documents")
            .select("*, profiles(full_name, university)")
            .eq("visibility", "public")
        )

        if subject:
            query = query.ilike("subject_tag", f"%{subject}%")

        if course:
            query = query.ilike("course_code", f"%{course}%")

        response = query.order("star_count", desc=True).order("created_at", desc=True).execute()

        items = response.data or []
        for item in items:
            item["is_starred"] = item.get("id") in starred_ids

        return {
            "success": True,
            "items": items,
        }
    except Exception as error:
        return error_response(f"Could not load public feed. {friendly_supabase_error(error)}")


@app.post("/documents/{document_id}/star")
def star_document(
    document_id: str,
    authorization: str | None = Header(default=None),
    x_client_id: str | None = Header(default=None),
):
    try:
        supabase, error = get_supabase_or_error()

        if error:
            return error

        user_id = get_user_id_from_token(authorization)
        client_id = x_client_id or "anonymous-local-demo"

        existing_query = supabase.table("document_stars").select("id").eq("document_id", document_id)

        if user_id:
            existing_query = existing_query.eq("user_id", user_id)
        else:
            existing_query = existing_query.eq("client_id", client_id)

        existing = existing_query.limit(1).execute()

        if existing.data:
            supabase.table("document_stars").delete().eq("id", existing.data[0]["id"]).execute()
            action = "removed"
        else:
            actor = {
                "document_id": document_id, 
                "user_id": user_id, 
                "client_id": None if user_id else client_id
            }
            supabase.table("document_stars").insert(actor).execute()
            action = "added"

        # Read the updated star count. The star count field is updated automatically by database trigger!
        doc_response = supabase.table("documents").select("star_count").eq("id", document_id).limit(1).execute()
        star_count = doc_response.data[0].get("star_count", 0) if doc_response.data else 0

        return {
            "success": True,
            "action": action,
            "star_count": star_count,
        }
    except Exception as error:
        return error_response(f"Could not update star. {friendly_supabase_error(error)}")
