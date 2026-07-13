const getBaseUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const queryApi = params.get("api");
    if (queryApi) {
        try {
            const url = new URL(queryApi);
            const hostname = url.hostname;
            const isLocal = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "";
            const isSameOrigin = url.origin === window.location.origin;
            const isKnownCloud = hostname.endsWith(".onrender.com") || hostname.endsWith(".railway.app") || hostname.endsWith(".supabase.co") || hostname.endsWith("onrender.com") || hostname.endsWith("railway.app") || hostname === "nexgrade.online" || hostname.endsWith(".nexgrade.online");
            if (isLocal || isSameOrigin || isKnownCloud || confirm(`Do you trust this API backend server?\n\n${queryApi}`)) {
                localStorage.setItem("study_center_api_url", queryApi);
            } else {
                console.warn("Blocked untrusted API URL parameter:", queryApi);
            }
        } catch (e) {
            console.warn("Invalid API URL parameter:", queryApi);
        }
        const urlWithoutQuery = window.location.protocol + "//" + window.location.host + window.location.pathname + window.location.hash;
        window.history.replaceState({ path: urlWithoutQuery }, "", urlWithoutQuery);
    }
    const savedApi = localStorage.getItem("study_center_api_url");
    if (savedApi) return savedApi;

    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
        return "http://127.0.0.1:8000";
    }
    // Custom domain — point to Render backend
    if (host === "nexgrade.online" || host === "www.nexgrade.online") {
        return "https://nexgrade-api.onrender.com";
    }
    return window.location.origin;
};
const API_BASE_URL = getBaseUrl();
const TOKEN_KEY = "study_center_access_token";
const USER_KEY = "study_center_user";
const CLIENT_ID_KEY = "study_center_client_id";



let activeDocumentId = null;
let activeDocumentText = "";
let activeDocumentTitle = "";

let currentFlashcardIndex = 0;
let flashcardData = [];
let quizQuestions = [];
let currentQuizIndex = 0;
let quizScore = 0;

// ─────────────────────────────────────────────
// CORE UTILITIES
// ─────────────────────────────────────────────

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

function isAdmin() {
    const user = getUser();
    return !!(user && user.is_admin);
}

function updateSessionUI() {
    const user = getUser();
    const avatarText = document.getElementById("navAvatarText");
    const avatarStatus = document.getElementById("navAvatarStatus");
    const dropdownEmail = document.getElementById("navDropdownEmail");
    const dropdownAuthLink = document.getElementById("navAuthLink");
    const navLinks = document.getElementById("navLinks");
    const statusSection = document.getElementById("status");

    if (user) {
        if (avatarText) {
            const displayName = user.full_name || user.email;
            const nameChar = (displayName || "U").substring(0, 1).toUpperCase();
            avatarText.textContent = nameChar;
        }
        if (avatarStatus) {
            avatarStatus.style.backgroundColor = "#22c55e"; // Active Green
        }
        if (dropdownEmail) {
            dropdownEmail.textContent = user.full_name || user.email;
        }
        if (dropdownAuthLink) {
            dropdownAuthLink.textContent = "🚪 Sign Out";
            dropdownAuthLink.onclick = (e) => {
                e.preventDefault();
                closeNavDropdown();
                logout();
            };
            dropdownAuthLink.href = "#";
        }
    } else {
        if (avatarText) avatarText.textContent = "G";
        if (avatarStatus) avatarStatus.style.backgroundColor = "#9ca3af"; // Inactive Grey
        if (dropdownEmail) dropdownEmail.textContent = "Guest mode";
        if (dropdownAuthLink) {
            dropdownAuthLink.textContent = "🚪 Sign In";
            dropdownAuthLink.onclick = (e) => {
                e.preventDefault();
                closeNavDropdown();
                showLoginOverlay();
            };
            dropdownAuthLink.href = "#";
        }
    }

    // Admin status check
    const existingAdminLink = document.getElementById("adminStatusNavLink");
    if (isAdmin()) {
        if (statusSection) statusSection.style.removeProperty("display");
        if (!existingAdminLink && navLinks) {
            const link = document.createElement("a");
            link.href = "#status";
            link.id = "adminStatusNavLink";
            link.textContent = "⚙ Status";
            navLinks.appendChild(link);
        }
    } else {
        if (statusSection) statusSection.style.display = "none";
        if (existingAdminLink) existingAdminLink.remove();
        if (window.location.hash === "#status") {
            window.location.hash = "#home";
        }
    }
}

async function updateDashboardContent() {
    const user = getUser();
    const isGuest = localStorage.getItem("study_center_guest") === "true";
    const nameEl = document.getElementById("dashboardUserName");
    
    if (nameEl) {
        if (user) {
            nameEl.textContent = user.full_name || user.email.split("@")[0];
        } else if (isGuest) {
            nameEl.textContent = "Guest Student";
        }
    }

    renderDashboardRecentSets();
    renderDashboardTrendingNotes();
}

function renderDashboardRecentSets() {
    const list = document.getElementById("dashboardRecentSets");
    if (!list) return;
    if (!allDocumentsCache.length) {
        list.innerHTML = `
            <div class="empty-state" style="padding:32px; border:1px dashed var(--border); border-radius:var(--radius); text-align:center; background:var(--surface);">
                <p style="font-size:0.85rem; color:var(--muted); margin-bottom:12px;">No documents in your library yet.</p>
                <a href="#workspace" class="button primary-button" style="min-height:32px; padding:0 12px; font-size:0.8rem; font-weight:800; text-decoration:none; display:inline-flex; align-items:center;">Upload First PDF</a>
            </div>
        `;
        return;
    }
    
    const recent = allDocumentsCache.slice(0, 3);
    list.innerHTML = recent.map(doc => {
        const safeId = escapeHTML(doc.id);
        return `
            <div style="background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); padding:16px; display:flex; flex-direction:column; gap:10px; transition:border-color var(--transition);" class="recent-set-card">
                <div style="display:flex; justify-content:space-between; align-items:start;">
                    <div>
                        <h4 style="font-size:0.95rem; font-weight:800; margin:0; color:var(--charcoal); cursor:pointer;" onclick="openDocFromDashboard('${safeId}')">${escapeHTML(doc.title)}</h4>
                        <span style="font-size:0.75rem; color:var(--muted); font-weight:700;">${escapeHTML(doc.subject_tag || "No subject")} · ${escapeHTML(doc.course_code || "No course")}</span>
                    </div>
                    <span style="font-size:0.75rem; font-weight:bold; color:var(--muted);">★ ${doc.star_count || 0}</span>
                </div>
                <div style="display:flex; gap:8px; border-top:1px solid var(--border); padding-top:10px; margin-top:4px;">
                    <button class="button secondary-button" style="min-height:28px; padding:0 10px; font-size:0.78rem; font-weight:800; border-radius:6px;" onclick="viewDocTool('${safeId}', 'summary')">📄 Summary</button>
                    <button class="button secondary-button" style="min-height:28px; padding:0 10px; font-size:0.78rem; font-weight:800; border-radius:6px;" onclick="viewDocTool('${safeId}', 'flashcards')">🗂️ Flashcards</button>
                    <button class="button secondary-button" style="min-height:28px; padding:0 10px; font-size:0.78rem; font-weight:800; border-radius:6px;" onclick="viewDocTool('${safeId}', 'quiz')">✏️ Quiz</button>
                </div>
            </div>
        `;
    }).join("");
}

