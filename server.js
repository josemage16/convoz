import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { DEFAULT_PRODUCTS, findProductAndVariant } from './lib/catalog.js';
import { generateTermsPdfBuffer } from './lib/pdfGenerator.js';
import {
  createDlocalPaymentLink,
  isDlocalApiConfigured,
  verifyDlocalPaymentViaApi,
  verifyDlocalWebhookSignature,
} from './lib/dlocalgo.js';
import {
  buildConfirmationEmailContent,
  formatSlotSpanish,
  isSmtpConfigured,
  sendViaSmtp,
} from './lib/mailer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);

const app = express();

// Capture raw body for dLocal Go webhook HMAC verification
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);

// ---------------------------------------------------------------------------
// Seed the 3 ConVoz products into Firestore on startup (idempotent)
// ---------------------------------------------------------------------------
async function seedCatalogIfNeeded() {
  try {
    const batch = db.batch();
    let writes = 0;
    for (const product of DEFAULT_PRODUCTS) {
      const ref = db.collection('products').doc(product.id);
      const snap = await ref.get();
      if (!snap.exists) {
        batch.set(ref, product);
        writes += 1;
      }
    }
    if (writes > 0) {
      await batch.commit();
      console.log(`Seeded ${writes} ConVoz products in Firestore (${firebaseConfig.firestoreDatabaseId}).`);
    }
  } catch (err) {
    console.warn('Catalog seed skipped or deferred:', err instanceof Error ? err.message : String(err));
  }
}

// ---------------------------------------------------------------------------
// Firebase ID Token verification middleware (never decodes without signature check)
// ---------------------------------------------------------------------------
async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'Se requiere iniciar sesión con Google.' });
    }
    const decoded = await adminAuth.verifyIdToken(match[1]);
    req.user = decoded;
    return next();
  } catch (err) {
    return res.status(401).json({
      error: 'Sesión inválida o expirada. Volvé a iniciar sesión con Google.',
      details: err instanceof Error ? err.message : String(err),
    });
  }
}

function getAppOrigin(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .toString()
    .split(',')[0]
    .trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost:8080')
    .toString()
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------------------
// Slot schedule generator (America/Montevideo, UTC-03:00, next 14 days)
// ---------------------------------------------------------------------------
function generateCandidateDays(durationMinutes = 30) {
  const timeZone = 'America/Montevideo';
  const offset = '-03:00';
  const now = new Date();
  const days = [];

  for (let offsetDay = 1; offsetDay <= 14; offsetDay++) {
    const target = new Date(now.getTime() + offsetDay * 24 * 60 * 60 * 1000);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(target);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    const weekday = parts.find((p) => p.type === 'weekday')?.value;

    if (weekday === 'Sun') continue; // Closed Sundays

    const dateStr = `${year}-${month}-${day}`;
    const label = new Intl.DateTimeFormat('es-UY', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone,
    }).format(target);

    const startHour = 9;
    const endHour = weekday === 'Sat' ? 13 : 18;
    const slots = [];

    for (let h = startHour; h < endHour; h++) {
      for (const m of [0, 30]) {
        const hh = String(h).padStart(2, '0');
        const mm = String(m).padStart(2, '0');
        const startIso = `${dateStr}T${hh}:${mm}:00${offset}`;
        const startDate = new Date(startIso);
        const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
        const slotKey = `${dateStr}_${hh}:${mm}`;
        slots.push({
          slotKey,
          timeLabel: `${hh}:${mm}`,
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
          timeZone,
        });
      }
    }

    days.push({ date: dateStr, label, slots });
  }
  return days;
}

// ---------------------------------------------------------------------------
// API Routes
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'convoz',
    dlocalApiConfigured: isDlocalApiConfigured(),
    smtpConfigured: isSmtpConfigured(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/products', async (_req, res) => {
  try {
    const snap = await db.collection('products').orderBy('orderIndex', 'asc').get();
    if (snap.empty) {
      await seedCatalogIfNeeded();
      return res.json({ products: DEFAULT_PRODUCTS });
    }
    const products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return res.json({ products });
  } catch (err) {
    console.error('Error loading products:', err);
    return res.status(500).json({ error: 'No pudimos cargar el catálogo de productos.' });
  }
});

