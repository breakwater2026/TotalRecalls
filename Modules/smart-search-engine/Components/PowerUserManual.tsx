import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Sparkles,
  ShieldCheck,
  ArrowRight,
  Cpu,
  MessageSquare,
  CheckCircle2,
  Lock,
  Clock,
  FileCheck,
  Download
} from 'lucide-react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChatConversation, ChunkEmbedding, AIProvider } from '../types';
import { AppTabType } from './Navbar';
import { TEST_DEFINITIONS } from '../services/testRunner';
// The manual ships inside the bundle as text (esbuild `--loader:.md=text`), the
// same single source that is rendered to the PDF in the ZIP. Editing the .md is
// the only way to change this page — there is no second copy of the prose here.
import MANUAL_MARKDOWN from '../../../docs/TR-UserGuides/Power User Guide (TotalRecalls SSE).md';

interface PowerUserManualProps {
  conversations: ChatConversation[];
  chunks: ChunkEmbedding[];
  onSelectTab?: (tab: AppTabType) => void;
  onNavigate?: (tab: AppTabType) => void;
  onOpenConversation?: (id: string) => void;
  onSelectConversation?: (id: string) => void;
  onAddNewChat?: () => void;
}

const COLORS = ['#c88a2b', '#5e8a68', '#7a8fa6', '#d69a3d', '#c8664a', '#b5aea3'];

/** Anchor slug for a heading, matching the ids rendered on the h2 elements. */
const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);

