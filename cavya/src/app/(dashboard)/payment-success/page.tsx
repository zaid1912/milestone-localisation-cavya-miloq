"use client";
import { useState, useEffect } from "react";
import { Check, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { paymentService } from "@/app/services/stripe.service";

export default function PaymentSuccess() {
  const searchParams = useSearchParams();
  const session_id = searchParams.get("session_id");
  interface SessionData {
    metadata: {
      credits: string;
      package: string;
    };
  }

  const [sessionData, setSessionData] = useState<SessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchSessionData() {
      if (!session_id) return;

      try {
        setLoading(true);
        const data = await paymentService.getSession(session_id);
        setSessionData(data);
      } catch (err) {
        console.error("Error fetching session data:", err);
        setError("Could not verify your payment. Please contact support.");
      } finally {
        setLoading(false);
      }
    }

    fetchSessionData();
  }, [session_id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block w-8 h-8 border-4 border-navy border-t-transparent rounded-full animate-spin mb-4"></div>
          <h2 className="text-2xl font-bold text-navy">
            Verifying your payment...
          </h2>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center">
        <div className="text-center max-w-md px-4">
          <div className="bg-red-100 p-4 rounded-full inline-flex items-center justify-center mb-6">
            <X size={32} className="text-red-600" />
          </div>
          <h2 className="text-2xl font-bold text-navy mb-4">
            Payment Verification Failed
          </h2>
          <p className="text-gray mb-6">{error}</p>
          <Link
            href="/pricing"
            className="inline-flex items-center text-coral hover:text-light-coral transition-colors"
          >
            <span>Return to pricing</span>
            <ChevronRight size={16} className="ml-1" />
          </Link>
        </div>
      </div>
    );
  }

  const credits = sessionData?.metadata?.credits || "0";
  const packageName = sessionData?.metadata?.package || "Credits package";

  return (
    <div className="flex items-center justify-center align-middle ">
      <div className="text-center max-w-md px-4">
        <div className="bg-teal-100 p-4 rounded-full inline-flex items-center justify-center mb-6">
          <Check size={32} className="text-teal" />
        </div>

        <h2 className="text-2xl font-bold text-navy mb-4">
          Payment Successful!
        </h2>

        <div className="bg-cream p-6 rounded-xl mb-6">
          <h3 className="text-lg font-semibold text-navy mb-2">
            {packageName}
          </h3>
          <div className="flex items-center justify-center space-x-2">
            <span className="text-3xl font-bold text-navy">{credits}</span>
            <span className="text-gray">credits added to your account</span>
          </div>
        </div>

        <p className="text-gray mb-6">
          Thank you for your purchase! Your credits have been added to your
          account and are ready to use.
        </p>

        <div className="flex justify-center space-x-4">
          <Link
            href="/style-guide"
            className="px-6 py-3 bg-teal text-white font-semibold rounded-lg hover:bg-light-coral transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-coral/20"
          >
            Create Style Guide
          </Link>

          <Link
            href="/glossary"
            className="px-6 py-3 bg-white border border-light-gray text-navy font-semibold rounded-lg hover:border-yellow transition-all hover:-translate-y-0.5 hover:shadow-lg"
          >
            Create Glossary
          </Link>
        </div>
      </div>
    </div>
  );
}
