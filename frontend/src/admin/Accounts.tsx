import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { UserPlus, Users } from "lucide-react";
import { api } from "../api/client";
import type { Person } from "../lib/people";
import { keys, useApiMutation } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/EmptyState";
import { PersonBadge } from "../components/PersonBadge";
import { staggerContainer, fadeUpItem } from "@/lib/motion";

interface Acct {
  id: number;
  username: string;
  display_name: string;
  role: string;
  person_id: number | null;
  is_active: boolean;
}

const ROLE_LABEL: Record<string, string> = {
  family: "Family",
  parent: "Parent",
  admin: "Admin",
};

const EMPTY_FORM = {
  username: "",
  password: "",
  display_name: "",
  role: "family",
  person_id: "",
};

export function Accounts() {
  const [form, setForm] = useState(EMPTY_FORM);

  const { data: accts, isLoading } = useQuery({
    queryKey: keys.accounts,
    queryFn: () => api.get<Acct[]>("/api/accounts"),
  });
  const { data: people } = useQuery({
    queryKey: keys.people,
    queryFn: () => api.get<Person[]>("/api/people"),
  });

  const peopleMap = new Map((people ?? []).map((p) => [p.id, p]));

  const create = useApiMutation(
    (f: typeof EMPTY_FORM) =>
      api.post("/api/accounts", {
        ...f,
        person_id: f.role === "parent" && f.person_id ? Number(f.person_id) : null,
      }),
    {
      success: "Account created",
      invalidate: [keys.accounts],
      onDone: () => setForm(EMPTY_FORM),
    },
  );

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Accounts</h2>

      <Card className="flex max-w-xl flex-col gap-3 p-5">
        <h3 className="font-display text-big font-bold">Create an account</h3>

        <div className="flex flex-col gap-2">
          <Label htmlFor="account-username">Username</Label>
          <Input
            id="account-username"
            placeholder="Username"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            aria-label="Username"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="account-display-name">Display name</Label>
          <Input
            id="account-display-name"
            placeholder="Display name"
            value={form.display_name}
            onChange={(e) => setForm({ ...form, display_name: e.target.value })}
            aria-label="Display name"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="account-password">Password</Label>
          <Input
            id="account-password"
            type="password"
            placeholder="Password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            aria-label="Password"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label>Role</Label>
          <Select
            value={form.role}
            onValueChange={(v) => setForm({ ...form, role: v, person_id: v === "parent" ? form.person_id : "" })}
          >
            <SelectTrigger aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(ROLE_LABEL).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {form.role === "parent" && (
          <div className="flex flex-col gap-2">
            <Label>Linked person</Label>
            <Select value={form.person_id} onValueChange={(v) => setForm({ ...form, person_id: v })}>
              <SelectTrigger aria-label="Linked person">
                <SelectValue placeholder="Link to…" />
              </SelectTrigger>
              <SelectContent>
                {(people ?? []).map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <Button
          onClick={() => form.username && create.mutate(form)}
          disabled={create.isPending}
        >
          <UserPlus /> Create account
        </Button>
      </Card>

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : !accts || accts.length === 0 ? (
        <EmptyState icon={Users} title="No accounts yet" hint="Create the first account above." />
      ) : (
        <motion.ul
          variants={staggerContainer}
          initial="hidden"
          animate="show"
          className="flex flex-col gap-3"
        >
          {accts.map((a) => {
            const person = a.person_id != null ? peopleMap.get(a.person_id) : undefined;
            return (
              <motion.li key={a.id} variants={fadeUpItem}>
                <Card className="flex flex-wrap items-center gap-3 p-4">
                  <span className="flex-1 text-big font-bold">{a.display_name}</span>
                  {person && <PersonBadge person={person} />}
                  <Badge variant="outline">{ROLE_LABEL[a.role] ?? a.role}</Badge>
                  {!a.is_active && <Badge variant="secondary">Inactive</Badge>}
                </Card>
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </div>
  );
}
