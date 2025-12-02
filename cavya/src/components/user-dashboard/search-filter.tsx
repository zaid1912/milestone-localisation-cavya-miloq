"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface SearchFiltersProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  filters: {
    status: string;
    verified: string;
    provider: string;
    marketing: string;
    role: string;
  };
  setFilters: (filters: {
    status: string;
    verified: string;
    provider: string;
    marketing: string;
    role: string;
  }) => void;
}

export function SearchFilters({
  searchTerm,
  setSearchTerm,
  filters,
  setFilters,
}: SearchFiltersProps) {
  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search by name, email, or IP..."
          className="pl-8"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="space-y-2">
          <label htmlFor="status-filter" className="text-sm font-medium">
            Status
          </label>
          <Select
            value={filters.status}
            onValueChange={(value) => setFilters({ ...filters, status: value })}
          >
            <SelectTrigger id="status-filter">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="free">Free</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label htmlFor="verified-filter" className="text-sm font-medium">
            Email Verification
          </label>
          <Select
            value={filters.verified}
            onValueChange={(value) =>
              setFilters({ ...filters, verified: value })
            }
          >
            <SelectTrigger id="verified-filter">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="verified">Verified</SelectItem>
              <SelectItem value="unverified">Unverified</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label htmlFor="provider-filter" className="text-sm font-medium">
            Auth Provider
          </label>
          <Select
            value={filters.provider}
            onValueChange={(value) =>
              setFilters({ ...filters, provider: value })
            }
          >
            <SelectTrigger id="provider-filter">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="google">Google</SelectItem>
              <SelectItem value="email">Email</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label htmlFor="marketing-filter" className="text-sm font-medium">
            Marketing
          </label>
          <Select
            value={filters.marketing}
            onValueChange={(value) =>
              setFilters({ ...filters, marketing: value })
            }
          >
            <SelectTrigger id="marketing-filter">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="enabled">Enabled</SelectItem>
              <SelectItem value="disabled">Disabled</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <label htmlFor="role-filter" className="text-sm font-medium">
            User Role
          </label>
          <Select
            value={filters.role}
            onValueChange={(value) =>
              setFilters({ ...filters, role: value })
            }
          >
            <SelectTrigger id="role-filter">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="linguist">Linguist</SelectItem>
              <SelectItem value="project_manager">Project Manager</SelectItem>
              <SelectItem value="lsp_owner">LSP Owner</SelectItem>
              <SelectItem value="translation_manager">Translation Manager</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
