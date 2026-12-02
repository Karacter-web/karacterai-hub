import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ClipboardList } from "lucide-react";

import { AdminPageHeading, formatAdminDate } from "@/components/karacter/admin/admin-shared";
import { adminAuditQueryOptions } from "@/lib/admin-data";

export const Route = createFileRoute("/_authenticated/admin/audit")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminAuditQueryOptions()),
  head: () => ({
    meta: [
      { title: "Audit history | Karacter Hub Admin" },
      {
        name: "description",
        content: "Review the immutable administrative activity history for Karacter Hub.",
      },
      { property: "og:title", content: "Audit history | Karacter Hub Admin" },
      {
        property: "og:description",
        content: "Review the immutable administrative activity history for Karacter Hub.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminAudit,
});

function AdminAudit() {
  const { data: logs } = useSuspenseQuery(adminAuditQueryOptions());

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="SECURITY RECORD"
        title="Audit history"
        description={`${new Intl.NumberFormat().format(logs.length)} most recent records`}
      />

      {logs.length === 0 ? (
        <div className="admin-empty-state">
          <ClipboardList aria-hidden="true" />
          <p>No administrative activity has been recorded.</p>
        </div>
      ) : (
        <div className="admin-audit-list" aria-label="Administrative audit records">
          {logs.map((log) => (
            <article className="admin-audit-row" key={log.id}>
              <div className="admin-audit-main">
                <strong>{log.action}</strong>
                <time dateTime={log.created_at}>{formatAdminDate(log.created_at)}</time>
              </div>
              <div className="admin-audit-target">
                <span>Administrator</span>
                <code title={log.admin_user_id}>{log.admin_user_id}</code>
              </div>
              {log.target_id && (
                <div className="admin-audit-target">
                  <span>Target</span>
                  <code title={log.target_id}>{log.target_id}</code>
                </div>
              )}
              <details className="admin-audit-details">
                <summary>Record details</summary>
                <pre>{JSON.stringify(log.details, null, 2)}</pre>
              </details>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}