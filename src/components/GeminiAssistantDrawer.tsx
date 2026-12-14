import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { t } from '../i18n/translations.ts';
import type { Language, UserProfile } from '../types/ipsf.ts';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Language;
  userProfile: UserProfile;
}

export const GeminiAssistantDrawer: React.FC<Props> = ({
  open,
  onClose,
  lang,
  userProfile,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text:
        lang === 'ar'
          ? `مرحباً ${userProfile.displayName}. أنا المستشار الذكي لمنصة IPSF. كيف أساعدك اليوم في إدارة الفعاليات، الساعات التطوعية، أو الهيكل التنظيمي؟`
          : `Hello ${userProfile.displayName}. I am your IPSF Operations Advisor. How can I assist with events, volunteer hours, or organizational coordination today?`,
    },
  ]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'general' | 'fast'>('general');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  if (!open) return null;

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);
    setErrorMsg(null);

    try {
      const historyPayload = nextHistory
        .filter((m) => m.id !== 'welcome')
        .slice(0, -1)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await authFetch('/api/gemini/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
          mode,
          language: lang,
          userContext: {
            role: userProfile.role,
            branch: userProfile.orgBranchId || 'Global',
            department: userProfile.orgDepartmentId || 'General',
            verifiedHours: userProfile.verifiedHours,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to get Gemini response.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply || '',
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setSending(false);
    }
  };

  const quickPrompts =
    lang === 'ar'
      ? [
          'اشرح صلاحيات مشرف القسم ومدير الفرع',
          'كيف يتم التحقق من الشهادات الرقمية؟',
          'اقترح خطة لتنظيم فعالية إغاثة ميدانية',
        ]
      : [
          'Explain Section Lead vs Branch Director RBAC',
          'How does public QR certificate verification work?',
          'Outline a rapid humanitarian relief mobilization plan',
        ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end">
      <aside className="w-full max-w-md bg-white dark:bg-slate-900 border-s border-slate-200 dark:border-slate-800 h-full flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bot className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t(lang, 'aiAssistant')}
              </h3>
              <div className="text-[11px] text-slate-500">
                {mode === 'general' ? 'Gemini 4 Hydrogen' : 'Gemini 3.5 Flash Lite'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md text-[11px]">
              <button
                type="button"
                onClick={() => setMode('general')}
                className={`px-2 py-1 rounded font-medium cursor-pointer ${
                  mode === 'general'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {lang === 'ar' ? 'شامل' : 'General'}
              </button>
              <button
                type="button"
                onClick={() => setMode('fast')}
                className={`px-2 py-1 rounded font-medium cursor-pointer ${
                  mode === 'fast'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {lang === 'ar' ? 'سريع' : 'Fast'}
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-line leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}

          {sending && (
            <div className="text-xs text-slate-400 px-2">{t(lang, 'analyzing')}</div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => void sendMessage(qp)}
              className="text-[11px] px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-md truncate max-w-full cursor-pointer"
            >
              {qp}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              lang === 'ar' ? 'اكتب سؤالك للمستشار الذكي...' : 'Ask IPSF Advisor...'
            }
            className="flex-1 h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="h-10 px-4 text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </div>
  );
};
