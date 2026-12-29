import type { Metadata } from 'next';
import { LoginForm } from '@/features/auth/login-form';

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to the internal ERP workspace',
};

export default function LoginPage() {
  return <LoginForm devModeAvailable={process.env.NODE_ENV !== 'production'} />;
}
