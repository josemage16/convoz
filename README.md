# ConVoz — Espacio de Charla (Plataforma en Google Cloud)

Landing page editorial y flujo completo de contratación para **ConVoz**, servicio de contención telefónica, soporte emocional y acompañamiento holístico para adultos mayores.

## Funcionalidades principales

1. **Sección de información general**: presentación de ConVoz, enfoque holístico no clínico, pilares de servicio, garantías de confidencialidad (estándares HIPAA) y proceso paso a paso.
2. **Sección de 3 productos**:
   - **Llamadas Agendadas** (paquetes de 3, 6 o 9 llamadas de 20 minutos — USD 100 / 200 / 300)
   - **Recordatorios Programados** (paquete de 5 recordatorios telefónicos — USD 100)
   - **Chequeos Periódicos** (plan mensual con protocolo de reintento y aviso a familiares — USD 1.000/mes)
   Cada producto cuenta con descripción completa y botón directo para iniciar la adquisición.
3. **Relevamiento y guardado de datos del cliente en Firestore Enterprise**:
   - Nombre, Apellido, Número celular con código internacional, Email, Fecha de nacimiento y País de residencia.
   - Autenticación segura con **Firebase Auth (Google Sign-In)** y reglas de seguridad auditadas (5/5) en `firestore.rules`.
4. **Pago a través de link de pago de dLocal Go**:
   - Soporta creación y validación vía **dLocal Go Payments API** (`POST /v1/payments`, `GET /v1/payments/{id}` y webhook `POST /api/webhooks/dlocalgo`), enlaces estáticos de dLocal Go (`DLOCALGO_LINK_*`), y modo **Sandbox** para pruebas inmediatas.
5. **Agendamiento en Google Calendar sobre slots disponibles**:
   - Habilitado únicamente después de validar el pago.
   - Consulta disponibilidad real (previniendo reservas duplicadas mediante transacciones atómicas en Firestore + **Google Calendar FreeBusy API** y creación de eventos con **Google Calendar Events API**).
6. **Envío de email de confirmación con archivo PDF de Términos y Condiciones**:
   - Genera dinámicamente el archivo `Terminos_y_Condiciones_ConVoz.pdf` personalizado con `pdfkit` (`GET /api/terms-pdf`).
   - Envía correo con texto de confirmación y PDF adjunto mediante **Gmail API (`gmail.send`)** o **SMTP (`nodemailer`)**.

---

## Arquitectura en Google Cloud

- **Google Cloud Run**: servidor Node.js / Express (`server.js`) que sirve la aplicación React + Vite (`dist/`) y las APIs REST (`/api/*`).
- **Cloud Firestore Enterprise (`convoz-db`)**: colecciones `products`, `orders`, `bookings` y `bookedSlots` definidas en `firebase-blueprint.json` y protegidas con `firestore.rules`.
- **Firebase Authentication**: inicio de sesión con Google (`GoogleAuthProvider`).
- **Google Workspace APIs**: Google Calendar API (`calendar-json.googleapis.com`) y Gmail API (`gmail.googleapis.com`).

---

## Variables de entorno opcionales

Copiá `.env.example` a `.env` para desarrollo local o configuralas en tu servicio de Cloud Run según las integraciones que actives:

- `VITE_GOOGLE_CLIENT_ID`: OAuth 2.0 Web Client ID para habilitar sincronización directa de Google Calendar y envío con Gmail API desde el navegador (requiere recompilar `npm run build` antes de desplegar).
- `DLOCALGO_API_KEY` / `DLOCALGO_SECRET_KEY` / `DLOCALGO_SANDBOX`: credenciales de la API de dLocal Go.
- `DLOCALGO_LINK_LLAMADAS_3`, `DLOCALGO_LINK_LLAMADAS_6`, `DLOCALGO_LINK_LLAMADAS_9`, `DLOCALGO_LINK_RECORDATORIOS_5`, `DLOCALGO_LINK_CHEQUEOS_MENSUAL`: links de pago estáticos alternativos de dLocal Go.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: configuración SMTP opcional para envío automático desde el backend.

---

## Desarrollo local

```bash
npm install
npm run build
npm start
```

La aplicación escuchará en `http://localhost:8080`.