async function renderDashboardTrendingNotes() {
    const list = document.getElementById("dashboardTrendingNotes");
    if (!list) return;
    try {
        const data = await apiFetch("/feed");
        const items = data.items || data.documents || [];
        if (!data.success || !items.length) {
            list.innerHTML = `
                <div class="empty-state" style="padding:32px; border:1px dashed var(--border); border-radius:var(--radius); text-align:center; background:var(--surface);">
                    <p style="font-size:0.85rem; color:var(--muted);">No shared notes trending yet.</p>
                </div>
            `;
            return;
        }
        
        const trending = [...items]
            .sort((a, b) => (b.star_count || 0) - (a.star_count || 0))
            .slice(0, 3);
            
        list.innerHTML = trending.map(doc => {
            const author = doc.profiles ? (doc.profiles.full_name || "Student") : "Student";
            const safeId = escapeHTML(doc.id);
            return `
                <div style="background:var(--surface); border:1px solid var(--border); border-radius:var(--radius); padding:16px; display:flex; flex-direction:column; gap:6px;" class="recent-set-card">
                    <h4 style="font-size:0.95rem; font-weight:800; margin:0; color:var(--charcoal); cursor:pointer;" onclick="openDocFromDashboard('${safeId}')">${escapeHTML(doc.title)}</h4>
                    <p style="font-size:0.75rem; color:var(--muted); margin:0;">By: <strong>${escapeHTML(author)}</strong></p>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:0.75rem; color:var(--muted); font-weight:700;">
                        <span>${escapeHTML(doc.subject_tag || "No subject")}</span>
                        <span style="color:var(--gold);">★ ${doc.star_count || 0}</span>
                    </div>
                </div>
            `;
        }).join("");
    } catch (error) {
        list.innerHTML = '<div class="empty-state">Could not load trending notes.</div>';
    }
}

async function openDocFromDashboard(docId) {
    window.location.hash = "#workspace";
    await viewDocument(docId);
}

async function viewDocTool(docId, toolMode) {
    window.location.hash = "#workspace";
    await viewDocument(docId);
    
    setTimeout(() => {
        const toolBtn = document.querySelector(`.workspace-tool-card[data-tool="${toolMode}"]`);
        if (toolBtn) {
            toolBtn.click();
        }
    }, 150);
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
    if (!dateValue) return "Unknown date";
    return new Date(dateValue).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
    });
}

function setResult(elementId, message, type = "") {
    const element = document.getElementById(elementId);
    if (!element) return;
    element.textContent = message;
    element.className = `result-box ${type}`;
}

// ─────────────────────────────────────────────
// API HELPERS
// ─────────────────────────────────────────────

async function apiFetch(path, options = {}) {
    const headers = {
        ...(options.headers || {}),
        "X-Client-Id": getClientId(),
    };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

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
        const errMsg = (data && data.message) ? data.message : `Request failed with status ${response.status}`;
        throw new Error(errMsg);
    }

    return data;
}

async function apiJSON(path, body, method = "POST") {
    return apiFetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
}

// ─────────────────────────────────────────────
// SPA ROUTER
// ─────────────────────────────────────────────

function showSection(sectionId) {
    document.querySelectorAll("main > .section").forEach(s => {
        if (s.id === sectionId) {
            s.classList.add("active");
        } else {
            s.classList.remove("active");
        }
    });

    document.querySelectorAll(".nav-links a").forEach(link => {
        if (link.getAttribute("href") === `#${sectionId}`) {
            link.classList.add("active-nav-link");
        } else {
            link.classList.remove("active-nav-link");
        }
    });

    if (sectionId === "home") {
        updateDashboardContent();
    }
}

function initRouter() {
    const loggedIn = getUser();
    const guestActive = localStorage.getItem("study_center_guest") === "true";

    const getHash = () => {
        const h = window.location.hash.replace("#", "") || "home";
        return h === "auth" ? "home" : h;
    };

    if (loggedIn || guestActive) {
        document.body.classList.remove("gateway-active");
    } else {
        document.body.classList.add("gateway-active");
        window.location.hash = "#home";
        switchAuthView("login");
    }

    // Load initial section
    showSection(getHash());

    window.addEventListener("hashchange", () => {
        let hash = getHash();
        
        // Handle direct links or legacy calls to #auth
        if (window.location.hash === "#auth" || hash === "auth") {
            window.location.hash = "#home";
            showLoginOverlay();
            return;
        }

        const loggedIn = getUser();
        const guestActive = localStorage.getItem("study_center_guest") === "true";

        if (!loggedIn && !guestActive) {
            document.body.classList.add("gateway-active");
            window.location.hash = "#home";
            showSection("home");
            switchAuthView("login");
            return;
        }
        
        const protectedRoutes = ["profile"];
        if (protectedRoutes.includes(hash) && !loggedIn) {
            localStorage.removeItem("study_center_guest");
            document.body.classList.add("gateway-active");
            window.location.hash = "#home";
            setTimeout(() => {
                setResult("authResult", "Please sign in or create a student account to customize your profile settings.", "error");
                const resBox = document.getElementById("authResult");
                if (resBox) resBox.style.display = "block";
            }, 100);
            return;
        }

        document.body.classList.remove("gateway-active");

        if (["home", "workspace", "library", "feed", "profile", "status"].includes(hash)) {
            document.body.classList.remove("zen-active");
            document.querySelectorAll(".zen-toggle-btn").forEach(btn => {
                btn.textContent = "🧘 Zen Mode";
            });
        }
        if (!hash.startsWith("shared=")) {
            showSection(hash);
        }
    });
}

// ─────────────────────────────────────────────
// THEME TOGGLE
// ─────────────────────────────────────────────

function initTheme() {
    const toggle = document.getElementById("themeToggle");
    if (!toggle) return;

    const savedTheme = localStorage.getItem("study_center_theme") || "light";
    document.documentElement.setAttribute("data-theme", savedTheme);
    toggle.textContent = savedTheme === "dark" ? "☀" : "☾";

    toggle.addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme");
        const next = current === "dark" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem("study_center_theme", next);
        toggle.textContent = next === "dark" ? "☀" : "☾";
    });
}

// ─────────────────────────────────────────────
// DRAG & DROP UPLOAD ZONE
// ─────────────────────────────────────────────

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
        if (fileInput.files.length && fileInfo) {
            fileInfo.textContent = `${fileInput.files[0].name} (${(fileInput.files[0].size / 1024 / 1024).toFixed(2)} MB)`;
            fileInfo.style.color = "var(--green)";
        } else if (fileInfo) {
            fileInfo.textContent = "No file selected";
            fileInfo.style.color = "var(--muted)";
        }
    }
}

// ─────────────────────────────────────────────
// SMART ROUTING — Start Studying button
// ─────────────────────────────────────────────

function handleStartStudying() {
    const user = getUser();
    if (user) {
        // Already logged in → go straight to workspace
        window.location.hash = "#workspace";
    } else {
        // Not logged in → go to sign-in page (show login view)
        window.location.hash = "#auth";
        switchAuthView("login");
    }
}

// ─────────────────────────────────────────────
// AUTH VIEW SWITCHER (Facebook-style toggle)
// ─────────────────────────────────────────────

function switchAuthView(view) {
    const loginView  = document.getElementById("authViewLogin");
    const signupView = document.getElementById("authViewSignup");
    const result     = document.getElementById("authResult");
    const resultSu   = document.getElementById("authResultSignup");

    if (view === "signup") {
        if (loginView)  loginView.style.display  = "none";
        if (signupView) signupView.style.display = "flex";
    } else {
        if (signupView) signupView.style.display = "none";
        if (loginView)  loginView.style.display  = "flex";
    }
}

function continueAsGuest() {
    localStorage.setItem("study_center_guest", "true");
    document.body.classList.remove("gateway-active");
    updateSessionUI();
    window.location.hash = "#home";
    showSection("home");
}

async function signup() {
    const payload = {
        full_name:  document.getElementById("signupName")?.value.trim(),
        email:      document.getElementById("signupEmail")?.value.trim(),
        password:   document.getElementById("signupPassword")?.value,
        university: document.getElementById("signupUniversity")?.value.trim(),
        major:      document.getElementById("signupMajor")?.value.trim(),
    };

    if (!payload.full_name || !payload.email || !payload.password) {
        showAuthResult("Please enter your name, email, and password.", "error");
        return;
    }

    try {
        const data = await apiJSON("/auth/signup", payload);
        showAuthResult(data.message, data.success ? "success" : "error");
        if (data.success) setTimeout(() => switchAuthView("login"), 1800);
    } catch (error) {
        showAuthResult(error.message || "Signup failed.", "error");
    }
}

