import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Wholesale ERP — Inventory & Sales" },
    { name: "description", content: "Wholesale business workspace for inventory, sales, purchasing, and financial records." },
    { property: "og:title", content: "Wholesale ERP — Inventory & Sales" },
    { property: "og:description", content: "Manage wholesale inventory, sales, purchases, and business records." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
