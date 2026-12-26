import { CalendarCheck2, Mail, ShieldCheck, X } from 'lucide-react';

export interface WorkspaceConfirmDetails {
  title: string;
  actionLabel: string;
  targetDescription: string;
  affectedItemsCount: number;
  extraNotes?: string;
  confirmLabel: string;
}

interface WorkspaceConfirmModalProps {
  details: WorkspaceConfirmDetails | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function WorkspaceConfirmModal({
  details,
  busy = false,
  onConfirm,
  onCancel,
}: WorkspaceConfirmModalProps) {
  if (!details) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0B262A]/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-confirm-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#184C52]/20 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EFF5F5] text-[#184C52]">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="workspace-confirm-title"
                className="font-serif text-xl font-semibold text-[#102A2E]"
              >
                {details.title}
              </h3>
              <p className="text-xs font-medium uppercase tracking-wider text-[#619092]">
                Confirmación antes de ejecutar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Cerrar confirmación"
            className="rounded-lg p-1.5 text-[#5C7579] transition hover:bg-[#EFF5F5] hover:text-[#102A2E]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-3 rounded-xl border border-[#184C52]/15 bg-[#FAF8F4] p-4 text-sm text-[#102A2E]">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wide text-[#5C7579]">
              Acción exacta
            </span>
            <p className="mt-0.5 font-medium">{details.actionLabel}</p>
          </div>
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wide text-[#5C7579]">
              Destino / Detalle
            </span>
            <p className="mt-0.5 font-medium">{details.targetDescription}</p>
          </div>
          <div className="flex items-center justify-between border-t border-[#184C52]/10 pt-2.5 text-xs text-[#395559]">
            <span className="inline-flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-[#184C52]" />
              Elementos afectados: <strong>{details.affectedItemsCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1 text-[#184C52]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Confirmación explícita
            </span>
          </div>
          {details.extraNotes && (
            <p className="border-t border-[#184C52]/10 pt-2 text-xs text-[#395559]">
              {details.extraNotes}
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-xl border border-[#184C52]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#184C52] transition hover:bg-[#EFF5F5] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-xl bg-[#184C52] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0F3135] disabled:opacity-50"
          >
            {busy ? 'Procesando...' : details.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
