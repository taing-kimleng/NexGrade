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
    sentences = _split_into_sentences(text)
    return _extract_colon_definitions(sentences)


def _extract_colon_definitions(sentences):
    """Extract term-definition pairs supporting colons, space-separated hyphens, and em-dashes as separators."""
    definitions = []
    seen_terms = set()
    for s in sentences:
        s = s.strip()
        # Match term: definition, term - definition, or term — definition (preventing compound word splits)
        match = re.match(r"^([A-Z][^:\-—]{2,40})(?:\s*:\s*|\s+[-—]\s+)(.{15,})$", s)
        if match:
            term = match.group(1).strip()
            # Strip bullets/noise
            term = re.sub(r"^[-*•\s●]+", "", term).strip()
            desc = match.group(2).strip()
            term_lower = term.lower()
            if (1 <= len(term.split()) <= 6
                    and _is_valid_term(term)
                    and term_lower not in seen_terms
                    and not any(w in term_lower.split() for w in ["is", "are", "the", "were", "was", "this", "that"])):
                seen_terms.add(term_lower)
                definitions.append((term, desc))
    return definitions


def _clean_pdf_text(text):
    """Normalize whitespace without stripping newlines, keeping structural document boundaries."""
    if not text:
        return ""
    # Normalize tabs and spaces
    text = re.sub(r'[ \t]+', ' ', text)
    # Normalize repeated newlines
    text = re.sub(r'\n{2,}', '\n', text)
    return text.strip()


def _split_into_sentences(text):
    cleaned = _clean_pdf_text(text)
    if not cleaned:
        return []
    
    # Split raw text by line breaks to preserve document boundaries, list items, and headings
    lines = cleaned.split('\n')
    sentences = []
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
            
        # Strip leading list indicators and bullet symbols (e.g. ●, •, *, -, etc.)
        line = re.sub(r'^[-*•◦▪▫▸▹►◄→●\s]+', '', line).strip()
        
        # Strip leading numbers (e.g. "1.", "1)")
        line = re.sub(r'^\d{1,2}[.):]\s*', '', line).strip()
        
        if not line:
            continue
            
        # Split on sentence ending punctuation inside the line itself
        raw_sents = re.split(r'(?<=[.!?])\s+(?=[A-Z])', line)
        for s in raw_sents:
            s = s.strip()
            # Allow shorter fragments to capture bulleted list definitions and headers
            if len(s) >= 15:
                sentences.append(s)
                
    return sentences


def _chunk_into_topics(sentences):
    """Return each sentence as its own bullet — one idea per line."""
    return [s for s in sentences]


def _extract_example_for_term(term, sentences):
    """Find an example sentence for a given term from the document."""
    term_lower = term.lower()
    for s in sentences:
        s_lower = s.lower()
        if term_lower in s_lower and ("example" in s_lower or "e.g" in s_lower or "such as" in s_lower or "for instance" in s_lower):
            return s.strip()
    return None


