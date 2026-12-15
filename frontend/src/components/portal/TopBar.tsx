"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  Bell,
  ChevronRight,
  ChevronDown,
  User,
  Settings,
  LogOut,
  Search,
  AlertCircle,
  Home,
  Loader2,
  KeyRound,
  X,
  Check,
} from "lucide-react";
import { PortalView, usePortalContext } from "@/app/(portal)/context";
import { apiFetch } from "@/lib/api";
import { subscribeLoading } from "@/lib/loading";
import ThemeToggle from "@/components/ThemeToggle";

const viewLabels: Record<PortalView, string> = {
  dashboard: "Dashboard",
  estates: "Estates Setup",
  "plot-tracker": "Visual Plot Tracker",
  clients: "Clients & Sales",
  staff: "Staff & Roles",
  agents: "Agents & Network",
  payments: "Payments & Debtors",
  "agent-pay": "Agent Pay Ledger",
  crm: "CRM, Email & Letters",
  tasks: "Tasks & Attendance",
  audit: "Audit Log",
  cms: "Website Setup (CMS)",
  events: "Events & Campaigns",
};

interface TopBarProps {
  activeView: PortalView;
  onMenuToggle: () => void;
}

function getInitials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0].toUpperCase())
      .join("") || "DR"
  );
}

