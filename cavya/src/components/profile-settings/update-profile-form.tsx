import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useUser } from "@/contexts/UserContext";
import { profileManagementService } from "@/app/services/profile-settings.service";
import { apiRequest } from "@/lib/api";

export function UpdateProfileForm() {
  const { user, refreshUser } = useUser();
  const [firstName, setFirstName] = useState(user?.firstName || "");
  const [lastName, setLastName] = useState(user?.lastName || "");
  const [userRoleLabel, setUserRoleLabel] = useState(user?.userRoleLabel || "");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (user?.userRoleLabel) {
      setUserRoleLabel(user.userRoleLabel);
    }
  }, [user]);

  const handleUpdateProfile = async () => {
    // Validate inputs
    if (!firstName.trim()) {
      toast.error("First name cannot be empty");
      return;
    }
    if (!user) {
      toast.error("User not found");
      return;
    }
    setIsLoading(true);
    try {
      // Update profile information
      const response = await profileManagementService.updateUsername(user?.id, {
        first_name: firstName,
        last_name: lastName,
      });

      // Update user role if changed
      if (userRoleLabel !== user?.userRoleLabel) {
        await apiRequest<void, { userRoleLabel: string }>({
          method: "POST",
          url: "/api/auth/update-role",
          body: { userRoleLabel },
        });
      }

      if (response.success) {
        // Create a new user object with updated fields
        setFirstName(firstName);
        setLastName(lastName);
      }

      // Refresh user data
      await refreshUser();

      toast.success("Profile updated successfully");
    } catch (error) {
      console.error("Profile update error:", error);
      toast.error(error instanceof Error ? error.message : "An error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          placeholder="Enter your email"
          value={user?.email}
          disabled
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="first_name">First Name</Label>
        <Input
          id="first_name"
          placeholder="Enter your first name"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          disabled={isLoading}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="last_name">Last Name</Label>
        <Input
          id="last_name"
          placeholder="Enter your last name"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          disabled={isLoading}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="user_role">What describes you best?</Label>
        <Select value={userRoleLabel} onValueChange={setUserRoleLabel} disabled={isLoading}>
          <SelectTrigger>
            <SelectValue placeholder="Select your role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="linguist">Linguist</SelectItem>
            <SelectItem value="project_manager">Project Manager</SelectItem>
            <SelectItem value="lsp_owner">LSP Owner</SelectItem>
            <SelectItem value="translation_manager">Translation Manager</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex justify-end">
        <Button
          onClick={handleUpdateProfile}
          disabled={isLoading}
          className="px-6"
        >
          {isLoading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...
            </>
          ) : (
            "Save Changes"
          )}
        </Button>
      </div>
    </div>
  );
}
