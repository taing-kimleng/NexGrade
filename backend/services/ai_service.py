import json
import re

from google import genai

from config import GEMINI_API_KEY


MODEL_NAME = "gemini-flash-latest"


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
        # Match term: description or term - description
        match = re.match(r"^([^:\-\n\t]{3,40})\s*[:\-]\s*(.+)$", line)
        if match:
            term = match.group(1).strip()
            desc = match.group(2).strip()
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
    # Normalise whitespace but keep paragraphs together
    cleaned = re.sub(r'[ \t]+', ' ', text)
    cleaned = re.sub(r'\n+', ' ', cleaned).strip()
    parts = re.split(r"(?<=[.!?])\s+", cleaned)
    return [part.strip() for part in parts if len(part.strip()) > 15][:limit]


def _fallback_summary(text, language):
    defs = _extract_definitions(text)
    heading = "Smart Summary" if language == "en" else "សេចក្តីសង្ខេប"
    summary_parts = []
    
    # 1. Overview
    sentences = _sentences(text, 100) # Get all sentences
    overview_sents = [s for s in sentences if len(s) > 40][:3]
    if not overview_sents:
        overview_sents = [sentences[0]] if sentences else ["This document covers core academic concepts."]
        
    summary_parts.append("## 📖 Overview")
    summary_parts.append(" ".join(overview_sents))
    summary_parts.append("\n---")
    
    # 2. Key Concepts & Definitions
    if defs:
        summary_parts.append("\n## 🗂️ Key Concepts & Definitions")
        for term, desc in defs[:15]:
            summary_parts.append(f"**{term}** — {desc}")
        summary_parts.append("\n---")
        
    # 3. Core Topics & Outline (Divided into equal chunks to cover 100% of the document content)
    summary_parts.append("\n## 📚 Core Topics & Outline")
    # Split text into 5 chunks
    total_len = len(text)
    chunk_size = max(total_len // 5, 500)
    for i in range(5):
        start = i * chunk_size
        if start >= total_len:
            break
        end = min(start + chunk_size, total_len)
        chunk_text = text[start:end]
        chunk_sents = _sentences(chunk_text, 10)
        # Filter for sentences longer than 35 chars
        valid_sents = [s for s in chunk_sents if len(s) > 35]
        if valid_sents:
            # Select first 2 sentences of this chunk to represent it
            for s in valid_sents[:2]:
                # Prevent duplication with definitions
                if defs and any(term in s for term, _ in defs[:5]):
                    continue
                summary_parts.append(f"- {s}")
                
    summary_parts.append("\n---")
    
    # 4. Exam Preparation Tips & Insights
    summary_parts.append("\n## ⭐ Exam Preparation Tips")
    important_sentences = []
    for s in sentences:
        s_lower = s.lower()
        if any(w in s_lower for w in ["important", "consequence", "theory", "development", "process", "result", "benefit", "key"]):
            if 35 < len(s) < 250:
                important_sentences.append(s)
                if len(important_sentences) >= 5:
                    break
                    
    # Default tips if not enough found
    tips = [f"- {s}" for s in important_sentences]
    while len(tips) < 4:
        tips.append("- Focus on all key concepts and definitions from the text.")
        tips.append("- Pay close attention to processes, models, and real-world examples.")
        tips.append("- Use active recall flashcards to review terminology regularly.")
        
    summary_parts.append("\n".join(tips[:5]))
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
    
    # If not enough definitions, pad with general sentences
    if len(cards) < flashcard_count:
        sentences = _sentences(text, flashcard_count * 2)
        idx = 1
        for sentence in sentences:
            # Skip sentences that duplicate already found terms
            if any(c["question"] in sentence for c in cards):
                continue
            cards.append({
                "question": f"Concept {idx}",
                "answer": sentence
            })
            idx += 1
            if len(cards) >= flashcard_count:
                break
            
    # Ultimate safeguard
    if not cards:
        cards.append({
            "question": "Cognitive Development",
            "answer": "The progression of logical thinking and reasoning ability."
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
        sentences = _sentences(text, 12)
        for index, sentence in enumerate(sentences[:10], start=1):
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
            
    # Safeguard
    if not questions:
        questions.append({
            "question": "Which of the following is correct regarding cognitive development?",
            "options": [
                "It involves the progression of logical thinking and reasoning ability.",
                "It is completely unaffected by social experiences.",
                "It stops completely after early childhood.",
                "It is a purely physiological process without cognitive aspects."
            ],
            "answer": "It involves the progression of logical thinking and reasoning ability."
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
            f"Create {flashcard_count} high-quality vocabulary study flashcards in {language_name} directly from the document. "
            "Each flashcard MUST focus strictly on a key terminological concept, scientific definition, or name. "
            "The 'question' must contain only the term itself (e.g. 'Scaffolding', 'Schema'). "
            "The 'answer' must be its brief, clear definition or explanation based on the text. "
            "Return ONLY a raw JSON array of objects, where each object has exactly two keys: 'question' and 'answer'. "
            "Do not include any markdown formatting like ```json or conversational text."
        ),
        "quiz": (
            f"Create 10 comprehensive practice multiple-choice questions in {language_name} based on the key concepts, main arguments, and facts summarized in the document. "
            "Each question should test reading comprehension, conceptual application, or relationships between concepts "
            "(e.g. 'Why does...', 'What is the main finding regarding...', 'According to the text, how does...'), rather than just simple vocabulary definitions. "
            "The distractors (wrong options) must be realistic and related to other concepts in the text. "
            "Return ONLY a raw JSON array of objects, where each object has exactly three keys: "
            "'question' (string), 'options' (array of 4 strings), and 'answer' (the exact string matching one of the options). "
            "Do not include any markdown formatting like ```json or conversational text."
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

    try:
        client = genai.Client(api_key=GEMINI_API_KEY)
        prompt = build_prompt(mode, text, language, question, flashcard_count)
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
            "content": _fallback_output(mode, text, language, question, flashcard_count),
        }