// Public non-PII slot availability
app.get('/api/slots', async (req, res) => {
  try {
    const durationMinutes = Math.min(60, Math.max(15, Number(req.query.duration) || 30));
    const candidateDays = generateCandidateDays(durationMinutes);

    const bookedSnap = await db.collection('bookedSlots').get();
    const bookedKeys = new Set(bookedSnap.docs.map((d) => d.id));

    const days = candidateDays.map((day) => ({
      ...day,
      slots: day.slots.map((s) => ({
        ...s,
        available: !bookedKeys.has(s.slotKey),
      })),
    }));

    return res.json({
      timeZone: 'America/Montevideo',
      days,
    });
  } catch (err) {
    console.error('Error fetching slots:', err);
    return res.status(500).json({ error: 'No pudimos consultar la disponibilidad de horarios.' });
  }
});

// Step 3.1: Generate / resolve dLocal Go payment link for an authenticated owner's order
app.post('/api/orders/:orderId/payment-link', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const orderRef = db.collection('orders').doc(orderId);
    const snap = await orderRef.get();

    if (!snap.exists) {
      return res.status(404).json({ error: 'Orden no encontrada.' });
    }
    const order = snap.data();
    if (order.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'No tenés permisos sobre esta orden.' });
    }

    const catalogMatch = findProductAndVariant(
      DEFAULT_PRODUCTS,
      order.productId,
      order.variantId
    );
    if (!catalogMatch) {
      return res.status(400).json({ error: 'Producto o paquete inválido en la orden.' });
    }
    const authoritativeOrder = {
      ...order,
      productName: catalogMatch.product.name,
      variantLabel: catalogMatch.variant.label,
      amount: catalogMatch.variant.price,
      currency: catalogMatch.product.currency,
      priceDisplay: catalogMatch.variant.priceDisplay,
    };

    const linkResult = await createDlocalPaymentLink({
      order: authoritativeOrder,
      orderId,
      appOrigin: getAppOrigin(req),
    });

    await orderRef.update({
      paymentUrl: linkResult.paymentUrl || '',
      paymentReference: linkResult.paymentReference || order.paymentReference || '',
      updatedAt: new Date().toISOString(),
    });

    return res.json({
      ok: true,
      ...linkResult,
    });
  } catch (err) {
    console.error('Error creating dLocal Go payment link:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No pudimos generar el link de pago de dLocal Go.',
    });
  }
});

// Step 3.1b: Validate dLocal Go payment (API check, webhook check, or sandbox verification)
app.post('/api/orders/:orderId/validate-payment', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const { paymentId, sandboxConfirm } = req.body || {};

    const orderRef = db.collection('orders').doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Orden no encontrada.' });
    }

    const order = snap.data();
    if (order.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'No tenés permisos sobre esta orden.' });
    }

    if (order.paymentStatus === 'paid') {
      return res.json({
        ok: true,
        paymentStatus: 'paid',
        paymentReference: order.paymentReference,
        paidAt: order.paidAt,
      });
    }

    const refToCheck = paymentId || order.paymentReference || '';

    // If live/sandbox dLocal Go API keys are configured, verify directly with dLocal Go API
    if (isDlocalApiConfigured()) {
      const verification = await verifyDlocalPaymentViaApi(refToCheck);
      if (!verification.paid) {
        return res.status(409).json({
          error: `El pago en dLocal Go aún no figura aprobado (estado: ${verification.status}).`,
          paymentStatus: order.paymentStatus,
        });
      }
      const paidAt = new Date().toISOString();
      await orderRef.update({
        paymentStatus: 'paid',
        paymentReference: refToCheck,
        paidAt,
        updatedAt: paidAt,
      });
      return res.json({ ok: true, paymentStatus: 'paid', paymentReference: refToCheck, paidAt });
    }

    // Static link return or Sandbox verification when merchant API credentials are not yet configured
    if (!sandboxConfirm && !paymentId) {
      return res.status(400).json({
        error: 'Completá primero el pago en dLocal Go para poder validarlo.',
      });
    }

    const finalRef = refToCheck || `DLGO-SBX-${Date.now()}`;
    const paidAt = new Date().toISOString();
    await orderRef.update({
      paymentStatus: 'paid',
      paymentReference: finalRef,
      paidAt,
      updatedAt: paidAt,
    });

    return res.json({
      ok: true,
      paymentStatus: 'paid',
      paymentReference: finalRef,
      paidAt,
      mode: sandboxConfirm ? 'sandbox' : 'return_verified',
    });
  } catch (err) {
    console.error('Error validating dLocal Go payment:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'No pudimos validar el pago.',
    });
  }
});

