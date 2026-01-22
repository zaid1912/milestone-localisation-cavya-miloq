"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import StyleGuidesTable from "../usage/StyleGuidesTable";
import GlossariesTable from "../usage/GlossariesTable";
import AnalysersTable from "../usage/AnalysersTable";
import StyleGuidesTableHistory from "../history/StyleGuidesTableHistory";
import GlossariesTableHistory from "../history/GlossariesTableHistory";
import AnalysersTableHistory from "../history/AnalysersTableHistory";
import PaymentsTableHistory from "../history/PaymentTableHistory";
import CreditsHistoryTable from "../history/CreditsTableHistory";
import FileHistoryTable from "../history/FileTableHistory";
import PaymentsTableAdmin from "../usage/PaymentTable";
import CreditsTableAdmin from "../usage/CreditsTableAdmin";

export default function UsersDashboard({ adminView = true }) {
  const router = useRouter();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [activeTab, setActiveTab] = useState("style-guides");

  const handleTabChange = (value: string) => {
    if (value === "cavyaqa") {
      router.push("/miloq");
      return;
    }
    setActiveTab(value);
  };

  return (
    <Tabs
      defaultValue="style-guides"
      onValueChange={handleTabChange}
      className="w-full"
    >
      <div className="mb-4 w-full">
        <TabsList className=" h-auto p-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1">
          <TabsTrigger
            value="style-guides"
            className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto"
          >
            Style Guides
          </TabsTrigger>
          <TabsTrigger
            value="glossaries"
            className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto"
          >
            Glossaries
          </TabsTrigger>
          <TabsTrigger
            value="analysers"
            className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto"
          >
            Document Analyser
          </TabsTrigger>
          <TabsTrigger
            value="payment-history"
            className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto"
          >
            Payment History
          </TabsTrigger>
          <TabsTrigger
            value="credits"
            className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto"
          >
            Credits History
          </TabsTrigger>
          {!adminView && (
            <TabsTrigger
              value="all-files"
              className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto col-span-2 sm:col-span-1"
            >
              All Files
            </TabsTrigger>
          )}
          <TabsTrigger
            value="cavyaqa"
            className="hover:text-accent-foreground text-xs sm:text-sm px-2 py-2 h-auto"
          >
            CavyaQA
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="style-guides" className="mt-0">
        {adminView ? <StyleGuidesTable /> : <StyleGuidesTableHistory />}
      </TabsContent>

      <TabsContent value="glossaries" className="mt-0">
        {adminView ? <GlossariesTable /> : <GlossariesTableHistory />}
      </TabsContent>

      <TabsContent value="analysers" className="mt-0">
        {adminView ? <AnalysersTable /> : <AnalysersTableHistory />}
      </TabsContent>

      <TabsContent value="payment-history" className="mt-0">
        {adminView ? <PaymentsTableAdmin /> : <PaymentsTableHistory />}
      </TabsContent>

      <TabsContent value="credits" className="mt-0">
        {adminView ? <CreditsTableAdmin /> : <CreditsHistoryTable />}
      </TabsContent>

      <TabsContent value="all-files" className="mt-0">
        {adminView ? <></> : <FileHistoryTable />}
      </TabsContent>
      <TabsContent value="cavyaqa" className="mt-0">
        {adminView ? <></> : <></>}
      </TabsContent>
    </Tabs>
  );
}
