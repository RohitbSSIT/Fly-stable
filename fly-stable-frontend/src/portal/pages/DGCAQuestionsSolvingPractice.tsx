import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { m } from 'motion/react';
import { CheckCircle2, XCircle, RefreshCcw, Shield, ArrowRight, Timer, Target, ArrowLeft, Calculator } from 'lucide-react';
import { practiceApi, studyApi, type PracticeFeedback, type PracticeQuestion } from '@/lib/api';
import { useApi } from '../hooks/useApi';
import { PageError, PageLoading } from '../components/common/PageState';
import { chapterCount, getSubjectIcon, isNavigationSubject, toSubjects, type Book, type Subject } from '../types/curriculum';
import { playHapticFeedback } from '../lib/audio';

const CX3Widget = lazy(() => import('../components/calculator/cx3/CX3Widget').then((m) => ({ default: m.CX3Widget })));

/** What a practice session draws from: one chapter, or the questions placed directly in a book. */
type PracticeTarget = { kind: 'chapter' | 'book'; id: string; title: string };

const PHASE_SIZE = 20;
const SESSION_SIZE = 100;
const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold focus-visible:ring-offset-2';

// Used as an effect, so it must return nothing: window.scrollTo returns a Promise in current browsers,
// and React would call that Promise as the effect's cleanup and crash the page.
const scrollTop = () => {
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
};

export default function DGCAQuestionsSolvingPractice() {
  const location = useLocation();
  const curriculum = useApi(studyApi.curriculum);
  const subjects = useMemo(() => toSubjects(curriculum.data ?? []), [curriculum.data]);
  if (curriculum.loading) return <PageLoading label="Loading practice domains..." />;
  if (curriculum.error) return <PageError error={curriculum.error} onRetry={curriculum.reload} />;

  const subjectId = new URLSearchParams(location.search).get('subject');
  const initialSubject = subjects.find((item) => item.id === subjectId) ?? null;
  return <PracticeCatalog key={location.key} subjects={subjects} initialSubject={initialSubject} />;
}