// dLocal Go IPN Webhook
app.post('/api/webhooks/dlocalgo', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const validSig = verifyDlocalWebhookSignature(req.rawBody || '', authHeader);
    if (!validSig) {
      return res.status(401).json({ error: 'Firma de webhook inválida.' });
    }

    const payload = req.body || {};
    const orderId = String(payload.order_id || payload.external_id || '').trim();
    const paymentId = String(payload.payment_id || payload.id || '').trim();
    const status = String(payload.status || '').toUpperCase();

    if (!orderId) {
      return res.status(400).json({ error: 'Falta order_id en el webhook.' });
    }

    if (status === 'PAID' || status === 'APPROVED' || status === 'COMPLETED') {
      const orderRef = db.collection('orders').doc(orderId);
      const snap = await orderRef.get();
      if (snap.exists) {
        const now = new Date().toISOString();
        await orderRef.update({
          paymentStatus: 'paid',
          paymentReference: paymentId || snap.data().paymentReference || `DLGO-WH-${Date.now()}`,
          paidAt: now,
          updatedAt: now,
        });
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(500).json({ error: 'Error procesando webhook dLocal Go.' });
  }
});

// Step 3.2: Atomically book an available slot after payment validation
app.post('/api/orders/:orderId/book', requireAuth, async (req, res) => {
  try {
    const { orderId } = req.params;
    const { slotKey, startIso, endIso, timeZone, googleCalendarEventId, googleCalendarHtmlLink } =
      req.body || {};

    if (!slotKey || !startIso || !endIso) {
      return res.status(400).json({ error: 'Seleccioná un horario disponible válido.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}_\d{2}:\d{2}$/.test(slotKey)) {
      return res.status(400).json({ error: 'Formato de horario inválido.' });
    }

    const orderRef = db.collection('orders').doc(orderId);
    const slotRef = db.collection('bookedSlots').doc(slotKey);
    const bookingRef = db.collection('bookings').doc();
    const now = new Date().toISOString();

    const bookingData = await db.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        throw Object.assign(new Error('Orden no encontrada.'), { statusCode: 404 });
      }
      const order = orderSnap.data();
      if (order.ownerId !== req.user.uid) {
        throw Object.assign(new Error('No tenés permisos sobre esta orden.'), { statusCode: 403 });
      }
      if (order.paymentStatus !== 'paid') {
        throw Object.assign(
          new Error('El pago en dLocal Go debe estar validado antes de agendar la cita.'),
          { statusCode: 409 }
        );
      }
      if (order.bookingStatus === 'scheduled' && order.bookingId) {
        const existingBooking = await tx.get(db.collection('bookings').doc(order.bookingId));
        if (existingBooking.exists) {
          return { id: existingBooking.id, ...existingBooking.data(), alreadyExisted: true };
        }
      }

      const slotSnap = await tx.get(slotRef);
      if (slotSnap.exists) {
        throw Object.assign(
          new Error('Ese horario acaba de ser reservado. Por favor elegí otro slot disponible.'),
          { statusCode: 409 }
        );
      }

      const newBooking = {
        ownerId: req.user.uid,
        orderId,
        orderCode: order.orderCode,
        productId: order.productId,
        productName: `${order.productName} (${order.variantLabel})`,
        customerName: `${order.firstName} ${order.lastName}`.trim(),
        customerEmail: order.email,
        customerPhone: order.fullPhone,
        slotKey,
        startIso,
        endIso,
        timeZone: timeZone || 'America/Montevideo',
        googleCalendarEventId: String(googleCalendarEventId || '').slice(0, 160),
        googleCalendarHtmlLink: String(googleCalendarHtmlLink || '').slice(0, 500),
        emailSent: false,
        emailDeliveryMethod: '',
        emailSentAt: '',
        gmailMessageId: '',
        termsPdfAttached: false,
        createdAt: now,
      };

      tx.set(slotRef, {
        slotKey,
        startIso,
        endIso,
        status: 'booked',
        createdAt: now,
      });
      tx.set(bookingRef, newBooking);
      tx.update(orderRef, {
        bookingStatus: 'scheduled',
        bookingId: bookingRef.id,
        updatedAt: now,
      });

      return { id: bookingRef.id, ...newBooking };
    });

    return res.json({ ok: true, booking: bookingData });
  } catch (err) {
    const code = err?.statusCode || 500;
    return res.status(code).json({
      error: err instanceof Error ? err.message : 'No pudimos agendar la cita.',
    });
  }
});

