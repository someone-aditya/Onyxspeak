// Single source of truth for the official ONYX website copy.
// The website only describes ONYX; the assistant itself runs in the desktop app.

const REPO =
  (typeof import.meta !== "undefined" &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.["VITE_GITHUB_REPO"]) ||
  "someone-aditya/Onyxspeak";

export const BRAND = {
  name: "ONYX",
  tagline: "Beyond Commands. Beyond Ordinary.",
  creator: "Aditya Singh",
  creatorBio:
    "Aditya Singh is an aspiring technology creator with a passion for artificial intelligence, software development and innovative digital experiences. He enjoys turning ambitious ideas into reality through technology, creativity and experimentation. ONYX is one of his visions: an intelligent personal assistant designed to bring the future of human-computer interaction closer.",
  summary:
    "ONYX is a voice-first personal AI assistant that lives on your computer as a real desktop application. It is being built so you can talk to it, dictate to it and tell it what to do, using the AI provider you choose or a model that runs entirely on your own machine.",
  repo: REPO,
  repoUrl: `https://github.com/${REPO}`,
  releasesUrl: `https://github.com/${REPO}/releases`,
  issuesUrl: `https://github.com/${REPO}/issues`,
  newIssueUrl: `https://github.com/${REPO}/issues/new`,
} as const;

export type PageId =
  | "home"
  | "features"
  | "how-it-works"
  | "preview"
  | "screenshots"
  | "docs"
  | "changelog"
  | "about"
  | "support"
  | "download"
  | "login"
  | "signup"
  | "privacy"
  | "terms";

export const PAGE_META: Record<PageId, { label: string; title: string; description: string }> = {
  home: {
    label: "Home",
    title: "ONYX — Personal AI Desktop Assistant",
    description:
      "Beyond Commands. Beyond Ordinary. ONYX is a voice-first personal AI assistant for your desktop, created by Aditya Singh.",
  },
  features: {
    label: "Features",
    title: "Features — ONYX",
    description:
      "What the ONYX desktop assistant does today and what is planned: voice, a digital face, memory you control, and your choice of AI provider.",
  },
  "how-it-works": {
    label: "How It Works",
    title: "How It Works — ONYX",
    description:
      "Download ONYX, install it, connect an AI provider or a local model, and start talking to your assistant.",
  },
  preview: {
    label: "Product",
    title: "Product Preview — ONYX",
    description:
      "A look at the ONYX desktop application: the digital face, the assistant and the workspace layout.",
  },
  screenshots: {
    label: "Screenshots",
    title: "Screenshots — ONYX",
    description:
      "Screenshots of the ONYX desktop application. Real screenshots are added when a release is published.",
  },
  docs: {
    label: "Documentation",
    title: "Documentation — ONYX",
    description:
      "Set up ONYX: installation, AI provider keys, local models, privacy, updates and building from source.",
  },
  changelog: {
    label: "Changelog",
    title: "Changelog — ONYX",
    description: "Published ONYX releases and the development history of the project.",
  },
  about: {
    label: "About",
    title: "About ONYX and its creator",
    description:
      "ONYX is created by Aditya Singh. Read about the project and the person behind it.",
  },
  support: {
    label: "Support",
    title: "Support — ONYX",
    description: "Get help with ONYX, report a problem or suggest a feature.",
  },
  download: {
    label: "Downloads",
    title: "Downloads and requirements — ONYX",
    description:
      "Download the ONYX desktop application for Windows (.exe) and macOS (.dmg), and see what you need for online and offline AI, including Ollama and LM Studio.",
  },
  login: {
    label: "Login",
    title: "Login — ONYX",
    description:
      "ONYX accounts are optional and not open yet. You never need one to download ONYX.",
  },
  signup: {
    label: "Sign Up",
    title: "Sign Up — ONYX",
    description:
      "ONYX accounts are optional and not open yet. You never need one to download ONYX.",
  },
  privacy: {
    label: "Privacy Policy",
    title: "Privacy Policy — ONYX",
    description:
      "What the ONYX website and the ONYX desktop application do, and do not do, with your data.",
  },
  terms: {
    label: "Terms of Service",
    title: "Terms of Service — ONYX",
    description: "The terms for using the ONYX website and the ONYX desktop application.",
  },
};

export const MAIN_NAV: PageId[] = [
  "home",
  "features",
  "how-it-works",
  "preview",
  "download",
  "docs",
  "changelog",
  "about",
  "support",
];

