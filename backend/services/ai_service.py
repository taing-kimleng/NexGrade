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


def _extract_definitions(text):
    if not text:
        return []
    lines = text.split("\n")
    defs = []
    for line in lines:
        line = line.strip()
        if len(line) < 15:
            continue
        # Match term: description or term - description
        match = re.match(r"^([^:\-\n\t]{3,40})\s*[:\-]\s*(.+)$", line)
        if match:
            term = match.group(1).strip()
            desc = match.group(2).strip()
            # Exclude full sentences starting with common verbs/articles to focus on noun terms
            words = term.split()
            if len(words) <= 6 and not any(w in term.lower() for w in ["is", "are", "the", "were", "was", "how"]):
                defs.append((term, desc))
    return defs


def _sentences(text, limit=12):
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [part.strip() for part in parts if len(part.strip()) > 15][:limit]


def _fallback_summary(text, language):
    defs = _extract_definitions(text)
    heading = "Smart Summary" if language == "en" else "សេចក្តីសង្ខេប"
    summary_parts = []
    
    # Try to extract headers/chapter title from top lines
    sections = []
    for line in text.split("\n")[:40]:
        line = line.strip()
        if re.match(r"^(Chapter|Section|Unit|Part|Module)\s+\d+.*$", line, re.IGNORECASE) or (len(line) < 60 and line.isupper() and len(line) > 5):
            sections.append(line)
            
    if sections:
        sec_title = " / ".join(sections[:3])
        summary_parts.append(f"### 📖 {sec_title}\n")
        
    if defs:
        summary_parts.append("#### 🔑 Key Concepts & Definitions")
        for term, desc in defs[:20]:
            summary_parts.append(f"- **{term}**: {desc}")
    else:
        # Fallback to general sentences
        sentences = _sentences(text, 15)
        summary_parts.append("#### 📝 Core Study Points")
        for sentence in sentences:
            summary_parts.append(f"- {sentence}")
            
    # Include sentences with educational impact
    important_sentences = []
    all_sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    for s in all_sentences:
        s = s.strip()
        if any(w in s.lower() for w in ["important", "consequence", "theory", "development", "process", "result", "benefit"]):
            if 35 < len(s) < 250:
                important_sentences.append(s)
                if len(important_sentences) >= 8:
                    break
                    
    if important_sentences:
        summary_parts.append("\n#### 💡 Core Learning Insights")
        for s in important_sentences:
            summary_parts.append(f"- {s}")
            
    return f"## {heading}\n\n" + "\n\n".join(summary_parts)


def _fallback_flashcards(text):
    defs = _extract_definitions(text)
    cards = []
    
    if defs:
        for term, desc in defs[:15]:
            cards.append({
                "question": f"Define or explain the concept of '{term}'.",
                "answer": desc
            })
    else:
        sentences = _sentences(text, 12)
        for index, sentence in enumerate(sentences[:10], start=1):
            cards.append({
                "question": f"What is key point {index} discussed in the text?",
                "answer": sentence
            })
            
    return json.dumps(cards, indent=2)


def _fallback_quiz(text):
    defs = _extract_definitions(text)
    questions = []
    
    if len(defs) >= 4:
        for i, (term, desc) in enumerate(defs[:10]):
            distractors = [d for t, d in defs if t != term]
            if len(distractors) < 3:
                distractors = ["Not mentioned in the document.", "The opposite of the stated theory.", "A concept from a different chapter."]
            else:
                distractors = distractors[:3]
                
            options = [desc] + distractors
            # Deterministic rotation to shuffle options
            rot = i % 4
            options = options[rot:] + options[:rot]
            
            questions.append({
                "question": f"Which statement best defines the concept of '{term}'?",
                "options": options,
                "answer": desc
            })
    else:
        sentences = _sentences(text, 10)
        for index, sentence in enumerate(sentences[:6], start=1):
            questions.append({
                "question": f"Regarding the key points, which of the following is correct about point {index}?",
                "options": [
                    sentence,
                    "This statement is incorrect or unrelated to the text.",
                    "The author argues against this point.",
                    "This concept is not supported by the document."
                ],
                "answer": sentence
            })
            
    return json.dumps(questions, indent=2)


def _fallback_answer(text, question):
    sentences = _sentences(text, 25)
    if not question:
        return "Please enter a question."

    keywords = [word.lower() for word in re.findall(r"[A-Za-z0-9]+", question) if len(word) > 3]
    matches = [
        sentence
        for sentence in sentences
        if any(keyword in sentence.lower() for keyword in keywords)
    ]

    if not matches:
        matches = sentences[:5]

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

    try:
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
    except Exception as error:
        # Fallback to local study engine if Gemini key has 429 quota exhaustion or other restrictions
        return {
            "provider": f"local-fallback (Gemini limit/error: {str(error)[:60]}...)",
            "model": "fallback-study-engine",
            "content": _fallback_output(mode, text, language, question, assignment_question),
        }
