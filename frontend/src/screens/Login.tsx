import { useState } from "react";
import { HeartHandshake, LogIn } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";

export function Login() {
  const { login } = useAuth();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await login(u, p);
    } catch (x) {
      setErr((x as Error).message || "Couldn't sign in — check your username and password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background p-6">
      <Card className="flex w-full max-w-md flex-col gap-6 p-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid h-16 w-16 place-content-center rounded-2xl bg-primary/10 text-primary">
            <HeartHandshake className="h-9 w-9" />
          </span>
          <h1 className="font-display text-huge font-bold">Home Board</h1>
          <p className="text-base text-muted-foreground">Sign in to the family hub.</p>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="username">Username</Label>
            <Input id="username" placeholder="Username" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              placeholder="Password"
              autoComplete="current-password"
              value={p}
              onChange={(e) => setP(e.target.value)}
            />
          </div>
          {err && (
            <p role="alert" className="text-base font-semibold text-destructive">
              {err}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            <LogIn /> Sign in
          </Button>
        </form>
      </Card>
    </div>
  );
}
