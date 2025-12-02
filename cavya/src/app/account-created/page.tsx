"use client";

import { Button } from "@/components/ui/button";
import React from "react";
import Link from "next/link";

export default function AccountCreated() {
  return (
    <div className="flex flex-col min-h-screen items-center justify-center px-4 sm:px-6 lg:px-8 py-7">
      <div className="w-full max-w-md space-y-5 text-center">
        <h1 className="text-3xl font-semibold">🎉 Account Created</h1>

        <p className="text-base text-gray-600">
          Please check your email to confirm your account. The email might be in
          your junk folder. Once confirmed, you’ll be able to log in.
        </p>

        <Link href="/" className="flex">
          <Button
            type="button"
            className="w-full transition-all h-14 hover:brightness-125 text-lg"
          >
            Sign in
          </Button>
        </Link>
      </div>
    </div>
  );
}
