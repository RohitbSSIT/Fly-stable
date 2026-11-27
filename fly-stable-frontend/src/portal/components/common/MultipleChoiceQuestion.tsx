import { useId } from 'react';
import { Eraser } from 'lucide-react';
import { cn } from '../../lib/utils';

interface MultipleChoiceQuestionProps {
  question: { question_text: string; options: { id: string; label: string; option_text: string }[] };
  position: number;
  total: number;
  selected: string | null;
  disabled?: boolean;
  onAnswer: (optionId: string | null) => void;
}

export default function MultipleChoiceQuestion({ question, position, total, selected, disabled, onAnswer }: MultipleChoiceQuestionProps) {
  const groupId = useId();

  return (
    <>
      <div className="mb-6 text-[10px] font-black uppercase tracking-widest text-slate-400">
        Question {position} of {total}
      </div>
      <h2 className="mb-12 break-words font-display text-3xl font-medium leading-[1.2] tracking-tighter text-slate-900 md:text-4xl">
        {question.question_text}
      </h2>
      <fieldset disabled={disabled} className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="sr-only">Answer options</legend>
        {question.options.map((option) => {
          const isSelected = selected === option.id;
          return (
            <label
              key={option.id}
              className={cn(
                'relative flex min-w-0 cursor-pointer items-center gap-5 rounded-[2rem] border-2 p-6 text-left transition-all has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-blue-500/40 has-[:disabled]:cursor-default',
                isSelected ? 'border-fly-blue bg-blue-50/50 shadow-xl shadow-blue-500/5' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
              )}
            >
              <input
                type="radio"
                name={groupId}
                value={option.id}
                checked={isSelected}
                onChange={() => onAnswer(option.id)}
                className="sr-only"
              />
              <span className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xs font-black',
                isSelected ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-slate-50 text-slate-500'
              )}>{option.label}</span>
              <span className={cn('min-w-0 break-words text-lg font-bold tracking-tight', isSelected ? 'text-slate-900' : 'text-slate-600')}>
                {option.option_text}
              </span>
            </label>
          );
        })}
      </fieldset>
      {selected !== null && (
        <button
          type="button"
          onClick={() => onAnswer(null)}
          disabled={disabled}
          className="mt-6 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-slate-900 disabled:opacity-50"
        >
          <Eraser className="h-4 w-4" aria-hidden /> Clear answer
        </button>
      )}
    </>
  );
}
