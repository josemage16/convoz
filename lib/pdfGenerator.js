import PDFDocument from 'pdfkit';

/**
 * Generates a real, downloadable and email-attachable PDF buffer
 * containing the ConVoz Terms and Conditions (Términos y Condiciones).
 */
export function generateTermsPdfBuffer(context = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 54, bottom: 54, left: 54, right: 54 },
      info: {
        Title: 'Términos y Condiciones — ConVoz Espacio de Charla',
        Author: 'ConVoz — Espacio de Charla',
        Subject: 'Términos y Condiciones de Contratación del Servicio ConVoz',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const primaryTeal = '#184C52';
    const darkInk = '#102A2E';
    const mutedInk = '#4A6468';
    const accentGold = '#9F7A44';

    // Top banner
    doc.rect(0, 0, doc.page.width, 94).fill(primaryTeal);
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(22)
      .text('ConVoz — Espacio de Charla', 54, 28);
    doc
      .fillColor('#D9E7E8')
      .font('Helvetica')
      .fontSize(10.5)
      .text('Términos y Condiciones del Servicio de Contención Telefónica', 54, 58);

    doc.y = 114;

    // Personalized summary block when order/booking context is provided
    if (context.orderCode || context.customerName) {
      const boxTop = doc.y;
      doc
        .roundedRect(54, boxTop, doc.page.width - 108, 102, 6)
        .fillAndStroke('#EFF5F5', '#C5DBDD');

      doc
        .fillColor(primaryTeal)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text('RESUMEN DE CONTRATACIÓN Y AGENDA', 68, boxTop + 12);

      doc.fillColor(darkInk).font('Helvetica').fontSize(9.5);
      const lines = [
        `Código de registro: ${context.orderCode || '—'}`,
        `Titular: ${context.customerName || '—'} (${context.customerEmail || '—'})`,
        `Teléfono internacional: ${context.customerPhone || '—'} · País: ${context.country || '—'}`,
        `Producto contratado: ${context.productName || '—'} (${context.priceDisplay || '—'})`,
        `Cita agendada: ${context.slotFormatted || 'Pendiente / Confirmada en Google Calendar'}`,
      ];
      let lineY = boxTop + 30;
      for (const line of lines) {
        doc.text(line, 68, lineY, { width: doc.page.width - 136 });
        lineY += 13;
      }

      doc.y = boxTop + 118;
    }

    const sections = [
      {
        title: '1. Objeto y Naturaleza del Servicio',
        body:
          'ConVoz ("Espacio de Charla") brinda un servicio de contención telefónica, compañía afectuosa, recordatorios programados y chequeos periódicos de bienestar orientados a adultos mayores y sus familias. El servicio se presta bajo un enfoque de acompañamiento holístico y soporte emocional, con operadores guiados por especialistas en salud mental y wellness.',
      },
      {
        title: '2. Aclaración Ética — Servicio No Clínico',
        body:
          'ConVoz NO constituye un servicio médico, psiquiátrico, psicoterapéutico ni de emergencias sanitarias. Las conversaciones no reemplazan diagnósticos, tratamientos médicos ni atención psicológica profesional. Ante cualquier situación de urgencia médica o riesgo inminente, el titular o sus familiares deberán comunicarse con los servicios de emergencia locales.',
      },
      {
        title: '3. Confidencialidad y Protección de Datos Personales',
        body:
          'Todas las conversaciones mantenidas entre el equipo de ConVoz y el titular son estrictamente confidenciales. Los datos personales relevados durante la contratación (nombre, apellido, teléfono celular internacional, correo electrónico, fecha de nacimiento y país de residencia) se utilizan exclusivamente para gestionar el servicio contratado, procesar el pago, coordinar la agenda y enviar las confirmaciones correspondientes, bajo buenas prácticas de resguardo y confidencialidad inspiradas en estándares HIPAA.',
      },
      {
        title: '4. Modalidades, Pagos y Validación (dLocal Go)',
        body:
          'Las tarifas y alcances de cada modalidad (Llamadas Agendadas en paquetes de 3, 6 o 9 llamadas de 20 minutos; Recordatorios Programados de 5 avisos; y Chequeos Periódicos mensuales) se informan de forma clara antes de la contratación. Los pagos se procesan mediante enlaces seguros de dLocal Go. La habilitación del agendamiento de citas se activa una vez validado el pago correspondiente.',
      },
      {
        title: '5. Agendamiento, Reprogramación y Cancelaciones',
        body:
          'Una vez validado el pago, el cliente podrá elegir entre los horarios disponibles a través de la agenda sincronizada con Google Calendar. Las reprogramaciones podrán solicitarse con al menos 12 horas de anticipación mediante WhatsApp (+598 94 460 486) o correo electrónico. Si una llamada no es atendida en el horario acordado, ConVoz realizará hasta dos reintentos dentro de los 15 minutos posteriores.',
      },
      {
        title: '6. Protocolo en Chequeos Periódicos',
        body:
          'En la modalidad Chequeos Periódicos, ante la falta de respuesta reiterada del titular según el esquema pactado, ConVoz activará el aviso inmediato a los familiares o contactos de referencia previamente informados por el cliente.',
      },
      {
        title: '7. Vigencia, Aceptación y Contacto',
        body:
          'La confirmación de la contratación y el agendamiento de la cita implican la aceptación plena de los presentes Términos y Condiciones. Para consultas, soporte o solicitudes vinculadas a tus datos personales, comunicate por WhatsApp al +598 94 460 486.',
      },
    ];

    for (const section of sections) {
      if (doc.y > doc.page.height - 130) {
        doc.addPage();
      }
      doc
        .fillColor(primaryTeal)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(section.title, 54, doc.y, { width: doc.page.width - 108 });
      doc.moveDown(0.25);
      doc
        .fillColor(darkInk)
        .font('Helvetica')
        .fontSize(9.5)
        .text(section.body, {
          width: doc.page.width - 108,
          align: 'justify',
          lineGap: 2.5,
        });
      doc.moveDown(0.75);
    }

    // Footer line
    if (doc.y > doc.page.height - 80) {
      doc.addPage();
    }
    doc
      .moveTo(54, doc.y + 6)
      .lineTo(doc.page.width - 54, doc.y + 6)
      .strokeColor(accentGold)
      .lineWidth(0.8)
      .stroke();

    doc
      .fillColor(mutedInk)
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Documento emitido por ConVoz — Espacio de Charla · Fecha de emisión: ${new Date().toISOString().slice(0, 10)} · WhatsApp: +598 94 460 486`,
        54,
        doc.y + 14,
        { width: doc.page.width - 108, align: 'center' }
      );

    doc.end();
  });
}
