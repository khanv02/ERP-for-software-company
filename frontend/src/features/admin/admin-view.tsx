"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { RotateCcw, Save, Search, UserPlus } from "lucide-react";
import { ROLES, inviteUserSchema, type UserRole } from "@erp/shared";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import styles from "@/components/ui/data-page.module.css";
import { useCompanySettings } from "@/lib/company-settings";
import { useErpStore } from "@/lib/erp-store";
import { useLanguage } from "@/lib/i18n";
import { paginate } from "@/lib/paginate";
import { useRole } from "@/lib/role-context";

type AdminTab = "users" | "settings";

const PAGE_SIZE = 5;

export function AdminView() {
  const { locale, t } = useLanguage();
  const { profile: me } = useRole();
  const { settings, updateSettings, resetSettings } = useCompanySettings();
  const { profiles, departments, hasMore, loadingMore, loadMore, createUser, updateUser } =
    useErpStore();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>("users");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const effectiveDepartmentId =
    departmentId || departments.find((d) => d.code === "ENG")?.id || departments[0]?.id || "";
  const [role, setRole] = useState<UserRole>("employee");
  const [initialPassword, setInitialPassword] = useState("");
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
    setSettingsSaved(ok);
  };

  const departmentMap = useMemo(
    () => new Map(departments.map((d) => [d.id, locale === "vi" ? d.nameVi : d.nameEn])),
    [departments, locale],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((u) => {
      const deptName = (u.departmentId ? departmentMap.get(u.departmentId) : "") ?? "";
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        deptName.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [departmentMap, profiles, query]);

  const {
    items: paginated,
    page: currentPage,
    totalPages,
  } = paginate(filtered, page, PAGE_SIZE);

  const handleInviteUser = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const passwordTrimmed = initialPassword.trim();
    const parsed = inviteUserSchema.safeParse({
      email,
      fullName,
      role,
      departmentId: effectiveDepartmentId || null,
      position: null,
      contractType: "full_time",
      ...(passwordTrimmed ? { password: passwordTrimmed } : {}),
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
          annualLeaveBalance: 12,
          hourlyRateUsd: 40,
          status: passwordTrimmed ? "active" : "invited",
        },
        parsed.data.password,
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
      setInitialPassword("");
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
        </div>

        <div className={styles.tabs} role="tablist">
          {(["users", "settings"] as const).map((key) => (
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
              {key === "users" ? t.adminPage.tabUsers : t.adminPage.tabSettings}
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
                          {ROLES.map((item) => (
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

            {(totalPages > 1 || hasMore.profiles) && (
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                onChange={setPage}
                hasMore={hasMore.profiles}
                loadingMore={loadingMore.profiles}
                onLoadMore={() => void loadMore("profiles")}
              />
            )}
          </>
        ) : (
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
                  void resetSettings().then((ok) => setSettingsSaved(ok));
                }}
              >
                <RotateCcw size={15} aria-hidden />
                {t.adminPage.resetDefaults}
              </button>
            </div>
          </form>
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
                  {ROLES.map((item) => (
                    <option key={item} value={item}>
                      {item.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${styles.formField} ${styles.formFieldFull}`}>
                <span className={styles.formLabel}>
                  {locale === "vi"
                    ? "Mật khẩu khởi tạo (bỏ trống = gửi email mời)"
                    : "Initial Password (blank = send invite email)"}
                </span>
                <input
                  type="password"
                  className={styles.formInput}
                  value={initialPassword}
                  onChange={(e) => setInitialPassword(e.target.value)}
                  placeholder={locale === "vi" ? "Tối thiểu 8 ký tự hoặc để trống" : "Min 8 chars or leave blank"}
                  minLength={8}
                  maxLength={72}
                  autoComplete="new-password"
                />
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
