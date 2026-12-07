import { Loader2 } from "lucide-react";

export default function PortalLoading() {
  return (
    <div className="min-h-screen bg-canvas-subtle flex flex-col items-center justify-center gap-3 text-charcoal-muted">
      <Loader2 size={28} className="animate-spin text-purple-brand" />
      <p className="text-xs font-medium tracking-wide uppercase">
        Loading REMS Portal...
      </p>
    </div>
  );
}
