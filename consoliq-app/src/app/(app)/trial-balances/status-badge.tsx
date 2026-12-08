import { Badge } from "@/components/ui/badge";

export function TbStatusBadge({ status }: { status: "draft" | "submitted" | "approved" | "rejected" | null }) {
  switch (status) {
    case "approved":
      return <Badge>Approved</Badge>;
    case "submitted":
      return <Badge className="bg-sky-600 text-white">Awaiting review</Badge>;
    case "rejected":
      return <Badge variant="destructive">Rejected</Badge>;
    case "draft":
      return <Badge variant="secondary">Draft</Badge>;
    default:
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Not uploaded
        </Badge>
      );
  }
}