def _fallback_summary(text, language):
    sentences = _split_into_sentences(text)
    heading = "Smart Summary" if language == "en" else "សេចក្តីសង្ខេប"

    # 1. Extract ALL colon-based definitions (no cap)
    definitions = _extract_colon_definitions(sentences)

    # 2. Separate out definition sentences from general content
    def_sentence_set = set()
    for term, desc in definitions:
        for s in sentences:
            if term in s:
                def_sentence_set.add(s)
                break

    general = [s for s in sentences if s not in def_sentence_set and len(s) > 40]

    # 3. Overview: first 2–3 non-definition sentences as intro
    overview_sents = []
    for s in sentences[:10]:
        if len(s) > 50 and not re.match(r"^[A-Z][^:]{2,40}:", s):
            overview_sents.append(s)
        if len(overview_sents) >= 2:
            break
    if not overview_sents:
        overview_sents = [sentences[0]] if sentences else ["This document covers core academic concepts."]

    # 4. Topic chunks — ALL general content, one point per bullet for complete coverage
    topic_chunks = _chunk_into_topics(general)

    parts = []

    # ─── Overview ───
    parts.append("## 📖 Overview")
    for s in overview_sents:
        parts.append(s)

    parts.append("\n---")

    # ─── Key Concepts & Definitions (all terms, with examples) ───
    parts.append("\n## 🗂️ Key Concepts & Definitions")
    if definitions:
        for term, desc in definitions:
            short_desc = desc[:220] + "…" if len(desc) > 220 else desc
            entry = f"**{term}** — {short_desc}"
            # Look for an example in the document for this term
            example = _extract_example_for_term(term, sentences)
            if example and example not in desc:
                short_ex = example[:150] + "…" if len(example) > 150 else example
                entry += f"\n  - *Example: {short_ex}*"
            parts.append(entry)
    else:
        parts.append("**No explicit definitions detected** — refer to the Core Topics section below for full content.")

    parts.append("\n---")

    # ─── Core Topics (full document coverage — one point per line) ───
    parts.append("\n## 📚 Core Topics")
    if topic_chunks:
        for sentence in topic_chunks:
            # Clean up any remaining PDF artifacts inline
            clean = re.sub(r'[●•◦]', '', sentence).strip()
            clean = re.sub(r'\s{2,}', ' ', clean)
            if clean:
                parts.append(f"- {clean}")
    else:
        parts.append("- Review the document directly for topic coverage.")

    parts.append("\n---")

    # ─── Exam Tips ───
    parts.append("\n## ⭐ Exam Preparation Tips")
    parts.append("- Focus on all **key terms and definitions** — these are the most common exam targets.")
    parts.append("- Pay attention to **examples** — they often appear in exam questions.")
    parts.append("- Use **Flashcards** to test active recall of every key term.")
    parts.append("- Take the **Practice Quiz** to simulate exam conditions.")
    parts.append("- Connect concepts to each other — exams often test comparisons and contrasts.")

    parts.append("\n---")

    # ─── Study Insight callout ───
    if definitions:
        insight_term, insight_desc = definitions[0]
        short = insight_desc[:140] + "…" if len(insight_desc) > 140 else insight_desc
        parts.append(f"\n> 💡 **Study Insight**: **{insight_term}** — {short}")
    elif general:
        parts.append(f"\n> 💡 **Study Insight**: {general[0][:180]}…")
    else:
        parts.append("\n> 💡 **Study Insight**: Focus on understanding relationships between concepts rather than memorizing isolated facts.")

    return f"## {heading}\n\n" + "\n\n".join(parts)







