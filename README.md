# NetAcad AI Quiz Assistant

A production-ready Chrome Extension (Manifest V3) paired with a local Express.js AI backend, built to help Cisco Networking Academy (NetAcad) and Skills for All learners study and understand quiz questions with intelligent, context-aware networking explanations.

---

## ⚠️ Important Ethical Notice

- **Read-Only Educational Aid**: This tool scans visible question text to formulate conceptual explanations and answer suggestions.
- **Zero Automatic Submissions**: It **never** clicks radio buttons, checks boxes, submits quizzes, or automates navigation. The learner retains 100% manual control.
- **Academic Integrity**: This tool is designed to enhance comprehension and study efficiency, not to bypass course restrictions or assessment security controls.

---

## Table of Contents

1. [Features](#features)
2. [Project Architecture](#project-architecture)
3. [Prerequisites](#prerequisites)
4. [Step 1: Install & Configure the Local Backend](#step-1-install--configure-the-local-backend)
5. [Step 2: Load the Chrome Extension](#step-2-load-the-chrome-extension)
6. [Step 3: How to Use the Extension](#step-3-how-to-use-the-extension)
7. [AI Provider Configuration (OpenAI, Gemini, Ollama, Groq)](#ai-provider-configuration)
8. [Troubleshooting & FAQ](#troubleshooting--faq)
9. [Development & Reloading Guide](#development--reloading-guide)
10. [Supported Domains & Selectors](#supported-domains--selectors)

---

## Features

- **Semantic DOM Quiz Scanner**: Intelligently identifies questions, answer options, radio groups, and checkboxes across Cisco NetAcad, Skills for All, and Canvas LMS assessment views.
- **Diagram & Topology Detection**: Warns the learner if a question references an unseen diagram, topology, or graphic so you know when visual context is required.
- **OpenAI-Compatible AI Integration**: Compatible with OpenAI (GPT-4o-mini), Google Gemini, Groq, DeepSeek, or local offline Ollama models.
- **Networking Tutor Persona**: Instructed to verify networking theory (OSI model, IPv4/IPv6, subnetting, switching, routing protocols, VLANs, ACLs, NAT).
- **Security & Privacy First**:
  - Backend binds strictly to `127.0.0.1` (loopback only).
  - Extension settings reject remote third-party URLs.
  - Zero API keys are stored in Chrome extension storage.
  - No page HTML or credentials are collected or transmitted.

---

## Project Architecture

```
netacad-quiz-assistant/
├── extension/                      # Chrome Extension (Manifest V3)
│   ├── manifest.json               # Extension manifest declaration
│   ├── popup.html                  # Main extension popup interface
│   ├── popup.css                   # Navy-themed networking UI styling
│   ├── popup.js                    # Extension popup controller
│   ├── content.js                  # Safe DOM scanner injected into NetAcad
│   ├── options.html                # Settings page
│   ├── options.css                 # Settings styling
│   ├── options.js                  # Settings controller & validator
│   └── icons/                      # Extension icons (16px, 48px, 128px)
├── backend/                        # Local Express.js Backend Server
│   ├── server.js                   # Express REST API (/health, /analyze)
│   ├── package.json                # Dependencies (express, cors, dotenv)
│   ├── .env.example                # Example environment configuration
│   └── .gitignore                  # Prevents committing API keys
├── README.md                       # Complete documentation & Windows setup
└── .gitignore                      # Root git ignore
```

---

## Prerequisites

1. **Windows 10/11, macOS, or Linux**
2. **Google Chrome** (v110 or higher) or any Chromium browser (Edge, Brave, Arc, Opera)
3. **Node.js 18+ (LTS recommended)**:
   - Download and install Node.js from [https://nodejs.org/](https://nodejs.org/)
   - Verify installation in PowerShell:
     ```powershell
     node -v
     npm -v
     ```
4. **An AI API Key** (OpenAI, Gemini, Groq) OR a local Ollama instance.

---

## Step 1: Install & Configure the Local Backend

Open **Windows PowerShell** or your terminal:

### 1. Navigate to the backend directory

```powershell
cd path\to\netacad-quiz-assistant\backend
```

*(Replace `path\to\` with the actual location where you unzipped or cloned the repository).*

### 2. Install dependencies

```powershell
npm install
```

### 3. Create your `.env` configuration file

Copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

### 4. Edit `.env` with your API Key

Open `.env` in Notepad or your preferred editor:

```powershell
notepad .env
```

Fill in your configuration:

```env
PORT=8787
AI_API_KEY=sk-proj-xxxxxxxxxxxxxxxxxxxxxxx
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
```

Save and close the file.

### 5. Start the backend server

```powershell
npm start
```

You should see:

```
=======================================================
 NetAcad AI Quiz Assistant - Local Backend Running     
 Binding:   http://127.0.0.1:8787                     
 Model:     gpt-4o-mini                                
 Provider:  https://api.openai.com/v1                  
 Configured: Yes (Key loaded)                          
=======================================================
```

Keep this PowerShell window open while studying.

---

## Step 2: Load the Chrome Extension

1. Open **Google Chrome**.
2. In the URL address bar, enter:
   ```
   chrome://extensions/
   ```
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click the **Load unpacked** button in the top-left corner.
5. In the folder picker window, select the **`netacad-quiz-assistant/extension`** folder (the folder containing `manifest.json`).
6. Click **Select Folder**.
7. The **NetAcad AI Quiz Assistant** extension will now appear in your extensions list.
8. Click the Extensions puzzle-piece icon in your Chrome toolbar and **pin** the NetAcad Quiz Assistant for quick access.

---

## Step 3: How to Use the Extension

1. Open your Cisco Networking Academy course or quiz:
   - `https://www.netacad.com`
   - `https://www.skillsforall.com`
2. Open any active quiz, module exam, or check-your-understanding question.
3. Click the **NetAcad AI Quiz Assistant** icon in the Chrome toolbar.
4. Verify the top status badge shows **API Connected**.
5. Click **Scan Page**.
   - The scanner detects the question prompt and answer options.
   - If the question contains a diagram or network topology, a notice will inform you.
6. Click **Analyze with AI**.
   - The question is transmitted securely to your local backend at `127.0.0.1:8787`.
   - The AI evaluates each option using Cisco networking standards.
   - The recommended option is highlighted with a green badge, confidence level, and in-depth networking explanation.
7. **Read the explanation, verify the answer yourself, and manually click the answer on your NetAcad screen.**

---

## AI Provider Configuration

You can connect any OpenAI-compatible provider simply by editing `backend/.env`:

### 1. OpenAI (Default)
```env
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
AI_API_KEY=sk-your-openai-api-key
```

### 2. Google Gemini (via OpenAI-Compatible Endpoint)
Get a free API key at [Google AI Studio](https://aistudio.google.com/):
```env
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
AI_MODEL=gemini-2.5-flash
AI_API_KEY=your_gemini_api_key_here
```

### 3. Local Ollama (100% Free & Offline)
Install Ollama from [https://ollama.com/](https://ollama.com/), run `ollama run llama3.2`, then configure:
```env
AI_BASE_URL=http://localhost:11434/v1
AI_MODEL=llama3.2
AI_API_KEY=ollama
```

### 4. Groq (Ultra-fast inference)
```env
AI_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=llama-3.3-70b-versatile
AI_API_KEY=gsk_your_groq_api_key
```

---

## Troubleshooting & FAQ

### "Offline (Start backend)" in Popup
- Verify your PowerShell window is still running `npm start` in the `backend/` folder.
- Test in your browser: open `http://127.0.0.1:8787/health`. You should see `{"status":"ok", ...}`.
- If port 8787 is occupied, change `PORT=8788` in `backend/.env` and update the URL in Extension Settings (`options.html`).

### "API Key Missing" warning
- Open `backend/.env` and ensure `AI_API_KEY` is not blank or placeholder text.
- Restart the backend server (`Ctrl + C` then `npm start`).

### "Active tab is not a supported Cisco NetAcad page"
- The extension restricts permissions to `*.netacad.com`, `*.cisco.com`, and `*.skillsforall.com`.
- Make sure you are on an active NetAcad quiz tab when clicking **Scan Page**.

### "No question detected with at least 2 options"
- Ensure the question is fully loaded and visible on screen (scroll down if necessary).
- Canvas/NetAcad iframes: if the quiz is inside an embedded cross-domain iframe, right-click the quiz area and choose "Open frame in new tab", then scan that tab.

---

## Development & Reloading Guide

If you make modifications to the extension files:

1. Go to `chrome://extensions/`.
2. Find **NetAcad AI Quiz Assistant**.
3. Click the **Reload** (circular arrow) icon.
4. To inspect extension errors or console logs:
   - Right-click the extension icon in the toolbar and select **Inspect popup**.
   - Inspect the Console tab for any JavaScript errors.

---

## Testing Checklist

| # | Test Case | Expected Result |
|---|---|---|
| 1 | Load extension in `chrome://extensions` | Loads with zero errors, shows icon and Manifest V3 |
| 2 | Open Popup | Navy header renders with status pill and buttons |
| 3 | Backend Health Check | Shows "API Connected" when server runs |
| 4 | Single-choice Question Scan | Detects prompt, options list, and marks as Single Choice |
| 5 | Multiple-choice Question Scan | Detects checkboxes, "Choose two" prompts, marks as Multiple Choice |
| 6 | Topology/Diagram Detection | Shows warning callout that visual context cannot be read by text scanner |
| 7 | Settings Page Validation | Rejects `https://malicious.com`, only accepts localhost / 127.0.0.1 |
| 8 | Ethical Guardrails | Never clicks quiz elements or submits forms |

---

## License & Disclaimer

Educational use only. Cisco, Cisco Networking Academy, NetAcad, and CCNA are registered trademarks of Cisco Systems, Inc. This project is an independent educational extension and is not affiliated with, endorsed by, or sponsored by Cisco Systems, Inc.
