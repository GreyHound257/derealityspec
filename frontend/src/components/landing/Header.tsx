"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, LogIn } from "lucide-react";
import { useCms } from "./CmsProvider";
import ThemeToggle from "@/components/ThemeToggle";

const navLinks = [
  { label: "Estates", href: "/#estates" },
  { label: "About", href: "/#about" },
  { label: "Investment", href: "/#investment" },
  { label: "Events", href: "/events" },
  { label: "Blog", href: "/blog" },
  { label: "Contact", href: "/#contact" },
];

export default function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { settings } = useCms();

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-canvas/90 backdrop-blur-md border-b border-border-light">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 h-16">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src={settings.logo_url || "/images/logo-mark.png"}
              alt={settings.company_name}
              className="w-8 h-8 object-contain rounded flex-shrink-0"
            />
            <div className="leading-none min-w-0">
              <span className="font-display text-base sm:text-lg tracking-tight text-charcoal block truncate">
                {settings.company_name}
              </span>
            </div>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-8">
            {navLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="text-sm font-medium text-charcoal-muted hover:text-charcoal transition-colors duration-200"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {/* Portal Login, Register & Theme Toggle */}
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/register"
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-purple-brand border border-purple-brand/30 hover:bg-purple-soft rounded-md transition-colors duration-200"
            >
              Invest / Register
            </Link>
            <Link
              href="/portal"
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-purple-brand hover:bg-purple-deep rounded-md transition-colors duration-200 shadow-sm"
            >
              <LogIn size={15} />
              Portal Login
            </Link>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-2 text-charcoal-muted hover:text-charcoal"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="md:hidden border-t border-border-light bg-canvas overflow-hidden"
          >
            <div className="px-4 sm:px-6 py-4 space-y-1">
              {navLinks.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center min-h-[42px] text-sm font-medium text-charcoal-muted hover:text-charcoal px-2 rounded-md hover:bg-canvas-subtle transition-colors"
                >
                  {link.label}
                </Link>
              ))}
              <div className="grid grid-cols-2 gap-2.5 pt-3">
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="sm:hidden inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] text-sm font-medium text-purple-brand border border-purple-brand/30 rounded-md text-center"
                >
                  Invest / Register
                </Link>
                <Link
                  href="/portal"
                  onClick={() => setMobileOpen(false)}
                  className="sm:hidden inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] text-sm font-medium text-white bg-purple-brand hover:bg-purple-deep rounded-md text-center"
                >
                  <LogIn size={15} />
                  Portal Login
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
