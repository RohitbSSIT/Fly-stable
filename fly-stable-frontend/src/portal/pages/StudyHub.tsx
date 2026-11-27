import React, { 
  useState, 
  useMemo, 
  useRef, 
  useEffect, 
  useCallback, 
  memo,
  lazy,
  Suspense
} from 'react';
import { 
  Book, ChevronRight, Menu, ClipboardCheck, 
  ArrowLeft, Check, Clock, Loader2
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useSearchParams } from 'react-router-dom';
import type { Components } from 'react-markdown';
import ICAOOrganizationChart from '../components/ui/ICAOOrganizationChart';
import { useTTS } from '../hooks/useTTS';
import TTSPlayer from '../components/ui/TTSPlayer';
import { ApiError, studyApi, type ContentBlock, type StudyMaterial } from '@/lib/api';
// The virtual CX-3 loads only when a page that offers it is opened.
const CX3Widget = lazy(() => import('../components/calculator/cx3/CX3Widget').then((m) => ({ default: m.CX3Widget })));
import { useAuth } from '@/lib/auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { LockedNotice, PageError, PageLoading, isPaywall } from '../components/common/PageState';
import {
  type Subject,
  type Book as CurriculumBook,
  type Chapter,
  type ChapterGroup,
  type ProgressStatus,
  bookSummary,
  chapterCount,
  getSubjectIcon,
  getSubjectChapters,
  calculateSubjectProgress,
  toProgressMap,
  toSubjects,
} from '../types/curriculum';

// -----------------------------------------------------------------------------
// Stable Markdown Components (prevents remounts on every render)
// -----------------------------------------------------------------------------
const MarkdownImage = ({ src, alt }: React.ImgHTMLAttributes<HTMLImageElement>) => (
  <img
    src={src}
    alt={alt || ''}
    referrerPolicy="no-referrer"
    loading="lazy"
    decoding="async"
    className="w-full max-w-4xl h-auto block rounded-2xl shadow-xl border border-slate-200 my-12 mx-auto"
  />
);

const markdownComponents: Components = {
  img: MarkdownImage as any,
};

// -----------------------------------------------------------------------------
// Sub-Components
// -----------------------------------------------------------------------------

const ProgressBar = memo(({ progress }: { progress: number }) => (
  <div className="w-full bg-slate-100 border border-slate-200 h-1.5 rounded-full overflow-hidden">
    <div 
      className="bg-gradient-to-r from-fly-gold to-amber-500 h-full rounded-full transition-all duration-700" 
      style={{ width: `${progress}%` }} 
    />
  </div>
));

const StatusBadge = memo(({ status }: { status: ProgressStatus }) => {
  if (status === 'completed') {
    return (
      <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full flex items-center gap-1 border border-emerald-200">
        <Check className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" /> Done
      </span>
    );
  }
  if (status === 'in-progress') {
    return (
      <span className="text-[9px] font-black uppercase tracking-widest text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full flex items-center gap-1 border border-amber-200">
        <Clock className="w-2.5 h-2.5" aria-hidden="true" /> Studying
      </span>
    );
  }
  return null;
});

const SubjectCard = memo(({ subject, progress, onClick }: { 
  subject: Subject; 
  progress: number; 
  onClick: () => void;
}) => {
  const Icon = getSubjectIcon(subject.code);
  const totalTopics = getSubjectChapters(subject).length;

  return (
    <CurriculumCard
      icon={Icon}
      title={subject.name}
      description={subject.description}
      meta={`${subject.books.length} ${subject.books.length === 1 ? 'Book' : 'Books'} · ${chapterCount(totalTopics)}`}
      progress={progress}
      onClick={onClick}
    />
  );
});

/** Book card: the same design as the subject cards. */
const BookCard = memo(({ book, icon, progress, onClick }: {
  book: CurriculumBook;
  icon: React.ComponentType<{ className?: string }>;
  progress: number;
  onClick: () => void;
}) => (
  <CurriculumCard
    icon={icon}
    title={book.title}
    description={book.description}
    meta={`${book.isFree ? 'Free Book' : 'Paid Book'} · ${bookSummary(book)}`}
    progress={progress}
    onClick={onClick}
  />
));

