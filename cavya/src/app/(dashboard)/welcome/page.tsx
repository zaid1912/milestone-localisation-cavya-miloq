"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Languages } from "lucide-react";

const ToolOption = ({
  icon,
  title,
  summary,
  details,
  iconBg,
  onClick,
}: {
  icon: string;
  title: string;
  summary: string;
  details?: { title: string; items: string[] }[];
  iconBg: string;
  onClick: () => void;
}) => {
  return (
    <div
      onClick={onClick}
      className="relative mb-3 cursor-pointer overflow-hidden rounded-2xl border-2 border-transparent bg-white p-5 shadow-md transition-all duration-300 hover:-translate-y-2 hover:border-[#F37A7E] hover:shadow-xl"
    >
      <div className="absolute left-0 top-0 h-full w-full -translate-x-full bg-gradient-to-r from-transparent via-[#f37a7e1a] to-transparent transition-all duration-500 hover:translate-x-full"></div>

      <div className="relative z-10 flex flex-col md:flex-row items-center md:gap-4">
        <div
          className={clsx(
            "flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full text-2xl text-white",
            iconBg
          )}
        >
          {icon === "Languages" ? <Languages size={32} /> : icon}
        </div>
        <div className="mt-4 md:mt-0 md:text-left">
          <h3 className="text-xl font-semibold">{title}</h3>
          <p className="text-sm">{summary}</p>
        </div>
        <div className="ml-auto hidden text-2xl text-[#F37A7E] transition-transform duration-300 group-hover:translate-x-2 md:block">
          →
        </div>
      </div>

      {details && (
        <div className="mt-6 grid grid-cols-1 gap-5 border-t border-gray-200 pt-6 sm:grid-cols-2">
          {details.map((detail, i) => (
            <div key={i}>
              <div className="text-xs font-semibold uppercase tracking-wide">
                {detail.title}
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {detail.items.map((item, j) => (
                  <li key={j} className="relative pl-4">
                    <span className="absolute left-0 text-[#F9C22E]">•</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function Welcome() {
  const router = useRouter();

  return (
    <main className="flex flex-col items-center overflow-y-hidden py-0 px-0 lg:py-2">
      <div className="flex flex-col items-center text-center">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <Image
            src="/cavya-ai-cropped-bgremoved.png"
            alt="Company Logo"
            width={180}
            height={60}
            className="mb-1 hidden md:block"
          />
          <p className="max-w-sm text-base font-medium">
            Professional AI translation tools that save hours of preparation
            time
          </p>
        </div>

        <div className="mt-2 max-w-2xl">
          <h2 className="text-center text-lg md:text-2xl font-semibold mb-2 md:mb-4">
            Choose your tool to get started
          </h2>

          <div className="max-w-xl mx-auto px-2.5 lg:px-0">
            <ToolOption
              icon="Languages"
              title="Kavia QA"
              summary="Rule based + AI quality assurance to catch linguists + stylistic errors. Get the best of both worlds: all the traditional checks + linguistic checks by AI."
              iconBg="bg-gradient-to-br from-[#32746D] to-[#2D6B63]"
              onClick={() => router.push("/miloq")}
            />
            <ToolOption
              icon="📚"
              title="Glossary Generator"
              summary="Extract key terms from documents and create multilingual glossaries instantly"
              iconBg="bg-gradient-to-br from-[#32746D] to-[#4A9B8E]"
              onClick={() => router.push("/glossary")}
            />

            <ToolOption
              icon="🎨"
              title="Style Guide Creator"
              summary="Define tone, voice, and terminology for consistent translations across projects"
              iconBg="bg-gradient-to-br from-[#F37A7E] to-[#FF9499]"
              onClick={() => router.push("/style-guide")}
            />

            <ToolOption
              icon="🔍"
              title="Smart Document Analyser"
              summary="Get comprehensive document insights in seconds, from complexity scoring to translation readiness assessment"
              iconBg="bg-gradient-to-br from-[#6366F1] to-[#8B5CF6]"
              onClick={() => router.push("/analyser")}
            />
          </div>

          <div className="mt-3 md:mt-5 rounded-xl border-l-4 border-[#F9C22E] bg-[#f9c22e1a] p-4 text-sm text-[#666]">
            <p>
              <span className="font-semibold text-[#F37A7E]">
                Secure & Private:
              </span>
              {` Your files aren't stored, your data isn't used to train AI, and
              you won't violate any NDAs. `}
              <span className="font-semibold text-[#F37A7E]">
                No subscription fees
              </span>
              {` - pay as you go after your free credits are over.`}
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
