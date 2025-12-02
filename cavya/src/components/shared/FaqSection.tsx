"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

export default function FaqSection() {
  return (
    <section id="faq" className="py-12 bg-off-white">
      <div className="container mx-auto max-w-7xl px-4 sm:px-8">
        <h2 className="text-3xl sm:text-4xl font-bold text-navy text-center mb-12">
          Frequently Asked Questions
        </h2>
        <div className="max-w-3xl mx-auto">
          <FaqItem
            question="What are credits and how do they work?"
            answer="Credits are our simple payment system. Each credit allows you to create one glossary or style guide. You purchase credits in packages, and they remain in your account until you use them. There's no expiration date."
          />

          <FaqItem
            question="How many credits do I need?"
            answer="It depends on your usage. Each glossary you create costs 1 credit, and each style guide costs 2 credits. If you're working on a large project with multiple documents, you might need more credits. Our Pro Pack offers the best value for regular users."
          />

          <FaqItem
            question="Can I get a refund for unused credits?"
            answer="We don't offer refunds for purchased credits, but they never expire, so you can use them whenever you need them in the future."
          />

          <FaqItem
            question="Do credits expire?"
            answer="No, your credits will never expire. Once purchased, they remain in your account until you use them, no matter how long that takes."
          />

          <FaqItem
            question="What payment methods do you accept?"
            answer="We accept all major credit cards including Visa, Mastercard, American Express, and Discover. All payments are processed securely."
          />
        </div>
      </div>
    </section>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="border-b border-light-gray pb-6 mb-6">
      <div
        className="flex justify-between items-center cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
      >
        <h3 className="text-xl font-bold text-navy">{question}</h3>
        <ChevronDown
          className={`text-coral transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
          size={20}
        />
      </div>

      {isOpen && (
        <div className="mt-4 text-gray">
          <p>{answer}</p>
        </div>
      )}
    </div>
  );
}
