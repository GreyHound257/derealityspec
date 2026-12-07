"use client";
import { motion } from 'framer-motion';
import { MapPin, Layers, BarChart3, Users } from 'lucide-react';
import { useCms } from './CmsProvider';

export default function MetricsStrip() {
  const { estates } = useCms();

  const totalSqm = estates.reduce((acc, e) => acc + (e.total_land_size_sqm || 0), 0);
  const totalPlots = estates.reduce((acc, e) => acc + (e.total_plots || 0), 0);
  const availablePlots = estates.reduce((acc, e) => acc + (e.available_plots || 0), 0);

  const metrics = [
    {
      icon: BarChart3,
      label: 'Total Land Bank Area',
      value: totalSqm > 0 ? totalSqm.toLocaleString() : '160,000',
      unit: 'SQM',
      color: 'text-purple-brand',
    },
    {
      icon: MapPin,
      label: 'Featured Estates',
      value: estates.length > 0 ? String(estates.length) : '2',
      unit: 'Estates',
      color: 'text-green-stat',
    },
    {
      icon: Layers,
      label: 'Available Inventory',
      value: availablePlots > 0 ? String(availablePlots) : '48',
      unit: 'Plots',
      color: 'text-blue-stat',
    },
    {
      icon: Users,
      label: 'Total Master Plots',
      value: totalPlots > 0 ? String(totalPlots) : '48',
      unit: 'Surveyed',
      color: 'text-amber-stat',
    },
  ];
  return (
    <section className="relative z-20 -mt-16">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="bg-canvas rounded-xl border border-border-light shadow-xl shadow-charcoal/5 p-1"
        >
          <div className="grid grid-cols-2 lg:grid-cols-4">
            {metrics.map((metric, i) => (
              <motion.div
                key={metric.label}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.1 }}
                className={`flex items-center gap-4 p-6 ${
                  i < metrics.length - 1 ? 'lg:border-r border-border-faint' : ''
                } ${i < 2 ? 'border-b lg:border-b-0 border-border-faint' : ''}`}
              >
                <div className={`p-2.5 rounded-lg bg-border-faint ${metric.color}`}>
                  <metric.icon size={20} />
                </div>
                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold text-charcoal tracking-tight">{metric.value}</span>
                    {metric.unit && (
                      <span className="text-xs font-medium text-charcoal-faint uppercase tracking-wider">{metric.unit}</span>
                    )}
                  </div>
                  <p className="text-xs text-charcoal-muted mt-0.5">{metric.label}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
