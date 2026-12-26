import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, getDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  getAuthBearerHeader,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import { INTERNATIONAL_PHONE_CODES, RESIDENCE_COUNTRIES } from '../data/geo';
import {
  clearAccessToken,
  getAccessToken,
  hasValidAccessToken,
  initGoogleAuth,
  isWorkspaceClientConfigured,
} from '../services/googleAuth';
import {
  buildGoogleCalendarDeepLink,
  createGoogleCalendarEvent,
  fetchGoogleCalendarBusyWindows,
  sendGmailConfirmationWithPdf,
  type BusyWindow,
} from '../services/workspaceApi';
import type {
  BookingRecord,
  DaySlots,
  EmailPreparedPayload,
  OrderRecord,
  Product,
  TimeSlot,
} from '../types';
import { GoogleAuthorizeButton } from './GoogleAuthorizeButton';
import {
  WorkspaceConfirmModal,
  type WorkspaceConfirmDetails,
} from './WorkspaceConfirmModal';

interface AcquisitionModalProps {
  isOpen: boolean;
  products: Product[];
  initialProductId: string;
  initialVariantId?: string;
  resumeOrder?: OrderRecord | null;
  paymentReturnFlag?: { status: string; paymentId?: string } | null;
  currentUser: User | null;
  onClose: () => void;
}

type StepNumber = 1 | 2 | 3 | 4;

function generateOrderCode(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `CV-${datePart}-${rand}`;
}

