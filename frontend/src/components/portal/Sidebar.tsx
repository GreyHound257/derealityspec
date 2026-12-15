"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Building2,
  Map,
  Users,
  UserCheck,
  GitBranch,
  CreditCard,
  Wallet,
  FileText,
  ClipboardList,
  Shield,
  Globe,
  ChevronDown,
  X,
  Home,
  LogOut,
  CalendarDays,
} from "lucide-react";
import { usePortalContext, type PortalView } from "@/app/(portal)/context";
import { apiFetch } from "@/lib/api";
import { hasUserPermission } from "@/lib/rbac";

interface NavItem {
  id: PortalView;
  label: string;
  icon: React.ElementType;
  requiredPermissions?: string[];
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    label: "Overview",
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Estates & Plots",
    items: [
      { id: "estates", label: "Estates Setup", icon: Building2 },
      { id: "plot-tracker", label: "Visual Plot Tracker", icon: Map },
    ],
  },
  {
    label: "Users & Clients",
    items: [
      { id: "clients", label: "Clients & Sales", icon: Users },
      { id: "staff", label: "Staff & Roles", icon: UserCheck },
      { id: "agents", label: "Agents & Network", icon: GitBranch },
    ],
  },
  {
    label: "Finance",
    items: [
      { id: "payments", label: "Payments & Debtors", icon: CreditCard },
      { id: "agent-pay", label: "Agent Pay Ledger", icon: Wallet },
    ],
  },
  {
    label: "Operations",
    items: [
      { id: "crm", label: "CRM, Email & Letters", icon: FileText },
      { id: "tasks", label: "Tasks & Attendance", icon: ClipboardList },
      {
        id: "audit",
        label: "Audit Log",
        icon: Shield,
        requiredPermissions: ["can_view_audit", "admin_manager", "director"],
      },
    ],
  },
  {
    label: "Website",
    items: [
      {
        id: "cms",
        label: "Website Setup (CMS)",
        icon: Globe,
        requiredPermissions: [
          "can_manage_cms",
          "content_creator",
          "admin_manager",
          "director",
        ],
      },
      {
        id: "events",
        label: "Events & Campaigns",
        icon: CalendarDays,
        requiredPermissions: [
          "can_manage_cms",
          "content_creator",
          "business_strategist",
          "admin_manager",
          "director",
        ],
      },
    ],
  },
];

interface SidebarProps {
  activeView: PortalView;
  onNavigate: (view: PortalView) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarSection({
  section,
  activeView,
  onNavigate,
  onCloseMobile,
}: {
  section: NavSection;
  activeView: PortalView;
  onNavigate: (v: PortalView) => void;
  onCloseMobile: () => void;
}) {
  const [open, setOpen] = useState(true);

  return (
    <div className="mb-1.5">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-3 py-1.5 mb-0.5 group"
      >
        <span className="text-[10px] uppercase tracking-widest font-semibold text-white/40 group-hover:text-white/65 transition-colors">
          {section.label}
        </span>
        <ChevronDown
          size={11}
          className={`text-white/30 transition-transform duration-200 ${
            open ? "rotate-0" : "-rotate-90"
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            {section.items.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onNavigate(item.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] transition-all duration-150 mb-0.5 ${
                    isActive
                      ? "bg-white/15 text-white font-medium shadow-sm"
                      : "text-white/65 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <item.icon
                    size={16}
                    className={isActive ? "text-white" : "text-white/60"}
                  />
                  <span className="flex-1 text-left truncate">{item.label}</span>
                  {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-red-stat flex-shrink-0" />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function Sidebar({
  activeView,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const router = useRouter();
  const { currentUser } = usePortalContext();

  const visibleSections = navSections
    .map((sec) => ({
      ...sec,
      items: sec.items.filter(
        (item) =>
          !item.requiredPermissions ||
          hasUserPermission(currentUser, ...item.requiredPermissions)
      ),
    }))
    .filter((sec) => sec.items.length > 0);

  const handleSignOut = async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // ignore
    } finally {
      router.push("/portal/login");
    }
  };

  const content = (
    <div className="flex flex-col h-full w-64 bg-[#002244] text-white border-r border-white/10">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-white/10 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white p-0.5 flex items-center justify-center flex-shrink-0 shadow-sm">
            <img
              src="/images/logo-mark.png"
              alt="DRS"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <div className="leading-none truncate">
            <span className="font-semibold text-sm text-white block truncate">
              De Reality Spec
            </span>
            <p className="text-[10px] text-white/50 mt-1 tracking-wider uppercase">
              REMS Portal
            </p>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1 text-white/50 hover:text-white transition-colors"
          aria-label="Close sidebar"
        >
          <X size={18} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3 overflow-y-auto scrollbar-thin">
        {visibleSections.map((section) => (
          <SidebarSection
            key={section.label}
            section={section}
            activeView={activeView}
            onNavigate={onNavigate}
            onCloseMobile={onCloseMobile}
          />
        ))}
      </nav>

      {/* Footer */}
      <div className="px-3 py-3 border-t border-white/10 space-y-1 flex-shrink-0">
        <Link
          href="/"
          className="flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] text-white/65 hover:text-white hover:bg-white/10 transition-all"
        >
          <Home size={15} className="text-white/60 flex-shrink-0" />
          Public Website
        </Link>
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] text-white/65 hover:text-red-300 hover:bg-red-stat/20 transition-all"
        >
          <LogOut size={15} className="text-white/60 flex-shrink-0" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="hidden lg:block flex-shrink-0">{content}</div>
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-charcoal/50 z-40 lg:hidden"
            />
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
              className="fixed left-0 top-0 bottom-0 z-50 lg:hidden shadow-2xl"
            >
              {content}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
