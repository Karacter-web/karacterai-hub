import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Activity, MessageSquareText, Users } from "lucide-react";

import { AdminMetricCard, AdminPageHeading, formatAdminDate } from "@/components/karacter/admin/admin-shared";
import { Button } from "@/components/ui/button";
import { adminOverviewQueryOptions } from "@/lib/admin-data";
import { getLanguageName, isLanguageCode, SUPPORTED_LANGUAGES } from "@/lib/languages";

export const Route = createFileRoute("/_authenticated/admin/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminOverviewQueryOptions()),
  head: () => ({
    meta: [
      { title: "Admin overview | Karacter Hub" },
      {
        name: "description",
        content: "Platform activity and account overview for Karacter Hub administrators.",
      },
      { property: "og:title", content: "Admin overview | Karacter Hub" },
      {
        property: "og:description",
        content: "Platform activity and account overview for Karacter Hub administrators.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminOverview,
});

function AdminOverview() {
  const { data: metrics } = useSuspenseQuery(adminOverviewQueryOptions());
  const knownLanguageTotal = SUPPORTED_LANGUAGES.reduce(
    (total, language) => total + (metrics.languageDistribution[language.code] ?? 0),
    0,
  );
  const generatedAt = metrics.generatedAt ? formatAdminDate(metrics.generatedAt) : "Not available";

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="PLATFORM OVERVIEW"
        title="Administration"
        description="A live summary of accounts and platform activity."
        action={(
          <Button asChild variant="outline" className="admin-heading-action">
            <Link to="/admin/users">Browse users <ArrowUpRight aria-hidden="true" /></Link>
          </Button>
        )}
      />

      <section className="admin-metrics-grid" aria-label="Platform metrics">
        <AdminMetricCard label="Accounts" value={metrics.totalUsers} note="Profile records" icon={Users} />
        <AdminMetricCard label="Conversations" value={metrics.totalConversations} note="Saved conversations" icon={MessageSquareText} />
        <AdminMetricCard label="Messages" value={metrics.totalMessages} note="All saved messages" icon={Activity} />
        <AdminMetricCard label="Last 24 hours" value={metrics.messagesLast24Hours} note="New messages" icon={Activity} />
      </section>

      <section className="admin-overview-section" aria-labelledby="admin-language-summary">
        <div className="admin-section-heading">
          <div>
            <p className="admin-eyebrow">LANGUAGE SETTINGS</p>
            <h2 id="admin-language-summary">Preferred languages</h2>
          </div>
          <Link className="admin-text-link" to="/admin/languages">
            Full language view <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
        {knownLanguageTotal === 0 ? (
          <p className="admin-empty-line">No language preferences are recorded yet.</p>
        ) : (
          <div className="admin-language-summary">
            {SUPPORTED_LANGUAGES.map((language) => {
              const count = metrics.languageDistribution[language.code] ?? 0;
              return (
                <div className="admin-language-summary-item" key={language.code}>
                  <span>{getLanguageName(language.code)}</span>
                  <strong>{new Intl.NumberFormat().format(count)}</strong>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="admin-overview-footer">
        <span>Last refreshed</span>
        <time>{generatedAt}</time>
      </div>
    </div>
  );
}