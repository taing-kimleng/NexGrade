import json
import re

from google import genai

from config import GEMINI_API_KEY


MODEL_NAME = "gemini-2.0-flash"


def is_gemini_ready():
    return bool(GEMINI_API_KEY) and not GEMINI_API_KEY.startswith("your_")


def _trim_text(text, limit=18000):
    if not text:
        return ""

    return text[:limit]


def _sentences(text, limit=8):
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [part.strip() for part in parts if part.strip()][:limit]


def _fallback_summary(text, language):
    sentences = _sentences(text, 8)
    if not sentences:
        return "No readable text was found in this document."

    heading = "Smart Summary" if language == "en" else "សេចក្តីសង្ខេប"
    bullets = "\n".join(f"- {sentence}" for sentence in sentences)
    return f"{heading}\n\n{bullets}"


def _fallback_flashcards(text):
    sentences = _sentences(text, 10)
    cards = []

    for index, sentence in enumerate(sentences[:8], start=1):
        cards.append(
            {
                "question": f"What is key point {index} from the document?",
                "answer": sentence,
            }
        )

    return json.dumps(cards, indent=2)


def _fallback_quiz(text):
    sentences = _sentences(text, 6)
    questions = []

    for index, sentence in enumerate(sentences[:5], start=1):
        questions.append(
            {
                "question": f"Which statement best matches key idea {index}?",
                "options": [sentence, "This idea is not discussed.", "The document says the opposite.", "Not enough information."],
                "answer": sentence,
            }
        )

    return json.dumps(questions, indent=2)


def _fallback_answer(text, question):
    sentences = _sentences(text, 12)
    if not question:
        return "Please enter a question."

    keywords = [word.lower() for word in re.findall(r"[A-Za-z0-9]+", question) if len(word) > 3]
    matches = [
        sentence
        for sentence in sentences
        if any(keyword in sentence.lower() for keyword in keywords)
    ]

    if not matches:
        matches = sentences[:3]

    return "Based on the uploaded document:\n\n" + "\n".join(f"- {match}" for match in matches)


def _fallback_assignment(text, assignment_question):
    relevant = _fallback_answer(text, assignment_question)
    return (
        "Assignment Helper\n\n"
        "Suggested answer structure:\n"
        "1. Introduce the topic and define the key terms.\n"
        "2. Use the document evidence below as supporting points.\n"
        "3. Add examples or class context.\n"
        "4. End with a short conclusion.\n\n"
        f"{relevant}"
    )


def _fallback_output(mode, text, language, question=None, assignment_question=None):
    if mode == "summary":
        return _fallback_summary(text, language)

    if mode == "flashcards":
        return _fallback_flashcards(text)

    if mode == "quiz":
        return _fallback_quiz(text)

    if mode == "qa":
        return _fallback_answer(text, question)

    if mode == "assignment":
        return _fallback_assignment(text, assignment_question)

    return "Unsupported study mode."


def build_prompt(mode, text, language="en", question=None, assignment_question=None):
    language_name = "Khmer" if language == "km" else "English"
    source_text = _trim_text(text)

    prompts = {
        "summary": f"Create a concise study summary in {language_name}. Include key points, definitions, formulas, and exam focus areas.",
        "flashcards": (
            f"Create 10 question-answer flashcards in {language_name}. "
            "Return ONLY a raw JSON array of objects, where each object has "
            "exactly two keys: 'question' and 'answer'. "
            "Do not include any markdown formatting like ```json, block quotes, or conversational text. "
            "Example format: [{\"question\": \"...\", \"answer\": \"...\"}]"
        ),
        "quiz": (
            f"Create 10 practice quiz questions in {language_name}. Mix multiple choice and true/false. "
            "Return ONLY a raw JSON array of objects, where each object has exactly "
            "three keys: 'question' (string), 'options' (array of 4 strings), and 'answer' "
            "(the exact string matching one of the options). "
            "Do not include any markdown formatting like ```json, block quotes, or conversational text. "
            "Example format: [{\"question\": \"...\", \"options\": [\"A\", \"B\", \"C\", \"D\"], \"answer\": \"A\"}]"
        ),
        "qa": f"Answer this student question in {language_name} using only the document: {question}",
        "assignment": f"Help structure an assignment answer in {language_name}. Assignment question: {assignment_question}",
    }

    instruction = prompts.get(mode, prompts["summary"])
    return f"{instruction}\n\nDocument text:\n{source_text}"


def generate_study_output(mode, text, language="en", question=None, assignment_question=None):
    if not is_gemini_ready():
        return {
            "provider": "local-fallback",
            "model": "fallback-study-engine",
            "content": _fallback_output(mode, text, language, question, assignment_question),
        }

    client = genai.Client(api_key=GEMINI_API_KEY)
    prompt = build_prompt(mode, text, language, question, assignment_question)
    response = client.models.generate_content(
        model=MODEL_NAME,
        contents=prompt,
    )

    return {
        "provider": "Google Gemini API",
        "model": MODEL_NAME,
        "content": response.text or "",
    }
