import { createFileRoute } from "@tanstack/react-router";
import { ScreenshotsPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/screenshots")({
  head: () => pageHead("screenshots"),
  component: ScreenshotsPage,
});
