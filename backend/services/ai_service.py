import json
import re

from google import genai

from config import GEMINI_API_KEY


# Model cascade — tried in order from best to most available.
# If a model hits 429 quota or is unavailable, the next one is tried automatically.
MODEL_CASCADE = [
    "gemini-2.5-flash",      # Best quality, newest
    "gemini-2.0-flash",      # Good quality, widely available
    "gemini-flash-latest",   # Alias for current stable flash
    "gemini-2.0-flash-lite", # Lighter, higher rate limit
    "gemini-2.5-flash-lite", # Lightest model
]


def is_gemini_ready():
    return bool(GEMINI_API_KEY) and not GEMINI_API_KEY.startswith("your_")


def _trim_text(text, limit=800000):
    if not text:
        return ""

    return text[:limit]


def _is_valid_term(term):
    term = term.strip()
    if not term:
        return False
    # Must contain letters, not just numbers
    if not re.search(r'[a-zA-Z]', term):
        return False
    # Must be at least 3 characters long
    if len(term) < 3:
        return False
    # Exclude common meta/structural words
    exclude_words = {
        "ex", "example", "part", "page", "chapter", "section", "unit", 
        "note", "question", "answer", "image", "figure", "table", "step",
        "multiple", "single", "both", "some", "many", "all", "none", "only",
        "what", "why", "how", "when", "where", "who", "which"
    }
    if term.lower() in exclude_words:
        return False
    return True


def _extract_definitions(text):
    if not text:
        return []
    lines = text.split("\n")
    defs = []
    seen_terms = set()
    for line in lines:
        line = line.strip()
        if len(line) < 15:
            continue
        # Match term: description or term - description (allowing optional prefix numbers like '1. ')
        # Only allow alphabet and spaces in the term to filter out layout fragments
        match = re.match(r"^(\d+\.\s*)?([A-Z\u00C0-\u017F\u1780-\u17FF][a-zA-Z\s\(\)\-\u00C0-\u017F\u1780-\u17FF]{2,35})\s*[:\-—]\s*(.+)$", line)
        if match:
            term = match.group(2).strip() # Extract only the clean term, discarding the leading number
            desc = match.group(3).strip()
            # Exclude full sentences starting with common verbs/articles to focus on noun terms
            words = term.split()
            term_lower = term.lower()
            if (len(words) <= 6 
                    and _is_valid_term(term)
                    and term_lower not in seen_terms
                    and not any(w in term_lower.split() for w in ["is", "are", "the", "were", "was", "how", "what"])):
                seen_terms.add(term_lower)
                defs.append((term, desc))
    return defs


def _sentences(text, limit=12):
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [part.strip() for part in parts if len(part.strip()) > 15][:limit]


