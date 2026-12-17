import { LogoMark } from "@/components/brand/LogoMark";
import { cn } from "@/lib/format";
import type { InstallPlatform } from "./useInstallState";

function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute left-1/2 top-2 h-[calc(100%-1rem)] w-24 -translate-x-1/2 overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-[var(--elev-2)]">
      <div className="flex h-4 items-center justify-center border-b border-line bg-bg-elevated">
        <span className="h-1 w-6 rounded-full bg-surface-3" />
      </div>
      <div className="relative h-[calc(100%-1rem)]">{children}</div>
    </div>
  );
}

function HomeIndicator() {
  return (
    <span className="absolute bottom-1 left-1/2 h-0.5 w-7 -translate-x-1/2 rounded-full bg-faint" />
  );
}

function ChromeBar({ menu = false }: { menu?: boolean }) {
  return (
    <div className="flex h-6 items-center gap-1 border-b border-line bg-bg-elevated px-1.5">
      <span className="h-1.5 flex-1 rounded-full bg-surface-3" />
      {menu ? (
        <span className="flex h-4 w-4 items-center justify-center border border-accent text-accent">
          <span className="flex flex-col gap-0.5">
            {[0, 1, 2].map((dot) => (
              <span key={dot} className="h-0.5 w-0.5 rounded-full bg-current" />
            ))}
          </span>
        </span>
      ) : null}
    </div>
  );
}

function ShareGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 15V4M12 4 8.4 7.6M12 4l3.6 3.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7 10.5H6a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5.5a2 2 0 0 0-2-2h-1"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function AndroidStep({ step }: { step: 1 | 2 | 3 }) {
  if (step === 1) {
    return (
      <PhoneFrame>
        <ChromeBar />
        <div className="flex h-full flex-col items-center justify-center gap-1.5 pb-4">
          <LogoMark className="h-9 w-9" />
          <span className="h-1 w-10 rounded-full bg-surface-3" />
          <span className="h-1 w-7 rounded-full bg-surface-3" />
        </div>
        <HomeIndicator />
      </PhoneFrame>
    );
  }

  if (step === 2) {
    return (
      <PhoneFrame>
        <ChromeBar menu />
        <div className="px-2 pt-3">
          <span className="block h-1.5 w-14 rounded-full bg-surface-3" />
          <span className="mt-2 block h-1.5 w-10 rounded-full bg-surface-3" />
          <span className="mt-2 block h-1.5 w-12 rounded-full bg-surface-3" />
        </div>
        <div className="absolute right-1 top-7 w-[4.8rem] border border-line-strong bg-bg-elevated shadow-[var(--elev-2)]">
          <div className="border-b border-line px-1.5 py-1.5">
            <span className="block h-1 w-10 rounded-full bg-surface-3" />
          </div>
          <div className="border-b border-line px-1.5 py-1.5">
            <span className="block h-1 w-8 rounded-full bg-surface-3" />
          </div>
          <div className="bg-accent-dim px-1.5 py-1.5">
            <span className="block h-1 w-12 rounded-full bg-accent" />
          </div>
        </div>
        <HomeIndicator />
      </PhoneFrame>
    );
  }

  return (
    <PhoneFrame>
      <ChromeBar />
      <div className="absolute inset-0 top-6 bg-bg/70" />
      <div className="absolute inset-x-1.5 top-8 border border-line-strong bg-bg-elevated p-2 shadow-[var(--elev-2)]">
        <div className="flex items-center gap-1.5">
          <LogoMark className="h-6 w-6 shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="block h-1.5 w-10 rounded-full bg-ink" />
            <span className="mt-1 block h-1 w-7 rounded-full bg-surface-3" />
          </div>
        </div>
        <div className="mt-3 flex justify-end gap-1">
          <span className="h-4 w-7 border border-line" />
          <span className="h-4 w-7 bg-accent" />
        </div>
      </div>
      <HomeIndicator />
    </PhoneFrame>
  );
}

function SafariIcon({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center justify-center rounded-[24%] border border-line-strong bg-bg-elevated text-accent-2", className)}>
      <svg viewBox="0 0 24 24" className="h-2/3 w-2/3" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.4" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" fill="currentColor" />
      </svg>
    </span>
  );
}

function IphoneStep({ step }: { step: 1 | 2 | 3 }) {
  if (step === 1) {
    return (
      <PhoneFrame>
        <div className="grid grid-cols-3 gap-1.5 px-2 pt-3">
          {Array.from({ length: 9 }).map((_, index) => (
            index === 4 ? (
              <SafariIcon key={index} className="aspect-square border-accent" />
            ) : (
              <span key={index} className="aspect-square rounded-[24%] border border-line bg-surface-2" />
            )
          ))}
        </div>
        <span className="absolute bottom-4 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-surface-3" />
        <HomeIndicator />
      </PhoneFrame>
    );
  }

  if (step === 2) {
    return (
      <PhoneFrame>
        <div className="flex h-full flex-col items-center justify-center pb-8">
          <LogoMark className="h-9 w-9" />
          <span className="mt-2 h-1 w-10 rounded-full bg-surface-3" />
        </div>
        <div className="absolute inset-x-0 bottom-0 border-t border-line bg-bg-elevated pb-2 pt-1">
          <div className="flex h-8 items-center justify-center">
            <span className="relative flex h-7 w-7 items-center justify-center border border-accent text-accent">
              <ShareGlyph className="h-4.5 w-4.5" />
              <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full border border-accent bg-bg" />
            </span>
          </div>
        </div>
      </PhoneFrame>
    );
  }

  return (
    <PhoneFrame>
      <div className="grid grid-cols-3 gap-1.5 px-2 pt-3 opacity-45">
        {Array.from({ length: 6 }).map((_, index) => (
          <span key={index} className="aspect-square rounded-[24%] border border-line bg-surface-2" />
        ))}
      </div>
      <div className="absolute inset-x-1 bottom-1 rounded-t-xl border border-line-strong bg-bg-elevated px-1.5 pb-2 pt-1.5 shadow-[var(--elev-2)]">
        <span className="mx-auto block h-0.5 w-6 rounded-full bg-faint" />
        <div className="mt-2 border-b border-line px-1 py-1.5">
          <span className="block h-1 w-11 rounded-full bg-surface-3" />
        </div>
        <div className="flex items-center gap-1.5 bg-accent-dim px-1 py-1.5">
          <LogoMark className="h-4 w-4 shrink-0" />
          <span className="h-1 w-10 rounded-full bg-accent" />
        </div>
      </div>
    </PhoneFrame>
  );
}

export function StepVisual({
  platform,
  step,
}: {
  platform: InstallPlatform;
  step: 1 | 2 | 3;
}) {
  return (
    <div className="relative h-36 overflow-hidden border-b border-line bg-bg" aria-hidden="true">
      {platform === "android" ? <AndroidStep step={step} /> : <IphoneStep step={step} />}
    </div>
  );
}
