export default function PortalLoading() {
  return (
    <div className="min-h-screen bg-canvas-subtle flex flex-col items-center justify-center gap-4 text-charcoal-muted">
      <div className="relative w-14 h-14 flex items-center justify-center">
        <span className="absolute inset-0 rounded-full border-2 border-purple-brand/20 border-t-purple-brand animate-spin" />
        <img
          src="/favicon.png"
          alt="De Reality Spec"
          width={36}
          height={36}
          className="w-9 h-9 object-contain"
        />
      </div>
      <p className="text-xs font-medium tracking-wide uppercase">
        Loading REMS Portal...
      </p>
    </div>
  );
}
