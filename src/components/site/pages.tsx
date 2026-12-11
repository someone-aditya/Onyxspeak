import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Bug,
  Cloud,
  HardDrive,
  Mic,
  Shuffle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Github,
  Lightbulb,
  ShieldCheck,
} from "lucide-react";
import { AppPreview } from "./AppPreview";
import {
  ACCOUNT_USES,
  AI_MODES,
  BRAND,
  DEPENDENCIES,
  DEV_HISTORY,
  DOCS,
  DOWNLOAD_TARGETS,
  FAQ,
  FEATURE_GROUPS,
  HIGHLIGHTS,
  LEGAL_UPDATED,
  MAC_REQUIREMENTS,
  PLATFORMS,
  PRIVACY,
  REQUIREMENTS,
  SECURITY_POINTS,
  STEPS,
  TERMS,
  VOICE_MODES,
  type DownloadTarget,
  type FeatureStatus,
} from "./content";
import { FacePreview } from "./FacePreview";
import { SiteLink } from "./link";
import {
  detectOs,
  formatDate,
  formatSize,
  latestRelease,
  pickTargetDownload,
  useReleases,
  type OsId,
  type ReleaseState,
} from "./releases";

const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90";
const quietBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-5 py-3 text-sm font-medium text-foreground transition-colors hover:border-cyan/60";
const card = "rounded-xl border border-border bg-card";

function Eyebrow({ children }: { children: ReactNode }) {
  return <div className="font-mono text-xs tracking-widest text-cyan uppercase">{children}</div>;
}

function PageIntro({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="max-w-2xl space-y-4">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="font-display text-4xl font-bold tracking-tight text-balance text-foreground sm:text-5xl">
        {title}
      </h1>
      <p className="text-base leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="onyx-rise mx-auto max-w-7xl space-y-14 px-5 py-14 sm:px-6 sm:py-20">
      {children}
    </div>
  );
}

function SectionHead({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="max-w-2xl space-y-3">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="font-display text-2xl font-semibold tracking-tight text-balance text-foreground sm:text-3xl">
        {title}
      </h2>
      {children ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{children}</p>
      ) : null}
    </div>
  );
}

function External({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className ?? quietBtn}>
      {children}
      <ExternalLink className="size-3.5 shrink-0" />
    </a>
  );
}

function StatusTag({ status }: { status: FeatureStatus }) {
  return status === "alpha" ? (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-cyan/35 bg-cyan/10 px-2 py-0.5 font-mono text-[11px] text-cyan">
      <CheckCircle2 className="size-3" /> In the alpha
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
      <Clock className="size-3" /> Planned
    </span>
  );
}

