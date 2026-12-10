import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/components/site/pages";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/login")({
  head: () => pageHead("login"),
  component: () => <AccountPage mode="login" />,
});
