export interface ProductVariant {
  id: string;
  label: string;
  shortLabel: string;
  price: number;
  priceDisplay: string;
  description: string;
}

export interface Product {
  id: string;
  orderIndex: number;
  badge: string;
  name: string;
  tagline: string;
  description: string;
  durationMinutes: number;
  price: number;
  currency: string;
  priceDisplay: string;
  ctaLabel: string;
  highlights: string[];
  variants: ProductVariant[];
  active: boolean;
}

export interface OrderRecord {
  id: string;
  ownerId: string;
  orderCode: string;
  productId: string;
  productName: string;
  variantId: string;
  variantLabel: string;
  amount: number;
  currency: string;
  priceDisplay: string;
  durationMinutes: number;
  firstName: string;
  lastName: string;
  phoneCountryCode: string;
  phoneNumber: string;
  fullPhone: string;
  email: string;
  birthDate: string;
  country: string;
  notes: string;
  paymentStatus: 'pending_payment' | 'paid' | 'failed';
  paymentProvider: string;
  paymentReference: string;
  paymentUrl: string;
  paidAt: string;
  bookingStatus: 'unscheduled' | 'scheduled';
  bookingId: string;
  emailConfirmationStatus: 'pending' | 'sent_gmail' | 'sent_smtp' | 'ready';
  createdAt: string;
  updatedAt: string;
}

export interface BookingRecord {
  id: string;
  ownerId: string;
  orderId: string;
  orderCode: string;
  productId: string;
  productName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  slotKey: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  googleCalendarEventId: string;
  googleCalendarHtmlLink: string;
  emailSent: boolean;
  emailDeliveryMethod: string;
  emailSentAt: string;
  gmailMessageId: string;
  termsPdfAttached: boolean;
  createdAt: string;
}

export interface TimeSlot {
  slotKey: string;
  timeLabel: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  available: boolean;
  busyInGoogleCalendar?: boolean;
}

export interface DaySlots {
  date: string;
  label: string;
  slots: TimeSlot[];
}

export interface EmailPreparedPayload {
  sentByServer: boolean;
  deliveryMethod: string;
  to: string;
  subject: string;
  textBody: string;
  slotFormatted: string;
  pdfFilename: string;
  pdfBase64: string;
}
