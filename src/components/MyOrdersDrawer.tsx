import { Calendar, CheckCircle2, Clock, CreditCard, FileText, X } from 'lucide-react';
import type { OrderRecord } from '../types';

interface MyOrdersDrawerProps {
  isOpen: boolean;
  orders: OrderRecord[];
  onClose: () => void;
  onResumeOrder: (order: OrderRecord) => void;
}

export function MyOrdersDrawer({
  isOpen,
  orders,
  onClose,
  onResumeOrder,
}: MyOrdersDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0B262A]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-orders-title"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#184C52]/10 bg-[#EFF5F5] px-6 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#619092]">
              Mi cuenta ConVoz
            </p>
            <h2 id="my-orders-title" className="font-serif text-xl font-semibold text-[#102A2E]">
              Mis contrataciones y citas
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="rounded-xl p-2 text-[#395559] transition hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#184C52]/25 bg-[#FAF8F4] p-8 text-center">
              <p className="font-serif text-lg font-medium text-[#102A2E]">
                Todavía no registraste contrataciones
              </p>
              <p className="mt-1.5 text-sm text-[#5C7579]">
                Elegí cualquiera de nuestros 3 servicios en la página principal para comenzar.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const isPaid = order.paymentStatus === 'paid';
              const isScheduled = order.bookingStatus === 'scheduled';

              return (
                <article
                  key={order.id}
                  className="rounded-2xl border border-[#184C52]/15 bg-white p-4 shadow-xs transition hover:border-[#184C52]/35"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-[#619092]">{order.orderCode}</span>
                      <h3 className="font-serif text-base font-semibold text-[#102A2E]">
                        {order.productName}
                      </h3>
                      <p className="text-xs text-[#5C7579]">
                        {order.variantLabel} · {order.priceDisplay}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        isScheduled
                          ? 'bg-emerald-100 text-emerald-900'
                          : isPaid
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {isScheduled ? 'Agendada' : isPaid ? 'Pagada' : 'Pago pendiente'}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1 border-t border-[#184C52]/10 pt-2.5 text-xs text-[#395559]">
                    <p>
                      <strong>Titular:</strong> {order.firstName} {order.lastName} ({order.country})
                    </p>
                    <p>
                      <strong>Contacto:</strong> {order.fullPhone} · {order.email}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onResumeOrder(order);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#184C52] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0F3135]"
                    >
                      {isScheduled ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Ver confirmación y PDF
                        </>
                      ) : isPaid ? (
                        <>
                          <Calendar className="h-3.5 w-3.5" />
                          Agendar en Google Calendar
                        </>
                      ) : (
                        <>
                          <CreditCard className="h-3.5 w-3.5" />
                          Continuar al pago dLocal Go
                        </>
                      )}
                    </button>
                    {isScheduled && (
                      <a
                        href="/api/terms-pdf"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#184C52]/20 px-3 py-2 text-xs font-semibold text-[#184C52] hover:bg-[#EFF5F5]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        PDF
                      </a>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="border-t border-[#184C52]/10 bg-[#FAF8F4] px-6 py-3.5 text-xs text-[#5C7579]">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#184C52]" />
            Tus solicitudes se sincronizan en tiempo real con tu cuenta.
          </span>
        </div>
      </div>
    </div>
  );
}