async function login() {
    const payload = {
        email:    document.getElementById("loginEmail")?.value.trim(),
        password: document.getElementById("loginPassword")?.value,
    };

    if (!payload.email || !payload.password) {
        showAuthResult("Please enter your email and password.", "error");
        return;
    }

    try {
        const data = await apiJSON("/auth/login", payload);
        if (!data.success) { showAuthResult(data.message, "error"); return; }
        localStorage.setItem(TOKEN_KEY, data.access_token);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        localStorage.removeItem("study_center_guest");
        updateSessionUI();
        showAuthResult("Welcome back! Redirecting...", "success");
        setTimeout(() => {
            document.body.classList.remove("gateway-active");
            window.location.hash = "#home";
            showSection("home");
        }, 900);
        await Promise.all([loadProfile(), loadDocuments()]);
    } catch (error) {
        showAuthResult(error.message || "Login failed.", "error");
    }
}

function showAuthResult(message, type) {
    // Show the result box that belongs to the currently visible view
    const loginVisible = document.getElementById("authViewLogin")?.style.display !== "none";
    const boxId = loginVisible ? "authResult" : "authResultSignup";
    const box = document.getElementById(boxId);
    if (!box) return;
    box.textContent = message;
    box.className = `result-box ${type}`;
    box.style.display = "block";
}

function logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem("study_center_guest");
    document.body.classList.add("gateway-active");
    updateSessionUI();
    window.location.hash = "#home";
    switchAuthView("login");
    showAuthResult("You have been signed out.", "success");
    loadDocuments();
}

function triggerSignIn() {
    showLoginOverlay();
}

function showLoginOverlay() {
    // Clear guest mode so the router guard allows the login overlay to stay visible
    localStorage.removeItem("study_center_guest");
    updateSessionUI();
    document.body.classList.add("gateway-active");
    window.location.hash = "#home";
    showSection("home");
    switchAuthView("login");
    // Auto-focus email field for convenience
    setTimeout(() => {
        const emailField = document.getElementById("loginEmail");
        if (emailField) emailField.focus();
    }, 150);
}

// ─────────────────────────────────────────────
// PROFILE
// ─────────────────────────────────────────────

async function loadProfile() {
    const profilePanel = document.querySelector("#profile .panel");
    if (!getToken()) {
        if (profilePanel) {
            profilePanel.innerHTML = `
                <div class="guest-warning">
                    <span style="font-size:3rem; display:block; margin-bottom:15px;">🔒</span>
                    <h3>Profiles require an account</h3>
                    <p>Sign in or create a student account to customize your profile and track earned stars.</p>
                    <a href="#home" onclick="triggerSignIn();" class="button primary-button" style="display:inline-flex; margin-top:10px;">Sign In / Sign Up</a>
                </div>
            `;
        }
        return;
    }

    try {
        if (profilePanel && (profilePanel.querySelector(".guest-warning") || !document.getElementById("profileName"))) {
            profilePanel.innerHTML = `
                <div class="profile-stars-pill" id="profileStars">★ Total Stars: 0</div>
                <input id="profileName" type="text" placeholder="Full name">
                <input id="profileUniversity" type="text" placeholder="University">
                <input id="profileMajor" type="text" placeholder="Major">
                <textarea id="profileBio" rows="4" placeholder="Short bio"></textarea>
                <button class="button primary-button" type="button" onclick="saveProfile()">Save profile</button>
                <div id="profileResult" class="result-box">Profile status will appear here.</div>
            `;
        }

        const data = await apiFetch("/profile");
        if (!data.success || !data.profile) return;

        document.getElementById("profileName").value = data.profile.full_name || "";
        document.getElementById("profileUniversity").value = data.profile.university || "";
        document.getElementById("profileMajor").value = data.profile.major || "";
        document.getElementById("profileBio").value = data.profile.bio || "";
        const starsPill = document.getElementById("profileStars");
        if (starsPill) starsPill.textContent = `★ Total Stars: ${data.profile.total_stars || 0}`;

        // Cache the full name in local storage user object
        const user = getUser();
        if (user && data.profile.full_name) {
            user.full_name = data.profile.full_name;
            localStorage.setItem(USER_KEY, JSON.stringify(user));
            updateSessionUI();
        }
    } catch (error) {
        console.warn("Profile load error:", error.message);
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

        // Cache the updated full name in local storage user object
        const user = getUser();
        if (user && payload.full_name) {
            user.full_name = payload.full_name;
            localStorage.setItem(USER_KEY, JSON.stringify(user));
            updateSessionUI();
        }

        await loadProfile();
    } catch (error) {
        setResult("profileResult", error.message || "Please log in first.", "error");
    }
}

// ─────────────────────────────────────────────
// PDF UPLOAD
// ─────────────────────────────────────────────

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

    const uploadBtn = document.getElementById("uploadBtn");
    const uploadBtnText = document.getElementById("uploadBtnText");
    if (uploadBtn) uploadBtn.disabled = true;
    if (uploadBtnText) uploadBtnText.textContent = "Uploading & Extracting Text (Please wait)...";
    setResult("uploadResult", "Reading file, uploading to database, and parsing pages (large texts can take up to 30-60s)...", "");

    try {
        const data = await apiFetch("/upload-pdf", { method: "POST", body: formData });
        if (!data.success) {
            setResult("uploadResult", data.message || "Upload failed.", "error");
            return;
        }
        setResult("uploadResult", `✅ Uploaded ${data.filename}. Pages: ${data.pages}. Characters: ${data.characters}.`, "success");
        fileInput.value = "";
        const fileInfo = document.getElementById("fileInfo");
        if (fileInfo) { fileInfo.textContent = "No file selected"; fileInfo.style.color = "var(--muted)"; }
        await Promise.all([loadDocuments(), loadFeed()]);
        if (data.document_id) await viewDocument(data.document_id);
    } catch (error) {
        setResult("uploadResult", error.message || "Upload failed. Is the backend running?", "error");
    } finally {
        if (uploadBtn) uploadBtn.disabled = false;
        if (uploadBtnText) uploadBtnText.textContent = "Upload & Extract Text";
    }
}

// ─────────────────────────────────────────────
// DOCUMENT LIBRARY
// ─────────────────────────────────────────────

let allDocumentsCache = [];

async function loadDocuments() {
    const listElement = document.getElementById("documentsList");
    if (!listElement) return;
    try {
        const data = await apiFetch("/documents");
        if (!data.success) {
            listElement.innerHTML = `<div class="empty-state">${escapeHTML(data.message)}</div>`;
            return;
        }
        allDocumentsCache = data.documents || [];
        renderDocumentsList(allDocumentsCache);
    } catch (error) {
        listElement.innerHTML = '<div class="empty-state">Could not load documents. Make sure the backend is running.</div>';
    }
}

function renderDocumentsList(docs) {
    const listElement = document.getElementById("documentsList");
    if (!listElement) return;
    if (!docs.length) {
        listElement.innerHTML = '<div class="empty-state">No matching documents found.</div>';
        return;
    }
    listElement.innerHTML = docs.map(renderDocumentCard).join("");
}

function handleNavSearch() {
    const query = document.getElementById("navSearchInput").value.trim().toLowerCase();
    
    // Auto-navigate to library to show search results
    if (window.location.hash !== "#library") {
        window.location.hash = "#library";
    }
    
    const filtered = allDocumentsCache.filter(doc => {
        const title = (doc.title || "").toLowerCase();
        const tag = (doc.subject_tag || "").toLowerCase();
        const course = (doc.course_code || "").toLowerCase();
        return title.includes(query) || tag.includes(query) || course.includes(query);
    });
    
    renderDocumentsList(filtered);
}

function toggleNavDropdown(event) {
    event.stopPropagation();
    const menu = document.getElementById("navDropdownMenu");
    if (!menu) return;
    const isShowing = menu.style.display === "block";
    menu.style.display = isShowing ? "none" : "block";
}

function closeNavDropdown() {
    const menu = document.getElementById("navDropdownMenu");
    if (menu) menu.style.display = "none";
}

// Auto-close nav dropdown on page clicks
window.addEventListener("click", () => {
    closeNavDropdown();
});

