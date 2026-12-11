import { useState, type ReactNode } from "react";
import { Download, Menu, X } from "lucide-react";
import { BRAND, MAIN_NAV, PAGE_META, type PageId } from "./content";
import { SiteLink } from "./link";

const FOOTER: Array<{ title: string; pages: PageId[] }> = [
  { title: "Product", pages: ["features", "how-it-works", "preview", "screenshots", "download"] },
  { title: "Resources", pages: ["docs", "changelog", "support"] },
  { title: "Project", pages: ["about", "login", "signup", "privacy", "terms"] },
];

function OnyxSiteLogo() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polygon
        points="12,2 20.66,7 20.66,17 12,22 3.34,17 3.34,7"
        stroke="currentColor"
        strokeOpacity="0.88"
        strokeWidth="1.5"
      />
      <polygon
        points="12,6.2 17.02,9.1 17.02,14.9 12,17.8 6.98,14.9 6.98,9.1"
        stroke="var(--cyan)"
        strokeWidth="1.4"
      />
      <circle cx="12" cy="12" r="2" fill="var(--cyan)" />
    </svg>
  );
}

export function SiteLayout({ active, children }: { active: PageId | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-5 sm:px-6">
          <SiteLink
            to="home"
            onClick={close}
            className="inline-flex shrink-0 items-center gap-2.5 font-display text-lg font-bold tracking-[0.2em] text-foreground"
          >
            <OnyxSiteLogo />
            <span>{BRAND.name}</span>
          </SiteLink>

          <nav
            aria-label="Main"
            className="hidden items-center gap-5 text-sm text-muted-foreground xl:flex"
          >
            {MAIN_NAV.map((page) => (
              <SiteLink
                key={page}
                to={page}
                current={active === page}
                className={`whitespace-nowrap border-b pb-0.5 transition-colors hover:text-foreground ${
                  active === page ? "border-cyan text-foreground" : "border-transparent"
                }`}
              >
                {PAGE_META[page].label}
              </SiteLink>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <SiteLink
              to="login"
              className="hidden whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground sm:inline"
            >
              Login / Sign Up
            </SiteLink>
            <SiteLink
              to="download"
              onClick={close}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Download className="size-4" />
              Download ONYX
            </SiteLink>
            <button
              type="button"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="rounded-md border border-border p-2 text-foreground xl:hidden"
            >
              {open ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </div>

        {open && (
          <nav aria-label="Mobile" className="border-t border-border bg-card px-5 py-3 xl:hidden">
            <div className="mx-auto grid max-w-7xl gap-1 sm:grid-cols-2">
              {[...MAIN_NAV, "screenshots" as const, "login" as const, "signup" as const].map(
                (page) => (
                  <SiteLink
                    key={page}
                    to={page}
                    onClick={close}
                    current={active === page}
                    className={`rounded-md px-3 py-2.5 text-sm ${
                      active === page ? "bg-muted text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {PAGE_META[page].label}
                  </SiteLink>
                ),
              )}
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-border bg-background">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 font-display text-sm font-bold tracking-[0.2em]">
              <OnyxSiteLogo />
              <span>{BRAND.name}</span>
            </div>
            <p className="max-w-xs text-sm text-muted-foreground">{BRAND.tagline}</p>
            <p className="text-xs text-muted-foreground">Created by {BRAND.creator}.</p>
            <a
              href={BRAND.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-sm text-foreground underline decoration-border underline-offset-4 hover:decoration-cyan"
            >
              GitHub
            </a>
          </div>
          {FOOTER.map((col) => (
            <div key={col.title} className="space-y-3">
              <div className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
                {col.title}
              </div>
              <ul className="space-y-2 text-sm">
                {col.pages.map((page) => (
                  <li key={page}>
                    <SiteLink
                      to={page}
                      className="text-foreground/80 transition-colors hover:text-foreground"
                    >
                      {PAGE_META[page].label}
                    </SiteLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </footer>
    </div>
  );
}