function PracticeCatalog({ subjects, initialSubject }: { subjects: Subject[]; initialSubject: Subject | null }) {
  const [subject, setSubject] = useState(initialSubject);
  const [book, setBook] = useState<Book | null>(null);
  const [chapter, setChapter] = useState<PracticeTarget | null>(null);

  useEffect(scrollTop, [subject, book, chapter]);

  const chooseSubject = (item: Subject | null) => {
    setSubject(item);
    setBook(null);
    setChapter(null);
  };

  if (subject && chapter) {
    return <PracticeSession subject={subject} target={chapter} onExit={() => setChapter(null)} />;
  }

  if (!subject) {
    return (
      <div className="p-6 md:p-12 lg:p-24 flex items-center justify-center min-h-screen bg-slate-50">
        <div className="max-w-5xl w-full">
          <h1 className="text-4xl lg:text-6xl font-display font-black text-slate-900 tracking-tighter mb-12">Select Practice Domain</h1>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {subjects.map((item) => {
              const SubjectIcon = getSubjectIcon(item.code);
              const modules = item.books.reduce((total, b) => total + b.chapters.length, 0);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => chooseSubject(item)}
                  className={`bg-white border border-slate-200/80 hover:border-fly-gold/30 rounded-[2.5rem] p-8 hover:-translate-y-1 hover:scale-[1.02] text-left group flex flex-col justify-between shadow-sm hover:shadow-xl hover:shadow-slate-200/30 transition-all duration-300 w-full h-[260px] shrink-0 cursor-pointer ${focusRing}`}
                >
                  <div>
                    <SubjectIcon className="w-12 h-12 text-slate-800 group-hover:text-fly-gold mb-4 transition-transform duration-500 group-hover:scale-105" />
                    <h2 className="text-xl md:text-2xl font-bold text-slate-900 group-hover:text-fly-gold tracking-tight mb-2 transition-colors duration-300">
                      {item.name}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <span className="text-slate-500">
                      {item.books.length} {item.books.length === 1 ? 'Book' : 'Books'} · {chapterCount(modules)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const SubjectIcon = getSubjectIcon(subject.code);
  const cardClass = `bg-white border border-slate-200/80 hover:border-fly-gold/30 rounded-[2.5rem] p-8 hover:-translate-y-1 hover:scale-[1.02] text-left group flex flex-col justify-between shadow-sm hover:shadow-xl hover:shadow-slate-200/30 transition-all duration-300 w-full h-[260px] shrink-0 cursor-pointer ${focusRing}`;
  return (
    <div className="p-6 md:p-12 lg:p-24 flex flex-col justify-start min-h-screen bg-slate-50">
      <div className={`${book ? 'max-w-4xl' : 'max-w-5xl'} w-full mx-auto`}>
        <button
          type="button"
          onClick={() => (book ? setBook(null) : chooseSubject(null))}
          className={`flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors group mb-8 rounded-lg ${focusRing}`}
        >
          <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center group-hover:bg-slate-100 transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </div>
          <span className="text-[10px] font-black uppercase tracking-widest">{book ? 'Back to Books' : 'Back to Subjects'}</span>
        </button>

        <div className="mb-12 md:mb-16">
          <div className="flex items-center gap-2 text-fly-gold font-black uppercase tracking-[0.2em] text-[10px] mb-4">
            <SubjectIcon className="w-4 h-4" /> {book ? subject.name : 'Choose a Book'}
          </div>
          <h1 className="text-4xl lg:text-7xl font-display font-black text-slate-900 tracking-tighter leading-none break-words">
            {book ? book.title : subject.name}
          </h1>
        </div>

        {isNavigationSubject(subject) && (
          <div className="mb-10 p-6 rounded-[2.5rem] bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-2 border-amber-500/40 shadow-xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Calculator className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-black text-amber-400 uppercase tracking-wide">CX-3 Flight Computer Available</h4>
              <p className="text-xs text-slate-400 font-medium mt-0.5">Open the Virtual Flight Computer while you practise navigation questions.</p>
            </div>
          </div>
        )}

        {!book ? (
          subject.books.length > 0 ? (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {subject.books.map((item) => (
                <button key={item.id} type="button" onClick={() => setBook(item)} className={cardClass}>
                  <div>
                    <SubjectIcon className="w-12 h-12 text-slate-800 group-hover:text-fly-gold mb-4 transition-transform duration-500 group-hover:scale-105" />
                    <h2 className="text-xl md:text-2xl font-bold text-slate-900 group-hover:text-fly-gold tracking-tight mb-2 transition-colors duration-300">
                      {item.title}
                    </h2>
                  </div>
                  <div className="text-sm font-semibold text-slate-500">
                    {[...(item.directPracticeQuestions ? ['Book questions'] : []), chapterCount(item.chapters.length)].join(' · ')}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-20 text-center text-slate-400 text-sm">Books for this subject have not been published yet.</p>
          )
        ) : book.groups.length === 0 && !book.directPracticeQuestions ? (
          <p className="py-20 text-center text-slate-400 text-sm">Chapters and questions for this book have not been published yet.</p>
        ) : (
          <>
          {/* Questions placed directly in the book: no chapter to pick first. */}
          {book.directPracticeQuestions > 0 && (
            <section className="mb-12" aria-label="Book questions">
              <button
                type="button"
                onClick={() => setChapter({ kind: 'book', id: book.id, title: book.title })}
                className={`w-full text-left group bg-white border border-slate-200 hover:border-fly-gold/30 hover:shadow-xl hover:shadow-slate-200/30 p-6 rounded-[2.5rem] flex items-center justify-between transition-all cursor-pointer shadow-sm ${focusRing}`}
              >
                <div className="flex items-center gap-6 min-w-0">
                  <div className="w-14 h-14 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-slate-900 group-hover:text-white transition-all duration-300 shrink-0">
                    <Target className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xl font-black text-slate-800 group-hover:text-slate-900 tracking-tight break-words">Book questions</h3>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1">
                      {book.directPracticeQuestions} {book.directPracticeQuestions === 1 ? 'question' : 'questions'} on the whole book
                    </p>
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl text-slate-400 group-hover:bg-slate-900 group-hover:text-white transition-all shrink-0">
                  <ArrowRight className="w-5 h-5" />
                </div>
              </button>
            </section>
          )}
          {book.groups.map((group) => (
            <section key={group.id ?? 'book'} className="mb-12" aria-label={group.title ?? undefined}>
              {group.title && (
                <div className="flex items-center justify-between px-4 mb-4">
                  <span className="text-xs font-black uppercase tracking-widest text-fly-gold">{group.title}</span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{group.chapters.length} Units</span>
                </div>
              )}
              <div className="space-y-4">
                {group.chapters.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setChapter({ kind: 'chapter', id: item.id, title: item.title })}
                    className={`w-full text-left group bg-white border border-slate-200 hover:border-fly-gold/30 hover:shadow-xl hover:shadow-slate-200/30 p-6 rounded-[2.5rem] flex items-center justify-between transition-all cursor-pointer shadow-sm ${focusRing}`}
                  >
                    <div className="flex items-center gap-6 min-w-0">
                      <div className="w-14 h-14 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-slate-900 group-hover:text-white transition-all duration-300 shrink-0">
                        <Target className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xl font-black text-slate-800 group-hover:text-slate-900 tracking-tight break-words">{item.title}</h3>
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-2xl text-slate-400 group-hover:bg-slate-900 group-hover:text-white transition-all shrink-0">
                      <ArrowRight className="w-5 h-5" />
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ))}
          </>
        )}
      </div>
      <Suspense fallback={null}>
        <CX3Widget isAirNavigation={isNavigationSubject(subject)} />
      </Suspense>
    </div>
  );
}

function PracticeSession({ subject, target, onExit }: { subject: Subject; target: PracticeTarget; onExit: () => void }) {
  const [round, setRound] = useState(0);
  const questions = useApi(
    () => (target.kind === 'book' ? practiceApi.bookQuestions(target.id, SESSION_SIZE) : practiceApi.questions(target.id, SESSION_SIZE)),
    [target.kind, target.id, round]
  );
  const unit = target.kind === 'book' ? 'book' : 'chapter';
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, PracticeFeedback>>({});
  const [checking, setChecking] = useState<Record<string, boolean>>({});
  const [checkErrors, setCheckErrors] = useState<Record<string, string>>({});
  // Questions with an answer on its way: a second click cannot send it twice.
  const pending = useRef(new Set<string>());
  // Bumped by "Practise Again": answers still on their way from the previous round are ignored.
  const session = useRef(0);
  const [showSummary, setShowSummary] = useState(false);
  const isNav = isNavigationSubject(subject);

  useEffect(scrollTop, [phaseIdx, showSummary]);

  const restart = () => {
    setPhaseIdx(0);
    setSelected({});
    setFeedback({});
    setChecking({});
    setCheckErrors({});
    pending.current.clear();
    session.current += 1;
    setShowSummary(false);
    setRound((r) => r + 1);
  };

  const confirm = async (question: PracticeQuestion) => {
    const optionId = selected[question.id];
    if (!optionId || feedback[question.id] || pending.current.has(question.id)) return;
    const round = session.current;
    pending.current.add(question.id);
    setChecking((prev) => ({ ...prev, [question.id]: true }));
    setCheckErrors((prev) => ({ ...prev, [question.id]: '' }));
    try {
      const result = await practiceApi.answer(question.id, optionId);
      if (round === session.current) setFeedback((prev) => ({ ...prev, [question.id]: result }));
    } catch (err) {
      if (round === session.current) setCheckErrors((prev) => ({ ...prev, [question.id]: (err as Error).message }));
    } finally {
      if (round === session.current) {
        pending.current.delete(question.id);
        setChecking((prev) => ({ ...prev, [question.id]: false }));
      }
    }
  };

  if (questions.loading) return <PageLoading label="Loading questions..." />;
  if (questions.error) return <PageError error={questions.error} onRetry={questions.reload} />;
  const list = questions.data ?? [];
  const answered = Object.values(feedback);
  const score = answered.filter((f) => f.is_correct).length;

  const backButton = (
    <button
      type="button"
      onClick={onExit}
      className={`group inline-flex items-center gap-3 px-5 py-2.5 bg-slate-900 text-slate-200 hover:text-white border border-slate-800 hover:border-fly-gold/70 rounded-2xl shadow-lg transition-all mb-10 cursor-pointer ${focusRing}`}
    >
      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
      <span className="text-[11px] font-display font-black uppercase tracking-[0.2em] group-hover:text-fly-gold">{target.kind === 'book' ? 'Back to Book' : 'Back to Chapters'}</span>
    </button>
  );

  if (list.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 md:p-12">
        <div className="max-w-3xl mx-auto">
          {backButton}
          {/* MCQ Practice is free for every student: an empty list only means no questions yet. */}
          <div className="text-center py-24">
            <Shield className="w-10 h-10 text-slate-300 mx-auto mb-6" />
            <h2 className="text-2xl font-black text-slate-900 mb-2">No Questions Yet</h2>
            <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Questions for this {unit} are coming soon</p>
          </div>
        </div>
      </div>
    );
  }

  if (showSummary) {
    const percentage = answered.length ? Math.round((score / answered.length) * 100) : 0;
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <m.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-white border border-slate-200 rounded-[4rem] p-12 md:p-20 shadow-2xl text-center w-full max-w-4xl relative overflow-hidden"
        >
          <div className="absolute top-0 inset-x-0 h-2 bg-fly-gold" />
          <Shield className="w-12 h-12 text-fly-gold mx-auto mb-10" />
          <h2 className="text-5xl font-display font-black text-slate-900 tracking-tighter mb-4">Mission Complete.</h2>
          <p className="text-slate-400 font-bold uppercase tracking-[0.3em] text-[10px] mb-12">{target.title} Assessment</p>
          <div className="flex flex-col md:flex-row justify-center gap-12 mb-16">
            <div>
              <div className="text-6xl font-display font-black text-slate-900 tracking-tighter mb-2">
                {score}/{answered.length}
              </div>
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Correct Answers</div>
            </div>
            <div>
              <div className="text-6xl font-display font-black text-fly-gold tracking-tighter mb-2">{percentage}%</div>
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Accuracy</div>
            </div>
          </div>
          <p className="text-slate-700 font-bold mb-14 max-w-sm mx-auto leading-relaxed text-lg">
            {percentage >= 80
              ? `Operational excellence confirmed. Your baseline for this ${unit} is mission-ready.`
              : `Course refinement recommended. Revisit this ${unit}'s notes and practise again.`}
          </p>
          <div className="flex flex-col sm:flex-row gap-6 justify-center">
            <button
              type="button"
              onClick={restart}
              className={`bg-slate-900 text-white px-12 py-5 rounded-2xl font-black uppercase tracking-widest text-[11px] hover:bg-fly-gold transition-all flex items-center justify-center gap-3 ${focusRing}`}
            >
              <RefreshCcw className="w-4 h-4" /> Practise Again
            </button>
            <button
              type="button"
              onClick={onExit}
              className={`bg-white text-slate-900 border-2 border-slate-100 px-12 py-5 rounded-2xl font-black uppercase tracking-widest text-[11px] hover:border-fly-gold transition-all ${focusRing}`}
            >
              Back to Modules
            </button>
          </div>
        </m.div>
      </div>
    );
  }

  const phaseQuestions = list.slice(phaseIdx * PHASE_SIZE, (phaseIdx + 1) * PHASE_SIZE);
  const totalPhases = Math.ceil(list.length / PHASE_SIZE);
  const isLastPhase = phaseIdx === totalPhases - 1;

  return (
    <div className="min-h-screen bg-slate-50 py-12 md:py-24 px-6 md:px-12">
      <div className="max-w-[1050px] mx-auto w-full">
        {backButton}
        <div className="flex flex-col md:flex-row items-baseline justify-between gap-6 mb-16">
          <div>
            <div className="inline-flex items-center gap-2 text-fly-gold font-black uppercase tracking-[0.2em] text-[10px] mb-4">
              <Target className="w-3.5 h-3.5" /> Phase {phaseIdx + 1} of {totalPhases} • Questions {phaseIdx * PHASE_SIZE + 1}–
              {Math.min((phaseIdx + 1) * PHASE_SIZE, list.length)} of {list.length}
            </div>
            <h1 className="text-4xl lg:text-6xl font-display font-black text-slate-900 tracking-tighter leading-[0.9]">{target.title}</h1>
          </div>
          <div className="bg-slate-900 text-white px-6 py-3 rounded-2xl flex items-center gap-3 shadow-xl">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#00F3FF]">Score</span>
            <span className="text-xl font-black text-white">
              {score} / {answered.length}
            </span>
          </div>
        </div>

        <div className="space-y-12">
          {phaseQuestions.map((question, relativeIdx) => {
            const result = feedback[question.id];
            const choice = selected[question.id];
            const checkError = checkErrors[question.id];
            const locked = Boolean(result) || Boolean(checking[question.id]);
            const correctOption = result ? question.options.find((o) => o.id === result.correct_option_id) : undefined;
            return (
              <div key={question.id} className="bg-white border border-slate-200 rounded-[3rem] p-10 md:p-16 shadow-2xl shadow-slate-200/50">
                <div className="flex items-center justify-between mb-6">
                  <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest bg-slate-50 border border-slate-100 px-4 py-2 rounded-full">
                    Objective {phaseIdx * PHASE_SIZE + relativeIdx + 1}
                  </span>
                  {result && (
                    <span
                      className={`text-[10px] font-black uppercase tracking-widest px-4 py-2 rounded-full border ${
                        result.is_correct ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-red-50 border-red-100 text-red-700'
                      }`}
                    >
                      {result.is_correct ? 'Correct' : 'Incorrect'}
                    </span>
                  )}
                </div>
                <h3 className="text-2xl md:text-3xl font-display font-black text-slate-800 mb-10 leading-tight tracking-tight">
                  {question.question_text}
                </h3>
                <div className="space-y-4" role="radiogroup" aria-label={`Answer options for objective ${phaseIdx * PHASE_SIZE + relativeIdx + 1}`}>
                  {question.options.map((option) => {
                    const isSelected = choice === option.id;
                    const isCorrect = result?.correct_option_id === option.id;
                    const isWrong = Boolean(result) && isSelected && !result.is_correct;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={`Option ${option.option_key}: ${option.option_text}`}
                        disabled={locked}
                        onClick={() => {
                          setSelected((prev) => ({ ...prev, [question.id]: option.id }));
                          playHapticFeedback();
                        }}
                        className={`w-full text-left p-6 rounded-[2rem] border-2 transition-all duration-300 flex items-center justify-between group ${focusRing} ${
                          isCorrect
                            ? 'border-emerald-500 bg-emerald-50'
                            : isWrong
                              ? 'border-red-500 bg-red-50'
                              : isSelected
                                ? 'border-fly-gold bg-fly-gold/5'
                                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-6">
                          <div
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-sm border ${
                              isCorrect ? 'bg-emerald-500 text-white border-emerald-500' : isSelected ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 border-slate-200 text-slate-500'
                            }`}
                          >
                            {option.option_key}
                          </div>
                          <span className="text-lg font-bold tracking-tight text-slate-700">{option.option_text}</span>
                        </div>
                        {isCorrect && <CheckCircle2 className="w-6 h-6 text-emerald-500" />}
                        {isWrong && <XCircle className="w-6 h-6 text-red-500" />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-8 pt-6 border-t border-slate-50">
                  {result ? (
                    <div
                      className={`p-6 rounded-[2.5rem] border ${result.is_correct ? 'bg-emerald-50/50 border-emerald-100' : 'bg-red-50/50 border-red-100'}`}
                    >
                      <h4 role="status" className={`text-lg font-bold mb-1 tracking-tight ${result.is_correct ? 'text-emerald-900' : 'text-red-900'}`}>
                        {result.is_correct ? 'Correct! Well done.' : 'Incorrect.'}
                      </h4>
                      {!result.is_correct && correctOption && (
                        <p className="text-slate-900 text-sm font-bold mb-2">
                          Correct answer: Option {correctOption.option_key} · {correctOption.option_text}
                        </p>
                      )}
                      <p className="text-slate-700 text-sm leading-relaxed">
                        {result.explanation || (result.is_correct ? 'Knowledge verified.' : 'Review this topic in the Library.')}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                      <div className="flex items-center gap-3 text-slate-400 font-bold uppercase tracking-widest text-[9px]">
                        <Timer className="w-3.5 h-3.5" /> {choice ? 'Confirm your answer to check it.' : 'Select an option, then confirm.'}
                      </div>
                      <button
                        type="button"
                        onClick={() => confirm(question)}
                        disabled={!choice || checking[question.id]}
                        className={`w-full md:w-auto bg-slate-900 text-white px-10 py-4 rounded-[2rem] font-bold uppercase tracking-widest text-[10px] hover:bg-fly-gold disabled:opacity-20 transition-all ${focusRing}`}
                      >
                        {checking[question.id] ? 'Checking...' : 'Confirm'}
                      </button>
                    </div>
                  )}
                </div>
                {checkError && !result && (
                  <p role="alert" className="mt-4 text-sm font-semibold text-red-600 whitespace-pre-line">
                    {checkError}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-16 pt-10 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="text-sm font-bold text-slate-500">
            Answered {answered.length} of {list.length} questions
          </div>
          <div className="flex items-center gap-3">
            {phaseIdx > 0 && (
              <button
                type="button"
                onClick={() => setPhaseIdx((p) => p - 1)}
                className="bg-white border border-slate-300 text-slate-700 px-6 py-3 rounded-2xl font-bold uppercase tracking-widest text-[10px] hover:bg-slate-50"
              >
                Previous
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLastPhase ? setShowSummary(true) : setPhaseIdx((p) => p + 1))}
              className="bg-slate-900 text-white px-6 py-3 rounded-2xl font-bold uppercase tracking-widest text-[10px] hover:bg-fly-gold"
            >
              {isLastPhase ? 'Finish' : 'Next'}
            </button>
          </div>
        </div>
      </div>
      <Suspense fallback={null}>
        <CX3Widget isAirNavigation={isNav} />
      </Suspense>
    </div>
  );
}
