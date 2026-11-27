import type { ComponentType, ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';

export interface PolicySection {
  id: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
  body: ReactNode;
}

/** Shared layout for the Privacy and Security pages: title, section index and the sections. */
export default function PolicyPage({
  eyebrow,
  title,
  intro,
  updated,
  sections,
}: {
  eyebrow: string;
  title: string;
  intro: ReactNode;
  updated: string;
  sections: PolicySection[];
}) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] py-16 sm:py-24 px-4 sm:px-6 text-slate-900">
      <div className="max-w-6xl mx-auto">
        <a
          href="/"
          className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-fly-blue transition-colors mb-6 group"
        >
          <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" aria-hidden /> Home
        </a>
        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-fly-gold mb-3">{eyebrow}</p>
        <h1 className="text-4xl sm:text-6xl font-display font-black tracking-tighter text-slate-900 mb-6">{title}</h1>
        <div className="max-w-3xl text-slate-600 leading-relaxed space-y-3">{intro}</div>
        <p className="text-xs font-bold text-slate-400 mt-4">Last updated {updated}</p>

        <div className="grid lg:grid-cols-[16rem_1fr] gap-10 lg:gap-16 mt-12">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 self-start">
            <ol className="space-y-1">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="flex items-center gap-3 py-2 px-3 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-white transition-colors"
                  >
                    <section.icon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
                    {index + 1}. {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="space-y-10 min-w-0">
            {sections.map((section, index) => (
              <section key={section.id} id={section.id} className="scroll-mt-24 bg-white border border-slate-200/80 rounded-3xl p-6 sm:p-10 shadow-sm">
                <h2 className="flex items-center gap-3 text-xl sm:text-2xl font-display font-black tracking-tight text-slate-900 mb-5">
                  <span className="w-9 h-9 rounded-xl bg-fly-gold/10 text-fly-gold flex items-center justify-center shrink-0">
                    <section.icon className="w-4 h-4" aria-hidden />
                  </span>
                  {index + 1}. {section.title}
                </h2>
                <div className="policy-body text-sm sm:text-[15px] text-slate-600 leading-relaxed space-y-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_strong]:text-slate-900">
                  {section.body}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
