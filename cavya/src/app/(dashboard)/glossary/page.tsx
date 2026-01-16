import GlossaryForm from "@/components/forms/GlossaryForm";
import { Info } from "lucide-react";

export default function GlossaryPage() {
  return (
    <div>
      <div className="flex mb-6 flex-col">
        <h1 className="text-2xl text-center font-bold">Glossary Generator</h1>

        <p className="text-center text-sm font-medium">
          Complete confidentiality guaranteed – your files are encrypted, stored
          privately in your account, and never used to train AI models.
        </p>

        {/* Info Banner */}
        <div className="mt-6 mx-auto max-w-4xl rounded-lg border border-[f2f2d5] bg-[#F8F8F1] px-4 py-3 text-primary">
          <div className="flex items-start gap-3">
            <Info className="h-5 w-5 mt-0.5 text-primary" />
            <p className="text-sm leading-relaxed">
              <span className="font-semibold">Important:</span> This tool works
              with <span className="font-semibold">single-language files</span>{" "}
              to extract key terms. It provides context and AI-generated
              translations for these terms.{" "}
              <span className="font-semibold">
                Bilingual or multilingual files are not supported.
              </span>
            </p>
          </div>
        </div>
      </div>

      <GlossaryForm />
    </div>
  );
}