/** Section list for the on-page contents strip, read from the document itself. */
const MANUAL_SECTIONS: string[] = (MANUAL_MARKDOWN as string)
  .split('\n')
  .filter((line: string) => /^## /.test(line) && !/^### /.test(line))
  .map((line: string) => line.replace(/^##\s+/, '').trim())
  .slice(1); // the first h2 is the document subtitle, already shown as the page title

/**
 * The manual is a long engineering document, so the page opens with a short
 * summary of *this* install and then renders the document itself. Anything in
 * the summary is a number or a shortcut; the prose lives in the .md only.
 */
export const PowerUserManual: React.FC<PowerUserManualProps> = ({
  conversations = [],
  chunks = [],
  onSelectTab,
  onNavigate,
  onOpenConversation,
  onSelectConversation,
  onAddNewChat
}) => {
  const navigateTo = (tab: AppTabType) => {
    if (onSelectTab) onSelectTab(tab);
    else if (onNavigate) onNavigate(tab);
  };

  const handleOpenConversation = (id: string) => {
    if (onOpenConversation) onOpenConversation(id);
    else if (onSelectConversation) onSelectConversation(id);
  };

  const providerStats = conversations.reduce((acc, conv) => {
    acc[conv.provider] = (acc[conv.provider] || 0) + conv.totalTokens;
    return acc;
  }, {} as Record<AIProvider, number>);

  const barData = Object.entries(providerStats).map(([provider, tokens]) => ({
    name: provider,
    tokens
  }));

  const pieData = Object.entries(
    conversations.reduce((acc, conv) => {
      acc[conv.provider] = (acc[conv.provider] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  ).map(([name, value]) => ({ name, value }));

  const providerCount = Object.keys(providerStats).length;
  const totalTokens = conversations.reduce((acc, c) => acc + c.totalTokens, 0);

  // Renderers for the document. Tailwind has no typography plugin in this app,
  // so every element is styled explicitly rather than relying on `prose`.
  const markdownComponents: Components = {
    h1: ({ children }) => (
      <h1 className="text-2xl sm:text-3xl font-black text-[var(--tr-text)] mt-8 mb-3 first:mt-0">
        {children}
      </h1>
    ),
    h2: ({ children }) => {
      const text = React.Children.toArray(children)
        .map((child) => (typeof child === 'string' ? child : ''))
        .join(' ');
      return (
        <h2
          id={slugify(text)}
          className="text-xl font-bold text-[var(--tr-text)] mt-8 mb-3 pb-2 border-b border-[var(--tr-border)] scroll-mt-4"
        >
          {children}
        </h2>
      );
    },
    h3: ({ children }) => (
      <h3 className="text-base font-bold text-[var(--tr-text)] mt-6 mb-2">{children}</h3>
    ),
    p: ({ children }) => (
      <p className="text-sm text-[var(--tr-muted)] leading-relaxed my-3">{children}</p>
    ),
    ul: ({ children }) => (
      <ul className="list-disc pl-6 my-3 space-y-1.5 text-sm text-[var(--tr-muted)]">{children}</ul>
    ),
    ol: ({ children }) => (
      <ol className="list-decimal pl-6 my-3 space-y-1.5 text-sm text-[var(--tr-muted)]">{children}</ol>
    ),
    li: ({ children }) => <li className="leading-relaxed">{children}</li>,
    strong: ({ children }) => <strong className="font-semibold text-[var(--tr-text)]">{children}</strong>,
    a: ({ children, href }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--tr-accent)] underline underline-offset-2"
      >
        {children}
      </a>
    ),
    hr: () => <hr className="border-[var(--tr-border)] my-8" />,
    blockquote: ({ children }) => (
      <blockquote className="border-l-2 border-[var(--tr-accent)]/60 pl-4 my-4 text-sm text-[var(--tr-muted)] italic">
        {children}
      </blockquote>
    ),
    code: ({ children }) => (
      <code className="px-1.5 py-0.5 rounded bg-[var(--tr-bg)] border border-[var(--tr-border)] font-mono text-[12px] text-[var(--tr-accent)] break-all">
        {children}
      </code>
    ),
    pre: ({ children }) => (
      <pre className="overflow-x-auto my-4 p-4 rounded-xl bg-[var(--tr-bg)] border border-[var(--tr-border)] font-mono text-[12px] leading-relaxed text-[var(--tr-text)]">
        {children}
      </pre>
    ),
    table: ({ children }) => (
      <div className="overflow-x-auto my-4">
        <table className="w-full text-xs border-collapse">{children}</table>
      </div>
    ),
    th: ({ children }) => (
      <th className="text-left font-semibold text-[var(--tr-text)] border border-[var(--tr-border)] bg-[var(--tr-bg)] px-3 py-2">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="border border-[var(--tr-border)] px-3 py-2 align-top text-[var(--tr-muted)]">
        {children}
      </td>
    )
  };

  return (
    <div className="space-y-6">
      {/* Summary of this install */}
      <div className="rounded-3xl border border-[var(--tr-border)] bg-[var(--tr-panel)] p-6 shadow-lg space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[var(--tr-text)] tracking-tight">
              Power User Guide
            </h1>
            <p className="text-xs text-[var(--tr-muted)] mt-1">
              Engineering reference for this install &middot; totalrecalls.app
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => navigateTo('searchChat')}
              className="inline-flex items-center space-x-2 bg-[var(--tr-accent)] text-[var(--tr-text)] font-bold px-4 py-2 rounded-xl text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Search chat</span>
            </button>
            <button
              onClick={() => navigateTo('backup')}
              className="inline-flex items-center space-x-2 border border-[var(--tr-good)]/40 text-[var(--tr-good)] font-semibold px-4 py-2 rounded-xl text-xs"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Backup vault</span>
            </button>
            <button
              onClick={() => navigateTo('integrityTests')}
              className="inline-flex items-center space-x-2 border border-[var(--tr-accent)]/40 text-[var(--tr-accent)] font-semibold px-4 py-2 rounded-xl text-xs"
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Integrity suite</span>
            </button>
            <a
              href="./User Guides/Power User Guide (TotalRecalls SSE).pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center space-x-2 border border-[var(--tr-border)] text-[var(--tr-muted)] font-semibold px-4 py-2 rounded-xl text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>PDF</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--tr-border)] bg-[var(--tr-bg)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--tr-muted)]">Conversations</span>
              <MessageSquare className="w-3.5 h-3.5 text-[var(--tr-accent)]" />
            </div>
            <div className="mt-1 text-xl font-black text-[var(--tr-text)]">{conversations.length}</div>
          </div>
          <div className="rounded-2xl border border-[var(--tr-border)] bg-[var(--tr-bg)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--tr-muted)]">Vector chunks</span>
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--tr-accent)]" />
            </div>
            <div className="mt-1 text-xl font-black text-[var(--tr-text)]">{chunks.length}</div>
            <div className="text-[10px] text-[var(--tr-muted)]">384-dim local index</div>
          </div>
          <div className="rounded-2xl border border-[var(--tr-border)] bg-[var(--tr-bg)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--tr-muted)]">Corpus tokens</span>
              <Cpu className="w-3.5 h-3.5 text-[var(--tr-accent)]" />
            </div>
            <div className="mt-1 text-xl font-black text-[var(--tr-text)]">{totalTokens.toLocaleString()}</div>
            <div className="text-[10px] text-[var(--tr-muted)]">across {providerCount} providers</div>
          </div>
          <div className="rounded-2xl border border-[var(--tr-good)]/30 bg-[var(--tr-bg)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--tr-muted)]">Security</span>
              <Lock className="w-3.5 h-3.5 text-[var(--tr-good)]" />
            </div>
            <div className="mt-1 text-sm font-black text-[var(--tr-good)]">Local only</div>
            <div className="text-[10px] text-[var(--tr-muted)]">nothing uploaded</div>
          </div>
        </div>

        {MANUAL_SECTIONS.length > 0 && (
          <nav aria-label="Sections" className="flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] border-t border-[var(--tr-border)] pt-4">
            <span className="text-[var(--tr-dust,#8a8378)] font-semibold uppercase tracking-wide text-[10px] self-center">
              On this page
            </span>
            {MANUAL_SECTIONS.map((section: string) => (
              <a
                key={section}
                href={`#${slugify(section)}`}
                className="text-[var(--tr-muted)] hover:text-[var(--tr-accent)] underline-offset-2 hover:underline"
              >
                {section}
              </a>
            ))}
          </nav>
        )}

        <details className="rounded-2xl border border-[var(--tr-border)] bg-[var(--tr-bg)] p-4">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--tr-muted)] select-none">
            Index at a glance — token distribution &amp; provider share
          </summary>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
            <div className="lg:col-span-8 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                  <XAxis dataKey="name" stroke="var(--tr-muted)" fontSize={11} tickLine={false} />
                  <YAxis stroke="var(--tr-muted)" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--tr-bg)', borderColor: 'var(--tr-border)', borderRadius: '12px' }}
                    labelStyle={{ color: 'var(--tr-text)' }}
                  />
                  <Bar dataKey="tokens" fill="var(--tr-accent)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="lg:col-span-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={70} paddingAngle={4} dataKey="value">
                    {pieData.map((_entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: 'var(--tr-bg)', borderColor: 'var(--tr-border)', borderRadius: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[var(--tr-muted)]">
          <span className="inline-flex items-center space-x-1">
            <CheckCircle2 className="w-3 h-3 text-[var(--tr-good)]" />
            <span>{TEST_DEFINITIONS.length} integrity tests runnable offline</span>
          </span>
          <span>{conversations.length} conversations synced by the Downloader</span>
          {onAddNewChat && (
            <button onClick={onAddNewChat} className="text-[var(--tr-accent)] underline underline-offset-2">
              + simulate chat sync
            </button>
          )}
          <span className="inline-flex items-center space-x-1">
            <ArrowRight className="w-3 h-3" />
            <button onClick={() => handleOpenConversation('')} className="underline underline-offset-2">
              open latest conversation
            </button>
          </span>
        </div>
      </div>

      {/* The manual itself */}
      <article className="rounded-3xl border border-[var(--tr-border)] bg-[var(--tr-panel)] p-6 sm:p-8 shadow-lg">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
          {MANUAL_MARKDOWN}
        </ReactMarkdown>
      </article>
    </div>
  );
};
