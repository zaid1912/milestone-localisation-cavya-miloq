import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, Trash2 } from "lucide-react";
import { ProcessedUserInfo } from "@/app/(dashboard)/(ADMIN)/user-dashboard/[user_id]/page";
import { useState } from "react";
import { userManagementService } from "@/app/services/user-dashboard.service";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DeleteUserModal } from "@/components/user-dashboard/delete-user-modal";
import { useUser } from "@/contexts/UserContext";

interface UserInfoFormProps {
  user: ProcessedUserInfo;
}

export default function UserInfoForm({ user }: UserInfoFormProps) {
  const { user: currentUser } = useUser();
  const [firstName, setFirstName] = useState(user.firstName || "");
  const [lastName, setLastName] = useState(user.lastName || "");
  const [isAdmin, setIsAdmin] = useState(user.adminAccess || false);
  const [marketingEnabled, setMarketingEnabled] = useState(
    user.marketing || false
  );
  const [loading, setLoading] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const isButtonDisabled =
    firstName === "" ||
    lastName === "" ||
    (firstName === user.firstName &&
      lastName === user.lastName &&
      isAdmin === user.adminAccess &&
      marketingEnabled === user.marketing);
  // Handle the form submission
  const handleSaveChanges = async () => {
    try {
      setLoading(true);
      const result = await userManagementService.updateUser(user.id, {
        first_name: firstName,
        last_name: lastName,
        isAdmin,
        marketingEnabled,
      });

      if (result.success) {
        setSavedOnce(true);
        toast.success("User information updated successfully!");
      } else {
        toast.error("Failed to update user information.");
      }
    } catch (error) {
      console.error("Error updating user:", error);
      toast.error("An error occurred while updating the user.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-1">
          <Label htmlFor="name">First Name</Label>
          <Input
            id="firstName"
            defaultValue={user.firstName}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="name">Last Name</Label>
          <Input
            id="lastName"
            defaultValue={user.lastName}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="email">Email</Label>
          <Input id="email" defaultValue={user.email} disabled />
        </div>

        <div className="space-y-1">
          <Label htmlFor="credits">Credits</Label>
          <div className="flex items-center h-10 px-3 rounded-md border bg-muted/50">
            {user.credits}
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="status">Status</Label>
          <div className="flex items-center h-10">
            <Badge className="bg-emerald-600">{user.status}</Badge>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="signUpDate">Sign Up Date</Label>
          <div className="flex items-center h-10 px-3 rounded-md border bg-muted/50">
            {user.signUpDate}
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="emailVerified">Email Verified</Label>
          <div className="flex items-center h-10">
            {user.emailVerified ? (
              <div className="flex items-center text-emerald-600">
                <CheckCircle className="h-4 w-4 mr-2" />
                Yes
              </div>
            ) : (
              "No"
            )}
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="authProvider">Auth Provider</Label>
          <div className="flex items-center h-10 px-3 rounded-md border bg-muted/50">
            {user.authProvider}
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="amountSpent">Amount Spent</Label>
          <div className="flex items-center h-10 px-3 rounded-md border bg-muted/50">
            ${user.amountSpent}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="marketing">Marketing</Label>
            <Switch
              id="marketing"
              defaultChecked={user.marketing}
              checked={marketingEnabled}
              onCheckedChange={() => setMarketingEnabled(!marketingEnabled)}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Allow user to receive marketing emails
          </p>
        </div>

        <div className="space-y-1">
          <Label htmlFor="ipAddress">IP Address</Label>
          <div className="flex items-center h-10 px-3 rounded-md border bg-muted/50">
            {user.ipAddress}
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="adminAccess">Admin Access</Label>
            <Switch
              id="adminAccess"
              defaultChecked={user.adminAccess}
              checked={isAdmin}
              onCheckedChange={() => setIsAdmin(!isAdmin)}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Grant admin privileges to this user
          </p>
        </div>
      </div>
      <div className="flex flex-col sm:flex-row gap-3 mt-6">
        <Button
          onClick={handleSaveChanges}
          disabled={loading || (isButtonDisabled && !savedOnce)}
          className="flex-1"
        >
          {loading ? "Saving..." : "Save Changes"}
        </Button>
        
        <Button
          variant="destructive"
          onClick={() => setShowDeleteModal(true)}
          disabled={currentUser?.id === user.id && currentUser?.role === "marketing"}
          className="bg-red-600 hover:bg-red-700 sm:w-auto disabled:bg-gray-400 disabled:cursor-not-allowed"
        >
          <Trash2 className="h-4 w-4 mr-2" />
          {currentUser?.id === user.id && currentUser?.role === "marketing" 
            ? "Cannot Delete Yourself" 
            : "Delete User"}
        </Button>
      </div>

      <DeleteUserModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        user={{
          id: user.id,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
        }}
      />
    </div>
  );
}