function renderDocumentCard(doc) {
    const visibility = doc.visibility || "private";
    const tag = doc.subject_tag || "No subject";
    const course = doc.course_code || "No course";
    const starClass = doc.is_starred ? "starred" : "";
    const starText = doc.is_starred ? "★ Starred" : "☆ Star";

    let authorHTML = "";
    if (doc.profiles && doc.profiles.full_name) {
        const univ = doc.profiles.university ? ` (${escapeHTML(doc.profiles.university)})` : "";
        authorHTML = `<p style="font-size:0.82rem; margin-top:4px; color:var(--muted);">By: <strong>${escapeHTML(doc.profiles.full_name)}</strong>${escapeHTML(univ)}</p>`;
    }

    const safeId = escapeHTML(doc.id);
    return `
        <article class="document-card">
            <div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <span class="tag">${escapeHTML(visibility)}</span>
                    <span style="font-size:0.82rem; font-weight:bold; color:var(--muted);">★ ${doc.star_count || 0}</span>
                </div>
                <h3>${escapeHTML(doc.title)}</h3>
                <p>${escapeHTML(tag)} / ${escapeHTML(course)}</p>
                ${authorHTML}
                <p style="font-size:0.8rem; margin-top:8px;">Uploaded ${formatDate(doc.created_at)}</p>
            </div>
            <div class="card-actions">
                <button class="button secondary-button" type="button" onclick="viewDocument('${safeId}')">View</button>
                <button class="button secondary-button ${starClass}" type="button" onclick="starDocument('${safeId}')">${starText}</button>
            </div>
        </article>
    `;
}

async function viewDocument(id, shouldRedirect = true) {
    const previewElement = document.getElementById("documentPreview");
    if (!previewElement) return;
    previewElement.innerHTML = '<div class="result-box">Loading document...</div>';

    try {
        const data = await apiFetch(`/documents/${id}`);
        if (!data.success) {
            previewElement.innerHTML = `<div class="result-box error">${escapeHTML(data.message)}</div>`;
            return;
        }
        const doc = data.document;
        activeDocumentId = doc.id;
        activeDocumentTitle = doc.title;
        activeDocumentText = doc.extracted_text || "";
        currentDocumentAIOutputs = data.ai_outputs || [];

        if (shouldRedirect) {
            window.location.hash = "workspace";
        }
        documentActiveUI(doc);
        renderDocumentPreview(doc, currentDocumentAIOutputs, false);
    } catch (error) {
        previewElement.innerHTML = `<div class="result-box error">${escapeHTML(error.message)}</div>`;
    }
}

function documentActiveUI(doc) {
    const titleEl = document.getElementById("activeDocumentTitle");
    const metaEl = document.getElementById("activeDocumentMeta");
    if (titleEl) titleEl.textContent = doc.title;
    if (metaEl) metaEl.textContent = `${doc.subject_tag || "No subject"} / ${doc.course_code || "No course"} / ${doc.visibility}`;
}

function renderDocumentPreview(doc, outputs, showAll) {
    const previewElement = document.getElementById("documentPreview");
    const shouldTruncate = activeDocumentText.length > 1000 && !showAll;
    const text = shouldTruncate ? `${activeDocumentText.slice(0, 1000)}...` : activeDocumentText;

    const outputCards = outputs.length
        ? outputs.map((output, idx) => `
            <article class="ai-history-card" onclick="openSavedAIOutput(${idx})" style="cursor:pointer; border-color:var(--border); transition:transform var(--transition), border-color var(--transition);">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; pointer-events:none;">
                    <span class="tag">${escapeHTML(output.mode.toUpperCase())}</span>
                    <span style="font-size:0.78rem; color:var(--muted);">${formatDate(output.created_at)}</span>
                </div>
                <pre style="max-height:80px; overflow:hidden; pointer-events:none; font-family:inherit; font-size:0.86rem; color:var(--muted);">${escapeHTML(output.output_text.length > 180 ? output.output_text.slice(0, 180) + "..." : output.output_text)}</pre>
            </article>
        `).join("")
        : '<div class="empty-state">No AI outputs yet. Generate a study mode above.</div>';

    previewElement.innerHTML = `
        <article class="preview-card">
            <div class="preview-heading">
                <p class="eyebrow">Extracted text preview</p>
                <h2>${escapeHTML(doc.title)}</h2>
                ${doc.file_url ? `<p><a href="${escapeHTML(doc.file_url)}" target="_blank" style="color:var(--accent); text-decoration:underline; font-size:0.85rem;">Open raw PDF ↗</a></p>` : ""}
            </div>
            <pre>${escapeHTML(text || "No extracted text found.")}</pre>
            <div class="share-controls">
                <select id="shareVisibility">
                    <option value="private" ${doc.visibility === "private" ? "selected" : ""}>Private</option>
                    <option value="public" ${doc.visibility === "public" ? "selected" : ""}>Public Feed</option>
                </select>
                <input id="shareSubject" type="text" value="${escapeHTML(doc.subject_tag || "")}" placeholder="Subject">
                <input id="shareCourse" type="text" value="${escapeHTML(doc.course_code || "")}" placeholder="Course">
                <button class="button secondary-button" type="button" onclick="updateSharing()">Save sharing</button>
            </div>
            ${shouldTruncate ? '<button class="button secondary-button" type="button" style="margin-top:12px;" onclick="showFullDocumentText()">Show full text</button>' : ""}
        </article>
        <div class="ai-history">
            <h3>Saved AI outputs</h3>
            <p style="font-size:0.85rem; color:var(--muted); margin-bottom:8px;">💡 Click any card below to launch its interactive study view page.</p>
            ${outputCards}
        </div>
    `;
}

function openSavedAIOutput(idx) {
    const output = currentDocumentAIOutputs[idx];
    if (!output) return;
    displayAIOutput(output.mode, output.output_text, output.provider, output.model);
}

function showFullDocumentText() {
    if (!activeDocumentId) return;
    apiFetch(`/documents/${activeDocumentId}`).then(data => {
        if (data.success) renderDocumentPreview(data.document, data.ai_outputs || [], true);
    });
}

// ─────────────────────────────────────────────
// AI STUDY MODES
// ─────────────────────────────────────────────

async function generateAI(mode) {
    if (!activeDocumentId) {
        setResult("aiResult", "Select a document from the library first.", "error");
        return;
    }
    const questionEl = document.getElementById("studentQuestion");
    const question = questionEl ? questionEl.value.trim() : "";
    const language = document.getElementById("studyLanguage").value;
    const flashcardCount = document.getElementById("flashcardCount")?.value || "12";
    const body = { language, question, flashcard_count: parseInt(flashcardCount, 10) };

    const resultBox = document.getElementById("aiResult");
    if (resultBox) {
        resultBox.className = "output-box";
        resultBox.innerHTML = `
            <div class="shimmer-loader">
                <div class="shimmer-line title"></div>
                <div class="shimmer-line desc-1"></div>
                <div class="shimmer-line desc-2"></div>
                <div style="font-size:0.85rem; font-weight:700; color:var(--accent); margin-top:8px; animation:timerPulse 1.5s infinite ease-in-out;">
                    Analyzing document and generating ${mode}...
                </div>
            </div>
        `;
    }

    try {
        const data = await apiJSON(`/documents/${activeDocumentId}/ai/${mode}`, body);
        if (!data.success) {
            setResult("aiResult", data.message, "error");
            return;
        }
        displayAIOutput(mode, data.output, data.provider, data.model);
        await viewDocument(activeDocumentId, false);
    } catch (error) {
        setResult("aiResult", error.message || "AI generation failed.", "error");
    }
}

let currentDocumentAIOutputs = [];
let masteredCards = new Set();
let reviewCards = new Set();

function displayAIOutput(mode, text, provider, model) {
    let providerLabel = provider;
    if (provider && provider.toLowerCase().includes("local-fallback")) {
        providerLabel = "Built-in Study Engine";
    }

    // Try parsing JSON array for flashcards and quiz
    let jsonData = null;
    try {
        let clean = text.trim();
        if (clean.startsWith("```json")) clean = clean.slice(7);
        if (clean.startsWith("```")) clean = clean.slice(3);
        if (clean.endsWith("```")) clean = clean.slice(0, -3);
        jsonData = JSON.parse(clean.trim());
    } catch (e) {
        jsonData = null;
    }

    if (mode === "summary") {
        openSummaryPage(text, providerLabel, model);
    } else if (mode === "flashcards") {
        const cards = (jsonData && Array.isArray(jsonData)) ? jsonData : [];
        openFlashcardsPage(cards, providerLabel, model);
    } else if (mode === "quiz") {
        const questions = (jsonData && Array.isArray(jsonData)) ? jsonData : [];
        openQuizPage(questions, providerLabel, model);
    } else if (mode === "qa") {
        openQAPage(text, providerLabel, model);
    }
}