export type FeatureStatus = "alpha" | "planned";

export interface Feature {
  title: string;
  body: string;
  status: FeatureStatus;
}

export const FEATURE_GROUPS: Array<{ title: string; intro: string; features: Feature[] }> = [
  {
    title: "The assistant",
    intro:
      "Talk or type. ONYX answers through the model you picked, and shows you when something goes wrong.",
    features: [
      {
        title: "Conversation with spoken replies",
        body: "Chat with streaming replies and hear ONYX answer aloud in a voice and speed you choose. Stop a reply or its speech at any time.",
        status: "alpha",
      },
      {
        title: "Digital human face",
        body: "A fictional particle-mesh face that listens, thinks and speaks with you, with blinking and speech-driven mouth movement. Falls back to a simple 2D presence on computers without 3D graphics.",
        status: "alpha",
      },
      {
        title: "Conversation history and recovery",
        body: "Conversations stay on your computer. Deleted conversations go to a Recovery Centre first, and you can take and restore backups.",
        status: "alpha",
      },
      {
        title: "Memory you approve",
        body: "ONYX only remembers what you approve. Inspect, edit and delete every memory.",
        status: "alpha",
      },
    ],
  },
  {
    title: "Voice first",
    intro:
      "ONYX is designed to be used by speaking. Spoken replies work today; listening needs a speech engine that runs on your computer, which is the next thing being built.",
    features: [
      {
        title: "Conversation, dictation and barge-in",
        body: "Chat with streaming replies, dictate long-form documents, and hear ONYX speak aloud using OS text-to-speech. Interrupt mid-reply cleanly without ONYX triggering on its own voice.",
        status: "alpha",
      },
      {
        title: "Voice commands and Creation",
        body: 'Say "Open Settings", "Switch to Offline Mode" or "Stop everything" to control ONYX, or describe a website, app or document to draft in Creator Studio.',
        status: "alpha",
      },
      {
        title: "Local Whisper transcription",
        body: "When configured with whisper-cli and a local Whisper model on your machine, ONYX transcribes microphone recordings offline with a visible live mic indicator.",
        status: "alpha",
      },
      {
        title: "Wake word and always-on listening",
        body: "Optional background wake-phrase detection with hardware-scoped capture controls is planned for a later release.",
        status: "planned",
      },
    ],
  },
  {
    title: "Your choice of AI",
    intro:
      "ONYX does not bundle hidden models or silently charge you. A 9-step first-launch setup wizard helps you configure your mode and provider cleanly.",
    features: [
      {
        title: "Google Gemini, OpenRouter and custom APIs",
        body: "Use your own Gemini API key, OpenRouter API key, or any custom OpenAI-compatible endpoint with streaming replies and model management.",
        status: "alpha",
      },
      {
        title: "Ollama and LM Studio",
        body: "Run models on your own computer and keep working with no internet connection via localhost.",
        status: "alpha",
      },
      {
        title: "Online, Offline and Auto modes",
        body: "A visible switch enforced in the main backend. Offline mode refuses every cloud provider even while Wi-Fi is on. Auto moves to a local model only if you opt into fallback.",
        status: "alpha",
      },
      {
        title: "Runtime check & curated Ollama downloader",
        body: "ONYX probes whether Ollama or LM Studio is installed and running, links to their official installers, and offers a user-confirmed local Ollama model downloader with disk checks and progress.",
        status: "alpha",
      },
      {
        title: "Automatic model routing",
        body: "Pick the right configured model for each task, only among models you have explicitly enabled.",
        status: "alpha",
      },
    ],
  },
  {
    title: "Working on your computer",
    intro: "Everything that touches your computer is permission-based and visible.",
    features: [
      {
        title: "Confirmed actions and audit log",
        body: "ONYX asks before opening links, launching apps or writing project workspaces, and records actions in a local audit log.",
        status: "alpha",
      },
      {
        title: "System monitor & ONYX Everywhere",
        body: "Monitor CPU, RAM, storage, runtime status and summon the floating particle face anywhere via global shortcut or system tray.",
        status: "alpha",
      },
      {
        title: "Mission Control and agents",
        body: "Task queue with research, coding, design, testing and file agents you can pause, resume and cancel, with approval gates and an Emergency Stop.",
        status: "alpha",
      },
      {
        title: "Creator Studio",
        body: "Build real multi-file website, app, game and document project scaffolds in workspace folders and export ZIP packages.",
        status: "alpha",
      },
      {
        title: "Knowledge Library and integrations",
        body: "Index your own PDF, DOCX, CSV, JSON, Markdown and text documents for local retrieval, and connect local apps like VS Code and Terminal.",
        status: "alpha",
      },
    ],
  },
];

