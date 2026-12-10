import { createFileRoute } from "@tanstack/react-router";
import { PreviewPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/preview")({
  head: () => pageHead("preview"),
  component: PreviewPage,
});