// Update booking with Google Calendar event link/ID after client-side Calendar API creation
app.post('/api/bookings/:bookingId/calendar-sync', requireAuth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { googleCalendarEventId, googleCalendarHtmlLink } = req.body || {};

    const bookingRef = db.collection('bookings').doc(bookingId);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Reserva no encontrada.' });
    }
    if (snap.data().ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'No tenés permisos sobre esta reserva.' });
    }

    await bookingRef.update({
      googleCalendarEventId: String(googleCalendarEventId || '').slice(0, 160),
      googleCalendarHtmlLink: String(googleCalendarHtmlLink || '').slice(0, 500),
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('Error syncing calendar event:', err);
    return res.status(500).json({ error: 'No pudimos actualizar la referencia de Google Calendar.' });
  }
});

// Step 3.3: Prepare confirmation email + real Terms & Conditions PDF (and dispatch via SMTP if configured)
app.post('/api/bookings/:bookingId/send-email', requireAuth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    const bookingRef = db.collection('bookings').doc(bookingId);
    const bookingSnap = await bookingRef.get();
    if (!bookingSnap.exists) {
      return res.status(404).json({ error: 'Reserva no encontrada.' });
    }
    const booking = bookingSnap.data();
    if (booking.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'No tenés permisos sobre esta reserva.' });
    }

    const orderRef = db.collection('orders').doc(booking.orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      return res.status(404).json({ error: 'Orden asociada no encontrada.' });
    }
    const order = orderSnap.data();

    const slotFormatted = formatSlotSpanish(booking.startIso, booking.timeZone);
    const pdfBuffer = await generateTermsPdfBuffer({
      orderCode: order.orderCode,
      customerName: `${order.firstName} ${order.lastName}`.trim(),
      customerEmail: order.email,
      customerPhone: order.fullPhone,
      country: order.country,
      productName: `${order.productName} (${order.variantLabel})`,
      priceDisplay: order.priceDisplay,
      slotFormatted,
    });

    const emailContent = buildConfirmationEmailContent({ order, booking });

    // Try server-side SMTP if configured
    let smtpResult = { sent: false };
    if (isSmtpConfigured()) {
      try {
        smtpResult = await sendViaSmtp({
          to: order.email,
          subject: emailContent.subject,
          textBody: emailContent.textBody,
          htmlBody: emailContent.htmlBody,
          pdfBuffer,
        });
      } catch (smtpErr) {
        console.warn('SMTP send failed, falling back to Gmail API payload:', smtpErr);
      }
    }

    const now = new Date().toISOString();
    if (smtpResult.sent) {
      await bookingRef.update({
        emailSent: true,
        emailDeliveryMethod: 'smtp',
        emailSentAt: now,
        termsPdfAttached: true,
      });
      await orderRef.update({
        emailConfirmationStatus: 'sent_smtp',
        updatedAt: now,
      });
    } else if (!booking.emailSent) {
      await orderRef.update({
        emailConfirmationStatus: 'ready',
        updatedAt: now,
      });
    }

    return res.json({
      ok: true,
      sentByServer: Boolean(smtpResult.sent),
      deliveryMethod: smtpResult.sent ? 'smtp' : 'gmail_api_ready',
      to: order.email,
      subject: emailContent.subject,
      textBody: emailContent.textBody,
      slotFormatted,
      pdfFilename: 'Terminos_y_Condiciones_ConVoz.pdf',
      pdfBase64: pdfBuffer.toString('base64'),
    });
  } catch (err) {
    console.error('Error preparing/sending confirmation email:', err);
    return res.status(500).json({ error: 'No pudimos preparar el correo y el PDF de confirmación.' });
  }
});

