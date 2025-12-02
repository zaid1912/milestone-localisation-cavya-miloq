import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Mail,
  UserPlus,
  Clock,
  CheckCircle,
  XCircle,
  Sparkles,
  Users,
} from "lucide-react";
import { authApi, Invitation, adminUserApi, User } from "@/lib/api";

// Validation schema
const inviteSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

type InviteForm = z.infer<typeof inviteSchema>;

export default function UserManagement() {
  const [users, setUsers] = useState<User[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isInviting, setIsInviting] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const form = useForm<InviteForm>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: "",
    },
  });

  // Load users and invitations on mount
  useEffect(() => {
    loadUsers();
    loadInvitations();
  }, []);

  const loadUsers = async () => {
    try {
      const result = await adminUserApi.getAllUsers();
      setUsers(result);
    } catch (error) {
      console.error("Error loading users:", error);
      toast({
        title: "Failed to load users",
        description: "Please refresh the page to try again",
        variant: "destructive",
      });
    }
  };

  const loadInvitations = async () => {
    try {
      const result = await authApi.getInvitations();
      setInvitations(result.data || []);
    } catch (error) {
      console.error("Error loading invitations:", error);
      toast({
        title: "Failed to load invitations",
        description: "Please refresh the page to try again",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmit = async (data: InviteForm) => {
    setIsInviting(true);
    try {
      await authApi.inviteUser(data);

      toast({
        title: "Invitation sent",
        description: `Invitation has been sent to ${data.email}`,
      });
      form.reset();
      setIsDialogOpen(false);
      loadInvitations(); // Reload invitations
    } catch (error: any) {
      console.error("Error sending invitation:", error);
      const message = error.response?.data?.message || "Please try again";
      toast({
        title: "Failed to send invitation",
        description: message,
        variant: "destructive",
      });
    } finally {
      setIsInviting(false);
    }
  };

  const handleUserAIModelChange = async (
    userId: string,
    aiMode: string | null
  ) => {
    setUpdatingUserId(userId);
    try {
      await adminUserApi.updateUserAIPreference(userId, aiMode);

      // Update the local state
      setUsers(
        users.map((u) =>
          u.id === userId ? { ...u, preferredAiMode: aiMode } : u
        )
      );

      toast({
        title: "AI Model Updated",
        description: aiMode
          ? "User AI model preference updated successfully"
          : "User will now use the global default AI model",
      });
    } catch (error) {
      console.error("Error updating user AI preference:", error);
      toast({
        title: "Failed to update AI preference",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const getAIModelLabel = (aiMode: string | null) => {
    if (!aiMode) return "Use Admin Default";
    switch (aiMode) {
      case "dual":
        return "Dual AI Mode";
      case "claude-sonnet":
        return "Claude Sonnet 4";
      case "claude-haiku":
        return "Claude Haiku 4.5";
      case "gemini-flash":
        return "Gemini 2.5 Flash";
      case "gemini-lite":
        return "Gemini 2.5 Flash Lite";
      default:
        return aiMode;
    }
  };

  const getStatusBadge = (status: string, expiresAt: string) => {
    const isExpired = new Date(expiresAt) < new Date();

    if (status === "accepted") {
      return (
        <Badge
          variant="default"
          className="bg-green-500 hover:bg-green-600 text-xs"
        >
          <CheckCircle className="w-3 h-3 sm:mr-1" />
          <span className="hidden sm:inline ml-1">Accepted</span>
        </Badge>
      );
    } else if (isExpired) {
      return (
        <Badge variant="destructive" className="text-xs">
          <XCircle className="w-3 h-3 sm:mr-1" />
          <span className="hidden sm:inline ml-1">Expired</span>
        </Badge>
      );
    } else {
      return (
        <Badge variant="secondary" className="text-xs">
          <Clock className="w-3 h-3 sm:mr-1" />
          <span className="hidden sm:inline ml-1">Pending</span>
        </Badge>
      );
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
          <div className="h-8 w-full max-w-40 bg-gray-200 animate-pulse rounded"></div>
          <div className="h-10 w-full sm:w-32 bg-gray-200 animate-pulse rounded"></div>
        </div>
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-12 bg-gray-100 animate-pulse rounded"
            ></div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Users className="w-5 h-5" />
            User Management
          </h3>
          <p className="text-sm text-muted-foreground">
            Manage users, AI model preferences, and invitations
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto">
              <UserPlus className="w-4 h-4 mr-2" />
              Invite User
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px] max-w-[95vw] mx-auto">
            <DialogHeader>
              <DialogTitle className="text-lg sm:text-xl">
                Invite New User
              </DialogTitle>
              <DialogDescription className="text-sm sm:text-base">
                Send an invitation to join the platform. The user will receive
                an email with instructions to create their account.
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email Address</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                          <Input
                            placeholder="Enter email address"
                            className="pl-10"
                            {...field}
                          />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                    disabled={isInviting}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isInviting}
                    className="w-full sm:w-auto"
                  >
                    {isInviting ? "Sending..." : "Send Invitation"}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Combined Users and Invitations Table */}
      <div className="border rounded-lg overflow-hidden">
        <div className="w-full">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-2 sm:px-4">Name / Email</TableHead>
                <TableHead className="hidden lg:table-cell px-2 sm:px-4">
                  Role
                </TableHead>
                <TableHead className="px-2 sm:px-4">Status</TableHead>
                <TableHead className="px-2 sm:px-4">AI Model</TableHead>
                <TableHead className="hidden xl:table-cell px-2 sm:px-4">
                  Joined / Invited
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.length === 0 && invitations.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-8 text-muted-foreground"
                  >
                    No users or invitations yet. Click "Invite User" to get
                    started.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {/* Active Users */}
                  {users.map((user) => (
                    <TableRow key={`user-${user.id}`}>
                      <TableCell className="px-2 sm:px-4">
                        <div className="flex flex-col min-w-0">
                          <div className="font-medium">{user.name}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {user.email}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell px-2 sm:px-4">
                        <Badge
                          variant={
                            user.role === "admin" ? "default" : "secondary"
                          }
                        >
                          {user.role}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-2 sm:px-4">
                        <Badge
                          variant="default"
                          className="bg-green-500 hover:bg-green-600"
                        >
                          <CheckCircle className="w-3 h-3 mr-1" />
                          Active
                        </Badge>
                      </TableCell>
                      <TableCell className="px-2 sm:px-4">
                        <div className="relative min-w-[180px]">
                          <Select
                            value={user.preferredAiMode || "default"}
                            onValueChange={(value) =>
                              handleUserAIModelChange(
                                user.id,
                                value === "default" ? null : value
                              )
                            }
                            disabled={updatingUserId === user.id}
                          >
                            <SelectTrigger className="w-full h-8 text-xs">
                              <SelectValue>
                                {updatingUserId === user.id ? (
                                  <span className="flex items-center gap-1.5">
                                    <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                                    Updating...
                                  </span>
                                ) : (
                                  <span className="flex items-center gap-1.5">
                                    <Sparkles className="h-3 w-3" />
                                    {getAIModelLabel(user.preferredAiMode)}
                                  </span>
                                )}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="default">
                                Use Admin Default
                              </SelectItem>
                              <SelectItem value="dual">Dual AI Mode</SelectItem>
                              <SelectItem value="claude-sonnet">
                                Claude Sonnet 4
                              </SelectItem>
                              <SelectItem value="claude-haiku">
                                Claude Haiku 4.5
                              </SelectItem>
                              <SelectItem value="gemini-flash">
                                Gemini 2.5 Flash
                              </SelectItem>
                              <SelectItem value="gemini-lite">
                                Gemini 2.5 Flash Lite
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </TableCell>
                      <TableCell className="hidden xl:table-cell px-2 sm:px-4 text-sm text-muted-foreground">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </TableCell>
                    </TableRow>
                  ))}

                  {/* Pending Invitations - Only show pending and not expired */}
                  {invitations
                    .filter((invitation) => {
                      const isExpired =
                        new Date(invitation.expiresAt) < new Date();
                      return invitation.status === "pending" && !isExpired;
                    })
                    .map((invitation) => (
                      <TableRow
                        key={`invitation-${invitation.id}`}
                        className="bg-muted/30"
                      >
                        <TableCell className="px-2 sm:px-4">
                          <div className="flex flex-col min-w-0">
                            <div className="font-medium text-muted-foreground italic">
                              Invitation Pending
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {invitation.email}
                            </div>
                            <div className="text-xs text-muted-foreground md:hidden mt-1">
                              by {invitation.inviter.name}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell px-2 sm:px-4">
                          <span className="text-sm text-muted-foreground">
                            -
                          </span>
                        </TableCell>
                        <TableCell className="px-2 sm:px-4">
                          {getStatusBadge(
                            invitation.status,
                            invitation.expiresAt
                          )}
                        </TableCell>
                        <TableCell className="px-2 sm:px-4">
                          <span className="text-xs text-muted-foreground italic">
                            Will use default
                          </span>
                        </TableCell>
                        <TableCell className="hidden xl:table-cell px-2 sm:px-4">
                          <div className="text-sm text-muted-foreground">
                            <div className="hidden lg:block">
                              Invited by {invitation.inviter.name}
                            </div>
                            <div className="text-xs">
                              {new Date(
                                invitation.createdAt
                              ).toLocaleDateString()}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
