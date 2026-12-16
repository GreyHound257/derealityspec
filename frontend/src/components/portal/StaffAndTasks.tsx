"use client";

import { useEffect, useState } from "react";
import {
  UserCheck,
  Shield,
  Clock,
  ClipboardList,
  MessageSquare,
  Plus,
  Check,
  X,
  Pencil,
  UserX,
  Trash2,
  CalendarOff,
  BookOpenCheck,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtDateTime, fmtNgn } from "@/lib/format";
import { usePortalContext } from "@/app/(portal)/context";
import {
  canManageAccount,
  getRankLabel,
  getRoleRank,
  hasUserPermission,
} from "@/lib/rbac";

interface StaffMember {
  id: string;
  full_name: string;
  email: string;
  phone?: string;
  department?: string;
  role_id?: string;
  role_name?: string;
  referral_code?: string;
  salary_monthly?: number;
  employment_type?: string;
  is_active: boolean;
}

interface RoleItem {
  id: string;
  name: string;
  permissions: Record<string, boolean>;
}

interface PermissionGroup {
  id: string;
  label: string;
  description: string;
  keys: string[];
}

interface AttendanceItem {
  id: string;
  user_id: string;
  user_name?: string;
  clock_in: string;
  clock_out?: string;
  date: string;
  notes?: string;
}

interface TaskItem {
  id: string;
  title: string;
  instructions?: string;
  assigned_to_name?: string;
  priority: string;
  status: string;
  due_date?: string;
}

interface MemoItem {
  id: string;
  sender_name?: string;
  recipient_name?: string;
  subject: string;
  body: string;
  created_at: string;
}

interface RoutineItem {
  id: string;
  user_id: string;
  user_name?: string;
  routine_date: string;
  summary: string;
  hours_worked: number;
  created_at: string;
}

interface LeaveItem {
  id: string;
  user_id: string;
  user_name?: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: string;
  reviewed_by_name?: string;
  created_at: string;
}

