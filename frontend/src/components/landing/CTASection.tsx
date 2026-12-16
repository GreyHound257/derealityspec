"use client";
import { motion } from 'framer-motion';
import { ArrowRight, Phone, Mail, MapPin } from 'lucide-react';
import { useCms } from './CmsProvider';

export default function CTASection() {
  const { settings } = useCms();

  return (
    <section id="investment" className="py-14 sm:py-20 lg:py-24 bg-canvas">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="relative overflow-hidden rounded-2xl bg-[#111827] border border-white/10 p-6 sm:p-10 lg:p-16"
        >
          <div className="absolute top-0 right-0 w-80 h-80 bg-purple-brand/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-60 h-60 bg-purple-brand/5 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2 pointer-events-none" />

          <div className="relative z-10 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-400 mb-3 sm:mb-4">Start Investing</p>
            <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl text-white mb-4 sm:mb-5 leading-tight">
              Ready to Secure Your Plot?
            </h2>
            <p className="text-sm sm:text-base text-white/75 font-light leading-relaxed mb-7 sm:mb-8 max-w-lg">
              Speak with our team at {settings.company_name} to explore available plots, review documentation, and begin
              your land banking journey.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:gap-4 mb-8 sm:mb-10">
              <a
                href="/register"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] bg-purple-brand hover:bg-purple-deep text-white text-sm font-medium rounded-md transition-colors duration-200 w-full sm:w-auto"
              >
                Register &amp; Reserve Plot
                <ArrowRight size={16} />
              </a>
              <a
                href="#estates"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] bg-white/10 hover:bg-white/15 text-white text-sm font-medium rounded-md border border-white/15 transition-colors duration-200 w-full sm:w-auto"
              >
                Explore Estates
              </a>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3.5 sm:gap-6 pt-6 border-t border-white/10">
              <div className="flex items-center gap-2 text-white/75 min-w-0">
                <Phone size={14} className="flex-shrink-0" />
                <span className="text-xs sm:text-sm">{settings.contact_phone}</span>
              </div>
              <div className="flex items-center gap-2 text-white/75 min-w-0">
                <Mail size={14} className="flex-shrink-0" />
                <span className="text-xs sm:text-sm break-all">{settings.contact_email}</span>
              </div>
              <div className="flex items-start sm:items-center gap-2 text-white/75 min-w-0">
                <MapPin size={14} className="flex-shrink-0 mt-0.5 sm:mt-0" />
                <span className="text-xs sm:text-sm">{settings.office_address}</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
