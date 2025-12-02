"use client";
import { userManagementService } from "@/app/services/user-dashboard.service";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GlossariesTab from "@/components/user-dashboard/specific-user/glossaries-tab";
import PaymentHistoryTab from "@/components/user-dashboard/specific-user/payment-history-tab";
import { UserInfoSkeleton } from "@/components/user-dashboard/specific-user/Skeletons";
import StyleguidesTab from "@/components/user-dashboard/specific-user/styleguides-tab";
import AnalysersTab from "@/components/user-dashboard/specific-user/analysers-tab";
import UserDetailsTab from "@/components/user-dashboard/specific-user/user-details-tab";
import { use, useEffect, useState } from "react";

// Type definitions
interface PaymentHistory {
  date: string;
  amount: number;
  description: string;
  credits: number;
  stripeCustomerId?: string;
  stripeSessionId?: string;
  invoiceNumber: string;
  status: string;
}

interface StyleGuide {
  id: string;
  targetLanguages: string[];
  sourceLanguage: string;
  documentType: string;
  client?: string;
  targetAudience?: string;
  generatedText: string;
  createdAt: string;
  revisionCount: number;
  inputTokens: number;
  outputTokens: number;
  isLargeDocument: boolean | null;
  totalChunks: number | null;
  currentProcessedChunks: number | null;
  fileUrl: string;
  isMultipleFiles: boolean;
  fileCount: number;
  aiProvider: string;
}

interface Glossary {
  id: string;
  targetLanguages: string[];
  sourceLanguage: string;
  documentType: string;
  generatedGlossary: string;
  createdAt: string;
  revisionCount: number;
  inputTokens: number;
  outputTokens: number;
  fileUrl: string;
  isMultipleFiles: boolean;
  fileCount: number;
  aiProvider: string;
}

interface Analyser {
  id: string;
  fileName: string;
  generatedText: string;
  createdAt: string;
  revisionCount: number;
  inputTokens: number;
  outputTokens: number;
  fileUrl: string;
  isMultipleFiles: boolean;
  fileCount: number;
  aiProvider: string;
}

interface UserData {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  credits: number;
  ip: string;
  status: string;
  signUpDate: string;
  emailVerified: boolean;
  authProvider: string;
  amountSpent: number;
  isAdmin: boolean;
  marketingEnabled: boolean;
  paymentHistory: PaymentHistory[];
  styleGuides: StyleGuide[];
  glossaries: Glossary[];
  analysers: Analyser[];
  totalStyleGuides: number;
  totalGlossaries: number;
  totalAnalysers: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}

interface ApiResponse {
  user: UserData;
  success: boolean;
}

export interface ProcessedUserInfo {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  credits: number;
  status: string;
  signUpDate: string;
  emailVerified: boolean;
  authProvider: string;
  amountSpent: number;
  ipAddress: string;
  marketing: boolean;
  adminAccess: boolean;
  paymentHistory: {
    package: string;
    date: string;
    amount: string;
    credits: number;
    stripeCustomerId?: string;
    stripeSessionId?: string;
    invoiceNumber: string;
    status: string;
  }[];
}

export default function UserInfoPage({
  params,
}: {
  params: Promise<{ user_id: string }>;
}) {
  const { user_id } = use(params);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        const result: ApiResponse =
          await userManagementService.getUserInfoByUserId(user_id);

        if (!result.success || !result.user) {
          setError("Failed to fetch user data");
        } else {
          setUserData(result.user);
        }
      } catch (err) {
        console.error("Error fetching user data:", err);
        setError("Failed to fetch user data");
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [user_id]);

  if (loading) {
    return <UserInfoSkeleton />;
  }
  // Show error state
  if (error || !userData) {
    return (
      <div className="container mx-auto px-4">
        <div className="flex items-center justify-center h-64">
          <div className="text-red-500 text-center">
            Error: {error || "Failed to load user data"}
          </div>
        </div>
      </div>
    );
  }

  // Process user data for components
  const user: ProcessedUserInfo = {
    id: user_id,
    firstName: userData.first_name,
    lastName: userData.last_name,
    email: userData.email,
    credits: userData.credits,
    status: userData.status,
    signUpDate: userData.signUpDate,
    emailVerified: userData.emailVerified,
    authProvider: userData.authProvider,
    amountSpent: userData.amountSpent,
    ipAddress: userData.ip,
    marketing: userData.marketingEnabled,
    adminAccess: userData.isAdmin,
    paymentHistory: userData.paymentHistory.map((tx) => ({
      package: tx.description,
      date: new Date(tx.date).toLocaleString("en-US", { timeZone: "UTC" }),
      amount: `$${tx.amount}`,
      credits: tx.credits,
      stripeCustomerId: tx.stripeCustomerId,
      stripeSessionId: tx.stripeSessionId,
      invoiceNumber: tx.invoiceNumber,
      status: tx.status,
    })),
  };

  return (
    <div className="container mx-auto px-4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">User Details</h1>
        <p className="text-muted-foreground">
          Detailed information for{" "}
          <span className="font-semibold">{user.firstName}</span>
        </p>
      </div>

      <Tabs defaultValue="details" className="w-full">
        <TabsList className="">
          <TabsTrigger 
            value="details" 
            className=""
          >
            User Details
          </TabsTrigger>
          <TabsTrigger 
            value="payments" 
            className=""
          >
            Payment History
          </TabsTrigger>
          <TabsTrigger 
            value="glossaries" 
            className=""
          >
            <span className="sm:hidden">Glossaries ({userData.totalGlossaries})</span>
            <span className="hidden sm:inline">Glossaries ({userData.totalGlossaries})</span>
          </TabsTrigger>
          <TabsTrigger 
            value="styleguides" 
            className="text-xs sm:text-sm px-2 py-2 sm:px-3 sm:py-1.5 whitespace-nowrap"
          >
            <span className="sm:hidden">Styleguides ({userData.totalStyleGuides})</span>
            <span className="hidden sm:inline">Styleguides ({userData.totalStyleGuides})</span>
          </TabsTrigger>
          <TabsTrigger 
            value="analysers" 
            className="text-xs sm:text-sm px-2 py-2 sm:px-3 sm:py-1.5 whitespace-nowrap"
          >
            <span className="sm:hidden">Analysers ({userData.totalAnalysers})</span>
            <span className="hidden sm:inline">Analysers ({userData.totalAnalysers})</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="details">
          <UserDetailsTab user={user} loading={loading} />
        </TabsContent>

        <TabsContent value="payments">
          <PaymentHistoryTab user={user} loading={loading} />
        </TabsContent>

        <TabsContent value="glossaries">
          <GlossariesTab glossaries={userData.glossaries} loading={loading} />
        </TabsContent>

        <TabsContent value="styleguides">
          <StyleguidesTab
            styleGuides={userData.styleGuides}
            // userId={user_id}
            loading={loading}
          />
        </TabsContent>

        <TabsContent value="analysers">
          <AnalysersTab
            analysers={userData.analysers}
            loading={loading}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}