export function AcquisitionModal({
  isOpen,
  products,
  initialProductId,
  initialVariantId,
  resumeOrder,
  paymentReturnFlag,
  currentUser,
  onClose,
}: AcquisitionModalProps) {
  const [step, setStep] = useState<StepNumber>(1);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId);
  const [selectedVariantId, setSelectedVariantId] = useState<string>(initialVariantId || '');

  // Step 1 customer intake fields (exact requirements)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+598');
  const [customCountryCode, setCustomCountryCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [country, setCountry] = useState('Uruguay');
  const [notes, setNotes] = useState('');

  // Flow state
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [activeBooking, setActiveBooking] = useState<BookingRecord | null>(null);
  const [paymentMode, setPaymentMode] = useState<'api' | 'static_link' | 'sandbox'>('sandbox');
  const [paymentUrl, setPaymentUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [standaloneAuthUrl, setStandaloneAuthUrl] = useState<string | undefined>(undefined);

  // Step 3 Calendar slots
  const [days, setDays] = useState<DaySlots[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);
  const [workspaceConnected, setWorkspaceConnected] = useState(false);
  const [workspaceBusyWindows, setWorkspaceBusyWindows] = useState<BusyWindow[]>([]);
  const [workspaceAlert, setWorkspaceAlert] = useState('');

  // Step 4 Email & PDF
  const [preparedEmail, setPreparedEmail] = useState<EmailPreparedPayload | null>(null);

  // Explicit confirmation modal for Google Calendar / Gmail mutations
  const [confirmModal, setConfirmModal] = useState<{
    details: WorkspaceConfirmDetails;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || products[0],
    [products, selectedProductId]
  );

  const selectedVariant = useMemo(() => {
    if (!selectedProduct) return null;
    return (
      selectedProduct.variants.find((v) => v.id === selectedVariantId) ||
      selectedProduct.variants[0] ||
      null
    );
  }, [selectedProduct, selectedVariantId]);

  const resolvedPhoneCode = useMemo(() => {
    if (phoneCountryCode === 'other') {
      const cleaned = customCountryCode.trim().replace(/\s+/g, '');
      return cleaned ? (cleaned.startsWith('+') ? cleaned : `+${cleaned}`) : '';
    }
    return phoneCountryCode;
  }, [phoneCountryCode, customCountryCode]);

  // Initialize modal state whenever opened or resumed
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setInfoMsg('');
    setStandaloneAuthUrl(undefined);
    setWorkspaceAlert('');
    setWorkspaceConnected(hasValidAccessToken());
    initGoogleAuth();

    if (resumeOrder) {
      setActiveOrder(resumeOrder);
      setSelectedProductId(resumeOrder.productId);
      setSelectedVariantId(resumeOrder.variantId);
      setFirstName(resumeOrder.firstName);
      setLastName(resumeOrder.lastName);
      setEmail(resumeOrder.email);
      setBirthDate(resumeOrder.birthDate);
      setCountry(resumeOrder.country);
      setPaymentUrl(resumeOrder.paymentUrl || '');

      if (resumeOrder.bookingStatus === 'scheduled' && resumeOrder.bookingId) {
        setStep(4);
        void loadExistingBookingAndEmail(resumeOrder.bookingId);
      } else if (resumeOrder.paymentStatus === 'paid') {
        setStep(3);
        void loadAvailableSlots(resumeOrder.durationMinutes);
      } else {
        setStep(2);
        void preparePaymentLink(resumeOrder.id);
      }
      return;
    }

    // Fresh acquisition
    setActiveOrder(null);
    setActiveBooking(null);
    setPreparedEmail(null);
    setSelectedSlot(null);
    setStep(1);
    setSelectedProductId(initialProductId || products[0]?.id || '');
    const prod = products.find((p) => p.id === initialProductId) || products[0];
    setSelectedVariantId(initialVariantId || prod?.variants?.[0]?.id || '');
    if (currentUser?.email && !email) {
      setEmail(currentUser.email);
    }
  }, [isOpen, resumeOrder, initialProductId, initialVariantId]);

  // Auto-validate payment when returning from dLocal Go (?orderId=...&payment=success)
  useEffect(() => {
    if (
      isOpen &&
      resumeOrder &&
      paymentReturnFlag &&
      resumeOrder.paymentStatus !== 'paid' &&
      (paymentReturnFlag.status === 'success' ||
        paymentReturnFlag.status === 'paid' ||
        paymentReturnFlag.status === 'approved')
    ) {
      void handleValidatePayment(resumeOrder.id, false, paymentReturnFlag.paymentId);
    }
  }, [isOpen, resumeOrder, paymentReturnFlag]);

  async function loadExistingBookingAndEmail(bookingId: string) {
    try {
      const snap = await getDoc(doc(db, 'bookings', bookingId));
      if (snap.exists()) {
        setActiveBooking({ id: snap.id, ...(snap.data() as Omit<BookingRecord, 'id'>) });
      }
      const headers = await getAuthBearerHeader();
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      if (res.ok) {
        const data = (await res.json()) as EmailPreparedPayload;
        setPreparedEmail(data);
      }
    } catch (err) {
      console.warn('Could not load booking/email details:', err);
    }
  }

  // Merge Firestore slot occupancy with live Google Calendar FreeBusy busy windows
  const mergedDays = useMemo(() => {
    if (workspaceBusyWindows.length === 0) return days;
    return days.map((day) => ({
      ...day,
      slots: day.slots.map((slot) => {
        const sStart = new Date(slot.startIso).getTime();
        const sEnd = new Date(slot.endIso).getTime();
        const overlapsGoogle = workspaceBusyWindows.some((b) => {
          const bStart = new Date(b.start).getTime();
          const bEnd = new Date(b.end).getTime();
          return sStart < bEnd && sEnd > bStart;
        });
        return {
          ...slot,
          busyInGoogleCalendar: overlapsGoogle,
          available: slot.available && !overlapsGoogle,
        };
      }),
    }));
  }, [days, workspaceBusyWindows]);

  const activeDaySlots = useMemo(() => {
    return mergedDays.find((d) => d.date === selectedDate) || mergedDays[0] || null;
  }, [mergedDays, selectedDate]);

  async function loadAvailableSlots(durationMinutes = 30) {
    setSlotsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/slots?duration=${encodeURIComponent(String(durationMinutes))}`);
      if (!res.ok) throw new Error('No pudimos cargar los horarios disponibles.');
      const data = (await res.json()) as { days: DaySlots[] };
      setDays(data.days || []);
      if (data.days?.length > 0) {
        setSelectedDate(data.days[0].date);
      }
      if (hasValidAccessToken() && data.days?.length > 0) {
        await refreshGoogleFreeBusy(data.days);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error consultando disponibilidad.');
    } finally {
      setSlotsLoading(false);
    }
  }

  async function refreshGoogleFreeBusy(targetDays: DaySlots[]) {
    if (!targetDays.length) return;
    try {
      const firstSlot = targetDays[0].slots[0];
      const lastDay = targetDays[targetDays.length - 1];
      const lastSlot = lastDay.slots[lastDay.slots.length - 1];
      if (!firstSlot || !lastSlot) return;

      const busy = await fetchGoogleCalendarBusyWindows(firstSlot.startIso, lastSlot.endIso);
      setWorkspaceBusyWindows(busy);
      setWorkspaceConnected(true);
      setWorkspaceAlert('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401')) {
        clearAccessToken();
        setWorkspaceConnected(false);
        setWorkspaceAlert(
          'Tu sesión de Google Workspace expiró (401). Volvé a autorizar para sincronizar tu calendario.'
        );
      } else if (
        !msg.includes('Not authenticated') &&
        !msg.includes('interaction_required')
      ) {
        setWorkspaceAlert(msg);
      }
    }
  }

  async function handleConnectGoogleWorkspace() {
    setWorkspaceAlert('');
    if (!isWorkspaceClientConfigured()) {
      setWorkspaceAlert(
        'Falta configurar VITE_GOOGLE_CLIENT_ID con tu OAuth Web Client ID en .env para conectar Google Calendar y Gmail directamente. Mientras tanto podés agendar en los slots disponibles, descargar el PDF y guardar la cita en tu calendario.'
      );
      return;
    }
    try {
      await getAccessToken({ interactive: true });
      setWorkspaceConnected(true);
      if (days.length > 0) {
        await refreshGoogleFreeBusy(days);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setWorkspaceAlert(`No se pudo autorizar Google Workspace: ${msg}`);
    }
  }

  // -------------------------------------------------------------------------
  // STEP 1 -> Save customer data in Firestore (prompt Google Sign-In on save)
  // -------------------------------------------------------------------------
  async function handleStep1Submit(ev: React.FormEvent) {
    ev.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setStandaloneAuthUrl(undefined);

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phoneNumber.replace(/[^\d]/g, '');

    if (cleanFirst.length < 2) return setErrorMsg('Ingresá tu nombre (mínimo 2 caracteres).');
    if (cleanLast.length < 2) return setErrorMsg('Ingresá tu apellido (mínimo 2 caracteres).');
    if (!/^\+\d{1,4}$/.test(resolvedPhoneCode)) {
      return setErrorMsg('Ingresá un código telefónico internacional válido (ej: +598, +54).');
    }
    if (cleanPhone.length < 6 || cleanPhone.length > 15) {
      return setErrorMsg('Ingresá un número celular válido (entre 6 y 15 dígitos sin espacios).');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return setErrorMsg('Ingresá un correo electrónico válido.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      return setErrorMsg('Indicá tu fecha de nacimiento.');
    }
    const dob = new Date(`${birthDate}T00:00:00`);
    if (Number.isNaN(dob.getTime()) || dob > new Date() || dob.getFullYear() < 1900) {
      return setErrorMsg('Ingresá una fecha de nacimiento válida.');
    }
    if (!country.trim()) {
      return setErrorMsg('Seleccioná tu país de residencia.');
    }
    if (!selectedProduct || !selectedVariant) {
      return setErrorMsg('Seleccioná un producto válido.');
    }

    setLoading(true);
    try {
      let user = auth.currentUser;
      if (!user) {
        const authRes = await signInWithGoogle();
        if (!authRes.user) {
          setStandaloneAuthUrl(authRes.standaloneFallbackUrl);
          setErrorMsg(
            authRes.errorMessage ||
              'Iniciá sesión con Google para guardar de forma segura tus datos y continuar al pago.'
          );
          setLoading(false);
          return;
        }
        user = authRes.user;
      }

      const now = new Date().toISOString();
      const orderPayload: Omit<OrderRecord, 'id'> = {
        ownerId: user.uid,
        orderCode: generateOrderCode(),
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        variantId: selectedVariant.id,
        variantLabel: selectedVariant.label,
        amount: selectedVariant.price,
        currency: selectedProduct.currency || 'USD',
        priceDisplay: selectedVariant.priceDisplay,
        durationMinutes: selectedProduct.durationMinutes || 20,
        firstName: cleanFirst,
        lastName: cleanLast,
        phoneCountryCode: resolvedPhoneCode,
        phoneNumber: cleanPhone,
        fullPhone: `${resolvedPhoneCode} ${cleanPhone}`,
        email: cleanEmail,
        birthDate,
        country: country.trim(),
        notes: notes.trim().slice(0, 500),
        paymentStatus: 'pending_payment',
        paymentProvider: 'dlocalgo',
        paymentReference: '',
        paymentUrl: '',
        paidAt: '',
        bookingStatus: 'unscheduled',
        bookingId: '',
        emailConfirmationStatus: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      let docId = '';
      try {
        const ref = await addDoc(collection(db, 'orders'), orderPayload);
        docId = ref.id;
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, 'orders');
      }

      const savedOrder: OrderRecord = { id: docId, ...orderPayload };
      setActiveOrder(savedOrder);
      setStep(2);
      await preparePaymentLink(docId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar tus datos. Por favor intentá nuevamente.'
      );
    } finally {
      setLoading(false);
    }
  }

  // -------------------------------------------------------------------------
  // STEP 2 -> Generate dLocal Go payment link & validate payment
  // -------------------------------------------------------------------------
  async function preparePaymentLink(orderId: string) {
    setLoading(true);
    setErrorMsg('');
    try {
      const headers = await getAuthBearerHeader();
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No pudimos preparar el link de pago de dLocal Go.');
      }
      setPaymentMode(data.mode || 'sandbox');
      setPaymentUrl(data.paymentUrl || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error preparando pago en dLocal Go.');
    } finally {
      setLoading(false);
    }
  }

  async function handleValidatePayment(
    orderId: string,
    sandboxConfirm: boolean,
    paymentId?: string
  ) {
    setLoading(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const headers = await getAuthBearerHeader();
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/validate-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ sandboxConfirm, paymentId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'El pago aún no pudo ser validado.');
      }

      setActiveOrder((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: 'paid',
              paymentReference: data.paymentReference || prev.paymentReference,
              paidAt: data.paidAt || new Date().toISOString(),
            }
          : prev
      );
      setInfoMsg('¡Pago validado correctamente con dLocal Go! Ahora podés elegir tu horario.');
      setStep(3);
      await loadAvailableSlots(activeOrder?.durationMinutes || selectedProduct?.durationMinutes || 20);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pudimos validar el pago.');
    } finally {
      setLoading(false);
    }
  }

  // -------------------------------------------------------------------------
  // STEP 3 -> Confirm appointment slot (with explicit modal before Calendar/Gmail)
  // -------------------------------------------------------------------------
  function requestBookingConfirmation() {
    if (!activeOrder || !selectedSlot) return;
    const slotText = `${activeDaySlots?.label || selectedDate} a las ${selectedSlot.timeLabel} hs (America/Montevideo)`;

    setConfirmModal({
      details: {
        title: 'Confirmar cita y envío de confirmación',
        actionLabel: workspaceConnected
          ? 'Reservar horario, crear evento en Google Calendar y enviar correo con PDF por Gmail'
          : 'Reservar horario en agenda ConVoz y preparar correo de confirmación con PDF',
        targetDescription: `${activeOrder.productName} · ${slotText} · Destinatario: ${activeOrder.email}`,
        affectedItemsCount: workspaceConnected ? 2 : 1,
        extraNotes:
          'Se incluirá el archivo adjunto "Terminos_y_Condiciones_ConVoz.pdf" con el detalle legal y de confidencialidad.',
        confirmLabel: 'Confirmar y agendar cita',
      },
      action: async () => {
        await executeBookingAndConfirmation();
      },
    });
  }

  async function executeBookingAndConfirmation() {
    if (!activeOrder || !selectedSlot) return;
    setErrorMsg('');
    setInfoMsg('');
    const headers = await getAuthBearerHeader();

    // 1. Atomically reserve slot in Firestore (prevents double-booking)
    const bookRes = await fetch(`/api/orders/${encodeURIComponent(activeOrder.id)}/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        slotKey: selectedSlot.slotKey,
        startIso: selectedSlot.startIso,
        endIso: selectedSlot.endIso,
        timeZone: selectedSlot.timeZone,
      }),
    });
    const bookData = await bookRes.json();
    if (!bookRes.ok) {
      throw new Error(bookData.error || 'No pudimos reservar el horario seleccionado.');
    }
    let booking: BookingRecord = bookData.booking;

    // 2. If Google Calendar is connected via GSI, create the real event in Google Calendar
    if (workspaceConnected && hasValidAccessToken()) {
      try {
        const gEvent = await createGoogleCalendarEvent({
          summary: `Cita ConVoz — ${activeOrder.productName}`,
          description: `Código: ${activeOrder.orderCode}\nTitular: ${activeOrder.firstName} ${activeOrder.lastName}\nTeléfono: ${activeOrder.fullPhone}\nProducto: ${activeOrder.productName} (${activeOrder.variantLabel})`,
          startIso: selectedSlot.startIso,
          endIso: selectedSlot.endIso,
          timeZone: selectedSlot.timeZone,
          attendeeEmail: activeOrder.email,
        });
        booking = {
          ...booking,
          googleCalendarEventId: gEvent.id,
          googleCalendarHtmlLink: gEvent.htmlLink,
        };
        await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/calendar-sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            googleCalendarEventId: gEvent.id,
            googleCalendarHtmlLink: gEvent.htmlLink,
          }),
        });
      } catch (calErr) {
        console.warn('Google Calendar API insert warning:', calErr);
        setWorkspaceAlert(
          calErr instanceof Error
            ? `La cita quedó reservada, pero Google Calendar devolvió un aviso: ${calErr.message}`
            : 'La cita quedó reservada; podés abrir el enlace directo para guardarla en Google Calendar.'
        );
      }
    }

    // 3. Prepare PDF + send confirmation email (SMTP if configured on server, else Gmail API if connected)
    const emailRes = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/send-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
    });
    const emailData = (await emailRes.json()) as EmailPreparedPayload & { error?: string };
    if (!emailRes.ok) {
      throw new Error(emailData.error || 'Error preparando el correo y el PDF de confirmación.');
    }
    setPreparedEmail(emailData);

    if (emailData.sentByServer) {
      booking = {
        ...booking,
        emailSent: true,
        emailDeliveryMethod: 'smtp',
        termsPdfAttached: true,
      };
    } else if (workspaceConnected && hasValidAccessToken()) {
      try {
        const gmailRes = await sendGmailConfirmationWithPdf({
          to: emailData.to,
          subject: emailData.subject,
          bodyText: emailData.textBody,
          pdfFilename: emailData.pdfFilename,
          pdfBase64: emailData.pdfBase64,
        });
        await fetch(`/api/bookings/${encodeURIComponent(booking.id)}/email-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ gmailMessageId: gmailRes.id }),
        });
        booking = {
          ...booking,
          emailSent: true,
          emailDeliveryMethod: 'gmail_api',
          gmailMessageId: gmailRes.id,
          termsPdfAttached: true,
        };
      } catch (gmailErr) {
        console.warn('Gmail send warning:', gmailErr);
        setWorkspaceAlert(
          gmailErr instanceof Error
            ? `No pudimos enviar automáticamente por Gmail: ${gmailErr.message}`
            : 'Podés enviar el correo desde el botón de Gmail a continuación.'
        );
      }
    }

    setActiveBooking(booking);
    setActiveOrder((prev) =>
      prev
        ? {
            ...prev,
            bookingStatus: 'scheduled',
            bookingId: booking.id,
            emailConfirmationStatus: booking.emailSent
              ? booking.emailDeliveryMethod === 'gmail_api'
                ? 'sent_gmail'
                : 'sent_smtp'
              : 'ready',
          }
        : prev
    );
    setStep(4);
  }

  // Trigger manual Gmail dispatch from Step 4 (also gated by confirmation modal)
  function requestManualGmailSend() {
    if (!preparedEmail || !activeBooking) return;
    if (!isWorkspaceClientConfigured()) {
      setWorkspaceAlert(
        'Configurá VITE_GOOGLE_CLIENT_ID en .env (o credenciales SMTP en el servidor) para despachar el correo real desde tu cuenta de Gmail.'
      );
      return;
    }
    setConfirmModal({
      details: {
        title: 'Enviar confirmación por Gmail',
        actionLabel: 'Enviar correo electrónico con archivo PDF adjunto vía Gmail API',
        targetDescription: `Para: ${preparedEmail.to} · Asunto: "${preparedEmail.subject}" · Adjunto: ${preparedEmail.pdfFilename}`,
        affectedItemsCount: 1,
        confirmLabel: 'Enviar correo ahora',
      },
      action: async () => {
        await getAccessToken({ interactive: true });
        setWorkspaceConnected(true);
        const gmailRes = await sendGmailConfirmationWithPdf({
          to: preparedEmail.to,
          subject: preparedEmail.subject,
          bodyText: preparedEmail.textBody,
          pdfFilename: preparedEmail.pdfFilename,
          pdfBase64: preparedEmail.pdfBase64,
        });
        const headers = await getAuthBearerHeader();
        await fetch(`/api/bookings/${encodeURIComponent(activeBooking.id)}/email-status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ gmailMessageId: gmailRes.id }),
        });
        setActiveBooking((prev) =>
          prev
            ? {
                ...prev,
                emailSent: true,
                emailDeliveryMethod: 'gmail_api',
                gmailMessageId: gmailRes.id,
                termsPdfAttached: true,
              }
            : prev
        );
        setInfoMsg(`Correo enviado correctamente a ${preparedEmail.to} con el PDF adjunto.`);
      },
    });
  }

  function handleDownloadPdf() {
    if (preparedEmail?.pdfBase64) {
      const byteChars = atob(preparedEmail.pdfBase64);
      const byteArr = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteArr[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([byteArr], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = preparedEmail.pdfFilename || 'Terminos_y_Condiciones_ConVoz.pdf';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    window.open('/api/terms-pdf', '_blank', 'noopener,noreferrer');
  }

  async function handleDownloadIcs() {
    if (!activeBooking) return;
    try {
      const headers = await getAuthBearerHeader();
      const res = await fetch(`/api/bookings/${encodeURIComponent(activeBooking.id)}/ics`, {
        headers,
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cita-convoz-${activeBooking.orderCode}.ics`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('ICS download failed:', err);
    }
  }

  if (!isOpen) return null;

  const stepsMeta = [
    { num: 1 as StepNumber, label: 'Tus datos' },
    { num: 2 as StepNumber, label: 'Pago dLocal Go' },
    { num: 3 as StepNumber, label: 'Agenda Calendar' },
    { num: 4 as StepNumber, label: 'Confirmación y PDF' },
  ];

  const calendarFallbackLink =
    activeBooking && activeOrder
      ? activeBooking.googleCalendarHtmlLink ||
        buildGoogleCalendarDeepLink({
          title: `Cita ConVoz — ${activeOrder.productName}`,
          details: `Código ${activeOrder.orderCode} · ${activeOrder.firstName} ${activeOrder.lastName} · Tel: ${activeOrder.fullPhone}`,
          startIso: activeBooking.startIso,
          endIso: activeBooking.endIso,
        })
      : '';

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B262A]/65 p-3 backdrop-blur-xs sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acquisition-modal-title"
      >
        <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#184C52]/15 bg-white shadow-2xl">
          {/* Header */}
          <div className="border-b border-[#184C52]/10 bg-[#EFF5F5] px-6 py-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#619092]">
                  Contratación ConVoz
                </p>
                <h2
                  id="acquisition-modal-title"
                  className="mt-0.5 font-serif text-2xl font-semibold text-[#102A2E]"
                >
                  {selectedProduct?.name || 'Adquirir servicio ConVoz'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana"
                className="rounded-xl p-2 text-[#395559] transition hover:bg-white hover:text-[#102A2E]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 4-Step Progress Indicator */}
            <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Pasos de contratación">
              {stepsMeta.map((s) => {
                const isDone = step > s.num;
                const isActive = step === s.num;
                return (
                  <li
                    key={s.num}
                    className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                      isActive
                        ? 'bg-[#184C52] text-white shadow-xs'
                        : isDone
                          ? 'bg-[#D9EFE6] text-[#125C3E]'
                          : 'bg-white/80 text-[#5C7579]'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isDone
                            ? 'bg-[#125C3E] text-white'
                            : 'bg-[#E5EFEF] text-[#395559]'
                      }`}
                    >
                      {isDone ? '✓' : s.num}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-6">
            {errorMsg && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div className="space-y-2">
                  <p>{errorMsg}</p>
                  {standaloneAuthUrl && (
                    <a
                      href={standaloneAuthUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                    >
                      Abrir en navegador para iniciar sesión
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="mb-5 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <p>{infoMsg}</p>
              </div>
            )}

            {workspaceAlert && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <p>{workspaceAlert}</p>
              </div>
            )}

            {/* ===============================================================
                STEP 1: CUSTOMER INTAKE FORM
                =============================================================== */}
            {step === 1 && (
              <form onSubmit={handleStep1Submit} className="space-y-5" noValidate>
                {/* Product & Variant Summary */}
                <div className="rounded-2xl border border-[#184C52]/15 bg-[#FAF8F4] p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="intake-product"
                        className="block text-xs font-semibold uppercase tracking-wide text-[#5C7579]"
                      >
                        Producto seleccionado
                      </label>
                      <select
                        id="intake-product"
                        value={selectedProductId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedProductId(nextId);
                          const p = products.find((item) => item.id === nextId);
                          setSelectedVariantId(p?.variants?.[0]?.id || '');
                        }}
                        className="mt-1.5 w-full rounded-xl border border-[#184C52]/20 bg-white px-3 py-2.5 text-sm font-medium text-[#102A2E] focus:border-[#184C52] focus:outline-hidden"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedProduct && selectedProduct.variants.length > 1 ? (
                      <div>
                        <label
                          htmlFor="intake-variant"
                          className="block text-xs font-semibold uppercase tracking-wide text-[#5C7579]"
                        >
                          Paquete
                        </label>
                        <select
                          id="intake-variant"
                          value={selectedVariant?.id || ''}
                          onChange={(e) => setSelectedVariantId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-[#184C52]/20 bg-white px-3 py-2.5 text-sm font-medium text-[#102A2E] focus:border-[#184C52] focus:outline-hidden"
                        >
                          {selectedProduct.variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.shortLabel} ({v.priceDisplay})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="flex flex-col justify-center rounded-xl bg-white px-4 py-2.5">
                        <span className="text-xs text-[#5C7579]">Importe del servicio</span>
                        <span className="font-serif text-xl font-bold text-[#184C52]">
                          {selectedVariant?.priceDisplay || selectedProduct?.priceDisplay}
                        </span>
                      </div>
                    )}
                  </div>
                  {selectedVariant && (
                    <div className="mt-3 flex items-center justify-between border-t border-[#184C52]/10 pt-2.5 text-xs text-[#395559]">
                      <span>{selectedVariant.description}</span>
                      <strong className="text-sm text-[#184C52]">
                        {selectedVariant.priceDisplay}
                      </strong>
                    </div>
                  )}
                </div>

                {/* Required Customer Fields */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="firstName" className="block text-sm font-semibold text-[#102A2E]">
                      Nombre <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="firstName"
                      type="text"
                      required
                      maxLength={80}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ej: Marta"
                      autoComplete="given-name"
                      className="mt-1.5 w-full rounded-xl border border-[#184C52]/25 px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label htmlFor="lastName" className="block text-sm font-semibold text-[#102A2E]">
                      Apellido <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="lastName"
                      type="text"
                      required
                      maxLength={80}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Ej: Fernández"
                      autoComplete="family-name"
                      className="mt-1.5 w-full rounded-xl border border-[#184C52]/25 px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="phoneCountryCode"
                      className="block text-sm font-semibold text-[#102A2E]"
                    >
                      Número celular con código internacional <span className="text-red-600">*</span>
                    </label>
                    <div className="mt-1.5 grid gap-2.5 sm:grid-cols-[210px_1fr]">
                      <select
                        id="phoneCountryCode"
                        value={phoneCountryCode}
                        onChange={(e) => {
                          setPhoneCountryCode(e.target.value);
                          const match = INTERNATIONAL_PHONE_CODES.find(
                            (c) => c.code === e.target.value
                          );
                          if (match?.country) setCountry(match.country);
                        }}
                        className="rounded-xl border border-[#184C52]/25 bg-white px-3 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                      >
                        {INTERNATIONAL_PHONE_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>

                      <input
                        id="phoneNumber"
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={15}
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder="Número celular (solo dígitos, ej: 94460486)"
                        className="rounded-xl border border-[#184C52]/25 px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                      />
                    </div>
                    {phoneCountryCode === 'other' && (
                      <input
                        type="text"
                        value={customCountryCode}
                        onChange={(e) => setCustomCountryCode(e.target.value)}
                        placeholder="Ingresá código internacional (ej: +41)"
                        className="mt-2 w-full rounded-xl border border-[#184C52]/25 px-3.5 py-2 text-sm focus:border-[#184C52] focus:outline-hidden"
                      />
                    )}
                    <p className="mt-1.5 text-xs text-[#5C7579]">
                      Formato guardado:{' '}
                      <strong className="text-[#184C52]">
                        {resolvedPhoneCode || '+...'} {phoneNumber || '—'}
                      </strong>
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="email" className="block text-sm font-semibold text-[#102A2E]">
                      Email <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="email"
                      type="email"
                      required
                      maxLength={160}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Ej: marta.fernandez@gmail.com"
                      autoComplete="email"
                      className="mt-1.5 w-full rounded-xl border border-[#184C52]/25 px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label htmlFor="birthDate" className="block text-sm font-semibold text-[#102A2E]">
                      Fecha de nacimiento <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="birthDate"
                      type="date"
                      required
                      min="1900-01-01"
                      max={new Date().toISOString().slice(0, 10)}
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#184C52]/25 px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label htmlFor="country" className="block text-sm font-semibold text-[#102A2E]">
                      País de residencia <span className="text-red-600">*</span>
                    </label>
                    <select
                      id="country"
                      required
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#184C52]/25 bg-white px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                    >
                      {RESIDENCE_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="notes" className="block text-sm font-semibold text-[#102A2E]">
                      Comentarios o preferencias (opcional)
                    </label>
                    <textarea
                      id="notes"
                      rows={2}
                      maxLength={500}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej: Preferencias de horario, recordatorios importantes o nombre de familiar de referencia..."
                      className="mt-1.5 w-full rounded-xl border border-[#184C52]/25 px-3.5 py-2.5 text-sm focus:border-[#184C52] focus:outline-hidden"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#184C52] px-6 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#0F3135] disabled:opacity-60"
                  >
                    {loading
                      ? 'Guardando tus datos...'
                      : currentUser
                        ? 'Guardar datos y continuar al pago'
                        : 'Iniciar sesión con Google y continuar al pago'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-xs text-[#5C7579]">
                    <ShieldCheck className="h-4 w-4 text-[#184C52]" />
                    Tus datos se resguardan de forma confidencial para gestionar tu contratación.
                  </p>
                </div>
              </form>
            )}

            {/* ===============================================================
                STEP 2: DLOCAL GO PAYMENT LINK & VALIDATION
                =============================================================== */}
            {step === 2 && activeOrder && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-[#184C52]/15 bg-[#FAF8F4] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#619092]">
                        Datos guardados correctamente
                      </span>
                      <h3 className="font-serif text-xl font-semibold text-[#102A2E]">
                        Código de registro: {activeOrder.orderCode}
                      </h3>
                    </div>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                      Pendiente de pago
                    </span>
                  </div>

                  <dl className="mt-4 grid gap-3 border-t border-[#184C52]/10 pt-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-[#5C7579]">Cliente</dt>
                      <dd className="font-semibold text-[#102A2E]">
                        {activeOrder.firstName} {activeOrder.lastName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#5C7579]">Producto</dt>
                      <dd className="font-semibold text-[#102A2E]">
                        {activeOrder.productName} ({activeOrder.variantLabel})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#5C7579]">Contacto</dt>
                      <dd className="font-medium text-[#395559]">
                        {activeOrder.fullPhone} · {activeOrder.email}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#5C7579]">Importe a abonar</dt>
                      <dd className="font-serif text-lg font-bold text-[#184C52]">
                        {activeOrder.priceDisplay}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Payment Box */}
                <div className="rounded-2xl border-2 border-[#184C52]/20 bg-white p-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EFF5F5] text-[#184C52]">
                      <CreditCard className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="font-serif text-lg font-semibold text-[#102A2E]">
                        Pago seguro con dLocal Go
                      </h4>
                      <p className="text-xs text-[#5C7579]">
                        Una vez validado el pago se habilitará automáticamente el agendador de Google Calendar.
                      </p>
                    </div>
                  </div>

                  {paymentUrl ? (
                    <div className="mt-5 space-y-3">
                      <a
                        href={paymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#184C52] px-5 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#0F3135]"
                      >
                        Pagar con link de dLocal Go ({activeOrder.priceDisplay})
                        <ExternalLink className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleValidatePayment(activeOrder.id, false)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#184C52]/25 bg-[#EFF5F5] px-4 py-2.5 text-sm font-semibold text-[#184C52] transition hover:bg-[#DFECEC] disabled:opacity-60"
                      >
                        <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                        Ya completé el pago en dLocal Go — Validar ahora
                      </button>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-4 rounded-xl border border-[#9F7A44]/30 bg-[#FAF8F4] p-4">
                      <p className="text-sm text-[#395559]">
                        Los enlaces de pago productivos de <strong>dLocal Go</strong> se activan al
                        configurar <code>DLOCALGO_API_KEY</code> / <code>DLOCALGO_SECRET_KEY</code> o
                        los links de cobro <code>DLOCALGO_LINK_*</code>. Mientras tanto podés probar
                        el flujo completo de validación en modo Sandbox:
                      </p>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleValidatePayment(activeOrder.id, true)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#184C52] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0F3135] disabled:opacity-60"
                      >
                        {loading
                          ? 'Validando pago...'
                          : `Simular pago aprobado en dLocal Go (${paymentMode === 'sandbox' ? 'Sandbox' : 'Prueba'})`}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <div className="mt-4 flex items-center gap-2 text-xs text-[#5C7579]">
                    <Lock className="h-3.5 w-3.5 text-[#184C52]" />
                    El paso de agenda permanece bloqueado hasta confirmar la validación del pago.
                  </div>
                </div>
              </div>
            )}

            {/* ===============================================================
                STEP 3: GOOGLE CALENDAR SLOT SELECTION
                =============================================================== */}
            {step === 3 && activeOrder && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-900">
                    <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                    Pago validado ({activeOrder.paymentReference || 'dLocal Go'})
                  </div>
                  <span className="text-xs font-medium text-emerald-800">
                    {activeOrder.productName} · {activeOrder.durationMinutes} min
                  </span>
                </div>

                {/* Google Calendar Workspace Sync bar */}
                <div className="flex flex-col gap-3 rounded-2xl border border-[#184C52]/15 bg-[#FAF8F4] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-[#102A2E]">
                      Sincronización con Google Calendar y Gmail
                    </h4>
                    <p className="mt-0.5 text-xs text-[#395559]">
                      {workspaceConnected
                        ? 'Conectado: verificamos tu disponibilidad real y crearemos el evento + email automático.'
                        : 'Conectá tu cuenta de Google para verificar disponibilidad en tu calendario, agendar el evento y enviar el email con PDF.'}
                    </p>
                  </div>
                  {workspaceConnected ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Google conectado
                    </span>
                  ) : (
                    <GoogleAuthorizeButton
                      onClick={handleConnectGoogleWorkspace}
                      label="Conectar Google Calendar"
                      className="shrink-0"
                    />
                  )}
                </div>

                {/* Date Picker */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-serif text-lg font-semibold text-[#102A2E]">
                      <Calendar className="h-5 w-5 text-[#184C52]" />
                      Elegí el día de tu cita
                    </h3>
                    <span className="text-xs text-[#5C7579]">Zona horaria: Montevideo (UTC-3)</span>
                  </div>

                  {slotsLoading ? (
                    <div className="rounded-2xl border border-[#184C52]/10 bg-[#EFF5F5]/60 p-8 text-center text-sm text-[#395559]">
                      Consultando slots disponibles...
                    </div>
                  ) : (
                    <>
                      <div className="flex gap-2 overflow-x-auto pb-2">
                        {mergedDays.map((d) => {
                          const freeCount = d.slots.filter((s) => s.available).length;
                          const isSel = activeDaySlots?.date === d.date;
                          return (
                            <button
                              key={d.date}
                              type="button"
                              onClick={() => {
                                setSelectedDate(d.date);
                                setSelectedSlot(null);
                              }}
                              className={`flex min-w-[104px] flex-col items-center rounded-xl border px-3 py-2.5 text-center transition ${
                                isSel
                                  ? 'border-[#184C52] bg-[#184C52] text-white shadow-sm'
                                  : 'border-[#184C52]/15 bg-white text-[#102A2E] hover:bg-[#EFF5F5]'
                              }`}
                            >
                              <span className="text-xs font-semibold capitalize">{d.label}</span>
                              <span
                                className={`mt-1 text-[11px] ${
                                  isSel ? 'text-[#D9E7E8]' : 'text-[#5C7579]'
                                }`}
                              >
                                {freeCount} libres
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Time Slots Grid */}
                      {activeDaySlots && (
                        <div className="mt-4">
                          <h4 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-[#102A2E]">
                            <Clock className="h-4 w-4 text-[#184C52]" />
                            Horarios disponibles para{' '}
                            <span className="capitalize text-[#184C52]">{activeDaySlots.label}</span>
                          </h4>
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                            {activeDaySlots.slots.map((slot) => {
                              const isPicked = selectedSlot?.slotKey === slot.slotKey;
                              return (
                                <button
                                  key={slot.slotKey}
                                  type="button"
                                  disabled={!slot.available}
                                  onClick={() => setSelectedSlot(slot)}
                                  title={
                                    slot.busyInGoogleCalendar
                                      ? 'Ocupado en tu Google Calendar'
                                      : !slot.available
                                        ? 'Horario reservado'
                                        : 'Disponible'
                                  }
                                  className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                                    !slot.available
                                      ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 text-neutral-400 line-through'
                                      : isPicked
                                        ? 'border-[#184C52] bg-[#184C52] text-white shadow-sm'
                                        : 'border-[#184C52]/20 bg-white text-[#102A2E] hover:border-[#184C52] hover:bg-[#EFF5F5]'
                                  }`}
                                >
                                  {slot.timeLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    disabled={!selectedSlot || loading}
                    onClick={requestBookingConfirmation}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#184C52] px-6 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-[#0F3135] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Confirmar cita en Google Calendar y enviar confirmación
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ===============================================================
                STEP 4: CONFIRMATION, EMAIL & PDF TERMS AND CONDITIONS
                =============================================================== */}
            {step === 4 && activeOrder && activeBooking && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h3 className="mt-3 font-serif text-2xl font-semibold text-emerald-950">
                    ¡Tu cita en ConVoz está confirmada!
                  </h3>
                  <p className="mt-1 text-sm text-emerald-900">
                    Código <strong>{activeOrder.orderCode}</strong> ·{' '}
                    {preparedEmail?.slotFormatted || activeBooking.slotKey}
                  </p>
                </div>

                {/* Email & PDF Status Card */}
                <div className="rounded-2xl border border-[#184C52]/15 bg-[#FAF8F4] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#184C52] text-white">
                        <Mail className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="font-serif text-lg font-semibold text-[#102A2E]">
                          Correo de confirmación + PDF Términos y Condiciones
                        </h4>
                        <p className="text-xs text-[#395559]">
                          Destinatario: <strong>{activeOrder.email}</strong>
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        activeBooking.emailSent
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {activeBooking.emailSent
                        ? 'Email enviado con PDF adjunto'
                        : 'Listo para enviar por Gmail'}
                    </span>
                  </div>

                  {preparedEmail && (
                    <div className="mt-4 rounded-xl border border-[#184C52]/10 bg-white p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-[#619092]">
                        Asunto: {preparedEmail.subject}
                      </p>
                      <pre className="mt-2 max-h-44 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#395559]">
                        {preparedEmail.textBody}
                      </pre>
                      <div className="mt-3 flex items-center justify-between rounded-lg bg-[#EFF5F5] px-3 py-2 text-xs font-semibold text-[#184C52]">
                        <span className="inline-flex items-center gap-2">
                          <FileText className="h-4 w-4" />
                          Adjunto: {preparedEmail.pdfFilename}
                        </span>
                        <button
                          type="button"
                          onClick={handleDownloadPdf}
                          className="inline-flex items-center gap-1 underline hover:text-[#0F3135]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Descargar PDF
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-4 flex flex-wrap gap-3">
                    {!activeBooking.emailSent && (
                      <GoogleAuthorizeButton
                        onClick={requestManualGmailSend}
                        label="Enviar correo ahora por Gmail (con PDF)"
                      />
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#184C52] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0F3135]"
                    >
                      <Download className="h-4 w-4" />
                      Descargar Términos y Condiciones (PDF)
                    </button>
                    {calendarFallbackLink && (
                      <a
                        href={calendarFallbackLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl border border-[#184C52]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#184C52] transition hover:bg-[#EFF5F5]"
                      >
                        <Calendar className="h-4 w-4" />
                        Abrir en Google Calendar
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadIcs}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#184C52]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#395559] transition hover:bg-[#EFF5F5]"
                    >
                      Descargar .ics
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl bg-[#0F3135] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#184C52]"
                  >
                    Finalizar y volver a ConVoz
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit confirmation dialog before Calendar / Gmail mutation */}
      <WorkspaceConfirmModal
        details={confirmModal?.details || null}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmModal(null);
        }}
        onConfirm={async () => {
          if (!confirmModal) return;
          setConfirmBusy(true);
          try {
            await confirmModal.action();
            setConfirmModal(null);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Error al ejecutar la confirmación.');
            setConfirmModal(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />
    </>
  );
}
