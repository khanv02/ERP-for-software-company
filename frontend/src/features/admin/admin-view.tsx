"use client";

import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, RotateCcw, Save, Search, UserPlus } from "lucide-react";
import { ROLES, inviteUserSchema, type UserRole } from "@erp/shared";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import styles from "@/components/ui/data-page.module.css";
import { fetchUsers, listAuditLogsApi } from "@/features/admin/api";
import {
  useCreateUserMutation,
  useProfilesQuery,
  useRolesQuery,
  useUpdateUserMutation,
} from "@/features/admin/queries";
import { RolesPermissionsPanel } from "@/features/admin/roles-permissions-panel";
import { useDepartmentsQuery } from "@/features/master-data/queries";
import { useCompanySettings } from "@/lib/company-settings";
import { useLanguage } from "@/lib/i18n";
import { paginate } from "@/lib/paginate";
import { erpKeys, useLiveQueryGate } from "@/lib/query-keys";
import { useRole } from "@/lib/role-context";
import { useServerSearch } from "@/lib/use-query-search";

type AdminTab = "users" | "roles" | "settings" | "audit";

const PAGE_SIZE = 5;

const AUDIT_ENTITY_TYPES = [
  "",
  "user",
  "invoice",
  "journal_entry",
  "payroll_period",
  "timesheet",
  "leave_request",
  "account",
  "auth",
  "company_settings",
  "role",
] as const;