export default function StaffAndTasks({
  initialSection = "staff",
}: {
  initialSection?: "staff" | "roles" | "attendance" | "routines" | "leave" | "tasks" | "memos";
}) {
  const { currentUser } = usePortalContext();
  const [tab, setTab] = useState(initialSection);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [permKeys, setPermKeys] = useState<string[]>([]);
  const [permGroups, setPermGroups] = useState<PermissionGroup[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [attendance, setAttendance] = useState<AttendanceItem[]>([]);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [memos, setMemos] = useState<MemoItem[]>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Forms
  const [newStaff, setNewStaff] = useState({
    full_name: "",
    email: "",
    password: "",
    phone: "",
    department: "Sales & Marketing",
    role_id: "",
    referral_code: "",
    salary_monthly: "",
    employment_type: "Full-Time",
  });

  const [newRoutine, setNewRoutine] = useState({
    routine_date: new Date().toISOString().slice(0, 10),
    hours_worked: "8",
    summary: "",
  });

  const [newLeave, setNewLeave] = useState({
    leave_type: "Annual Leave",
    start_date: new Date().toISOString().slice(0, 10),
    end_date: new Date().toISOString().slice(0, 10),
    reason: "",
  });

  const [newTask, setNewTask] = useState({
    title: "",
    instructions: "",
    assigned_to_id: "",
    priority: "normal",
    due_date: "",
  });

  const [newMemo, setNewMemo] = useState({
    recipient_id: "",
    subject: "",
    body: "",
  });

  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editStaffForm, setEditStaffForm] = useState({
    full_name: "",
    phone: "",
    department: "",
    role_id: "",
    referral_code: "",
    salary_monthly: "",
    employment_type: "Full-Time",
    is_active: true,
  });

  const startEditStaff = (s: StaffMember) => {
    setEditingStaffId(s.id);
    setEditStaffForm({
      full_name: s.full_name,
      phone: s.phone || "",
      department: s.department || "",
      role_id: s.role_id || "",
      referral_code: s.referral_code || "",
      salary_monthly: s.salary_monthly != null ? String(s.salary_monthly) : "",
      employment_type: s.employment_type || "Full-Time",
      is_active: s.is_active,
    });
  };

  const handleSaveStaffEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaffId) return;
    try {
      await apiFetch(`/staff/${editingStaffId}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editStaffForm.full_name,
          phone: editStaffForm.phone || null,
          department: editStaffForm.department || null,
          role_id: editStaffForm.role_id || null,
          referral_code: editStaffForm.referral_code || null,
          salary_monthly: editStaffForm.salary_monthly ? Number(editStaffForm.salary_monthly) : null,
          employment_type: editStaffForm.employment_type || "Full-Time",
          is_active: editStaffForm.is_active,
        }),
      });
      notify("ok", "Staff member updated");
      setEditingStaffId(null);
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Update failed");
    }
  };

  useEffect(() => {
    setTab(initialSection);
  }, [initialSection]);

  const notify = (type: "ok" | "err", text: string) => {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 4000);
  };

  const loadAll = async () => {
    try {
      const [st, rl, pk, att, rt, lv, tsk, mem] = await Promise.all([
        apiFetch("/staff/"),
        apiFetch("/roles/"),
        apiFetch("/roles/permission-keys"),
        apiFetch("/staff/attendance"),
        apiFetch("/staff/routines/list"),
        apiFetch("/staff/leave/list"),
        apiFetch("/tasks/"),
        apiFetch("/staff/memos/list"),
      ]);
      setStaff(st || []);
      setRoles(rl || []);
      setPermKeys(pk?.keys || []);
      setPermGroups(pk?.groups || []);
      if (rl?.[0]?.id && !selectedRoleId) setSelectedRoleId(rl[0].id);
      setAttendance(att || []);
      setRoutines(rt || []);
      setLeaves(lv || []);
      setTasks(tsk || []);
      setMemos(mem || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) || null;
  const canManageAccounts = hasUserPermission(
    currentUser,
    "admin_manager",
    "director",
    "human_resources",
    "can_manage_accounts"
  );
  const canManageRoles = hasUserPermission(
    currentUser,
    "admin_manager",
    "director",
    "can_manage_accounts"
  );
  const canReviewLeave = hasUserPermission(
    currentUser,
    "admin_manager",
    "director",
    "human_resources",
    "head_of_department"
  );
  const actorRank = getRoleRank(currentUser?.role_name, currentUser?.permissions);
  const assignableRoles = roles.filter((r) => {
    const rr = getRoleRank(r.name, r.permissions);
    return actorRank >= 100 || (rr < 100 && rr <= actorRank);
  });

  const handleDeactivateOrDeleteStaff = async (
    member: StaffMember,
    permanent: boolean
  ) => {
    const actionLabel = permanent ? "permanently delete" : "deactivate";
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Are you sure you want to ${actionLabel} ${member.full_name} (${member.email})?`
      )
    ) {
      return;
    }
    try {
      await apiFetch(
        `/staff/${member.id}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" }
      );
      notify(
        "ok",
        permanent
          ? `Deleted account ${member.full_name}`
          : `Deactivated account ${member.full_name}`
      );
      await loadAll();
    } catch (e: unknown) {
      notify(
        "err",
        e instanceof Error ? e.message : `Failed to ${actionLabel} account`
      );
    }
  };

  const saveRolePermissions = async (
    updatedPerms: Record<string, boolean>,
    label: string
  ) => {
    if (!selectedRole) return;
    try {
      const saved: RoleItem = await apiFetch(`/roles/${selectedRole.id}`, {
        method: "PATCH",
        body: JSON.stringify({ permissions: updatedPerms }),
      });
      setRoles((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      notify("ok", `${label} for ${saved.name}`);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Update failed");
    }
  };

  const handleTogglePermission = async (key: string) => {
    if (!selectedRole) return;
    const nextVal = !selectedRole.permissions?.[key];
    let updatedPerms: Record<string, boolean> = {
      ...selectedRole.permissions,
      [key]: nextVal,
    };
    if (key === "admin_manager" && nextVal) {
      updatedPerms = Object.fromEntries(permKeys.map((k) => [k, true]));
    } else if (key !== "admin_manager") {
      const otherKeys = permKeys.filter((k) => k !== "admin_manager");
      updatedPerms.admin_manager = otherKeys.every((k) => Boolean(updatedPerms[k]));
    }
    await saveRolePermissions(
      updatedPerms,
      key === "admin_manager" && nextVal
        ? "Enabled Admin Manager (all permissions)"
        : `Updated "${key.replace(/_/g, " ")}"`
    );
  };

  const handleToggleGroup = async (group: PermissionGroup, enable: boolean) => {
    if (!selectedRole) return;
    const updatedPerms: Record<string, boolean> = { ...selectedRole.permissions };
    group.keys.forEach((k) => {
      updatedPerms[k] = enable;
    });
    if (group.keys.includes("admin_manager") && enable) {
      permKeys.forEach((k) => {
        updatedPerms[k] = true;
      });
    } else {
      const otherKeys = permKeys.filter((k) => k !== "admin_manager");
      updatedPerms.admin_manager = otherKeys.every((k) => Boolean(updatedPerms[k]));
    }
    await saveRolePermissions(
      updatedPerms,
      `${enable ? "Enabled" : "Disabled"} ${group.label}`
    );
  };

  const handleSetAllPermissions = async (enable: boolean) => {
    if (!selectedRole) return;
    const updatedPerms = Object.fromEntries(permKeys.map((k) => [k, enable]));
    await saveRolePermissions(
      updatedPerms,
      enable ? "Granted all permissions" : "Cleared all permissions"
    );
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    try {
      const created: RoleItem = await apiFetch("/roles/", {
        method: "POST",
        body: JSON.stringify({
          name: newRoleName.trim(),
          permissions: Object.fromEntries(permKeys.map((k) => [k, false])),
        }),
      });
      setNewRoleName("");
      setRoles((prev) => [...prev, created]);
      setSelectedRoleId(created.id);
      notify("ok", `Role "${created.name}" created`);
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to create role");
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/staff/", {
        method: "POST",
        body: JSON.stringify({
          ...newStaff,
          role_id: newStaff.role_id || null,
          referral_code: newStaff.referral_code || null,
          salary_monthly: newStaff.salary_monthly ? Number(newStaff.salary_monthly) : null,
          employment_type: newStaff.employment_type || "Full-Time",
        }),
      });
      notify("ok", "Staff member created");
      setNewStaff({
        full_name: "",
        email: "",
        password: "",
        phone: "",
        department: "Sales & Marketing",
        role_id: "",
        referral_code: "",
        salary_monthly: "",
        employment_type: "Full-Time",
      });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Create staff failed");
    }
  };

  const handleLogRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/staff/routines", {
        method: "POST",
        body: JSON.stringify({
          routine_date: newRoutine.routine_date,
          hours_worked: Number(newRoutine.hours_worked) || 8,
          summary: newRoutine.summary,
        }),
      });
      notify("ok", "Daily routine logged");
      setNewRoutine({ ...newRoutine, summary: "" });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to log routine");
    }
  };

  const handleRequestLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/staff/leave", {
        method: "POST",
        body: JSON.stringify(newLeave),
      });
      notify("ok", "Leave request submitted");
      setNewLeave({ ...newLeave, reason: "" });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to submit leave request");
    }
  };

  const handleReviewLeave = async (id: string, status: "approved" | "rejected") => {
    try {
      await apiFetch(`/staff/leave/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      notify("ok", `Leave request ${status}`);
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to review leave");
    }
  };

  const handleClockIn = async () => {
    if (!currentUser) return;
    try {
      await apiFetch("/staff/attendance/clock-in", {
        method: "POST",
        body: JSON.stringify({ user_id: currentUser.id, notes: "Portal Clock-In" }),
      });
      notify("ok", "Clocked in successfully");
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Clock-in failed");
    }
  };

  const handleClockOut = async (attId: string) => {
    try {
      await apiFetch(`/staff/attendance/clock-out/${attId}`, {
        method: "POST",
      });
      notify("ok", "Clocked out successfully");
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Clock-out failed");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/tasks/", {
        method: "POST",
        body: JSON.stringify({
          title: newTask.title,
          instructions: newTask.instructions || null,
          assigned_to_id: newTask.assigned_to_id || null,
          priority: newTask.priority,
          due_date: newTask.due_date ? `${newTask.due_date}T17:00:00Z` : null,
        }),
      });
      notify("ok", "Task assigned");
      setNewTask({
        title: "",
        instructions: "",
        assigned_to_id: "",
        priority: "normal",
        due_date: "",
      });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Task creation failed");
    }
  };

  const handleSendMemo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/staff/memos", {
        method: "POST",
        body: JSON.stringify({
          recipient_id: newMemo.recipient_id || null,
          subject: newMemo.subject,
          body: newMemo.body,
        }),
      });
      notify("ok", "Memo sent");
      setNewMemo({ recipient_id: "", subject: "", body: "" });
      await loadAll();
    } catch (e: unknown) {
      notify("err", e instanceof Error ? e.message : "Failed to send memo");
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-charcoal">
          Staff, RBAC Roles & Operations
        </h2>
        <p className="text-sm text-charcoal-muted">
          Manage staff accounts, 25+ granular permissions, attendance clock-in/out, tasks, and memos
        </p>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-xl text-sm flex items-center gap-2 border ${
            msg.type === "ok"
              ? "bg-green-stat/10 border-green-stat/20 text-green-stat"
              : "bg-red-stat/10 border-red-stat/20 text-red-stat"
          }`}
        >
          {msg.type === "ok" ? <Check size={15} /> : <X size={15} />}
          {msg.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-border-light">
        {[
          { id: "staff", label: `Staff (${staff.length})`, icon: UserCheck },
          { id: "roles", label: "Role Matrix (25+ Permissions)", icon: Shield },
          { id: "attendance", label: "Attendance", icon: Clock },
          { id: "routines", label: `Daily Routines (${routines.length})`, icon: BookOpenCheck },
          { id: "leave", label: `Leave Manager (${leaves.length})`, icon: CalendarOff },
          { id: "tasks", label: `Tasks (${tasks.length})`, icon: ClipboardList },
          { id: "memos", label: `Memos (${memos.length})`, icon: MessageSquare },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors ${
              tab === t.id
                ? "border-purple-brand text-purple-brand"
                : "border-transparent text-charcoal-muted hover:text-charcoal"
            }`}
          >
            <t.icon size={14} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Staff Directory */}
      {tab === "staff" && (
        <div className="grid lg:grid-cols-12 gap-6">
          {canManageAccounts ? (
          <form
            onSubmit={handleCreateStaff}
            className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 space-y-3 self-start"
          >
            <h3 className="text-sm font-semibold text-charcoal flex items-center gap-2">
              <Plus size={15} /> Add Staff / Marketer
            </h3>
            <input
              required
              name="staff_full_name"
              autoComplete="off"
              placeholder="Full Name *"
              value={newStaff.full_name}
              onChange={(e) =>
                setNewStaff({ ...newStaff, full_name: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <input
              required
              type="email"
              placeholder="Email *"
              value={newStaff.email}
              onChange={(e) =>
                setNewStaff({ ...newStaff, email: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <input
              required
              type="password"
              placeholder="Temporary Password *"
              value={newStaff.password}
              onChange={(e) =>
                setNewStaff({ ...newStaff, password: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <input
              placeholder="Phone"
              value={newStaff.phone}
              onChange={(e) =>
                setNewStaff({ ...newStaff, phone: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <input
              placeholder="Department"
              value={newStaff.department}
              onChange={(e) =>
                setNewStaff({ ...newStaff, department: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <select
              value={newStaff.role_id}
              onChange={(e) =>
                setNewStaff({ ...newStaff, role_id: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              <option value="">-- Select Role --</option>
              {assignableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <input
              placeholder="Referral Code (e.g. DRS-MKT-01)"
              value={newStaff.referral_code}
              onChange={(e) =>
                setNewStaff({ ...newStaff, referral_code: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Salary (₦/mo)"
                value={newStaff.salary_monthly}
                onChange={(e) =>
                  setNewStaff({ ...newStaff, salary_monthly: e.target.value })
                }
                className="px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <select
                value={newStaff.employment_type}
                onChange={(e) =>
                  setNewStaff({ ...newStaff, employment_type: e.target.value })
                }
                className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
              >
                <option value="Full-Time">Full-Time</option>
                <option value="Contract">Contract</option>
                <option value="Commission Only">Commission Only</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
            >
              Create Account
            </button>
          </form>
          ) : (
            <div className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 self-start text-xs text-charcoal-muted space-y-1.5">
              <p className="text-sm font-semibold text-charcoal">Account Management Restricted</p>
              <p>
                Only <strong>Super Admin</strong>, <strong>CEO / MD / ED</strong>, <strong>HR</strong>, or roles with <code>can_manage_accounts</code> can add, edit, or deactivate accounts.
              </p>
            </div>
          )}

          <div className="lg:col-span-8 space-y-4">
            {editingStaffId && (
              <form
                onSubmit={handleSaveStaffEdit}
                className="bg-purple-soft/40 rounded-xl border border-purple-brand/30 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-charcoal">Edit Staff Member</h4>
                  <button type="button" onClick={() => setEditingStaffId(null)} className="text-xs text-charcoal-muted">
                    Cancel
                  </button>
                </div>
                <div className="grid sm:grid-cols-3 gap-2.5 text-sm">
                  <input
                    required
                    placeholder="Full Name"
                    value={editStaffForm.full_name}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, full_name: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  />
                  <input
                    placeholder="Phone"
                    value={editStaffForm.phone}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, phone: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  />
                  <input
                    placeholder="Department"
                    value={editStaffForm.department}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, department: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  />
                  <select
                    value={editStaffForm.role_id}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, role_id: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  >
                    <option value="">-- Select Role --</option>
                    {assignableRoles.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                  <input
                    placeholder="Referral Code"
                    value={editStaffForm.referral_code}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, referral_code: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  />
                  <input
                    type="number"
                    placeholder="Monthly Salary (₦)"
                    value={editStaffForm.salary_monthly}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, salary_monthly: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  />
                  <select
                    value={editStaffForm.employment_type}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, employment_type: e.target.value })}
                    className="px-3 py-1.5 border border-border-light rounded-lg bg-canvas"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Commission Only">Commission Only</option>
                  </select>
                  <label className="inline-flex items-center gap-2 text-xs text-charcoal px-2">
                    <input
                      type="checkbox"
                      checked={editStaffForm.is_active}
                      onChange={(e) => setEditStaffForm({ ...editStaffForm, is_active: e.target.checked })}
                    />
                    Active Account
                  </label>
                </div>
                <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg">
                  Save Staff Changes
                </button>
              </form>
            )}
            <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {[
                    "Staff Member",
                    "Department",
                    "Role",
                    "Referral Code",
                    "Status",
                    "",
                  ].map((h) => (
                    <th
                      key={h}
                      className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-3"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-border-faint last:border-0"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium text-charcoal">{s.full_name}</p>
                      <p className="text-[11px] text-charcoal-faint">
                        {s.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-charcoal-muted">
                      <p>{s.department || "—"}</p>
                      <p className="text-[10px] text-charcoal-faint">
                        {s.employment_type || "Full-Time"}
                        {s.salary_monthly ? ` · ${fmtNgn(s.salary_monthly)}/mo` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-purple-brand">
                      {s.role_name || "Unassigned"}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {s.referral_code || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          s.is_active
                            ? "bg-green-stat/10 text-green-stat"
                            : "bg-red-stat/10 text-red-stat"
                        }`}
                      >
                        {s.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {(() => {
                        const targetRole = roles.find((r) => r.id === s.role_id);
                        const allowed = canManageAccount(
                          currentUser,
                          targetRole?.name || s.role_name,
                          targetRole?.permissions,
                          s.id
                        );
                        if (!allowed) {
                          return (
                            <span className="text-[10px] text-charcoal-faint">
                              {s.id === currentUser?.id ? "You" : "Protected"}
                            </span>
                          );
                        }
                        return (
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => startEditStaff(s)}
                              className="text-charcoal-faint hover:text-purple-brand"
                              title="Edit account"
                            >
                              <Pencil size={13} />
                            </button>
                            {s.is_active ? (
                              <button
                                onClick={() => handleDeactivateOrDeleteStaff(s, false)}
                                className="text-charcoal-faint hover:text-amber-stat"
                                title="Deactivate account"
                              >
                                <UserX size={13} />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleDeactivateOrDeleteStaff(s, true)}
                                className="text-charcoal-faint hover:text-red-stat"
                                title="Delete account"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* RBAC Role Matrix (matching video scene07081) */}
      {tab === "roles" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-3 space-y-4 self-start">
            <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
              <div className="px-4 py-3 border-b border-border-faint text-xs font-semibold uppercase text-charcoal-faint">
                Roles ({roles.length})
              </div>
              <div className="divide-y divide-border-faint">
                {roles.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setSelectedRoleId(r.id)}
                    className={`w-full text-left px-4 py-3 text-sm ${
                      selectedRoleId === r.id
                        ? "bg-purple-soft text-purple-brand font-medium"
                        : "hover:bg-canvas-subtle"
                    }`}
                  >
                    <span className="block">{r.name}</span>
                    <span className="block text-[10px] text-charcoal-faint mt-0.5">
                      {getRankLabel(getRoleRank(r.name, r.permissions))}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {canManageRoles && (
              <form
                onSubmit={handleCreateRole}
                className="bg-canvas rounded-xl border border-border-light p-3.5 space-y-2.5"
              >
                <p className="text-xs font-semibold text-charcoal">Create New Role</p>
                <input
                  required
                  placeholder="e.g. Estate Officer"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-border-light rounded-lg"
                />
                <button
                  type="submit"
                  className="w-full py-1.5 text-xs font-medium bg-purple-brand text-white rounded-lg"
                >
                  + Add Role
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-9 bg-canvas rounded-xl border border-border-light p-6 space-y-5">
            {selectedRole ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-faint pb-4">
                  <div>
                    <h3 className="text-base font-semibold text-charcoal">
                      Permissions for {selectedRole.name}
                    </h3>
                    <p className="text-xs text-charcoal-muted mt-0.5">
                      Toggle individual permissions, entire role groups, or Admin Manager to control everything.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetAllPermissions(true)}
                      className="px-3 py-1.5 text-xs font-medium bg-purple-soft text-purple-brand rounded-lg hover:bg-purple-brand hover:text-white transition-colors"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllPermissions(false)}
                      className="px-3 py-1.5 text-xs font-medium border border-border-light text-charcoal-muted rounded-lg hover:text-charcoal"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                {/* Admin Manager (Controls All) Highlight */}
                <label
                  className={`flex items-start justify-between gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                    selectedRole.permissions?.admin_manager
                      ? "bg-purple-soft/50 border-purple-brand/40"
                      : "bg-canvas-subtle border-border-light hover:border-purple-brand/30"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedRole.permissions?.admin_manager)}
                      onChange={() => handleTogglePermission("admin_manager")}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-sm font-semibold text-charcoal">
                        Admin Manager (Full Control — Controls All)
                      </p>
                      <p className="text-xs text-charcoal-muted mt-0.5">
                        Automatically selects and grants every permission across Finance, Estates, Staff, CRM, and CMS.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-purple-brand text-white shrink-0">
                    All {permKeys.length}
                  </span>
                </label>

                {/* Grouped Permissions */}
                <div className="space-y-4">
                  {(permGroups.length > 0
                    ? permGroups.filter((g) => g.id !== "full_control")
                    : [
                        {
                          id: "all",
                          label: "All Permissions",
                          description: "",
                          keys: permKeys.filter((k) => k !== "admin_manager"),
                        },
                      ]
                  ).map((group) => {
                    const enabledCount = group.keys.filter((k) =>
                      Boolean(selectedRole.permissions?.[k])
                    ).length;
                    const allGroupOn =
                      group.keys.length > 0 && enabledCount === group.keys.length;

                    return (
                      <div
                        key={group.id}
                        className="rounded-xl border border-border-faint bg-canvas-subtle/40 overflow-hidden"
                      >
                        <div className="px-4 py-3 bg-canvas-subtle border-b border-border-faint flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-semibold uppercase tracking-wider text-charcoal">
                                {group.label}
                              </h4>
                              <span className="text-[11px] px-2 py-0.5 rounded-full bg-canvas border border-border-light text-charcoal-muted">
                                {enabledCount} / {group.keys.length}
                              </span>
                            </div>
                            {group.description && (
                              <p className="text-[11px] text-charcoal-faint mt-0.5">
                                {group.description}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleGroup(group, !allGroupOn)}
                            className={`px-3 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                              allGroupOn
                                ? "border-red-stat/30 text-red-stat bg-canvas hover:bg-red-stat/10"
                                : "border-purple-brand/30 text-purple-brand bg-canvas hover:bg-purple-soft"
                            }`}
                          >
                            {allGroupOn ? "Disable Group" : "Enable Group"}
                          </button>
                        </div>

                        <div className="p-3 grid sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                          {group.keys.map((key) => {
                            const checked = Boolean(selectedRole.permissions?.[key]);
                            return (
                              <label
                                key={key}
                                className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer text-xs transition-colors ${
                                  checked
                                    ? "bg-canvas border-purple-brand/30 text-charcoal font-medium"
                                    : "bg-canvas/60 border-border-faint text-charcoal-muted hover:bg-canvas"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleTogglePermission(key)}
                                />
                                <span className="capitalize">
                                  {key.replace(/_/g, " ")}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-sm text-charcoal-muted">Select a role.</p>
            )}
          </div>
        </div>
      )}

      {/* Attendance */}
      {tab === "attendance" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={handleClockIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-green-stat text-white rounded-lg"
            >
              <Clock size={14} /> Clock In Now
            </button>
          </div>
          <div className="bg-canvas rounded-xl border border-border-light overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {["Staff", "Date", "Clock In", "Clock Out", "Action"].map(
                    (h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-3"
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {attendance.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-charcoal-muted"
                    >
                      No attendance records yet.
                    </td>
                  </tr>
                ) : (
                  attendance.map((a) => (
                    <tr
                      key={a.id}
                      className="border-b border-border-faint last:border-0"
                    >
                      <td className="px-4 py-3 font-medium">
                        {a.user_name || "Staff"}
                      </td>
                      <td className="px-4 py-3 text-xs">{a.date}</td>
                      <td className="px-4 py-3 text-xs">
                        {fmtDateTime(a.clock_in)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {a.clock_out ? fmtDateTime(a.clock_out) : "Active Shift"}
                      </td>
                      <td className="px-4 py-3">
                        {!a.clock_out && (
                          <button
                            onClick={() => handleClockOut(a.id)}
                            className="px-3 py-1 text-xs bg-amber-stat/15 text-amber-stat rounded-md font-medium"
                          >
                            Clock Out
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Daily Routines */}
      {tab === "routines" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleLogRoutine}
            className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 space-y-3 self-start"
          >
            <h3 className="text-sm font-semibold text-charcoal">Log Daily Routine</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                required
                value={newRoutine.routine_date}
                onChange={(e) =>
                  setNewRoutine({ ...newRoutine, routine_date: e.target.value })
                }
                className="px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                placeholder="Hours"
                value={newRoutine.hours_worked}
                onChange={(e) =>
                  setNewRoutine({ ...newRoutine, hours_worked: e.target.value })
                }
                className="px-3 py-2 text-xs border border-border-light rounded-lg"
              />
            </div>
            <textarea
              required
              rows={4}
              placeholder="Summarize daily activities, site visits, or follow-ups completed..."
              value={newRoutine.summary}
              onChange={(e) =>
                setNewRoutine({ ...newRoutine, summary: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
            >
              Submit Routine Log
            </button>
          </form>

          <div className="lg:col-span-8 bg-canvas rounded-xl border border-border-light divide-y divide-border-faint">
            {routines.length === 0 ? (
              <p className="p-8 text-center text-sm text-charcoal-muted">
                No daily routine logs submitted yet.
              </p>
            ) : (
              routines.map((rt) => (
                <div key={rt.id} className="p-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-charcoal">
                      {rt.user_name || "Staff"}{" "}
                      <span className="text-xs font-normal text-charcoal-muted">
                        · {rt.routine_date} · {rt.hours_worked}h
                      </span>
                    </p>
                    <p className="text-xs text-charcoal-muted mt-1 leading-relaxed">
                      {rt.summary}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Leave Manager */}
      {tab === "leave" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRequestLeave}
            className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 space-y-3 self-start"
          >
            <h3 className="text-sm font-semibold text-charcoal">Request Leave</h3>
            <select
              value={newLeave.leave_type}
              onChange={(e) =>
                setNewLeave({ ...newLeave, leave_type: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              <option value="Annual Leave">Annual Leave</option>
              <option value="Sick Leave">Sick Leave</option>
              <option value="Casual Leave">Casual Leave</option>
              <option value="Compassionate Leave">Compassionate Leave</option>
              <option value="Unpaid Leave">Unpaid Leave</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-charcoal-faint mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={newLeave.start_date}
                  onChange={(e) =>
                    setNewLeave({ ...newLeave, start_date: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[10px] text-charcoal-faint mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={newLeave.end_date}
                  onChange={(e) =>
                    setNewLeave({ ...newLeave, end_date: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs border border-border-light rounded-lg"
                />
              </div>
            </div>
            <textarea
              required
              rows={3}
              placeholder="Reason for leave..."
              value={newLeave.reason}
              onChange={(e) =>
                setNewLeave({ ...newLeave, reason: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
            >
              Submit Leave Request
            </button>
          </form>

          <div className="lg:col-span-8 bg-canvas rounded-xl border border-border-light overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {["Staff", "Type & Dates", "Reason", "Status", ""].map((h) => (
                    <th
                      key={h}
                      className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-3"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {leaves.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-charcoal-muted">
                      No leave requests yet.
                    </td>
                  </tr>
                ) : (
                  leaves.map((lv) => (
                    <tr key={lv.id} className="border-b border-border-faint last:border-0">
                      <td className="px-4 py-3 text-xs font-medium text-charcoal">
                        {lv.user_name || "Staff"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium">{lv.leave_type}</p>
                        <p className="text-[11px] text-charcoal-faint">
                          {lv.start_date} → {lv.end_date}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-charcoal-muted max-w-xs">
                        {lv.reason}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${
                            lv.status === "approved"
                              ? "bg-green-stat/10 text-green-stat"
                              : lv.status === "rejected"
                              ? "bg-red-stat/10 text-red-stat"
                              : "bg-amber-stat/15 text-amber-stat"
                          }`}
                        >
                          {lv.status}
                        </span>
                        {lv.reviewed_by_name && (
                          <p className="text-[10px] text-charcoal-faint mt-0.5">
                            by {lv.reviewed_by_name}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {lv.status === "pending" && canReviewLeave && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleReviewLeave(lv.id, "approved")}
                              className="px-2 py-1 text-[11px] font-medium bg-green-stat/10 text-green-stat rounded hover:bg-green-stat hover:text-white"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleReviewLeave(lv.id, "rejected")}
                              className="px-2 py-1 text-[11px] font-medium bg-red-stat/10 text-red-stat rounded hover:bg-red-stat hover:text-white"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tasks (matching video scene13501) */}
      {tab === "tasks" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateTask}
            className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 space-y-3 self-start"
          >
            <h3 className="text-sm font-semibold text-charcoal">
              Assign New Task
            </h3>
            <select
              value={newTask.assigned_to_id}
              onChange={(e) =>
                setNewTask({ ...newTask, assigned_to_id: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              <option value="">-- Assign Staff --</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Subject / Title *"
              value={newTask.title}
              onChange={(e) =>
                setNewTask({ ...newTask, title: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={newTask.due_date}
                onChange={(e) =>
                  setNewTask({ ...newTask, due_date: e.target.value })
                }
                className="px-3 py-2 text-xs border border-border-light rounded-lg"
              />
              <select
                value={newTask.priority}
                onChange={(e) =>
                  setNewTask({ ...newTask, priority: e.target.value })
                }
                className="px-3 py-2 text-xs border border-border-light rounded-lg bg-canvas"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <textarea
              rows={3}
              placeholder="Instructions..."
              value={newTask.instructions}
              onChange={(e) =>
                setNewTask({ ...newTask, instructions: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-purple-brand text-white rounded-lg"
            >
              Assign Task
            </button>
          </form>

          <div className="lg:col-span-8 bg-canvas rounded-xl border border-border-light overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-canvas-subtle border-b border-border-faint">
                <tr>
                  {["Subject", "Assigned To", "Priority", "Status", "Action"].map(
                    (h) => (
                      <th
                        key={h}
                        className="text-left text-[11px] uppercase tracking-wider text-charcoal-faint font-semibold px-4 py-3"
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {tasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-charcoal-muted"
                    >
                      No tasks assigned yet.
                    </td>
                  </tr>
                ) : (
                  tasks.map((t) => (
                    <tr
                      key={t.id}
                      className="border-b border-border-faint last:border-0"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-charcoal">{t.title}</p>
                        {t.instructions && (
                          <p className="text-[11px] text-charcoal-faint">
                            {t.instructions}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {t.assigned_to_name || "Unassigned"}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">
                        {t.priority}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">
                        {t.status.replace("_", " ")}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={t.status}
                          onChange={async (e) => {
                            try {
                              await apiFetch(`/tasks/${t.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ status: e.target.value }),
                              });
                              await loadAll();
                            } catch (err: unknown) {
                              notify("err", err instanceof Error ? err.message : "Failed to update task status");
                            }
                          }}
                          className="px-2 py-1 text-xs border border-border-light rounded bg-canvas"
                        >
                          <option value="pending">Pending</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Memos (matching video scene13051) */}
      {tab === "memos" && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSendMemo}
            className="lg:col-span-4 bg-canvas rounded-xl border border-border-light p-5 space-y-3 self-start"
          >
            <h3 className="text-sm font-semibold text-charcoal">Send Memo</h3>
            <select
              value={newMemo.recipient_id}
              onChange={(e) =>
                setNewMemo({ ...newMemo, recipient_id: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg bg-canvas"
            >
              <option value="">All Staff</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Memo Subject *"
              value={newMemo.subject}
              onChange={(e) =>
                setNewMemo({ ...newMemo, subject: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <textarea
              required
              rows={4}
              placeholder="Memo body..."
              value={newMemo.body}
              onChange={(e) => setNewMemo({ ...newMemo, body: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-border-light rounded-lg"
            />
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-medium bg-[#1E293B] hover:bg-[#334155] text-white rounded-lg transition-colors"
            >
              Send Memo
            </button>
          </form>

          <div className="lg:col-span-8 bg-canvas rounded-xl border border-border-light divide-y divide-border-faint">
            {memos.length === 0 ? (
              <p className="p-8 text-center text-sm text-charcoal-muted">
                No memos yet.
              </p>
            ) : (
              memos.map((m) => (
                <div key={m.id} className="p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-charcoal">
                      {m.subject}
                    </p>
                    <span className="text-[11px] text-charcoal-faint">
                      {fmtDateTime(m.created_at)}
                    </span>
                  </div>
                  <p className="text-[11px] text-purple-brand mt-0.5">
                    From {m.sender_name} → {m.recipient_name}
                  </p>
                  <p className="text-xs text-charcoal-muted mt-2 leading-relaxed">
                    {m.body}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
