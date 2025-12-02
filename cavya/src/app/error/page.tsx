import { Button } from "@/components/ui/button";
import Image from "next/image";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4 md:p-6 lg:p-8">
      <div className="flex max-w-md flex-col items-center text-center space-y-6">
        {/* Logo placeholder - replace src with your company logo */}
        <Image
          src="/cavya-ai-cropped-bgremoved.png"
          alt="Company Logo"
          width={180}
          height={60}
          className="mb-4"
        />

        <h1 className="text-4xl font-bold tracking-tighter sm:text-5xl">404</h1>

        <p className="text-xl font-medium">Page not found</p>

        <p className="text-muted-foreground">
          Sorry, we couldn&apos;t find the page you&apos;re looking for. Please
          check the URL or return home.
        </p>

        <Button asChild className="min-w-[140px]">
          <Link href="/">Return Home</Link>
        </Button>
      </div>
    </main>
  );
}
