// Sends transactional email (password reset codes) over SMTP.
//
// Any SMTP provider works, including free ones: Gmail with an app password,
// Brevo (300 emails/day free) or Resend (3,000/month free). Set SMTP_* in .env.
//
// With no SMTP configured and NODE_ENV not "production", the email is printed
// to the server console instead, so the reset flow works in local development.
import nodemailer from 'nodemailer';

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM, NODE_ENV } = process.env;
const port = Number(SMTP_PORT) || 587;

const transport = SMTP_HOST
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465, // 465 = TLS from the start; 587 upgrades with STARTTLS
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    })
  : null;

export const emailConfigured = Boolean(transport);

export async function sendMail({ to, subject, text, html }) {
  if (transport) {
    await transport.sendMail({ from: MAIL_FROM || SMTP_USER, to, subject, text, html });
    return;
  }
  if (NODE_ENV === 'production') {
    // Never print codes in production logs.
    console.warn(`[mail] SMTP is not configured; could not send "${subject}".`);
    return;
  }
  console.log(`\n[mail · dev] To: ${to}\n[mail · dev] Subject: ${subject}\n${text}\n`);
}
