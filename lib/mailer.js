import nodemailer from 'nodemailer';

export function formatSlotSpanish(startIso, timeZone = 'America/Montevideo') {
  try {
    const dt = new Date(startIso);
    const datePart = new Intl.DateTimeFormat('es-UY', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone,
    }).format(dt);
    const timePart = new Intl.DateTimeFormat('es-UY', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone,
    }).format(dt);
    return `${datePart} a las ${timePart} hs (${timeZone})`;
  } catch {
    return startIso;
  }
}

export function buildConfirmationEmailContent({ order, booking }) {
  const slotFormatted = formatSlotSpanish(booking.startIso, booking.timeZone);
  const fullName = `${order.firstName} ${order.lastName}`.trim();

  const subject = `Confirmación de tu cita en ConVoz — Código ${order.orderCode}`;

  const textBody = [
    `Hola ${fullName},`,
    '',
    '¡Gracias por confiar en ConVoz — Espacio de Charla!',
    'Tu pago fue validado correctamente y tu cita quedó agendada con éxito.',
    '',
    'DETALLES DE TU RESERVA',
    `• Código de registro: ${order.orderCode}`,
    `• Servicio contratado: ${order.productName} (${order.variantLabel})`,
    `• Importe abonado: ${order.priceDisplay}`,
    `• Fecha y horario de la cita: ${slotFormatted}`,
    `• Teléfono de contacto: ${order.fullPhone}`,
    `• País de residencia: ${order.country}`,
    booking.googleCalendarHtmlLink
      ? `• Evento en Google Calendar: ${booking.googleCalendarHtmlLink}`
      : '',
    '',
    'TÉRMINOS Y CONDICIONES',
    'Adjuntamos en este correo el archivo PDF "Terminos_y_Condiciones_ConVoz.pdf" con el detalle completo del servicio, confidencialidad y pautas de acompañamiento.',
    '',
    'En el horario elegido, un profesional de ConVoz se comunicará telefónicamente al número registrado.',
    'Si necesitás reprogramar con al menos 12 horas de anticipación o tenés consultas, escribinos por WhatsApp al +598 94 460 486.',
    '',
    'Con calidez,',
    'Equipo ConVoz — Espacio de Charla',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  const htmlBody = `
    <div style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; color: #102A2E; max-width: 600px; margin: 0 auto; border: 1px solid #D9E7E8; border-radius: 14px; overflow: hidden;">
      <div style="background-color: #184C52; color: #FFFFFF; padding: 26px 28px;">
        <h1 style="margin: 0; font-size: 22px; font-weight: 700;">ConVoz — Espacio de Charla</h1>
        <p style="margin: 6px 0 0; color: #D9E7E8; font-size: 14px;">Confirmación oficial de pago y cita agendada</p>
      </div>
      <div style="padding: 26px 28px; background: #FFFFFF;">
        <p style="margin-top: 0; font-size: 15px;">Hola <strong>${escapeHtml(fullName)}</strong>,</p>
        <p style="font-size: 15px; line-height: 1.6;">
          ¡Gracias por confiar en <strong>ConVoz</strong>! Validamos tu pago y confirmamos tu cita telefónica.
        </p>
        <div style="background: #EFF5F5; border-left: 4px solid #184C52; border-radius: 8px; padding: 16px 18px; margin: 20px 0;">
          <p style="margin: 4px 0;"><strong>Código de registro:</strong> ${escapeHtml(order.orderCode)}</p>
          <p style="margin: 4px 0;"><strong>Producto:</strong> ${escapeHtml(order.productName)} (${escapeHtml(order.variantLabel)})</p>
          <p style="margin: 4px 0;"><strong>Importe:</strong> ${escapeHtml(order.priceDisplay)}</p>
          <p style="margin: 4px 0;"><strong>Cita agendada:</strong> ${escapeHtml(slotFormatted)}</p>
          <p style="margin: 4px 0;"><strong>Teléfono de contacto:</strong> ${escapeHtml(order.fullPhone)}</p>
        </div>
        <p style="font-size: 14px; line-height: 1.6; color: #395559;">
          Adjuntamos el archivo <strong>Terminos_y_Condiciones_ConVoz.pdf</strong> con todas las condiciones del servicio y nuestro compromiso de confidencialidad.
        </p>
        ${
          booking.googleCalendarHtmlLink
            ? `<p style="margin: 18px 0;"><a href="${escapeHtml(booking.googleCalendarHtmlLink)}" style="display:inline-block;background:#184C52;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;">Ver cita en Google Calendar</a></p>`
            : ''
        }
        <p style="font-size: 13px; color: #5C7579; margin-top: 24px;">
          ¿Consultas o reprogramaciones? Escribinos por WhatsApp al +598 94 460 486.
        </p>
      </div>
    </div>
  `;

  return { subject, textBody, htmlBody, slotFormatted };
}

export function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendViaSmtp({ to, subject, textBody, htmlBody, pdfBuffer }) {
  if (!isSmtpConfigured()) {
    return { sent: false, reason: 'smtp_not_configured' };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    text: textBody,
    html: htmlBody,
    attachments: [
      {
        filename: 'Terminos_y_Condiciones_ConVoz.pdf',
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });

  return { sent: true, messageId: info.messageId };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
