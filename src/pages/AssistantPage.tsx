import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  Database,
  Eraser,
  Lightbulb,
  Loader2,
  LockKeyhole,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { cn } from '../lib/cn';
import { currentTzOffset } from '../lib/dates';
import type { AssistantResponse } from '../types';
import { AdminGate } from '../components/layout/AdminGate';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

const SUGGESTIONS = [
  { text: 'What was our net profit last month?', hint: 'Profit & margin' },
  { text: 'Which items are low on stock?', hint: 'Inventory' },
  { text: "Show me this week's expenses.", hint: 'Operating costs' },
  { text: 'What are my top 5 products this year?', hint: 'Best sellers' },
  { text: 'How did customers pay this month?', hint: 'Payment mix' },
  { text: 'Give me the weekly business summary.', hint: 'Automated briefing' },
];

const INITIAL_RESPONSE: AssistantResponse = {
  intent: 'help',
  answer:
    'I read your live sales, stock, expenses and payment data, resolve the period in your question, then explain the result in plain English. Try asking about profit, top sellers, stock levels or operating costs.',
  bullets: [],
  table: null,
  meta: { periodLabel: 'Assistant' },
  range: { start: '', end: '', label: 'Assistant' },
  followUps: [
    'What was our net profit last month?',
    'Which items are low on stock?',
    'Give me the weekly summary',
  ],
  confidence: 1,
  generatedAt: new Date().toISOString(),
};

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text?: string;
  response?: AssistantResponse;
  error?: string;
  at: string;
}

