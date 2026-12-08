import { Badge } from "@/components/ui/badge";

export function JournalStatusBadge({
  status,
}: {
  status: "draft" | "submitted" | "approved" | "rejected";
}) {
  switch (status) {
    case "approved":
      return <Badge>Approved</Badge>;
    case "submitted":
      return <Badge className="bg-sky-600 text-white">Awaiting review</Badge>;
    case "rejected":
      return <Badge variant="destructive">Rejected</Badge>;
    default:
      return <Badge variant="secondary">Draft</Badge>;
  }
}
