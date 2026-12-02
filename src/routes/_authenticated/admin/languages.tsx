import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Languages } from "lucide-react";

import { AdminPageHeading, formatAdminDate } from "@/components/karacter/admin/admin-shared";
import { adminOverviewQueryOptions } from "@/lib/admin-data";
import { SUPPORTED_LANGUAGES, getLanguageName } from "@/lib/languages";

export const Route = createFileRoute("/_authenticated/admin/languages")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminOverviewQueryOptions()),
  head: () => ({
    meta: [
      { title: "Language preferences | Karacter Hub Admin" },
      {
        name: "description",
        content: "Review account language preferences across Karacter Hub.",
      },
      { property: "og:title", content: "Language preferences | Karacter Hub Admin" },
      {
        property: "og:description",
        content: "Review account language preferences across Karacter Hub.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLanguages,
});

function AdminLanguages() {
  const { data: metrics } = useSuspenseQuery(adminOverviewQueryOptions());
  const profileCount = Object.values(metrics.languageDistribution).reduce((total, count) => total + count, 0);
  const updatedAt = metrics.generatedAt ? formatAdminDate(metrics.generatedAt) : "Not available";

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="LANGUAGE OVERSIGHT"
        title="Language preferences"
        description="Profile language selection across the platform."
      />

      <section className="admin-language-report" aria-label="Language distribution">
        {SUPPORTED_LANGUAGES.map((language) => {
          const count = metrics.languageDistribution[language.code] ?? 0;
          return (
            <div className="admin-language-row" key={language.code}>
              <div className="admin-language-row-heading">
                <span>
                  <strong>{getLanguageName(language.code)}</strong>
                  <small>{language.label}</small>
                </span>
                <strong>{new Intl.NumberFormat().format(count)}</strong>
              </div>
              <progress max={Math.max(profileCount, 1)} value={count} aria-label={`${language.name} profile count`} />
            </div>
          );
        })}
        {profileCount === 0 && (
          <div className="admin-empty-state">
            <Languages aria-hidden="true" />
            <p>No language preferences are recorded yet.</p>
          </div>
        )}
      </section>

      <p className="admin-data-note">Based on {new Intl.NumberFormat().format(profileCount)} recorded profile preferences. Updated {updatedAt}.</p>
    </div>
  );
}