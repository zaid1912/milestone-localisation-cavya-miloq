import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useProjectStore } from "@/store/useProjectStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clientsApi, type Client } from "@/lib/api";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { Loader2, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useAuthStore } from "@/store/useAuthStore";
import { extractErrorMessage } from "@/utils/errorUtils";

const projectSchema = z.object({
  projectId: z.string().min(1, "Project ID is required"),
  clientName: z.string().min(1, "Client name is required"),
});

type ProjectForm = z.infer<typeof projectSchema>;

export default function NewProject() {
  usePageTitle("New Project");
  const [isLoading, setIsLoading] = useState(false);
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [existingClients, setExistingClients] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [addingClient, setAddingClient] = useState(false);
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const createProject = useProjectStore((state) => state.createProject);

  const form = useForm<ProjectForm>({
    resolver: zodResolver(projectSchema),
    defaultValues: {
      projectId: "",
      clientName: "",
    },
  });

  // Fetch existing clients on component mount
  useEffect(() => {
    const fetchClients = async () => {
      try {
        setLoadingClients(true);
        const clients = await clientsApi.getAll();
        setExistingClients(clients);
      } catch (error) {
        console.error("Failed to fetch clients:", error);
        toast({
          title: "Failed to load clients",
          description:
            "Could not load existing clients. You can still add new ones.",
          variant: "destructive",
        });
      } finally {
        setLoadingClients(false);
      }
    };

    fetchClients();
  }, []);

  const onSubmit = async (data: ProjectForm) => {
    setIsLoading(true);
    try {
      const currentUser = user?.name || "Current User";

      const project = await createProject({
        title: data.projectId,
        description: `Client: ${data.clientName}`,
        clientName: data.clientName,
        status: "draft",
        progress: 0,
        creator: currentUser,
      });

      toast({
        title: "Project created successfully!",
        description: `Project ${data.projectId} has been created.`,
      });

      navigate(`/projects/${project.id}`);
    } catch (error: any) {
      console.log(error);

      // Extract the exact error message from the backend response
      const errorMessage = extractErrorMessage(
        error,
        "Please try again later.",
      );

      toast({
        title: "Failed to create project",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddNewClient = async () => {
    if (!newClientName.trim()) return;

    try {
      setAddingClient(true);
      const newClient = await clientsApi.create({ name: newClientName.trim() });

      // Add to beginning of local state (so it appears first in the list)
      setExistingClients((prev) => [newClient, ...prev]);

      // Close modal and reset first
      setNewClientName("");
      setIsClientModalOpen(false);

      // Set as selected in form after a brief delay to ensure the Select component has updated
      setTimeout(() => {
        form.setValue("clientName", newClient.name, {
          shouldValidate: true,
          shouldDirty: true,
          shouldTouch: true,
        });
      }, 100);

      toast({
        title: "Client added successfully!",
        description: `${newClient.name} has been added and selected.`,
      });
    } catch (error) {
      console.error("Failed to create client:", error);
      toast({
        title: "Failed to add client",
        description: "Could not add the new client. Please try again.",
        variant: "destructive",
      });
    } finally {
      setAddingClient(false);
    }
  };

  return (
    <>
      <div>
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link to="/projects">Projects</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>New Project</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="mt-6">
          <h1 className="text-3xl font-bold">New Project</h1>
          <p className="text-muted-foreground">
            Create a new localization QA project
          </p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="">
          <div className="w-full space-y-8">
            {/* Information Box */}
            <Alert className="bg-accent/10 border-accent/30 dark:bg-accent/20 dark:border-accent/40">
              <Info className="h-4 w-4 text-accent dark:text-accent" />
              <AlertDescription className="text-sm text-foreground dark:text-foreground">
                <ul className="list-disc list-inside space-y-2">
                  <li>
                    <strong>
                      Each project can only be run for a single language pair.
                    </strong>{" "}
                    Add your project ID and the language pair will be added to
                    the end once you upload the file(s).
                  </li>
                  <li>
                    <strong>Example:</strong>{" "}
                    <code className="bg-accent/20 dark:bg-accent/30 px-1.5 py-0.5 rounded">
                      BK_145666
                    </code>{" "}
                    will become{" "}
                    <code className="bg-accent/20 dark:bg-accent/30 px-1.5 py-0.5 rounded">
                      BK_145666_en_to_no
                    </code>
                  </li>
                  <li>
                    <strong>For each new language pair</strong> (even for the
                    same client), create a new project.
                  </li>
                </ul>
              </AlertDescription>
            </Alert>

            <h2 className="text-2xl font-semibold">Project Details</h2>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="projectId"
                render={({ field }) => (
                  <FormItem id="tour-project-id">
                    <FormLabel>Project ID *</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter project ID" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="clientName"
                render={({ field }) => (
                  <FormItem id="tour-client-select">
                    <FormLabel>Client Name *</FormLabel>
                    <Select
                      onValueChange={(value) => {
                        if (value === "new-client") {
                          setIsClientModalOpen(true);
                        } else {
                          field.onChange(value);
                        }
                      }}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select or add client" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {loadingClients ? (
                          <SelectItem value="loading" disabled>
                            Loading clients...
                          </SelectItem>
                        ) : (
                          <>
                            <SelectItem value="new-client">
                              + Add New Client
                            </SelectItem>
                            {existingClients.map((client) => (
                              <SelectItem key={client.id} value={client.name}>
                                {client.name}
                              </SelectItem>
                            ))}
                          </>
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>

          <div className="flex mt-6 justify-end gap-4">
            <Button variant="outline" asChild>
              <Link to="/projects">Cancel</Link>
            </Button>
            <Button
              id="tour-create-project-btn"
              type="submit"
              disabled={isLoading}
              variant="secondary"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Creating...
                </>
              ) : (
                "Create Project"
              )}
            </Button>
          </div>
        </form>
      </Form>

      {/* Add New Client Modal */}
      <Dialog open={isClientModalOpen} onOpenChange={setIsClientModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Add New Client</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <label htmlFor="clientName" className="text-sm font-medium">
                Client Name
              </label>
              <Input
                id="clientName"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                placeholder="Enter client name"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddNewClient();
                  }
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNewClientName("");
                setIsClientModalOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleAddNewClient}
              disabled={!newClientName.trim() || addingClient}
            >
              {addingClient ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Adding...
                </>
              ) : (
                "Add Client"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
