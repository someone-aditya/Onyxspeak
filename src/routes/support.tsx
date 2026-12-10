import { createFileRoute } from "@tanstack/react-router";
import { SupportPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/support")({
  head: () => pageHead("support"),
  component: SupportPage,
});