export const HIGHLIGHTS: Array<{ title: string; body: string }> = [
  {
    title: "A real desktop app",
    body: "ONYX installs on your computer and stays available from the system tray. It is not a chat page in a browser tab.",
  },
  {
    title: "Built around your voice",
    body: "Conversation, dictation, commands and creation are designed to be spoken. Typing and clicking always remain.",
  },
  {
    title: "A face that answers",
    body: "A digital human presence that thinks and speaks with you, on ordinary computers.",
  },
  {
    title: "Your model, your key",
    body: "Bring a Gemini key or run Ollama and LM Studio locally. No silent switch to paid models.",
  },
  {
    title: "Memory you control",
    body: "Nothing is remembered unless you approve it, and you can delete it all.",
  },
  {
    title: "Asks before it acts",
    body: "Actions on your computer need your confirmation and are written to an audit log.",
  },
  {
    title: "Works offline",
    body: "In Offline mode with a local model, conversations never leave your machine.",
  },
];

export const VOICE_MODES: Array<{
  title: string;
  say: string;
  body: string;
  status: FeatureStatus;
}> = [
  {
    title: "Conversation",
    say: "\u201cExplain that in simpler words.\u201d",
    body: "Talk with ONYX via text or microphone capture (with local Whisper STT when installed) and hear spoken OS TTS replies with barge-in interruption.",
    status: "alpha",
  },
  {
    title: "Dictation",
    say: "\u201cStart dictation. Write an email to my teacher\u2026\u201d",
    body: "Keep speaking or dictating notes directly into an editable document inside Assistant, then copy, export or save locally.",
    status: "alpha",
  },
  {
    title: "Command",
    say: "\u201cSwitch to Offline Mode.\u201d",
    body: "Navigate between desktop views, switch operating modes, pause queues or open Integrations via quick commands.",
    status: "alpha",
  },
  {
    title: "Creation",
    say: "\u201cCreate a modern portfolio website.\u201d",
    body: "Describe what you want made. ONYX plans it in Mission Control or Creator Studio, asks before writing files and exports real ZIP projects.",
    status: "alpha",
  },
];

export const AI_MODES: Array<{ title: string; needs: string; body: string }> = [
  {
    title: "Online",
    needs: "Your own API key. No Ollama or LM Studio needed.",
    body: "ONYX uses the cloud provider you configured, such as Google Gemini. Your messages go to that provider under its terms.",
  },
  {
    title: "Offline",
    needs: "Ollama or LM Studio, plus one downloaded model.",
    body: "ONYX uses local models only. No prompt, conversation, file or audio is sent to a cloud AI provider, even when Wi-Fi is on.",
  },
  {
    title: "Auto",
    needs: "A cloud provider, and optionally a local model.",
    body: "ONYX uses your online model while it is reachable. It moves to a local model only if you switched that fallback on, and never to a paid model by itself.",
  },
];

export type TargetId =
  "windows" | "mac-arm" | "mac-intel" | "linux-appimage" | "linux-deb" | "android";

export interface DownloadTarget {
  id: TargetId;
  os: "windows" | "mac" | "linux" | "android";
  name: string;
  file: string;
  requirements: string;
  install: string;
  // "release": built by the release workflow, offered once a file is published.
  // "future": nothing is built for it yet.
  kind: "release" | "future";
}

