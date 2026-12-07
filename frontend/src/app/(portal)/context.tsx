"use client";

import { createContext, useContext, useState } from "react";

export type PortalView =
  | "dashboard"
  | "estates"
  | "plot-tracker"
  | "clients"
  | "staff"
  | "agents"
  | "payments"
  | "agent-pay"
  | "crm"
  | "tasks"
  | "audit"
  | "cms";

export interface PortalUser {
  id: string;
  full_name: string;
  email: string;
  role_id?: string | null;
  role_name?: string | null;
  permissions: Record<string, boolean>;
  referral_code?: string | null;
  department?: string | null;
}

interface PortalContextType {
  activeView: PortalView;
  setActiveView: (view: PortalView) => void;
  currentUser: PortalUser | null;
  setCurrentUser: (u: PortalUser | null) => void;
  globalSearch: string;
  setGlobalSearch: (s: string) => void;
  selectedEstateId: string | null;
  setSelectedEstateId: (id: string | null) => void;
}

const PortalContext = createContext<PortalContextType | undefined>(undefined);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [activeView, setActiveView] = useState<PortalView>("dashboard");
  const [currentUser, setCurrentUser] = useState<PortalUser | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [selectedEstateId, setSelectedEstateId] = useState<string | null>(null);

  return (
    <PortalContext.Provider
      value={{
        activeView,
        setActiveView,
        currentUser,
        setCurrentUser,
        globalSearch,
        setGlobalSearch,
        selectedEstateId,
        setSelectedEstateId,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
}

export function usePortalContext() {
  const context = useContext(PortalContext);
  if (!context) {
    throw new Error("usePortalContext must be used within a PortalProvider");
  }
  return context;
}
