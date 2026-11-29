// One entry per provider demo. `src` is the R2 object (bucket tr-website-drive,
// served from both video.totalrecalls.app and demo-video.totalrecalls.app).
// Durations and byte counts are the verified objects. `intro` states exactly what
// each cut does - never claim 1x for a ramped cut.

export const DEMOS = {
  chatgpt: {
    key: "chatgpt", label: "ChatGPT", provider: "chatgpt",
    title: "Watch a ChatGPT chat become files on your PC.",
    duration: "6:03", bytes: "73.2 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_chatgpt.mp4?v=2",
    poster: "/demo/poster_chatgpt.png",
    intro: "Recorded on the Free Tier followed by the Pro Tier, from the website app download to the display of the .MD and .JSON conversation outputs, plus the Smart Search Engine (SSE) add-on. 4x speed during the 106-conversation download stretch. Everything else is at original speed.",
    steps: [
      { t: "0:03", title: "Get the app", body: "The demo starts on the website. TotalRecalls is installed directly from the official Microsoft Store." },
      { t: "0:10", title: "Microsoft Store install", body: "Install from the Microsoft Store with zero security prompts and automatic updates." },
      { t: "0:27", title: "App launch", body: "TotalRecalls launches cleanly with zero security warnings, running isolated on your PC." },
      { t: "0:44", title: "Choose your provider", body: "Step 1 in the app. The provider list shows what your tier includes — ChatGPT is included in the Free Tier." },
      { t: "1:01", title: "Sign in", body: "Step 2. You sign in inside the app, on your own PC. Your session never leaves your computer." },
      { t: "1:05", title: "Your history loads", body: "Once connected the app enumerates your conversations and shows the count — 106 here — before downloading anything." },
      { t: "1:17", title: "Download", body: "The app walks the history and writes each conversation to disk: the Free Tier sample first, then the full 106-conversation run at 4x speed." },
      { t: "3:37", title: "Complete — open the folder", body: "When it finishes, the app shows exactly where the files went and offers to open the folder." },
      { t: "4:04", title: "The files", body: "One Markdown file and one JSON file per conversation, in a subfolder for that provider. Both open in Word." },
      { t: "4:34", title: "Smart Search Engine (SSE)", body: "The demo showcases the SSE add-on: instant semantic search across all eight provider archives running locally on your hardware." },
    ],
    tier: "free",
    differs: [
      "Included in the Free Tier — this is the one provider here you can try without a Pro key.",
      "The largest export of the set: 106 conversations written to disk in a single run.",
      "Plays at 4x through the download stretch because of the provider's connection latency; everything else is real time.",
      "Sign-in happens inside the app, on your own PC — the website never sees your credentials.",
      "Includes the Smart Search Engine (SSE) add-on walkthrough at the end of the video.",
    ],
  },
  gemini: {
    key: "gemini", label: "Gemini", provider: "gemini",
    title: "Watch a Gemini chat become files on your PC.",
    duration: "4:31", bytes: "51.9 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_gemini.mp4?v=2",
    poster: "/demo/poster_gemini.png",
    intro: "Recorded on the Free Tier with an on-camera Pro activation so Gemini is selectable, followed by the Smart Search Engine (SSE) add-on demo. No speed changes — every second of the download is real time.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "The landing page and official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "One-click install from the Microsoft Store with zero security warnings." },
      { t: "0:27", title: "App launch", body: "TotalRecalls launches cleanly with no background services or system drivers." },
      { t: "0:46", title: "The app opens on Free", body: "The provider list shows what the Free Tier includes; Gemini is unlocked with Pro." },
      { t: "1:03", title: "Activate Pro", body: "Gemini is outside the Free Tier's three providers, so the demo unlocks Pro with a key in the app." },
      { t: "1:06", title: "Select Gemini and connect", body: "Step 1 Gemini, Step 2 sign in — the sign-in window opens on your own PC. 86 conversations are ready to archive." },
      { t: "1:22", title: "Download", body: "86 conversations, written one at a time to the folder you chose. The live log names each one as it lands." },
      { t: "2:41", title: "The files", body: "The conversation opens as Markdown, then as JSON. Both are ordinary files on your drive." },
      { t: "3:02", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: plain-English semantic search across your downloaded chats." },
    ],
    tier: "pro",
    differs: [
      "Pro only — Gemini sits outside the Free Tier's three providers, so the recording unlocks Pro on camera before it becomes selectable.",
      "86 conversations written one at a time, with the log naming each as it lands.",
      "Real time throughout: dead waits are cut out rather than sped up.",
      "Includes the Smart Search Engine (SSE) add-on walkthrough.",
    ],
  },
  mistral: {
    key: "mistral", label: "Mistral", provider: "mistral",
    title: "Watch a Mistral chat become files on your PC.",
    duration: "4:23", bytes: "49.9 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_mistral.mp4?v=2",
    poster: "/demo/poster_mistral.png",
    intro: "Recorded on the Free Tier with an on-camera Pro activation so Mistral is selectable, followed by the Smart Search Engine (SSE) add-on demo. Real time throughout, dead waits removed.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "The landing page and official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "Certified Microsoft Store release with zero security prompts." },
      { t: "0:27", title: "App launch", body: "The app opens cleanly from your Start menu with zero configuration required." },
      { t: "0:47", title: "The app opens on Free", body: "The provider list shows what the Free Tier covers; Mistral needs Pro." },
      { t: "1:12", title: "Activate Pro", body: "Mistral is outside the Free Tier's three providers, so the demo unlocks Pro first." },
      { t: "1:25", title: "Select Mistral and connect", body: "Choose Mistral, sign in inside the app, and land on the connected state." },
      { t: "1:47", title: "Download", body: "This account has 3 conversations; the app writes each one and reports the count as it goes." },
      { t: "2:31", title: "The files", body: "The same chat as Markdown, then as JSON, opened from the exported folder in Word." },
      { t: "2:54", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: search across your local AI archives in plain English." },
    ],
    tier: "pro",
    differs: [
      "Pro only — the demo unlocks Pro on camera first, because Mistral is outside the Free Tier's three providers.",
      "Real time throughout, with no speed changes.",
      "A short export by design: this account holds 3 conversations.",
      "Includes the Smart Search Engine (SSE) add-on demonstration.",
    ],
  },
  claude: {
    key: "claude", label: "Claude", provider: "claude",
    title: "Watch a Claude chat become files on your PC.",
    duration: "4:47", bytes: "73.5 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_claude.mp4?v=2",
    poster: "/demo/poster_claude.png",
    intro: "Recorded on the Free Tier with an on-camera Pro activation, followed by the Smart Search Engine (SSE) add-on demo. The export stretch plays at 2x with a speed badge burned into the frame; everything else is real time.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "The download page: official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "Clean, certified installation from the Microsoft Store with zero security warnings." },
      { t: "0:27", title: "App launch", body: "The app opens cleanly from the Windows Start menu." },
      { t: "0:43", title: "Claude in Free Tier", body: "Claude is included in the Free Tier; unlocking Pro grants unlimited full-history archives." },
      { t: "1:01", title: "Select Claude and connect", body: "Step 1 Claude, Step 2 sign in inside the app on your own PC." },
      { t: "1:15", title: "Download at 2x", body: "The export runs at 2x, labelled on screen, pulling conversations straight to disk." },
      { t: "2:55", title: "The files", body: "One Markdown and one JSON file per conversation, opened from the exported folder." },
      { t: "3:18", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: cross-provider semantic search running locally." },
    ],
    tier: "free",
    differs: [
      "Included in the Free Tier.",
      "The export stretch plays at 2x with the speed badge burned into the frame.",
      "Real time everywhere else, including sign-in and file inspection.",
      "Includes the Smart Search Engine (SSE) add-on demonstration.",
    ],
  },
  perplexity: {
    key: "perplexity", label: "Perplexity", provider: "perplexity",
    title: "Watch a Perplexity chat become files on your PC.",
    duration: "4:38", bytes: "70.0 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_perplexity.mp4?v=2",
    poster: "/demo/poster_perplexity.png",
    intro: "Recorded on the Free Tier, followed by the Smart Search Engine (SSE) add-on demo. Real time throughout — no speed changes — with conversation titles masked on screen.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "Website download: one-click official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "Zero security prompts and clean installation via the official Microsoft Store." },
      { t: "0:27", title: "App launch", body: "TotalRecalls launches cleanly with zero security warnings." },
      { t: "0:43", title: "Perplexity in Free Tier", body: "Perplexity is included in the Free Tier; activating Pro unlocks all eight providers." },
      { t: "1:02", title: "Select Perplexity and connect", body: "Step 1 Perplexity, Step 2 sign in inside the app, on your own PC." },
      { t: "1:20", title: "Download", body: "The app walks your history and writes each conversation to disk in real time, naming it in the log." },
      { t: "2:48", title: "The files", body: "One Markdown and one JSON file per conversation, opened from the exported folder." },
      { t: "3:09", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: plain-English semantic queries across your research." },
    ],
    tier: "free",
    differs: [
      "Included in the Free Tier.",
      "Real time throughout — no speed changes at any point in the recording.",
      "Conversation titles are masked on screen in this cut.",
      "Includes the Smart Search Engine (SSE) add-on demonstration.",
    ],
  },
  deepseek: {
    key: "deepseek", label: "DeepSeek", provider: "deepseek",
    title: "Watch a DeepSeek chat become files on your PC.",
    duration: "4:46", bytes: "54.3 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_deepseek.mp4?v=2",
    poster: "/demo/poster_deepseek.png",
    intro: "Recorded on the Pro Tier, followed by the Smart Search Engine (SSE) add-on demo. Real time throughout — no speed changes — with conversation titles masked on screen.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "Website download: one-click official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "Certified Microsoft Store release with zero security warnings." },
      { t: "0:27", title: "App launch", body: "Clean sandbox launch from the Windows Start menu." },
      { t: "0:43", title: "Select DeepSeek", body: "The provider picker, then connect — sign-in happens inside the app on your own PC." },
      { t: "1:00", title: "Download", body: "The app walks your history and writes each conversation to disk, naming it in the log as it goes." },
      { t: "2:56", title: "The files", body: "One Markdown and one JSON file per conversation, opened from the exported folder." },
      { t: "3:17", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: instant semantic search across all your local chats." },
    ],
    tier: "pro",
    differs: [
      "Pro only.",
      "Real time throughout, with conversation titles masked on screen.",
      "Includes the Smart Search Engine (SSE) add-on demonstration.",
    ],
  },
  grok: {
    key: "grok", label: "Grok", provider: "grok",
    title: "Watch a Grok chat become files on your PC.",
    duration: "5:19", bytes: "60.9 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_grok.mp4?v=2",
    poster: "/demo/poster_grok.png",
    intro: "Recorded on the Free Tier with an on-camera Pro activation so Grok is selectable, followed by the Smart Search Engine (SSE) add-on demo. Real time throughout with conversation titles masked on screen.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "The landing page and official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "Certified Microsoft Store release with zero security prompts." },
      { t: "0:27", title: "App launch", body: "TotalRecalls opens cleanly from the Windows Start menu." },
      { t: "0:43", title: "The app opens on Free", body: "The provider list shows what the Free Tier covers; Grok unlocks with Pro." },
      { t: "1:10", title: "Activate Pro", body: "Grok is outside the Free Tier's three providers, so the demo unlocks Pro first." },
      { t: "1:25", title: "Select Grok and connect", body: "Choose Grok and sign in inside the app on your own computer." },
      { t: "1:48", title: "Download", body: "The app walks your history and writes each conversation to disk in real time." },
      { t: "3:28", title: "The files", body: "The same chat as Markdown, then as JSON, opened from the exported folder." },
      { t: "3:50", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: semantic search across all eight provider archives." },
    ],
    tier: "pro",
    differs: [
      "Pro only — unlocked on camera before the provider becomes selectable.",
      "Real time with sign-in wait cut, so the walkthrough lands straight on the connected state.",
      "Conversation titles are masked on screen.",
      "Includes the Smart Search Engine (SSE) add-on demonstration.",
    ],
  },
  qwen: {
    key: "qwen", label: "Qwen Chat", provider: "qwen",
    title: "Watch a Qwen Chat become files on your PC.",
    duration: "5:18", bytes: "58.5 MB",
    src: "https://demo-video.totalrecalls.app/TR_website_qwen.mp4?v=2",
    poster: "/demo/poster_qwen.png",
    intro: "Recorded on the Free Tier followed by the Pro Tier, from the app download to the display of the .MD and .JSON outputs, plus the Smart Search Engine (SSE) add-on demo. Real time throughout with conversation titles masked on screen.",
    steps: [
      { t: "0:03", title: "Start on the website", body: "Website download: one-click official Microsoft Store installation." },
      { t: "0:10", title: "Microsoft Store install", body: "Zero security prompts and clean install from the official Microsoft Store." },
      { t: "0:27", title: "App launch", body: "The app opens cleanly from your Start menu." },
      { t: "0:43", title: "The app opens on Free", body: "Free Tier active; Qwen Chat is outside the Free Tier and unlocks with Pro." },
      { t: "1:26", title: "Activate Pro", body: "Qwen Chat unlocks with Pro alongside all eight AI platforms." },
      { t: "1:57", title: "Connected", body: "Sign in happens inside the app; landing on Connected with 25 conversations found." },
      { t: "2:02", title: "Download", body: "All 25 conversations written one at a time with the log naming each as it lands." },
      { t: "2:54", title: "Complete", body: "The log reports 25 written, 0 skipped, 0 failed, and the export finishes." },
      { t: "3:23", title: "The files", body: "The same chat as Markdown, then as JSON, opened from the exported folder in Word." },
      { t: "3:49", title: "Smart Search Engine (SSE)", body: "The SSE add-on walkthrough: plain-English semantic search across your downloaded history." },
    ],
    tier: "pro",
    differs: [
      "Pro only — unlocked on camera first.",
      "25 conversations, all written: the log reports 25 written, 0 skipped, 0 failed.",
      "Real time throughout with the sign-in wait cut.",
      "Includes the Smart Search Engine (SSE) add-on demonstration.",
    ],
  },
};

