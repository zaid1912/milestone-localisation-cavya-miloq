"use client";

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import LoadingState from '@/components/shared/LoadingState';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import Image from 'next/image';

function ConfirmEmailContent() {
  const [status, setStatus] = useState<'loading' | 'success' | 'error' | 'expired'>('loading');
  const [message, setMessage] = useState('');
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const token = searchParams.get('token');
    const email = searchParams.get('email');

    if (!token || !email) {
      setStatus('error');
      setMessage('Invalid confirmation link');
      return;
    }

    // Make API call to confirm email
    confirmEmail(token, email);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const confirmEmail = async (token: string, email: string) => {
    try {
      const response = await fetch(`/api/confirm-email?token=${token}&email=${encodeURIComponent(email)}`);
      
      if (response.ok) {
        setStatus('success');
        setMessage('Your email has been confirmed successfully!');
        
        // Redirect to login after 3 seconds
        setTimeout(() => {
          router.push('/login?message=email-confirmed');
        }, 3000);
      } else {
        const errorText = await response.text();
        if (errorText.includes('expired')) {
          setStatus('expired');
          setMessage('This confirmation link has expired');
        } else {
          setStatus('error');
          setMessage('Failed to confirm email');
        }
      }
    } catch (error) {
      console.error('Confirmation error:', error);
      setStatus('error');
      setMessage('An error occurred while confirming your email');
    }
  };

  if (status === 'loading') {
    return <LoadingState />;
  }

  return (
    <div className="flex flex-col min-h-screen items-center justify-center px-4 sm:px-6 lg:px-8 py-7">
      <div className="w-full max-w-md space-y-8 text-center">
        <div className="flex items-center justify-center gap-3 mb-2">
          <Link href="/">
            <Image
              src="/cavya-ai-cropped-bgremoved.png"
              width={150}
              height={150}
              alt="Cavya AI Logo"
            />
          </Link>
        </div>

        {status === 'success' && (
          <div className="space-y-4">
            <div className="text-green-600 text-6xl">✓</div>
            <h2 className="text-2xl font-medium text-green-800">Email Confirmed!</h2>
            <p className="text-gray-600">{message}</p>
            <p className="text-sm text-gray-500">Redirecting you to login...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-4">
            <div className="text-red-600 text-6xl">✗</div>
            <h2 className="text-2xl font-medium text-red-800">Confirmation Failed</h2>
            <p className="text-gray-600">{message}</p>
            <Button asChild className="w-full">
              <Link href="/login">Back to Login</Link>
            </Button>
          </div>
        )}

        {status === 'expired' && (
          <div className="space-y-4">
            <div className="text-orange-600 text-6xl">⏰</div>
            <h2 className="text-2xl font-medium text-orange-800">Link Expired</h2>
            <p className="text-gray-600">{message}</p>
            <p className="text-sm text-gray-500">Please request a new confirmation email</p>
            <Button asChild className="w-full">
              <Link href="/resend-confirmation">Resend Confirmation</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ConfirmEmailPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ConfirmEmailContent />
    </Suspense>
  );
}