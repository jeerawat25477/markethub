import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-4xl font-bold tracking-tight">Web Clone Amazon</h1>
      <p className="text-muted-foreground">
        Next.js 16 · React 19 · Tailwind v4 · shadcn/ui — API on Elysia + Bun
      </p>
      <Button>Get started</Button>
    </main>
  );
}
