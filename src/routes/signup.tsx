import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/signup")({
  head: () => pageHead("signup"),
  component: () => <AccountPage mode="signup" />,
});
