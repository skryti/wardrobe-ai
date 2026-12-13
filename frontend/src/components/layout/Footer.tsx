import { ShieldCheck } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="border-t border-line/80">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:px-6 lg:px-8">
        <p className="flex items-center gap-1.5">
          <ShieldCheck size={14} strokeWidth={1.75} className="text-sage-600" aria-hidden />
          Privacy-first · Images processed locally or by your own API keys
        </p>
        <p className="font-serif text-sm text-muted-light">Wardrobe AI</p>
      </div>
    </footer>
  );
}
