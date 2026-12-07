"use client";
import { motion } from 'framer-motion';
import { Construction, ArrowLeft } from 'lucide-react';
import { usePortalContext } from '@/app/(portal)/context';

interface Props {
  title: string;
  description: string;
}

export default function ComingSoon({ title, description }: Props) {
  const { setActiveView } = usePortalContext();

  return (
    <div className="max-w-2xl mx-auto py-16 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="bg-canvas rounded-2xl border border-border-light p-12"
      >
        <div className="w-14 h-14 rounded-2xl bg-purple-soft flex items-center justify-center mx-auto mb-5">
          <Construction size={24} className="text-purple-brand" />
        </div>
        <h2 className="text-xl font-semibold text-charcoal mb-2">{title}</h2>
        <p className="text-sm text-charcoal-muted max-w-sm mx-auto leading-relaxed">{description}</p>
        <div className="mt-6 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-stat/10 text-amber-stat text-xs font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-stat animate-pulse" />
          Planned for Phase 5
        </div>
        <div className="mt-8">
          <button
            onClick={() => setActiveView('dashboard')}
            className="inline-flex items-center gap-2 text-sm text-charcoal-muted hover:text-charcoal transition-colors"
          >
            <ArrowLeft size={14} />
            Back to Overview
          </button>
        </div>
      </motion.div>
    </div>
  );
}
