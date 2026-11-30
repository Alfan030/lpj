'use client';

import { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/providers/AuthProvider';
import { useStore } from '@/store/useStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Download, FileSpreadsheet, Loader2, Minus, Paperclip, Send } from 'lucide-react';
import { toast } from 'sonner';

interface PendingConfirmation {
  toolName: string;
  args: Record<string, any>;
  summaryText: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  draft?: {
    id: string;
    docNumber: string;
    pdfUrl: string;
    excelUrl: string;
  };
  pendingConfirmation?: PendingConfirmation;
}

export function FloatingAiAssistant() {
  const { user, loading: authLoading } = useAuth();
  const kopUrl = useStore((s) => s.kopUrl);
  const companySettings = useStore((s) => s.companySettings);

  const [isOpen, setIsOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Halo! Saya Asisten AI LontarERP. Ketik perintah (cek harga barang, input pembelian, cek invoice belum bayar, buat draft dokumen) atau lampirkan file PO.',
      timestamp: new Date().toISOString(),
    },
  ]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen]);

  if (authLoading || !user) return null;

  const logoSrc = (companySettings as any)?.letterhead_url || kopUrl || '/logo-lontar.png';

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: String(Date.now()),
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInputText('');
    setSending(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: nextMessages.slice(-4).map((m) => ({
            role: m.role,
            text: m.text,
            timestamp: m.timestamp,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Gagal memproses pesan.');

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: json.reply || 'Selesai.',
          timestamp: new Date().toISOString(),
          draft: json.draft,
          pendingConfirmation: json.pendingConfirmation,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: `Gagal: ${err?.message || 'Terjadi kesalahan.'}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (msgId: string, confirm: PendingConfirmation | null) => {
    if (sending) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, pendingConfirmation: undefined } : m))
    );
    if (!confirm) {
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now()),
          role: 'assistant',
          text: '❌ Aksi dibatalkan.',
          timestamp: new Date().toISOString(),
        },
      ]);
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmAction: { toolName: confirm.toolName, args: confirm.args } }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Gagal menjalankan aksi.');
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: json.reply || 'Aksi selesai.',
          timestamp: new Date().toISOString(),
          draft: json.draft,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: `Gagal: ${err?.message || 'Terjadi kesalahan.'}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleUploadPo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || sending) return;

    setMessages((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        role: 'user',
        text: `Mengunggah PO: ${file.name}`,
        timestamp: new Date().toISOString(),
      },
    ]);
    setSending(true);

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Gagal membaca file PO.');

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: json.reply || 'PO diproses.',
          timestamp: new Date().toISOString(),
          draft: json.draft,
        },
      ]);
    } catch (err: any) {
      toast.error(err?.message || 'Gagal membaca PO.');
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          role: 'assistant',
          text: `Gagal memproses PO: ${err?.message || 'Format tidak didukung.'}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
      if (e.target) e.target.value = '';
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        aria-label="Buka Asisten AI LontarERP"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-5 right-5 z-50 w-14 h-14 rounded-full bg-white border-2 border-primary shadow-lg hover:scale-105 transition-transform flex items-center justify-center overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoSrc}
          alt="Logo Asisten AI LontarERP"
          className="w-10 h-10 object-contain"
        />
      </button>
    );
  }

  return (
    <section
      aria-label="Asisten AI LontarERP"
      className="fixed bottom-5 right-5 z-50 w-[360px] sm:w-[400px] max-w-[calc(100vw-2rem)] h-[520px] max-h-[calc(100vh-3rem)] rounded-2xl border border-border bg-card text-card-foreground shadow-2xl flex flex-col overflow-hidden"
    >
      <header className="px-4 py-3 border-b border-border bg-muted/50 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-white border border-border flex items-center justify-center overflow-hidden shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoSrc} alt="Logo Perusahaan" className="w-6 h-6 object-contain" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-foreground truncate">Asisten AI LontarERP</h2>
            <p className="text-[11px] text-muted-foreground truncate">Siap bantu transaksi &amp; PO</p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Perkecil asisten AI"
          onClick={() => setIsOpen(false)}
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </Button>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-3 py-2 whitespace-pre-wrap leading-relaxed ${
                m.role === 'user'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-foreground border border-border'
              }`}
            >
              {m.text}
            </div>
            {m.pendingConfirmation && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-[11px] px-2.5"
                  disabled={sending}
                  onClick={() => handleConfirmAction(m.id, m.pendingConfirmation!)}
                >
                  ✅ Ya, Jalankan
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px] px-2.5"
                  disabled={sending}
                  onClick={() => handleConfirmAction(m.id, null)}
                >
                  ❌ Batal
                </Button>
              </div>
            )}
            {m.draft && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <a
                  href={m.draft.pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <Download className="w-3 h-3" aria-hidden="true" /> PDF {m.draft.docNumber}
                </a>
                <a
                  href={m.draft.excelUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[11px] font-medium hover:bg-muted"
                >
                  <FileSpreadsheet className="w-3 h-3 text-emerald-600" aria-hidden="true" /> Excel
                </a>
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span>Memproses...</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSendText} className="p-2.5 border-t border-border flex items-center gap-1.5 bg-background">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv"
          className="hidden"
          onChange={handleUploadPo}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Lampirkan file PO"
          disabled={sending}
          onClick={() => fileInputRef.current?.click()}
        >
          <Paperclip className="w-4 h-4" aria-hidden="true" />
        </Button>
        <Input
          aria-label="Ketik perintah untuk Asisten AI"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Ketik perintah atau upload PO..."
          disabled={sending}
          className="h-9 text-xs"
        />
        <Button type="submit" size="icon-sm" aria-label="Kirim pesan" disabled={sending || !inputText.trim()}>
          <Send className="w-4 h-4" aria-hidden="true" />
        </Button>
      </form>
    </section>
  );
}
