import { createFileRoute } from "@tanstack/react-router";
import { DocsPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/docs")({
  head: () => pageHead("docs"),
  component: DocsPage,
});
