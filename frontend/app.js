const API_BASE_URL = "http://127.0.0.1:8000";
const TOKEN_KEY = "study_center_access_token";
const USER_KEY = "study_center_user";
const CLIENT_ID_KEY = "study_center_client_id";

let activeDocumentId = null;
let activeDocumentText = "";
let activeDocumentTitle = "";

let currentFlashcardIndex = 0;
let quizQuestions = [];
let currentQuizIndex = 0;
let quizScore = 0;

function getClientId() {
    let clientId = localStorage.getItem(CLIENT_ID_KEY);

    if (!clientId) {
        clientId = crypto.randomUUID();
        localStorage.setItem(CLIENT_ID_KEY, clientId);
    }

    return clientId;
}

function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}

function getUser() {
    const rawUser = localStorage.getItem(USER_KEY);
    return rawUser ? JSON.parse(rawUser) : null;
}

function updateSessionUI() {
    const pill = document.getElementById("sessionPill");
    const user = getUser();

    if (!pill) {
        return;
    }

    pill.textContent = user ? `Signed in: ${user.email}` : "Guest mode";
}

function escapeHTML(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function formatDate(dateValue) {
    if (!dateValue) {
        return "Unknown date";
    }

    return new Date(dateValue).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

function setResult(elementId, message, type = "") {
    const element = document.getElementById(elementId);

    if (!element) {
        return;
    }

    element.textContent = message;
    element.className = `result-box ${type}`;
}

async function apiFetch(path, options = {}) {
    const headers = {
        ...(options.headers || {}),
        "X-Client-Id": getClientId(),
    };

    const token = getToken();

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
    });

    let data;
    try {
        data = await response.json();
    } catch (e) {
        data = null;
    }

    if (!response.ok) {
        const errMsg = data && data.message ? data.message : `Request failed with status ${response.status}`;
        throw new Error(errMsg);
    }

    return data;
}

