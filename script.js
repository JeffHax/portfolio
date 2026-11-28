// ACCESS SYSTEM


// SUPABASE AUTHENTICATION

const SUPABASE_URL = "https://xuczroycozcgrygvbepm.supabase.co";
const SUPABASE_KEY = "sb_publishable_M1zs9o4_ye0rc0uW3sjD_w_pBDMHX2v";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

let viewerMode = true;

const accessScreen = document.getElementById("access-screen");
const loginForm = document.getElementById("owner-login-form");

document.getElementById("owner-btn").onclick = () => {
    document.getElementById("access-buttons").hidden = true;
    loginForm.hidden = false;
    document.getElementById("owner-email").focus();
};

document.getElementById("viewer-btn").onclick = () => {
    enterPortfolio(true);
};

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("owner-email").value;
    const password = document.getElementById("owner-password").value;

    const errorElement = document.getElementById("auth-error");
    const loginButton = document.getElementById("login-btn");

    errorElement.textContent = "";
    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        errorElement.textContent = error.message;
        loginButton.disabled = false;
        loginButton.textContent = "Unlock Portfolio";
        return;
    }

    enterPortfolio(false);
});

function enterPortfolio(isViewer) {
    viewerMode = isViewer;
    accessScreen.style.display = "none";

    document.querySelector(".upload-button").style.display =
        viewerMode ? "none" : "inline-block";

    loadProjects();
}

// Restore an existing owner session
async function restoreSession() {
    const { data } = await supabaseClient.auth.getSession();

    if (data.session) {
        enterPortfolio(false);
    }
}

restoreSession();

// ===================================
// SLIDE NAVIGATION
// ===================================

const slides = document.querySelectorAll(".slide");
const dots = document.querySelectorAll(".dot");

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            const index = [...slides].indexOf(entry.target);

            dots.forEach(dot => dot.classList.remove("active"));
            dots[index]?.classList.add("active");
        }
    });
}, {
    threshold: 0.55
});

slides.forEach(slide => observer.observe(slide));


// ===================================
// PROJECT STORAGE (INDEXEDDB)
// ===================================


// ===================================
// SUPABASE PROJECT STORAGE
// ===================================

// ===================================
// UPLOAD FILES
// ===================================

const fileInput = document.getElementById("fileInput");

fileInput.addEventListener("change", async (event) => {
    const files = [...event.target.files];

    if (!files.length) return;

    if (viewerMode) {
        alert("Only the owner can upload projects.");
        fileInput.value = "";
        return;
    }

    const { data: userData, error: userError } =
        await supabaseClient.auth.getUser();

    if (userError || !userData.user) {
        alert("Please sign in again before uploading.");
        fileInput.value = "";
        return;
    }

    try {
        for (const file of files) {
            if (file.size > 50 * 1024 * 1024) {
                alert(file.name + " is larger than the 50 MB limit.");
                continue;
            }

            const safeName = file.name.replace(/[^\w.\-() ]/g, "_");
            const filePath = crypto.randomUUID() + "-" + safeName;

            // Upload the actual file to Supabase Storage
            const { error: uploadError } = await supabaseClient
                .storage
                .from("portfolio-projects")
                .upload(filePath, file, {
                    contentType: file.type || "application/octet-stream",
                    upsert: false
                });

            if (uploadError) {
                alert("Upload failed: " + uploadError.message);
                continue;
            }

            // Save the file information in the projects table
            const { error: databaseError } = await supabaseClient
                .from("projects")
                .insert({
                    name: file.name,
                    file_path: filePath,
                    type: file.type,
                    size: file.size
                });

            if (databaseError) {
                // Remove the uploaded file if saving its details failed
                await supabaseClient
                    .storage
                    .from("portfolio-projects")
                    .remove([filePath]);

                alert("Could not save project details: " + databaseError.message);
            }
        }

        await loadProjects();

    } catch (error) {
        alert("Something went wrong: " + error.message);
    }

    fileInput.value = "";
});


