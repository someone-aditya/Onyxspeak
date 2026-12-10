import { createFileRoute } from "@tanstack/react-router";
import { FeaturesPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/features")({
  head: () => pageHead("features"),
  component: FeaturesPage,
});
