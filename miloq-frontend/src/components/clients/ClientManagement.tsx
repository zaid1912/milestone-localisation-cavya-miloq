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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { toast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Building2,
  Plus,
  Trash2,
  Calendar,
  Briefcase,
  Search,
} from "lucide-react";
import { clientsApi, ClientWithStats } from "@/lib/api";
import { formatDistanceToNow } from "date-fns";

// Validation schema
const clientSchema = z.object({
  name: z
    .string()
    .min(1, "Client name is required")
    .max(100, "Client name must be less than 100 characters"),
});

type ClientForm = z.infer<typeof clientSchema>;

export default function ClientManagement() {
  const [clients, setClients] = useState<ClientWithStats[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState<ClientWithStats | null>(
    null
  );

  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      name: "",
    },
  });

  // Load clients on mount
  useEffect(() => {
    loadClients();
  }, []);

  const loadClients = async () => {
    try {
      const result = await clientsApi.getAllWithStats();
      setClients(result);
    } catch (error) {
      console.error("Error loading clients:", error);
      toast({
        title: "Failed to load clients",
        description: "Please refresh the page to try again",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmit = async (data: ClientForm) => {
    setIsCreating(true);
    try {
      await clientsApi.create(data);

      toast({
        title: "Client created",
        description: `${data.name} has been added successfully`,
      });
      form.reset();
      setIsDialogOpen(false);
      loadClients(); // Reload clients
    } catch (error: any) {
      console.error("Error creating client:", error);
      const message = error.response?.data?.message || "Please try again";
      toast({
        title: "Failed to create client",
        description: message,
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteClick = (client: ClientWithStats) => {
    setClientToDelete(client);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!clientToDelete) return;

    setDeletingClientId(clientToDelete.id);
    try {
      const result = await clientsApi.delete(clientToDelete.id);

      toast({
        title: "Client deleted",
        description:
          result.projectCount > 0
            ? `${clientToDelete.name} has been deleted. ${result.projectCount} project(s) will keep the client name.`
            : `${clientToDelete.name} has been deleted successfully`,
      });

      setDeleteDialogOpen(false);
      setClientToDelete(null);
      loadClients(); // Reload clients
    } catch (error: any) {
      console.error("Error deleting client:", error);
      const message = error.response?.data?.message || "Please try again";
      toast({
        title: "Failed to delete client",
        description: message,
        variant: "destructive",
      });
    } finally {
      setDeletingClientId(null);
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "-";
    return new Date(dateString).toLocaleDateString();
  };

  const formatRelativeDate = (dateString: string | null) => {
    if (!dateString) return "-";
    return formatDistanceToNow(new Date(dateString), { addSuffix: true });
  };

  // Filter clients based on search query
  const filteredClients = clients.filter((client) =>
    client.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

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
        {/* <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Client Management
          </h3>
          <p className="text-sm text-muted-foreground">
            Manage clients and view project statistics
          </p>
        </div> */}
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto">
              <Plus className="w-4 h-4 mr-2" />
              Add Client
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px] max-w-[95vw] mx-auto">
            <DialogHeader>
              <DialogTitle className="text-lg sm:text-xl">
                Add New Client
              </DialogTitle>
              <DialogDescription className="text-sm sm:text-base">
                Add a new client to the system. This client will be available
                when creating new projects.
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Client Name</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Building2 className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                          <Input
                            placeholder="Enter client name"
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
                    disabled={isCreating}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isCreating}
                    className="w-full sm:w-auto"
                  >
                    {isCreating ? "Adding..." : "Add Client"}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            type="text"
            placeholder="Search clients..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        {searchQuery && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSearchQuery("")}
            className="text-sm"
          >
            Clear
          </Button>
        )}
      </div>

      {/* Clients Table */}
      <div className="border rounded-lg overflow-hidden">
        <div className="w-full">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-2 sm:px-4">Client Name</TableHead>
                <TableHead className="px-2 sm:px-4 text-center">
                  Projects
                </TableHead>
                <TableHead className="hidden lg:table-cell px-2 sm:px-4">
                  Created
                </TableHead>
                <TableHead className="hidden xl:table-cell px-2 sm:px-4">
                  Last Used
                </TableHead>
                <TableHead className="px-2 sm:px-4 text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredClients.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-8 text-muted-foreground"
                  >
                    {searchQuery
                      ? `No clients found matching "${searchQuery}"`
                      : 'No clients yet. Click "Add Client" to get started.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredClients.map((client) => (
                  <TableRow key={client.id}>
                    <TableCell className="px-2 sm:px-4">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-muted-foreground hidden sm:block" />
                        <span className="font-medium">{client.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="px-2 sm:px-4 text-center">
                      <Badge
                        variant={
                          client.projectCount > 0 ? "default" : "secondary"
                        }
                        className="text-xs"
                      >
                        <Briefcase className="w-3 h-3 mr-1" />
                        {client.projectCount}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell px-2 sm:px-4">
                      <div className="flex flex-col">
                        <span className="text-sm">
                          {formatDate(client.createdAt)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatRelativeDate(client.createdAt)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden xl:table-cell px-2 sm:px-4">
                      {client.lastUsedAt ? (
                        <div className="flex items-center gap-1.5 text-sm">
                          <Calendar className="w-3 h-3 text-muted-foreground" />
                          <span>{formatRelativeDate(client.lastUsedAt)}</span>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          Never used
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="px-2 sm:px-4 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteClick(client)}
                        disabled={deletingClientId === client.id}
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                      >
                        {deletingClientId === client.id ? (
                          <div className="h-4 w-4 animate-spin rounded-full border-2 border-destructive border-t-transparent" />
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Client</AlertDialogTitle>
            <AlertDialogDescription>
              {clientToDelete && (
                <>
                  Are you sure you want to delete{" "}
                  <strong>{clientToDelete.name}</strong>?
                  {clientToDelete.projectCount > 0 && (
                    <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-md">
                      <p className="text-sm text-amber-900 font-medium">
                        Warning: This client is used in{" "}
                        {clientToDelete.projectCount} project(s).
                      </p>
                      <p className="text-sm text-amber-800 mt-1">
                        Projects will keep the client name, but the client will
                        be removed from the list.
                      </p>
                    </div>
                  )}
                  <p className="mt-2">This action cannot be undone.</p>
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
