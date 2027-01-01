import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase"; // apna sahi supabase path rakhein

interface Props {
  creatorId: string;
}

export function BundleDiscountSettings({ creatorId }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [minPacks, setMinPacks] = useState(2);
  const [discountPercent, setDiscountPercent] = useState(20);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("bundle_discount_enabled, bundle_min_packs, bundle_discount_percent")
        .eq("id", creatorId)
        .maybeSingle();

      if (active && data) {
        setEnabled(Boolean(data.bundle_discount_enabled));
        setMinPacks(Number(data.bundle_min_packs ?? 2));
        setDiscountPercent(Number(data.bundle_discount_percent ?? 20));
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [creatorId]);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    const { error } = await supabase
      .from("profiles")
      .update({
        bundle_discount_enabled: enabled,
        bundle_min_packs: Math.min(10, Math.max(2, minPacks)),
        bundle_discount_percent: Math.min(50, Math.max(5, discountPercent)),
      })
      .eq("id", creatorId);

    setSaving(false);
    setMessage(error ? "Failed to save settings." : "Bundle discount saved!");
  };

  if (loading) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">Bundle Discount</h3>
          <p className="text-xs text-slate-500">
            Give buyers an automatic discount when they unlock multiple packs together.
          </p>
        </div>
        <label className="inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            className="sr-only peer"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <div className="w-11 h-6 bg-slate-200 rounded-full peer peer-checked:bg-indigo-600 relative after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
        </label>
      </div>

      {enabled && (
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Minimum Packs
            </label>
            <select
              value={minPacks}
              onChange={(e) => setMinPacks(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}+ packs
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Discount (%)
            </label>
            <select
              value={discountPercent}
              onChange={(e) => setDiscountPercent(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              {[10, 15, 20, 25, 30, 40, 50].map((p) => (
                <option key={p} value={p}>
                  {p}% OFF
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <span className="text-xs text-emerald-600 font-medium">{message ?? ""}</span>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>
  );
}