// ─────────────────────────────────────────────
// SUB-PAGE 1: SUMMARY
// ─────────────────────────────────────────────

function openSummaryPage(text, provider, model) {
    const titleEl = document.getElementById("summaryDocTitle");
    const metaEl = document.getElementById("summaryDocMeta");
    const contentEl = document.getElementById("summaryContentArea");
    if (titleEl) titleEl.textContent = activeDocumentTitle;
    if (metaEl) metaEl.style.display = "none";
    if (contentEl) contentEl.innerHTML = renderMarkdown(text);
    window.location.hash = "#study-summary";
}

function copySummaryToClipboard() {
    const area = document.getElementById("summaryContentArea");
    if (!area) return;
    navigator.clipboard.writeText(area.innerText);
    alert("Summary copied to clipboard! 📋");
}

// ─────────────────────────────────────────────
// SUB-PAGE 2: FLASHCARDS (Quizlet Focus Mode)
// ─────────────────────────────────────────────

function openFlashcardsPage(cards, provider, model) {
    flashcardData = cards;
    currentFlashcardIndex = 0;
    masteredCards.clear();
    reviewCards.clear();

    const titleEl = document.getElementById("flashcardsDocTitle");
    const metaEl = document.getElementById("flashcardsDocMeta");
    if (titleEl) titleEl.textContent = activeDocumentTitle;
    if (metaEl) metaEl.style.display = "none";

    renderFlashcardDeck();
    updateFlashcardStats();
    window.location.hash = "#study-flashcards";
}

function renderFlashcardDeck() {
    const area = document.getElementById("flashcardsContainerArea");
    if (!area) return;

    if (!flashcardData || !flashcardData.length) {
        area.innerHTML = "<div class='empty-state'>No flashcards generated. Try uploading a text-based document.</div>";
        return;
    }

    const slideHTML = flashcardData.map((card, i) => `
        <div class="flashcard-slide ${i === 0 ? "active" : ""}" id="fc-slide-${i}">
            <div class="flashcard" id="fc-${i}" onclick="flipCard(${i})">
                <div class="flashcard-front">
                    <span style="position:absolute; top:12px; right:16px; font-size:0.78rem; color:var(--muted); font-weight:800; background:var(--surface2); padding:2px 8px; border-radius:10px; border:1px solid var(--border);">${i + 1} / ${flashcardData.length}</span>
                    <span class="card-label">Term / Concept</span>
                    <p class="card-text" style="font-size:1.4rem; font-weight:800; margin:10px 0;">${escapeHTML(card.question || "")}</p>
                    <span class="card-hint">Click card to reveal definition</span>
                </div>
                <div class="flashcard-back">
                    <span style="position:absolute; top:12px; right:16px; font-size:0.78rem; color:var(--muted); font-weight:800; background:var(--surface2); padding:2px 8px; border-radius:10px; border:1px solid var(--border);">${i + 1} / ${flashcardData.length}</span>
                    <span class="card-label" style="background:var(--green-soft); color:var(--green); border-color:var(--green);">Definition</span>
                    <p class="card-text" style="font-size:1.05rem; font-weight:500; line-height:1.6; max-height:150px; overflow-y:auto; padding:0 10px;">${escapeHTML(card.answer || "")}</p>
                    <span class="card-hint">Click card to flip back</span>
                </div>
            </div>
        </div>
    `).join("");

    area.innerHTML = `
        <div class="flashcard-container" style="margin-top:0;">
            <div class="flashcards-wrapper">${slideHTML}</div>
            
            <!-- Quizlet Sorting Controls -->
            <div style="display:flex; justify-content:center; gap:16px; margin:24px 0; align-items:center; flex-wrap:wrap;">
                <button class="button secondary-button" style="border-radius:24px; border-color:var(--accent); color:var(--accent); min-height:42px; padding:0 20px; font-weight:800; font-size:0.88rem; display:flex; align-items:center; gap:6px;" onclick="markCard(currentFlashcardIndex, 'review')">
                    <span>🔴</span> Still Learning
                </button>
                <button class="button primary-button" style="border-radius:24px; background:var(--green); border-color:var(--green); color:white; min-height:42px; padding:0 20px; font-weight:800; font-size:0.88rem; display:flex; align-items:center; gap:6px;" onclick="markCard(currentFlashcardIndex, 'master')">
                    <span>🟢</span> Mastered
                </button>
            </div>

            <div class="carousel-controls" style="margin-top:10px; border-top:1.5px solid var(--border); padding-top:16px;">
                <button class="button secondary-button nav-btn" onclick="moveFlashcard(-1)">← Prev</button>
                <span class="carousel-indicator" id="fcIndicator">Card 1 of ${flashcardData.length}</span>
                <button class="button secondary-button nav-btn" onclick="moveFlashcard(1)">Next →</button>
            </div>
        </div>
    `;
}

function flipCard(index) {
    const card = document.getElementById(`fc-${index}`);
    if (card) card.classList.toggle("flipped");
}

function moveFlashcard(direction) {
    const slides = document.querySelectorAll(".flashcard-slide");
    const indicator = document.getElementById("fcIndicator");
    if (!slides.length) return;

    slides[currentFlashcardIndex].classList.remove("active");
    const leaving = document.getElementById(`fc-${currentFlashcardIndex}`);
    if (leaving) leaving.classList.remove("flipped");

    currentFlashcardIndex = (currentFlashcardIndex + direction + slides.length) % slides.length;
    slides[currentFlashcardIndex].classList.add("active");
    if (indicator) indicator.textContent = `Card ${currentFlashcardIndex + 1} of ${slides.length}`;
}

function markCard(index, status) {
    if (status === 'master') {
        masteredCards.add(index);
        reviewCards.delete(index);
    } else {
        reviewCards.add(index);
        masteredCards.delete(index);
    }
    updateFlashcardStats();
    setTimeout(() => moveFlashcard(1), 250);
}

function updateFlashcardStats() {
    const total = flashcardData.length || 1;
    const mastered = masteredCards.size;
    const review = reviewCards.size;

    const countMastered = document.getElementById("fcCountMastered");
    const countReview = document.getElementById("fcCountReview");
    const fill = document.getElementById("fcProgressBar");
    const pct = document.getElementById("fcProgressPercent");

    if (countMastered) countMastered.textContent = mastered;
    if (countReview) countReview.textContent = review;

    const progress = Math.round((mastered / total) * 100);
    if (fill) fill.style.width = `${progress}%`;
    if (pct) pct.textContent = `${progress}%`;
}

// Keyboard shortcuts for flashcard focus mode
window.addEventListener("keydown", (e) => {
    if (window.location.hash !== "#study-flashcards") return;
    if (e.code === "Space") {
        e.preventDefault();
        flipCard(currentFlashcardIndex);
    } else if (e.code === "ArrowLeft") {
        moveFlashcard(-1);
    } else if (e.code === "ArrowRight") {
        moveFlashcard(1);
    }
});

// ─────────────────────────────────────────────
// SUB-PAGE 3: INTERACTIVE QUIZ
// ─────────────────────────────────────────────

let userQuizAnswers = [];

function openQuizPage(questions, provider, model) {
    quizQuestions = questions;
    currentQuizIndex = 0;
    quizScore = 0;
    userQuizAnswers = [];

    const titleEl = document.getElementById("quizDocTitle");
    const metaEl = document.getElementById("quizDocMeta");
    const scoreEl = document.getElementById("quizHeaderScore");

    if (titleEl) titleEl.textContent = activeDocumentTitle;
    if (metaEl) metaEl.style.display = "none";
    if (scoreEl) scoreEl.textContent = `Score: 0/${quizQuestions.length}`;

    renderQuizQuestionOnPage();
    window.location.hash = "#study-quiz";
}

