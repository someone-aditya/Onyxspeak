import { createContext, useContext, type ReactNode } from "react";
import type { PageId } from "./content";

export interface SiteLinkProps {
  to: PageId;
  className?: string | undefined;
  children: ReactNode;
  onClick?: (() => void) | undefined;
  current?: boolean | undefined;
}

export type SiteLinkRenderer = (props: SiteLinkProps) => ReactNode;

const SiteLinkContext = createContext<SiteLinkRenderer | null>(null);

// The host app (TanStack routes on Lovable, hash routes on GitHub Pages) supplies
// how a page link is rendered, so the page components are identical in both.
export const SiteLinkProvider = SiteLinkContext.Provider;

export function SiteLink(props: SiteLinkProps) {
  const render = useContext(SiteLinkContext);
  if (!render) throw new Error("SiteLink used outside SiteLinkProvider");
  return <>{render(props)}</>;
}
