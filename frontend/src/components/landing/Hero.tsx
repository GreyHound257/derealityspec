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
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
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
    <section
      className="relative pt-16 overflow-hidden"
      onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        if (touchStartX === null || slides.length <= 1) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX;
        const delta = endX - touchStartX;
        setTouchStartX(null);
        if (Math.abs(delta) > 40) {
          if (delta < 0) nextSlide();
          else prevSlide();
        }
      }}
    >
      <div className="relative min-h-[540px] sm:min-h-[600px] lg:h-[85vh] bg-[#111827] flex items-center py-12 sm:py-16 lg:py-0 pb-24 sm:pb-28 lg:pb-16">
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
        <div className="absolute inset-0 bg-gradient-to-r from-[#111827]/90 via-[#111827]/65 to-[#111827]/25 sm:to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#111827]/60 via-transparent to-transparent" />

        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full mb-4 sm:mb-6 max-w-full">
                <Shield size={14} className="text-blue-200 flex-shrink-0" />
                <span className="text-[11px] sm:text-xs font-medium text-white/90 tracking-wide uppercase truncate">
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
                <h1 className="font-display text-3xl sm:text-5xl lg:text-7xl text-white leading-[1.1] sm:leading-[1.06] mb-4 sm:mb-6 break-words">
                  {activeSlide?.title || settings.hero_title}
                </h1>

                <p className="text-sm sm:text-lg text-white/85 font-light leading-relaxed mb-7 sm:mb-10 max-w-lg">
                  {activeSlide?.subtitle || settings.hero_subtitle}
                </p>
              </motion.div>
            </AnimatePresence>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:gap-4"
            >
              <a
                href="#estates"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] bg-purple-brand hover:bg-purple-deep text-white text-sm font-medium rounded-md transition-all duration-200 shadow-lg shadow-purple-brand/25 w-full sm:w-auto"
              >
                Explore Estates
                <ArrowRight size={16} />
              </a>
              <a
                href="#about"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] bg-white/10 hover:bg-white/20 backdrop-blur-sm text-white text-sm font-medium rounded-md border border-white/20 transition-all duration-200 w-full sm:w-auto"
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
              className="hidden md:inline-flex absolute left-4 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/40 hover:bg-black/65 text-white border border-white/20 transition-colors"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next slide"
              className="hidden md:inline-flex absolute right-4 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-black/40 hover:bg-black/65 text-white border border-white/20 transition-colors"
            >
              <ChevronRight size={18} />
            </button>
            <div className="absolute bottom-12 sm:bottom-16 lg:bottom-8 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3">
              <button
                type="button"
                onClick={prevSlide}
                aria-label="Previous slide"
                className="md:hidden p-1.5 rounded-full bg-black/40 text-white border border-white/20"
              >
                <ChevronLeft size={14} />
              </button>
              <div className="flex items-center gap-2">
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
              <button
                type="button"
                onClick={nextSlide}
                aria-label="Next slide"
                className="md:hidden p-1.5 rounded-full bg-black/40 text-white border border-white/20"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