function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={index} className="font-bold text-ink-900">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function AssistantBubble({
  response,
  onFollowUp,
}: {
  response: AssistantResponse;
  onFollowUp: (question: string) => void;
}) {
  return (
    <div className="w-full max-w-[min(100%,720px)]">
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-ink-950 text-brand-300">
          <Sparkles className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="rounded-2xl rounded-tl-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-[13.5px] leading-relaxed text-ink-700">
              <RichText text={response.answer} />
            </p>

            {response.bullets.length ? (
              <ul className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5">
                {response.bullets.map((bullet) => (
                  <li key={bullet} className="flex gap-2 text-[12.5px] leading-relaxed text-ink-600">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-500" />
                    <span>
                      <RichText text={bullet} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {response.table ? (
              <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[420px] text-left text-[11.5px]">
                  <thead>
                    <tr className="bg-slate-50">
                      {response.table.headers.map((header) => (
                        <th key={header} className="whitespace-nowrap px-3 py-2 font-bold text-ink-500">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {response.table.rows.map((row, rowIndex) => (
                      <tr key={`${rowIndex}-${row[0]}`} className="border-t border-slate-100">
                        {row.map((cell, cellIndex) => (
                          <td
                            key={cellIndex}
                            className={cn(
                              'whitespace-nowrap px-3 py-1.5 text-ink-600',
                              cellIndex === 0 && 'font-semibold text-ink-800',
                            )}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[9.5px] font-medium text-ink-300">
              {response.meta.periodLabel ? (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-ink-500">{response.meta.periodLabel}</span>
              ) : null}
              {response.periodAssumed ? <span className="text-amber-600">Period inferred from your question</span> : null}
              <span className="uppercase tracking-[0.1em]">{response.intent.replace(/-/g, ' ')}</span>
            </div>
          </div>

          {response.followUps.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {response.followUps.slice(0, 3).map((followUp) => (
                <button
                  key={followUp}
                  type="button"
                  onClick={() => onFollowUp(followUp)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-semibold text-ink-500 shadow-sm transition hover:border-brand-300 hover:text-brand-700"
                >
                  {followUp}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function AssistantPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 1, role: 'assistant', response: INITIAL_RESPONSE, at: new Date().toISOString() },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const nextId = useRef(2);

  const scrollToBottom = useCallback(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, sending, scrollToBottom]);

  const submit = useCallback(
    async (raw?: string) => {
      const question = (raw ?? input).trim();
      if (!question || sending || question.length > 400) return;
      setSending(true);
      setInput('');
      setMessages((current) => [
        ...current,
        { id: nextId.current++, role: 'user', text: question, at: new Date().toISOString() },
      ]);

      try {
        const response = await apiRequest<AssistantResponse>('/ai/query', {
          method: 'POST',
          body: { question, tz: currentTzOffset() },
          admin: true,
        });
        setMessages((current) => [
          ...current,
          { id: nextId.current++, role: 'assistant', response, at: new Date().toISOString() },
        ]);
      } catch (error) {
        setMessages((current) => [
          ...current,
          {
            id: nextId.current++,
            role: 'assistant',
            error:
              error instanceof Error
                ? error.message
                : 'I could not reach the analytics engine. Check your connection and try again.',
            at: new Date().toISOString(),
          },
        ]);
      } finally {
        setSending(false);
        window.setTimeout(scrollToBottom, 60);
      }
    },
    [input, sending, scrollToBottom],
  );

  const clearChat = () => {
    setMessages([{ id: nextId.current++, role: 'assistant', response: INITIAL_RESPONSE, at: new Date().toISOString() }]);
    setInput('');
  };

  return (
    <AdminGate title="AI Assistant">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[22px] font-extrabold tracking-tight text-ink-900">Ask your business data</h2>
          <p className="mt-0.5 text-[13px] text-ink-500">
            Natural-language questions resolved against live sales, stock, expense and payment records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[10.5px] font-bold text-brand-700">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-brand-500" /> Live database
          </span>
          <Button variant="secondary" onClick={clearChat} leftIcon={<Eraser className="h-4 w-4" />}>
            Clear
          </Button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Card className="flex h-[calc(100vh-15rem)] min-h-[560px] flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-ink-950 text-brand-300">
                <Bot className="h-[18px] w-[18px]" />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-500" />
              </div>
              <div>
                <p className="text-[13px] font-bold text-ink-900">StockPilot analyst</p>
                <p className="text-[10.5px] text-ink-400">
                  Signed in as {user?.name?.split(' ')[0] || 'owner'} · deterministic intent engine
                </p>
              </div>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-ink-500 sm:flex">
              <ShieldCheck className="h-3 w-3 text-brand-600" /> Owner scope
            </span>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto bg-slate-50/50 px-4 py-5 sm:px-5">
            {messages.map((message) =>
              message.role === 'user' ? (
                <div key={message.id} className="flex justify-end">
                  <div className="flex max-w-[85%] items-start gap-2.5">
                    <div className="rounded-2xl rounded-tr-md bg-ink-900 px-4 py-2.5 text-[13px] leading-relaxed text-white shadow-sm">
                      {message.text}
                    </div>
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-ink-600">
                      <UserIcon className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              ) : message.error ? (
                <div key={message.id} className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-500">
                    <Bot className="h-3.5 w-3.5" />
                  </div>
                  <div className="max-w-[min(100%,620px)] rounded-2xl rounded-tl-md border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] leading-relaxed text-rose-700">
                    <p className="font-semibold">I hit a snag</p>
                    <p className="mt-0.5">{message.error}</p>
                  </div>
                </div>
              ) : message.response ? (
                <AssistantBubble key={message.id} response={message.response} onFollowUp={(question) => void submit(question)} />
              ) : null,
            )}

            {sending ? (
              <div className="flex items-center gap-2.5 text-[11.5px] font-medium text-ink-400">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-950 text-brand-300">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <span className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 shadow-sm">
                  <Loader2 className="h-3 w-3 animate-spin" /> Querying live data…
                </span>
              </div>
            ) : null}

            {messages.length <= 1 ? (
              <div className="pt-1">
                <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-400">
                  <Lightbulb className="h-3.5 w-3.5 text-amber-500" /> Try one of these
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.slice(0, 4).map((suggestion) => (
                    <button
                      key={suggestion.text}
                      type="button"
                      onClick={() => void submit(suggestion.text)}
                      className="group rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left shadow-sm transition hover:border-brand-300 hover:shadow-card"
                    >
                      <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-ink-300">{suggestion.hint}</span>
                      <span className="mt-0.5 block text-[12px] font-semibold text-ink-700 group-hover:text-ink-900">
                        {suggestion.text}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="border-t border-slate-100 bg-white p-3 sm:p-4">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
              className="flex items-end gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 shadow-sm transition focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/10"
            >
              <MessageSquareText className="mb-1.5 h-4 w-4 shrink-0 text-ink-300" />
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                rows={1}
                maxLength={400}
                placeholder="Ask about profit, stock, expenses or best sellers…"
                className="max-h-28 min-h-[26px] flex-1 resize-none border-0 bg-transparent py-1 text-[13px] text-ink-900 outline-none placeholder:text-slate-400"
                aria-label="Ask the AI assistant"
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                aria-label="Send question"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </form>
            <div className="mt-2 flex items-center justify-between px-1 text-[10px] text-ink-300">
              <span>Enter to send · Shift + Enter for a new line</span>
              <span>{input.length}/400</span>
            </div>
          </div>
        </Card>

        <div className="hidden space-y-4 xl:block">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-brand-600" />
              <h3 className="text-[13px] font-bold text-ink-900">What I can see</h3>
            </div>
            <ul className="mt-3 space-y-2.5 text-[11.5px] leading-relaxed text-ink-500">
              {[
                'Completed and voided sales with line items',
                'Cost prices, margins and net profit',
                'Stock levels, reorder thresholds and stock value',
                'Operating expenses by category',
                'Payment methods and staff performance',
              ].map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-400" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[10.5px] leading-relaxed text-ink-400">
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
              Answers stay inside this browser and never leave your server. No external AI provider is called.
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-[13px] font-bold text-ink-900">Prompt library</h3>
            <div className="mt-3 space-y-1.5">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion.text}
                  type="button"
                  onClick={() => void submit(suggestion.text)}
                  className="w-full rounded-lg px-2.5 py-2 text-left text-[11.5px] font-medium text-ink-600 transition hover:bg-slate-100 hover:text-ink-900"
                >
                  {suggestion.text}
                </button>
              ))}
            </div>
          </Card>

          <p className="px-1 text-[10px] leading-relaxed text-ink-300">
            Last query {messages.filter((message) => message.role === 'user').length} · assistant responses are generated
            from deterministic SQL-backed intents for reproducible numbers.
          </p>
        </div>
      </div>
    </AdminGate>
  );
}