function formatJson(value: Record<string, unknown> | null): string {
  if (!value) return "—";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function AdminView() {
  const { locale, t } = useLanguage();
  const queryClient = useQueryClient();
  const { profile: me, isDevAuth, authSessionKey, hasPermission } = useRole();
  const { liveReady } = useLiveQueryGate();
  const canUsers = hasPermission("admin:users");
  const canRoles = hasPermission("admin:roles");
  const canSettings = hasPermission("admin:settings");
  const canAudit = hasPermission("admin:audit_logs");
  const visibleTabs = useMemo<AdminTab[]>(() => {
    const list: AdminTab[] = [];
    if (canUsers) list.push("users");
    if (canRoles) list.push("roles");
    if (canSettings) list.push("settings");
    if (canAudit) list.push("audit");
    return list;
  }, [canAudit, canRoles, canSettings, canUsers]);
  const { settings, updateSettings, resetSettings } = useCompanySettings();
  const profilesQuery = useProfilesQuery(canUsers);
  const rolesQuery = useRolesQuery(canRoles || canUsers);
  const departmentsQuery = useDepartmentsQuery();
  const createUser = useCreateUserMutation();
  const updateUser = useUpdateUserMutation();
  const profiles = profilesQuery.data;
  const availableRoles = rolesQuery.data;
  const departments = departmentsQuery.data;
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>("users");

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.includes(tab)) {
      setTab(visibleTabs[0]);
    }
  }, [tab, visibleTabs]);
  const [roleSearchMode, setRoleSearchMode] = useState(false);
  const { query, setQuery, serverData: searchedUsers } = useServerSearch({
    queryKey: "admin-users",
    enabled: !isDevAuth && tab === "users" && !roleSearchMode,
    fetcher: (q) => fetchUsers(undefined, 50, q),
  });
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [auditEntityFilter, setAuditEntityFilter] = useState("");
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const auditQuery = useInfiniteQuery({
    queryKey: erpKeys.auditLogs(authSessionKey, auditEntityFilter, ""),
    queryFn: ({ pageParam }) =>
      listAuditLogsApi({
        cursor: pageParam,
        limit: 25,
        entityType: auditEntityFilter || undefined,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.meta.nextCursor ?? undefined,
    enabled: tab === "audit" && liveReady,
    placeholderData: keepPreviousData,
  });

  const auditLogs = useMemo(
    () => auditQuery.data?.pages.flatMap((p) => p.data) ?? [],
    [auditQuery.data],
  );

  const auditTimestampFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
        dateStyle: "short",
        timeStyle: "medium",
      }),
    [locale],
  );

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const effectiveDepartmentId =
    departmentId || departments.find((d) => d.code === "ENG")?.id || departments[0]?.id || "";
  const [role, setRole] = useState<UserRole>("employee");
  const [hourlyRateUsd, setHourlyRateUsd] = useState("40");
  const [annualLeaveBalance, setAnnualLeaveBalance] = useState("12");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [companyName, setCompanyName] = useState(settings.companyName);
  const [emailDomain, setEmailDomain] = useState(settings.emailDomain);
  const [cardBrand, setCardBrand] = useState(settings.cardBrand);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    setCompanyName(settings.companyName);
    setEmailDomain(settings.emailDomain);
    setCardBrand(settings.cardBrand);
  }, [settings]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await updateSettings({ companyName, emailDomain, cardBrand });
    if (ok) {
      void queryClient.invalidateQueries({ queryKey: erpKeys.auditLogsAll });
    }
    setSettingsSaved(ok);
  };

  const departmentMap = useMemo(
    () => new Map(departments.map((d) => [d.id, locale === "vi" ? d.nameVi : d.nameEn])),
    [departments, locale],
  );

  const roleSlugs = useMemo(
    () => (availableRoles.length > 0 ? availableRoles.map((r) => r.slug) : [...ROLES]),
    [availableRoles],
  );

  const isExactRoleQuery = useMemo(
    () => roleSlugs.includes(query.trim().toLowerCase()),
    [query, roleSlugs],
  );

  useEffect(() => {
    setRoleSearchMode(isExactRoleQuery);
  }, [isExactRoleQuery]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profiles;
    if (isExactRoleQuery) {
      return profiles.filter((u) => u.role.toLowerCase() === q);
    }
    if (!isDevAuth && searchedUsers) return searchedUsers.data;
    return profiles.filter((u) => {
      const deptName = (u.departmentId ? departmentMap.get(u.departmentId) : "") ?? "";
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        deptName.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [departmentMap, isDevAuth, isExactRoleQuery, profiles, query, searchedUsers]);

  const {
    items: paginated,
    page: currentPage,
    totalPages,
  } = paginate(filtered, page, PAGE_SIZE);

  const handleInviteUser = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const passwordTrimmed = temporaryPassword.trim();
    if (passwordTrimmed.length < 8) {
      setFormError(
        locale === "vi"
          ? "Mật khẩu tạm cần tối thiểu 8 ký tự."
          : "Temporary password must be at least 8 characters.",
      );
      return;
    }

    const parsed = inviteUserSchema.safeParse({
      email,
      fullName,
      role,
      departmentId: effectiveDepartmentId || null,
      position: null,
      contractType: "full_time",
      hourlyRateUsd: Number(hourlyRateUsd),
      annualLeaveBalance: Number(annualLeaveBalance),
      temporaryPassword: passwordTrimmed,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }

    if (
      profiles.some(
        (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase(),
      )
    ) {
      setFormError("Email already exists.");
      return;
    }

    setSubmitting(true);
    try {
      const ok = await createUser(
        {
          id: crypto.randomUUID(),
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          role: parsed.data.role,
          departmentId: parsed.data.departmentId,
          position: parsed.data.position,
          contractType: parsed.data.contractType,
          annualLeaveBalance: parsed.data.annualLeaveBalance ?? 12,
          hourlyRateUsd: parsed.data.hourlyRateUsd ?? 0,
          status: "invited",
        },
        parsed.data.temporaryPassword,
      );
      if (!ok) {
        setFormError(
          locale === "vi" ? "Không thể mời người dùng." : "Failed to invite user.",
        );
        return;
      }
      setFullName("");
      setEmail("");
      setRole("employee");
      setHourlyRateUsd("40");
      setAnnualLeaveBalance("12");
      setTemporaryPassword("");
      setModalOpen(false);
      setPage(1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-title">
        <div className={styles.header}>
          <div>
            <h2 id="admin-title" className={styles.title}>
              {t.adminPage.title}
            </h2>
            <p className={styles.subtitle}>{t.adminPage.subtitle}</p>
          </div>
          {tab === "users" && (
            <div className={styles.toolbar}>
              <label className={styles.search}>
                <span className="sr-only">{t.common.searchPlaceholder}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={t.common.searchPlaceholder}
                />
                <Search size={15} aria-hidden />
              </label>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => {
                  setFormError(null);
                  setModalOpen(true);
                }}
              >
                <UserPlus size={15} aria-hidden />
                {t.adminPage.addUser}
              </button>
            </div>
          )}
          {tab === "audit" && (
            <div className={styles.toolbar}>
              <select
                aria-label={t.adminPage.auditEntity}
                className={styles.formInput}
                style={{ width: 190 }}
                value={auditEntityFilter}
                onChange={(e) => {
                  setAuditEntityFilter(e.target.value);
                  setExpandedAuditId(null);
                }}
              >
                {AUDIT_ENTITY_TYPES.map((entity) => (
                  <option key={entity || "all"} value={entity}>
                    {entity === "" ? t.adminPage.auditEntityAll : entity}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className={styles.tabs} role="tablist">
          {visibleTabs.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`${styles.tab} ${tab === key ? styles.tabActive : ""}`}
              onClick={() => {
                setTab(key);
                setSettingsSaved(false);
              }}
            >
              {key === "users"
                ? t.adminPage.tabUsers
                : key === "roles"
                  ? t.adminPage.tabRoles
                  : key === "settings"
                    ? t.adminPage.tabSettings
                    : t.adminPage.tabAuditLogs}
            </button>
          ))}
        </div>

        {tab === "users" ? (
          <>
            <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{t.adminPage.name}</th>
                <th>{t.adminPage.email}</th>
                <th>{t.adminPage.department}</th>
                <th>{t.adminPage.role}</th>
                <th>{t.adminPage.status}</th>
                <th className={styles.alignRight}>{t.common.actions}</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={6} className={styles.empty}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                paginated.map((user) => {
                  const isSelf = user.id === me.profileId;
                  const isInactive = user.status === "inactive";
                  return (
                    <tr key={user.id}>
                      <td className={styles.strong}>{user.fullName}</td>
                      <td>{user.email}</td>
                      <td>
                        {(user.departmentId ? departmentMap.get(user.departmentId) : null) ?? "—"}
                      </td>
                      <td>
                        <select
                          aria-label={`${t.adminPage.role}: ${user.fullName}`}
                          className={styles.formInput}
                          style={{ height: 28, padding: "0 8px", fontSize: 12 }}
                          value={user.role}
                          disabled={isSelf || updatingId === user.id}
                          onChange={(e) => {
                            const nextRole = e.target.value as UserRole;
                            setUpdatingId(user.id);
                            void updateUser(user.id, { role: nextRole }).finally(() =>
                              setUpdatingId(null),
                            );
                          }}
                        >
                          {roleSlugs.map((item) => (
                            <option key={item} value={item}>
                              {item.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            user.status === "active"
                              ? styles.badgeGreen
                              : isInactive
                                ? styles.badgeMuted
                                : styles.badgeAmber
                          }`}
                        >
                          {user.status === "active"
                            ? t.adminPage.active
                            : isInactive
                              ? locale === "vi"
                                ? "Đã khóa"
                                : "Inactive"
                              : t.adminPage.invited}
                        </span>
                      </td>
                      <td className={styles.alignRight}>
                        {isSelf ? (
                          "—"
                        ) : (
                          <button
                            type="button"
                            disabled={updatingId === user.id}
                            className={`${styles.actionBtn} ${isInactive ? styles.approveBtn : styles.rejectBtn}`}
                            onClick={() => {
                              setUpdatingId(user.id);
                              void updateUser(user.id, {
                                status: isInactive ? "active" : "inactive",
                              }).finally(() => setUpdatingId(null));
                            }}
                          >
                            {isInactive
                              ? locale === "vi"
                                ? "Mở lại"
                                : "Activate"
                              : locale === "vi"
                                ? "Khóa"
                                : "Deactivate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

            {(totalPages > 1 || profilesQuery.hasMore) && (
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                onChange={setPage}
                hasMore={profilesQuery.hasMore}
                loadingMore={profilesQuery.loadingMore}
                onLoadMore={() => void profilesQuery.loadMore()}
              />
            )}
          </>
        ) : tab === "roles" ? (
          <RolesPermissionsPanel
            profiles={profiles}
            onFilterRole={(selectedRole) => {
              setRoleSearchMode(true);
              setQuery(selectedRole);
              setPage(1);
              setTab("users");
            }}
          />
        ) : tab === "settings" ? (
          <form onSubmit={(e) => void handleSaveSettings(e)} style={{ maxWidth: 640 }}>
            <div className={styles.formGrid}>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>
                  {t.adminPage.companyNameLabel}
                </span>
                <input
                  className={styles.formInput}
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    setSettingsSaved(false);
                  }}
                  placeholder={t.topbar.company}
                />
                <span className={styles.subtitle}>
                  {t.adminPage.companyNameHint}
                </span>
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>
                  {t.adminPage.emailDomainLabel}
                </span>
                <input
                  className={styles.formInput}
                  value={emailDomain}
                  onChange={(e) => {
                    setEmailDomain(e.target.value);
                    setSettingsSaved(false);
                  }}
                  placeholder="software.com"
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>
                  {t.adminPage.cardBrandLabel}
                </span>
                <input
                  className={styles.formInput}
                  value={cardBrand}
                  onChange={(e) => {
                    setCardBrand(e.target.value);
                    setSettingsSaved(false);
                  }}
                  placeholder="Software Corp"
                  required
                />
              </label>
            </div>

            {settingsSaved && (
              <p
                role="status"
                style={{ margin: "14px 0 0" }}
              >
                <span className={`${styles.badge} ${styles.badgeGreen}`}>
                  {t.adminPage.settingsSaved}
                </span>
              </p>
            )}

            <div className={styles.modalActions} style={{ justifyContent: "flex-start" }}>
              <button type="submit" className={styles.primaryBtn}>
                <Save size={15} aria-hidden />
                {t.adminPage.saveSettings}
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => {
                  void resetSettings().then((ok) => {
                    setSettingsSaved(ok);
                    if (ok && !isDevAuth) {
                      void queryClient.invalidateQueries({ queryKey: erpKeys.auditLogsAll });
                    }
                  });
                }}
              >
                <RotateCcw size={15} aria-hidden />
                {t.adminPage.resetDefaults}
              </button>
            </div>
          </form>
        ) : (
          <div>
            {isDevAuth ? (
              <p className={styles.empty}>{t.adminPage.auditDevNotice}</p>
            ) : auditQuery.isError ? (
              <p className={styles.formError} role="alert">
                {auditQuery.error instanceof Error
                  ? auditQuery.error.message
                  : t.statusPages.errorTitle}
              </p>
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>{t.adminPage.auditTimestamp}</th>
                        <th>{t.adminPage.auditActor}</th>
                        <th>{t.adminPage.auditAction}</th>
                        <th>{t.adminPage.auditEntity}</th>
                        <th className={styles.alignRight}>{t.adminPage.auditDetails}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditQuery.isLoading ? (
                        <tr>
                          <td colSpan={5} className={styles.empty}>
                            {t.statusPages.loading}
                          </td>
                        </tr>
                      ) : auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className={styles.empty}>
                            {t.adminPage.auditEmpty}
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => {
                          const isOpen = expandedAuditId === log.id;
                          const hasDiff = Boolean(
                            log.beforeData || log.afterData || log.metadata,
                          );
                          return (
                            <Fragment key={log.id}>
                              <tr>
                                <td className={styles.tabular}>
                                  {auditTimestampFormat.format(new Date(log.createdAt))}
                                </td>
                                <td>
                                  <div className={styles.strong}>
                                    {log.actorEmail ?? "system"}
                                  </div>
                                  {log.actorRole && (
                                    <span
                                      className={`${styles.badge} ${styles.badgeMuted}`}
                                      style={{
                                        marginTop: 4,
                                        fontSize: 10.5,
                                        padding: "1px 8px",
                                      }}
                                    >
                                      {log.actorRole.toUpperCase()}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <span className={`${styles.badge} ${styles.badgeIndigo}`}>
                                    {log.action}
                                  </span>
                                </td>
                                <td>
                                  <span className={styles.strong}>{log.entityType}</span>
                                  {log.entityId && (
                                    <div
                                      className={`${styles.metaSubtext} ${styles.tabular}`}
                                      title={log.entityId}
                                    >
                                      {log.entityId.slice(0, 8)}…
                                    </div>
                                  )}
                                </td>
                                <td className={styles.alignRight}>
                                  {hasDiff ? (
                                    <button
                                      type="button"
                                      className={styles.secondaryBtn}
                                      style={{ height: 28, padding: "0 10px", fontSize: 12 }}
                                      aria-expanded={isOpen}
                                      onClick={() =>
                                        setExpandedAuditId(isOpen ? null : log.id)
                                      }
                                    >
                                      {isOpen ? (
                                        <ChevronDown size={14} aria-hidden />
                                      ) : (
                                        <ChevronRight size={14} aria-hidden />
                                      )}
                                      JSON
                                    </button>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                              </tr>
                              {isOpen && hasDiff && (
                                <tr>
                                  <td colSpan={5} className={styles.auditDetailCell}>
                                    <div className={styles.auditDiffGrid}>
                                      <div className={styles.auditDiffPane}>
                                        <p className={styles.auditDiffLabel}>
                                          {t.adminPage.auditBefore}
                                        </p>
                                        <pre className={styles.auditJsonPre}>
                                          {formatJson(log.beforeData)}
                                        </pre>
                                      </div>
                                      <div className={styles.auditDiffPane}>
                                        <p className={styles.auditDiffLabel}>
                                          {t.adminPage.auditAfter}
                                        </p>
                                        <pre className={styles.auditJsonPre}>
                                          {formatJson(log.afterData)}
                                        </pre>
                                      </div>
                                      {log.metadata && (
                                        <div
                                          className={`${styles.auditDiffPane} ${styles.auditDiffPaneFull}`}
                                        >
                                          <p className={styles.auditDiffLabel}>
                                            {t.adminPage.auditMetadata}
                                          </p>
                                          <pre className={styles.auditJsonPre}>
                                            {formatJson(log.metadata)}
                                          </pre>
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {auditQuery.hasNextPage && (
                  <div className={styles.modalActions} style={{ justifyContent: "center" }}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      disabled={auditQuery.isFetchingNextPage}
                      onClick={() => void auditQuery.fetchNextPage()}
                    >
                      {auditQuery.isFetchingNextPage
                        ? t.statusPages.loading
                        : t.adminPage.auditLoadMore}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        ariaLabel={t.adminPage.addUser}
      >
        <form className={styles.modal} onSubmit={(e) => void handleInviteUser(e)}>
            <h3 className={styles.modalTitle}>{t.adminPage.addUser}</h3>
            <div className={styles.formGrid}>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>{t.adminPage.name}</span>
                <input
                  className={styles.formInput}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyen Van A"
                  required
                />
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>{t.adminPage.email}</span>
                <input
                  type="email"
                  className={styles.formInput}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={`user@${settings.emailDomain}`}
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>
                  {t.adminPage.department}
                </span>
                <select
                  className={styles.formInput}
                  value={effectiveDepartmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                >
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {locale === "vi" ? dept.nameVi : dept.nameEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.adminPage.role}</span>
                <select
                  className={styles.formInput}
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                >
                  {roleSlugs.map((item) => (
                    <option key={item} value={item}>
                      {item.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.hrPage.hourlyRate} (USD)</span>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  className={styles.formInput}
                  value={hourlyRateUsd}
                  onChange={(e) => setHourlyRateUsd(e.target.value)}
                  required
                />
              </label>
              <label className={styles.formField}>
                <span className={styles.formLabel}>{t.hrPage.leaveBalance}</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  step="0.5"
                  className={styles.formInput}
                  value={annualLeaveBalance}
                  onChange={(e) => setAnnualLeaveBalance(e.target.value)}
                  required
                />
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>
                  {locale === "vi"
                    ? "Mật khẩu tạm (tối thiểu 8 ký tự)"
                    : "Temporary Password (min 8 chars)"}
                </span>
                <input
                  type="password"
                  className={styles.formInput}
                  value={temporaryPassword}
                  onChange={(e) => setTemporaryPassword(e.target.value)}
                  placeholder={locale === "vi" ? "Nhập mật khẩu tạm..." : "Enter temporary password..."}
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                />
                <span className={styles.metaSubtext}>
                  {locale === "vi"
                    ? "Gửi trực tiếp cho nhân viên để đổi khi đăng nhập."
                    : "Share directly; the user sets a new password on first login."}
                </span>
              </label>
            </div>
            {formError && (
              <p className={styles.formError} role="alert">
                {formError}
              </p>
            )}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setModalOpen(false)}
              >
                {t.dashboard.cancel}
              </button>
              <button type="submit" className={styles.primaryBtn} disabled={submitting}>
                {t.adminPage.addUser}
              </button>
            </div>
          </form>
      </Modal>
    </div>
  );
}
