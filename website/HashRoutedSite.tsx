import { useEffect, useState, type ReactNode } from "react";
import { PAGE_META, type PageId } from "../src/components/site/content";
import { SiteLayout } from "../src/components/site/SiteLayout";
import { SiteLinkProvider, type SiteLinkProps } from "../src/components/site/link";
import {
  AboutPage,
  AccountPage,
  ChangelogPage,
  DocsPage,
  DownloadPage,
  FeaturesPage,
  HomePage,
  HowItWorksPage,
  LegalPage,
  PreviewPage,
  ScreenshotsPage,
  SupportPage,
} from "../src/components/site/pages";

const HASH_PATHS: Record<PageId, string> = {
  home: "/",
  features: "/features",
  "how-it-works": "/how-it-works",
  preview: "/preview",
  screenshots: "/screenshots",
  docs: "/docs",
  changelog: "/changelog",
  about: "/about",
  support: "/support",
  download: "/download",
  login: "/login",
  signup: "/signup",
  privacy: "/privacy",
  terms: "/terms",
};

function readHashPage(): PageId {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const normalized = raw.length > 1 ? raw.replace(/\/$/, "") : raw;
  const match = (Object.keys(HASH_PATHS) as PageId[]).find((id) => HASH_PATHS[id] === normalized);
  return match ?? "home";
}

function renderPage(page: PageId): ReactNode {
  switch (page) {
    case "home":
      return <HomePage />;
    case "features":
      return <FeaturesPage />;
    case "how-it-works":
      return <HowItWorksPage />;
    case "preview":
      return <PreviewPage />;
    case "screenshots":
      return <ScreenshotsPage />;
    case "docs":
      return <DocsPage />;
    case "changelog":
      return <ChangelogPage />;
    case "about":
      return <AboutPage />;
    case "support":
      return <SupportPage />;
    case "download":
      return <DownloadPage />;
    case "login":
      return <AccountPage mode="login" />;
    case "signup":
      return <AccountPage mode="signup" />;
    case "privacy":
      return <LegalPage doc="privacy" />;
    case "terms":
      return <LegalPage doc="terms" />;
  }
}

export function HashRoutedSite() {
  const [active, setActive] = useState<PageId>(() => readHashPage());

  useEffect(() => {
    const sync = () => {
      const next = readHashPage();
      setActive(next);
      document.title = PAGE_META[next].title;
      window.scrollTo({ top: 0 });
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const renderLink = ({ to, className, children, onClick, current }: SiteLinkProps) => {
    const href = `#${HASH_PATHS[to]}`;
    return (
      <a
        href={href}
        {...(className ? { className } : {})}
        {...(current ? { "aria-current": "page" as const } : {})}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          onClick?.();
        }}
      >
        {children}
      </a>
    );
  };

  return (
    <SiteLinkProvider value={renderLink}>
      <SiteLayout active={active}>{renderPage(active)}</SiteLayout>
    </SiteLinkProvider>
  );
}