function renderQuizQuestionOnPage() {
    const container = document.getElementById("quizContainerArea");
    if (!container) return;

    if (!quizQuestions || !quizQuestions.length) {
        container.innerHTML = "<div class='empty-state'>No quiz questions generated. Try uploading a text-based document.</div>";
        return;
    }

    if (currentQuizIndex >= quizQuestions.length) {
        const pct = Math.round((quizScore / quizQuestions.length) * 100);
        let emoji = "🎓";
        let title = "Quiz Completed!";
        if (pct >= 85) { emoji = "🏆"; title = "Outstanding Performance!"; }
        else if (pct >= 50) { emoji = "👏"; title = "Great Attempt!"; }

        const reviewHTML = quizQuestions.map((q, idx) => {
            const ua = userQuizAnswers[idx];
            const isCorrect = ua ? ua.isCorrect : false;
            const chosenText = ua ? ua.selected : "No answer";
            
            return `
                <div style="padding:16px; border:1.5px solid var(--border); border-radius:var(--radius); background:var(--surface2); text-align:left; display:flex; flex-direction:column; gap:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-size:0.78rem; font-weight:800; color:var(--muted);">QUESTION ${idx + 1} OF ${quizQuestions.length}</span>
                        <span class="tag" style="background:${isCorrect ? "var(--green-soft)" : "var(--accent-soft)"}; color:${isCorrect ? "var(--green)" : "var(--accent)"}; font-weight:800; font-size:0.75rem; border-color:${isCorrect ? "var(--green)" : "var(--accent)"}; margin:0;">
                            ${isCorrect ? "✓ CORRECT" : "✗ INCORRECT"}
                        </span>
                    </div>
                    <strong style="font-size:0.95rem; color:var(--charcoal); font-weight:700; display:block;">${escapeHTML(q.question)}</strong>
                    <div style="font-size:0.85rem; line-height:1.5; margin-top:4px;">
                        <div style="color:${isCorrect ? "var(--green)" : "var(--accent)"}; font-weight:700;">• Your Answer: ${escapeHTML(chosenText)}</div>
                        ${!isCorrect ? `<div style="color:var(--green); font-weight:700; margin-top:2px;">• Correct Answer: ${escapeHTML(q.answer)}</div>` : ""}
                    </div>
                </div>
            `;
        }).join("");

        container.innerHTML = `
            <div class="quiz-results" style="max-width:680px; margin:0 auto; display:flex; flex-direction:column; gap:20px;">
                <div style="text-align:center;">
                    <span class="results-emoji" style="font-size:3.5rem; display:block; margin-bottom:10px;">${emoji}</span>
                    <h2 style="margin-bottom:8px;">${title}</h2>
                    <p class="results-score" style="font-size:1.1rem; margin-bottom:16px;">You scored <strong>${quizScore}</strong> out of <strong>${quizQuestions.length}</strong> (${pct}%)</p>
                    <div class="results-actions" style="display:flex; gap:12px; justify-content:center; margin-bottom:24px;">
                        <button class="button primary-button" onclick="retakeQuiz()">Retake Quiz</button>
                        <a href="#workspace" class="button secondary-button">Return to Workspace</a>
                    </div>
                </div>
                
                <div style="border-top:1.5px solid var(--border); padding-top:24px;">
                    <h3 style="margin-bottom:16px; font-weight:800; text-align:left;">📝 Question Review</h3>
                    <div style="display:flex; flex-direction:column; gap:12px;">
                        ${reviewHTML}
                    </div>
                </div>
            </div>
        `;
        return;
    }

    const q = quizQuestions[currentQuizIndex];
    const progress = Math.round((currentQuizIndex / quizQuestions.length) * 100);

    const optionsHTML = q.options.map((opt, idx) => {
        const letter = String.fromCharCode(65 + idx);
        return `
            <button class="quiz-option" onclick="submitQuizAnswer(${idx}, this)" type="button">
                <span class="opt-letter">${letter}</span>
                <span class="opt-text">${escapeHTML(opt)}</span>
            </button>
        `;
    }).join("");

    container.innerHTML = `
        <div class="quiz-progress-bar">
            <div class="quiz-progress-fill" style="width:${progress}%;"></div>
        </div>
        <div class="quiz-header">
            <span class="quiz-num">Question ${currentQuizIndex + 1} of ${quizQuestions.length}</span>
        </div>
        <h3 class="quiz-question">${escapeHTML(q.question)}</h3>
        <div class="quiz-options">${optionsHTML}</div>
        <div id="quizFeedbackArea" class="quiz-feedback" style="display:none;"></div>
        <button class="button primary-button next-btn" id="quizNextBtn" onclick="advanceQuiz()" style="display:none;">Next Question →</button>
    `;
}

function submitQuizAnswer(selectedIdx, btn) {
    document.querySelectorAll(".quiz-option").forEach(optBtn => {
        optBtn.disabled = true;
    });

    const q = quizQuestions[currentQuizIndex];
    const selectedText = q.options[selectedIdx];
    const isCorrect = selectedText === q.answer;

    userQuizAnswers.push({
        selected: selectedText,
        isCorrect: isCorrect
    });

    const feedback = document.getElementById("quizFeedbackArea");
    const nextBtn = document.getElementById("quizNextBtn");

    if (isCorrect) {
        quizScore++;
        btn.classList.add("correct");
        playCorrectSound();
        if (feedback) {
            feedback.className = "quiz-feedback success";
            feedback.textContent = "✓ Correct! Great job.";
        }
    } else {
        btn.classList.add("incorrect");
        playIncorrectSound();
        if (feedback) {
            feedback.className = "quiz-feedback error";
            feedback.textContent = `✗ Incorrect. The correct answer is: ${q.answer}`;
        }
        document.querySelectorAll(".quiz-option").forEach(optBtn => {
            const optText = optBtn.querySelector(".opt-text").textContent;
            if (optText === q.answer) optBtn.classList.add("correct");
        });
    }

    if (feedback) feedback.style.display = "block";
    if (nextBtn) nextBtn.style.display = "inline-flex";

    const scoreEl = document.getElementById("quizHeaderScore");
    if (scoreEl) scoreEl.textContent = `Score: ${quizScore}/${quizQuestions.length}`;
}

function advanceQuiz() {
    currentQuizIndex++;
    renderQuizQuestionOnPage();
}

function retakeQuiz() {
    currentQuizIndex = 0;
    quizScore = 0;
    userQuizAnswers = [];
    const scoreEl = document.getElementById("quizHeaderScore");
    if (scoreEl) scoreEl.textContent = `Score: 0/${quizQuestions.length}`;
    renderQuizQuestionOnPage();
}

// ─────────────────────────────────────────────
// SUB-PAGE 4: Q&A MESSAGE SANDBOX
// ─────────────────────────────────────────────

function openQAPage(initialAnswer, provider, model) {
    const titleEl = document.getElementById("qaDocTitle");
    const metaEl = document.getElementById("qaDocMeta");
    if (titleEl) titleEl.textContent = activeDocumentTitle;
    if (metaEl) metaEl.style.display = "none";

    const history = document.getElementById("qaChatHistory");
    if (history) {
        history.innerHTML = `
            <div style="display:flex; gap:12px; align-items:flex-start;">
                <span style="font-size:1.5rem; background:var(--accent-soft); border-radius:50%; width:38px; height:38px; display:flex; align-items:center; justify-content:center;">🤖</span>
                <div style="flex:1;">
                    <strong style="display:block; margin-bottom:4px; font-size:0.85rem; color:var(--muted);">Gemini Study Helper</strong>
                    <p style="margin:0; font-size:0.95rem;">Hello! I am ready to answer any questions about the document. Ask me anything below.</p>
                </div>
            </div>
        `;
    }

    if (initialAnswer) {
        const questionEl = document.getElementById("studentQuestion");
        const studentQ = (questionEl ? questionEl.value.trim() : "") || "What are the main concepts?";
        appendQAMessage("student", studentQ);
        appendQAMessage("gemini", initialAnswer);
    }

    window.location.hash = "#study-qa";
}

