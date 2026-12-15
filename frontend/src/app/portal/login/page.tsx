"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
} from "lucide-react";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "forgot" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reason = new URLSearchParams(window.location.search).get("reason");
    if (reason === "idle") {
      setError("Your portal session was automatically signed out due to inactivity. Please sign in again.");
    } else if (reason === "expired") {
      setError("Your session has expired or was revoked. Please sign in again.");
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      router.push("/portal");
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Login failed. Please check your credentials.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const res = await apiFetch("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setSuccess(
        res.email_configured
          ? "Reset instructions have been sent to your email. Paste the reset code below."
          : "If your email is registered, a single-use reset code has been generated. Contact an administrator if SMTP email is disabled."
      );
      setMode("reset");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not process reset request."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const res = await apiFetch("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token: resetToken, new_password: newPassword }),
      });
      setSuccess(res.message || "Password reset successfully. Please sign in.");
      setPassword("");
      setResetToken("");
      setNewPassword("");
      setMode("login");
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to reset password."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-canvas-subtle">
      {/* Left branding panel */}
      <div className="hidden lg:flex lg:w-[45%] bg-purple-brand flex-col items-center justify-center p-12 relative overflow-hidden">
        <div className="absolute -top-20 -left-20 w-72 h-72 bg-white/5 rounded-full" />
        <div className="absolute -bottom-32 -right-16 w-96 h-96 bg-white/5 rounded-full" />

        <div className="relative z-10 text-center">
          <div className="w-24 h-24 rounded-full bg-white p-1.5 mx-auto mb-6 shadow-xl flex items-center justify-center">
            <img
              src="/images/logo-mark.png"
              alt="De Reality Spec"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <h1 className="font-display text-4xl text-white mb-3 leading-tight">
            De Reality Spec
          </h1>
          <p className="text-white/60 text-sm mb-10">
            Real Estate · Investment · Property Development
          </p>

          <div className="space-y-4 text-left max-w-xs">
            {[
              {
                label: "Secure REMS Portal",
                desc: "Role-gated access for staff and agents",
              },
              {
                label: "Real-Time Plot Tracker",
                desc: "Live SVG topographical estate maps",
              },
              {
                label: "Commission Management",
                desc: "Track and settle agent payouts",
              },
            ].map((f) => (
              <div key={f.label} className="flex items-start gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-red-stat mt-2 flex-shrink-0" />
                <div>
                  <p className="text-white text-sm font-medium">{f.label}</p>
                  <p className="text-white/50 text-xs mt-0.5">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right auth panel */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="flex items-center justify-between mb-6">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal-muted hover:text-purple-brand transition-colors"
            >
              <ArrowLeft size={14} />
              Back to Homepage
            </Link>
            <div className="lg:hidden flex items-center gap-2">
              <img
                src="/images/logo-mark.png"
                alt="DRS"
                className="w-7 h-7 object-contain"
              />
              <span className="font-display text-base text-charcoal">
                De Reality Spec
              </span>
            </div>
          </div>

          <div className="mb-7">
            <h2 className="text-2xl font-semibold text-charcoal">
              {mode === "login"
                ? "Staff & Partner Sign In"
                : mode === "forgot"
                ? "Forgot Password"
                : "Enter Reset Code"}
            </h2>
            <p className="text-sm text-charcoal-muted mt-1">
              {mode === "login"
                ? "Access the REMS Portal with your credentials"
                : mode === "forgot"
                ? "Enter your account email to request a password reset"
                : "Paste your reset token and choose a new password"}
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 bg-red-stat/5 text-red-stat p-3.5 rounded-xl text-sm mb-5 border border-red-stat/15">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              {error}
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2.5 bg-green-stat/10 text-green-stat p-3.5 rounded-xl text-sm mb-5 border border-green-stat/20">
              <CheckCircle2 size={16} className="flex-shrink-0 mt-0.5" />
              {success}
            </div>
          )}

          {mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-medium text-charcoal mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-faint"
                  />
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-border-light rounded-xl bg-canvas focus:outline-none focus:border-purple-brand/50 focus:ring-2 focus:ring-purple-brand/10 transition-all"
                    placeholder="admin@derealityspec.com"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="block text-xs font-medium text-charcoal mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-faint"
                  />
                  <input
                    id="password"
                    type={showPw ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 text-sm border border-border-light rounded-xl bg-canvas focus:outline-none focus:border-purple-brand/50 focus:ring-2 focus:ring-purple-brand/10 transition-all"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-charcoal-faint hover:text-charcoal-muted transition-colors"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-xs text-charcoal-muted cursor-pointer">
                  <input type="checkbox" className="rounded border-border-light" />
                  Keep me signed in
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setSuccess("");
                    setMode("forgot");
                  }}
                  className="text-xs text-purple-brand hover:text-purple-deep font-medium"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-purple-brand hover:bg-purple-deep focus:outline-none focus:ring-2 focus:ring-purple-brand/30 transition-all disabled:opacity-60 disabled:cursor-not-allowed mt-2"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Authenticating…
                  </span>
                ) : (
                  "Sign In to REMS Portal"
                )}
              </button>
            </form>
          )}

          {mode === "forgot" && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Staff Email Address
                </label>
                <div className="relative">
                  <Mail
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-faint"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-border-light rounded-xl bg-canvas"
                    placeholder="admin@derealityspec.com"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-purple-brand hover:bg-purple-deep disabled:opacity-60"
              >
                {loading ? "Sending..." : "Send Reset Instructions"}
              </button>
              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="text-charcoal-muted hover:text-charcoal"
                >
                  ← Back to Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setMode("reset")}
                  className="text-purple-brand hover:underline"
                >
                  Already have a reset token?
                </button>
              </div>
            </form>
          )}

          {mode === "reset" && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Reset Token
                </label>
                <div className="relative">
                  <KeyRound
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-faint"
                  />
                  <input
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-border-light rounded-xl bg-canvas font-mono"
                    placeholder="Paste reset token"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  New Password (min 6 characters)
                </label>
                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-charcoal-faint"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 text-sm border border-border-light rounded-xl bg-canvas"
                    placeholder="••••••••"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-purple-brand hover:bg-purple-deep disabled:opacity-60"
              >
                {loading ? "Resetting..." : "Update Password"}
              </button>
              <button
                type="button"
                onClick={() => setMode("login")}
                className="w-full text-center text-xs text-charcoal-muted hover:text-charcoal"
              >
                ← Back to Sign In
              </button>
            </form>
          )}

          <p className="text-center text-xs text-charcoal-faint mt-8">
            Secured by De Reality Spec Ltd. · All access is logged.
          </p>
        </div>
      </div>
    </div>
  );
}