export default function TopBar({ activeView, onMenuToggle }: TopBarProps) {
  const router = useRouter();
  const {
    currentUser,
    setActiveView,
    globalSearch,
    setGlobalSearch,
    pendingPaymentsCount,
    setPendingPaymentsCount,
  } = usePortalContext();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const pendingCount = pendingPaymentsCount ?? 0;

  useEffect(() => {
    return subscribeLoading((count) => setSyncing(count > 0));
  }, []);

  useEffect(() => {
    // DashboardHome already fetches /stats/ and populates pendingPaymentsCount.
    if (activeView === "dashboard") return;
    apiFetch("/stats/", { headers: { "X-Passive-Poll": "1" } })
      .then((s) => {
        if (typeof s?.pending_payments === "number") {
          setPendingPaymentsCount(s.pending_payments);
        }
      })
      .catch(() => {});
  }, [activeView, setPendingPaymentsCount]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setAvatarOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSignOut = async () => {
    setAvatarOpen(false);
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    } finally {
      router.push("/portal/login");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (pwForm.new_password.length < 6) {
      setPwError("New password must be at least 6 characters long.");
      return;
    }
    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    setPwSaving(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: pwForm.current_password,
          new_password: pwForm.new_password,
        }),
      });
      setPwSuccess("Password updated successfully.");
      setPwForm({ current_password: "", new_password: "", confirm_password: "" });
      setTimeout(() => {
        setPwModalOpen(false);
        setPwSuccess("");
      }, 1200);
    } catch (err: unknown) {
      setPwError(err instanceof Error ? err.message : "Failed to change password");
    } finally {
      setPwSaving(false);
    }
  };

  const displayName = currentUser?.full_name ?? "Staff";
  const displayRole = currentUser?.role_name ?? "REMS User";
  const initials = getInitials(displayName);

  return (
    <header className="h-16 bg-canvas border-b border-border-light flex items-center justify-between px-4 sm:px-6 flex-shrink-0 gap-4">
      {/* Left: Hamburger & Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuToggle}
          className="lg:hidden p-1.5 text-charcoal-muted hover:text-charcoal rounded-md hover:bg-canvas-subtle transition-colors"
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        <nav className="hidden sm:flex items-center gap-1.5 text-sm truncate">
          <span className="text-charcoal-faint">Real Estate</span>
          <ChevronRight
            size={13}
            className="text-charcoal-faint flex-shrink-0"
          />
          <span className="text-charcoal font-semibold truncate">
            {viewLabels[activeView]}
          </span>
        </nav>
        <span className="sm:hidden text-sm font-semibold text-charcoal truncate">
          {viewLabels[activeView]}
        </span>
      </div>

      {/* Center: Global Search */}
      <div className="hidden md:flex flex-1 max-w-sm">
        <div className="relative w-full">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-faint"
          />
          <input
            type="text"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Filter current view..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-border-light rounded-lg bg-canvas-subtle focus:bg-canvas focus:outline-none focus:border-purple-brand/40 transition-all placeholder:text-charcoal-faint"
          />
        </div>
      </div>

      {/* Right: Sync indicator, Homepage link, Notifications & Profile */}
      <div className="flex items-center gap-2 flex-shrink-0">
        {syncing && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-soft text-purple-brand text-[11px] font-medium">
            <Loader2 size={12} className="animate-spin" />
            <span className="hidden sm:inline">Syncing...</span>
          </span>
        )}
        <ThemeToggle />
        <Link
          href="/"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border-light rounded-lg text-charcoal-muted hover:text-charcoal hover:bg-canvas-subtle transition-colors"
        >
          <Home size={13} />
          Homepage
        </Link>
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setNotifOpen((o) => !o)}
            className="relative p-2 text-charcoal-muted hover:text-charcoal transition-colors rounded-lg hover:bg-canvas-subtle"
            aria-label="Notifications"
          >
            <Bell size={18} />
            {pendingCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-stat text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {pendingCount}
              </span>
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                className="absolute right-0 top-full mt-2 w-72 bg-canvas rounded-xl border border-border-light shadow-lg p-3 z-50"
              >
                <p className="text-xs font-semibold text-charcoal mb-2">
                  Notifications
                </p>
                {pendingCount > 0 ? (
                  <button
                    onClick={() => {
                      setNotifOpen(false);
                      setActiveView("payments");
                    }}
                    className="w-full flex items-start gap-2.5 p-2.5 rounded-lg bg-amber-stat/10 hover:bg-amber-stat/15 text-left transition-colors"
                  >
                    <AlertCircle
                      size={16}
                      className="text-amber-stat flex-shrink-0 mt-0.5"
                    />
                    <div>
                      <p className="text-xs font-medium text-charcoal">
                        {pendingCount} Pending Payment Receipt
                        {pendingCount > 1 ? "s" : ""}
                      </p>
                      <p className="text-[11px] text-charcoal-muted mt-0.5">
                        Click to review & approve in Payments
                      </p>
                    </div>
                  </button>
                ) : (
                  <p className="text-xs text-charcoal-muted py-3 text-center">
                    All caught up — no pending alerts.
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setAvatarOpen((o) => !o)}
            className="flex items-center gap-2.5 pl-3 border-l border-border-light"
            aria-expanded={avatarOpen}
          >
            <div className="w-8 h-8 rounded-full bg-purple-brand flex items-center justify-center flex-shrink-0">
              <span className="text-xs font-semibold text-white">
                {initials}
              </span>
            </div>
            <div className="hidden sm:block leading-none text-left">
              <p className="text-sm font-medium text-charcoal">{displayName}</p>
              <p className="text-[11px] text-charcoal-faint mt-0.5">
                {displayRole}
              </p>
            </div>
            <ChevronDown
              size={14}
              className={`hidden sm:block text-charcoal-faint transition-transform duration-200 ${
                avatarOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          <AnimatePresence>
            {avatarOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -6 }}
                transition={{ duration: 0.12 }}
                className="absolute right-0 top-full mt-2 w-56 bg-canvas rounded-xl border border-border-light shadow-lg py-1.5 z-50"
              >
                {currentUser && (
                  <div className="px-4 py-2.5 border-b border-border-faint mb-1">
                    <p className="text-sm font-medium text-charcoal truncate">
                      {currentUser.full_name}
                    </p>
                    <p className="text-xs text-charcoal-muted mt-0.5 truncate">
                      {currentUser.email}
                    </p>
                  </div>
                )}
                <button
                  onClick={() => {
                    setAvatarOpen(false);
                    setActiveView("staff");
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-charcoal-muted hover:text-charcoal hover:bg-canvas-subtle transition-colors text-left"
                >
                  <User size={14} />
                  Staff Profile & Roles
                </button>
                <button
                  onClick={() => {
                    setAvatarOpen(false);
                    setPwError("");
                    setPwSuccess("");
                    setPwModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-charcoal-muted hover:text-charcoal hover:bg-canvas-subtle transition-colors text-left"
                >
                  <KeyRound size={14} />
                  Change Password
                </button>
                <button
                  onClick={() => {
                    setAvatarOpen(false);
                    setActiveView("cms");
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-charcoal-muted hover:text-charcoal hover:bg-canvas-subtle transition-colors text-left"
                >
                  <Settings size={14} />
                  Website & System Setup
                </button>
                <div className="border-t border-border-faint mt-1 pt-1">
                  <button
                    onClick={handleSignOut}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-red-stat hover:bg-red-stat/5 transition-colors text-left"
                  >
                    <LogOut size={14} />
                    Sign Out
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-canvas rounded-2xl border border-border-light shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-border-faint flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-purple-brand" />
                <h3 className="text-sm font-semibold text-charcoal">
                  Change Account Password
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="text-charcoal-faint hover:text-charcoal"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="p-6 space-y-4">
              {pwError && (
                <div className="p-3 rounded-lg bg-red-stat/10 border border-red-stat/20 text-xs text-red-stat">
                  {pwError}
                </div>
              )}
              {pwSuccess && (
                <div className="p-3 rounded-lg bg-green-stat/10 border border-green-stat/20 text-xs text-green-stat flex items-center gap-2">
                  <Check size={14} /> {pwSuccess}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={pwForm.current_password}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, current_password: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  New Password (min. 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.new_password}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, new_password: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.confirm_password}
                  onChange={(e) =>
                    setPwForm({ ...pwForm, confirm_password: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-border-light rounded-lg text-charcoal-muted hover:text-charcoal"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="px-4 py-2 text-xs font-medium bg-purple-brand hover:bg-purple-deep text-white rounded-lg disabled:opacity-50"
                >
                  {pwSaving ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
