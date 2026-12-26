export const DEFAULT_PRODUCTS = [
  {
    id: 'llamadas-agendadas',
    orderIndex: 1,
    badge: 'Modalidad 01 · Más elegida',
    name: 'Llamadas Agendadas',
    tagline: 'Charlas telefónicas cálidas de 20 minutos, a tu ritmo.',
    description:
      'Agendás una llamada con nuestros profesionales para charlar de lo que quieras, 1, 2 o 3 veces por semana, con una duración de 20 minutos por llamada. Ofrecemos paquetes de 3, 6 o 9 llamadas y vos elegís el día y horario en Google Calendar.',
    durationMinutes: 20,
    price: 100,
    currency: 'USD',
    priceDisplay: 'Desde USD 100',
    ctaLabel: 'Adquirir Llamadas Agendadas',
    highlights: [
      'Llamadas telefónicas de 20 minutos con escucha activa',
      'Frecuencia flexible: 1, 2 o 3 veces por semana',
      'Reserva directa en slots disponibles de Google Calendar',
      'Confidencialidad absoluta y respaldo especializado',
    ],
    variants: [
      {
        id: 'llamadas-3',
        label: 'Paquete Inicial — 3 Llamadas',
        shortLabel: '3 Llamadas',
        price: 100,
        priceDisplay: 'USD 100',
        description: '3 charlas telefónicas de 20 minutos.',
      },
      {
        id: 'llamadas-6',
        label: 'Recomendado — 6 Llamadas',
        shortLabel: '6 Llamadas',
        price: 200,
        priceDisplay: 'USD 200',
        description: '6 charlas telefónicas de 20 minutos con continuidad semanal.',
      },
      {
        id: 'llamadas-9',
        label: 'Acompañamiento Integral — 9 Llamadas',
        shortLabel: '9 Llamadas',
        price: 300,
        priceDisplay: 'USD 300',
        description: '9 charlas telefónicas de 20 minutos para sostener el vínculo.',
      },
    ],
    active: true,
  },
  {
    id: 'recordatorios-programados',
    orderIndex: 2,
    badge: 'Modalidad 02 · Organización diaria',
    name: 'Recordatorios Programados',
    tagline: 'Avisos amables y puntuales para lo que más importa.',
    description:
      'Te llamamos para recordarte la hora de tus medicamentos, el momento de prepararte para un turno médico, cumpleaños o cualquier compromiso clave. Incluye paquete de 5 recordatorios telefónicos coordinados desde el primer minuto.',
    durationMinutes: 15,
    price: 100,
    currency: 'USD',
    priceDisplay: 'USD 100',
    ctaLabel: 'Adquirir Recordatorios Programados',
    highlights: [
      'Paquete de 5 recordatorios telefónicos personalizados',
      'Medicación, turnos médicos, eventos o fechas importantes',
      'Trato amable, claro y respetuoso en cada llamada',
      'Confirmación de agenda y respaldo por correo electrónico',
    ],
    variants: [
      {
        id: 'recordatorios-5',
        label: 'Paquete de 5 Recordatorios',
        shortLabel: '5 Recordatorios',
        price: 100,
        priceDisplay: 'USD 100',
        description: '5 llamadas programadas de recordatorio personalizado.',
      },
    ],
    active: true,
  },
  {
    id: 'chequeos-periodicos',
    orderIndex: 3,
    badge: 'Modalidad 03 · Tranquilidad familiar',
    name: 'Chequeos Periódicos',
    tagline: 'Verificación de bienestar con protocolo de aviso a familiares.',
    description:
      'Te llamamos periódicamente para confirmar que estés bien. Si por algún motivo no respondés, seguimos insistiendo según protocolo y se lo informamos de inmediato a tus seres queridos para brindar tranquilidad a toda la familia.',
    durationMinutes: 15,
    price: 1000,
    currency: 'USD',
    priceDisplay: 'USD 1.000 / mes',
    ctaLabel: 'Adquirir Chequeos Periódicos',
    highlights: [
      'Llamadas periódicas de verificación de bienestar',
      'Protocolo activo de reintento ante falta de respuesta',
      'Notificación directa a familiares de referencia',
      'Coordinación inicial de agenda vía Google Calendar',
    ],
    variants: [
      {
        id: 'chequeos-mensual',
        label: 'Suscripción Mensual — Chequeos Periódicos',
        shortLabel: 'Plan Mensual',
        price: 1000,
        priceDisplay: 'USD 1.000 / mes',
        description: 'Plan mensual con llamadas periódicas y aviso inmediato a familiares.',
      },
    ],
    active: true,
  },
];

export function findProductAndVariant(products, productId, variantId) {
  const product = products.find((p) => p.id === productId);
  if (!product) return null;
  const variant =
    (product.variants || []).find((v) => v.id === variantId) ||
    (product.variants && product.variants[0]) || {
      id: product.id,
      label: product.name,
      shortLabel: product.name,
      price: product.price,
      priceDisplay: product.priceDisplay,
      description: product.description,
    };
  return { product, variant };
}
