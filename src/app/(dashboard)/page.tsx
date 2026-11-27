'use client';

import { useStore } from '@/store/useStore';
import { useEffect, useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { formatRupiah } from '@/utils/format';
import {
  Plus,
  Wallet,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
  AlertCircle,
  Loader2,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { useAuth } from '@/providers/AuthProvider';

export default function DashboardPage() {
  const { role } = useAuth();
  const journals = useStore((state) => state.journals);
  const journalsLoading = useStore((state) => state.journalsLoading);
  const journalsError = useStore((state) => state.journalsError);
  const clients = useStore((state) => state.clients);
  const clientsLoading = useStore((state) => state.clientsLoading);
  const clientsError = useStore((state) => state.clientsError);
  const documents = useStore((state) => state.documents);
  const documentsLoading = useStore((state) => state.documentsLoading);
  const documentsError = useStore((state) => state.documentsError);

  const fetchJournals = useStore((state) => state.fetchJournals);
  const fetchClients = useStore((state) => state.fetchClients);
  const fetchDocuments = useStore((state) => state.fetchDocuments);

  useEffect(() => {
    fetchJournals();
    fetchClients();
    fetchDocuments();
  }, [fetchJournals, fetchClients, fetchDocuments]);

  const handleRetryAll = () => {
    fetchJournals();
    fetchClients();
    fetchDocuments();
  };

  const { chartData, totalIncome, totalExpense, saldoKas, hasChartActivity } = useMemo(() => {
    const monthlyData: Record<string, { income: number; expense: number; timestamp: number }> = {};
    let tIncome = 0;
    let tExpense = 0;

    journals.forEach((j) => {
      const date = new Date(j.tanggal_transaksi);
      const month = date.toLocaleString('id-ID', { month: 'short', year: 'numeric' });
      if (!monthlyData[month]) {
        monthlyData[month] = { income: 0, expense: 0, timestamp: date.getTime() };
      }

      if (j.kode_akun === '1-1001') {
        if (j.tipe_mutasi === 'DEBIT') {
          monthlyData[month].income += Number(j.nominal) || 0;
          tIncome += Number(j.nominal) || 0;
        } else if (j.tipe_mutasi === 'KREDIT') {
          monthlyData[month].expense += Number(j.nominal) || 0;
          tExpense += Number(j.nominal) || 0;
        }
      }
    });

    const data = Object.keys(monthlyData)
      .sort((a, b) => monthlyData[a].timestamp - monthlyData[b].timestamp)
      .map((month) => ({
        name: month,
        Pemasukan: monthlyData[month].income,
        Pengeluaran: monthlyData[month].expense,
      }))
      .slice(-6);

    return {
      chartData: data,
      totalIncome: tIncome,
      totalExpense: tExpense,
      saldoKas: tIncome - tExpense,
      hasChartActivity: data.some((d) => d.Pemasukan > 0 || d.Pengeluaran > 0),
    };
  }, [journals]);

  const isLoadingInitial =
    (journalsLoading || documentsLoading || clientsLoading) &&
    journals.length === 0 &&
    documents.length === 0 &&
    clients.length === 0;

  const combinedError = journalsError || documentsError || clientsError;

  const recentDocuments = documents.slice(0, 5);
  const recentJournals = journals.filter((j) => j.kode_akun === '1-1001').slice(0, 5);
  const unpaidInvoices = documents.filter(
    (doc) => doc.tipe_dokumen === 'Invoice' && doc.status_pembayaran === 'Belum Dibayar'
  );
  const totalPiutang = unpaidInvoices.reduce((acc, inv) => acc + (Number(inv.grand_total) || 0), 0);

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Ringkasan Operasional
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Posisi kas buku besar, piutang invoice aktif, dan dokumen transaksi terbaru.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {role === 'admin' && (
            <Link
              href="/invoice"
              className="inline-flex items-center justify-center min-h-11 sm:min-h-10 gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Buat Invoice
            </Link>
          )}
          <Link
            href="/keuangan"
            className="inline-flex items-center justify-center min-h-11 sm:min-h-10 gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
          >
            <Wallet className="w-4 h-4" aria-hidden="true" /> Catat Jurnal Kas
          </Link>
        </div>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Gagal memuat sebagian data ringkasan</p>
              <p className="text-xs text-muted-foreground mt-0.5">{combinedError}</p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleRetryAll}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" /> Muat Ulang
          </Button>
        </div>
      )}

      {isLoadingInitial ? (
        <div
          role="status"
          className="rounded-xl border border-border bg-card p-12 flex flex-col items-center justify-center gap-3 text-center"
        >
          <Loader2 className="w-7 h-7 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm font-medium text-muted-foreground">
            Memuat posisi kas, tagihan, dan dokumen terbaru...
          </p>
        </div>
      ) : (
        <>
          {unpaidInvoices.length > 0 && (
            <section
              aria-label="Tindak lanjut tagihan belum lunas"
              className="rounded-xl border border-amber-300 dark:border-amber-800 bg-[#fef3c7]/60 dark:bg-[#78350f]/30 p-4 sm:p-5 border-l-4 border-l-[#b45309] dark:border-l-amber-400 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#92400e] dark:text-[#fde68a]">
                    {unpaidInvoices.length} Invoice Menunggu Pelunasan
                  </h2>
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-[#fef3c7] text-[#92400e] dark:bg-[#78350f] dark:text-[#fde68a] border border-amber-300 dark:border-amber-700">
                    Total {formatRupiah(totalPiutang)}
                  </span>
                </div>
                <p className="text-sm text-[#92400e] dark:text-amber-100/90 mt-1">
                  Unggah bukti transfer pelanggan untuk mencatat penerimaan kas otomatis ke akun Kas &amp; Bank.
                </p>
              </div>
              <Link
                href="/pembayaran"
                className="inline-flex items-center justify-center shrink-0 min-h-11 sm:min-h-10 px-4 py-2 rounded-lg bg-[#b45309] hover:bg-[#92400e] text-white text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none"
              >
                Konfirmasi Pembayaran
              </Link>
            </section>
          )}

          <section aria-label="Metrik keuangan utama" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-primary text-primary-foreground rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="flex justify-between items-center mb-4">
                <span className="text-sm font-medium opacity-90">Kas &amp; Bank (1-1001)</span>
                <Wallet className="w-5 h-5 opacity-85 shrink-0" aria-hidden="true" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums truncate">
                  {formatRupiah(saldoKas)}
                </div>
                <p className="text-xs opacity-85 mt-2">Selisih mutasi debit dan kredit kas</p>
              </div>
            </div>

            <div className="bg-card text-card-foreground rounded-xl p-5 border border-border shadow-xs flex flex-col justify-between">
              <div className="flex justify-between items-center mb-4">
                <span className="text-sm font-medium text-muted-foreground">Piutang Belum Tertagih</span>
                <FileText className="w-5 h-5 text-[#b45309] dark:text-amber-400 shrink-0" aria-hidden="true" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-foreground truncate">
                  {formatRupiah(totalPiutang)}
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Dari {unpaidInvoices.length} invoice berstatus belum dibayar
                </p>
              </div>
            </div>

            <div className="bg-card text-card-foreground rounded-xl p-5 border border-border shadow-xs flex flex-col justify-between">
              <div className="flex justify-between items-center mb-4">
                <span className="text-sm font-medium text-muted-foreground">Total Kas Masuk</span>
                <ArrowDownRight className="w-5 h-5 text-[#065f46] dark:text-[#6ee7b7] shrink-0" aria-hidden="true" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-foreground truncate">
                  {formatRupiah(totalIncome)}
                </div>
                <p className="text-xs text-muted-foreground mt-2">Akumulasi debit akun 1-1001</p>
              </div>
            </div>

            <div className="bg-card text-card-foreground rounded-xl p-5 border border-border shadow-xs flex flex-col justify-between">
              <div className="flex justify-between items-center mb-4">
                <span className="text-sm font-medium text-muted-foreground">Total Kas Keluar</span>
                <ArrowUpRight className="w-5 h-5 text-destructive shrink-0" aria-hidden="true" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-foreground truncate">
                  {formatRupiah(totalExpense)}
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Akumulasi kredit akun 1-1001 &bull; {clients.length} klien terdaftar
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-5">
              <section className="bg-card text-card-foreground rounded-xl p-5 sm:p-6 border border-border shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-foreground">
                      Arus Kas Masuk vs Keluar (Maksimal 6 Bulan Terakhir)
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Perbandingan bulanan berdasarkan mutasi akun Kas &amp; Bank (1-1001).
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs font-medium text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-xs bg-[var(--chart-1)]" aria-hidden="true" />
                      Pemasukan
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-xs bg-[var(--chart-2)]" aria-hidden="true" />
                      Pengeluaran
                    </span>
                  </div>
                </div>

                {!hasChartActivity ? (
                  <div className="h-[220px] flex flex-col items-center justify-center text-center border border-dashed border-border rounded-lg p-6">
                    <p className="text-sm font-medium text-foreground">
                      Belum ada mutasi kas untuk digambarkan pada grafik
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                      Catat penerimaan atau pengeluaran pertama Anda agar perbandingan bulanan tampil di sini.
                    </p>
                    <Link
                      href="/keuangan"
                      className="inline-flex items-center justify-center min-h-10 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
                    >
                      Buka Modul Keuangan
                    </Link>
                  </div>
                ) : (
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barSize={28}>
                        <XAxis
                          dataKey="name"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                          dy={8}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          width={72}
                          tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                          tickFormatter={(val) =>
                            val >= 1_000_000 ? `${(val / 1_000_000).toFixed(0)}jt` : `${val}`
                          }
                        />
                        <Tooltip
                          cursor={{ fill: 'var(--muted)' }}
                          contentStyle={{
                            borderRadius: '8px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--popover)',
                            color: 'var(--popover-foreground)',
                          }}
                          formatter={(value: any) => formatRupiah(Number(value))}
                        />
                        <Bar dataKey="Pemasukan" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="Pengeluaran" fill="var(--chart-2)" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              <section className="bg-card text-card-foreground rounded-xl p-5 sm:p-6 border border-border shadow-xs">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-base sm:text-lg font-bold text-foreground">
                    Mutasi Kas Terakhir
                  </h2>
                  <Link
                    href="/keuangan"
                    className="inline-flex items-center min-h-10 px-3 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
                  >
                    Lihat Jurnal Lengkap
                  </Link>
                </div>

                {recentJournals.length === 0 ? (
                  <div className="text-center border border-dashed border-border rounded-lg py-8 px-4">
                    <p className="text-sm font-medium text-foreground">Belum ada transaksi kas tercatat</p>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                      Setiap kas masuk, kas keluar, maupun pelunasan invoice akan muncul pada daftar ini.
                    </p>
                    <Link
                      href="/keuangan"
                      className="inline-flex items-center justify-center min-h-10 px-3.5 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground"
                    >
                      Catat Transaksi Pertama
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {recentJournals.map((j) => {
                      const isDebit = j.tipe_mutasi === 'DEBIT';
                      return (
                        <div key={j.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              aria-hidden="true"
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                isDebit
                                  ? 'bg-[#d1fae5] text-[#065f46] dark:bg-[#064e3b] dark:text-[#6ee7b7]'
                                  : 'bg-destructive/15 text-destructive'
                              }`}
                            >
                              {isDebit ? (
                                <ArrowDownRight className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground truncate">
                                {j.keterangan || 'Tanpa keterangan'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {new Date(j.tanggal_transaksi).toLocaleDateString('id-ID')} &bull;{' '}
                                {isDebit ? 'Kas Masuk' : 'Kas Keluar'}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`text-sm font-bold font-mono tabular-nums shrink-0 ${
                              isDebit ? 'text-[#065f46] dark:text-[#6ee7b7]' : 'text-destructive'
                            }`}
                          >
                            {isDebit ? '+' : '-'}
                            {formatRupiah(j.nominal)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            <section className="bg-card text-card-foreground rounded-xl p-5 sm:p-6 border border-border shadow-xs h-fit">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="text-base sm:text-lg font-bold text-foreground">Dokumen Terbaru</h2>
                <Link
                  href="/arsip"
                  className="inline-flex items-center whitespace-nowrap min-h-10 px-3 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors"
                >
                  Buka Arsip
                </Link>
              </div>

              {recentDocuments.length === 0 ? (
                <div className="text-center border border-dashed border-border rounded-lg py-8 px-4">
                  <p className="text-sm font-medium text-foreground">Belum ada dokumen diterbitkan</p>
                  <p className="text-xs text-muted-foreground mt-1 mb-3">
                    Terbitkan Invoice, Surat Jalan, atau Surat Penawaran untuk mulai mengarsipkan dokumen.
                  </p>
                  {role === 'admin' && (
                    <Link
                      href="/invoice"
                      className="inline-flex items-center justify-center min-h-10 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90"
                    >
                      Buat Invoice Baru
                    </Link>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {recentDocuments.map((doc) => (
                    <div key={doc.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-muted text-foreground">
                            {doc.tipe_dokumen}
                          </span>
                          <span className="text-sm font-bold text-foreground font-mono truncate">
                            {doc.nomor_internal}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 truncate">
                          {doc.clients?.nama_perusahaan || 'Klien tidak diketahui'} &bull;{' '}
                          {new Date(doc.tanggal_dokumen).toLocaleDateString('id-ID')}
                        </p>
                      </div>
                      <Link
                        href={`/cetak/${doc.id}`}
                        target="_blank"
                        aria-label={`Buka cetakan ${doc.nomor_internal}`}
                        className="inline-flex items-center justify-center size-10 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                      >
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
