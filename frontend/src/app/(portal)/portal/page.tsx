"use client";

import { motion } from "framer-motion";
import { usePortalContext } from "../context";
import DashboardHome from "@/components/portal/DashboardHome";
import EstatesManager from "@/components/portal/EstatesManager";
import PlotTracker from "@/components/portal/PlotTracker";
import ClientsManager from "@/components/portal/ClientsManager";
import StaffAndTasks from "@/components/portal/StaffAndTasks";
import AgentTree from "@/components/portal/AgentTree";
import SalesPayments from "@/components/portal/SalesPayments";
import AgentPayLedger from "@/components/portal/AgentPayLedger";
import CRMAndLetters from "@/components/portal/CRMAndLetters";
import AuditLogView from "@/components/portal/AuditLogView";
import CMSSetup from "@/components/portal/CMSSetup";
import EventsManager from "@/components/portal/EventsManager";

export default function PortalPage() {
  const { activeView, setActiveView } = usePortalContext();

  const renderView = () => {
    switch (activeView) {
      case "dashboard":
        return <DashboardHome onNavigate={setActiveView} />;
      case "estates":
        return <EstatesManager />;
      case "plot-tracker":
        return <PlotTracker />;
      case "clients":
        return <ClientsManager />;
      case "staff":
        return <StaffAndTasks initialSection="staff" />;
      case "agents":
        return <AgentTree />;
      case "payments":
        return <SalesPayments />;
      case "agent-pay":
        return <AgentPayLedger />;
      case "crm":
        return <CRMAndLetters />;
      case "tasks":
        return <StaffAndTasks initialSection="tasks" />;
      case "audit":
        return <AuditLogView />;
      case "cms":
        return <CMSSetup />;
      case "events":
        return <EventsManager />;
      default:
        return <DashboardHome onNavigate={setActiveView} />;
    }
  };

  return (
    <motion.div
      key={activeView}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      {renderView()}
    </motion.div>
  );
}
