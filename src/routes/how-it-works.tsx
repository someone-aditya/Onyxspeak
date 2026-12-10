import { createFileRoute } from "@tanstack/react-router";
import { HowItWorksPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/how-it-works")({
  head: () => pageHead("how-it-works"),
  component: HowItWorksPage,
});
