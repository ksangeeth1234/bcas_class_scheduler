import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Search, X } from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: string;
  accentHex?: string;
  group?: string;
  disabled?: boolean;
}

interface SearchableComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  addNewLabel?: string;
  onAddNew?: (query: string) => void;
  required?: boolean;
  allowClear?: boolean;
}

export function SearchableCombobox({
  options,
  value,
  onChange,
  placeholder = 'Search or select...',
  emptyText = 'No matches found.',
  addNewLabel,
  onAddNew,
  allowClear = true,
}: SearchableComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value]
  );

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) =>
      `${o.label} ${o.sublabel ?? ''} ${o.meta ?? ''} ${o.group ?? ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [options, query]);

  const grouped = useMemo(() => {
    const hasGroups = filtered.some((o) => o.group);
    if (!hasGroups) return [{ group: '', items: filtered }];
    const map = new Map<string, ComboboxOption[]>();
    for (const item of filtered) {
      const g = item.group ?? 'Other';
      const arr = map.get(g) ?? [];
      arr.push(item);
      map.set(g, arr);
    }
    return Array.from(map.entries()).map(([group, items]) => ({ group, items }));
  }, [filtered]);

  const handleOpen = () => {
    setOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  const handleSelect = (opt: ComboboxOption) => {
    onChange(opt.value);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={handleOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpen();
          }
        }}
        className={`w-full min-h-[40px] px-3 py-2 text-sm border rounded-lg bg-white flex items-center justify-between gap-2 cursor-pointer transition-colors ${
          open ? 'border-[#1e3a5f] ring-1 ring-[#1e3a5f]' : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-2">
          {selected?.accentHex && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: selected.accentHex }}
              aria-hidden="true"
            />
          )}
          {selected ? (
            <div className="min-w-0 truncate">
              <span className="font-medium text-slate-900">{selected.label}</span>
              {selected.meta && (
                <span className="text-xs text-slate-500 ml-1.5">{selected.meta}</span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 truncate">{placeholder}</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {allowClear && selected && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700"
              aria-label="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown className="w-4 h-4 text-slate-400" />
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type name, code, or department..."
              className="w-full text-xs bg-transparent outline-none text-slate-900 placeholder:text-slate-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-4 py-4 text-center text-xs text-slate-500">
                {emptyText}
              </div>
            ) : (
              grouped.map((section) => (
                <div key={section.group || 'all'}>
                  {section.group && (
                    <div className="px-3 py-1.5 text-[11px] font-bold text-slate-500 bg-slate-50 sticky top-0 border-y border-slate-100">
                      {section.group}
                    </div>
                  )}
                  {section.items.map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelect(opt)}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                          isSelected
                            ? 'bg-sky-50 text-[#1e3a5f]'
                            : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          {opt.accentHex && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: opt.accentHex }}
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{opt.label}</div>
                            {opt.sublabel && (
                              <div className="text-[11px] text-slate-500 truncate">
                                {opt.sublabel}
                              </div>
                            )}
                          </div>
                        </div>
                        {opt.meta && (
                          <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                            {opt.meta}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          {onAddNew && addNewLabel && (
            <div className="p-2 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  const currentQ = query.trim();
                  setOpen(false);
                  setQuery('');
                  onAddNew(currentQ);
                }}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1e3a5f] bg-white border border-slate-200 rounded-lg hover:bg-sky-50 hover:border-[#1e3a5f] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {query.trim()
                    ? `${addNewLabel}: "${query.trim()}"`
                    : `${addNewLabel}`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
