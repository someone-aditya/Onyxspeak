import { createFileRoute } from "@tanstack/react-router";
import { ChangelogPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/changelog")({
  head: () => pageHead("changelog"),
  component: ChangelogPage,
});