async function apiJSON(path, body, method = "POST") {
    return apiFetch(path, {
        method,
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
}

async function signup() {
    const payload = {
        full_name: document.getElementById("signupName").value.trim(),
        email: document.getElementById("signupEmail").value.trim(),
        password: document.getElementById("signupPassword").value,
        university: document.getElementById("signupUniversity").value.trim(),
        major: document.getElementById("signupMajor").value.trim(),
    };

    if (!payload.full_name || !payload.email || !payload.password) {
        setResult("authResult", "Please enter name, email, and password.", "error");
        return;
    }

    try {
        const data = await apiJSON("/auth/signup", payload);
        setResult("authResult", data.message, data.success ? "success" : "error");
    } catch (error) {
        setResult("authResult", error.message || "Signup failed.", "error");
    }
}

async function login() {
    const payload = {
        email: document.getElementById("loginEmail").value.trim(),
        password: document.getElementById("loginPassword").value,
    };

    if (!payload.email || !payload.password) {
        setResult("authResult", "Please enter email and password.", "error");
        return;
    }

    try {
        const data = await apiJSON("/auth/login", payload);

        if (!data.success) {
            setResult("authResult", data.message, "error");
            return;
        }

        localStorage.setItem(TOKEN_KEY, data.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        updateSessionUI();
        setResult("authResult", "Login successful.", "success");
        await Promise.all([loadProfile(), loadDocuments()]);
        
        // Redirect to workspace
        window.location.hash = "workspace";
    } catch (error) {
        setResult("authResult", error.message || "Login failed.", "error");
    }
}

function logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    updateSessionUI();
    setResult("authResult", "Logged out locally.", "success");
    loadProfile();
    loadDocuments();
    window.location.hash = "home";
}

async function loadProfile() {
    const profilePanel = document.querySelector("#profile .panel");
    
    if (!getToken()) {
        if (profilePanel) {
            profilePanel.innerHTML = `
                <div class="guest-warning">
                    <span style="font-size: 3rem; display: block; margin-bottom: 15px;">🔒</span>
                    <h3>Profiles require an account</h3>
                    <p>You are currently browsing in Guest Mode. Sign in or create a student account to customize your profile and track earned stars.</p>
                    <a href="#auth" class="button primary-button" style="border-radius:99px; display:inline-flex;">Sign In / Sign Up</a>
                </div>
            `;
        }
        return;
    }

    try {
        // Restore standard form HTML if needed
        if (profilePanel && (profilePanel.querySelector(".guest-warning") || !document.getElementById("profileName"))) {
            profilePanel.innerHTML = `
                <div class="profile-stars-pill" id="profileStars">Total Stars: 0</div>
                <input id="profileName" type="text" placeholder="Full name">
                <input id="profileUniversity" type="text" placeholder="University">
                <input id="profileMajor" type="text" placeholder="Major">
                <textarea id="profileBio" rows="4" placeholder="Short bio"></textarea>
                <button class="button primary-button" type="button" onclick="saveProfile()">Save profile</button>
                <div id="profileResult" class="result-box">Profile status will appear here.</div>
            `;
        }

        const data = await apiFetch("/profile");

        if (!data.success || !data.profile) {
            return;
        }

        document.getElementById("profileName").value = data.profile.full_name || "";
        document.getElementById("profileUniversity").value = data.profile.university || "";
        document.getElementById("profileMajor").value = data.profile.major || "";
        document.getElementById("profileBio").value = data.profile.bio || "";
        
        const starsPill = document.getElementById("profileStars");
        if (starsPill) {
            starsPill.textContent = `★ Total Stars: ${data.profile.total_stars || 0}`;
        }
    } catch (error) {
        setResult("profileResult", "Could not load profile yet.", "error");
    }
}

async function saveProfile() {
    const payload = {
        full_name: document.getElementById("profileName").value.trim(),
        university: document.getElementById("profileUniversity").value.trim(),
        major: document.getElementById("profileMajor").value.trim(),
        bio: document.getElementById("profileBio").value.trim(),
    };

    try {
        const data = await apiJSON("/profile", payload, "PUT");
        setResult("profileResult", data.success ? "Profile saved." : data.message, data.success ? "success" : "error");
        await loadProfile();
    } catch (error) {
        setResult("profileResult", error.message || "Please log in before saving your profile.", "error");
    }
}

async function uploadPDF() {
    const fileInput = document.getElementById("pdfFile");
    const file = fileInput.files[0];

    if (!file) {
        setResult("uploadResult", "Please choose a PDF file first.", "error");
        return;
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
        setResult("uploadResult", "Only PDF files are allowed.", "error");
        return;
    }

    const formData = new FormData();
    formData.append("file", file);
    formData.append("subject_tag", document.getElementById("subjectTag").value.trim());
    formData.append("course_code", document.getElementById("courseCode").value.trim());
    formData.append("visibility", document.getElementById("uploadVisibility").value);
    formData.append("language", document.getElementById("uploadLanguage").value);

    setResult("uploadResult", "Uploading PDF, extracting text, and saving metadata...", "");

    try {
        const data = await apiFetch("/upload-pdf", {
            method: "POST",
            body: formData,
        });

        if (!data.success) {
            setResult("uploadResult", data.message || "Upload failed.", "error");
            return;
        }

        setResult(
            "uploadResult",
            `Uploaded ${data.filename}. Pages: ${data.pages}. Extracted characters: ${data.characters}.`,
            "success"
        );

        fileInput.value = "";
        const fileInfo = document.getElementById("fileInfo");
        if (fileInfo) fileInfo.textContent = "No file selected";
        
        await Promise.all([loadDocuments(), loadFeed()]);
        
        // Select newly uploaded document
        if (data.document_id) {
            await viewDocument(data.document_id);
        }
    } catch (error) {
        setResult("uploadResult", error.message || "Upload failed.", "error");
    }
}

async function loadDocuments() {
    const listElement = document.getElementById("documentsList");

    if (!listElement) {
        return;
    }

    try {
        const data = await apiFetch("/documents");

        if (!data.success) {
            listElement.innerHTML = `<div class="empty-state">${escapeHTML(data.message)}</div>`;
            return;
        }

        if (!data.documents.length) {
            listElement.innerHTML = '<div class="empty-state">No documents yet. Upload your first lecture PDF.</div>';
            return;
        }

        listElement.innerHTML = data.documents.map(renderDocumentCard).join("");
    } catch (error) {
        listElement.innerHTML = '<div class="empty-state">Could not load documents. Start the backend first.</div>';
    }
}

function renderDocumentCard(document) {
    const visibility = document.visibility || "private";
    const tag = document.subject_tag || "No subject";
    const course = document.course_code || "No course";
    const starClass = document.is_starred ? "starred" : "";
    const starText = document.is_starred ? "★ Starred" : "☆ Star";
    
    let authorHTML = "";
    if (document.profiles && document.profiles.full_name) {
        const univ = document.profiles.university ? ` (${escapeHTML(document.profiles.university)})` : "";
        authorHTML = `<p class="card-author" style="font-size:0.85rem; margin-top:4px;">By: <strong>${escapeHTML(document.profiles.full_name)}</strong>${escapeHTML(univ)}</p>`;
    }

    return `
        <article class="document-card">
            <div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span class="tag">${escapeHTML(visibility)}</span>
                    <span style="font-size:0.82rem; font-weight:bold; color:var(--muted)">★ ${document.star_count || 0}</span>
                </div>
                <h3>${escapeHTML(document.title)}</h3>
                <p>${escapeHTML(tag)} / ${escapeHTML(course)}</p>
                ${authorHTML}
                <p style="font-size:0.8rem; margin-top:8px;">Uploaded ${formatDate(document.created_at)}</p>
            </div>
            <div class="card-actions">
                <button class="button secondary-button" type="button" onclick="viewDocument('${document.id}')">View</button>
                <button class="button secondary-button ${starClass}" type="button" onclick="starDocument('${document.id}')">${starText}</button>
            </div>
        </article>
    `;
}

async function viewDocument(id) {
    const previewElement = document.getElementById("documentPreview");
    previewElement.innerHTML = '<div class="result-box">Loading document...</div>';

    try {
        const data = await apiFetch(`/documents/${id}`);

        if (!data.success) {
            previewElement.innerHTML = `<div class="result-box error">${escapeHTML(data.message)}</div>`;
            return;
        }

        const loadedDocument = data.document;
        activeDocumentId = loadedDocument.id;
        activeDocumentTitle = loadedDocument.title;
        activeDocumentText = loadedDocument.extracted_text || "";

        window.location.hash = "workspace";
        documentActiveUI(loadedDocument);
        renderDocumentPreview(loadedDocument, data.ai_outputs || [], false);
    } catch (error) {
        previewElement.innerHTML = `<div class="result-box error">${escapeHTML(error.message)}</div>`;
    }
}

function documentActiveUI(documentData) {
    document.getElementById("activeDocumentTitle").textContent = documentData.title;
    document.getElementById("activeDocumentMeta").textContent = `${documentData.subject_tag || "No subject"} / ${documentData.course_code || "No course"} / ${documentData.visibility}`;
}

function renderDocumentPreview(documentData, outputs, showAll) {
    const previewElement = document.getElementById("documentPreview");
    const shouldTruncate = activeDocumentText.length > 1000 && !showAll;
    const text = shouldTruncate ? `${activeDocumentText.slice(0, 1000)}...` : activeDocumentText;
    const outputCards = outputs.length
        ? outputs.map((output) => {
            let isJSON = false;
            try {
                let clean = output.output_text.trim();
                if (clean.startsWith("```json")) clean = clean.substring(7);
                if (clean.endsWith("```")) clean = clean.substring(0, clean.length - 3);
                JSON.parse(clean.trim());
                isJSON = true;
            } catch(e) {}
            
            const contentHTML = isJSON 
                ? `<button class="button secondary-button nav-btn" style="margin-top:8px;" onclick="loadAIOutputToWidget('${output.mode}', \`${escapeJSONString(output.output_text)}\`, '${escapeHTML(output.provider)}', '${escapeHTML(output.model)}')">Play Interactive Widget</button>`
                : `<pre>${escapeHTML(output.output_text)}</pre>`;

            return `
                <article class="ai-history-card">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                        <span class="tag">${escapeHTML(output.mode)}</span>
                        <span style="font-size:0.78rem; color:var(--muted)">${formatDate(output.created_at)}</span>
                    </div>
                    ${contentHTML}
                </article>
            `;
        }).join("")
        : '<div class="empty-state">No AI outputs yet. Select this document and generate a study mode.</div>';

    previewElement.innerHTML = `
        <article class="preview-card">
            <div class="preview-heading">
                <p class="eyebrow">Extracted text preview</p>
                <h2>${escapeHTML(documentData.title)}</h2>
                <p style="font-size:0.85rem; word-break:break-all;"><a href="${escapeHTML(documentData.file_url || "")}" target="_blank" style="text-decoration:underline; color:var(--accent);">Open raw PDF ↗</a></p>
            </div>
            <pre>${escapeHTML(text || "No extracted text was found.")}</pre>
            <div class="share-controls">
                <select id="shareVisibility">
                    <option value="private" ${documentData.visibility === "private" ? "selected" : ""}>Private</option>
                    <option value="public" ${documentData.visibility === "public" ? "selected" : ""}>Public Feed</option>
                </select>
                <input id="shareSubject" type="text" value="${escapeHTML(documentData.subject_tag || "")}" placeholder="Subject">
                <input id="shareCourse" type="text" value="${escapeHTML(documentData.course_code || "")}" placeholder="Course">
                <button class="button secondary-button" type="button" onclick="updateSharing()">Save sharing</button>
            </div>
            ${shouldTruncate ? '<button class="button secondary-button" type="button" style="margin-top:12px;" onclick="showFullDocumentText()">Show More</button>' : ""}
        </article>
        <div class="ai-history">
            <h3>Saved AI outputs</h3>
            ${outputCards}
        </div>
    `;
}

function escapeJSONString(str) {
    return str.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');
}

function loadAIOutputToWidget(mode, text, provider, model) {
    displayAIOutput(mode, text, provider, model);
    const widgetBox = document.getElementById("aiResult");
    if (widgetBox) {
        widgetBox.scrollIntoView({ behavior: 'smooth' });
    }
}

function showFullDocumentText() {
    if (!activeDocumentId) {
        return;
    }

    apiFetch(`/documents/${activeDocumentId}`).then((data) => {
        if (data.success) {
            renderDocumentPreview(data.document, data.ai_outputs || [], true);
        }
    });
}

async function generateAI(mode) {
    if (!activeDocumentId) {
        setResult("aiResult", "Select a document from the library first.", "error");
        return;
    }

    const question = document.getElementById("studentQuestion").value.trim();
    const language = document.getElementById("studyLanguage").value;
    const body = {
        language,
        question,
        assignment_question: question,
    };

    setResult("aiResult", `Generating ${mode} via Gemini...`, "");

    try {
        const data = await apiJSON(`/documents/${activeDocumentId}/ai/${mode}`, body);

        if (!data.success) {
            setResult("aiResult", data.message, "error");
            return;
        }

        displayAIOutput(mode, data.output, data.provider, data.model);
        await viewDocument(activeDocumentId);
    } catch (error) {
        setResult("aiResult", error.message || "AI generation failed.", "error");
    }
}

async function updateSharing() {
    if (!activeDocumentId) {
        return;
    }

    const payload = {
        visibility: document.getElementById("shareVisibility").value,
        subject_tag: document.getElementById("shareSubject").value.trim(),
        course_code: document.getElementById("shareCourse").value.trim(),
    };

    try {
        const data = await apiJSON(`/documents/${activeDocumentId}/sharing`, payload, "PUT");
        setResult("uploadResult", data.success ? "Sharing settings updated." : data.message, data.success ? "success" : "error");
        await Promise.all([loadDocuments(), loadFeed()]);
        await viewDocument(activeDocumentId);
    } catch (error) {
        setResult("uploadResult", error.message || "Could not update sharing settings.", "error");
    }
}

async function createPrivateLink() {
    if (!activeDocumentId) {
        setResult("aiResult", "Select a document first.", "error");
        return;
    }

    try {
        const data = await apiJSON(`/documents/${activeDocumentId}/private-link`, {});

        if (!data.success) {
            setResult("aiResult", data.message, "error");
            return;
        }

        const link = `${location.origin}${location.pathname}${data.share_path}`;
        
        // Render a beautiful interactive link box in aiResult
        const result = document.getElementById("aiResult");
        result.className = "output-box success";
        result.style.minHeight = "auto";
        result.innerHTML = `
            <h3>🔗 Private Link Created</h3>
            <p>Anyone with this link can view this document, even without an account.</p>
            <div style="display:flex; gap:10px; margin-top:10px;">
                <input type="text" id="privateLinkInput" value="${escapeHTML(link)}" readonly style="flex:1;">
                <button class="button primary-button" onclick="copyPrivateLink()" id="copyLinkBtn" style="border-radius:8px;">Copy</button>
            </div>
        `;
    } catch (error) {
        setResult("aiResult", error.message || "Could not create private link.", "error");
    }
}

function copyPrivateLink() {
    const input = document.getElementById("privateLinkInput");
    if (!input) return;
    input.select();
    navigator.clipboard.writeText(input.value);
    const btn = document.getElementById("copyLinkBtn");
    if (btn) {
        btn.textContent = "Copied!";
        setTimeout(() => { btn.textContent = "Copy"; }, 2000);
    }
}

async function loadFeed() {
    const subject = document.getElementById("feedSubject")?.value.trim() || "";
    const course = document.getElementById("feedCourse")?.value.trim() || "";
    const params = new URLSearchParams();

    if (subject) {
        params.set("subject", subject);
    }

    if (course) {
        params.set("course", course);
    }

    const listElement = document.getElementById("feedList");

    try {
        const query = params.toString() ? `?${params.toString()}` : "";
        const data = await apiFetch(`/feed${query}`);

        if (!data.success) {
            listElement.innerHTML = `<div class="empty-state">${escapeHTML(data.message)}</div>`;
            return;
        }

        if (!data.items.length) {
            listElement.innerHTML = '<div class="empty-state">No public study materials yet.</div>';
            return;
        }

        listElement.innerHTML = data.items.map(renderDocumentCard).join("");
    } catch (error) {
        listElement.innerHTML = '<div class="empty-state">Could not load public feed.</div>';
    }
}

async function starDocument(id) {
    try {
        const data = await apiJSON(`/documents/${id}/star`, {});

        if (!data.success) {
            setResult("uploadResult", data.message, "error");
            return;
        }

        await Promise.all([loadDocuments(), loadFeed()]);
        
        // If the starred document is the currently viewed one, refresh view
        if (activeDocumentId === id) {
            await viewDocument(id);
        }
    } catch (error) {
        setResult("uploadResult", error.message || "Could not star this document.", "error");
    }
}

async function loadSharedFromHash() {
    if (!location.hash.startsWith("#shared=")) {
        return;
    }

    const token = location.hash.replace("#shared=", "");

    try {
        const data = await apiFetch(`/shared/${token}`);

        if (data.success) {
            activeDocumentId = data.document.id;
            activeDocumentTitle = data.document.title;
            activeDocumentText = data.document.extracted_text || "";
            
            showSection("workspace");
            documentActiveUI(data.document);
            renderDocumentPreview(data.document, [], false);
            
            // Clean up hash share query safely
            location.hash = "workspace";
        }
    } catch (error) {
        setResult("backendResult", "Shared link could not be loaded.", "error");
    }
}

async function testBackend() {
    try {
        const data = await apiFetch("/");
        setResult("backendResult", `${data.message} (${data.status})`, "success");
    } catch (error) {
        setResult("backendResult", "Could not connect to backend. Run uvicorn main:app --reload.", "error");
    }
}

async function checkAIStatus() {
    try {
        const data = await apiFetch("/ai/status");
        setResult("aiStatusResult", `${data.ai_provider} / ${data.model} / ${data.status}`, "success");
    } catch (error) {
        setResult("aiStatusResult", "Could not check AI status.", "error");
    }
}

async function checkSupabaseStatus() {
    try {
        const data = await apiFetch("/supabase/status");
        setResult("supabaseResult", data.message, data.connected ? "success" : "error");
    } catch (error) {
        setResult("supabaseResult", "Could not check Supabase status.", "error");
    }
}

// -------------------------------------------------------------
// Upgraded Dynamic Handlers: Dragover, Markdown, theme, widgets
// -------------------------------------------------------------

function showSection(sectionId) {
    const sections = document.querySelectorAll("main > .section");
    sections.forEach(s => {
        if (s.id === sectionId) {
            s.classList.add("active");
        } else {
            s.classList.remove("active");
        }
    });

    const navLinks = document.querySelectorAll(".nav-links a");
    navLinks.forEach(link => {
        if (link.getAttribute("href") === `#${sectionId}`) {
            link.classList.add("active-nav-link");
        } else {
            link.classList.remove("active-nav-link");
        }
    });
}

function initTheme() {
    const toggle = document.getElementById("themeToggle");
    if (!toggle) return;

    const savedTheme = localStorage.getItem("study_center_theme") || "light";
    document.documentElement.setAttribute("data-theme", savedTheme);
    toggle.textContent = savedTheme === "dark" ? "☀" : "☾";

    toggle.addEventListener("click", () => {
        const currentTheme = document.documentElement.getAttribute("data-theme");
        const newTheme = currentTheme === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", newTheme);
        localStorage.setItem("study_center_theme", newTheme);
        toggle.textContent = newTheme === "dark" ? "☀" : "☾";
    });
}

function initDropZone() {
    const dropZone = document.getElementById("dropZone");
    const fileInput = document.getElementById("pdfFile");
    const fileInfo = document.getElementById("fileInfo");

    if (!dropZone || !fileInput) return;

    dropZone.addEventListener("click", () => fileInput.click());

    dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("dragover");
    });

    dropZone.addEventListener("dragleave", () => {
        dropZone.classList.remove("dragover");
    });

    dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropZone.classList.remove("dragover");
        if (e.dataTransfer.files.length) {
            fileInput.files = e.dataTransfer.files;
            updateFileInfo();
        }
    });

    fileInput.addEventListener("change", updateFileInfo);

    function updateFileInfo() {
        if (fileInput.files.length) {
            fileInfo.textContent = `${fileInput.files[0].name} (${(fileInput.files[0].size / 1024 / 1024).toFixed(2)} MB)`;
            fileInfo.style.color = "var(--green)";
        } else {
            fileInfo.textContent = "No file selected";
            fileInfo.style.color = "var(--muted)";
        }
    }
}