export const DOWNLOAD_TARGETS: DownloadTarget[] = [
  {
    id: "windows",
    os: "windows",
    name: "Windows",
    file: ".exe installer",
    requirements: "Windows 10 (21H2 or later) or Windows 11, 64-bit.",
    install:
      "Run the installer and follow the steps. ONYX is not code-signed yet, so Windows may warn about an unknown publisher: choose More info, then Run anyway.",
    kind: "release",
  },
  {
    id: "mac-arm",
    os: "mac",
    name: "macOS · Apple Silicon",
    file: ".dmg",
    requirements: "A Mac with an M-series chip, macOS 11 or later.",
    install:
      "Open the .dmg and drag ONYX to Applications. The build is not notarised yet, so the first time, right-click ONYX and choose Open.",
    kind: "release",
  },
  {
    id: "mac-intel",
    os: "mac",
    name: "macOS · Intel",
    file: ".dmg",
    requirements: "A Mac with an Intel processor, macOS 11 or later.",
    install:
      "Open the .dmg and drag ONYX to Applications. The build is not notarised yet, so the first time, right-click ONYX and choose Open.",
    kind: "release",
  },
  {
    id: "linux-appimage",
    os: "linux",
    name: "Linux · AppImage",
    file: ".AppImage",
    requirements: "Deferred to a later phase. Current builds focus on Windows and macOS.",
    install: "Linux packages are not part of the current Windows and macOS release phase.",
    kind: "future",
  },
  {
    id: "linux-deb",
    os: "linux",
    name: "Linux · .deb",
    file: ".deb package",
    requirements: "Deferred to a later phase. Current builds focus on Windows and macOS.",
    install: "Linux packages are not part of the current Windows and macOS release phase.",
    kind: "future",
  },
  {
    id: "android",
    os: "android",
    name: "Android",
    file: ".apk",
    requirements: "A separate mobile app. It has not been built yet.",
    install:
      "The desktop app cannot run on Android. A download appears here only after a real Android app is published.",
    kind: "future",
  },
];

export interface Dependency {
  name: string;
  url: string;
  urlLabel: string;
  summary: string;
  steps: string[];
}

export const DEPENDENCIES: Dependency[] = [
  {
    name: "Ollama",
    url: "https://ollama.com/download",
    urlLabel: "Official Ollama download page",
    summary:
      "A lightweight local AI runtime controlled via terminal or background service. Once installed, you can pull official library models right inside ONYX AI Models (with disk check and confirmation) or via terminal.",
    steps: [
      "Open the official Ollama download page and install Ollama for Windows or macOS.",
      "Make sure Ollama is running (it usually starts automatically in the background).",
      "Download a model either in terminal (e.g. ollama pull llama3.2:3b) OR inside ONYX Desktop -> AI Models from the curated official catalog after confirming disk space and download size.",
      "Once finished, select your local model and switch ONYX to Offline Mode.",
    ],
  },
  {
    name: "LM Studio",
    url: "https://lmstudio.ai/",
    urlLabel: "Official LM Studio website",
    summary:
      "A desktop program with its own graphical interface for finding, downloading and running GGUF AI models locally. Great if you prefer visual model browsing.",
    steps: [
      "Open the official LM Studio website, download it and install it for Windows or macOS.",
      "In LM Studio, search for a model that fits your computer's RAM and download it.",
      "Open the Developer tab in LM Studio, start the local server on port 1234 and load the model.",
      "In ONYX Desktop -> AI Models, probe local runtimes. ONYX detects the running LM Studio server and loaded model for Offline Mode.",
    ],
  },
];

export const LEGAL_UPDATED = "10 December 2026";

export const PRIVACY: Array<{ title: string; paragraphs: string[] }> = [
  {
    title: "The short version",
    paragraphs: [
      "This website has no accounts, no forms, no advertising and no analytics or tracking scripts. The ONYX desktop application keeps your conversations, memories and settings on your own computer and has no hidden telemetry.",
    ],
  },
  {
    title: "This website",
    paragraphs: [
      "The site does not ask for or store personal information. Login and Sign Up are not open, so nothing can be submitted there.",
      "To show real releases, the Downloads and Changelog pages ask GitHub's public API for the list of ONYX releases directly from your browser. Fonts are loaded from Google Fonts. The site itself is served by a hosting provider. Like any web request, these reveal your IP address and browser type to GitHub, Google and the host, who handle them under their own privacy policies.",
      "Download buttons link to files on GitHub Releases. Links to Ollama, LM Studio and AI providers lead to their own websites.",
    ],
  },
  {
    title: "The desktop application",
    paragraphs: [
      "Conversations, approved memories, backups and settings are stored in the ONYX data folder on your computer. You can inspect, export and delete them inside the app. ONYX remembers only what you approve.",
      "API keys are encrypted with your operating system's credential protection and are never written to conversation history or logs.",
      "In Online mode, the messages and attachments you send are transmitted to the AI provider you configured so it can answer, under that provider's terms and privacy policy. In Offline mode, ONYX uses local models only and sends no prompt, conversation, file or audio to a cloud AI provider.",
      "The microphone is used only when you turn listening on, and the app shows when it is active. ONYX does not record in secret.",
      "The app contacts GitHub to check for updates on the channel you chose.",
    ],
  },
  {
    title: "Children",
    paragraphs: [
      "ONYX is not directed at children under 13. AI providers you connect may set their own minimum age.",
    ],
  },
  {
    title: "Changes and contact",
    paragraphs: [
      "If this policy changes, the new version is published on this page with a new date. Questions can be raised as an issue on the ONYX GitHub repository; please do not include private information there.",
    ],
  },
];

