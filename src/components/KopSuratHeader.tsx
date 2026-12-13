import React from 'react';
import { CooperativeSettings } from '../types';
import { CooperativeLogo } from './CooperativeLogo';

export function KopSuratHeader({
  settings,
  subtitle,
}: {
  settings: CooperativeSettings;
  subtitle?: string;
}) {
  return (
    <div className="border-b-2 border-slate-900 pb-3 mb-5">
      <div className="flex items-center gap-4">
        <CooperativeLogo className="w-12 h-12 shrink-0" />
        <div className="flex-1 text-center pr-12">
          <p className="font-display text-lg font-bold tracking-tight text-[#0B4F3B] uppercase">
            {settings.name}
          </p>
          {settings.legalNumber && (
            <p className="text-xs text-slate-600 mt-0.5">
              Badan Hukum: {settings.legalNumber}
            </p>
          )}
          <p className="text-xs text-slate-600 mt-0.5">
            {settings.address}
            {settings.phone ? ` · Telp. ${settings.phone}` : ''}
            {settings.email ? ` · ${settings.email}` : ''}
          </p>
        </div>
      </div>
      {subtitle && (
        <div className="mt-3 pt-2 border-t border-slate-300 text-center">
          <p className="text-sm font-semibold text-slate-900">{subtitle}</p>
        </div>
      )}
    </div>
  );
}
