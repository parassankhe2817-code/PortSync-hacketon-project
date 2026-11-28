import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-navy-900 text-accent-400">
        <Compass className="h-8 w-8" />
      </span>
      <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-accent-700">
        404 · Off the chart
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
        This page is not in the port layout
      </h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        The address you followed does not match any PortSync screen. Use the
        navigation or return to the control room dashboard.
      </p>
      <Link to="/" className="mt-6">
        <Button icon={<Compass className="h-4 w-4" />}>Back to dashboard</Button>
      </Link>
    </div>
  );
}
