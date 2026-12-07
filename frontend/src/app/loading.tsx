import { Loader2 } from "lucide-react";

export default function AppLoading() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 text-charcoal-muted">
      <Loader2 size={28} className="animate-spin text-purple-brand" />
      <p className="text-xs font-medium tracking-wide uppercase">
        Loading De Reality Spec...
      </p>
    </div>
  );
}
