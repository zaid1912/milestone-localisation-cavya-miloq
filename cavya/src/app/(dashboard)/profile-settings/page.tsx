"use client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserCircle, Lock, Loader2 } from "lucide-react";
import ChangePasswordPage from "../change-password/page";
import { useUser } from "@/contexts/UserContext";
import { UpdateProfileForm } from "@/components/profile-settings/update-profile-form";

export default function SettingsPage() {
  const { user, loading } = useUser();
  const isGoogleUser = user?.provider === "google";

  if (loading) {
    return (
      <div className="container mx-auto py-10 lg:px-4 max-w-4xl">
        <div className="mb-10 text-center">
          <h1 className="text-3xl font-bold tracking-tight mb-2">Settings</h1>
          <p className="text-muted-foreground">
            Manage your account settings and preferences.
          </p>
        </div>
        <div className="flex justify-center items-center ">
          <Loader2 className="animate-spin h-10 w-10 text-gray-500" />
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-10 lg:px-4 max-w-4xl">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight mb-2">Settings</h1>
        <p className="text-muted-foreground">
          Manage your account settings and preferences.
        </p>
      </div>

      <Tabs defaultValue="profile" className="w-full">
        {!isGoogleUser ? <TabsList className="grid w-full grid-cols-2 mb-8">
          <TabsTrigger value="profile" className="flex items-center gap-2">
            <UserCircle className="h-4 w-4" />
            <span>Profile</span>
          </TabsTrigger>
          <TabsTrigger value="password" className="flex items-center gap-2">
            <Lock className="h-4 w-4" />
            <span>Password</span>
          </TabsTrigger>
        </TabsList> : null}

        <TabsContent value="profile" className="space-y-4">
          <Card className="border-2 shadow-lg transition-all hover:shadow-xl">
            <CardHeader>
              <CardTitle>Profile Information</CardTitle>
              <CardDescription>
                Update your name and personal details here.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UpdateProfileForm />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="password" className="space-y-4">
          <Card className="border-2 shadow-lg transition-all hover:shadow-xl pb-12 pt-6">
            <ChangePasswordPage />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
