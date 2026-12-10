// Single source of truth for the official ONYX website copy.
// The website only describes ONYX; the assistant itself runs in the desktop app.

export const BRAND = {
  name: "ONYX",
  tagline: "Beyond Commands. Beyond Ordinary.",
  creator: "Aditya Singh",
  creatorBio:
    "Aditya Singh is an aspiring technology creator with a passion for artificial intelligence, software development and innovative digital experiences. He enjoys turning ambitious ideas into reality through technology, creativity and experimentation. ONYX is one of his visions: an intelligent personal assistant designed to bring the future of human-computer interaction closer.",
  summary:
    "ONYX is a personal AI assistant that lives on your computer as a real desktop application. Connect the AI provider you choose, or run a local model, and talk to an assistant with a face, a voice and a memory you control.",
  repo: "someone-aditya/OnyxAI",
  repoUrl: "https://github.com/someone-aditya/OnyxAI",
  releasesUrl: "https://github.com/someone-aditya/OnyxAI/releases",
  issuesUrl: "https://github.com/someone-aditya/OnyxAI/issues",
  newIssueUrl: "https://github.com/someone-aditya/OnyxAI/issues/new",
} as const;

export type PageId =
  | "home"
  | "features"
  | "how-it-works"
  | "preview"
  | "docs"
  | "changelog"
  | "about"
  | "support"
  | "download"
  | "login"
  | "signup";

export const PAGE_META: Record<PageId, { label: string; title: string; description: string }> = {
  home: {
    label: "Home",
    title: "ONYX — Personal AI Desktop Assistant",
    description:
      "Beyond Commands. Beyond Ordinary. ONYX is a personal AI assistant for your desktop, created by Aditya Singh.",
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
    label: "Preview",
    title: "Product Preview — ONYX",
    description:
      "A look at the ONYX desktop application: the digital face, the assistant and the workspace layout.",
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
    description: "ONYX is created by Aditya Singh. Read about the project and the person behind it.",
  },
  support: {
    label: "Support",
    title: "Support — ONYX",
    description: "Get help with ONYX, report a problem or suggest a feature.",
  },
  download: {
    label: "Download",
    title: "Download ONYX",
    description:
      "Download the ONYX desktop application. Installers are listed here as soon as a release is published.",
  },
  login: {
    label: "Login",
    title: "Login — ONYX",
    description: "ONYX accounts are optional and not open yet. You never need one to download ONYX.",
  },
  signup: {
    label: "Sign Up",
    title: "Sign Up — ONYX",
    description: "ONYX accounts are optional and not open yet. You never need one to download ONYX.",
  },
};

