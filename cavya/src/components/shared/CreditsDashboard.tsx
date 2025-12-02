"use client";

import { useCredits } from "@/contexts/CreditsContext";
import { useEffect, useState } from "react";
import Link from "next/link";
import { creditsService } from "@/app/services/credits.service";
import FileItem from "./FileItem";

export default function CreditsDashboard() {
  const {
    credits,
    isLoading: isCreditsLoading,
    error: creditsError,
  } = useCredits();

  interface UsageItem {
    id: string;
    name: string;
    credits: number;
  }

  const [usageData, setUsageData] = useState<{
    glossaryUsage: UsageItem[];
    styleGuideUsage: UsageItem[];
    totalUsedThisMonth: number;
  }>({
    glossaryUsage: [],
    styleGuideUsage: [],
    totalUsedThisMonth: 0,
  });

  const [isUsageLoading, setIsUsageLoading] = useState(true);
  const [usageError, setUsageError] = useState<string | null>(null);

  useEffect(() => {
    const fetchUsageData = async () => {
      try {
        setIsUsageLoading(true);
        const data = await creditsService.getUsageData();

        setUsageData({
          glossaryUsage: data.glossaryUsage || [],
          styleGuideUsage: data.styleGuideUsage || [],
          totalUsedThisMonth: data.totalUsedThisMonth || 0,
        });
      } catch (error) {
        console.error("Error fetching usage data:", error);
        if (error instanceof Error) {
          setUsageError(error.message);
        } else {
          setUsageError("An unknown error occurred");
        }
      } finally {
        setIsUsageLoading(false);
      }
    };

    fetchUsageData();
  }, []);

  const totalGlossaryCredits = usageData.glossaryUsage.reduce(
    (total, item) => total + item.credits,
    0
  );

  const totalStyleGuideCredits = usageData.styleGuideUsage.reduce(
    (total, item) => total + item.credits,
    0
  );

  return (
    <section className="py-6">
      <div className="container mx-auto max-w-7xl">
        <div className="bg-white rounded-xl p-6 sm:p-8 shadow-md mb-12">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4">
            <h2 className="text-3xl font-bold text-navy">
              Your Credit Balance
            </h2>
          </div>

          <div className="flex items-baseline mt-4">
            {isCreditsLoading ? (
              <div className="text-6xl font-bold text-navy mr-4 animate-pulse">
                <div className="h-16 w-12 bg-gray-200 rounded"></div>
              </div>
            ) : creditsError ? (
              <div className="text-xl text-red-500">{creditsError}</div>
            ) : (
              <>
                <div className="text-6xl font-bold text-navy mr-4">
                  {credits}
                </div>
                <div className="text-xl text-gray">credits remaining</div>
              </>
            )}
          </div>

          <div className="mt-6 pt-6 border-t border-light-gray">
            <h3 className="text-2xl font-bold text-navy mb-4">
              This Month&apos;s Usage
            </h3>

            {isUsageLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-gray-100 rounded-lg p-6 shadow-sm animate-pulse h-32"></div>
                <div className="bg-gray-100 rounded-lg p-6 shadow-sm animate-pulse h-32"></div>
              </div>
            ) : usageError ? (
              <div className="text-red-500 p-4">{usageError}</div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Glossary Usage */}
                  <div className="bg-white rounded-lg p-6 shadow-sm border border-light-gray">
                    <h4 className="text-lg font-bold text-navy mb-2">
                      Glossary Extractor
                    </h4>
                    <p className="text-gray">
                      {totalGlossaryCredits} credits used this month
                    </p>

                    {usageData.glossaryUsage.length > 0 ? (
                      <div className="mt-4">
                        <h5 className="text-sm font-semibold text-navy mb-2">
                          Breakdown:
                        </h5>
                        <div className="space-y-1 max-h-[10.5rem] overflow-y-auto pr-1">
                          <ul className="space-y-1">
                            {usageData.glossaryUsage.map((item) => (
                              <li
                                key={item.id}
                                className="text-sm text-gray flex justify-between items-center"
                              >
                                <FileItem fileName={item.name} length={30} />
                                <span>{item.credits} credits</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-gray-400">
                        No glossaries used this month
                      </p>
                    )}
                  </div>

                  {/* Style Guide Usage */}
                  <div className="bg-white rounded-lg p-6 shadow-sm border border-light-gray">
                    <h4 className="text-lg font-bold text-navy mb-2">
                      Style Guide Creator
                    </h4>
                    <p className="text-gray">
                      {totalStyleGuideCredits} credits used this month
                    </p>

                    {usageData.styleGuideUsage.length > 0 ? (
                      <div className="mt-4">
                        <h5 className="text-sm font-semibold text-navy mb-2">
                          Breakdown:
                        </h5>
                        <div className="space-y-1 max-h-[10.5rem] overflow-y-auto pr-1">
                          <ul className="space-y-1">
                            {usageData.styleGuideUsage.map((item) => (
                              <li
                                key={item.id}
                                className="text-sm text-gray flex justify-between items-center"
                              >
                                <FileItem fileName={item.name} length={30} />
                                <span>{item.credits} credits</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-4 text-sm text-gray-400">
                        No style guides used this month
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-6 text-right">
                  <p className="text-sm text-gray">
                    Total credits used this month:{" "}
                    <span className="font-semibold">
                      {usageData.totalUsedThisMonth}
                    </span>
                  </p>
                  <div className="flex flex-end items-end align-middle justify-end text-right flex-1">
                    <Link
                      href="/history"
                      className="mt-4 inline-block text-sm font-medium text-coral hover:underline"
                    >
                      View History
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
