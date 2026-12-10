import { FormatRegistry } from "@sinclair/typebox";

// TypeBox fails unknown formats. Elysia registers these when loaded; register them
// here too so code that never imports Elysia (worker, tests) validates the same way.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
if (!FormatRegistry.Has("email")) FormatRegistry.Set("email", (v) => EMAIL.test(v));
