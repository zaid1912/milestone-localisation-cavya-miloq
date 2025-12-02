import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sgMail from '@sendgrid/mail';

@Injectable()
export class EmailService {
  constructor(private configService: ConfigService) {
    const apiKey = this.configService.get<string>('SENDGRID_API_KEY');
    if (apiKey) {
      sgMail.setApiKey(apiKey);
    }
  }

  async sendInvitationEmail(email: string, token: string, inviterName: string) {
    const frontendUrl = this.configService.get<string>('FRONTEND_URL', 'http://localhost:5173');
    const invitationUrl = `${frontendUrl}/signup?token=${token}`;

    const msg = {
      to: email,
      from: this.configService.get<string>('FROM_EMAIL', 'noreply@miloq.ai'),
      subject: `You're invited to join Miloq AI`,
      text: `
        Hi there!

        ${inviterName} has invited you to join Miloq AI - the ultimate localization QA platform.

        Click the following link to create your account:
        ${invitationUrl}

        This invitation will expire in 7 days.

        Best regards,
        The Miloq AI Team
      `,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #2563eb;">Miloq AI</h1>
          </div>

          <h2>You're invited to join Miloq AI!</h2>

          <p>Hi there!</p>

          <p><strong>${inviterName}</strong> has invited you to join <strong>Miloq AI</strong> - the ultimate localization QA platform.</p>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${invitationUrl}"
               style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold;">
              Create Your Account
            </a>
          </div>

          <p style="color: #666; font-size: 14px;">
            This invitation will expire in 7 days. If you can't click the button above, copy and paste this link into your browser:
          </p>
          <p style="color: #666; font-size: 14px; word-break: break-all;">
            ${invitationUrl}
          </p>

          <hr style="margin: 30px 0; border: none; border-top: 1px solid #eee;">
          <p style="color: #666; font-size: 12px;">
            Best regards,<br>
            The Miloq AI Team
          </p>
        </div>
      `,
    };

    try {
      await sgMail.send(msg);
      return { success: true };
    } catch (error) {
      console.error('SendGrid error:', error);
      throw new Error('Failed to send invitation email');
    }
  }
}