"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface FullPageSpinnerProps {
  message?: string;
  isRevision?: boolean;
}

const FullPageSpinner = ({
  message = "Processing...",
  isRevision = false,
}: FullPageSpinnerProps) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const spinner = (
    <div
      className="fixed inset-0 bg-white/90 backdrop-blur-md flex items-center justify-center"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 999999,
      }}
    >
      <div className="flex flex-col items-center space-y-4 text-center max-w-md px-4">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-gray-700 text-md">
          {isRevision
            ? message.replace(/Generating|Analyzing/, "Updating")
            : message}
        </p>
        <div className="space-y-1">
          <p className="text-gray-600 whitespace-nowrap text-md">
            This can take a few minutes depending on the size of your document.
          </p>
          <p className="text-gray-800 text-md font-medium">
            <strong>Please keep this window open.</strong>
          </p>
        </div>
        <div className="p-3 bg-coral/15 border border-coral rounded-md text-center">
          <p className="text-navy text-sm font-semibold">
            Please don&apos;t refresh or close this tab.
          </p>
          <p className="text-navy/80 text-sm mt-1">
            {isRevision
              ? "If you leave now, the result may be lost."
              : "If you leave now, your credits will still be deducted and the result may be lost."}
          </p>
        </div>
      </div>
    </div>
  );

  return createPortal(spinner, document.body);
};

export default FullPageSpinner;
