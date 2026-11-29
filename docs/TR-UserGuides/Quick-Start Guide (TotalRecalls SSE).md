# TotalRecalls Smart Search Engine (SSE) — Quick-Start Guide
**The Simple Guide to Finding Any AI Conversation in Plain English**  
*Website:* [totalrecalls.app](https://totalrecalls.app) | *Support:* support@totalrecalls.app  

---

## 1. What is Smart Search Engine (SSE)?

When you use ChatGPT, Claude, Perplexity, or other AI assistants, your work quickly scatters into hundreds of chats across different websites. 

* **TotalRecalls Downloader** saves those conversations to your computer as clean Markdown and JSON files.
* **Smart Search Engine (SSE)** is the companion search add-on that lets you search and chat with your entire archive in plain English—completely offline, right on your PC.

Nothing is uploaded to the cloud. Your data stays entirely in your hands.

**In plain English.** If the vocabulary below is unfamiliar, this is the whole idea in five lines:

| Term you will see | What it means here | Picture it as |
| --- | --- | --- |
| Local library / index | Your saved chats and the map the app builds over them | A filing cabinet on your own desk, only you hold the key |
| Vector search | Matching on meaning rather than exact words | A librarian who files by subject, not just alphabet |
| RAG / SQL RAG | The app reads your own archive to answer, instead of guessing | An open-book exam, with your chats as the book |
| Consensus Auditor | Compares what different AIs said about the same kind of question | Getting a second and third opinion |
| PII scrubber | Blanks secrets before an export or a shared archive | A black marker run over the sensitive lines |

---

## 2. Before You Begin

1. **TotalRecalls Downloader Pro:**  
   Make sure you have downloaded conversations using TotalRecalls. By default, your chats are saved to:  
   `C:\TotalRecalls\Library\` (or `%USERPROFILE%\TotalRecalls\Library` if Windows blocks the drive root)
2. **System Requirements:**  
   * Windows 10 or Windows 11 (64-bit).
   * 4 GB to 8 GB of RAM.
   * No special graphics card (GPU) required.
3. **Your SSE License Key:**  
   Format: `SSE-XXXXXXXX-XXXX-XXXX` (emailed to you when you purchased the SSE Add-On or the Pro + SSE Bundle).

> **Important Note:** after connecting your library, the first index build takes a few seconds for a typical archive (our 930-file, 464-conversation test library indexed in about 3 seconds). Very large archives take proportionally longer.

---

## 3. How to Launch & Activate (4 Steps)

> **Before you start:** until you activate, the app runs in **Demo mode** — the five sample chats only, with no way to connect your own folder. That is deliberate: importing your Library is the paid part.

### Step 1: Extract the Files
Unzip the downloaded `TotalRecalls-Smart-Search-Engine-1.0.0.zip` archive into any folder on your PC (for example, in your Documents folder or on your Desktop).

### Step 2: Open the Search Engine
Double-click:  
👉 **`run-smart-search.bat`**  
*(This opens the Smart Search Engine chat interface directly in Microsoft Edge or Google Chrome).*

### Step 3: Activate Your License
1. In the top-right corner, click **Activate SSE Key**.
2. Paste your `SSE-XXXXXXXX-XXXX-XXXX` license key into the box.
3. Click **Activate SSE**.
4. The badge will switch to **SSE Licensed**.  
   *(Activation verifies your key online once; after that, all search, vector indexing, and questions run 100% offline on your PC).*

### Step 4: Connect Your Chat Library
Smart Search Engine does not guess where your chats live — you point it at them once, and only a licensed copy can do it.

1. At the top of the window you will see an amber banner. Until you connect a folder it shows the five sample chats that ship with the app.
2. Click **Connect Library folder…**.
3. Choose your library folder — by default:  
   `C:\TotalRecalls\Library\` (or `%USERPROFILE%\TotalRecalls\Library`)
   *(Select the `Library` folder itself, the one that contains your `chatgpt`, `claude`, `gemini`, `perplexity` and other provider folders.)*
4. Wait a few seconds. The banner turns green and shows **Library connected** with your real counts, for example *464 conversations · 9,317 messages · 8 providers*.
5. Your index is saved on your PC. Next time you open the app your library loads by itself — no folder picking. After a new download, click **Re-scan folder…**. To start over, click **Forget library**.

> **Tip:** if you see a **Remember folder** button, use it. The app is then running on a local address, which lets your browser grant lasting access to the folder.

---

## 4. Four Ways to Search Your Chats

### 1. By Meaning (Semantic Search)
You don’t need to remember the exact keywords you used. Ask natural questions like:  
* *"How did I configure automated database backups?"*  
* *"What did Claude recommend for fixing that Python bug?"*  
SSE finds the most relevant passages based on the concept and meaning.

### 2. By Exact Keyword (Lexical Search)
Use this when you remember a specific term, code snippet, model name, error code, or person’s name.

### 3. Hybrid Search (Best Overall)
Blends meaning and exact keywords together so you get both conceptual accuracy and exact match precision.

### 4. By the Numbers, and Where Your AIs Disagree
Two more tabs answer questions the three search modes cannot:

* **SQL RAG** — counts and dates, not conversation text. *"How many Claude conversations did I have in October?"*, token totals per provider, the largest chats in the archive. It writes read-only SQL over your index; you never need a spreadsheet, and nothing leaves the machine.
* **Consensus Auditor** — shows how different models answered the same kind of question and where they actually split, with a link back to the conversation each stance came from. The topics it covers are a curated set that ships with the build, so treat it as a worked comparison you can check against your own transcripts rather than a live verdict on your archive.

---

## 5. What You See in Your Search Results

Every result includes:
* **The AI Provider & Date:** (e.g., ChatGPT, Claude, Perplexity, Gemini, Mistral, DeepSeek, Grok, Qwen).
* **The Highlighted Answer:** The exact passage answering your question.
* **Conversation Title:** Which of your chats the passage came from — open it in **Chat Explorer** to read the whole conversation.
* **Match Score:** How closely the passage matches your query.

> **Note:** results point at the *conversation*, not at a file you can double-click. To read the raw export, open the conversation folder in your Library from Windows Explorer.

---

## 6. Privacy & Offline Guarantee

* **No Cloud Uploads:** TotalRecalls never sends your prompts, questions, or chat logs to any external server.
* **No Telemetry:** We do not track your searches or record usage data.
* **100% Offline:** after the one-time activation, searching, indexing and SQL all run on your PC with no internet connection. Nothing is downloaded at start-up.

---

## 7. Troubleshooting

**"It says Demo mode and there is no way to connect my folder."**
You have not activated yet. Click **Activate SSE Key** (top right), paste your `SSE-…` key, then the **Connect Library folder…** button appears.

**"I chose a folder but it says no conversation.json files were found."**
You picked the wrong level. Choose the **Library** folder itself — the one that contains `chatgpt`, `claude`, `gemini` and the other provider folders. Choosing a provider folder, or the parent `TotalRecalls` folder, will not work.

**"I downloaded new chats and they are not showing up."**
The app reads your files when you tell it to. Click **Re-scan folder…** after a download.

**"My counts look lower than the number of files I have."**
Each conversation is stored twice, as `conversation.json` and `conversation.md`. The app counts the conversation once, so 930 files correctly becomes 464 conversations.

**"It says my key is a Downloader Pro key."**
Downloader keys start with `PRO-`. The search engine needs the `SSE-` key from the SSE or Bundle purchase email.

**"It says the activation limit is reached."**
Your key allows three PCs. On an old machine open the app, click **Manage SSE License → Deactivate (free slot)**, then activate the new one.

**"I want to start over."**
Click **Forget library**. That clears the index the app built. Your downloaded files are never touched.

---

## 8. Customer Support

Need help or lost your license key?  
Send an email to: **support@totalrecalls.app**  
(A real human responds to every message).
