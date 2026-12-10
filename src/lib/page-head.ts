import { PAGE_META, type PageId } from "@/components/site/content";

// Per-page title and share text; every content route calls this from head().
export function pageHead(page: PageId) {
  const { title, description } = PAGE_META[page];
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
