import { createFileRoute } from "@tanstack/react-router";
import { DownloadPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/download")({
  head: () => pageHead("download"),
  component: DownloadPage,
});