def _fallback_summary(text, language):
    defs = _extract_definitions(text)
    heading = "Smart Summary" if language == "en" else "សេចក្តីសង្ខេប"
    summary_parts = []
    
    # Normalise whitespace but keep paragraphs together for sentence parsing
    cleaned = re.sub(r'[ \t]+', ' ', text)
    cleaned = re.sub(r'\n+', ' ', cleaned).strip()
    # Split the entire text into full, complete sentences
    raw_sentences = re.split(r"(?<=[.!?])\s+", cleaned)
    all_sentences = [s.strip() for s in raw_sentences if len(s.strip()) > 20]
    
    # 1. Overview
    overview_sents = [s for s in all_sentences if len(s) > 45][:3]
    if not overview_sents:
        overview_sents = all_sentences[:3] if all_sentences else ["This document covers core academic concepts."]
        
    summary_parts.append("## 📖 Overview")
    summary_parts.append(" ".join(overview_sents))
    summary_parts.append("\n---")
    
    # 2. Key Concepts & Definitions
    if defs:
        summary_parts.append("\n## 🗂️ Key Concepts & Definitions")
        for term, desc in defs[:50]:  # Increased to 50 to cover the full list of terms
            summary_parts.append(f"- **{term}**: {desc}")
        summary_parts.append("\n---")
        
    # 3. Core Topics & Outline (Chronologically processes all paragraphs to guarantee full outline coverage)
    summary_parts.append("\n## 📚 Core Topics & Outline")
    
    paragraphs = [p.strip() for p in text.split("\n\n") if len(p.strip()) > 30]
    if not paragraphs:
        paragraphs = [p.strip() for p in text.split("\n") if len(p.strip()) > 30]
        
    outline_points = []
    seen_outline = set()
    for p in paragraphs:
        p_clean = re.sub(r'\s+', ' ', p).strip()
        if len(p_clean) < 40:
            continue
            
        # Avoid duplicate term outline points if already in definitions list
        is_covered = False
        for term, desc in defs[:20]:
            if term.lower() in p_clean.lower() and len(p_clean) < len(desc) + len(term) + 15:
                is_covered = True
                break
        if is_covered:
            continue
            
        p_sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", p_clean) if len(s.strip()) > 35]
        for s in p_sents[:3]:
            # Filter out titles, headings, and short lists
            if s.endswith(":") or (s.endswith(".") and s[:-1].strip().isdigit()) or s.endswith("1") or s.endswith("2") or s.endswith("3") or s.endswith("4") or s.endswith("5") or s.endswith("6") or s.endswith("7") or s.endswith("8") or s.endswith("9") or s.endswith("0"):
                continue
            words = s.split()
            if len(words) < 6:
                continue
            s_lower = s.lower()
            if s_lower not in seen_outline:
                seen_outline.add(s_lower)
                outline_points.append(s)
                
    if outline_points:
        for pt in outline_points[:40]:  # Output up to 40 outline points to cover the entire file fully
            summary_parts.append(f"- {pt}")
    else:
        summary_parts.append("- Focus on all key concepts and definitions detailed above.")
                
    summary_parts.append("\n---")
    
    # 4. Exam Preparation Tips
    summary_parts.append("\n## ⭐ Exam Preparation Tips")
    important_sentences = []
    for s in all_sentences:
        s_lower = s.lower()
        if any(w in s_lower for w in ["important", "consequence", "theory", "development", "process", "result", "benefit", "key", "guideline", "apply"]):
            if 45 < len(s) < 250:
                important_sentences.append(s)
                if len(important_sentences) >= 8:
                    break
                    
    tips = [f"- {s}" for s in important_sentences]
    while len(tips) < 4:
        tips.append("- Focus on all key concepts and definitions from the text.")
        tips.append("- Pay close attention to processes, models, and real-world examples.")
        tips.append("- Use active recall flashcards to review terminology regularly.")
        
    summary_parts.append("\n".join(tips[:8]))
    summary_parts.append("\n---")
    
    # 5. Study Insight
    if defs:
        insight_term, insight_desc = defs[0]
        summary_parts.append(f"\n> 💡 **Study Insight**: **{insight_term}** — {insight_desc}")
    else:
        summary_parts.append("\n> 💡 **Study Insight**: Focus on understanding relationships between concepts rather than memorizing isolated facts.")
        
    return f"## {heading}\n\n" + "\n\n".join(summary_parts)


