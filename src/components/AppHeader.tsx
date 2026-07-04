import Link from "next/link";
import { cn } from "@/lib/utils";

/** The Peitho brand mark — the app-icon logo rendered as a rounded badge. */
export function PeithoLogo({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/logo.svg"
      alt=""
      width={size}
      height={size}
      className={cn("rounded-[7px] border border-border", className)}
      aria-hidden
    />
  );
}

export function AppHeader({
  active,
  demo,
}: {
  active?: "new" | "history";
  demo?: boolean;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 text-h3 text-ink">
          <PeithoLogo />
          <span className="font-semibold tracking-tight">Peitho</span>
        </Link>
        <nav className="ml-3 flex items-center gap-1 text-sm">
          <NavLink href="/new" active={active === "new"}>
            New brief
          </NavLink>
          <NavLink href="/history" active={active === "history"}>
            History
          </NavLink>
        </nav>
        {demo && (
          <span className="ml-auto rounded-full border border-border px-2.5 py-1 text-xs text-ink-muted">
            demo mode
          </span>
        )}
      </div>
    </header>
  );
}

function NavLink({
  href,
  active,
  children,
}: {
  href: string;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-sm px-2.5 py-1.5 transition-colors duration-1",
        active ? "text-ink" : "text-ink-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}
