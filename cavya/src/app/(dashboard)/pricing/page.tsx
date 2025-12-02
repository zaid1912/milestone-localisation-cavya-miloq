import PageHeader from "@/components/shared/PageHeader";
import CreditsDashboard from "@/components/shared/CreditsDashboard";
import PricingSection from "@/components/shared/PricingSection";
import FaqSection from "@/components/shared/FaqSection";

export default function Home() {
  return (
    <main>
      <PageHeader />
      <PricingSection />
      <CreditsDashboard />
      <FaqSection />
    </main>
  );
}
