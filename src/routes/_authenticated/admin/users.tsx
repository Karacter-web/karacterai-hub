import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Search, Users } from "lucide-react";
import { useMemo, useState } from "react";

import { AdminPageHeading, formatAdminDateOnly } from "@/components/karacter/admin/admin-shared";
import { Button } from "@/components/ui/button";
import { adminUsersQueryOptions, type AdminRole } from "@/lib/admin-data";
import { getLanguageName, isLanguageCode } from "@/lib/languages";

export const Route = createFileRoute("/_authenticated/admin/users")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminUsersQueryOptions(0)),
  head: () => ({
    meta: [
      { title: "User directory | Karacter Hub Admin" },
      {
        name: "description",
        content: "Review Karacter Hub account profiles and assigned platform roles.",
      },
      { property: "og:title", content: "User directory | Karacter Hub Admin" },
      {
        property: "og:description",
        content: "Review Karacter Hub account profiles and assigned platform roles.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminUsers,
});

function AdminUsers() {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const { data, isError } = useQuery({
    ...adminUsersQueryOptions(page),
    placeholderData: keepPreviousData,
  });
  if (!data) {
    return (
      <div className="admin-page" role={isError ? "alert" : "status"}>
        <p className="admin-page-description">
          {isError ? "The user directory could not be loaded." : "Loading user profiles…"}
        </p>
      </div>
    );
  }
  const filteredProfiles = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return data.profiles;
    return data.profiles.filter((profile) =>
      profile.display_name.toLocaleLowerCase().includes(term) || profile.user_id.toLocaleLowerCase().includes(term),
    );
  }, [data.profiles, search]);
  const totalPages = Math.max(1, Math.ceil(data.totalCount / 50));

  return (
    <div className="admin-page">
      <AdminPageHeading
        eyebrow="ACCOUNT OVERSIGHT"
        title="User directory"
        description={`${new Intl.NumberFormat().format(data.totalCount)} profile records`}
      />

      <label className="admin-search-wrap">
        <Search aria-hidden="true" />
        <span className="sr-only">Search profiles on this page</span>
        <input
          className="admin-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          placeholder="Search name or account ID"
        />
      </label>

      {filteredProfiles.length === 0 ? (
        <div className="admin-empty-state">
          <Users aria-hidden="true" />
          <p>{data.profiles.length === 0 ? "No profile records are available." : "No profiles match this search."}</p>
        </div>
      ) : (
        <div className="admin-user-list" aria-label="User profiles">
          {filteredProfiles.map((profile) => {
            const roles: AdminRole[] = data.rolesByUser.get(profile.user_id) ?? ["user"];
            const language = isLanguageCode(profile.preferred_language)
              ? getLanguageName(profile.preferred_language)
              : "Unspecified";

            return (
              <article className="admin-user-row" key={profile.user_id}>
                <div className="admin-user-identity">
                  <span className="admin-avatar" aria-hidden="true">
                    {(profile.display_name.trim().charAt(0) || "K").toUpperCase()}
                  </span>
                  <span className="admin-user-copy">
                    <strong>{profile.display_name.trim() || "Unnamed account"}</strong>
                    <code title={profile.user_id}>{profile.user_id}</code>
                  </span>
                </div>
                <div className="admin-user-field">
                  <span className="admin-mobile-field-label">Preferred language</span>
                  <span>{language}</span>
                </div>
                <div className="admin-user-field">
                  <span className="admin-mobile-field-label">Role</span>
                  <div className="admin-role-list">
                    {roles.map((role) => (
                      <span className={`admin-role admin-role--${role}`} key={role}>{role}</span>
                    ))}
                  </div>
                </div>
                <div className="admin-user-field">
                  <span className="admin-mobile-field-label">Joined</span>
                  <time dateTime={profile.created_at}>{formatAdminDateOnly(profile.created_at)}</time>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <footer className="admin-pagination">
        <span>Page {page + 1} of {totalPages}</span>
        <div>
          <Button variant="outline" size="sm" onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0}>
            Previous
          </Button>
          <Button variant="outline" size="sm" onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))} disabled={page + 1 >= totalPages}>
            Next
          </Button>
        </div>
      </footer>
    </div>
  );
}