export const TERMS: Array<{ title: string; paragraphs: string[] }> = [
  {
    title: "What ONYX is",
    paragraphs: [
      "ONYX is a personal AI assistant created by Aditya Singh and developed in the open on GitHub. It is alpha software: features can change, break or be removed. By downloading or using ONYX, or using this website, you accept these terms.",
    ],
  },
  {
    title: "No warranty",
    paragraphs: [
      "ONYX and this website are provided as they are, without warranty of any kind. To the extent the law allows, the creator is not liable for loss of data, costs or other damage arising from their use. Keep backups of anything important.",
      "AI models can be wrong. Check anything that matters before relying on it.",
    ],
  },
  {
    title: "Your responsibilities",
    paragraphs: [
      "You are responsible for the AI providers you connect, for keeping your API keys private and for any charges those providers make. ONYX never selects a paid model for you.",
      "You are responsible for the actions you approve. ONYX asks before it does anything consequential on your computer; read what it shows before confirming.",
      "Do not use ONYX to break the law, to harm others or to get around the terms of the services you connect to it.",
    ],
  },
  {
    title: "Third-party software and services",
    paragraphs: [
      "Ollama, LM Studio, Google Gemini, OpenRouter, GitHub and other services are separate products with their own terms and licences. ONYX is not affiliated with them and never installs third-party software for you.",
    ],
  },
  {
    title: "Source code and name",
    paragraphs: [
      "Use of the source code is governed by the licence published in the GitHub repository. The ONYX name and identity belong to its creator.",
    ],
  },
  {
    title: "Changes",
    paragraphs: [
      "These terms may be updated as ONYX develops. The current version is always on this page with its date.",
    ],
  },
];

export const STEPS: Array<{ title: string; body: string }> = [
  {
    title: "Download ONYX",
    body: "Get the installer for your operating system from the Download page. No account is needed.",
  },
  {
    title: "Install and open it",
    body: "Run the installer. ONYX opens as its own application, with no browser involved.",
  },
  {
    title: "Connect an AI provider",
    body: "Add your own API key, or point ONYX at Ollama or LM Studio running on your computer.",
  },
  {
    title: "Start talking",
    body: "Type or speak. ONYX answers with the model you chose and keeps your history on your computer.",
  },
];

export const PLATFORMS: Array<{
  os: "windows" | "mac" | "linux" | "android";
  name: string;
  file: string;
  note: string;
}> = [
  {
    os: "windows",
    name: "Windows",
    file: ".exe installer",
    note: "Windows 10 and 11, 64-bit. Active target.",
  },
  { os: "mac", name: "macOS", file: ".dmg", note: "Apple Silicon and Intel. Active target." },
  {
    os: "linux",
    name: "Linux",
    file: "AppImage and .deb",
    note: "Architecture kept extensible; deferred to a later phase.",
  },
  {
    os: "android",
    name: "Android",
    file: ".apk",
    note: "A separate mobile app, planned for a later phase.",
  },
];

export const REQUIREMENTS: Array<[string, string]> = [
  ["Operating system", "Windows 10 (21H2 or later) or Windows 11, 64-bit"],
  ["Processor", "Dual-core 2.0 GHz or faster (x64)"],
  ["Memory", "4 GB RAM (8 GB+ recommended for local models)"],
  ["Graphics", "Integrated graphics are enough (WebGL optional for 3D face)"],
  ["Disk space", "About 350 MB for ONYX + storage for optional local models"],
];

export const MAC_REQUIREMENTS: Array<[string, string]> = [
  ["Operating system", "macOS 11 (Big Sur) or later"],
  ["Processor", "Apple Silicon (M-series) or Intel x86_64"],
  ["Memory", "8 GB unified memory / RAM recommended for local models"],
  ["Graphics", "Metal / WebGL supported (2D fallback included)"],
  ["Disk space", "About 350 MB for ONYX + storage for optional local models"],
];