function renderMarkdown(text) {
    if (!text) return "";

    let html = escapeHTML(text);

    // Code blocks
    html = html.replace(/```([\s\S]*?)```/g, (match, code) => {
        return `<pre class="code-block"><code>${code.trim()}</code></pre>`;
    });

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Bold
    html = html.replace(/\*\*([\s\S]*?)\*\"/g, '<strong>$1</strong>');
    html = html.replace(/\*\*([\s\S]*?)\*\*/g, '<strong>$1</strong>');

    // Headers
    html = html.replace(/^### (.*?)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.*?)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.*?)$/gm, '<h1>$1</h1>');

    // Lists
    html = html.replace(/^(?:\-|\*)\s+(.*?)$/gm, '<li>$1</li>');
    html = html.replace(/^\d+\.\s+(.*?)$/gm, '<li>$1</li>');

    return html;
}

function displayAIOutput(mode, text, provider, model) {
    const result = document.getElementById("aiResult");
    result.className = "output-box success";
    result.style.minHeight = "auto";

    let jsonData = null;
    try {
        let cleanText = text.trim();
        if (cleanText.startsWith("```json")) {
            cleanText = cleanText.substring(7);
        }
        if (cleanText.endsWith("```")) {
            cleanText = cleanText.substring(0, cleanText.length - 3);
        }
        jsonData = JSON.parse(cleanText.trim());
    } catch (e) {
        jsonData = null;
    }

    const headerHTML = `
        <div class="ai-output-header">
            <strong>${escapeHTML(mode.toUpperCase())}</strong>
            <span class="ai-meta">via ${escapeHTML(provider)} (${escapeHTML(model)})</span>
        </div>
    `;

    if (jsonData && mode === "flashcards" && Array.isArray(jsonData)) {
        result.innerHTML = headerHTML + renderInteractiveFlashcards(jsonData);
        currentFlashcardIndex = 0;
    } else if (jsonData && mode === "quiz" && Array.isArray(jsonData)) {
        quizQuestions = jsonData;
        currentQuizIndex = 0;
        quizScore = 0;
        result.innerHTML = headerHTML + renderInteractiveQuiz();
    } else {
        result.innerHTML = headerHTML + `<div class="ai-markdown-content">${renderMarkdown(text)}</div>`;
    }
}

// Global window mappings for callbacks
window.moveFlashcard = moveFlashcard;
window.selectQuizOption = selectQuizOption;
window.advanceQuiz = advanceQuiz;
window.restartQuiz = restartQuiz;
window.copyPrivateLink = copyPrivateLink;
window.loadAIOutputToWidget = loadAIOutputToWidget;
window.signup = signup;
window.login = login;
window.logout = logout;
window.saveProfile = saveProfile;
window.uploadPDF = uploadPDF;
window.viewDocument = viewDocument;
window.starDocument = starDocument;
window.updateSharing = updateSharing;
window.createPrivateLink = createPrivateLink;
window.loadFeed = loadFeed;
window.showFullDocumentText = showFullDocumentText;
window.testBackend = testBackend;
window.checkAIStatus = checkAIStatus;
window.checkSupabaseStatus = checkSupabaseStatus;

document.addEventListener("DOMContentLoaded", async () => {
    getClientId();
    initTheme();
    initDropZone();
    
    // Router init
    const initialHash = window.location.hash.replace("#", "") || "home";
    showSection(initialHash);
    
    updateSessionUI();
    await Promise.all([loadProfile(), loadDocuments(), loadFeed(), loadSharedFromHash()]);
});
