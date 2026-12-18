import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { ThemeId } from '../shared/types.ts';
import { pickWordChoices, THEMES } from '../shared/words.ts';
import { DrawingBoard } from './DrawingBoard.tsx';

export function PracticeView() {
  const [theme, setTheme] = useState<ThemeId>('general');
  const [promptWord, setPromptWord] = useState<string>(() => pickWordChoices('general', new Set(), 1)[0]);

  const rollWord = (nextTheme: ThemeId = theme) => {
    const [word] = pickWordChoices(nextTheme, new Set([promptWord]), 1);
    if (word) setPromptWord(word);
  };

  return (
    <main className="max-w-[1040px] mx-auto px-6 py-8 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#263554] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            Pizarra libre
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Practica tus trazos, prueba el bote de relleno o reta tu rapidez con una palabra al azar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Tema de práctica"
            value={theme}
            onChange={(e) => {
              const next = e.target.value as ThemeId;
              setTheme(next);
              rollWord(next);
            }}
            className="h-10 px-3 rounded-lg bg-[#162038] border border-[#263554] text-sm text-slate-200 focus:outline-none focus:border-[#E0432D]"
          >
            {THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <div className="h-10 px-4 rounded-lg bg-[#162038] border border-[#263554] flex items-center gap-3">
            <span className="text-xs text-slate-400">Idea:</span>
            <span className="font-display font-bold text-white capitalize">{promptWord}</span>
            <button
              type="button"
              onClick={() => rollWord()}
              title="Otra palabra"
              aria-label="Otra palabra"
              className="text-slate-400 hover:text-white transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <DrawingBoard canDraw standalone />
    </main>
  );
}
