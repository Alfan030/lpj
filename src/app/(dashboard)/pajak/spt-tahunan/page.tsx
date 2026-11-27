'use client';

import { useEffect, useMemo } from 'react';
import { useStore } from '@/store/useStore';
import { SptTahunanModule } from '@/components/SptTahunanModule';
import type { FixedAssetRecord } from '@/lib/sptCoretaxEngine';

export default function SptTahunanPage() {
  const companySettings = useStore((state) => state.companySettings);
  const journals = useStore((state) => state.journals);
  const coas = useStore((state) => state.coas);
  const fixedAssets = useStore((state) => state.fixedAssets);

  const fetchCompanySettings = useStore((state) => state.fetchCompanySettings);
  const fetchJournals = useStore((state) => state.fetchJournals);
  const fetchCoas = useStore((state) => state.fetchCoas);
  const fetchFixedAssets = useStore((state) => state.fetchFixedAssets);

  useEffect(() => {
    fetchCompanySettings();
    fetchJournals();
    fetchCoas();
    fetchFixedAssets();
  }, [fetchCompanySettings, fetchJournals, fetchCoas, fetchFixedAssets]);

  const { initialTurnover, initialCogs, initialOperatingExpenses } = useMemo(() => {
    let turnover = 0;
    let cogs = 0;
    let opex = 0;

    journals.forEach((j) => {
      const acc = coas.find((c) => c.kode_akun === j.kode_akun);
      const amount = Number(j.nominal) || 0;
      if (acc?.kelompok === 'Pendapatan' || j.kode_akun?.startsWith('4-')) {
        turnover += j.tipe_mutasi === 'KREDIT' ? amount : -amount;
      } else if (acc?.kelompok === 'HPP' || j.kode_akun === '5-0001') {
        cogs += j.tipe_mutasi === 'DEBIT' ? amount : -amount;
      } else if (
        (acc?.kelompok === 'Beban' || j.kode_akun?.startsWith('5-')) &&
        j.kode_akun !== '5-0001' &&
        j.kode_akun !== '5-9001'
      ) {
        opex += j.tipe_mutasi === 'DEBIT' ? amount : -amount;
      }
    });

    return {
      initialTurnover: Math.max(0, turnover),
      initialCogs: Math.max(0, cogs),
      initialOperatingExpenses: Math.max(0, opex),
    };
  }, [journals, coas]);

  const mappedAssets: FixedAssetRecord[] = useMemo(
    () =>
      fixedAssets.map((a) => ({
        assetCode: a.asset_code,
        assetName: a.asset_name,
        acquisitionDate: a.acquisition_date,
        acquisitionCost: a.acquisition_cost,
        residualValue: a.residual_value,
        commercialLifeYears: a.commercial_life_years,
        fiscalGroup: a.fiscal_group,
      })),
    [fixedAssets]
  );

  return (
    <SptTahunanModule
      companyName={companySettings.company_name}
      npwp16={companySettings.npwp_16}
      initialTurnover={initialTurnover}
      initialCogs={initialCogs}
      initialOperatingExpenses={initialOperatingExpenses}
      initialAssets={mappedAssets}
    />
  );
}