// ===================================
// LOAD PROJECTS
// ===================================

async function loadProjects() {
    const gallery = document.getElementById("gallery");

    gallery.innerHTML = "<p>Loading projects...</p>";

    const { data, error } = await supabaseClient
        .from("projects")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        gallery.innerHTML = "<p>Could not load projects: " +
            error.message + "</p>";
        return;
    }

    displayProjects(data || []);
}


// ===================================
// DISPLAY PROJECTS
// ===================================

function displayProjects(projects) {
    const gallery = document.getElementById("gallery");

    gallery.replaceChildren();

    if (projects.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";

        const symbol = document.createElement("span");
        symbol.textContent = "＋";

        const message = document.createElement("p");
        message.textContent = "Your projects will appear here.";

        const hint = document.createElement("small");
        hint.textContent = "Upload images, videos, audio, PDFs and more.";

        empty.append(symbol, message, hint);
        gallery.appendChild(empty);
        return;
    }

    projects.forEach(project => {
        const card = document.createElement("article");
        card.className = "project-card";

        const { data: publicData } = supabaseClient
            .storage
            .from("portfolio-projects")
            .getPublicUrl(project.file_path);

        const url = publicData.publicUrl;
        const preview = createPreview(project, url);

        const info = document.createElement("div");
        info.className = "project-info";

        const title = document.createElement("h3");
        title.textContent = project.name;

        const size = document.createElement("p");
        size.textContent = formatSize(project.size);

        info.append(title, size);

        if (!viewerMode) {
            const actions = document.createElement("div");
            actions.className = "project-actions";

            const download = document.createElement("a");
            download.href = url;
            download.download = project.name;
            download.textContent = "Download ↗";

            const remove = document.createElement("button");
            remove.textContent = "Delete";

            remove.addEventListener("click", () => {
                deleteProject(project.id, project.file_path);
            });

            actions.append(download, remove);
            info.appendChild(actions);
        }

        card.append(preview, info);
        gallery.appendChild(card);
    });
}


// ===================================
// FILE PREVIEWS
// ===================================

function createPreview(project, url) {
    const type = project.type || "";
    let element;

    if (type.startsWith("image/")) {
        element = document.createElement("img");
        element.src = url;
        element.alt = project.name;

    } else if (type.startsWith("video/")) {
        element = document.createElement("video");
        element.src = url;
        element.controls = true;
        element.preload = "metadata";
        element.playsInline = true;
        element.muted = true;

    } else if (type.startsWith("audio/")) {
        element = document.createElement("div");

        const audio = document.createElement("audio");
        audio.src = url;
        audio.controls = true;

        element.appendChild(audio);

    } else if (type === "application/pdf") {
        element = document.createElement("iframe");
        element.src = url;
        element.title = project.name;

    } else {
        element = document.createElement("div");
        element.textContent = "📁 " + project.name;
        element.style.display = "grid";
        element.style.placeItems = "center";
        element.style.color = "#b9a5ff";
        element.style.padding = "20px";
    }

    element.classList.add("project-preview");

    return element;
}


// ===================================
// DELETE PROJECT
// ===================================

async function deleteProject(id, filePath) {
    if (viewerMode) return;

    if (!confirm("Delete this project?")) return;

    // Remove the file from Supabase Storage
    const { error: storageError } = await supabaseClient
        .storage
        .from("portfolio-projects")
        .remove([filePath]);

    if (storageError) {
        alert("Could not delete file: " + storageError.message);
        return;
    }

    // Remove its database record
    const { error: databaseError } = await supabaseClient
        .from("projects")
        .delete()
        .eq("id", id);

    if (databaseError) {
        alert("Could not delete project record: " + databaseError.message);
        return;
    }

    await loadProjects();
}
// ===================================
// FILE SIZE
// ===================================

function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";

    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(1) + " KB";
    }

    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}