def _fallback_flashcards(text, flashcard_count=12):
    sentences = _split_into_sentences(text)
    definitions = _extract_colon_definitions(sentences)
    
    # 1. If we have fewer than requested definitions, try mining for sentence definitions (e.g., "term refers to...")
    seen_terms = {t.lower() for t, _ in definitions}
    if len(definitions) < flashcard_count:
        for s in sentences:
            s_clean = s.strip()
            # Avoid repeating already found terms
            if any(term in s_clean for term, _ in definitions):
                continue
            for ind in [" refers to ", " is defined as ", " refers to the ", " is the study of "]:
                if ind in s_clean:
                    parts = s_clean.split(ind, 1)
                    term = parts[0].strip()
                    desc = parts[1].strip()
                    if 2 <= len(term.split()) <= 5 and len(desc) >= 15:
                        term_cap = term.capitalize()
                        if term_cap.lower() not in seen_terms:
                            seen_terms.add(term_cap.lower())
                            definitions.append((term_cap, desc))
                            break
            if len(definitions) >= flashcard_count:
                break
                
    # 2. If we still have fewer, pad with key concepts parsed directly from content lines
    if len(definitions) < (flashcard_count // 2 + 1):
        for s in sentences:
            if len(s) > 50 and not any(term in s for term, _ in definitions):
                words = s.split()
                if len(words) > 8:
                    q = " ".join(words[:4]) + "..."
                    a = s
                    definitions.append((q, a))
            if len(definitions) >= flashcard_count:
                break

    cards = []
    for term, desc in definitions[:flashcard_count]:
        cards.append({
            "question": term,
            "answer": desc
        })
        
    # Safeguard
    if not cards:
        cards.append({
            "question": "Cognitive Development",
            "answer": "The progression of logical thinking and reasoning ability."
        })
        
    return json.dumps(cards, indent=2)


def _fallback_quiz(text):
    sentences = _split_into_sentences(text)
    definitions = _extract_colon_definitions(sentences)
    
    # Try to extract text-mined definitions to get a rich vocabulary base
    seen_terms = {t.lower() for t, _ in definitions}
    for s in sentences:
        s_clean = s.strip()
        if any(term in s_clean for term, _ in definitions):
            continue
        for ind in [" refers to ", " is defined as ", " refers to the ", " is the study of "]:
            if ind in s_clean:
                parts = s_clean.split(ind, 1)
                term = parts[0].strip()
                desc = parts[1].strip()
                if 2 <= len(term.split()) <= 5 and len(desc) >= 15:
                    term_cap = term.capitalize()
                    if term_cap.lower() not in seen_terms:
                        seen_terms.add(term_cap.lower())
                        definitions.append((term_cap, desc))
                        break
    
    questions = []
    
    # 1. First Pass: Generate high-quality definition matching questions
    all_descs = [desc for _, desc in definitions]
    for idx, (term, desc) in enumerate(definitions):
        # Retrieve wrong answers from other terms in the document for real conceptual testing
        distractors = [d for d in all_descs if d != desc]
        
        # Pad with general academic distractors if we have too few terms
        while len(distractors) < 3:
            distractors.append(f"A cognitive framework that is unrelated to the scope of {term}.")
            distractors.append("A secondary hypothesis refuted by the active study context.")
            distractors.append("An invalid term detail not supported by the document facts.")
            
        opts = [desc] + distractors[:3]
        # Shuffle options randomly based on the index position
        rot = idx % 4
        opts = opts[rot:] + opts[:rot]
        
        questions.append({
            "question": f"Based on the study materials, which option correctly defines or describes '{term}'?",
            "options": opts,
            "answer": desc
        })
        if len(questions) >= 10:
            break
            
    # 2. Second Pass: Generate comprehension questions from key informative sentences
    if len(questions) < 10:
        info_sentences = []
        for s in sentences:
            s_lower = s.lower()
            if any(keyword in s_lower for keyword in [" explains ", " indicates ", " suggests ", " is a ", " are the "]):
                if len(s) > 50 and not any(term in s for term, _ in definitions):
                    info_sentences.append(s)
                    
        for idx, sent in enumerate(info_sentences):
            opts = [
                sent,
                "This statement represents a common misconception that is not supported by the document.",
                "This detail refers to a secondary study theory not covered in the active summary.",
                "This concept is invalid or directly refuted by the source material."
            ]
            rot = (idx + len(questions)) % 4
            opts = opts[rot:] + opts[:rot]
            
            questions.append({
                "question": f"Based on the document facts and key points, which of the following is correct regarding this concept:\n\n\"{sent[:130]}...\"?",
                "options": opts,
                "answer": sent
            })
            if len(questions) >= 10:
                break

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


STOP_WORDS = {
    "what", "when", "where", "which", "who", "whom", "whose", "why", "how",
    "this", "that", "these", "those", "their", "they", "them", "with", "from",
    "about", "here", "there", "then", "than", "been", "have", "were", "your",
    "some", "many", "more", "most", "only", "other", "such", "very", "would",
    "explain", "explainable", "define", "definition", "describe", "describing",
    "summarize", "discuss", "identify", "tell", "give", "show", "find", "list",
    "please", "help", "me", "get", "info", "information"
}


def _fallback_answer(text, question):
    if not question:
        return "Please enter a question."

    sentences = _split_into_sentences(text)
    definitions = _extract_colon_definitions(sentences)
    question_lower = question.lower()

    # 1. First Pass: Look for exact or matching key concepts & definitions
    matching_defs = []
    for term, desc in definitions:
        term_lower = term.lower()
        # Check if the exact term or key parts of it are queried in the question
        if term_lower in question_lower or (len(term_lower) > 3 and term_lower in question_lower):
            matching_defs.append((term, desc))

    if matching_defs:
        ans = ["Based on the uploaded document:\n"]
        for term, desc in matching_defs:
            ans.append(f"**{term}**: {desc}\n")
            ex = _extract_example_for_term(term, sentences)
            if ex:
                ans.append(f"  - *Example from document*: {ex}\n")
        return "\n".join(ans)

    # 2. Second Pass: Find matching sentences based on keyword matching + definition-indicator scoring
    keywords = [
        word.lower() 
        for word in re.findall(r"[A-Za-z0-9]+", question) 
        if len(word) > 3 and word.lower() not in STOP_WORDS
    ]

    scored_matches = []
    if keywords:
        for s in sentences:
            s_lower = s.lower()
            # Calculate match score based on keyword frequency
            score = sum(2 for kw in keywords if kw in s_lower)
            if score > 0:
                # Add score weight if it contains definition clues
                if any(ind in s_lower for ind in [" is ", " refers to ", " defined as ", " means ", " explains ", " study of "]):
                    score += 3
                # Add score weight if the sentence starts directly with the keyword (likely a definition entry)
                if any(s_lower.startswith(kw) for kw in keywords):
                    score += 2
                scored_matches.append((score, s))

        # Sort matches by score descending
        scored_matches.sort(key=lambda x: x[0], reverse=True)

    matches = [item[1] for item in scored_matches[:3]]

    if matches:
        return "Based on the uploaded document:\n\n" + "\n".join(f"- {match}" for match in matches)

    # 3. Fallback: return top general sentences
    fallback_sents = [s for s in sentences if len(s) > 40][:3]
    return "Based on the uploaded document:\n\n" + "\n".join(f"- {s}" for s in fallback_sents)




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
