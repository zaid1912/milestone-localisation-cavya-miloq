"use client";
import { useState } from "react";
import { Check, CreditCard } from "lucide-react";
import { loadStripe } from "@stripe/stripe-js";
import { paymentService } from "@/app/services/stripe.service";

const stripePromise = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
);

export default function PricingSection() {
  const [loadingStarterPack, setLoadingStarterPack] = useState(false);
  const [loadingProPack, setLoadingProPack] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handlePayment = async (
    packageName: string,
    amount: number,
    credits: number
  ) => {
    try {
      if (packageName === "Starter Pack") {
        setLoadingStarterPack(true);
      }
      if (packageName === "Pro Pack") {
        setLoadingProPack(true);
      }
      setErrorMessage("");

      const session = await paymentService.createCheckoutSession({
        packageName,
        amount,
        credits,
      });

      const stripe = await stripePromise;
      if (!stripe) throw new Error("Stripe failed to initialize.");
      const { error } = await stripe.redirectToCheckout({
        sessionId: session.id,
      });

      if (error) {
        setErrorMessage(error.message || "An unknown error occurred.");
      }
    } catch (error) {
      if (error instanceof Error) {
        setErrorMessage(error.message || "Payment failed. Please try again.");
      } else {
        setErrorMessage("Payment failed. Please try again.");
      }
      console.error("Payment error:", error);
    } finally {
      setLoadingStarterPack(false);
      setLoadingProPack(false);
    }
  };

  return (
    <section id="pricing" className="py-6">
      <div className="container mx-auto max-w-7xl">
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold text-navy mb-4">
            Add Credits to Your Account
          </h2>
          <p className="text-lg text-gray">
            Choose the package that works for you. No subscriptions, no hidden
            fees.
          </p>
        </div>

        {errorMessage && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg">
            {errorMessage}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-8">
          <PricingCard
            name="Starter Pack"
            price="$10"
            description="Perfect for occasional use or small projects."
            credits={40}
            features={[
              "Create 40 glossaries or 20 style guides",
              "Support for all 150+ languages",
              "No expiration date",
            ]}
            popular={false}
            disabled={loadingProPack || loadingStarterPack}
            onBuyNow={() => handlePayment("Starter Pack", 1000, 40)}
            loading={loadingStarterPack}
          />

          <PricingCard
            name="Pro Pack"
            price="$20"
            description="Ideal for regular users and professional translators."
            credits={100}
            features={[
              "Create 100 glossaries or 50 style guides",
              "Support for all 150+ languages",
              "No expiration date",
              "Save 20% compared to Starter Pack",
            ]}
            disabled={loadingProPack || loadingStarterPack}
            popular={true}
            onBuyNow={() => handlePayment("Pro Pack", 2000, 100)}
            loading={loadingProPack}
          />
        </div>

        <PaymentInfo />
      </div>
    </section>
  );
}

interface PricingCardProps {
  name: string;
  price: string;
  description: string;
  credits: number;
  features: string[];
  popular: boolean;
  onBuyNow: () => void;
  loading: boolean;
  disabled?: boolean;
}

function PricingCard({
  name,
  price,
  description,
  credits,
  features,
  popular,
  onBuyNow,
  loading,
  disabled = false,
}: PricingCardProps) {
  return (
    <div className="bg-white rounded-xl p-8 sm:p-10 shadow-md border-2 border-light-gray hover:border-yellow transition-all hover:-translate-y-1 hover:shadow-lg flex flex-col h-full relative">
      {popular && (
        <div className="absolute -top-3 right-8 bg-coral text-white text-sm font-semibold py-1 px-3 rounded-full">
          Best Value
        </div>
      )}

      <div className="mb-8">
        <div className="text-2xl font-bold text-navy mb-2">{name}</div>
        <div className="text-5xl font-bold text-navy mb-2">{price}</div>
        <div className="text-gray">{description}</div>
      </div>

      <div className="flex items-center mb-6">
        <div className="text-2xl font-bold text-navy">{credits}</div>
        <div className="text-gray ml-2">credits</div>
      </div>

      <div className="flex-grow mb-8">
        {features.map((feature, index) => (
          <div key={index} className="flex items-start mb-4">
            <Check className="text-teal mr-3 mt-1 flex-shrink-0" size={20} />
            <p className="text-gray">{feature}</p>
          </div>
        ))}
      </div>

      <div className="mt-auto">
        <button
          onClick={onBuyNow}
          disabled={loading || disabled}
          className=" w-full text-center px-6 py-3 bg-coral text-white font-semibold rounded-lg hover:bg-light-coral transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-coral/20 disabled:opacity-70 disabled:hover:translate-y-0 disabled:cursor-not-allowed flex items-center justify-center"
        >
          {loading ? (
            <span className="inline-block w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></span>
          ) : (
            <CreditCard size={18} className="mr-2" />
          )}
          {loading ? "Processing..." : "Buy Now"}
        </button>
      </div>
    </div>
  );
}

function PaymentInfo() {
  return (
    <div className="mt-6 bg-cream p-6 rounded-xl">
      <div className="flex items-start space-x-4">
        <div className="bg-white p-3 rounded-full">
          <CreditCard className="text-navy" size={24} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-navy mb-2">Secure Payment</h3>
          <p className="text-gray">
            All payments are processed securely through Stripe. We accept all
            major credit cards and never store your payment information.
          </p>
        </div>
      </div>
    </div>
  );
}
