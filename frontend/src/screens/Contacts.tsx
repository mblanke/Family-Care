import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Phone,
  MapPin,
  Trash2,
  Plus,
  Stethoscope,
  Ambulance,
  Pill,
  HandHeart,
  Contact as ContactIcon,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { keys, useApiMutation } from "@/api/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ErrorState } from "@/components/QueryState";
import { contactSchema, type ContactForm } from "@/lib/schemas";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";

interface Contact {
  id: number;
  name: string;
  role: string;
  phone: string;
  address: string | null;
  notes: string | null;
  person_id: number | null;
  is_emergency: boolean;
}

const ROLE: Record<string, { icon: LucideIcon; label: string }> = {
  doctor: { icon: Stethoscope, label: "Doctor" },
  paramedics: { icon: Ambulance, label: "Paramedics" },
  occupational_therapist: { icon: HandHeart, label: "Occupational Therapist" },
  pharmacist: { icon: Pill, label: "Pharmacist" },
  other: { icon: ContactIcon, label: "Other" },
};

function ContactCard({ c, canEdit, onDelete }: { c: Contact; canEdit: boolean; onDelete: (c: Contact) => void }) {
  const r = ROLE[c.role] ?? ROLE.other;
  const RoleIcon = r.icon;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 break-words text-big font-bold">{c.name}</span>
        <Badge variant="outline">
          <RoleIcon className="h-5 w-5" /> {r.label}
        </Badge>
      </div>
      {c.notes && <p className="text-base text-muted-foreground">{c.notes}</p>}
      <Button asChild variant="confirm" className="w-full whitespace-normal text-center">
        <a href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}>
          <Phone /> Call {c.name}
        </a>
      </Button>
      {c.address && (
        <a
          href={`https://maps.google.com/?q=${encodeURIComponent(c.address)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-base text-primary underline"
        >
          <MapPin className="h-5 w-5 shrink-0" /> {c.address}
        </a>
      )}
      {canEdit && (
        <Button variant="ghost" size="sm" onClick={() => onDelete(c)} className="self-start">
          <Trash2 /> Delete
        </Button>
      )}
    </Card>
  );
}

const EMPTY_FORM: ContactForm = { name: "", role: "doctor", phone: "", is_emergency: false, address: "" };

export function Contacts() {
  const { user } = useAuth();
  const canEdit = user?.role === "admin" || user?.role === "family";
  const [toDelete, setToDelete] = useState<Contact | null>(null);
  const form = useForm<ContactForm>({ resolver: zodResolver(contactSchema), defaultValues: EMPTY_FORM });

  const { data: list, isLoading, isError, refetch } = useQuery({
    queryKey: keys.contacts,
    queryFn: () => api.get<Contact[]>("/api/contacts"),
  });

  const add = useApiMutation((f: ContactForm) => api.post("/api/contacts", { ...f, address: f.address || null }), {
    success: "Contact added",
    invalidate: [keys.contacts],
    onDone: () => form.reset(EMPTY_FORM),
  });
  const remove = useApiMutation((c: Contact) => api.delete(`/api/contacts/${c.id}`), {
    success: "Contact deleted",
    invalidate: [keys.contacts],
    onDone: () => setToDelete(null),
  });

  const emergency = list?.filter((c) => c.is_emergency) ?? [];
  const rest = list?.filter((c) => !c.is_emergency) ?? [];

  return (
    <div className="flex flex-col gap-6 p-6">
      <h2 className="font-display text-huge font-bold">Contacts</h2>

      {isLoading && (
        <div className="flex flex-col gap-3">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-40 w-full rounded-2xl" />
          ))}
        </div>
      )}

      {isError && <ErrorState onRetry={refetch} />}

      {emergency.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="flex items-center gap-2 font-display text-big font-bold text-destructive">
            <TriangleAlert className="h-6 w-6" /> Emergency
          </h3>
          {emergency.map((c) => (
            <ContactCard key={c.id} c={c} canEdit={canEdit} onDelete={setToDelete} />
          ))}
        </section>
      )}

      {rest.length > 0 && (
        <section className="flex flex-col gap-3">
          {rest.map((c) => (
            <ContactCard key={c.id} c={c} canEdit={canEdit} onDelete={setToDelete} />
          ))}
        </section>
      )}

      {canEdit && (
        <Card className="flex max-w-xl flex-col gap-3 p-5">
          <h3 className="font-display text-big font-bold">Add a contact</h3>
          <Form {...form}>
            <form className="flex flex-col gap-3" onSubmit={form.handleSubmit((f) => add.mutate(f))}>
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input  {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone</FormLabel>
                    <FormControl>
                      <Input  {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Address (optional)</FormLabel>
                    <FormControl>
                      <Input  {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Role</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {Object.entries(ROLE).map(([k, v]) => (
                          <SelectItem key={k} value={k}>
                            {v.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="is_emergency"
                render={({ field }) => (
                  <FormItem>
                    <label className="flex items-center gap-3 text-big">
                      <Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} />
                      Emergency contact
                    </label>
                  </FormItem>
                )}
              />
              <Button type="submit" disabled={add.isPending}>
                <Plus /> Add contact
              </Button>
            </form>
          </Form>
        </Card>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Delete this contact?"
        body={toDelete?.name}
        confirmLabel="Delete"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
