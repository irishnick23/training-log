import type { Session } from "./contract";

const labels = {
  scheduled: "Scheduled",
  active: "In progress",
  complete: "Completed",
  partial: "Partial",
  skipped: "Skipped",
  done: "Done",
};

type Status = Session["status"] | Session["sets"][number]["status"] | "scheduled";

export function StatusBadge({ status }: { status: Status }) {
  if (status === "open") return <small>Unconfirmed</small>;
  return <span className="status-badge" data-status={status}>{labels[status]}</span>;
}
