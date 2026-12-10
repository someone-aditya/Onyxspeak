import { Link, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { PageId } from "./site/content";
import { SiteLayout } from "./site/SiteLayout";
import { SiteLinkProvider, type SiteLinkProps } from "./site/link";

export const PAGE_PATHS = {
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
} as const satisfies Record<PageId, string>;

function renderLink({ to, className, children, onClick, current }: SiteLinkProps) {
  return (
    <Link
      to={PAGE_PATHS[to]}
      {...(className ? { className } : {})}
      {...(onClick ? { onClick } : {})}
      {...(current ? { "aria-current": "page" as const } : {})}
    >
      {children}
    </Link>
  );
}

// Connects the shared site pages to this app's routes and wraps them in the header and footer.
export function RoutedSite({ children }: { children: ReactNode }) {
  const pathname = useLocation({ select: (l) => l.pathname });
  const normalized = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const active =
    (Object.keys(PAGE_PATHS) as PageId[]).find((id) => PAGE_PATHS[id] === normalized) ?? null;

  return (
    <SiteLinkProvider value={renderLink}>
      <SiteLayout active={active}>{children}</SiteLayout>
    </SiteLinkProvider>
  );
}
