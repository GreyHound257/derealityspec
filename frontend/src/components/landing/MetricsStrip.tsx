"use client";
import { motion } from 'framer-motion';
import { MapPin, Layers, BarChart3, Users } from 'lucide-react';
import { useCms } from './CmsProvider';

export default function MetricsStrip() {
  const { estates, loaded } = useCms();

  const totalSqm = estates.reduce((acc, e) => acc + (e.total_land_size_sqm || 0), 0);
  const totalPlots = estates.reduce((acc, e) => acc + (e.total_plots || 0), 0);
  const availablePlots = estates.reduce((acc, e) => acc + (e.available_plots || 0), 0);

  const metrics = [
    {
      icon: BarChart3,
      label: 'Total Land Bank Area',
      value: loaded ? totalSqm.toLocaleString() : '—',
      unit: 'SQM',
      color: 'text-purple-brand',
    },
    {
      icon: MapPin,
      label: 'Featured Estates',
      value: loaded ? String(estates.length) : '—',
      unit: 'Estates',
      color: 'text-green-stat',
    },
    {
      icon: Layers,
      label: 'Available Inventory',
      value: loaded ? String(availablePlots) : '—',
      unit: 'Plots',
      color: 'text-blue-stat',
    },
    {
      icon: Users,
      label: 'Total Master Plots',
      value: loaded ? String(totalPlots) : '—',
      unit: 'Surveyed',
      color: 'text-amber-stat',
    },
  ];
  return (
    <section className="relative z-20 -mt-8 sm:-mt-12 lg:-mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="bg-canvas rounded-xl border border-border-light shadow-xl shadow-charcoal/5 p-1"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            {metrics.map((metric, i) => (
              <motion.div
                key={metric.label}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className={`flex items-center gap-3.5 sm:gap-4 p-4 sm:p-6 ${
                  i < metrics.length - 1 ? 'border-b sm:border-b-0 lg:border-r border-border-faint' : ''
                } ${i < 2 ? 'sm:border-b lg:border-b-0 border-border-faint' : ''} ${
                  i % 2 === 0 ? 'sm:border-r lg:border-r border-border-faint' : ''
                }`}
              >
                <div className={`p-2 sm:p-2.5 rounded-lg bg-border-faint flex-shrink-0 ${metric.color}`}>
                  <metric.icon size={18} className="sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="text-xl sm:text-2xl font-semibold text-charcoal tracking-tight">{metric.value}</span>
                    {metric.unit && (
                      <span className="text-[11px] sm:text-xs font-medium text-charcoal-faint uppercase tracking-wider">{metric.unit}</span>
                    )}
                  </div>
                  <p className="text-xs text-charcoal-muted mt-0.5 truncate">{metric.label}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