export const SECURITY_POINTS: Array<{ title: string; body: string }> = [
  {
    title: "Keys stay in your system vault",
    body: "API keys are encrypted with your operating system's credential protection. They are never placed in the app's interface code or in conversation memory.",
  },
  {
    title: "Local first",
    body: "Conversations, memories and backups are stored on your computer. No ONYX account is required.",
  },
  {
    title: "Permission before action",
    body: "ONYX shows what it is about to do and waits for your confirmation. It never silently deletes, sends, buys or publishes.",
  },
  {
    title: "Open source",
    body: "The full source code is on GitHub, so anyone can read exactly what ONYX does.",
  },
];

export const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "Can I use ONYX in my browser?",
    a: "No. This website only presents ONYX. The assistant runs in the desktop application you download and install.",
  },
  {
    q: "Do I need an account?",
    a: "No. You can download and use ONYX without any account. Optional accounts for things like cloud backup may come later.",
  },
  {
    q: "Do I need Ollama or LM Studio?",
    a: "Only for offline AI. With a cloud provider such as Google Gemini you need neither. For Offline mode you need one of them, not both, plus at least one downloaded model. Downloading a model needs internet; using it afterwards does not.",
  },
  {
    q: "Can I control ONYX with my voice?",
    a: "Yes inside the installed desktop app. ONYX uses OS text-to-speech for spoken replies with barge-in interruption, and uses local Whisper speech-to-text when whisper-cli and a local model are present. Installing Ollama or LM Studio alone does not add speech recognition.",
  },
  {
    q: "Is ONYX free?",
    a: "ONYX itself is open source. AI providers may charge for their models; with a local model through Ollama or LM Studio you pay nothing to a provider. ONYX never switches to a paid model without you choosing it.",
  },
  {
    q: "Which AI models does it use?",
    a: "The ones you configure during the first-launch setup wizard or AI Models view: Google Gemini, OpenRouter, custom OpenAI-compatible endpoints, Ollama, and LM Studio across Online, Offline and Auto modes.",
  },
  {
    q: "Why does the Download page say an installer is not available?",
    a: "The Download page only lists installers that have really been published on GitHub Releases. If none is published yet for Windows or macOS, it says Coming Soon instead of offering a link that does not work.",
  },
  {
    q: "Where is my data stored?",
    a: "On your computer. You can inspect, export and delete conversations and memories from inside the app.",
  },
];

