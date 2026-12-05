import { Check } from 'lucide-react';
import { getSerialIdColorOptions, normalizeHexColor } from '../lib/qrLogic';

interface SerialColorPickerProps {
  backgroundColor: string;
  accentColor?: string;
  textColor?: string;
  value?: string;
  onChange: (hex: string) => void;
  label?: string;
  allowInherit?: boolean;
}

export function SerialColorPicker({
  backgroundColor,
  accentColor,
  textColor,
  value,
  onChange,
  label = 'Serial ID Color (Below QR Box)',
  allowInherit = false,
}: SerialColorPickerProps) {
  const options = getSerialIdColorOptions(backgroundColor, accentColor, textColor);
  const activeHex = normalizeHexColor(value) || '';
  const pickerHex = activeHex || options[0]?.hex || '#09090B';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-700">{label}</span>
        <div className="flex items-center gap-2">
          {allowInherit && activeHex && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 underline"
            >
              Preset Default
            </button>
          )}
          <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
            {activeHex || 'Auto'}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((opt) => {
          const isSelected = activeHex === opt.hex || (!activeHex && !allowInherit && options[0]?.hex === opt.hex);
          return (
            <button
              key={opt.hex}
              type="button"
              onClick={() => onChange(opt.hex)}
              title={`${opt.label} (${opt.hex})`}
              aria-label={`Set Serial ID color to ${opt.label}`}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                isSelected
                  ? 'border-amber-600 bg-amber-50/50 text-zinc-950 ring-1 ring-amber-500/40'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
              }`}
            >
              <span
                className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-zinc-300"
                style={{ backgroundColor: opt.hex }}
              >
                {isSelected && (
                  <Check
                    className={`h-2.5 w-2.5 ${
                      opt.hex === '#FFFFFF' || opt.hex === '#E4E4E7' || opt.hex === '#FDE68A' || opt.hex === '#FBBF24'
                        ? 'text-zinc-950'
                        : 'text-white'
                    }`}
                  />
                )}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}

        <label
          title="Pick custom Serial ID color"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-zinc-400 cursor-pointer"
        >
          <input
            type="color"
            aria-label="Custom Serial ID color"
            value={pickerHex}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
          />
          <span>Custom</span>
        </label>
      </div>
    </div>
  );
}
