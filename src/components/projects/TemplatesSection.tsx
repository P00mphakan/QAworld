import { ArrowRight, ChevronDown, ChevronUp, Layers, Sparkles } from 'lucide-react';
import {
  PROJECT_TEMPLATES,
  SLIDE_TYPE_LABELS,
  type TemplateId,
} from '../../../shared/templates.js';

interface TemplatesSectionProps {
  creatingTemplateId: TemplateId | null;
  onUseTemplate: (templateId: TemplateId) => void;
  showHeader?: boolean;
  onViewAll?: () => void;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function TemplatesSection({
  creatingTemplateId,
  onUseTemplate,
  showHeader = true,
  onViewAll,
  collapsible = false,
  collapsed = false,
  onToggleCollapse,
}: TemplatesSectionProps) {
  return (
    <section aria-label="สร้างจากเทมเพลต" className="space-y-3">
      {showHeader && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {collapsible && onToggleCollapse ? (
            <button
              type="button"
              aria-expanded={!collapsed}
              onClick={onToggleCollapse}
              className="flex items-center gap-2 text-left cursor-pointer group"
            >
              <Sparkles className="w-4 h-4 text-[var(--ml-primary)] shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold text-[var(--ml-ink)] group-hover:text-[var(--ml-primary)] transition-colors">
                สร้างจากเทมเพลต · Start from Template ({PROJECT_TEMPLATES.length})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[var(--ml-divider)] bg-white text-[11px] font-semibold text-[var(--ml-ink-2)] group-hover:border-[var(--ml-primary)] group-hover:text-[var(--ml-primary)] transition-colors">
                {collapsed ? (
                  <>
                    <span>ขยาย</span>
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span>ย่อ</span>
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </>
                )}
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--ml-primary)]" aria-hidden="true" />
              <h2 className="m-0 text-sm font-bold text-[var(--ml-ink)]">
                สร้างจากเทมเพลต · Start from Template ({PROJECT_TEMPLATES.length})
              </h2>
            </div>
          )}
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-xs font-semibold text-[var(--ml-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>ดูเทมเพลตทั้งหมด</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {(!collapsible || !collapsed) && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {PROJECT_TEMPLATES.map((tpl) => {
          const isBusy = creatingTemplateId === tpl.id;
          return (
            <article
              key={tpl.id}
              className="group rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] hover:border-[var(--ml-primary)] hover:shadow-[var(--shadow-2)] transition-all p-4 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${tpl.accentBg} ${tpl.accentText}`}
                  >
                    {tpl.category}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--ml-muted)] tabular-nums">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    {tpl.slideTypes.length} สไลด์
                  </span>
                </div>

                <div>
                  <h3 className="m-0 text-sm font-bold text-[var(--ml-ink)] group-hover:text-[var(--ml-primary)] transition-colors">
                    {tpl.title}
                  </h3>
                  <p className="m-0 mt-1 text-xs text-[var(--ml-muted)] leading-relaxed">
                    {tpl.subtitle}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {tpl.slideTypes.map((st, idx) => (
                    <span
                      key={`${tpl.id}-${st}-${idx}`}
                      className="px-2 py-0.5 rounded-md bg-[var(--ml-workspace)] text-[var(--ml-ink-2)] text-[11px] font-medium"
                    >
                      {SLIDE_TYPE_LABELS[st]}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={creatingTemplateId !== null}
                onClick={() => onUseTemplate(tpl.id)}
                className="w-full h-9 px-3.5 rounded-full bg-[var(--ml-primary-soft)] hover:bg-[var(--ml-primary)] text-[var(--ml-primary)] hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>{isBusy ? 'กำลังสร้างโปรเจกต์…' : 'ใช้เทมเพลตนี้'}</span>
                {!isBusy && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
            </article>
          );
        })}
      </div>
      )}
    </section>
  );
}
