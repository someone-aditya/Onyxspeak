import { createFileRoute } from "@tanstack/react-router";
import { AboutPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/about")({
  head: () => pageHead("about"),
  component: AboutPage,
});
