"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { RotateCcw, Save, Search, UserPlus } from "lucide-react";
import { ROLES, inviteUserSchema, type UserRole } from "@erp/shared";
import { Pagination } from "@/components/ui/pagination";
import styles from "@/components/ui/data-page.module.css";
import { useCompanySettings } from "@/lib/company-settings";
import { useLanguage } from "@/lib/i18n";
import { paginate } from "@/lib/paginate";

type AdminTab = "users" | "settings";

interface MockUser {
  id: number;
  name: string;
  email: string;
  department: string;
  role: UserRole;
  status: "active" | "invited";
}

// Mock directory aligned with HR profiles; replace with GET/POST /api/v1/users in SPEC.md T15.
const INITIAL_USERS: MockUser[] = [
  {
    id: 1,
    name: "Khang Pham",
    email: "khang.pham@software.com",
    department: "Executive",
    role: "admin",
    status: "active",
  },
  {
    id: 2,
    name: "Linh Tran",
    email: "linh.tran@software.com",
    department: "People & HR",
    role: "hr",
    status: "active",
  },
  {
    id: 3,
    name: "Minh Pham",
    email: "minh.pham@software.com",
    department: "Finance",
    role: "finance",
    status: "active",
  },
  {
    id: 4,
    name: "Hoa Le",
    email: "hoa.le@software.com",
    department: "Delivery",
    role: "pm",
    status: "active",
  },
  {
    id: 5,
    name: "Nam Vu",
    email: "nam.vu@software.com",
    department: "Engineering",
    role: "employee",
    status: "active",
  },
  {
    id: 6,
    name: "Trang Do",
    email: "trang.do@software.com",
    department: "Engineering",
    role: "employee",
    status: "active",
  },
  {
    id: 7,
    name: "Duc Bui",
    email: "duc.bui@software.com",
    department: "QA & Testing",
    role: "employee",
    status: "active",
  },
  {
    id: 8,
    name: "Quynh Hoang",
    email: "quynh.hoang@software.com",
    department: "Product Design",
    role: "employee",
    status: "invited",
  },
];

const DEPARTMENTS = [
  "Executive",
  "People & HR",
  "Finance",
  "Delivery",
  "Engineering",
  "QA & Testing",
  "Product Design",
];

const PAGE_SIZE = 5;

export function AdminView() {
  const { t } = useLanguage();
  const { settings, updateSettings, resetSettings } = useCompanySettings();
  const [tab, setTab] = useState<AdminTab>("users");
  const [users, setUsers] = useState<MockUser[]>(INITIAL_USERS);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("Engineering");
  const [role, setRole] = useState<UserRole>("employee");
  const [formError, setFormError] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState(settings.companyName);
  const [emailDomain, setEmailDomain] = useState(settings.emailDomain);
  const [cardBrand, setCardBrand] = useState(settings.cardBrand);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    setCompanyName(settings.companyName);
    setEmailDomain(settings.emailDomain);
    setCardBrand(settings.cardBrand);
  }, [settings]);

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    updateSettings({ companyName, emailDomain, cardBrand });
    setSettingsSaved(true);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q),
    );
  }, [query, users]);

  const {
    items: paginated,
    page: currentPage,
    totalPages,
  } = paginate(filtered, page, PAGE_SIZE);

  const handleInviteUser = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = inviteUserSchema.safeParse({
      email,
      fullName,
      role,
      departmentId: null,
      position: null,
      contractType: "full_time",
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }

    if (
      users.some(
        (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase(),
      )
    ) {
      setFormError("Email already exists.");
      return;
    }

    const nextId = Math.max(0, ...users.map((u) => u.id)) + 1;
    setUsers((prev) => [
      {
        id: nextId,
        name: parsed.data.fullName,
        email: parsed.data.email,
        department,
        role: parsed.data.role,
        status: "invited",
      },
      ...prev,
    ]);
    setFullName("");
    setEmail("");
    setRole("employee");
    setModalOpen(false);
    setPage(1);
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
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                paginated.map((user) => (
                  <tr key={user.id}>
                    <td className={styles.strong}>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{user.department}</td>
                    <td>
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {user.role.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`${styles.badge} ${user.status === "active" ? styles.badgeGreen : styles.badgeAmber}`}
                      >
                        {user.status === "active"
                          ? t.adminPage.active
                          : t.adminPage.invited}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

            {totalPages > 1 && (
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                onChange={setPage}
              />
            )}
          </>
        ) : (
          <form onSubmit={handleSaveSettings} style={{ maxWidth: 640 }}>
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
                  resetSettings();
                  setSettingsSaved(true);
                }}
              >
                <RotateCcw size={15} aria-hidden />
                {t.adminPage.resetDefaults}
              </button>
            </div>
          </form>
        )}
      </section>

      {modalOpen && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
          <form className={styles.modal} onSubmit={handleInviteUser}>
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
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                >
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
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
              <button type="submit" className={styles.primaryBtn}>
                {t.adminPage.addUser}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