const CurriculumCard = memo(({ icon: Icon, title, description, meta, progress, onClick }: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string | null;
  meta: string;
  progress: number;
  onClick: () => void;
}) => {
  return (
    <button
      onClick={onClick}
      className="bg-white border border-slate-200/80 hover:border-fly-gold/30 rounded-[2.5rem] p-8 hover:-translate-y-1 hover:scale-[1.02] text-left group flex flex-col justify-between shadow-sm hover:shadow-xl hover:shadow-slate-200/30 transition-all duration-300 w-full h-full min-h-[260px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold focus-visible:ring-offset-2 cursor-pointer"
    >
      <div className="w-full h-full flex flex-col justify-between">
        <div>
          <Icon 
            className="w-12 h-12 text-slate-800 group-hover:text-fly-gold mb-4 transition-transform duration-500 group-hover:scale-105" 
            aria-hidden="true" 
          />
          <h2 className="text-xl md:text-2xl font-bold text-slate-900 group-hover:text-fly-gold tracking-tight mb-2 transition-colors duration-300">
            {title}
          </h2>
          {description && (
            <p className="text-xs text-slate-500 line-clamp-2 mb-4 leading-relaxed">
              {description}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center gap-2 mb-4 text-sm font-semibold">
            <span className="text-slate-500">{meta}</span>
            <span className="text-slate-300" aria-hidden="true">•</span>
            <span className="text-fly-gold uppercase tracking-wider font-bold">{progress}% DONE</span>
          </div>
          <ProgressBar progress={progress} />
        </div>
      </div>
    </button>
  );
});

const ChapterRow = memo(({ chapter, status, bookIsFree, onClick }: {
  chapter: Chapter;
  status: ProgressStatus;
  bookIsFree: boolean;
  onClick: () => void;
}) => {
  const iconClasses = useMemo(() => {
    if (status === 'completed') return 'bg-emerald-500/10 border-emerald-200 text-emerald-600';
    if (status === 'in-progress') return 'bg-amber-500/10 border-amber-200 text-amber-600';
    return 'bg-slate-50 border-slate-100 text-slate-400 group-hover:bg-slate-900 group-hover:text-white group-hover:border-slate-900';
  }, [status]);

  const Icon = status === 'completed' ? Check : status === 'in-progress' ? Clock : Book;

  return (
    <button
      onClick={onClick}
      className="w-full text-left group bg-white border border-slate-200 hover:border-fly-gold/30 hover:shadow-xl hover:shadow-slate-200/30 p-6 rounded-[2rem] flex items-center justify-between transition-all cursor-pointer relative overflow-hidden shadow-sm focus-visible:ring-4 focus-visible:ring-fly-gold/50 outline-none"
    >
      <div className="flex items-center gap-6 relative z-10 min-w-0">
        <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center transition-all duration-300 shrink-0 ${iconClasses}`}>
          <Icon className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="text-xl font-bold text-slate-800 group-hover:text-slate-900 transition-colors tracking-tight truncate">
              {chapter.title}
            </h3>
            <StatusBadge status={status} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
              {!bookIsFree && 'Paid Book · '}
              {chapter.isFree ? 'Free Chapter' : 'Paid Chapter'}
            </span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-4 relative z-10 shrink-0">
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-slate-400 group-hover:bg-slate-900 group-hover:text-white group-hover:rotate-45 transition-all">
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>
    </button>
  );
});

const Breadcrumb = memo(({ items }: { 
  items: Array<{ label: string; onClick?: () => void }>; 
}) => (
  <nav className="flex items-center gap-1.5 md:gap-2.5 text-xs text-slate-400 font-medium overflow-x-auto whitespace-nowrap py-1" aria-label="Breadcrumb">
    {items.map((item, idx) => {
      const isLast = idx === items.length - 1;
      return (
        <span key={idx} className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
          {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />}
          {isLast || !item.onClick ? (
            <span className={`font-black uppercase tracking-wider text-[10px] ${isLast ? 'text-slate-900 truncate max-w-[200px] md:max-w-xs' : 'text-slate-400'}`}>
              {item.label}
            </span>
          ) : (
            <button
              onClick={item.onClick}
              className="hover:text-fly-blue transition-colors font-black uppercase tracking-wider text-[10px] text-slate-500 cursor-pointer"
            >
              {item.label}
            </button>
          )}
        </span>
      );
    })}
  </nav>
));

const CompletionPanel = memo(({ status, onComplete }: {
  status: ProgressStatus;
  onComplete: () => void;
}) => (
  <div className="mt-16 bg-slate-50 rounded-3xl p-6 md:p-8 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-6 not-prose">
    <div>
      <h4 className="text-lg font-black text-slate-900 tracking-tight">Completion Status</h4>
      <p className="text-slate-400 text-xs font-semibold mt-1 uppercase tracking-wider">
        Help Command track your tactical progression
      </p>
    </div>
    {status === 'completed' ? (
      <span className="px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider bg-emerald-500 text-white flex items-center gap-1.5">
        <Check className="w-3.5 h-3.5" aria-hidden="true" /> Completed
      </span>
    ) : (
      <button
        onClick={onComplete}
        className="px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider border bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700 transition-all flex items-center gap-1.5 cursor-pointer"
      >
        <Check className="w-3.5 h-3.5" aria-hidden="true" /> Mark as Completed
      </button>
    )}
  </div>
));

const BackLink = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    onClick={onClick}
    className="flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors group mb-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fly-gold focus-visible:ring-offset-2 rounded-lg cursor-pointer"
  >
    <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center group-hover:bg-slate-100 transition-colors">
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
    </div>
    <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
  </button>
);

const SectionHeading = ({ icon: Icon, eyebrow, title, progress, progressLabel }: {
  icon: React.ComponentType<{ className?: string }>;
  eyebrow: string;
  title: string;
  progress: number;
  progressLabel: string;
}) => (
  <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 md:mb-16 gap-8">
    <div className="min-w-0">
      <div className="flex items-center gap-2 text-fly-gold font-black uppercase tracking-[0.2em] text-[10px] mb-4">
        <Icon className="w-4 h-4" aria-hidden="true" />
        {eyebrow}
      </div>
      <h1 className="text-4xl lg:text-6xl font-display font-black text-slate-900 tracking-tighter leading-none break-words">
        {title}
      </h1>
    </div>
    <div className="bg-white border border-slate-200/80 shadow-md shadow-slate-200/20 p-5 rounded-3xl flex items-center gap-5 self-start md:self-auto">
      <div className="w-12 h-12 bg-fly-gold/5 border border-fly-gold/10 rounded-2xl flex items-center justify-center">
        <ClipboardCheck className="w-8 h-8 text-fly-gold" aria-hidden="true" />
      </div>
      <div>
        <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{progressLabel}</div>
        <div className="text-2xl font-black text-slate-900 tracking-tight">{progress}%</div>
      </div>
    </div>
  </div>
);

/** One part of a book (or the chapters directly under the book, without a heading). */
const ModuleGroup = ({ group, progress, bookIsFree, onSelect }: {
  group: ChapterGroup;
  progress: Record<string, ProgressStatus>;
  bookIsFree: boolean;
  onSelect: (chapter: Chapter) => void;
}) => (
  <section className="mb-12" aria-label={group.title ?? undefined}>
    {group.title && (
      <h2 className="text-xs font-black uppercase tracking-widest text-fly-gold mb-6">{group.title}</h2>
    )}
    <div className="space-y-4">
      {group.chapters.map((chapter) => (
        <ChapterRow
          key={chapter.id}
          chapter={chapter}
          status={progress[chapter.id] || 'todo'}
          bookIsFree={bookIsFree}
          onClick={() => onSelect(chapter)}
        />
      ))}
    </div>
  </section>
);

const EmptyList = ({ title, text }: { title: string; text: string }) => (
  <div className="py-20 text-center">
    <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
      <Menu className="w-8 h-8 text-slate-300" aria-hidden="true" />
    </div>
    <h3 className="text-xl font-bold text-slate-900 mb-2">{title}</h3>
    <p className="text-slate-400 text-sm">{text}</p>
  </div>
);

// -----------------------------------------------------------------------------
// Custom Hooks
// -----------------------------------------------------------------------------

/** Chapter progress from the backend (students only; admins browse without tracking). Direct book content is not tracked. */
function useChapterProgress(enabled: boolean) {
  const [chapterProgress, setChapterProgress] = useState<Record<string, ProgressStatus>>({});

  useEffect(() => {
    if (!enabled) return;
    studyApi.progress().then((records) => setChapterProgress(toProgressMap(records))).catch(() => undefined);
  }, [enabled]);

  const updateChapterProgress = useCallback(
    (chapterId: string, status: Exclude<ProgressStatus, 'todo'>) => {
      if (!enabled) return;
      setChapterProgress((prev) => (prev[chapterId] === 'completed' ? prev : { ...prev, [chapterId]: status }));
      studyApi.setProgress(chapterId, status === 'completed' ? 'completed' : 'started').catch(() => undefined);
    },
    [enabled]
  );

  return { chapterProgress, updateChapterProgress };
}

/** Text blocks are Markdown; other block types and study materials are rendered as Markdown too. */
function toMarkdown(blocks: ContentBlock[], materials: StudyMaterial[]): string {
  const parts = blocks.map((block) => {
    const title = block.title ? `### ${block.title}\n\n` : '';
    const url = block.file_url || block.external_url;
    if (block.content_type === 'text') return `${title}${block.content_text ?? ''}`;
    if (block.content_type === 'image' && url) return `${title}![${block.title ?? ''}](${url})`;
    if (url) return `${title}[Open ${block.content_type.toUpperCase()}](${url})`;
    return title + (block.content_text ?? '');
  });
  if (materials.length > 0) {
    parts.push(
      '## Study Materials\n\n' +
        materials
          .map((m) => (m.file_url ? `- [${m.title}](${m.file_url})` : `- **${m.title}**${m.content_text ? ` — ${m.content_text}` : ''}`))
          .join('\n')
    );
  }
  return parts.join('\n\n');
}

// -----------------------------------------------------------------------------
// Main Component
// -----------------------------------------------------------------------------
export default function StudyHub() {
  return (
    <>
      <StudyHubViews />
      <Suspense fallback={null}>
        <CX3Widget />
      </Suspense>
    </>
  );
}

function StudyHubViews() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const curriculum = useApi(studyApi.curriculum);
  const subjects = useMemo(() => toSubjects(curriculum.data ?? []), [curriculum.data]);

  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [selectedBook, setSelectedBook] = useState<CurriculumBook | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);
  const [chapterMarkdown, setChapterMarkdown] = useState<string | null>(null);
  const [chapterError, setChapterError] = useState<ApiError | null>(null);
  // What the loaded content (or error) belongs to: anything else on screen is still loading.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  const { chapterProgress, updateChapterProgress } = useChapterProgress(user?.role === 'student');

  useEffect(() => {
    if (!curriculum.data || selectedSubject || selectedBook || selectedChapter) return;
    const subjectId = params.get('subject');
    const bookId = params.get('book');
    const moduleId = params.get('chapter');
    if (!subjectId) return;
    const subject = subjects.find((item) => item.id === subjectId);
    if (!subject) return;
    setSelectedSubject(subject);
    if (bookId) {
      const book = subject.books.find((item) => item.id === bookId);
      if (book) {
        setSelectedBook(book);
        if (moduleId) {
          const chapter = book.chapters.find((item) => item.id === moduleId);
          if (chapter) setSelectedChapter(chapter);
        }
      }
    }
  }, [curriculum.data, params, selectedSubject, selectedBook, selectedChapter, subjects]);

  // A book with content of its own shows it as soon as it opens (no part or chapter to pick first);
  // a chapter opened from the book is read on its own.
  const readingBook = !selectedChapter && selectedBook?.hasDirectContent ? selectedBook : null;
  const readingKey = selectedChapter ? `chapter:${selectedChapter.id}` : readingBook ? `book:${readingBook.id}` : null;
  const isLoadingChapter = readingKey !== null && loadedKey !== readingKey;

  // ---------------------------------------------------------------------------
  // Load the content: a chapter's blocks + materials, or the book's own blocks.
  // Paid chapters and direct book content answer 401/403 without access.
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!selectedChapter && !readingBook) {
      setChapterMarkdown(null);
      setChapterError(null);
      setLoadedKey(null);
      return;
    }

    let isMounted = true;
    const key = selectedChapter ? `chapter:${selectedChapter.id}` : `book:${readingBook!.id}`;
    const load = selectedChapter
      ? Promise.all([studyApi.contentBlocks(selectedChapter.id), studyApi.materials(selectedChapter.id)])
      : studyApi.bookContent(readingBook!.id).then((blocks) => [blocks, [] as StudyMaterial[]] as const);
    load
      .then(([blocks, materials]) => {
        if (!isMounted) return;
        setChapterMarkdown(toMarkdown(blocks, materials));
        setChapterError(null);
        setLoadedKey(key);
        if (selectedChapter) updateChapterProgress(selectedChapter.id, 'in-progress');
      })
      .catch((err) => {
        if (!isMounted) return;
        setChapterMarkdown(null);
        setChapterError(err instanceof ApiError ? err : new ApiError(0, String(err)));
        setLoadedKey(key);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedChapter, readingBook, updateChapterProgress]);

  // ---------------------------------------------------------------------------
  // TTS State & Refs
  // ---------------------------------------------------------------------------
  const [textSegments, setTextSegments] = useState<string[]>([]);
  const articleRef = useRef<HTMLElement | null>(null);
  const readableNodesRef = useRef<HTMLElement[]>([]);
  const isProgrammaticScrolling = useRef(false);
  const lastScrollAtRef = useRef(0);

  const tts = useTTS(textSegments, readingKey ?? '');

  // ---------------------------------------------------------------------------
  // Content Parsing
  // ---------------------------------------------------------------------------
  const contentParts = useMemo(() => {
    if (!chapterMarkdown || isLoadingChapter) return null;
    return chapterMarkdown.split('<icao-chart></icao-chart>');
  }, [chapterMarkdown, isLoadingChapter]);

  // ---------------------------------------------------------------------------
  // TTS: Scan DOM for readable nodes
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!readingKey || !contentParts) {
      setTextSegments([]);
      readableNodesRef.current = [];
      return;
    }

    const timer = setTimeout(() => {
      const article = articleRef.current;
      if (!article) return;

      // Clean previous
      readableNodesRef.current.forEach((node) => {
        node.removeAttribute('data-tts-idx');
        node.classList.remove('tts-active-highlight');
      });

      const nodes = article.querySelectorAll('p, li, h2, h3, h4');
      const filtered: HTMLElement[] = [];
      const segments: string[] = [];

      nodes.forEach((node) => {
        const el = node as HTMLElement;
        if (el.closest('.not-prose') || el.closest('button')) return;
        const text = el.textContent?.trim();
        if (text && text.length > 0) {
          el.setAttribute('data-tts-idx', String(segments.length));
          filtered.push(el);
          segments.push(text);
        }
      });

      readableNodesRef.current = filtered;
      setTextSegments(segments);
    }, 100);

    return () => {
      clearTimeout(timer);
      readableNodesRef.current.forEach((node) => {
        node.removeAttribute('data-tts-idx');
        node.classList.remove('tts-active-highlight');
      });
      readableNodesRef.current = [];
    };
  }, [readingKey, contentParts]);

  // ---------------------------------------------------------------------------
  // TTS: Highlight & Scroll Sync
  // ---------------------------------------------------------------------------
  useEffect(() => {
    // Clear all highlights first
    readableNodesRef.current.forEach((node) => {
      node.classList.remove('tts-active-highlight');
    });

    if (!tts.isPlaying || !readableNodesRef.current[tts.currentIdx]) return;

    const activeNode = readableNodesRef.current[tts.currentIdx];
    if (!document.contains(activeNode)) return;

    if (tts.autoHighlightEnabled) {
      activeNode.classList.add('tts-active-highlight');
    }

    if (tts.autoFollowEnabled) {
      isProgrammaticScrolling.current = true;
      const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const behavior: ScrollBehavior = prefersReduced ? 'auto' : 'smooth';

      const now = performance.now();
      if (now - lastScrollAtRef.current >= 250) {
        lastScrollAtRef.current = now;
        window.requestAnimationFrame(() => {
          if (document.contains(activeNode)) {
            activeNode.scrollIntoView({ behavior, block: 'center' });
          }
        });
      }

      const t = setTimeout(() => {
        isProgrammaticScrolling.current = false;
      }, 800);

      return () => clearTimeout(t);
    }
  }, [tts.currentIdx, tts.isPlaying, tts.autoFollowEnabled, tts.autoHighlightEnabled]);

  // ---------------------------------------------------------------------------
  // TTS: Manual Scroll Detection (stable listeners)
  // ---------------------------------------------------------------------------
  const isPlayingRef = useRef(tts.isPlaying);
  isPlayingRef.current = tts.isPlaying;
  const autoFollowRef = useRef(tts.autoFollowEnabled);
  autoFollowRef.current = tts.autoFollowEnabled;
  const setAutoFollowEnabled = tts.setAutoFollowEnabled;

  useEffect(() => {
    const handleScroll = () => {
      if (isPlayingRef.current && !isProgrammaticScrolling.current && autoFollowRef.current) {
        setAutoFollowEnabled(false);
      }
    };
    window.addEventListener('wheel', handleScroll, { passive: true });
    window.addEventListener('touchmove', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', handleScroll);
      window.removeEventListener('touchmove', handleScroll);
    };
  }, [setAutoFollowEnabled]);

  // ---------------------------------------------------------------------------
  // Navigation Handlers
  // ---------------------------------------------------------------------------
  const handleSubjectSelect = useCallback((subject: Subject) => {
    setSelectedSubject(subject);
    setSelectedBook(null);
    setSelectedChapter(null);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const handleBookSelect = useCallback((book: CurriculumBook) => {
    setSelectedBook(book);
    setSelectedChapter(null);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const backToBooks = useCallback(() => {
    setSelectedBook(null);
    setSelectedChapter(null);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const handleChapterSelect = useCallback((chapter: Chapter) => {
    setSelectedChapter(chapter);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedSubject(null);
    setSelectedBook(null);
    setSelectedChapter(null);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const backToSubject = useCallback(() => {
    setSelectedChapter(null);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  // ---------------------------------------------------------------------------
  // Memoized Progress Maps
  // ---------------------------------------------------------------------------
  const subjectProgressMap = useMemo(() => {
    const map: Record<string, number> = {};
    subjects.forEach((subj) => {
      const chapters = getSubjectChapters(subj);
      map[subj.id] = calculateSubjectProgress(chapters, chapterProgress);
    });
    return map;
  }, [subjects, chapterProgress]);

  const dynamicSubjectProgress = useMemo(() => {
    if (!selectedSubject) return 0;
    return calculateSubjectProgress(getSubjectChapters(selectedSubject), chapterProgress);
  }, [selectedSubject, chapterProgress]);

  // ---------------------------------------------------------------------------
  // Loading & Error States
  // ---------------------------------------------------------------------------
  if (curriculum.loading) return <PageLoading label="Connecting to Knowledge Base..." />;
  if (curriculum.error) return <PageError error={curriculum.error} onRetry={curriculum.reload} />;

  // ---------------------------------------------------------------------------
  // View 1: Subject Grid
  // ---------------------------------------------------------------------------
  if (!selectedSubject) {
    return (
      <div className="p-6 md:p-12 lg:p-24 flex items-center justify-center min-h-screen bg-slate-50">
        <div className="max-w-5xl w-full">
          <h1 className="text-4xl lg:text-6xl font-display font-black text-slate-900 tracking-tighter mb-12">
            Select Subject Domain
          </h1>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {subjects.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                progress={subjectProgressMap[subject.id] ?? 0}
                onClick={() => handleSubjectSelect(subject)}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // View 2: Reader — a chapter, or the book's own content (with its chapters below)
  // ---------------------------------------------------------------------------
  if (selectedChapter || readingBook) {
    const currentStatus = selectedChapter ? chapterProgress[selectedChapter.id] || 'todo' : 'todo';
    const back = selectedChapter
      ? { label: selectedBook?.hasDirectContent ? 'Back to Book' : 'Back to Chapters', onClick: backToSubject }
      : { label: 'Back to Books', onClick: backToBooks };

    const breadcrumbItems = [
      { label: 'Library', onClick: clearSelection },
      { label: selectedSubject.name, onClick: backToBooks },
      ...(selectedBook ? [selectedChapter ? { label: selectedBook.title, onClick: backToSubject } : { label: selectedBook.title }] : []),
      ...(selectedChapter ? [{ label: selectedChapter.title }] : []),
    ];

    return (
      <div className="min-h-screen bg-white flex flex-col">
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-slate-100 p-4 lg:p-6">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <Breadcrumb items={breadcrumbItems} />
            <button
              onClick={back.onClick}
              className="flex items-center gap-2 text-slate-400 hover:text-fly-blue transition-colors group self-start sm:self-auto shrink-0 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center group-hover:bg-fly-blue/10 transition-colors">
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="text-[10px] font-black uppercase tracking-widest">{back.label}</span>
            </button>
          </div>
        </header>

        <div className="flex-1 max-w-4xl mx-auto w-full p-6 lg:p-12 pb-32">
          {isLoadingChapter ? (
            <div className="flex flex-col items-center justify-center py-32 text-center">
              <Loader2 className="w-8 h-8 text-fly-gold animate-spin mb-4" />
              <p className="text-xs font-black uppercase tracking-widest text-slate-400">{selectedChapter ? 'Loading chapter content...' : 'Loading book content...'}</p>
            </div>
          ) : chapterError ? (
            isPaywall(chapterError) ? (
              <LockedNotice signedIn={chapterError.status === 403} />
            ) : (
              <PageError error={chapterError} />
            )
          ) : contentParts && contentParts.some((p) => p.trim().length > 0) ? (
            <article
              ref={articleRef}
              className="prose prose-slate prose-lg max-w-none prose-headings:font-display prose-headings:font-black prose-headings:tracking-tighter prose-h1:text-5xl prose-h2:text-3xl prose-h2:border-b prose-h2:border-slate-100 prose-h2:pb-4 prose-h2:mt-16 prose-p:text-slate-600 prose-p:text-[18px] prose-p:leading-[32px] prose-li:text-slate-600 prose-li:text-[18px] prose-li:leading-[32px] prose-strong:text-slate-900"
            >
              <ReactMarkdown components={markdownComponents}>
                {contentParts[0]}
              </ReactMarkdown>

              {contentParts.length > 1 && (
                <>
                  <ICAOOrganizationChart />
                  <ReactMarkdown components={markdownComponents}>
                    {contentParts[1]}
                  </ReactMarkdown>
                </>
              )}

              {user?.role === 'student' && selectedChapter && (
                <CompletionPanel
                  status={currentStatus}
                  onComplete={() => updateChapterProgress(selectedChapter.id, 'completed')}
                />
              )}
            </article>
          ) : (
            <div className="flex flex-col items-center justify-center py-32 text-center">
              <div className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center mb-6">
                <Book className="w-10 h-10 text-slate-200" aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">Notes Coming Soon</h2>
              <p className="text-slate-400 text-sm max-w-xs mx-auto">
                {selectedChapter
                  ? 'Study notes for this chapter have not been published yet. You can still practise its questions.'
                  : "This book's content has not been published yet."}
              </p>
              {user?.role === 'student' && selectedChapter && (
                <div className="mt-8 w-full max-w-md">
                  <CompletionPanel
                    status={currentStatus}
                    onComplete={() => updateChapterProgress(selectedChapter.id, 'completed')}
                  />
                </div>
              )}
              <button
                onClick={back.onClick}
                className="mt-8 px-8 py-4 bg-slate-900 text-white text-[10px] font-black uppercase tracking-widest rounded-2xl hover:bg-fly-blue transition-all cursor-pointer"
              >
                Return to Mission Control
              </button>
            </div>
          )}

          {/* A book with content of its own lists its chapters (if any) after that content. */}
          {readingBook && readingBook.groups.length > 0 && (
            <section aria-label="Chapters" className="mt-16 not-prose">
              <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-6">Chapters</h2>
              {readingBook.groups.map((group) => (
                <ModuleGroup
                  key={group.id ?? 'book'}
                  group={group}
                  progress={chapterProgress}
                  bookIsFree={readingBook.isFree}
                  onSelect={handleChapterSelect}
                />
              ))}
            </section>
          )}
        </div>

        {contentParts && (
          <TTSPlayer tts={tts} totalSections={textSegments.length} />
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // View 3: Books of the subject (same card design as the subjects)
  // ---------------------------------------------------------------------------
  const SubjectIcon = getSubjectIcon(selectedSubject.code);

  if (!selectedBook) {
    return (
      <div className="p-6 md:p-12 lg:p-24 flex flex-col justify-start min-h-screen bg-slate-50">
        <div className="max-w-5xl w-full mx-auto">
          <BackLink label="Back to Subjects" onClick={clearSelection} />
          <SectionHeading
            icon={SubjectIcon}
            eyebrow="Choose a Book"
            title={selectedSubject.name}
            progress={dynamicSubjectProgress}
            progressLabel="Subject Progress"
          />
          {selectedSubject.books.length > 0 ? (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {selectedSubject.books.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  icon={SubjectIcon}
                  progress={calculateSubjectProgress(book.chapters, chapterProgress)}
                  onClick={() => handleBookSelect(book)}
                />
              ))}
            </div>
          ) : (
            <EmptyList title="No Books Yet" text="Books for this subject have not been published yet." />
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // View 4: Chapters of a book without content of its own, grouped by part when it has parts
  // ---------------------------------------------------------------------------
  return (
    <div className="p-6 md:p-12 lg:p-24 flex flex-col justify-start min-h-screen bg-slate-50">
      <div className="max-w-5xl w-full mx-auto">
        <BackLink label="Back to Books" onClick={backToBooks} />
        <SectionHeading
          icon={SubjectIcon}
          eyebrow={`${selectedSubject.name} · ${selectedBook.isFree ? 'Free Book' : 'Paid Book'}`}
          title={selectedBook.title}
          progress={calculateSubjectProgress(selectedBook.chapters, chapterProgress)}
          progressLabel="Book Progress"
        />
        {selectedBook.groups.length > 0 ? (
          selectedBook.groups.map((group) => (
            <ModuleGroup
              key={group.id ?? 'book'}
              group={group}
              progress={chapterProgress}
              bookIsFree={selectedBook.isFree}
              onSelect={handleChapterSelect}
            />
          ))
        ) : (
          <EmptyList title="No Content Yet" text="This book has no published content or chapters yet." />
        )}
      </div>
    </div>
  );
}
