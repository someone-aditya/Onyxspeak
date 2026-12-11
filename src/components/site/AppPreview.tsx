import { Activity, BookOpen, Bot, Cpu, Home, Plug, Rocket, Settings, Wand2 } from "lucide-react";

const NAV = [
  { icon: Home, label: "Home" },
  { icon: Bot, label: "Assistant" },
  { icon: Rocket, label: "Mission Control" },
  { icon: Wand2, label: "Creator Studio" },
  { icon: BookOpen, label: "Knowledge Library" },
  { icon: Plug, label: "Integrations" },
  { icon: Cpu, label: "AI Models" },
  { icon: Activity, label: "System Monitor" },
  { icon: Settings, label: "Settings" },
];

// A drawn illustration of the desktop layout. Nothing in it is clickable: the
// website must never behave like the assistant.
export function AppPreview() {
  return (
    <figure className="space-y-3">
      <div
        aria-hidden="true"
        className="overflow-hidden rounded-xl border border-border bg-card shadow-2xl shadow-black/50 select-none"
      >
        <div className="flex items-center gap-1.5 border-b border-border px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 font-mono text-[11px] tracking-widest text-muted-foreground">
            ONYX
          </span>
        </div>
        <div className="grid grid-cols-[auto_minmax(0,1fr)]">
          <div className="space-y-1 border-r border-border bg-background p-3">
            {NAV.map(({ icon: Icon, label }, i) => (
              <div
                key={label}
                className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs ${
                  i === 0 ? "bg-muted text-foreground" : "text-muted-foreground"
                }`}
              >
                <Icon className={`size-3.5 shrink-0 ${i === 0 ? "text-cyan" : ""}`} />
                <span className="hidden whitespace-nowrap sm:inline">{label}</span>
              </div>
            ))}
          </div>
          <div className="min-w-0 space-y-4 p-4 sm:p-6">
            <div>
              <div className="font-display text-lg font-semibold text-foreground">Welcome back</div>
              <div className="text-xs text-muted-foreground">ONYX is ready.</div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ["Model", "Local · Ollama"],
                ["Provider", "Connected"],
                ["Microphone", "Allowed"],
                ["Tasks", "None queued"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-border bg-background p-3">
                  <div className="text-[10px] tracking-wider text-muted-foreground uppercase">
                    {k}
                  </div>
                  <div className="mt-1 truncate text-xs text-foreground">{v}</div>
                </div>
              ))}
            </div>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
              <div className="flex aspect-square max-h-52 items-center justify-center rounded-lg border border-border bg-background">
                <div className="relative size-28 rounded-full border border-cyan/40">
                  <div className="absolute inset-3 rounded-full border border-foreground/20" />
                  <div className="absolute inset-8 rounded-full bg-cyan/10" />
                </div>
              </div>
              <div className="space-y-2.5 rounded-lg border border-border bg-background p-4">
                <div className="ml-auto h-7 w-2/3 rounded-md bg-muted" />
                <div className="h-3 w-5/6 rounded bg-border" />
                <div className="h-3 w-4/6 rounded bg-border" />
                <div className="h-3 w-3/6 rounded bg-border" />
                <div className="mt-4 h-9 rounded-md border border-border" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="text-center text-xs text-muted-foreground">
        Illustration of the desktop app layout. The assistant itself runs only in the installed app.
      </figcaption>
    </figure>
  );
}