function appendQAMessage(sender, text) {
    const history = document.getElementById("qaChatHistory");
    if (!history) return;

    const isStudent = sender === "student";
    const avatar = isStudent ? "🎓" : "🤖";
    const name = isStudent ? "You" : "Gemini Study Helper";
    const bg = isStudent ? "rgba(40,35,30,0.05)" : "transparent";

    const contentHTML = isStudent
        ? `<p style="margin:0; font-size:0.95rem; white-space:pre-wrap;">${escapeHTML(text)}</p>`
        : `<div class="ai-markdown-content">${renderMarkdown(text)}</div>`;

    const msgHTML = `
        <div style="display:flex; gap:12px; align-items:flex-start; background:${bg}; padding:10px; border-radius:var(--radius);">
            <span style="font-size:1.5rem; background:var(--accent-soft); border-radius:50%; width:38px; height:38px; display:flex; align-items:center; justify-content:center;">${avatar}</span>
            <div style="flex:1;">
                <strong style="display:block; margin-bottom:4px; font-size:0.85rem; color:var(--muted);">${name}</strong>
                ${contentHTML}
            </div>
        </div>
    `;

    history.insertAdjacentHTML("beforeend", msgHTML);
    history.scrollTop = history.scrollHeight;
}

async function sendFollowUpQA() {
    const input = document.getElementById("qaInputBox");
    if (!input) return;
    const question = input.value.trim();
    if (!question) return;

    appendQAMessage("student", question);
    input.value = "";

    const history = document.getElementById("qaChatHistory");
    const loadingId = `qa-loading-${Date.now()}`;
    const loadingHTML = `
        <div id="${loadingId}" style="display:flex; gap:12px; align-items:flex-start; padding:10px;">
            <span style="font-size:1.5rem; background:var(--accent-soft); border-radius:50%; width:38px; height:38px; display:flex; align-items:center; justify-content:center;">🤖</span>
            <div style="flex:1;">
                <strong style="display:block; margin-bottom:4px; font-size:0.85rem; color:var(--muted);">Gemini Study Helper</strong>
                <div class="spinner" style="width:20px; height:20px; border-width:2px;"></div>
            </div>
        </div>
    `;
    if (history) {
        history.insertAdjacentHTML("beforeend", loadingHTML);
        history.scrollTop = history.scrollHeight;
    }

    try {
        const data = await apiJSON(`/documents/${activeDocumentId}/ai/qa`, {
            language: document.getElementById("studyLanguage").value,
            question: question
        });

        const loadEl = document.getElementById(loadingId);
        if (loadEl) loadEl.remove();

        if (data.success) {
            appendQAMessage("gemini", data.output);
            await viewDocument(activeDocumentId, false);
        } else {
            appendQAMessage("gemini", `Error: ${data.message}`);
        }
    } catch (e) {
        const loadEl = document.getElementById(loadingId);
        if (loadEl) loadEl.remove();
        appendQAMessage("gemini", `Error: ${e.message}`);
    }
}

function clearQAChat() {
    const history = document.getElementById("qaChatHistory");
    if (history) {
        history.innerHTML = `
            <div style="display:flex; gap:12px; align-items:flex-start;">
                <span style="font-size:1.5rem; background:var(--accent-soft); border-radius:50%; width:38px; height:38px; display:flex; align-items:center; justify-content:center;">🤖</span>
                <div style="flex:1;">
                    <strong style="display:block; margin-bottom:4px; font-size:0.85rem; color:var(--muted);">Gemini Study Helper</strong>
                    <p style="margin:0; font-size:0.95rem;">Sandbox cleared. Ask me any study question about this document.</p>
                </div>
            </div>
        `;
    }
}

// ─────────────────────────────────────────────
// MARKDOWN RENDERER (Simple)
// ─────────────────────────────────────────────

function renderMarkdown(text) {
    if (!text) return "";

    // Escape HTML but preserve structure
    const escape = s => s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");

    const lines = text.split("\n");
    let html = "";
    let inList = false;
    let inOrderedList = false;
    let inTable = false;
    let tableRows = [];
    let inBlockquote = false;

    const flushList = () => {
        if (inList) { html += "</ul>"; inList = false; }
        if (inOrderedList) { html += "</ol>"; inOrderedList = false; }
    };
    const flushTable = () => {
        if (!inTable || tableRows.length === 0) return;
        let thead = "";
        let tbody = "";
        tableRows.forEach((row, i) => {
            const cells = row.split("|").map(c => c.trim()).filter(c => c !== "");
            if (i === 0) {
                thead = "<thead><tr>" + cells.map(c => `<th>${renderInline(c)}</th>`).join("") + "</tr></thead>";
            } else if (i === 1 && /^[-:\s|]+$/.test(row)) {
                // Separator row – skip
            } else {
                tbody += "<tr>" + cells.map(c => `<td>${renderInline(c)}</td>`).join("") + "</tr>";
            }
        });
        html += `<table class="md-table">${thead}<tbody>${tbody}</tbody></table>`;
        tableRows = [];
        inTable = false;
    };
    const flushBlockquote = () => {
        if (inBlockquote) { html += "</blockquote>"; inBlockquote = false; }
    };

    const renderInline = (s) => {
        s = escape(s);
        s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        s = s.replace(/\*(.+?)\*/g, "<em>$1</em>");
        s = s.replace(/`(.+?)`/g, "<code>$1</code>");
        // **Term** — definition (definition term style)
        s = s.replace(/^<strong>([^<]+)<\/strong>\s*[—–-]+\s*/,
            "<strong class=\"md-term\">$1</strong><span class=\"md-dash\"> — </span>");
        return s;
    };

    for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        const line = raw.trim();

        // Horizontal rule
        if (/^---+$/.test(line)) {
            flushList(); flushTable(); flushBlockquote();
            html += "<hr class=\"md-hr\">";
            continue;
        }

        // Table row
        if (line.startsWith("|")) {
            flushList(); flushBlockquote();
            inTable = true;
            tableRows.push(line);
            continue;
        } else if (inTable) {
            flushTable();
        }

        // Blockquote
        if (line.startsWith("> ")) {
            flushList();
            if (!inBlockquote) { html += "<blockquote class=\"md-callout\">"; inBlockquote = true; }
            html += `<p>${renderInline(line.slice(2))}</p>`;
            continue;
        } else if (inBlockquote) {
            flushBlockquote();
        }

        // Headings
        if (/^### /.test(line)) {
            flushList();
            html += `<h3 class="md-h3">${renderInline(line.slice(4))}</h3>`;
            continue;
        }
        if (/^## /.test(line)) {
            flushList();
            html += `<h2 class="md-h2">${renderInline(line.slice(3))}</h2>`;
            continue;
        }
        if (/^# /.test(line)) {
            flushList();
            html += `<h1 class="md-h1">${renderInline(line.slice(2))}</h1>`;
            continue;
        }

        // Unordered list
        if (/^[-*]\s/.test(line)) {
            if (!inList) { html += "<ul class=\"md-ul\">"; inList = true; }
            html += `<li>${renderInline(line.replace(/^[-*]\s/, ""))}</li>`;
            continue;
        }

        // Ordered list
        if (/^\d+\.\s/.test(line)) {
            if (!inOrderedList) { html += "<ol class=\"md-ol\">"; inOrderedList = true; }
            html += `<li>${renderInline(line.replace(/^\d+\.\s/, ""))}</li>`;
            continue;
        }

        // Flush lists when we leave them
        flushList();

        // Empty line = paragraph break
        if (line === "") {
            html += "<div class=\"md-spacer\"></div>";
            continue;
        }

        // Regular paragraph
        html += `<p class="md-p">${renderInline(line)}</p>`;
    }

    flushList();
    flushTable();
    flushBlockquote();

    return html;
}

// ─────────────────────────────────────────────
// SHARING, STARS, FEED
// ─────────────────────────────────────────────

