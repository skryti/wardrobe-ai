import { ShoppingBag } from 'lucide-react';
import ShoppingHelper from '../components/planner/ShoppingHelper';

export default function ShoppingView() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-1.5">
            <ShoppingBag size={12} /> Shopping Helper
          </p>
          <h1 className="heading-serif mt-2 text-3xl sm:text-4xl">Should I buy this?</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Snap or upload a piece in-store. Gemini compares it against your closet to spot duplicates and show exact
            pants, coats, ties, and shoes you already own that pair with it.
          </p>
        </div>
      </div>

      <ShoppingHelper />
    </div>
  );
}