function StepList() {
  return (
    <ol className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((step, i) => (
        <li key={step.title} className={`${card} space-y-3 p-6`}>
          <div className="font-mono text-sm text-cyan tabular-nums">0{i + 1}</div>
          <h3 className="font-display text-lg font-semibold text-foreground">{step.title}</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}

function LatestRelease({ state }: { state: ReleaseState }) {
  if (state.status === "loading") {
    return <p className="text-sm text-muted-foreground">Checking GitHub for published releases…</p>;
  }
  if (state.status === "error") {
    return (
      <p className="text-sm text-muted-foreground">
        The release list could not be read from GitHub right now. You can look at it directly on
        GitHub.
      </p>
    );
  }
  const release = latestRelease(state.releases);
  if (!release) {
    return (
      <div className="space-y-1">
        <div className="font-display text-lg font-semibold text-foreground">
          No release published yet
        </div>
        <p className="text-sm text-muted-foreground">
          ONYX is in development. The first installer will appear here the moment it is published.
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-3">
        <div className="font-display text-lg font-semibold text-foreground">{release.name}</div>
        <span className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
          {release.tag}
          {release.prerelease ? " · beta" : ""}
        </span>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        Published {formatDate(release.publishedAt)}
      </p>
    </div>
  );
}

export function HomePage() {
  const releases = useReleases();
  return (
    <div className="onyx-rise">
      <section className="relative overflow-hidden border-b border-border">
        <div className="onyx-glow pointer-events-none absolute inset-0" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
          <div className="space-y-7">
            <Eyebrow>Voice-first personal AI for your desktop</Eyebrow>
            <h1 className="font-display text-5xl leading-[1.05] font-bold tracking-tight text-balance text-foreground sm:text-6xl">
              {BRAND.tagline}
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
              {BRAND.summary}
            </p>
            <div className="flex flex-wrap gap-3">
              <SiteLink to="download" className={primaryBtn}>
                <Download className="size-4" />
                Download ONYX
              </SiteLink>
              <SiteLink to="features" className={quietBtn}>
                Explore Features
                <ArrowRight className="size-4" />
              </SiteLink>
            </div>
            <p className="text-xs text-muted-foreground">
              Windows (.exe) &amp; macOS (.dmg) desktop installers · Created by {BRAND.creator}
            </p>
          </div>
          <FacePreview />
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-24 px-5 py-20 sm:px-6">
        <section className="space-y-8">
          <SectionHead eyebrow="Highlights" title="An assistant that belongs to you">
            ONYX runs on your computer, uses the AI you choose and asks before it acts.
          </SectionHead>
          <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {HIGHLIGHTS.map((h) => (
              <div key={h.title} className="space-y-2 bg-card p-6">
                <h3 className="font-display text-lg font-semibold text-foreground">{h.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{h.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-8">
          <SectionHead eyebrow="Voice first" title="Say it. ONYX is built to listen.">
            Four ways of working are designed around speaking, with typing and clicking always there
            as an alternative. Each one is marked with what exists today.
          </SectionHead>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {VOICE_MODES.map((mode) => (
              <div key={mode.title} className={`${card} flex flex-col gap-3 p-6`}>
                <div className="flex items-center justify-between gap-3">
                  <Mic className="size-4 shrink-0 text-cyan" />
                  <StatusTag status={mode.status} />
                </div>
                <h3 className="font-display text-lg font-semibold text-foreground">{mode.title}</h3>
                <p className="font-display text-sm text-foreground/90 italic">{mode.say}</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{mode.body}</p>
              </div>
            ))}
          </div>
          <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
            Nothing on this page listens to you: the examples are illustrations. Voice works only
            inside the installed desktop app.
          </p>
        </section>

        <section className="space-y-8">
          <SectionHead eyebrow="Online or offline" title="You choose where the thinking happens">
            A switch in the app sets the mode, and ONYX always shows which provider is answering.
          </SectionHead>
          <AiModeCards />
          <SiteLink
            to="download"
            className="inline-flex items-center gap-1.5 text-sm text-cyan hover:underline"
          >
            What to install for offline AI <ArrowRight className="size-3.5" />
          </SiteLink>
        </section>

        <section className="space-y-8">
          <SectionHead eyebrow="How ONYX works" title="From download to first conversation" />
          <StepList />
        </section>

        <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="space-y-5">
            <SectionHead
              eyebrow="The desktop app"
              title="One calm workspace, not a crowded dashboard"
            >
              A collapsible sidebar keeps the assistant, your tasks, your models and your settings
              each in their own place.
            </SectionHead>
            <SiteLink to="preview" className={quietBtn}>
              See the product preview
              <ArrowRight className="size-4" />
            </SiteLink>
          </div>
          <AppPreview />
        </section>

        <section className="space-y-8">
          <SectionHead eyebrow="Platforms" title="Where ONYX runs" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PLATFORMS.map((p) => (
              <div key={p.os} className={`${card} space-y-2 p-6`}>
                <h3 className="font-display text-lg font-semibold text-foreground">{p.name}</h3>
                <div className="font-mono text-xs text-cyan">{p.file}</div>
                <p className="text-sm text-muted-foreground">{p.note}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-8">
          <SectionHead eyebrow="Security and privacy" title="Built to keep you in control" />
          <div className="grid gap-5 md:grid-cols-2">
            {SECURITY_POINTS.map((s) => (
              <div key={s.title} className={`${card} flex gap-4 p-6`}>
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-cyan" />
                <div className="min-w-0 space-y-1.5">
                  <h3 className="font-display text-base font-semibold text-foreground">
                    {s.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          className={`${card} flex flex-col justify-between gap-6 p-6 sm:p-8 md:flex-row md:items-center`}
        >
          <div className="space-y-3">
            <Eyebrow>Latest release</Eyebrow>
            <LatestRelease state={releases} />
          </div>
          <div className="flex flex-wrap gap-3">
            <SiteLink to="download" className={primaryBtn}>
              Go to downloads
            </SiteLink>
            <SiteLink to="changelog" className={quietBtn}>
              Changelog
            </SiteLink>
          </div>
        </section>

        <section className="grid gap-10 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
          <SectionHead eyebrow="Questions" title="Frequently asked" />
          <FaqList />
        </section>
      </div>
    </div>
  );
}

const MODE_ICONS = [Cloud, HardDrive, Shuffle];

function AiModeCards() {
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {AI_MODES.map((mode, i) => {
        const Icon = MODE_ICONS[i] ?? Cloud;
        return (
          <div key={mode.title} className={`${card} space-y-3 p-6`}>
            <Icon className="size-5 text-cyan" />
            <h3 className="font-display text-lg font-semibold text-foreground">
              {mode.title} mode
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{mode.body}</p>
            <p className="border-t border-border pt-3 text-xs text-foreground/90">
              <span className="text-muted-foreground">You need: </span>
              {mode.needs}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function FaqList() {
  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-card">
      {FAQ.map((item) => (
        <details key={item.q} className="group p-5">
          <summary className="cursor-pointer list-none font-display text-base font-medium text-foreground marker:hidden">
            <span className="flex items-center justify-between gap-4">
              {item.q}
              <span className="text-cyan transition-transform group-open:rotate-45">+</span>
            </span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
        </details>
      ))}
    </div>
  );
}

export function FeaturesPage() {
  return (
    <Page>
      <PageIntro eyebrow="Features" title="What ONYX does, and what is coming">
        Every feature is marked honestly. "In the alpha" means it exists in the current desktop
        build. "Planned" means it is on the roadmap and not available yet.
      </PageIntro>
      {FEATURE_GROUPS.map((group) => (
        <section key={group.title} className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-2xl font-semibold text-foreground">{group.title}</h2>
            <p className="text-sm text-muted-foreground">{group.intro}</p>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {group.features.map((f) => (
              <div key={f.title} className={`${card} space-y-3 p-6`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h3 className="font-display text-lg font-semibold text-foreground">{f.title}</h3>
                  <StatusTag status={f.status} />
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </section>
      ))}
      <DownloadCta />
    </Page>
  );
}

function DownloadCta() {
  return (
    <section
      className={`${card} flex flex-col items-start justify-between gap-5 p-6 sm:p-8 md:flex-row md:items-center`}
    >
      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-semibold text-foreground">
          ONYX runs on your desktop
        </h2>
        <p className="text-sm text-muted-foreground">
          The assistant is used through the installed application, never through this website.
        </p>
      </div>
      <SiteLink to="download" className={primaryBtn}>
        <Download className="size-4" />
        Download ONYX
      </SiteLink>
    </section>
  );
}

export function HowItWorksPage() {
  return (
    <Page>
      <PageIntro eyebrow="How it works" title="Four steps to your own assistant">
        ONYX is a program you install. Once it is on your computer you choose which AI it thinks
        with, and everything else stays local.
      </PageIntro>
      <StepList />
      <section className="grid gap-5 md:grid-cols-2">
        <div className={`${card} space-y-3 p-6`}>
          <h2 className="font-display text-lg font-semibold text-foreground">
            Online, with a cloud model
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Add your own API key in the app. Your messages go from your computer straight to the
            provider you chose. If the provider is unreachable or your key is rejected, ONYX tells
            you why and lets you retry or pick another model you have set up.
          </p>
        </div>
        <div className={`${card} space-y-3 p-6`}>
          <h2 className="font-display text-lg font-semibold text-foreground">
            Offline, with a local model
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Run Ollama or LM Studio on the same computer and select it in ONYX. Nothing is sent over
            the internet, and there is nothing to pay a provider.
          </p>
        </div>
      </section>
      <DownloadCta />
    </Page>
  );
}

export function PreviewPage() {
  return (
    <Page>
      <PageIntro eyebrow="Product preview" title="A look inside ONYX">
        ONYX has not published screenshots of a released build yet. Until then, here is the real
        digital face from the app and an illustration of the workspace layout.
      </PageIntro>
      <section className="grid items-start gap-10 lg:grid-cols-2">
        <div className="space-y-4">
          <FacePreview />
          <p className="text-xs text-muted-foreground">
            This is the same face the desktop app renders. Here it only changes expression; it
            cannot hear or answer.
          </p>
        </div>
        <div className="space-y-4">
          <h2 className="font-display text-2xl font-semibold text-foreground">
            The digital human face
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            A fictional face drawn as a silver particle mesh with restrained cyan light. It idles,
            listens, thinks and speaks, blinks naturally and moves its mouth with speech. It is
            built to run on ordinary computers and switches to a simple 2D presence where 3D
            graphics are unavailable.
          </p>
          <ul className="grid grid-cols-2 gap-2 text-sm text-foreground sm:grid-cols-4">
            {[
              "Idle",
              "Listening",
              "Thinking",
              "Speaking",
              "Happy",
              "Serious",
              "Error",
              "Executing",
            ].map((s) => (
              <li
                key={s}
                className="rounded-md border border-border bg-card px-3 py-2 text-center text-xs"
              >
                {s}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section
        className={`${card} flex flex-col items-start justify-between gap-4 p-6 md:flex-row md:items-center`}
      >
        <p className="text-sm text-muted-foreground">
          Looking for pictures of the real application?
        </p>
        <SiteLink to="screenshots" className={quietBtn}>
          Screenshots <ArrowRight className="size-4" />
        </SiteLink>
      </section>
      <section className="space-y-6">
        <SectionHead eyebrow="Workspace" title="The desktop layout">
          Home, Assistant, Mission Control, Creator Studio, Knowledge Library, Integrations, AI
          Models, System Monitor and Settings each get their own screen.
        </SectionHead>
        <AppPreview />
      </section>
      <DownloadCta />
    </Page>
  );
}

export function DocsPage() {
  return (
    <Page>
      <PageIntro eyebrow="Documentation" title="Set up and use ONYX">
        Short guides for installing ONYX, connecting an AI provider and understanding where your
        data lives.
      </PageIntro>
      <div className="grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="On this page"
          className="hidden space-y-1 self-start text-sm lg:sticky lg:top-24 lg:block"
        >
          {DOCS.map((d) => (
            <a
              key={d.id}
              href={`#${d.id}`}
              className="block rounded-md px-3 py-2 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              {d.title}
            </a>
          ))}
        </nav>
        <div className="space-y-6">
          {DOCS.map((d) => (
            <section key={d.id} id={d.id} className={`${card} scroll-mt-24 space-y-4 p-6 sm:p-8`}>
              <h2 className="font-display text-xl font-semibold text-foreground">{d.title}</h2>
              {d.paragraphs.map((p) => (
                <p key={p} className="text-sm leading-relaxed text-muted-foreground">
                  {p}
                </p>
              ))}
              {d.steps ? (
                <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground marker:text-cyan">
                  {d.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              ) : null}
              {d.links ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {d.links.map((l) => (
                    <External
                      key={l.url}
                      href={l.url}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs text-foreground transition-colors hover:border-cyan/60"
                    >
                      {l.label}
                    </External>
                  ))}
                </div>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </Page>
  );
}

export function ChangelogPage() {
  const state = useReleases();
  return (
    <Page>
      <PageIntro eyebrow="Changelog" title="Releases and progress">
        Published releases come straight from GitHub Releases. Development history lists work that
        has been done in the project but may not be in a published installer yet.
      </PageIntro>

      <section className="space-y-5">
        <h2 className="font-display text-2xl font-semibold text-foreground">Published releases</h2>
        {state.status === "loading" && (
          <p className="text-sm text-muted-foreground">Checking GitHub…</p>
        )}
        {state.status === "error" && (
          <div className={`${card} space-y-3 p-6`}>
            <p className="text-sm text-muted-foreground">
              The release list could not be read from GitHub right now.
            </p>
            <External href={BRAND.releasesUrl}>Open releases on GitHub</External>
          </div>
        )}
        {state.status === "ready" && state.releases.length === 0 && (
          <div className={`${card} p-6`}>
            <p className="text-sm text-muted-foreground">
              No release has been published yet. The first one will be listed here automatically.
            </p>
          </div>
        )}
        {state.status === "ready" &&
          state.releases.map((r) => (
            <article key={r.tag} className={`${card} space-y-3 p-6 sm:p-8`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-foreground">{r.name}</h3>
                <span className="font-mono text-xs text-muted-foreground">
                  {r.tag}
                  {r.prerelease ? " · beta" : ""} · {formatDate(r.publishedAt)}
                </span>
              </div>
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
                {r.notes || "No release notes were written for this release."}
              </p>
              <External
                href={r.pageUrl}
                className="inline-flex items-center gap-1.5 text-xs text-cyan underline-offset-4 hover:underline"
              >
                View on GitHub
              </External>
            </article>
          ))}
      </section>

      <section className="space-y-5">
        <h2 className="font-display text-2xl font-semibold text-foreground">Development history</h2>
        {DEV_HISTORY.map((entry) => (
          <article key={entry.title} className={`${card} space-y-3 p-6 sm:p-8`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-lg font-semibold text-foreground">{entry.title}</h3>
              <span className="font-mono text-xs text-muted-foreground">{entry.date}</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground marker:text-cyan">
              {entry.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>
    </Page>
  );
}

export function AboutPage() {
  return (
    <Page>
      <PageIntro eyebrow="About" title="An assistant beyond commands">
        ONYX is a personal project with a simple idea: your assistant should live on your own
        computer, use the intelligence you choose, and treat your data as yours.
      </PageIntro>
      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
        <div className={`${card} space-y-4 p-6 sm:p-8`}>
          <Eyebrow>Creator</Eyebrow>
          <h2 className="font-display text-2xl font-semibold text-foreground">{BRAND.creator}</h2>
          <p className="text-base leading-relaxed text-foreground/90">{BRAND.creatorBio}</p>
        </div>
        <div className={`${card} space-y-4 p-6 sm:p-8`}>
          <Eyebrow>Open source</Eyebrow>
          <p className="text-sm leading-relaxed text-muted-foreground">
            ONYX is developed in the open. Read the code, follow the progress or report a problem on
            GitHub.
          </p>
          <External href={BRAND.repoUrl}>
            <Github className="size-4" />
            ONYX on GitHub
          </External>
        </div>
      </section>
      <section className="grid gap-5 md:grid-cols-3">
        {[
          ["Yours", "Runs on your computer, with your choice of AI and no account required."],
          ["Honest", "ONYX never claims to do something it cannot do, and never fakes a result."],
          ["Careful", "Anything that changes your computer waits for your permission."],
        ].map(([title, body]) => (
          <div key={title} className={`${card} space-y-2 p-6`}>
            <h3 className="font-display text-lg font-semibold text-foreground">{title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
          </div>
        ))}
      </section>
    </Page>
  );
}

export function SupportPage() {
  return (
    <Page>
      <PageIntro eyebrow="Support" title="Help with ONYX">
        Support for ONYX happens in the open on GitHub, so answers help everyone. You need a free
        GitHub account to write there.
      </PageIntro>
      <section className="grid gap-5 md:grid-cols-3">
        <div className={`${card} space-y-4 p-6`}>
          <Bug className="size-5 text-cyan" />
          <h2 className="font-display text-lg font-semibold text-foreground">Report a problem</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Tell us what happened, what you expected and your ONYX version. Never include an API
            key.
          </p>
          <External href={BRAND.newIssueUrl}>Open a new issue</External>
        </div>
        <div className={`${card} space-y-4 p-6`}>
          <Lightbulb className="size-5 text-cyan" />
          <h2 className="font-display text-lg font-semibold text-foreground">Suggest a feature</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Ideas are welcome. Check the existing issues first in case someone has already asked.
          </p>
          <External href={BRAND.issuesUrl}>Browse issues</External>
        </div>
        <div className={`${card} space-y-4 p-6`}>
          <ShieldCheck className="size-5 text-cyan" />
          <h2 className="font-display text-lg font-semibold text-foreground">Read the guides</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Installation, provider keys, local models and privacy are covered in the documentation.
          </p>
          <SiteLink to="docs" className={quietBtn}>
            Documentation
          </SiteLink>
        </div>
      </section>
      <section className="grid gap-10 lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
        <SectionHead eyebrow="Questions" title="Frequently asked" />
        <FaqList />
      </section>
    </Page>
  );
}

function TargetCard({
  target,
  state,
  mine,
}: {
  target: DownloadTarget;
  state: ReleaseState;
  mine: boolean;
}) {
  const choice = state.status === "ready" ? pickTargetDownload(state.releases, target.id) : null;
  return (
    <article className={`${card} flex flex-col gap-4 p-6 ${mine ? "border-cyan/60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-foreground">{target.name}</h3>
          <div className="font-mono text-xs text-cyan">{target.file}</div>
        </div>
        {mine ? (
          <span className="shrink-0 rounded-md border border-cyan/35 bg-cyan/10 px-2 py-0.5 font-mono text-[11px] text-cyan">
            Your system
          </span>
        ) : null}
      </div>

      <div aria-live="polite" className="space-y-3">
        {target.kind === "future" ? (
          <div className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            Coming later
          </div>
        ) : state.status === "loading" ? (
          <p className="text-sm text-muted-foreground">Checking GitHub…</p>
        ) : state.status === "error" ? (
          <p className="text-sm text-muted-foreground">
            The release list could not be read right now, so no download is offered.
          </p>
        ) : choice ? (
          <>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm tabular-nums">
              <dt className="text-muted-foreground">Version</dt>
              <dd className="font-mono text-foreground">
                {choice.release.tag}
                {choice.release.prerelease ? " · beta" : ""}
              </dd>
              {choice.asset.sizeBytes > 0 ? (
                <>
                  <dt className="text-muted-foreground">Size</dt>
                  <dd className="text-foreground">{formatSize(choice.asset.sizeBytes)}</dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">Published</dt>
              <dd className="text-foreground">{formatDate(choice.release.publishedAt)}</dd>
            </dl>
            <a href={choice.asset.url} className={`${primaryBtn} w-full`}>
              <Download className="size-4 shrink-0" />
              <span className="min-w-0 truncate">Download {choice.asset.name}</span>
            </a>
            <External
              href={choice.release.pageUrl}
              className="inline-flex items-center gap-1.5 text-xs text-cyan underline-offset-4 hover:underline"
            >
              Release notes
            </External>
          </>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            Coming Soon · Release not published yet
          </div>
        )}
      </div>

      <div className="mt-auto space-y-2 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          <span className="text-foreground">Requires: </span>
          {target.requirements}
        </p>
        <p>
          <span className="text-foreground">
            {target.kind === "future" ? "Note: " : "Install: "}
          </span>
          {target.install}
        </p>
      </div>
    </article>
  );
}

export function DownloadPage() {
  const state = useReleases();
  const [os, setOs] = useState<OsId | null>(null);

  useEffect(() => {
    setOs(detectOs(window.navigator.userAgent));
  }, []);

  const latest = state.status === "ready" ? latestRelease(state.releases) : null;

  return (
    <Page>
      <PageIntro eyebrow="Downloads and requirements" title="Download ONYX">
        Every button on this page leads to a real file on GitHub Releases or to an official download
        page. Where an installer has not been published, the card says so. No account is needed.
      </PageIntro>

      <section className="space-y-6">
        <SectionHead eyebrow="The application" title="ONYX for Windows and macOS" />
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {DOWNLOAD_TARGETS.filter((target) => target.kind === "release").map((target) => (
            <TargetCard key={target.id} target={target} state={state} mine={os === target.os} />
          ))}
        </div>

        <div className="space-y-3 pt-2">
          <div className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
            Deferred platforms (future releases)
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {DOWNLOAD_TARGETS.filter((target) => target.kind === "future").map((target) => (
              <TargetCard key={target.id} target={target} state={state} mine={os === target.os} />
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <External href={BRAND.releasesUrl}>All releases on GitHub</External>
          <SiteLink to="changelog" className={quietBtn}>
            Changelog
          </SiteLink>
        </div>
      </section>

      {latest?.notes ? (
        <section className={`${card} space-y-3 p-6 sm:p-8`}>
          <Eyebrow>Release notes · {latest.tag}</Eyebrow>
          <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
            {latest.notes}
          </p>
        </section>
      ) : null}

      <section className="space-y-6">
        <SectionHead eyebrow="What else you need" title="Online AI or offline AI">
          ONYX needs a language model to think with. Which extra software you need depends on where
          that model runs.
        </SectionHead>
        <AiModeCards />
      </section>

      <section className="space-y-6">
        <SectionHead eyebrow="For offline AI" title="Local model runtimes">
          Install one of these, not both, and download at least one model with it. Downloading a
          model needs internet; using a model you already downloaded works with no connection. ONYX
          never downloads or installs other software for you.
        </SectionHead>
        <div className="grid gap-5 lg:grid-cols-2">
          {DEPENDENCIES.map((dep) => (
            <article key={dep.name} className={`${card} flex flex-col gap-4 p-6 sm:p-8`}>
              <h3 className="font-display text-xl font-semibold text-foreground">{dep.name}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{dep.summary}</p>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground marker:text-cyan">
                {dep.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <div className="mt-auto pt-2">
                <External href={dep.url}>{dep.urlLabel}</External>
              </div>
            </article>
          ))}
        </div>
        <div className={`${card} space-y-2 p-6`}>
          <h3 className="font-display text-base font-semibold text-foreground">
            About voice when offline
          </h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Ollama and LM Studio run language models only. They do not add speech recognition or a
            speaking voice. ONYX speaks with the voices already installed on your computer, and its
            own local speech recognition engine is still in development, so listening is not
            available offline yet.
          </p>
        </div>
      </section>

      <section className="space-y-6">
        <SectionHead eyebrow="System requirements" title="Minimum desktop hardware &amp; OS" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className={`${card} space-y-3 p-6`}>
            <h2 className="font-display text-base font-semibold text-foreground">
              Windows requirements
            </h2>
            <dl className="divide-y divide-border text-sm">
              {REQUIREMENTS.map(([k, v]) => (
                <div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[130px_minmax(0,1fr)]">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className={`${card} space-y-3 p-6`}>
            <h2 className="font-display text-base font-semibold text-foreground">
              macOS requirements
            </h2>
            <dl className="divide-y divide-border text-sm">
              {MAC_REQUIREMENTS.map(([k, v]) => (
                <div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[130px_minmax(0,1fr)]">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <div className={`${card} space-y-3 p-6`}>
          <h2 className="font-display text-base font-semibold text-foreground">
            After downloading
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Install and open ONYX Desktop. The 9-step First-Launch Setup Wizard helps you pick
            Online, Offline or Auto mode, enter an API key in your OS vault, or check whether Ollama
            or LM Studio is running. Installing ONYX does not bundle local models—download models
            inside Ollama/LM Studio or via the curated downloader inside ONYX AI Models.
          </p>
          <SiteLink
            to="how-it-works"
            className="inline-flex items-center gap-1.5 text-sm text-cyan hover:underline"
          >
            How it works <ArrowRight className="size-3.5" />
          </SiteLink>
        </div>
      </section>
    </Page>
  );
}

export function ScreenshotsPage() {
  return (
    <Page>
      <PageIntro eyebrow="Screenshots" title="ONYX on screen">
        No screenshots of a released build have been published yet, and this page will not show
        mock-ups dressed up as the real thing. Real screenshots are added with the first release.
      </PageIntro>
      <section className={`${card} flex flex-col items-start gap-4 p-6 sm:p-8`}>
        <div className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
          <Clock className="size-3.5" />
          Screenshots not available yet
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Until then, the product preview shows the real digital face from the app and a labelled
          illustration of the workspace layout.
        </p>
        <SiteLink to="preview" className={quietBtn}>
          Product preview <ArrowRight className="size-4" />
        </SiteLink>
      </section>
      <section className="space-y-6">
        <SectionHead eyebrow="Illustration" title="The planned workspace layout" />
        <AppPreview />
      </section>
      <DownloadCta />
    </Page>
  );
}

export function LegalPage({ doc }: { doc: "privacy" | "terms" }) {
  const sections = doc === "privacy" ? PRIVACY : TERMS;
  return (
    <Page>
      <PageIntro eyebrow="Legal" title={doc === "privacy" ? "Privacy Policy" : "Terms of Service"}>
        Last updated {LEGAL_UPDATED}. Written in plain language for the ONYX website and the ONYX
        desktop application.
      </PageIntro>
      <div className="max-w-3xl space-y-6">
        {sections.map((section) => (
          <section key={section.title} className={`${card} space-y-3 p-6 sm:p-8`}>
            <h2 className="font-display text-xl font-semibold text-foreground">{section.title}</h2>
            {section.paragraphs.map((p) => (
              <p key={p} className="text-sm leading-relaxed text-muted-foreground">
                {p}
              </p>
            ))}
          </section>
        ))}
        <SiteLink
          to={doc === "privacy" ? "terms" : "privacy"}
          className="inline-flex items-center gap-1.5 text-sm text-cyan hover:underline"
        >
          {doc === "privacy" ? "Terms of Service" : "Privacy Policy"}{" "}
          <ArrowRight className="size-3.5" />
        </SiteLink>
      </div>
    </Page>
  );
}

export function AccountPage({ mode }: { mode: "login" | "signup" }) {
  return (
    <div className="onyx-rise mx-auto max-w-xl px-5 py-20 sm:px-6">
      <div className={`${card} space-y-6 p-6 sm:p-10`}>
        <div className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
          <Clock className="size-3.5" />
          Not open yet
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
          {mode === "login" ? "Login" : "Sign Up"}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          ONYX accounts are optional and have not opened yet, so there is nothing to{" "}
          {mode === "login" ? "sign in to" : "sign up for"} today. You do not need an account to
          download or use ONYX.
        </p>
        <div className="space-y-2">
          <div className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
            What accounts are planned for
          </div>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground marker:text-cyan">
            {ACCOUNT_USES.map((use) => (
              <li key={use}>{use}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap gap-3">
          <SiteLink to="download" className={primaryBtn}>
            <Download className="size-4" />
            Download ONYX
          </SiteLink>
          <SiteLink to={mode === "login" ? "signup" : "login"} className={quietBtn}>
            {mode === "login" ? "Sign Up page" : "Login page"}
          </SiteLink>
        </div>
      </div>
    </div>
  );
}