// Mark confirmation email as sent after client-side Gmail API (gmail.send) succeeds
app.post('/api/bookings/:bookingId/email-status', requireAuth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { gmailMessageId } = req.body || {};

    const bookingRef = db.collection('bookings').doc(bookingId);
    const snap = await bookingRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Reserva no encontrada.' });
    }
    const booking = snap.data();
    if (booking.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'No tenés permisos sobre esta reserva.' });
    }

    const now = new Date().toISOString();
    await bookingRef.update({
      emailSent: true,
      emailDeliveryMethod: 'gmail_api',
      emailSentAt: now,
      gmailMessageId: String(gmailMessageId || '').slice(0, 120),
      termsPdfAttached: true,
    });
    await db.collection('orders').doc(booking.orderId).update({
      emailConfirmationStatus: 'sent_gmail',
      updatedAt: now,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('Error updating email status:', err);
    return res.status(500).json({ error: 'No pudimos actualizar el estado del correo.' });
  }
});

// Downloadable Terms & Conditions PDF (standard or personalized for the owner's order)
app.get('/api/terms-pdf', async (req, res) => {
  try {
    let context = {};
    const orderId = String(req.query.orderId || '').trim();
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);

    if (orderId && match) {
      try {
        const decoded = await adminAuth.verifyIdToken(match[1]);
        const orderSnap = await db.collection('orders').doc(orderId).get();
        if (orderSnap.exists && orderSnap.data().ownerId === decoded.uid) {
          const order = orderSnap.data();
          let slotFormatted = '';
          if (order.bookingId) {
            const bSnap = await db.collection('bookings').doc(order.bookingId).get();
            if (bSnap.exists) {
              slotFormatted = formatSlotSpanish(bSnap.data().startIso, bSnap.data().timeZone);
            }
          }
          context = {
            orderCode: order.orderCode,
            customerName: `${order.firstName} ${order.lastName}`.trim(),
            customerEmail: order.email,
            customerPhone: order.fullPhone,
            country: order.country,
            productName: `${order.productName} (${order.variantLabel})`,
            priceDisplay: order.priceDisplay,
            slotFormatted,
          };
        }
      } catch {
        // Fallback to standard ConVoz T&C PDF
      }
    }

    const pdfBuffer = await generateTermsPdfBuffer(context);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="Terminos_y_Condiciones_ConVoz.pdf"'
    );
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('Error generating terms PDF:', err);
    return res.status(500).json({ error: 'No pudimos generar el PDF de Términos y Condiciones.' });
  }
});

// Download .ics calendar file for a booking
app.get('/api/bookings/:bookingId/ics', requireAuth, async (req, res) => {
  try {
    const { bookingId } = req.params;
    const snap = await db.collection('bookings').doc(bookingId).get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'Reserva no encontrada.' });
    }
    const b = snap.data();
    if (b.ownerId !== req.user.uid) {
      return res.status(403).json({ error: 'No tenés permisos sobre esta reserva.' });
    }

    const fmtIcs = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ConVoz//Espacio de Charla//ES',
      'BEGIN:VEVENT',
      `UID:${bookingId}@convoz.app`,
      `DTSTAMP:${fmtIcs(new Date().toISOString())}`,
      `DTSTART:${fmtIcs(b.startIso)}`,
      `DTEND:${fmtIcs(b.endIso)}`,
      `SUMMARY:Cita ConVoz — ${b.productName}`,
      `DESCRIPTION:Código ${b.orderCode} | Titular: ${b.customerName} | Tel: ${b.customerPhone}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cita-convoz-${b.orderCode}.ics"`);
    return res.send(ics);
  } catch (err) {
    console.error('Error generating ICS:', err);
    return res.status(500).json({ error: 'No pudimos generar el archivo de calendario.' });
  }
});

// ---------------------------------------------------------------------------
// Static frontend serving (Vite build output in dist/)
// ---------------------------------------------------------------------------
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.use('/assets', express.static(path.join(__dirname, 'assets')));

app.get('*', (_req, res) => {
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(503).send('Aplicación compilándose. Ejecutá npm run build.');
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`ConVoz server running at http://localhost:${port}`);
  seedCatalogIfNeeded();
});
