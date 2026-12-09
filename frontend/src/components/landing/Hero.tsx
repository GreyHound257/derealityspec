"use client";
import { useEffect, useState } from "react";
import { motion } from 'framer-motion';
import { ArrowRight, Shield } from 'lucide-react';
import { useCms } from './CmsProvider';

export default function Hero() {
  const { settings } = useCms();
  const slides =
    Array.isArray(settings.sliders_json) && settings.sliders_json.length > 0
      ? settings.sliders_json
      : [
          {
            title: settings.hero_title,
            subtitle: settings.hero_subtitle,
            image_url: "/images/hero-estate.jpg",
          },
        ];
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (slides.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => clearInterval(id);
  }, [slides.length]);

  const activeSlide = slides[slideIdx % slides.length] || slides[0];

  return (
    <section className="relative pt-16 overflow-hidden">
      <div className="relative h-[85vh] min-h-[600px]">
        <img
          src={activeSlide?.image_url || "/images/hero-estate.jpg"}
          alt={activeSlide?.title || "Premium Land Estate"}
          className="absolute inset-0 w-full h-full object-cover transition-opacity duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#111827]/85 via-[#111827]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/45 via-transparent to-transparent" />

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 h-full flex items-center">
          <div className="max-w-2xl">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.2 }}
            >
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full mb-6">
                <Shield size={14} className="text-blue-200" />
                <span className="text-xs font-medium text-white/90 tracking-wide uppercase">
                  {settings.tagline}
                </span>
              </div>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.35 }}
              className="font-display text-5xl sm:text-6xl lg:text-7xl text-white leading-[1.05] mb-6"
            >
              {activeSlide?.title || settings.hero_title}
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.5 }}
              className="text-lg text-white/80 font-light leading-relaxed mb-10 max-w-lg"
            >
              {activeSlide?.subtitle || settings.hero_subtitle}
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.65 }}
              className="flex flex-wrap gap-4"
            >
              <a
                href="#estates"
                className="inline-flex items-center gap-2 px-6 py-3 bg-purple-brand hover:bg-purple-deep text-white text-sm font-medium rounded-md transition-all duration-200 shadow-lg shadow-purple-brand/25"
              >
                Explore Estates
                <ArrowRight size={16} />
              </a>
              <a
                href="#about"
                className="inline-flex items-center gap-2 px-6 py-3 bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white text-sm font-medium rounded-md border border-white/20 transition-all duration-200"
              >
                Learn More
              </a>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
