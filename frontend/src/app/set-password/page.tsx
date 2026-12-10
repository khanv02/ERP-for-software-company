import type { Metadata } from 'next';
import { SetPasswordForm } from '@/features/auth/set-password-form';

export const metadata: Metadata = {
  title: 'Set Password',
  description: 'Activate your ERP account and set your password',
};

export default function SetPasswordPage() {
  return <SetPasswordForm />;
}