export const PROVIDER_ORDER = ["chatgpt", "claude", "perplexity", "gemini", "mistral", "deepseek", "grok", "qwen"];

export function demoPath(key) {
  return key === "chatgpt" ? "/see-it-work/" : "/see-it-work/" + key + "/";
}

function mmssToSeconds(mmss) {
  const [m, s] = String(mmss).split(":").map((n) => parseInt(n, 10) || 0);
  return m * 60 + s;
}

function mmssToIsoDuration(mmss) {
  const [m, s] = String(mmss).split(":").map((n) => parseInt(n, 10) || 0);
  return `PT${m}M${s}S`;
}

/**
 * Generates Schema.org VideoObject JSON-LD with SeekToAction & Clip key moments
 * so Google Search / Google Videos indexes every provider walkthrough and chapter.
 */
export function buildVideoJsonLd(key, pagePath) {
  const demo = DEMOS[key] || DEMOS.chatgpt;
  const site = "https://totalrecalls.app";
  const canonicalUrl = `${site}${pagePath || demoPath(demo.key)}`;
  const totalSec = mmssToSeconds(demo.duration);

  const hasPart = (demo.steps || []).map((step, idx) => {
    const startOffset = mmssToSeconds(step.t);
    const nextStep = demo.steps[idx + 1];
    const endOffset = nextStep ? mmssToSeconds(nextStep.t) : totalSec;
    return {
      "@type": "Clip",
      name: step.title,
      startOffset,
      endOffset: Math.max(endOffset, startOffset + 1),
      url: `${canonicalUrl}#t=${startOffset}`,
    };
  });

  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: `${demo.title} — TotalRecalls (${demo.label} Walkthrough)`,
    description: demo.intro,
    thumbnailUrl: [`${site}${demo.poster}`],
    uploadDate: "2026-11-12T00:00:00Z",
    duration: mmssToIsoDuration(demo.duration),
    contentUrl: demo.src,
    embedUrl: canonicalUrl,
    isFamilyFriendly: true,
    inLanguage: "en-US",
    publisher: {
      "@type": "Organization",
      name: "TotalRecalls",
      url: `${site}/`,
      logo: {
        "@type": "ImageObject",
        url: `${site}/logo.png`,
      },
    },
    potentialAction: {
      "@type": "SeekToAction",
      target: `${canonicalUrl}?t={seek_to_second_number}`,
      "startOffset-input": "required name=seek_to_second_number",
    },
    hasPart,
  };
}