async function updateSharing() {
    if (!activeDocumentId) return;
    const payload = {
        visibility: document.getElementById("shareVisibility").value,
        subject_tag: document.getElementById("shareSubject").value.trim(),
        course_code: document.getElementById("shareCourse").value.trim(),
    };
    try {
        const data = await apiJSON(`/documents/${activeDocumentId}/sharing`, payload, "PUT");
        setResult("uploadResult", data.success ? "Sharing settings updated." : data.message, data.success ? "success" : "error");
        await Promise.all([loadDocuments(), loadFeed()]);
        await viewDocument(activeDocumentId, false);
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
        const result = document.getElementById("aiResult");
        result.className = "output-box success";
        result.innerHTML = `
            <h3 style="margin:0 0 10px;">🔗 Private Link Created</h3>
            <p style="font-size:0.9rem;">Anyone with this link can view this document without an account.</p>
            <div style="display:flex; gap:10px; margin-top:10px;">
                <input type="text" id="privateLinkInput" value="${escapeHTML(link)}" readonly style="flex:1;">
                <button class="button primary-button" onclick="copyPrivateLink()" id="copyLinkBtn" style="border-radius:8px; flex-shrink:0;">Copy</button>
            </div>
        `;
    } catch (error) {
        setResult("aiResult", error.message || "Could not create private link.", "error");
    }
}

function copyPrivateLink() {
    const input = document.getElementById("privateLinkInput");
    if (!input) return;
    navigator.clipboard.writeText(input.value).catch(() => {
        input.select();
        document.execCommand("copy");
    });
    const btn = document.getElementById("copyLinkBtn");
    if (btn) { btn.textContent = "Copied!"; setTimeout(() => { btn.textContent = "Copy"; }, 2000); }
}

async function loadFeed() {
    const subject = document.getElementById("feedSubject")?.value.trim() || "";
    const course = document.getElementById("feedCourse")?.value.trim() || "";
    const params = new URLSearchParams();
    if (subject) params.set("subject", subject);
    if (course) params.set("course", course);
    const listElement = document.getElementById("feedList");
    if (!listElement) return;

    try {
        const query = params.toString() ? `?${params}` : "";
        const data = await apiFetch(`/feed${query}`);
        if (!data.success) {
            listElement.innerHTML = `<div class="empty-state">${escapeHTML(data.message)}</div>`;
            return;
        }
        if (!data.items.length) {
            listElement.innerHTML = '<div class="empty-state">No public study materials yet. Upload a PDF and set it to Public!</div>';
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
        if (activeDocumentId === id) await viewDocument(id);
    } catch (error) {
        console.warn("Star error:", error.message);
    }
}

async function loadSharedFromHash() {
    if (!location.hash.startsWith("#shared=")) return;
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
        }
    } catch (error) {
        setResult("backendResult", "Shared link could not be loaded.", "error");
    }
}

// ─────────────────────────────────────────────
// STATUS CHECKS
// ─────────────────────────────────────────────

async function testBackend() {
    try {
        const data = await apiFetch("/");
        setResult("backendResult", `${data.message} (${data.status})`, "success");
    } catch (error) {
        setResult("backendResult", "Could not connect to backend. Run: uvicorn main:app --reload", "error");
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

// ─────────────────────────────────────────────
// ZEN MODE AND SYNTHESIZED SOUNDS
// ─────────────────────────────────────────────

let audioCtx = null;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
        audioCtx.resume();
    }
}

function playTone(freq, type, duration) {
    initAudio();
    if (!audioCtx) return;
    
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
}

function playCorrectSound() {
    playTone(523.25, "sine", 0.15); // C5
    setTimeout(() => playTone(659.25, "sine", 0.15), 80); // E5
    setTimeout(() => playTone(783.99, "sine", 0.35), 160); // G5
}

function playIncorrectSound() {
    playTone(220.00, "sine", 0.22); // A3
    setTimeout(() => playTone(207.65, "sine", 0.35), 180); // G#3
}

function toggleZenMode() {
    document.body.classList.toggle("zen-active");
    const isZen = document.body.classList.contains("zen-active");
    document.querySelectorAll(".zen-toggle-btn").forEach(btn => {
        btn.textContent = isZen ? "🧘 Leave Zen" : "🧘 Zen Mode";
    });
}

function openQAPageDirect() {
    if (!activeDocumentId) {
        setResult("aiResult", "Select a document from the library first.", "error");
        return;
    }
    openQAPage(null, null, null);
}


// ─────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────

function dismissOnboarding() {
    const guide = document.getElementById("onboardingGuide");
    if (guide) {
        guide.style.display = "none";
        localStorage.setItem("study_center_onboarding_dismissed", "true");
    }
}

function checkOnboardingState() {
    const guide = document.getElementById("onboardingGuide");
    if (guide) {
        const dismissed = localStorage.getItem("study_center_onboarding_dismissed");
        if (dismissed === "true") {
            guide.style.display = "none";
        }
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    getClientId();
    initTheme();
    await handleEmailConfirmation();   // process confirmation link before routing
    initRouter();
    initDropZone();
    updateSessionUI();
    checkOnboardingState();
    await Promise.all([loadProfile(), loadDocuments(), loadFeed(), loadSharedFromHash()]);
});

// ─────────────────────────────────────────────
// EMAIL CONFIRMATION HANDLER
// ─────────────────────────────────────────────

async function handleEmailConfirmation() {
    // Supabase sends confirmation tokens in the URL hash as:
    // #access_token=...&refresh_token=...&type=signup
    // OR as query params when using PKCE: ?token_hash=...&type=signup
    // OR with an error: #error=...&error_code=otp_expired...

    const hash = window.location.hash;
    const params = new URLSearchParams(window.location.search);

    // --- Handle error landing (e.g. expired link) ---
    if (hash.includes("error=") || params.get("error_code")) {
        const errorDesc = params.get("error_description") || "Email confirmation failed. The link may have expired.";
        const friendlyMsg = decodeURIComponent(errorDesc).replace(/\+/g, " ");

        // Clean URL without exposing error params
        window.history.replaceState({}, "", window.location.pathname);

        // Show a toast notification
        showConfirmationToast(
            "⚠️ Confirmation Failed",
            friendlyMsg + " Please sign in and request a new confirmation email.",
            "error"
        );
        return;
    }

    // --- Handle successful confirmation via URL hash (#access_token=...) ---
    if (hash.includes("access_token=")) {
        const hashParams = new URLSearchParams(hash.slice(1));
        const accessToken = hashParams.get("access_token");
        const type = hashParams.get("type");

        if (accessToken && type === "signup") {
            // Clean the URL immediately so tokens are not exposed
            window.history.replaceState({}, "", window.location.pathname);

            try {
                // Exchange the token for full session data via backend
                const data = await apiJSON("/auth/verify-token", { token: accessToken });
                if (data.success && data.user) {
                    localStorage.setItem(TOKEN_KEY, accessToken);
                    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
                    localStorage.removeItem("study_center_guest");
                    showConfirmationToast(
                        "✅ Email Confirmed!",
                        `Welcome to NexGrade, ${data.user.full_name || data.user.email}! Your account is now active.`,
                        "success"
                    );
                }
            } catch (e) {
                // Token may already be valid — store it and let session reload handle it
                localStorage.setItem(TOKEN_KEY, accessToken);
                showConfirmationToast(
                    "✅ Email Confirmed!",
                    "Your email has been confirmed. Welcome to NexGrade!",
                    "success"
                );
            }
        }
    }
}

function showConfirmationToast(title, message, type) {
    // Remove any existing confirmation toast
    const existing = document.getElementById("confirmationToast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.id = "confirmationToast";
    const bgColor = type === "success" ? "var(--emerald, #10b981)" : "var(--warning, #f59e0b)";
    toast.style.cssText = `
        position: fixed;
        top: 24px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 99999;
        background: ${bgColor};
        color: #fff;
        padding: 16px 28px;
        border-radius: 14px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.22);
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-width: 420px;
        width: 90%;
        animation: slideInDown 0.4s cubic-bezier(0.34,1.56,0.64,1) both;
        font-family: inherit;
    `;
    toast.innerHTML = `
        <strong style="font-size:1rem;">${title}</strong>
        <span style="font-size:0.85rem; opacity:0.92;">${message}</span>
    `;

    // Inject animation keyframe if not already present
    if (!document.getElementById("toastAnimStyle")) {
        const style = document.createElement("style");
        style.id = "toastAnimStyle";
        style.textContent = `@keyframes slideInDown { from { opacity: 0; transform: translateX(-50%) translateY(-24px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }`;
        document.head.appendChild(style);
    }

    document.body.appendChild(toast);

    // Auto-dismiss after 7 seconds
    setTimeout(() => {
        toast.style.transition = "opacity 0.5s ease";
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 500);
    }, 7000);
}