def _fallback_flashcards(text, flashcard_count=12):
    defs = _extract_definitions(text)
    cards = []
    
    if defs:
        for term, desc in defs[:flashcard_count]:
            cards.append({
                "question": term,
                "answer": desc
            })
    else:
        sentences = _sentences(text, flashcard_count)
        for index, sentence in enumerate(sentences[:flashcard_count], start=1):
            cards.append({
                "question": f"Concept {index}",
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


def _fallback_output(mode, text, language, question=None, flashcard_count=12):
    if mode == "summary":
        return _fallback_summary(text, language)

    if mode == "flashcards":
        return _fallback_flashcards(text, flashcard_count)

    if mode == "quiz":
        return _fallback_quiz(text)

    if mode == "qa":
        return _fallback_answer(text, question)

    return "Unsupported study mode."


def build_prompt(mode, text, language="en", question=None, flashcard_count=12):
    language_name = "Khmer" if language == "km" else "English"
    source_text = _trim_text(text)

    prompts = {
        "summary": (
            f"You are an expert academic study coach. Generate a beautifully structured, Claude-style study summary in {language_name} for the document below.\n\n"
            "Follow this EXACT structure:\n\n"
            "## 📖 Overview\n"
            "Write 2–3 sentences describing the document topic and its academic purpose.\n\n"
            "---\n\n"
            "## 🗂️ Key Concepts & Definitions\n"
            "List the most important terms and their definitions using this format:\n"
            "**Term** — Clear, concise definition in one or two sentences.\n"
            "(Include at least 6 key terms)\n\n"
            "---\n\n"
            "## 📚 Core Theories & Frameworks\n"
            "Use numbered sections for each major theory, model, or process described in the document:\n"
            "### 1. [Theory/Model Name]\n"
            "- What it is\n"
            "- Key stages or components (if any)\n"
            "- Important examples from the text\n\n"
            "(Repeat for each distinct theory or framework)\n\n"
            "---\n\n"
            "## 🔗 Relationships & Comparisons\n"
            "Use a comparison table or contrast list to explain how 2 or more concepts relate or differ. Example format:\n"
            "| Concept A | Concept B |\n"
            "| --- | --- |\n"
            "| Description | Description |\n\n"
            "---\n\n"
            "## ⭐ Exam Preparation Tips\n"
            "List 4–6 focused exam tips based on what was most emphasized in the document:\n"
            "- Tip 1\n"
            "- Tip 2\n"
            "- ...\n\n"
            "---\n\n"
            "> 💡 **Study Insight**: Write one sharp, memorable takeaway sentence summarizing the most important idea from the entire document.\n\n"
            "Do not write generic advice. Everything must be grounded directly in this specific document's content."
        ),
        "flashcards": (
            f"You are an expert academic tutor. Create exactly {flashcard_count} high-quality study flashcards in {language_name} from the document below.\n\n"
            "Rules:\n"
            "- Each card must test ONE specific concept, term, theory, person, process, or fact from the document.\n"
            "- 'question': the term or concept name ONLY (e.g. 'Scaffolding', 'Zone of Proximal Development', 'Piaget').\n"
            "- 'answer': a clear, complete 1-3 sentence explanation that a student can learn from.\n"
            "- Cover the FULL document — include terms from the beginning, middle, and end.\n"
            "- Do NOT repeat concepts. Prioritize the most important and testable terms.\n\n"
            "Return ONLY a raw JSON array with no markdown fences, no extra text. Format:\n"
            "[{\"question\": \"Term\", \"answer\": \"Definition\"}]"
        ),
        "quiz": (
            f"You are an expert academic exam writer. Create exactly 10 multiple-choice questions in {language_name} from the document below.\n\n"
            "Rules:\n"
            "- Test deep comprehension: application, analysis, cause-effect, compare/contrast — NOT simple recall.\n"
            "- Use question stems like: 'According to the text...', 'Which best explains why...', 'What is the relationship between...', 'A teacher who applies X would most likely...'.\n"
            "- All 4 options must be plausible. Wrong options must be drawn from real concepts in the document, not obviously fake.\n"
            "- Spread questions across the ENTIRE document — beginning, middle, and end.\n"
            "- 'answer' must exactly match one of the 4 options strings.\n\n"
            "Return ONLY a raw JSON array with no markdown fences, no extra text. Format:\n"
            "[{\"question\": \"...\", \"options\": [\"A\", \"B\", \"C\", \"D\"], \"answer\": \"A\"}]"
        ),
        "qa": (
            f"You are a smart academic study assistant. A student has uploaded a document and is asking a question.\n\n"
            f"Your job:\n"
            f"1. FIRST check if the answer is in the document text below. If yes, answer using the document as your primary source and cite it clearly.\n"
            f"2. If the document does not fully answer the question, supplement with your general academic knowledge — but clearly label what comes from the document vs. your general knowledge.\n"
            f"3. Always give a complete, clear, well-structured answer in {language_name}. Use bullet points or sections if the answer has multiple parts.\n"
            f"4. If the question is completely unrelated to the document, still answer it helpfully using general knowledge and note that it is not covered in the document.\n\n"
            f"Student question: {question}\n\n"
            f"Format your answer like this:\n"
            f"**Answer:** [Main answer here]\n\n"
            f"If relevant from the document, add:\n"
            f"**From the document:** [specific reference]\n\n"
            f"Keep the answer focused, educational, and easy to understand for a student."
        ),

    }

    instruction = prompts.get(mode, prompts["summary"])
    return f"{instruction}\n\nDocument text:\n{source_text}"


def generate_study_output(mode, text, language="en", question=None, flashcard_count=12):
    if not is_gemini_ready():
        return {
            "provider": "local-fallback",
            "model": "fallback-study-engine",
            "content": _fallback_output(mode, text, language, question, flashcard_count),
        }

    client = genai.Client(api_key=GEMINI_API_KEY)
    prompt = build_prompt(mode, text, language, question, flashcard_count)
    last_error = None

    # Try each model in the cascade until one succeeds
    for model_name in MODEL_CASCADE:
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
            )
            return {
                "provider": "Google Gemini API",
                "model": model_name,
                "content": response.text or "",
            }
        except Exception as error:
            error_str = str(error)
            # Only continue cascade on quota/rate-limit/not-found errors
            if any(code in error_str for code in ["429", "404", "RESOURCE_EXHAUSTED", "NOT_FOUND", "quota"]):
                last_error = error_str
                continue
            # For other errors (auth, network) break immediately
            last_error = error_str
            break

    # All models exhausted — fall back to local engine
    return {
        "provider": f"local-fallback (all models unavailable: {str(last_error)[:80]}...)",
        "model": "fallback-study-engine",
        "content": _fallback_output(mode, text, language, question, flashcard_count),
    }
