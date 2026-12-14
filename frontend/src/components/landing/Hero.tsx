"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Shield } from "lucide-react";
import { useCms } from "./CmsProvider";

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
  const intervalSec = Number(settings.slider_interval_seconds ?? 6);
  const activeIdx = slideIdx % slides.length;

  useEffect(() => {
    if (slides.length <= 1 || !intervalSec || intervalSec <= 0) return;
    const id = setTimeout(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, intervalSec * 1000);
    return () => clearTimeout(id);
  }, [slides.length, intervalSec, activeIdx]);

  const activeSlide = slides[activeIdx] || slides[0];
  const prevSlide = () => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length);
  const nextSlide = () => setSlideIdx((prev) => (prev + 1) % slides.length);

  return (
    <section className="relative pt-16 overflow-hidden">
      <div className="relative h-[85vh] min-h-[600px] bg-[#111827]">
        {slides.map((sl, idx) => {
          const isActive = idx === activeIdx;
          return (
            <img
              key={`${sl.image_url}-${idx}`}
              src={sl.image_url || "/images/hero-estate.jpg"}
              alt={sl.title || "Premium Land Estate"}
              aria-hidden={!isActive}
              className={`absolute inset-0 w-full h-full object-cover transition-all duration-1000 ease-in-out will-change-[opacity,transform] ${
                isActive
                  ? "opacity-100 scale-100 z-0"
                  : "opacity-0 scale-105 pointer-events-none z-0"
              }`}
            />
          );
        })}
        <div className="absolute inset-0 bg-gradient-to-r from-[#111827]/85 via-[#111827]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/45 via-transparent to-transparent" />

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8 h-full flex items-center">
          <div className="max-w-2xl">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full mb-6">
                <Shield size={14} className="text-blue-200" />
                <span className="text-xs font-medium text-white/90 tracking-wide uppercase">
                  {settings.tagline}
                </span>
              </div>
            </motion.div>

            <AnimatePresence mode="wait">
              <motion.div
                key={`slide-copy-${activeIdx}-${activeSlide?.title || ""}`}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
              >
                <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl text-white leading-[1.05] mb-6">
                  {activeSlide?.title || settings.hero_title}
                </h1>

                <p className="text-lg text-white/80 font-light leading-relaxed mb-10 max-w-lg">
                  {activeSlide?.subtitle || settings.hero_subtitle}
                </p>
              </motion.div>
            </AnimatePresence>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15 }}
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

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous slide"
              className="absolute left-4 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/40 hover:bg-black/65 text-white border border-white/20 transition-colors"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next slide"
              className="absolute right-4 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/40 hover:bg-black/65 text-white border border-white/20 transition-colors"
            >
              <ChevronRight size={18} />
            </button>
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
              {slides.map((sl, i) => (
                <button
                  key={`${sl.title}-${i}`}
                  type="button"
                  onClick={() => setSlideIdx(i)}
                  aria-label={`Show slide ${i + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    i === slideIdx % slides.length
                      ? "w-7 bg-white"
                      : "w-2 bg-white/45 hover:bg-white/75"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