export const MAIN_NAV: PageId[] = [
  "home",
  "features",
  "how-it-works",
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
    intro: "Talk or type. ONYX answers through the model you picked, and shows you when something goes wrong.",
    features: [
      {
        title: "Text and voice conversation",
        body: "Chat with streaming replies, speak to ONYX and hear it answer. Stop a reply or interrupt speech at any time.",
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
    title: "Your choice of AI",
    intro: "ONYX does not ship with a hidden model. You decide which provider it uses, and it never switches to a paid model on its own.",
    features: [
      {
        title: "Google Gemini",
        body: "Use your own Gemini API key for cloud models with text, vision and streaming.",
        status: "alpha",
      },
      {
        title: "Ollama and LM Studio",
        body: "Run models on your own computer and keep working with no internet connection.",
        status: "alpha",
      },
      {
        title: "OpenRouter and custom endpoints",
        body: "Connect OpenRouter or any OpenAI-compatible API, with a model manager for search, favourites and defaults.",
        status: "planned",
      },
      {
        title: "Automatic model routing",
        body: "Pick the right configured model for each task, only among models you have explicitly enabled.",
        status: "planned",
      },
    ],
  },
  {
    title: "Working on your computer",
    intro: "Everything that touches your computer is permission-based and visible.",
    features: [
      {
        title: "Confirmed actions",
        body: "ONYX asks before opening links, folders or creating project folders, and records each action in an audit log.",
        status: "alpha",
      },
      {
        title: "System monitor",
        body: "See processor, memory and storage use, connection status and the health of the app.",
        status: "alpha",
      },
      {
        title: "ONYX Everywhere",
        body: "A small floating assistant you can call from anywhere with a keyboard shortcut.",
        status: "alpha",
      },
      {
        title: "Mission Control and agents",
        body: "A task queue with research, coding, design, testing and file agents you can pause, resume and cancel, with an Emergency Stop.",
        status: "planned",
      },
      {
        title: "Creator Studio",
        body: "Build websites, apps, documents and designs with ONYX and download the finished project.",
        status: "planned",
      },
      {
        title: "Knowledge Library, integrations and plugins",
        body: "Your own documents and notes as context, connections to the apps you use, and plugins you approve.",
        status: "planned",
      },
    ],
  },
];

export const HIGHLIGHTS: Array<{ title: string; body: string }> = [
  {
    title: "A real desktop app",
    body: "ONYX installs on your computer. It is not a chat page in a browser tab.",
  },
  {
    title: "A face and a voice",
    body: "A digital human presence that listens, thinks and speaks with you.",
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
    body: "With a local model, conversations never leave your machine.",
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

export const PLATFORMS: Array<{ os: "windows" | "mac" | "linux" | "android"; name: string; file: string; note: string }> = [
  { os: "windows", name: "Windows", file: ".exe installer", note: "Windows 10 and 11, 64-bit. First target." },
  { os: "mac", name: "macOS", file: ".dmg", note: "Planned after Windows." },
  { os: "linux", name: "Linux", file: "AppImage", note: "Planned after Windows." },
  { os: "android", name: "Android", file: ".apk", note: "Planned for a later phase." },
];

export const REQUIREMENTS: Array<[string, string]> = [
  ["Operating system", "Windows 10 (21H2 or later) or Windows 11, 64-bit"],
  ["Processor", "Dual-core 2.0 GHz or faster"],
  ["Memory", "4 GB RAM (8 GB or more for local models)"],
  ["Graphics", "Integrated graphics are enough"],
  ["Disk space", "About 350 MB for ONYX itself"],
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
    q: "Is ONYX free?",
    a: "ONYX itself is open source. AI providers may charge for their models; with a local model through Ollama or LM Studio you pay nothing to a provider. ONYX never switches to a paid model without you choosing it.",
  },
  {
    q: "Which AI models does it use?",
    a: "The ones you configure. The current alpha works with Google Gemini, Ollama and LM Studio. OpenRouter and custom OpenAI-compatible endpoints are planned.",
  },
  {
    q: "Why does the Download page say an installer is not available?",
    a: "The Download page only lists installers that have really been published on GitHub Releases. If none is published yet for your system, it says so instead of offering a link that does not work.",
  },
  {
    q: "Where is my data stored?",
    a: "On your computer. You can inspect, export and delete conversations and memories from inside the app.",
  },
];

export const DOCS: Array<{ id: string; title: string; paragraphs: string[]; steps?: string[]; links?: Array<{ label: string; url: string }> }> = [
  {
    id: "install",
    title: "Install ONYX",
    paragraphs: [
      "Open the Download page and choose your operating system. When a release has been published you get the real installer file from GitHub Releases.",
      "ONYX is not code-signed yet, so Windows may show an unknown publisher warning the first time you run the installer. Choose More info, then Run anyway.",
    ],
  },
  {
    id: "providers",
    title: "Connect an AI provider",
    paragraphs: [
      "ONYX needs a model to think with. Open the Control Centre inside the app and choose AI Providers.",
      "For Google Gemini, paste your own API key. It is encrypted by your operating system and never shown in full again. For Ollama or LM Studio, start the local server and ONYX will detect it at its default address.",
    ],
    links: [
      { label: "Get a Gemini API key", url: "https://aistudio.google.com/apikey" },
      { label: "Ollama", url: "https://ollama.com/" },
      { label: "LM Studio", url: "https://lmstudio.ai/" },
    ],
  },
  {
    id: "openrouter",
    title: "OpenRouter keys (planned provider)",
    paragraphs: [
      "OpenRouter support is planned. When it arrives, this is how you will create a key.",
    ],
    steps: [
      "Create an account at openrouter.ai.",
      "Open the API keys page in your OpenRouter settings.",
      "Create a new key and give it a clear name such as ONYX Desktop.",
      "Set a spending limit so usage never exceeds your budget.",
      "Copy the key once and paste it into ONYX. Never post it in public places.",
      "Test the connection, then choose a model in the Model Manager.",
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
      "When you use a cloud provider, your messages are sent to that provider under their terms. With a local model nothing leaves your computer.",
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
      "ONYX is open source. The repository contains the website, the desktop application and the release workflows, with setup instructions in its README.",
    ],
    links: [{ label: "ONYX on GitHub", url: "https://github.com/someone-aditya/OnyxAI" }],
  },
];

export const DEV_HISTORY: Array<{ date: string; title: string; items: string[] }> = [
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