export const DOCS: Array<{
  id: string;
  title: string;
  paragraphs: string[];
  steps?: string[];
  links?: Array<{ label: string; url: string }>;
}> = [
  {
    id: "install",
    title: "Install ONYX",
    paragraphs: [
      "Open the Download page and choose Windows (.exe) or macOS (.dmg). When a release has been published you get the real installer file directly from GitHub Releases.",
      "When you launch ONYX Desktop for the first time, the 9-step Setup Wizard walks you through choosing Online, Offline or Auto mode, configuring keys or local runtimes, and setting voice and memory preferences.",
      "ONYX is not code-signed yet, so Windows SmartScreen or macOS Gatekeeper may show an unknown publisher prompt on first launch.",
    ],
  },
  {
    id: "providers",
    title: "Connect an AI provider",
    paragraphs: [
      "ONYX needs a model to think with. Configure it during the Setup Wizard or later inside AI Models.",
      "For Google Gemini, OpenRouter, or a custom OpenAI-compatible endpoint, paste your own API key. It is encrypted with your operating system's credential protection and never stored in plaintext. For Ollama or LM Studio, start the local server and ONYX probes localhost automatically.",
    ],
    links: [
      { label: "Get a Gemini API key", url: "https://aistudio.google.com/apikey" },
      { label: "Ollama", url: "https://ollama.com/" },
      { label: "LM Studio", url: "https://lmstudio.ai/" },
    ],
  },
  {
    id: "modes",
    title: "Online, Offline and Auto modes",
    paragraphs: [
      "The mode switch is always visible in the desktop sidebar, and ONYX enforces routing in the main desktop process.",
      "Online uses your cloud provider. Offline uses local models on localhost only and blocks every cloud request, even when Wi-Fi is on. Auto uses your primary provider and only moves to a local fallback if you opted into that setting.",
    ],
  },
  {
    id: "local-models",
    title: "Set up a local model",
    paragraphs: [
      "Installing ONYX does not bundle local models or runtimes. For Offline mode you need either Ollama or LM Studio installed on your computer, plus at least one downloaded model.",
      "Inside ONYX Desktop -> AI Models, ONYX checks whether Ollama or LM Studio is installed and running. If Ollama is running, you can either run `ollama pull` in terminal or pick from the curated official Ollama catalog inside ONYX with disk-space checks, confirmation, download progress and cancellation.",
    ],
    links: [
      { label: "Ollama download", url: "https://ollama.com/download" },
      { label: "LM Studio", url: "https://lmstudio.ai/" },
    ],
  },
  {
    id: "voice",
    title: "Voice",
    paragraphs: [
      "ONYX speaks its replies using the voices installed on your computer, and supports microphone barge-in interruption while ONYX is speaking.",
      "Offline microphone transcription uses a local whisper.cpp binary and model file configured in Voice Settings so spoken audio stays on your computer. An external language model runtime such as Ollama does not provide speech recognition or TTS.",
    ],
  },
  {
    id: "openrouter",
    title: "OpenRouter & Custom Endpoints",
    paragraphs: [
      "ONYX Desktop supports OpenRouter and any custom OpenAI-compatible HTTP endpoint via the AI Models view.",
    ],
    steps: [
      "Create an account at openrouter.ai.",
      "Open the API keys page in your OpenRouter settings.",
      "Create a new key and give it a clear name such as ONYX Desktop.",
      "Set a spending limit so usage never exceeds your budget.",
      "Copy the key once and paste it into ONYX AI Models. Never post it in public places.",
      "Test the connection, fetch available models, then choose your default model.",
    ],
    links: [
      { label: "OpenRouter", url: "https://openrouter.ai/" },
      { label: "API keys", url: "https://openrouter.ai/settings/keys" },
      { label: "Models", url: "https://openrouter.ai/models" },
      { label: "Quickstart", url: "https://openrouter.ai/docs/quickstart" },
    ],
  },
  {
    id: "privacy",
    title: "Privacy and your data",
    paragraphs: [
      "Conversations, approved memories and backups are saved in the ONYX data folder on your computer. Deleting a conversation moves it to the Recovery Centre before it is removed for good.",
      "When you use a cloud provider, your messages are sent to that provider under their terms. With a local model in Offline Mode nothing leaves your computer.",
    ],
  },
  {
    id: "updates",
    title: "Updates",
    paragraphs: [
      "Installed copies of ONYX check GitHub Releases for new versions on the channel you choose, stable or beta. You decide when to download and install; your conversations, settings and keys are kept.",
    ],
  },
  {
    id: "source",
    title: "Build from source",
    paragraphs: [
      "ONYX is open source. The repository contains the official website, the Electron desktop application and the GitHub Actions release workflows, with setup instructions in its README.",
    ],
    links: [{ label: "ONYX on GitHub", url: BRAND.repoUrl }],
  },
];

export const DEV_HISTORY: Array<{ date: string; title: string; items: string[] }> = [
  {
    date: "2026-12-10",
    title: "Download centre, AI modes and installers for three systems",
    items: [
      "Downloads page lists Windows, macOS (Apple Silicon and Intel) and Linux (AppImage and .deb) separately, each from real published files only.",
      "Setup guides for Ollama and LM Studio, and an explanation of what online and offline AI need.",
      "Desktop app: Online, Offline and Auto modes. Offline mode blocks every cloud provider inside the app's local service.",
      "Desktop app: local runtime check for Ollama and LM Studio.",
      "Release workflow builds Windows, macOS and Linux installers on their own GitHub runners.",
      "Screenshots, Privacy Policy and Terms of Service pages.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Website and desktop app separated",
    items: [
      "The website is now only the official product site; the assistant can no longer be opened in a browser.",
      "The Download page reads real published installers from GitHub Releases and says clearly when none exists.",
      "The desktop app now carries its own local service, so the installed app works without a separate server.",
      "Release workflow publishes the Windows installer and update information to GitHub Releases when a version tag is pushed.",
    ],
  },
  {
    date: "2026-12-10",
    title: "Phase 1 — Foundation",
    items: [
      "Project structure for the website, the desktop app and shared code.",
      "Digital human face with nine states and a 2D fallback.",
      "Conversations, approved memories, backups and a Recovery Centre stored locally.",
      "Google Gemini, Ollama and LM Studio connections with clear error messages.",
    ],
  },
];

export const ACCOUNT_USES: string[] = [
  "Cloud backup of your settings",
  "Syncing between your computers",
  "Release notifications",
  "Community and support",
];
