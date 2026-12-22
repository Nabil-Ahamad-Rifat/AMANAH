import "server-only";

import nodemailer, { type Transporter } from "nodemailer";
import { z } from "zod";

const smtpSchema = z.object({
  SMTP_HOST: z.string().trim().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  SMTP_USER: z.string().trim().min(1),
  SMTP_PASSWORD: z.string().min(1),
  SMTP_FROM: z.string().email(),
});

let transporter: Transporter | undefined;

function getTransporter(): { client: Transporter; from: string } {
  const parsed = smtpSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Email delivery is not configured. Set: ${[...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(", ")}`,
    );
  }

  transporter ??= nodemailer.createTransport({
    host: parsed.data.SMTP_HOST,
    port: parsed.data.SMTP_PORT,
    secure: parsed.data.SMTP_SECURE === "true",
    auth: {
      user: parsed.data.SMTP_USER,
      pass: parsed.data.SMTP_PASSWORD,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  return { client: transporter, from: parsed.data.SMTP_FROM };
}

export async function sendSignInCode(
  email: string,
  code: string,
): Promise<void> {
  const { client, from } = getTransporter();
  await client.sendMail({
    from,
    to: email,
    subject: "Your AMANAH sign-in code",
    text: `Your sign-in code is ${code}. It expires in five minutes. If you did not request it, ignore this email.`,
  });
}

export async function sendStaffInvitation(
  email: string,
  invitationUrl: string,
): Promise<void> {
  const { client, from } = getTransporter();
  await client.sendMail({
    from,
    to: email,
    subject: "AMANAH staff dashboard invitation",
    text: `You have been invited to the AMANAH staff dashboard. Sign in with this email address, then accept the invitation: ${invitationUrl}`,
  });
}
